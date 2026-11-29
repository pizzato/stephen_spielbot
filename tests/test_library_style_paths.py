import json

import pytest

from pipeline import library_references
from pipeline import video_library as library
from pipeline.orchestrator import job_id_from_work_dir


def sibling_final(wd):
    final = wd.parent / f"{wd.name}.mp4"
    return final if final.is_file() else None


def test_styled_project_keeps_identity_and_links_through_every_layout(tmp_path, monkeypatch):
    root, config = tmp_path / "videos", tmp_path / "config"
    monkeypatch.setenv("SPIELBOT_ORCHESTRATOR_DB", str(tmp_path / "db"))
    alias = root / "film"
    jid = job_id_from_work_dir(alias)

    draft = library.new_script(root, "film", style_parts=("Music", "Pop", "Singer"))
    assert draft == root / "scripts" / "Music" / "Pop" / "Singer" / "film"
    assert library.new_script(root, "film", style_parts=("Music", "Folk")).name == "film-2"
    (draft / "assets").mkdir()
    pic = draft / "assets" / "photo.png"
    pic.write_bytes(b"picture")
    old_final = draft.parent / "film.mp4"
    old_final.write_bytes(b"video")
    (draft / "job.json").write_text(json.dumps({"work_dir": str(draft), "final_path": str(old_final)}))
    job_dirs = set(library.iter_jobs(root))
    assert draft in job_dirs and len(job_dirs) == 2
    assert set(library.iter_job_parents(root)).isdisjoint(job_dirs)
    assert library.stage_for(root, draft) == "scripts"
    assert not library.is_job_location(root, draft.parent)
    assert not library.is_job_location(root, draft / "assets")

    # A different style may even be named after a lifecycle stage.
    new = library.move_job(root, config, alias, "approved", sibling_final,
                           style_parts=("Music", "archived", "Singer"))
    assert library.stage_for(root, new) == "approved"
    assert job_id_from_work_dir(draft) == job_id_from_work_dir(new) == jid
    assert not draft.parent.exists()
    for stale in (alias, root / "approved" / "film", draft):
        assert library.resolve_path(root, stale) == new
        assert library.resolve_path(root, stale / "assets" / pic.name).read_bytes() == b"picture"
        assert library.resolve_path(root, stale.parent / old_final.name).read_bytes() == b"video"
    assert json.loads((new / "job.json").read_text()) == {
        "work_dir": str(new), "final_path": str(new.parent / old_final.name)}
    # Missing files in a known project cannot resolve to standalone finals.
    missing = new / old_final.name
    assert library.resolve_path(root, missing) == missing


def test_style_container_collisions_keep_existing_files_and_links(tmp_path):
    root = tmp_path / "videos"
    library.ensure_stages(root)
    occupied = root / "scripts" / "Music"
    occupied.mkdir()
    keep = occupied / "script.json"
    keep.write_text("[]")
    with pytest.raises(FileExistsError):
        library.new_script(root, "film", style_parts=("Music",))
    assert keep.read_text() == "[]"
    assert not library.is_job_location(root, occupied / "assets")
    linked = root / "scripts" / "linked"
    linked.symlink_to(occupied, target_is_directory=True)
    assert not library.is_job_location(root, linked / "film")
    with pytest.raises(FileExistsError):
        library.new_script(root, "film", style_parts=("linked",))
    for component in ("../other", "..", "", "/absolute", ".hidden", "x\\y"):
        with pytest.raises(ValueError):
            library.new_script(root, "film", style_parts=(component,))


def test_nested_move_journal_resumes_after_reference_failure(tmp_path, monkeypatch):
    root, config = tmp_path / "videos", tmp_path / "config"
    monkeypatch.setenv("SPIELBOT_ORCHESTRATOR_DB", str(tmp_path / "db"))
    wd = library.new_script(root, "film", style_parts=("A", "B"))
    (wd / "script.json").write_text("[]")
    def fail(*args, **kwargs):
        raise OSError("simulated stop")
    with monkeypatch.context() as fault:
        fault.setattr(library_references, "update_references", fail)
        with pytest.raises(OSError, match="simulated stop"):
            library.move_job(root, config, wd, "rendering", sibling_final, style_parts=("A", "B"))
    library.recover_move(root, config)
    assert list(library.iter_jobs(root)) == [root / "rendering" / "A" / "B" / "film"]
    assert not wd.parent.exists()


def test_historical_style_can_share_an_unrelated_projects_name(tmp_path, monkeypatch):
    root = tmp_path / "videos"
    monkeypatch.setenv("SPIELBOT_ORCHESTRATOR_DB", str(tmp_path / "db"))
    other = library.new_script(root, "music", style_parts=("Comedy",))
    old = library.new_script(root, "film", style_parts=("music",))
    (old / "script.json").write_text("[]")
    cut = old.parent / "film.mp4"
    cut.write_bytes(b"video")
    moved = library.move_job(root, tmp_path / "config", old, "archived", sibling_final,
                             style_parts=("Pop",))
    assert library.resolve_path(root, old) == moved
    assert library.resolve_path(root, old / "script.json") == moved / "script.json"
    assert library.resolve_path(root, cut) == moved.parent / cut.name
    (other / "film").mkdir()
    assert library.resolve_path(root, old) == old  # Both jobs contain plausible targets.
