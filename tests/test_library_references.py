import hashlib
import json
import sqlite3

from pipeline.library_references import update_references
from pipeline.orchestrator import DurableStore, job_id_from_work_dir
from pipeline.video_library import ensure_stages


def test_relocation_preserves_job_tasks_assets_and_queue_history(tmp_path, monkeypatch):
    root = tmp_path / "videos"
    old = root / "a-film"
    new = root / "approved" / old.name
    old.mkdir(parents=True)
    ensure_stages(root)
    old_cut, new_cut = old.parent / "a-film.mp4", new.parent / "a-film.mp4"
    cfg = tmp_path / "config"
    cfg.mkdir()
    db_path = tmp_path / "orchestrator.sqlite3"
    monkeypatch.setenv("SPIELBOT_ORCHESTRATOR_DB", str(db_path))
    monkeypatch.setattr("pipeline.library_references.APP_STATE_DIR", tmp_path)
    other = root / "a-film-copy"
    other.mkdir()
    prior = str(old / "preview.png")
    expected = str(new / "preview.png")
    # A similarly named project and prose mentioning a path must survive intact.
    notes = f"Kept the first cut at {old_cut}."
    (old / "preview.png").write_bytes(b"picture")
    manifest = {"work_dir": str(old), "final_path": str(old_cut), "nested": [prior],
                "notes": notes, "other": str(other / "preview.png")}
    (old / "job.json").write_text(json.dumps(manifest))
    (other / "script.json").write_text(json.dumps([{"preview_path": prior}]))
    for filename in ("publish_queue.json", "youtube_queue.json"):
        (cfg / filename).write_text(json.dumps([{"id": "q", "work_dir": str(old),
                                                "approved": True, "updated_at": 123}]))
    (cfg / "last_session.json").write_text(json.dumps({"combined": str(old_cut)}))
    src_time = (old / "job.json").stat().st_mtime_ns
    jid = job_id_from_work_dir(old)
    store = DurableStore(db_path)
    try:
        store.create_or_update_job(jid, old, "A Film", config={"audio": prior})
        store.update_job(jid, status="done", final_path=old_cut)
        store.upsert_scene(jid, 1, preview_path=prior)
        store.create_task("task", jid, "example", "example", worker_kind="local",
                          payload={"references": [prior]})
        store.record_artifact(jid, "task", "preview", prior)
        store.record_event(jid, "task", None, "info", "Saved preview", {"path": prior})
        store.complete_task("task", result={"final": str(old_cut)})
        other_jid = job_id_from_work_dir(other)
        store.create_or_update_job(other_jid, other, "Copy")
        store.upsert_scene(other_jid, 1, preview_path=prior)
        created = dict(store.get_job(jid))["updated_at"]
        # A historical malformed record with no references survives verbatim.
        with sqlite3.connect(db_path) as db:
            db.execute("UPDATE jobs SET metadata_json='old malformed metadata' WHERE id=?", (jid,))
        folder_time = old.stat().st_mtime_ns
        old.rename(new)
        for _ in range(2):
            # The durable job declares the expected sibling final even though
            # this interrupted render never produced one to move on disk.
            update_references(root, cfg, old, new, None, None)
        assert job_id_from_work_dir(new) == jid
        assert store.get_job_by_work_dir(old) is None
        job = store.get_job_by_work_dir(new)
        assert (job["id"], job["final_path"], job["updated_at"]) == (jid, str(new_cut), created)
        assert json.loads(job["config_json"])["audio"] == expected
        assert job["metadata_json"] == "old malformed metadata"
        assert store.get_scene(jid, 1)["preview_path"] == expected
        assert store.get_scene(other_jid, 1)["preview_path"] == expected
        task = store.get_task("task")
        assert task.payload["references"] == [expected]
        assert task.result["final"] == str(new_cut)
        store.record_artifact(jid, "task", "preview", expected)
        with sqlite3.connect(db_path) as db:
            assert db.execute("SELECT path FROM artifacts").fetchall() == [(expected,)]
            assert json.loads(db.execute("SELECT metadata_json FROM task_events").fetchone()[0])["path"] == expected
    finally:
        store.close()
    updated = json.loads((new / "job.json").read_text())
    assert updated == {**manifest, "work_dir": str(new), "final_path": str(new_cut), "nested": [expected]}
    assert (new / "job.json").stat().st_mtime_ns == src_time
    assert new.stat().st_mtime_ns == folder_time
    assert json.loads((other / "script.json").read_text())[0]["preview_path"] == expected
    for filename in ("publish_queue.json", "youtube_queue.json"):
        assert json.loads((cfg / filename).read_text()) == [
            {"id": "q", "work_dir": str(new), "approved": True, "updated_at": 123}]
    assert json.loads((cfg / "last_session.json").read_text())["combined"] == str(new_cut)



def test_external_work_dir_named_scripts_keeps_its_existing_identifier(tmp_path):
    external = tmp_path / "scripts" / "example"
    external.mkdir(parents=True)
    digest = hashlib.sha1(str(external.resolve()).encode()).hexdigest()[:16]
    assert job_id_from_work_dir(external) == f"job_{digest}"
