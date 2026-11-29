"""Films-tab library metadata: POST /api/films/meta renames the display title
(never the work folder), stars and archives films. Flags persist in
job_config.json (job.json is rewritten wholesale by the renderer), GET /api/jobs
carries title/starred/archived per finished film, and the auto-publish sweep
skips archived films."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("HOME", tempfile.mkdtemp(prefix="spielbot-test-home-"))

from fastapi import HTTPException

import app
import webapp.backend.main as backend


CFG = {
    "styles": [{"name": "Kids", "channel": "UC1"}],
    "youtube_channels": [{"id": "UC1", "name": "Kids Channel"}],
}


class FilmMetaTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory(prefix="spielbot-film-meta-")
        self.addCleanup(self._tmp.cleanup)
        self.output_dir = Path(self._tmp.name) / "videos"
        self.output_dir.mkdir()
        for p in (
            mock.patch.object(app, "OUTPUT_DIR", self.output_dir),
            mock.patch.object(app, "CONFIG_FILE", self.output_dir.parent / "config.yaml"),
            mock.patch.object(app, "load_config", return_value=dict(CFG)),
            mock.patch.object(backend.pq, "item_by_work_dir", return_value=None),
        ):
            p.start()
            self.addCleanup(p.stop)

    def _film(self, name: str) -> Path:
        wd = self.output_dir / name
        wd.mkdir()
        (wd / "script.json").write_text("{}")
        (wd / "combined.mp4").write_bytes(b"c")
        (wd / "job.json").write_text("{}")
        return wd

    def _listed(self, wd: Path) -> dict:
        out = backend.list_jobs()
        return next(f for f in out["finished"] if f["work_dir"] == str(wd))

    def test_star_and_archive_persist_in_job_config(self):
        wd = self._film("kids-film")
        final = wd.parent / f"{wd.name}.mp4"
        final.write_bytes(b"movie")
        backend.set_film_meta(backend.FilmMetaBody(work_dir=str(wd), starred=True))
        archived = backend.set_film_meta(backend.FilmMetaBody(work_dir=str(wd), archived=True))
        legacy_path = wd
        wd = Path(archived["work_dir"])
        self.assertEqual(wd, self.output_dir / "archived" / legacy_path.name)
        self.assertFalse(legacy_path.exists())
        self.assertFalse(final.exists())
        moved_final = wd.parent / final.name
        self.assertEqual(moved_final.read_bytes(), b"movie")
        self.assertEqual(Path(backend.serve_file(str(final)).path), moved_final)
        jc = json.loads((wd / "job_config.json").read_text())
        self.assertTrue(jc["starred"])
        self.assertTrue(jc["archived"])
        film = self._listed(wd)
        self.assertTrue(film["starred"])
        self.assertTrue(film["archived"])
        # And back off again.
        restored = backend.set_film_meta(backend.FilmMetaBody(
            work_dir=str(legacy_path), starred=False, archived=False))
        wd = Path(restored["work_dir"])
        self.assertEqual(wd, self.output_dir / "rendering" / legacy_path.name)
        film = self._listed(wd)
        self.assertFalse(film["starred"])
        self.assertFalse(film["archived"])

    def test_archive_takes_precedence_over_approval_and_restores_it(self):
        wd = self._film("approved-film")
        (wd / "job_config.json").write_text(json.dumps({"publish_approved": True}))
        for archived, category in ((True, "archived"), (False, "approved")):
            result = backend.set_film_meta(backend.FilmMetaBody(work_dir=str(wd), archived=archived))
            self.assertEqual(Path(result["work_dir"]), self.output_dir / category / wd.name)

    def test_busy_film_cannot_move(self):
        wd = self._film("busy")
        with mock.patch.object(backend, "_film_edit_busy", return_value=True):
            with self.assertRaises(HTTPException) as caught:
                backend.set_film_meta(backend.FilmMetaBody(work_dir=str(wd), archived=True))
        self.assertEqual(caught.exception.status_code, 409)
        self.assertTrue(wd.exists())
        self.assertFalse((wd / "job_config.json").exists())

    def test_reparent_refiles_styled_projects_and_retries_a_busy_film(self):
        styles = [{"name": "Stories"}, {"name": "Kids"}, {"name": "Shorts", "parent": "Stories"}]
        cfg = {"styles": styles}
        with mock.patch.object(backend, "_filed_style_topology", None), \
             mock.patch.object(app, "load_config", return_value=cfg):
            jobs = []
            for name in ("free", "busy"):
                wd = self._film(name)
                (wd / "job_config.json").write_text(json.dumps({"style_name": "Shorts"}))
                (wd.parent / f"{wd.name}.mp4").write_bytes(b"film")
                filed = app._move_library_job(wd, "rendering")
                self.assertEqual(filed.parent, self.output_dir / "rendering" / "Stories" / "Shorts")
                jobs.append(filed)
            flat = self._film("legacy")
            (flat / "job_config.json").write_text(json.dumps({"style_name": "Shorts"}))
            backend._sync_style_folders(cfg)
            # A new draft can still be writing its brief when the topology changes.
            drafting = jobs[0].parent / "drafting"
            drafting.mkdir()
            (drafting / "song.json").write_text("{}")
            styles[-1]["parent"] = "Kids"
            free, busy = jobs
            new_parent = self.output_dir / "rendering" / "Kids" / "Shorts"
            with backend._reassemble_lock(busy):
                backend._sync_style_folders(cfg)
            self.assertTrue(busy.is_dir())
            self.assertFalse(free.exists())
            self.assertEqual((new_parent / "free.mp4").read_bytes(), b"film")
            self.assertTrue(drafting.is_dir())
            (drafting / "create_brief.json").write_text(json.dumps({"style_name": "Shorts"}))
            backend._sync_style_folders(cfg)
            self.assertTrue((new_parent / drafting.name / "song.json").is_file())
            self.assertEqual(app._resolve_library_path(busy), new_parent / busy.name)
            self.assertTrue(flat.is_dir())
            with mock.patch.object(app.video_library, "iter_jobs", side_effect=AssertionError("unexpected scan")):
                backend._sync_style_folders(cfg)

    def test_category_and_nested_assets_are_never_deletion_targets(self):
        wd = self.output_dir / "archived" / "film"
        nested = wd / "localize"
        nested.mkdir(parents=True)
        for path in (wd.parent, nested):
            for endpoint in (backend.delete_job, backend.delete_film):
                with self.assertRaises(HTTPException):
                    endpoint(backend.JobActionBody(work_dir=str(path)))
        self.assertTrue(nested.is_dir())

    def test_title_defaults_to_folder_label(self):
        wd = self._film("kids-film-20260101-120000")
        film = self._listed(wd)
        self.assertEqual(film["title"], film["label"])

    def test_rename_updates_title_everywhere(self):
        wd = self._film("kids-film")
        backend.set_film_meta(backend.FilmMetaBody(
            work_dir=str(wd), title="A Better Name"))
        jc = json.loads((wd / "job_config.json").read_text())
        self.assertEqual(jc["video_title"], "A Better Name")
        film = self._listed(wd)
        self.assertEqual(film["title"], "A Better Name")
        self.assertNotEqual(film["label"], "A Better Name")  # folder untouched
        # The durable record took it too — publish prefill reads this back.
        self.assertEqual(backend._video_title_for(wd), "A Better Name")
        self.assertTrue((wd / "combined.mp4").exists())
        self.assertEqual(wd.name, "kids-film")

    def test_rename_rejects_empty_title(self):
        wd = self._film("kids-film")
        with self.assertRaises(HTTPException):
            backend.set_film_meta(backend.FilmMetaBody(work_dir=str(wd), title="   "))

    def test_meta_rejects_paths_outside_output(self):
        with self.assertRaises(HTTPException):
            backend.set_film_meta(backend.FilmMetaBody(work_dir="/etc", starred=True))
        with self.assertRaises(HTTPException):
            backend.set_film_meta(backend.FilmMetaBody(
                work_dir=str(self.output_dir), starred=True))

    def test_publish_sweep_skips_archived(self):
        wd = self._film("kids-film")
        (wd / "job.json").write_text(json.dumps({"status": "done"}))
        targets = ({"enabled": True}, {"enabled": False})
        with mock.patch.object(backend, "_publish_targets_for_job",
                               return_value=targets), \
             mock.patch.object(backend.pq, "add_item", return_value=True) as add:
            backend.set_film_meta(backend.FilmMetaBody(work_dir=str(wd), archived=True))
            self.assertEqual(backend._enqueue_finished_for_publish(recent_only=False), 0)
            add.assert_not_called()
            backend.set_film_meta(backend.FilmMetaBody(work_dir=str(wd), archived=False))
            self.assertEqual(backend._enqueue_finished_for_publish(recent_only=False), 1)
            add.assert_called_once()


if __name__ == "__main__":
    unittest.main()
