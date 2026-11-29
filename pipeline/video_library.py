"""Locate Spielbot projects across lifecycle folders and move them with their finals."""
from __future__ import annotations

import fcntl
import json
import math
import os
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

STAGES = ("scripts", "rendering", "approved", "archived")
_MARKERS = ("script.json", "story.json", "song.json", "job.json", "job_config.json",
            "create_brief.json", "progress.json", "combined.mp4", "working_files.json")
_JOURNAL = ".spielbot-library-move.json"


def has_markers(wd: Path) -> bool:
    return any((wd / name).is_file() for name in _MARKERS)


def ensure_stages(root: Path) -> None:
    for name in STAGES:
        stage = root / name
        if stage.is_symlink() or (stage.is_dir() and has_markers(stage)):
            raise ValueError(f"Cannot use existing project or link as a library folder: {stage}")
        stage.mkdir(parents=True, exist_ok=True)


def iter_jobs(root: Path):
    """Visit only project-level directories, including unmigrated legacy folders."""
    for entry in root.iterdir():
        if entry.is_symlink() or entry.name.startswith(".") or not entry.is_dir():
            continue
        if entry.name in STAGES:
            yield from (p for p in entry.iterdir()
                        if not p.name.startswith(".") and not p.is_symlink() and p.is_dir())
        else:
            yield entry


def resolve_path(root: Path, path: Path) -> Path:
    """Resolve an old flat or staged link, including assets within a moved project."""
    if not path.is_absolute() or ".." in path.parts:
        return path
    try:
        parts = path.relative_to(root).parts
    except ValueError:
        return path
    if parts and parts[0] in STAGES:
        parts = parts[1:]
    if not parts or parts[0].startswith(".") or path.exists() or path.is_symlink():
        return path
    # A missing file in an existing project must never resolve to another project.
    for parent in (root, *(root / stage for stage in STAGES)):
        owner = parent / parts[0]
        if not parent.is_symlink() and not owner.is_symlink() and owner.exists():
            return owner.joinpath(*parts[1:])
    return path


def is_job_location(root: Path, wd: Path) -> bool:
    if wd.is_symlink() or wd.parent.is_symlink() or wd.name.startswith(".") or ".." in wd.parts:
        return False
    parent = wd.parent.resolve()
    root = root.resolve()
    return ((parent == root and wd.name not in STAGES)
            or (parent.parent == root and parent.name in STAGES))


def new_script(root: Path, name: str) -> Path:
    ensure_stages(root)
    with _locked(root):
        parents = [root, *(root / stage for stage in STAGES)]
        index = 1
        while True:
            slug = name if index == 1 else f"{name}-{index}"
            # A future render must also leave standalone finals intact.
            if not any(os.path.lexists(parent / filename) for parent in parents
                       for filename in (slug, f"{slug}.mp4")):
                wd = root / "scripts" / slug
                wd.mkdir()
                return wd
            index += 1


@contextmanager
def _locked(root: Path):
    # A directory lock also serializes the renderer CLI with the web process.
    fd = os.open(root, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def _validate_flags(flags: dict) -> None:
    if not isinstance(flags, dict) or flags.keys() - {"archived", "publish_approved", "publish_approved_at"}:
        raise ValueError("Invalid library metadata in move journal")
    for key in ("archived", "publish_approved"):
        if key in flags and not isinstance(flags[key], bool):
            raise ValueError(f"Invalid library flag: {key}")
    if ("publish_approved" in flags) != ("publish_approved_at" in flags):
        raise ValueError("Publish approval and its timestamp must be set together")
    stamp = flags.get("publish_approved_at")
    if flags.get("publish_approved"):
        if type(stamp) not in (int, float) or not math.isfinite(stamp):
            raise ValueError("Invalid publish approval timestamp")
    elif stamp is not None:
        raise ValueError("Revoking approval must clear its timestamp")


def _write_json(path: Path, data) -> None:
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        with tmp.open("x", encoding="utf-8") as output:
            if path.exists():
                os.fchmod(output.fileno(), path.stat().st_mode)
            json.dump(data, output, indent=2)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def _apply_flags(wd: Path, config_dir: Path, flags: dict) -> None:
    """Replay the film decision and its publish-queue mirror under the queue locks."""
    config = wd / "job_config.json"
    if config.is_symlink():
        raise ValueError(f"Cannot update linked film metadata: {config}")
    data = json.loads(config.read_text()) if config.exists() else {}
    if any(key not in data or data[key] != val for key, val in flags.items()):
        _write_json(config, {**data, **flags})
    queue_path = config_dir / "publish_queue.json"
    if "publish_approved" in flags and queue_path.is_file():
        if queue_path.is_symlink():
            raise ValueError(f"Cannot update linked publish queue: {queue_path}")
        entries = json.loads(queue_path.read_text())
        updated = False
        for entry in entries:
            if entry.get("work_dir") != str(wd):
                continue
            approved, stamp = flags["publish_approved"], flags["publish_approved_at"]
            if entry.get("approved") != approved or entry.get("approved_at") != stamp:
                entry.update(approved=approved, approved_at=stamp, updated_at=time.time())
                updated = True
        if updated:
            _write_json(queue_path, entries)


def _finish_move(root: Path, config_dir: Path, record: dict) -> None:
    from pipeline.library_references import update_references

    src, dst = (root / record[key] for key in ("source", "destination"))
    flags = record.get("flags", {})
    _validate_flags(flags)
    if not (is_job_location(root, src) and is_job_location(root, dst)
            and src.name == dst.name and dst.parent in (root / stage for stage in STAGES)
            and (src != dst or (flags and dst.is_dir() and not record.get("final")))):
        raise ValueError(f"Invalid library move journal in {root}")
    name = record.get("final")
    if name and (Path(name).name != name or Path(name).suffix.lower() != ".mp4"):
        raise ValueError(f"Invalid final filename in library move journal: {name}")
    old_final = src.parent / name if name else None
    new_final = dst.parent / name if name else None
    moves = [(src, dst)] if src != dst else []
    if name:
        moves.append((old_final, new_final))
    for source, target in moves:
        if source.is_symlink() or target.is_symlink():
            raise ValueError(f"Refusing to relocate a symbolic link: {source} or {target}")
        if source.exists() and target.exists():
            raise FileExistsError(f"Both library paths exist: {source} and {target}")
        if not source.exists() and not target.exists():
            raise FileNotFoundError(f"Cannot find either side of the library move: {source}")
    for source, target in moves:
        if source.exists():
            source.rename(target)
    if src != dst:
        update_references(root, config_dir, src, dst, old_final, new_final, queues_locked=True)
    if flags:
        _apply_flags(dst, config_dir, flags)
    (root / _JOURNAL).unlink()


def recover_move(root: Path, config_dir: Path) -> None:
    from pipeline.library_references import locked_queues

    with _locked(root):
        journal = root / _JOURNAL
        if journal.exists():
            with locked_queues(config_dir):
                _finish_move(root, config_dir, json.loads(journal.read_text()))


def move_job(root: Path, config_dir: Path, wd: Path, stage: str, final_for, *, flags=None) -> Path:
    from pipeline.library_references import locked_queues

    flags = {} if flags is None else flags
    _validate_flags(flags)
    if stage not in STAGES or not is_job_location(root, wd):
        raise ValueError(f"Invalid library move: {wd} to {stage}")
    with _locked(root), locked_queues(config_dir):
        ensure_stages(root)
        journal = root / _JOURNAL
        if journal.exists():
            _finish_move(root, config_dir, json.loads(journal.read_text()))
        wd = resolve_path(root, wd)
        if not wd.is_dir():
            raise FileNotFoundError(wd)
        dst = root / stage / wd.name
        final = None
        if wd != dst:
            # Refuse collisions before recording intent, including broken symlinks.
            final = final_for(wd)
            for target in [dst, dst.parent / (final.name if final else f"{wd.name}.mp4")]:
                if os.path.lexists(target):
                    raise FileExistsError(f"Library destination already exists: {target}")
        elif not flags:
            return wd
        record = {"source": str(wd.relative_to(root)), "destination": str(dst.relative_to(root)),
                  "final": final.name if final else None, "flags": flags}
        _write_json(journal, record)
        _finish_move(root, config_dir, record)
        return dst
