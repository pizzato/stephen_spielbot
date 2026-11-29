import json
from pathlib import Path

import pytest

import app
from pipeline import library_references, publish_queue, video_library
from scripts.organize_video_library import organize


@pytest.fixture
def library(tmp_path, monkeypatch):
    root = tmp_path / "videos"
    root.mkdir()
    config = tmp_path / "config"
    monkeypatch.setattr(app, "OUTPUT_DIR", root)
    monkeypatch.setattr(app, "CONFIG_FILE", config / "config.yaml")
    monkeypatch.setattr(publish_queue, "PUBLISH_QUEUE_PATH", config / "publish_queue.json")
    monkeypatch.setenv("SPIELBOT_ORCHESTRATOR_DB", str(tmp_path / "db.sqlite3"))
    return root


def project(root, slug, cfg=None):
    wd = root / slug
    wd.mkdir(parents=True)
    (wd / "script.json").write_text("[]")
    if cfg:
        (wd / "job_config.json").write_text(json.dumps(cfg))
    return wd


def test_organize_existing_library_and_hold_review_items(library):
    draft = project(library, "draft", {"starred": True})
    started = project(library, "started")
    (started / "job.json").write_text('{"status": "error"}')
    approved = project(library, "approved-film", {"publish_approved": True})
    archived = project(library, "archived-film", {"archived": True, "publish_approved": True})
    old_final = library / f"{approved.name}.mp4"
    old_final.write_bytes(b"cut")
    held = project(library, "held")
    unowned = library / "standalone.mp4"
    unowned.write_bytes(b"unmatched")
    export = library / "exports"
    export.mkdir()
    (export / "index.html").write_text("export")
    # A dry-run makes no stage directories or job changes.
    organize(apply=False, leave={held.name})
    assert not (library / "scripts").exists()
    for _ in range(2):
        organize(apply=True, leave={held.name})
    for source, stage in [(draft, "scripts"), (started, "rendering"), (approved, "approved"),
                          (archived, "archived")]:
        current = library / stage / source.name
        assert app._resolve_library_path(source) == current
        assert app._resolve_library_path(source / "script.json") == current / "script.json"
        assert not source.exists()
    assert app._resolve_library_path(old_final).read_bytes() == b"cut"
    assert held.is_dir() and unowned.read_bytes() == b"unmatched" and export.is_dir()
    assert not app._is_library_job_path(export)
    assert not app._is_library_job_path(library / "approved")


def test_interrupted_move_recovers_dir_final_and_references(library, monkeypatch):
    src = project(library, "film")
    final = library / "film.mp4"
    final.write_bytes(b"cut")
    (src / "job.json").write_text(json.dumps({"final_path": str(final), "work_dir": str(src)}))
    original = library_references.update_references
    with monkeypatch.context() as fault:
        def interrupted(*args, **kwargs):
            raise OSError("interrupted")
        fault.setattr(library_references, "update_references", interrupted)
        with pytest.raises(OSError, match="interrupted"):
            app._move_library_job(src, "rendering")
    assert library_references.update_references == original
    app._prepare_video_library()
    app._prepare_video_library()
    new = library / "rendering" / "film"
    meta = json.loads((new / "job.json").read_text())
    assert meta["work_dir"] == str(new)
    assert Path(meta["final_path"]) == new.parent / "film.mp4"
    assert Path(meta["final_path"]).read_bytes() == b"cut"


def test_collision_cannot_overwrite_or_claim_another_final(library):
    src = project(library, "film")
    video_library.ensure_stages(library)
    occupied = library / "rendering" / "film.mp4"
    occupied.write_bytes(b"keep")
    with pytest.raises(FileExistsError):
        app._move_library_job(src, "rendering")
    assert src.is_dir() and occupied.read_bytes() == b"keep"
    assert video_library.new_script(library, "film").name == "film-2"
    app._prepare_video_library()
    assert src.exists()


def test_organizer_uses_recorded_lineage_and_can_refile_a_changed_parent(library, monkeypatch, capsys):
    cfg = {"styles": [{"name": "Music"}, {"name": "Artist", "parent": "Music"},
                      {"name": "Acoustic", "parent": "Artist"}, {"name": "Label"}]}
    monkeypatch.setattr(app, "load_config", lambda: cfg)
    video_library.ensure_stages(library)
    old = project(library / "approved", "film", {"style_name": "Acoustic", "publish_approved": True})
    (old / "create_brief.json").write_text(json.dumps({"style_name": "Old artist name"}))
    final = old.parent / "film.mp4"
    final.write_bytes(b"cut")
    organize(apply=False, leave=set())
    assert "approved/Music/Artist/Acoustic/" in capsys.readouterr().out
    assert not (old.parent / "Music").exists()
    organize(apply=True, leave=set())
    current = old.parent / "Music" / "Artist" / "Acoustic" / old.name
    assert app._resolve_library_path(old) == current
    assert app._final_path_for_work_dir(old).read_bytes() == b"cut"
    cfg["styles"][1]["parent"] = "Label"
    organize(apply=True, leave=set())
    updated = old.parent / "Label" / "Artist" / "Acoustic" / old.name
    assert app._resolve_library_path(current) == updated
    assert (updated / "script.json").exists() and app._final_path_for_work_dir(current).read_bytes() == b"cut"


def test_library_style_names_are_safe_and_do_not_merge_profiles():
    cfg = {"styles": [{"name": "Music"}, {"name": "music"}, {"name": "R&B / Pop", "parent": "Music"}]}
    upper, leaf = app._library_style_parts(cfg, "R&B / Pop")
    lower, = app._library_style_parts(cfg, "music")
    assert upper.casefold() != lower.casefold()
    assert leaf == "R&B ~2F Pop"
    assert app._library_style_parts(cfg, "(none)") == ()
    assert app._library_style_parts(cfg, "Retired Artist") == ("Retired Artist",)
    assert app._library_style_parts(cfg, "..") == ("~2E.",)
    assert len(app._library_style_parts(cfg, "山" * 100)[0].encode()) <= 255
