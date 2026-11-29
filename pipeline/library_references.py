"""Keep saved jobs, render inputs and publish queues attached to relocated films."""
from __future__ import annotations

import fcntl
import json
import os
import sqlite3
import tempfile
from contextlib import ExitStack, closing, contextmanager, nullcontext
from pathlib import Path

from pipeline.orchestrator import APP_STATE_DIR, default_db_path
from pipeline.video_library import iter_jobs


@contextmanager
def locked_queues(config_dir: Path):
    """Hold the scheduler's queue locks across a move, including its filesystem rename."""
    config_dir.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        for name in ("publish_queue", "youtube_queue"):
            lock = stack.enter_context((config_dir / f"{name}.lock").open("a+"))
            fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def _rewrite(value, old, new, finals):
    if isinstance(value, str):
        if value == old or value.startswith(old + "/"):
            return new + value[len(old):]
        return finals.get(value, value)
    if isinstance(value, list):
        return [_rewrite(item, old, new, finals) for item in value]
    if isinstance(value, dict):
        return {_rewrite(key, old, new, finals): _rewrite(item, old, new, finals)
                for key, item in value.items()}
    return value


def _save(path: Path, text: str, *, project_file: bool) -> None:
    # Changing a reference isn't an edit to the film. The library uses file
    # timestamps for ordering; preserve them along with the source permissions.
    stat = path.stat()
    folder = path.parent.stat() if project_file else None
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                     prefix=f".{path.name}.", delete=False) as out:
        tmp = Path(out.name)
        try:
            out.write(text)
            out.flush()
            os.fchmod(out.fileno(), stat.st_mode)
            os.utime(tmp, ns=(stat.st_atime_ns, stat.st_mtime_ns))
            os.replace(tmp, path)
            if folder:
                os.utime(path.parent, ns=(folder.st_atime_ns, folder.st_mtime_ns))
        finally:
            tmp.unlink(missing_ok=True)


def _contains_path(raw, old, finals):
    return any(path in raw or json.dumps(path)[1:-1] in raw for path in (old, *finals))


def _rewrite_file(path, old, new, finals, *, project_file=False):
    if path.is_symlink() or not path.is_file():
        return
    raw = path.read_text(encoding="utf-8")
    if not _contains_path(raw, old, finals):
        return
    data = json.loads(raw)
    updated = _rewrite(data, old, new, finals)
    if updated != data:
        _save(path, json.dumps(updated, indent=2, ensure_ascii=False), project_file=project_file)


def _rewrite_rows(db, table, columns, where, args, old, new, finals):
    rows = db.execute(f"SELECT rowid AS migration_rowid, {', '.join(columns)} FROM {table} WHERE {where}", args)
    for row in rows.fetchall():
        updates = {}
        for key in columns:
            raw = row[key]
            if not raw:
                continue
            if key.endswith("_json"):
                if not _contains_path(raw, old, finals):
                    continue
                data = json.loads(raw)
                updated = _rewrite(data, old, new, finals)
                if updated != data:
                    updates[key] = json.dumps(updated, ensure_ascii=False, separators=(",", ":"))
            else:
                updated = _rewrite(raw, old, new, finals)
                if updated != raw:
                    updates[key] = updated
        if updates:
            setters = ", ".join(f"{key}=?" for key in updates)
            db.execute(f"UPDATE {table} SET {setters} WHERE rowid=?", (*updates.values(), row["migration_rowid"]))


def _rewrite_database(path, old, new, finals):
    if not path.is_file():
        return
    with closing(sqlite3.connect(path, timeout=30)) as db:
        db.row_factory = sqlite3.Row
        with db:
            db.execute("BEGIN IMMEDIATE")
            job = db.execute("SELECT id FROM jobs WHERE work_dir IN (?, ?)", (old, new)).fetchone()
            if job:
                tables = {
                    "jobs": ("work_dir", "final_path", "config_json", "metadata_json"),
                    "tasks": ("payload_json", "result_json"),
                    "artifacts": ("path", "metadata_json"),
                    "scenes": ("preview_path", "metadata_json"),
                    "task_events": ("metadata_json",),
                }
                scene_cols = [r["name"] for r in db.execute("PRAGMA table_info(scenes)")]
                if "end_preview_path" in scene_cols:  # Older installations retained this field.
                    tables["scenes"] += ("end_preview_path",)
                for table, columns in tables.items():
                    where = "id=?" if table == "jobs" else "job_id=?"
                    _rewrite_rows(db, table, columns, where, (job["id"],), old, new, finals)
            # Duplicated scripts may still point at a source project's scene preview.
            _rewrite_rows(db, "scenes", ("preview_path",), "instr(preview_path, ?) = 1",
                          (old + "/",), old, new, finals)


def update_references(root: Path, config_dir: Path, old_wd: Path, new_wd: Path,
                      old_final: Path | None, new_final: Path | None, *, queues_locked=False):
    """Rebase exact path values. Repeating this after an interrupted move is safe."""
    old, new = str(old_wd), str(new_wd)
    # Jobs can have an expected final in SQLite before it exists on disk, or
    # after it was removed. A differently named legacy final also travels with it.
    finals = {str(old_wd.parent / f"{old_wd.name}.mp4"): str(new_wd.parent / f"{new_wd.name}.mp4")}
    if old_final and new_final:
        finals[str(old_final)] = str(new_final)
    db = default_db_path()
    with nullcontext() if queues_locked else locked_queues(config_dir):
        for filename in ("publish_queue.json", "youtube_queue.json", "last_session.json", "ui_seen.json"):
            _rewrite_file(config_dir / filename, old, new, finals)
        for filename in ("activity_log.json", "rerender_journal.json"):
            _rewrite_file(APP_STATE_DIR / filename, old, new, finals)
        _rewrite_database(db, old, new, finals)
        for path in new_wd.rglob("*.json"):
            _rewrite_file(path, old, new, finals, project_file=True)
        # A duplicate can have its own work folder but still use the source preview.
        for wd in iter_jobs(root):
            if wd != new_wd:
                _rewrite_file(wd / "script.json", old, new, finals, project_file=True)
        canvas_doc = new_wd / "spotify_canvas" / "README.txt"
        if old_final and new_final and not canvas_doc.parent.is_symlink() and not canvas_doc.is_symlink() and canvas_doc.is_file():
            original = canvas_doc.read_text(encoding="utf-8")
            updated = original.replace(f"\nSource: {old_final}\n", f"\nSource: {new_final}\n")
            if updated != original:
                _save(canvas_doc, updated, project_file=True)
