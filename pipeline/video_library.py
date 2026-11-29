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
_STYLE_MARKER = ".spielbot-style"
_JOURNAL = ".spielbot-library-move.json"


def has_markers(wd: Path) -> bool:
    return any((wd / name).is_file() for name in _MARKERS)


def ensure_stages(root: Path) -> None:
    for name in STAGES:
        stage = root / name
        if stage.is_symlink() or (stage.is_dir() and has_markers(stage)):
            raise ValueError(f"Cannot use existing project or link as a library folder: {stage}")
        stage.mkdir(parents=True, exist_ok=True)


def _style_dir(path: Path) -> bool:
    marker = path / _STYLE_MARKER
    return not path.is_symlink() and not marker.is_symlink() and marker.is_file()


def _directories(root: Path):
    """Walk library containers, never the assets inside individual projects."""
    parents = [root]
    while parents:
        parent = parents.pop()
        try:
            entries = list(parent.iterdir())
        except FileNotFoundError:
            continue  # The last project in this style moved during a read-only scan.
        for path in entries:
            if path.name.startswith(".") or path.is_symlink() or not path.is_dir():
                continue
            group = path.name in STAGES if parent == root else _style_dir(path)
            if group:
                parents.append(path)
            yield path, group


def iter_jobs(root: Path):
    """Include legacy flat and stage-only projects as well as styled projects."""
    for path, group in _directories(root):
        if not group:
            yield path


def iter_job_parents(root: Path):
    """Directories where the final MP4 can sit alongside its project."""
    yield root
    for path, group in _directories(root):
        if group:
            yield path


def _parts(root: Path, path: Path) -> tuple[str, ...]:
    if not path.is_absolute() or ".." in path.parts:
        return ()
    if path.is_relative_to(root):
        return path.relative_to(root).parts
    resolved = root.resolve()
    return path.relative_to(resolved).parts if path.is_relative_to(resolved) else ()


def stage_for(root: Path, wd: Path) -> str | None:
    """The outer lifecycle folder; style names may themselves be stage names."""
    parts = _parts(root, wd)
    return parts[0] if len(parts) >= 2 and parts[0] in STAGES else None


def resolve_path(root: Path, path: Path) -> Path:
    """Resolve a historical project, asset or final link by its stable project name."""
    parts = _parts(root, path)
    if not parts or path.exists() or path.is_symlink() or any(p.startswith(".") for p in parts):
        return path

    # Do not re-interpret a missing asset in an existing project or a path via a link.
    current = root
    for index, name in enumerate(parts):
        current /= name
        if current.is_symlink():
            return path
        if not current.exists():
            break
        if index == 0 and name in STAGES:
            continue
        if not _style_dir(current):
            return path
    positions = range(index, len(parts)) if parts[0] in STAGES else range(1)

    # Project names are reserved across the library. Ignore duplicate owners left
    # by hand copies: an ambiguous old URL should never act on either one.
    names = {parts[i] for i in positions}
    groups = [root]
    owners = {}
    for entry, group in _directories(root):
        if group:
            groups.append(entry)
        elif entry.name in names:
            owners.setdefault(entry.name, []).append(entry)
    choices = []
    for i in positions:
        matches = owners.get(parts[i], [])
        if len(matches) > 1:
            return path
        if matches:
            choices.append(matches[0].joinpath(*parts[i + 1:]))
    # Older exports can have a noncanonical filename. Search only sibling
    # finals. A moved project containing an actual clip keeps ownership of it.
    if len(parts) - 1 in positions and parts[-1].lower().endswith(".mp4"):
        finals = (group / parts[-1] for group in groups)
        choices.extend(p for p in finals if not p.is_symlink() and p.is_file())
    if len(choices) == 1:
        return choices[0]
    # A historical style and an unrelated project can have the same name.
    # Choose only if the rest of the URL identifies one existing target.
    existing = [choice for choice in choices if choice.exists()]
    return existing[0] if len(existing) == 1 else path


def is_job_location(root: Path, wd: Path) -> bool:
    parts = _parts(root, wd)
    if not parts or any(p.startswith(".") for p in parts) or wd.is_symlink():
        return False
    if parts[0] not in STAGES:
        return len(parts) == 1
    if len(parts) < 2 or (root / parts[0]).is_symlink() or _style_dir(wd):
        return False
    parent = root / parts[0]
    for component in parts[1:-1]:
        parent /= component
        if not _style_dir(parent):
            return False
    return True


def _valid_component(name: str) -> bool:
    return (isinstance(name, str) and bool(name) and not name.startswith(".")
            and "/" not in name and "\\" not in name and not any(ord(c) < 32 for c in name))


def _style_parent(root: Path, stage: str, style_parts) -> Path:
    if not isinstance(style_parts, (list, tuple)) or not all(_valid_component(part) for part in style_parts):
        raise ValueError(f"Invalid library style path: {style_parts!r}")
    parent = root / stage
    for part in style_parts:
        parent /= part
        if _style_dir(parent):
            continue
        if os.path.lexists(parent):
            raise FileExistsError(f"Style folder collides with an existing file or project: {parent}")
        # Readers and restarts must never mistake a half-created group for a job.
        # The library lock serializes writers; hidden staging folders are skipped by scans.
        staged = parent.with_name(f".spielbot-style-{uuid.uuid4().hex}")
        staged.mkdir()
        try:
            (staged / _STYLE_MARKER).touch(exist_ok=False)
            staged.rename(parent)
        finally:
            if staged.exists():
                (staged / _STYLE_MARKER).unlink(missing_ok=True)
                staged.rmdir()
    return parent


def new_script(root: Path, name: str, *, style_parts=()) -> Path:
    if not _valid_component(name):
        raise ValueError(f"Invalid project name: {name!r}")
    ensure_stages(root)
    with _locked(root):
        destination = _style_parent(root, "scripts", style_parts)
        parents = list(iter_job_parents(root))
        index = 1
        while True:
            slug = name if index == 1 else f"{name}-{index}"
            # A future render must also leave standalone finals intact.
            if not any(os.path.lexists(parent / filename) for parent in parents
                       for filename in (slug, f"{slug}.mp4")):
                wd = destination / slug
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
            and src.name == dst.name and stage_for(root, dst) is not None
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
    if src != dst:
        # Retire only empty, app-owned group folders, under the library lock.
        # Rename first so a stop during cleanup cannot expose an unmarked
        # directory as a project on the next scan.
        parent = src.parent
        while parent != root and _style_dir(parent) and all(
                entry.name == _STYLE_MARKER for entry in parent.iterdir()):
            retired = parent.with_name(f".spielbot-empty-{uuid.uuid4().hex}")
            parent.rename(retired)
            (retired / _STYLE_MARKER).unlink()
            retired.rmdir()
            parent = parent.parent


def recover_move(root: Path, config_dir: Path) -> None:
    from pipeline.library_references import locked_queues

    with _locked(root):
        journal = root / _JOURNAL
        if journal.exists():
            with locked_queues(config_dir):
                _finish_move(root, config_dir, json.loads(journal.read_text()))


def move_job(root: Path, config_dir: Path, wd: Path, stage: str, final_for, *, flags=None,
             style_parts=()) -> Path:
    from pipeline.library_references import locked_queues

    flags = {} if flags is None else flags
    _validate_flags(flags)
    if stage not in STAGES:
        raise ValueError(f"Invalid library move: {wd} to {stage}")
    with _locked(root), locked_queues(config_dir):
        ensure_stages(root)
        journal = root / _JOURNAL
        if journal.exists():
            _finish_move(root, config_dir, json.loads(journal.read_text()))
        wd = resolve_path(root, wd)
        if not is_job_location(root, wd):
            raise ValueError(f"Invalid library project: {wd}")
        if not wd.is_dir():
            raise FileNotFoundError(wd)
        dst = _style_parent(root, stage, style_parts) / wd.name
        final = None
        if wd != dst:
            # Refuse collisions before recording intent, including broken symlinks.
            final = final_for(wd)
            for target in [dst, dst.parent / (final.name if final else f"{wd.name}.mp4")]:
                if os.path.lexists(target):
                    raise FileExistsError(f"Library destination already exists: {target}")
        elif not flags:
            return wd
        record = {"source": str(Path(*_parts(root, wd))), "destination": str(dst.relative_to(root)),
                  "final": final.name if final else None, "flags": flags}
        _write_json(journal, record)
        _finish_move(root, config_dir, record)
        return dst
