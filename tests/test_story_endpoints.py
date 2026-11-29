"""Story-first backend flow (webapp/backend/main.py) — the only way a script
is written.

Phase 1 (_do_story_generate) persists story.json + brief with phase
"story_review"; phase 2 (_do_story_divide) merges review edits and persists the
scenes into the SAME work dir. _do_script_generate chains both headless for
automation callers. The FORMAT decides how the story is staged: narrated,
acted, or a mix.
"""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("HOME", tempfile.mkdtemp(prefix="spielbot-test-home-"))

import webapp.backend.main as backend  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from pipeline.llm import Scene  # noqa: E402
from pipeline.orchestrator import DurableStore  # noqa: E402
from scriptstub import stub_script  # noqa: E402
from test_styles import TempConfigCase, _style  # noqa: E402


def _fake_story(n_scenes=4):
    return {
        "version": 1, "topic": "Test topic", "video_title": "", "n_scenes": n_scenes,
        "outline": [{"chapter": 1, "title": "Ch 1", "summary": "s", "scenes": n_scenes}],
        "chapters": [{"chapter": 1, "title": "Ch 1", "summary": "s",
                      "scenes": n_scenes, "text": "Original chapter prose."}],
        "critique": {"verdict": "pass", "notes": [], "chapters": []},
        "style": "story style", "music": "story music", "characters": [],
        "status": "draft", "created_at": 1.0, "updated_at": 1.0,
    }


def _fake_scenes(n):
    return [Scene(id=i, title=f"S{i}", image_prompt="img", video_prompt="vid",
                  narration=f"Narration {i}.") for i in range(1, n + 1)]


class StoryEndpointTests(TempConfigCase):
    def setUp(self):
        super().setUp()
        self.write_config({
            "styles": [_style("Hero"), _style("Plain")],
            "default_style": "Plain",
            "characters": [],
            "characters_migrated_v2": True,
        })
        mock.patch.object(backend.gapp, "OUTPUT_DIR", self.output_dir).start()
        mock.patch.object(backend, "_describe_in_background").start()
        self.addCleanup(mock.patch.stopall)

    # ── the format decides how the story is staged ───────────────────────────

    def test_narration_asks_for_no_dialogue(self):
        self.assertIsNone(backend._build_dialogue_note("narration", []))
        self.assertIsNone(backend._story_format_note("narration"))

    def test_music_persistence_keeps_scene_decisions_without_style_prefix(self):
        cfg = backend.gapp.load_config()
        ss = backend.gapp.style_settings(cfg, "Hero")
        shot = "An empty room with an amber lamp, photographed in muted grey."
        scene = Scene(id=1, title="Room", image_prompt=shot, video_prompt="Light flickers.",
                      narration="", mode="silent", metadata_extra={"singing": True, "cast": []})
        result = backend._persist_generated_script(
            backend.GenerateScriptBody(video_title="Music", style_name="Hero", format="song"),
            cfg, ss, "Music", [scene], "", ss["visual_style"], [])
        rows = json.loads((Path(result["work_dir"]) / "script.json").read_text())
        self.assertEqual(rows[0]["image_prompt"], shot)

    def test_an_acted_format_carries_its_note_into_both_phases(self):
        body = backend.GenerateScriptBody(video_title="Dlg", topic="A topic",
                                          n_scenes=2, style_name="Hero",
                                          format="dialogue")
        with mock.patch.object(backend.story_mode, "generate_story",
                               return_value=_fake_story(2)) as gen, \
             mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(2), "m", "st", [])) as div:
            backend._do_script_generate(body)
        # the draft learns only WHO tells the story — people who can speak —
        # with none of the scene schema or clip budgets …
        draft_note = gen.call_args.kwargs["dialogue_note"]
        self.assertIn("PERFORMED STORY", draft_note)
        self.assertNotIn("HARD BUDGET", draft_note)
        # … the division is where the acted scene schema and budgets bind
        divide_note = div.call_args.kwargs["dialogue_note"]
        self.assertIn("ACTED SCENES", divide_note)
        self.assertIn("HARD BUDGET", divide_note)

    def test_divide_note_keeps_topic_instructions_and_mixing(self):
        # the narrator's own beats (e.g. a topic-requested self-introduction)
        # survive the mode balance, and a mixed film must actually mix
        dlg = backend._build_dialogue_note("dialogue", ["Kinho"])
        self.assertIn("TOPIC/DIRECTION outranks", dlg)
        mixed = backend._build_dialogue_note("mixed", ["Kinho"])
        self.assertIn("TOPIC/DIRECTION outranks", mixed)
        self.assertIn("actually MIX", mixed)
        self.assertIn("MIXED STORY", backend._story_format_note("mixed"))

    def test_an_all_acted_film_is_measured_in_clips_not_words(self):
        # 1 minute of narration is ~10 scenes of words; 1 minute of acted film
        # is 6 clips of ten seconds.
        body = backend.GenerateScriptBody(video_title="Dlg", topic="t",
                                          minutes=1.0, style_name="Hero",
                                          format="dialogue")
        with mock.patch.object(backend.story_mode, "generate_story",
                               return_value=_fake_story(6)) as gen, \
             mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(6), "m", "st", [])):
            backend._do_script_generate(body)
        self.assertEqual(gen.call_args.args[1], 6)

    def test_the_silent_format_stages_a_film_told_in_pictures(self):
        body = backend.GenerateScriptBody(video_title="Sil", topic="t", minutes=1.0,
                                          style_name="Hero", format="silent")
        with mock.patch.object(backend.story_mode, "generate_story",
                               return_value=_fake_story(6)) as gen, \
             mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(6), "m", "st", [])) as div:
            backend._do_script_generate(body)
        # measured in clips, like an acted film — there is no narration to time
        self.assertEqual(gen.call_args.args[1], 6)
        self.assertIn("SILENT STORY", gen.call_args.kwargs["dialogue_note"])
        divide_note = div.call_args.kwargs["dialogue_note"]
        self.assertIn("SILENT FILM", divide_note)
        self.assertIn('mode "silent"', divide_note)
        # a spoken beat is still possible, so the dialogue schema comes along …
        self.assertIn('"lines"', divide_note)
        # … but nobody narrates it
        self.assertIn('NEVER use "narration"', divide_note)

    def test_the_direction_can_steer_the_mode_balance(self):
        # "mostly silent, one exchange at the end" used to lose to the
        # must-mix rule; the direction outranks the balance in both directions.
        mixed = backend._build_dialogue_note("mixed", ["Kinho"])
        self.assertIn("mostly silent scenes", mixed)
        self.assertIn("the way it asks", mixed)

    # ── the library cast is opt-in, by naming it ─────────────────────────────

    def _catalogue_run(self, topic):
        """Draft + divide an acted film with one catalogue character on the
        style, returning the two mocked calls."""
        self.write_config({
            "styles": [_style("Hero")], "default_style": "Hero",
            "characters": [{"id": "char_k", "name": "Kinho", "description": "a man"}],
            "characters_migrated_v2": True, "characters_scoped_v3": True,
        })
        body = backend.GenerateScriptBody(video_title="Dlg", topic=topic, n_scenes=2,
                                          style_name="Hero", format="dialogue")
        story = _fake_story(2)
        story["chapters"][0]["text"] = topic
        with mock.patch.object(backend.story_mode, "generate_story",
                               return_value=story) as gen, \
             mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(2), "m", "st", [])) as div:
            backend._do_script_generate(body)
        return gen, div

    def test_an_unnamed_catalogue_character_never_reaches_the_prompts(self):
        # an acted story needs a cast, but it invents its own — the library is
        # not cast into every film just for being there
        gen, div = self._catalogue_run("The history of salt")
        self.assertIsNone(gen.call_args.kwargs["character_sheet"])
        self.assertIsNone(div.call_args.kwargs["character_sheet"])
        self.assertNotIn("Kinho", div.call_args.kwargs["dialogue_note"])

    def test_naming_a_catalogue_character_casts_them(self):
        gen, div = self._catalogue_run("A day with Kinho")
        self.assertIn("Kinho: a man", gen.call_args.kwargs["character_sheet"])
        self.assertIn("Kinho: a man", div.call_args.kwargs["character_sheet"])
        self.assertIn("Kinho", div.call_args.kwargs["dialogue_note"])

    # ── phase 1: story generate ──────────────────────────────────────────────

    def test_story_generate_persists_draft(self):
        body = backend.GenerateScriptBody(video_title="My Story", topic="A topic",
                                          n_scenes=4, style_name="Hero")
        with mock.patch.object(backend.story_mode, "generate_story",
                               return_value=_fake_story(4)) as gen:
            res = backend._do_story_generate(body)
        self.assertEqual(gen.call_count, 1)
        wd = Path(res["work_dir"])
        story = json.loads((wd / "story.json").read_text())
        self.assertEqual(story["status"], "draft")
        brief = json.loads((wd / "create_brief.json").read_text())
        self.assertEqual(brief["format"], "narration")
        self.assertEqual(brief["n_scenes"], 4)
        self.assertEqual(res["story"]["chapters"][0]["text"], "Original chapter prose.")
        store = DurableStore.default()
        try:
            job = store.get_job(res["job_id"])
            self.assertEqual(json.loads(job["config_json"])["phase"], "story_review")
        finally:
            store.close()
        # no scenes yet — the divide step writes script.json
        self.assertFalse((wd / "script.json").exists())

    # ── phase 2: divide ──────────────────────────────────────────────────────

    def _draft(self, n_scenes=4):
        body = backend.GenerateScriptBody(video_title="My Story", topic="A topic",
                                          n_scenes=n_scenes, style_name="Hero")
        with mock.patch.object(backend.story_mode, "generate_story",
                               return_value=_fake_story(n_scenes)):
            return backend._do_story_generate(body)

    def test_divide_merges_edits_and_persists_same_work_dir(self):
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        divide_body = backend.DivideStoryBody(
            work_dir=str(wd),
            chapters=[backend.StoryChapterEdit(chapter=1, text="EDITED prose.")])
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])) as div:
            res = backend._do_story_divide(divide_body)
        # edited text reached divide_story and was persisted
        story_arg = div.call_args.args[0]
        self.assertEqual(story_arg["chapters"][0]["text"], "EDITED prose.")
        story = json.loads((wd / "story.json").read_text())
        self.assertEqual(story["chapters"][0]["text"], "EDITED prose.")
        self.assertEqual(story["status"], "divided")
        # same work dir and job id as the draft
        self.assertEqual(res["work_dir"], str(wd))
        self.assertEqual(res["job_id"], draft["job_id"])
        self.assertEqual(len(res["scenes"]), 4)
        self.assertTrue((wd / "script.json").exists())
        self.assertEqual(res["create_brief"]["format"], "narration")

    def test_divide_with_new_profile_refiles_and_releases_lock_before_auto_start(self):
        draft = self._draft(2)
        original = Path(draft["work_dir"])

        def enqueue(body):
            wd = Path(body.work_dir)
            self.assertEqual(wd.parent, self.output_dir / "scripts" / "Plain")
            self.assertEqual(body.style_name, "Plain")
            self.assertTrue(body.approved)
            lock = backend._reassemble_lock(wd)
            self.assertTrue(lock.acquire(blocking=False))
            lock.release()
            return {"queue_item_id": "queue-id"}

        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(2), "", "", [])), \
             mock.patch.object(backend, "queue_from_job", side_effect=enqueue):
            res = backend._do_story_divide(backend.DivideStoryBody(
                work_dir=str(original), style_name="Plain", auto_approve=True))
        self.assertEqual(res["job_id"], draft["job_id"])
        self.assertFalse(original.exists())
        self.assertTrue((Path(res["work_dir"]) / "story.json").is_file())
        self.assertEqual(res["queue_item_id"], "queue-id")

    def test_existing_song_moves_when_its_story_selects_a_different_style(self):
        original = backend.gapp._script_work_dir("My Song", "Hero")
        (original / "song.json").write_text(json.dumps({"lyrics": "Words", "singer": ""}))
        body = backend.GenerateScriptBody(video_title="My Song", work_dir=str(original),
                                          n_scenes=2, style_name="Plain", format="Song")
        with mock.patch.object(backend.story_mode, "generate_story", return_value=_fake_story(2)):
            res = backend._do_story_generate(body)
        wd = Path(res["work_dir"])
        self.assertEqual(wd.parent, self.output_dir / "scripts" / "Plain")
        self.assertFalse(original.exists())
        self.assertEqual(json.loads((wd / "song.json").read_text())["lyrics"], "Words")
        self.assertTrue((wd / "story.json").is_file())

    def test_removed_character_is_not_restored_from_cast_brief_or_song(self):
        for edit_path in ("divide", "save", "legacy"):
            with self.subTest(edit_path=edit_path):
                draft = self._draft(2)
                wd = Path(draft["work_dir"])
                self._singing_cfg()
                story = _fake_story(2)
                story["characters"] = [{"name": "Ada", "description": "a singer"},
                                       {"name": "Ben", "aliases": ["Benny"], "description": "a drummer"}]
                story["chapters"][0]["text"] = "Ada joins Benny on stage."
                backend._story_path(wd).write_text(json.dumps(story))
                backend._write_create_brief(wd, {"style_name": "Pop", "format": "song",
                                                  "topic": "Ada sings with Ben"})
                (wd / "song.json").write_text(json.dumps({
                    "singer": "Ada", "vocalist": "female vocalist", "lyrics": "[Verse]\nHello"}))
                edits = [backend.StoryChapterEdit(chapter=1, text="Benny plays alone on stage.")]
                if edit_path == "save":
                    backend.save_job_story(draft["job_id"], backend.StorySaveBody(chapters=edits))
                elif edit_path == "legacy":
                    # Older saved drafts still contain the original hidden cast.
                    story["chapters"][0]["text"] = edits[0].text
                    backend._story_path(wd).write_text(json.dumps(story))
                with mock.patch.object(backend.story_mode, "divide_story",
                                       return_value=(_fake_scenes(2), "m", "st", [])) as div:
                    backend._do_story_divide(backend.DivideStoryBody(
                        work_dir=str(wd), chapters=edits if edit_path == "divide" else []))
                self.assertEqual([c["name"] for c in div.call_args.args[0]["characters"]], ["Ben"])
                self.assertNotIn("Ada", div.call_args.kwargs["character_sheet"] or "")
                self.assertNotIn("Ada", div.call_args.kwargs["dialogue_note"])
                self.assertIn("Ben", div.call_args.kwargs["dialogue_note"])

    def test_song_picker_reads_new_catalogue_and_current_brief_style(self):
        draft = self._draft(2)
        wd = Path(draft["work_dir"])
        (wd / "song.json").write_text(json.dumps({"style_name": "Plain", "singer": ""}))
        self.assertEqual(backend.get_job_song(draft["job_id"])["singers"], [])
        cfg = self.read_config()
        cfg["characters"] = [
            {"name": "New singer", "description": "a vocalist", "style": "Hero"},
            {"name": "Other singer", "description": "a vocalist", "style": "Plain"},
        ]
        cfg["characters_scoped_v3"] = True
        self.write_config(cfg)
        refreshed = backend.get_job_song(draft["job_id"])
        self.assertEqual([c["name"] for c in refreshed["singers"]], ["New singer"])
        self.assertEqual(refreshed["singer"], "")

    def test_divide_without_draft_404s(self):
        wd = self.output_dir / "no-story-here"
        wd.mkdir()
        with self.assertRaises(HTTPException) as ctx:
            backend._do_story_divide(backend.DivideStoryBody(work_dir=str(wd)))
        self.assertEqual(ctx.exception.status_code, 404)

    def test_divide_rejects_path_outside_output_dir(self):
        with self.assertRaises(HTTPException) as ctx:
            backend._do_story_divide(backend.DivideStoryBody(work_dir="/etc"))
        self.assertEqual(ctx.exception.status_code, 400)

    # ── redraft: retell the story at a new scene count ───────────────────────

    def test_redraft_merges_edits_persists_story_and_brief(self):
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        body = backend.StoryRedraftBody(
            n_scenes=10,
            chapters=[backend.StoryChapterEdit(chapter=1, text="EDITED before redraft.")])
        with mock.patch.object(backend.story_mode, "redraft_story",
                               return_value=_fake_story(10)) as rd:
            res = backend._do_story_redraft(draft["job_id"], body)
        # the (edited) story and the new count reached redraft_story
        story_arg, n_arg = rd.call_args.args
        self.assertEqual(story_arg["chapters"][0]["text"], "EDITED before redraft.")
        self.assertEqual(n_arg, 10)
        # redrafted story persisted; the brief follows the new count
        on_disk = json.loads((wd / "story.json").read_text())
        self.assertEqual(on_disk["n_scenes"], 10)
        brief = json.loads((wd / "create_brief.json").read_text())
        self.assertEqual(brief["n_scenes"], 10)
        self.assertEqual(res["n_scenes"], 10)

    def test_redraft_without_a_length_keeps_the_drafts_own_plan(self):
        """A guided redraft ("tell it how", no new length) retells the story at
        the length it has — a song film's plan is the song's real length, which
        the narrator-cadence arithmetic would never reproduce."""
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        story = json.loads((wd / "story.json").read_text())
        story["scene_plan"] = {"n_scenes": 4, "minutes": 0.67, "scene_secs_target": 10.0}
        (wd / "story.json").write_text(json.dumps(story))
        body = backend.StoryRedraftBody(instruction="the singer is a man")
        with mock.patch.object(backend.story_mode, "redraft_story",
                               return_value=_fake_story(4)) as rd:
            backend._do_story_redraft(draft["job_id"], body)
        story_arg, n_arg = rd.call_args.args
        self.assertEqual(n_arg, 4)
        self.assertEqual(rd.call_args.kwargs["scene_plan"]["scene_secs_target"], 10.0)
        self.assertEqual(rd.call_args.kwargs["instruction"], "the singer is a man")

    def test_redraft_of_a_song_film_carries_the_lyrics_and_the_singer(self):
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        brief = json.loads((wd / "create_brief.json").read_text())
        brief["format"] = "song"
        (wd / "create_brief.json").write_text(json.dumps(brief))
        (wd / "song.json").write_text(json.dumps({
            "lyrics": "[Verse]\nRain on the tracks", "caption": "c",
            "vocalist": "adult male vocalist, Australian", "singer": ""}))
        with mock.patch.object(backend.story_mode, "redraft_story",
                               return_value=_fake_story(4)) as rd:
            backend._do_story_redraft(draft["job_id"],
                                      backend.StoryRedraftBody(instruction="set it at night"))
        note = rd.call_args.kwargs["dialogue_note"]
        self.assertIn("Rain on the tracks", note)
        self.assertIn("adult male vocalist, Australian", note)
        self.assertIn("invent this one performer", note)

    def test_redraft_rejects_bad_count_and_missing_draft(self):
        draft = self._draft(4)
        # (no length and no count is a retell at the draft's own length, above)
        with self.assertRaises(HTTPException) as ctx:
            backend._do_story_redraft(draft["job_id"],
                                      backend.StoryRedraftBody(n_scenes=-1))
        self.assertEqual(ctx.exception.status_code, 400)
        with self.assertRaises(HTTPException) as ctx:
            backend._do_story_redraft(draft["job_id"],
                                      backend.StoryRedraftBody(n_scenes=201))
        self.assertEqual(ctx.exception.status_code, 400)
        # a classic script (no story.json) 404s
        wd = self.output_dir / "classic-script"
        wd.mkdir()
        (wd / "script.json").write_text("[]")
        job_id = backend.job_id_from_work_dir(wd)
        with self.assertRaises(HTTPException) as ctx:
            backend._do_story_redraft(job_id, backend.StoryRedraftBody(n_scenes=10))
        self.assertEqual(ctx.exception.status_code, 404)

    # ── the song's lead singer follows the voice it is sung by ───────────────

    def _singing_cfg(self):
        self.write_config({
            "styles": [_style("Pop")], "default_style": "Pop",
            "characters": [
                {"name": "Ada", "description": "a tall singer", "gender": "female",
                 "age": "young", "enabled": True},
                {"name": "Ben", "description": "a drummer", "gender": "male",
                 "age": "adult", "enabled": True},
            ],
            "characters_migrated_v2": True,
            "voices": [{"name": "Rob", "path": "/x", "gender": "male", "age": "mature",
                        "tone": "gravelly"}],
        })
        cfg = backend.gapp.load_config()
        return cfg, backend.gapp.style_settings(cfg, "Pop")

    def test_existing_song_singer_keeps_canonical_wardrobe_by_default(self):
        cfg, ss = self._singing_cfg()
        note = backend._song_singer_story_note(
            cfg, ss, {"singer": "Ada", "vocalist": "young female vocalist"})
        self.assertIn("THE LEAD SINGER IS Ada", note)
        self.assertIn("keep the existing character's canonical clothing and colours", note)
        self.assertIn("Only change their clothes when the user's directions", note)
        self.assertNotIn("do not fall back to their usual", note)
        self.assertNotIn("fresh for THIS video", note)

    def test_new_song_performer_still_gets_one_consistent_outfit(self):
        cfg, ss = self._singing_cfg()
        note = backend._song_singer_story_note(
            cfg, ss, {"vocalist": "adult male vocalist, Australian"})
        self.assertIn("invent this one performer", note)
        self.assertIn("ONE distinctive outfit for this new performer", note)
        self.assertNotIn("existing character's canonical clothing", note)

    def test_lead_singer_is_dropped_when_the_vocalist_line_changes_sex(self):
        cfg, ss = self._singing_cfg()
        # as drafted: Ada, described as herself — she stays
        char, desc = backend._song_lead_singer(
            cfg, ss, {"singer": "Ada", "vocalist": "young female vocalist"})
        self.assertEqual(char["name"], "Ada")
        self.assertEqual(desc, "young female vocalist")
        # the user re-describes the singer as a man — Ada can't be him
        char, desc = backend._song_lead_singer(
            cfg, ss, {"singer": "Ada", "vocalist": "adult male vocalist, Australian"})
        self.assertIsNone(char)
        self.assertEqual(desc, "adult male vocalist, Australian")
        note = backend._song_singer_story_note(
            cfg, ss, {"singer": "Ada", "vocalist": "adult male vocalist, Australian"})
        self.assertNotIn("Ada", note)
        self.assertIn("adult male vocalist, Australian", note)
        self.assertIn("invent this one performer", note)
        # a wording tweak that keeps her sex keeps her
        char, _ = backend._song_lead_singer(
            cfg, ss, {"singer": "Ada", "vocalist": "young female vocalist, smoky voice"})
        self.assertEqual(char["name"], "Ada")

    def test_lead_singer_follows_the_singing_voice_over_the_vocalist_line(self):
        cfg, ss = self._singing_cfg()
        # generated with (or re-voiced as) the male library voice: that is
        # what the track sounds like, whatever the Vocalist line still says
        for key in ("voice", "sung_as"):
            char, desc = backend._song_lead_singer(
                cfg, ss, {"singer": "Ada", "vocalist": "young female vocalist", key: "Rob"})
            self.assertIsNone(char, key)
            self.assertIn("mature male vocalist", desc)
        # the picker's explicit choice of a matching character is honoured
        char, _ = backend._song_lead_singer(
            cfg, ss, {"singer": "Ben", "vocalist": "young female vocalist", "voice": "Rob"})
        self.assertEqual(char["name"], "Ben")

    def test_song_draft_casts_a_singer_of_the_picked_voices_sex(self):
        cfg, ss = self._singing_cfg()
        for _ in range(5):
            name, desc = backend._pick_song_singer(cfg, ss, "a song", voice="Rob")
            self.assertEqual(name, "Ben")
            self.assertIn("adult male vocalist", desc)
            self.assertIn("gravelly voice", desc)
        # no voice picked: either may be cast, described as themselves
        name, desc = backend._pick_song_singer(cfg, ss, "a song about Ada")
        self.assertEqual((name, desc), ("Ada", "young female vocalist"))

    # ── headless chain ───────────────────────────────────────────────────────

    def test_do_script_generate_chains_both_phases_headless(self):
        body = backend.GenerateScriptBody(video_title="Auto Story", topic="A topic",
                                          n_scenes=4, style_name="Hero")
        with mock.patch.object(backend.story_mode, "generate_story",
                               return_value=_fake_story(4)) as gen, \
             mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])) as div:
            res = backend._do_script_generate(body)
        self.assertEqual(gen.call_count, 1)
        self.assertEqual(div.call_count, 1)
        wd = Path(res["work_dir"])
        self.assertTrue((wd / "story.json").exists())
        self.assertTrue((wd / "script.json").exists())
        self.assertEqual(len(res["scenes"]), 4)

    # ── draft persistence: resume, listing, loading, forking ─────────────────

    def test_save_story_persists_edits_and_ignores_blank(self):
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        res = backend.save_job_story(draft["job_id"], backend.StorySaveBody(
            chapters=[backend.StoryChapterEdit(chapter=1, text="Kept for later."),
                      backend.StoryChapterEdit(chapter=99, text="no such chapter")]))
        self.assertEqual(res["chapters"][0]["text"], "Kept for later.")
        on_disk = json.loads((wd / "story.json").read_text())
        self.assertEqual(on_disk["chapters"][0]["text"], "Kept for later.")
        # a blank edit must not wipe the saved text
        backend.save_job_story(draft["job_id"], backend.StorySaveBody(
            chapters=[backend.StoryChapterEdit(chapter=1, text="  ")]))
        on_disk = json.loads((wd / "story.json").read_text())
        self.assertEqual(on_disk["chapters"][0]["text"], "Kept for later.")

    def test_list_jobs_marks_story_drafts(self):
        draft = self._draft(4)
        rows = backend.list_jobs()["scripts"]
        by_wd = {r["work_dir"]: r for r in rows}
        self.assertTrue(by_wd[draft["work_dir"]]["story_draft"])
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])):
            backend._do_story_divide(backend.DivideStoryBody(work_dir=draft["work_dir"]))
        rows = backend.list_jobs()["scripts"]
        by_wd = {r["work_dir"]: r for r in rows}
        self.assertFalse(by_wd[draft["work_dir"]]["story_draft"])

    def test_load_script_opens_a_draft_with_zero_scenes(self):
        draft = self._draft(4)
        res = backend.load_script(work_dir=draft["work_dir"])
        self.assertEqual(res["scenes"], [])
        self.assertEqual(res["work_dir"], draft["work_dir"])

    def test_divide_forks_when_scenes_already_exist(self):
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])):
            first = backend._do_story_divide(backend.DivideStoryBody(work_dir=str(wd)))
            original_script = (wd / "script.json").read_text()
            second = backend._do_story_divide(backend.DivideStoryBody(
                work_dir=str(wd),
                chapters=[backend.StoryChapterEdit(chapter=1, text="FORKED prose.")]))
        # the re-divide landed in a fresh work dir; the original is untouched
        self.assertNotEqual(second["work_dir"], first["work_dir"])
        self.assertEqual((wd / "script.json").read_text(), original_script)
        self.assertEqual(json.loads((wd / "story.json").read_text())["chapters"][0]["text"],
                         "Original chapter prose.")
        fork_wd = Path(second["work_dir"])
        self.assertTrue((fork_wd / "script.json").exists())
        fork_story = json.loads((fork_wd / "story.json").read_text())
        self.assertEqual(fork_story["chapters"][0]["text"], "FORKED prose.")
        self.assertEqual(fork_story["status"], "divided")
        self.assertNotEqual(second["job_id"], first["job_id"])

    # ── chained plan, unchained render ───────────────────────────────────────

    def _chained_draft(self):
        self.write_config({
            "styles": [_style("Hero", video_engine="minimax-h3-turbo", h3_chain_scenes=True)],
            "default_style": "Hero", "characters": [], "characters_migrated_v2": True,
        })
        body = backend.GenerateScriptBody(video_title="Tides", topic="A topic",
                                          minutes=1.25, style_name="Hero")
        with mock.patch.object(backend.story_mode, "generate_story",
                               # the real draft stores its plan on the story
                               side_effect=lambda topic, n, **kw: {
                                   **_fake_story(n), "scene_plan": kw["scene_plan"]}):
            draft = backend._do_story_generate(body)
        return draft, Path(draft["work_dir"])

    def _set_chain(self, on, engine="minimax-h3-turbo"):
        self.write_config({
            "styles": [_style("Hero", video_engine=engine, h3_chain_scenes=on)],
            "default_style": "Hero", "characters": [], "characters_migrated_v2": True,
        })

    def test_story_flags_a_chained_plan_the_style_no_longer_chains(self):
        # Chained scenes switched off after the story was planned for ~23 s
        # chained takes: each scene would outrun its single ~15 s H3 clip.
        draft, wd = self._chained_draft()
        self.assertIsNone(backend.get_job_story(draft["job_id"])["chain_mismatch"])
        self._set_chain(False)
        mm = backend.get_job_story(draft["job_id"])["chain_mismatch"]
        self.assertIsNotNone(mm)
        self.assertGreater(mm["planned_secs"], mm["clip_secs"])
        self.assertGreater(mm["replan_scenes"], mm["planned_scenes"])
        self.assertLessEqual(mm["replan_secs"], mm["clip_secs"])
        # the flag is computed, never written into story.json
        self.assertNotIn("chain_mismatch", json.loads((wd / "story.json").read_text()))

    def test_long_chained_scenes_are_fine_on_ltx(self):
        # LTX renders up to 40 s in one pass, so the long scenes still fit.
        draft, _ = self._chained_draft()
        self._set_chain(False, engine="ltx25")
        self.assertIsNone(backend.get_job_story(draft["job_id"])["chain_mismatch"])

    def test_replan_divide_resizes_scenes_to_unchained_takes(self):
        draft, wd = self._chained_draft()
        with mock.patch.object(backend.story_mode, "divide_story",
                               side_effect=lambda st, **kw: (_fake_scenes(int(st["n_scenes"])),
                                                              "m", "st", [])):
            backend._do_story_divide(backend.DivideStoryBody(work_dir=str(wd)))
            self._set_chain(False)
            mm = backend.get_job_story(draft["job_id"])["chain_mismatch"]
            res = backend._do_story_divide(backend.DivideStoryBody(work_dir=str(wd), replan=True))
        self.assertEqual(len(res["scenes"]), mm["replan_scenes"])
        fork_story = json.loads((Path(res["work_dir"]) / "story.json").read_text())
        self.assertFalse(fork_story["scene_plan"]["chained"])
        self.assertEqual(fork_story["n_scenes"], mm["replan_scenes"])
        # same runtime, just more, shorter scenes
        old_plan = json.loads((wd / "story.json").read_text())["scene_plan"]
        self.assertTrue(old_plan["chained"])
        self.assertIsNone(backend.get_job_story(res["job_id"])["chain_mismatch"])

    def test_fork_carries_cast_and_visual_references(self):
        # A music-video fork was seen losing its location + wardrobe refs and
        # per-script cast (kinho-song-20260816): the fork copied only the song
        # artifacts. The anchors must travel — and the re-divide's own character
        # identification must MERGE with the copied cast, not clobber it.
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])):
            backend._do_story_divide(backend.DivideStoryBody(work_dir=str(wd)))
        # The finished film gained a cast look, a film-wide location and a
        # scene-scoped wardrobe before being re-divided.
        (wd / "characters.json").write_text(json.dumps([
            {"id": "char_aa", "name": "Kinho", "description": "a man",
             "ref_image": "char_aa.png", "voice": "Alto"}]))
        (wd / "characters").mkdir()
        (wd / "characters" / "char_aa.png").write_bytes(b"look")
        (wd / "visuals.json").write_text(json.dumps([
            {"id": "vis_loc", "name": "Studio", "kind": "location",
             "ref_image": "vis_loc.png", "scenes": []},
            {"id": "vis_war", "name": "White shirt", "kind": "wardrobe",
             "character": "Kinho", "ref_image": "vis_war.png", "scenes": [2, 3]}]))
        (wd / "visuals").mkdir()
        (wd / "visuals" / "vis_loc.png").write_bytes(b"studio")
        (wd / "visuals" / "vis_war.png").write_bytes(b"shirt")
        # The re-divide re-identifies Kinho (a fresh look-less entry) and finds
        # a genuinely new face.
        identified = [{"name": "Kinho", "description": "a different look"},
                      {"name": "Novo", "description": "a newcomer"}]
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", identified)), \
             mock.patch.object(backend, "_portraits_in_background"):
            second = backend._do_story_divide(backend.DivideStoryBody(
                work_dir=str(wd),
                chapters=[backend.StoryChapterEdit(chapter=1, text="FORKED prose.")]))
        fork = Path(second["work_dir"])
        # The copied cast keeps its approved look, portrait and voice; only the
        # genuinely new face is added.
        chars = {c["name"]: c for c in json.loads((fork / "characters.json").read_text())}
        self.assertEqual(set(chars), {"Kinho", "Novo"})
        self.assertEqual(chars["Kinho"]["description"], "a man")
        self.assertEqual(chars["Kinho"]["ref_image"], "char_aa.png")
        self.assertEqual(chars["Kinho"]["voice"], "Alto")
        self.assertEqual((fork / "characters" / "char_aa.png").read_bytes(), b"look")
        # The visuals wall travels with its files; the wardrobe's scene scoping
        # is widened to every scene — the fork renumbers scenes, so the old ids
        # no longer name the same beats.
        vis = {v["id"]: v for v in json.loads((fork / "visuals.json").read_text())}
        self.assertEqual(set(vis), {"vis_loc", "vis_war"})
        self.assertEqual(vis["vis_war"]["scenes"], [])
        self.assertEqual((fork / "visuals" / "vis_loc.png").read_bytes(), b"studio")
        self.assertEqual((fork / "visuals" / "vis_war.png").read_bytes(), b"shirt")
        # The source keeps its own scoping untouched.
        src_vis = {v["id"]: v for v in json.loads((wd / "visuals.json").read_text())}
        self.assertEqual(src_vis["vis_war"]["scenes"], [2, 3])

    def test_duplicate_carries_story_draft_across(self):
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])):
            backend._do_story_divide(backend.DivideStoryBody(work_dir=str(wd)))
        dup = backend.duplicate_script(backend.DuplicateScriptBody(work_dir=str(wd)))
        new_wd = Path(dup["work_dir"])
        self.assertNotEqual(new_wd, wd)
        # the prose draft travels with the copy (status "divided" is fine — the
        # Story tab shows for any story.json)
        story = json.loads((new_wd / "story.json").read_text())
        self.assertEqual(story["chapters"][0]["text"], "Original chapter prose.")
        self.assertEqual(story["status"], "divided")

    def test_duplicate_render_queues_the_copy_at_the_new_resolution(self):
        draft = self._draft(4)
        wd = Path(draft["work_dir"])
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])):
            backend._do_story_divide(backend.DivideStoryBody(work_dir=str(wd)))
        target = next(r for r in backend.gapp._RESOLUTIONS
                      if r != backend.gapp._DEFAULT_RESOLUTION)
        with mock.patch.object(backend, "queue_from_job",
                               return_value={"ok": True, "queue_item_id": "q1",
                                             "started": None}) as q:
            res = backend.duplicate_script_and_render(backend.DuplicateRenderBody(
                work_dir=str(wd), resolution=target))
        new_wd = Path(res["work_dir"])
        # a fresh film, not this one — the source render stays as it is
        self.assertNotEqual(new_wd, wd)
        self.assertTrue((new_wd / "script.json").exists())
        # queued approved (so it can auto-start) at the requested resolution
        body = q.call_args.args[0]
        self.assertEqual(body.work_dir, str(new_wd))
        self.assertEqual(body.resolution, target)
        self.assertTrue(body.approved)
        self.assertEqual(res["resolution"], target)
        # and reopening the copy in the Script editor offers the NEW size
        self.assertEqual(backend._read_create_brief(new_wd).get("resolution"), target)

    def test_duplicate_render_rejects_an_unknown_resolution(self):
        draft = self._draft(4)
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])):
            backend._do_story_divide(backend.DivideStoryBody(work_dir=draft["work_dir"]))
        before = sorted(p.name for p in self.output_dir.iterdir())
        with self.assertRaises(HTTPException) as ctx:
            backend.duplicate_script_and_render(backend.DuplicateRenderBody(
                work_dir=draft["work_dir"], resolution="Gigantic (9999×9999)"))
        self.assertEqual(ctx.exception.status_code, 400)
        # nothing was copied on the way to the error
        self.assertEqual(sorted(p.name for p in self.output_dir.iterdir()), before)

    # ── script critic ────────────────────────────────────────────────────────

    def _divided_job(self, n=4):
        draft = self._draft(n)
        with mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(n), "m", "st", [])):
            return backend._do_story_divide(backend.DivideStoryBody(work_dir=draft["work_dir"]))

    def test_critic_applies_rewrite_delete_reorder_then_converges(self):
        job = self._divided_job(4)
        ops_per_pass = [
            {"changed": True, "notes": ["scene 3 repeats scene 2"],
             "rewrites": [{"id": 2, "narration": "Sharper narration."}],
             "deletes": [3], "order": [1, 4, 2]},
            {"changed": False, "notes": ["clean now"], "rewrites": [], "deletes": [], "order": None},
        ]
        with mock.patch.object(backend.story_mode, "critique_scenes",
                               side_effect=ops_per_pass) as crit:
            res = backend._do_critic_run(job["job_id"],
                                         backend.CriticRunBody(until_converged=True))
        self.assertEqual(crit.call_count, 2)
        self.assertTrue(res["converged"])
        self.assertEqual(len(res["passes"]), 2)
        self.assertEqual(res["passes"][0]["deleted"], [3])
        self.assertTrue(res["passes"][0]["reordered"])
        # scenes renumbered 1..3 in the critic's order: old 1, old 4, old 2 (rewritten)
        self.assertEqual([s["id"] for s in res["scenes"]], [1, 2, 3])
        self.assertEqual([s["narration"] for s in res["scenes"]],
                         ["Narration 1.", "Narration 4.", "Sharper narration."])
        script = json.loads((Path(job["work_dir"]) / "script.json").read_text())
        self.assertEqual(len(script), 3)
        self.assertTrue((Path(job["work_dir"]) / "critic.json").exists())

    def test_critic_single_pass_stops_after_one(self):
        job = self._divided_job(4)
        ops = {"changed": True, "notes": [],
               "rewrites": [{"id": 1, "narration": "Pass one."}], "deletes": [], "order": None}
        with mock.patch.object(backend.story_mode, "critique_scenes",
                               return_value=ops) as crit:
            res = backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        self.assertEqual(crit.call_count, 1)
        self.assertFalse(res["converged"])
        self.assertEqual(res["scenes"][0]["narration"], "Pass one.")

    def test_critic_insert_adds_scene_in_place(self):
        job = self._divided_job(3)
        ops = {"changed": True, "notes": [], "rewrites": [], "deletes": [], "order": None,
               "inserts": [{"after": 2, "title": "Bridge", "narration": "Bridge narration.",
                            "image_prompt": "bridge img", "video_prompt": "bridge vid"}]}
        with mock.patch.object(backend.story_mode, "critique_scenes", return_value=ops):
            res = backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        self.assertEqual(res["passes"][0]["added"], 1)
        self.assertEqual([s["id"] for s in res["scenes"]], [1, 2, 3, 4])
        self.assertEqual(res["scenes"][2]["title"], "Bridge")
        self.assertEqual(res["scenes"][2]["narration"], "Bridge narration.")
        self.assertEqual(res["scenes"][3]["narration"], "Narration 3.")

    def test_critic_snapshots_versions_and_restore_rolls_back(self):
        job = self._divided_job(3)
        wd = Path(job["work_dir"])
        ops = {"changed": True, "notes": [], "order": None, "inserts": [],
               "rewrites": [{"id": 1, "narration": "Critic changed this."}], "deletes": [2]}
        with mock.patch.object(backend.story_mode, "critique_scenes", return_value=ops):
            backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        versions = backend.list_job_script_versions(job["job_id"])["versions"]
        self.assertEqual(len(versions), 1)
        self.assertEqual(versions[0]["label"], "before critic pass 1")
        self.assertEqual(versions[0]["scene_count"], 3)
        res = backend.restore_job_script_version(
            job["job_id"], backend.RestoreVersionBody(file=versions[0]["file"]))
        self.assertEqual([s["narration"] for s in res["scenes"]],
                         ["Narration 1.", "Narration 2.", "Narration 3."])
        # the pre-restore state was snapshotted too, so the restore is undoable
        labels = [v["label"] for v in res["versions"]]
        self.assertIn("before restore", labels)
        script = json.loads((wd / "script.json").read_text())
        self.assertEqual(len(script), 3)

    def test_critic_pass_number_accumulates_across_runs(self):
        job = self._divided_job(3)
        seen = []
        def fake(scenes, title, video_title=None, avoid_hint=None, pass_num=1, **kw):
            seen.append(pass_num)
            return {"changed": True, "notes": [], "order": None, "inserts": [],
                    "deletes": [],
                    "rewrites": [{"id": 1, "narration": f"Pass {pass_num}."}]}
        with mock.patch.object(backend.story_mode, "critique_scenes", side_effect=fake):
            backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
            backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        self.assertEqual(seen, [1, 2])

    def test_critic_guardrail_rewrites_visual_prompt_only(self):
        job = self._divided_job(3)
        ops = {"changed": True, "notes": ["human in a robots-only world"],
               "order": None, "inserts": [], "deletes": [],
               "rewrites": [{"id": 2, "image_prompt": "Chrome robot workers on the line."}]}
        captured = {}
        def fake(scenes, title, video_title=None, avoid_hint=None, pass_num=1,
                 direction="", dup_note="", **kw):
            captured["scenes"] = scenes
            if captured.get("done"):
                return {"changed": False, "notes": [], "rewrites": [],
                        "deletes": [], "inserts": [], "order": None}
            captured["done"] = True
            return ops
        with mock.patch.object(backend.story_mode, "critique_scenes", side_effect=fake):
            res = backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        # the critic sees the visual prompts (guardrail input) — including the
        # baked-in visual-style prefix it is told to preserve
        self.assertTrue(captured["scenes"][0]["image_prompt"].endswith("img"))
        self.assertEqual(captured["scenes"][0]["video_prompt"], "vid")
        # ...and a visual-only rewrite lands without touching the narration
        self.assertEqual(res["scenes"][1]["image_prompt"], "Chrome robot workers on the line.")
        self.assertEqual(res["scenes"][1]["narration"], "Narration 2.")

    def test_critic_receives_detected_duplicates_and_direction(self):
        job = self._divided_job(3)
        # plant an unmistakable near-duplicate pair involving the final scene
        store = backend.DurableStore.default()
        try:
            for sid in (1, 3):
                cur = store.get_scene(job["job_id"], sid)
                store.upsert_scene(job["job_id"], sid,
                                   title=cur.get("title") or "",
                                   image_prompt=cur.get("image_prompt") or "",
                                   video_prompt=cur.get("video_prompt") or "",
                                   narration="The empire endures for a thousand more years of light.",
                                   metadata=cur.get("metadata") or {})
        finally:
            store.close()
        captured = {}
        def fake(scenes, title, video_title=None, avoid_hint=None, pass_num=1,
                 direction="", dup_note="", **kw):
            captured.update(direction=direction, dup_note=dup_note)
            return {"changed": False, "notes": [], "rewrites": [], "deletes": [],
                    "inserts": [], "order": None}
        with mock.patch.object(backend.story_mode, "critique_scenes", side_effect=fake):
            res = backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        self.assertIn("scenes 1 and 3", captured["dup_note"])
        self.assertTrue(captured["direction"])
        # critic declined despite the hint → surfaced in the report notes
        self.assertTrue(any("duplicate detector still flags" in n_
                            for n_ in res["passes"][0]["notes"]))

    def test_critic_json_keeps_a_run_history(self):
        job = self._divided_job(4)
        run1 = {"changed": True, "notes": ["tightened scene 2"], "order": None,
                "inserts": [], "deletes": [],
                "rewrites": [{"id": 2, "narration": "Rewritten by run one."}]}
        run2 = {"changed": False, "notes": ["clean"], "rewrites": [],
                "deletes": [], "inserts": [], "order": None}
        with mock.patch.object(backend.story_mode, "critique_scenes", return_value=run1):
            backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        with mock.patch.object(backend.story_mode, "critique_scenes", return_value=run2):
            backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        crit = json.loads((Path(job["work_dir"]) / "critic.json").read_text())
        # the earlier, non-converged run survives the later one
        self.assertEqual(len(crit["runs"]), 2)
        self.assertFalse(crit["runs"][0]["converged"])
        self.assertEqual(crit["runs"][0]["passes"][0]["rewrites"], 1)
        self.assertEqual(crit["runs"][0]["passes"][0]["notes"], ["tightened scene 2"])
        self.assertTrue(crit["runs"][1]["converged"])
        # top-level still describes the latest run
        self.assertTrue(crit["converged"])
        self.assertEqual(crit["total_passes"], 2)

    def test_critic_order_omission_is_treated_as_deletion(self):
        # The critic drops scene 3 by omitting it from `order` (no explicit
        # `deletes`). The omission must take effect, not be silently ignored.
        job = self._divided_job(4)
        ops = {"changed": True, "notes": ["removed the redundant scene 3"],
               "rewrites": [], "deletes": [], "inserts": [], "order": [1, 2, 4]}
        with mock.patch.object(backend.story_mode, "critique_scenes", return_value=ops):
            res = backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        self.assertEqual(res["passes"][0]["deleted"], [3])
        self.assertEqual([s["id"] for s in res["scenes"]], [1, 2, 3])
        self.assertEqual([s["narration"] for s in res["scenes"]],
                         ["Narration 1.", "Narration 2.", "Narration 4."])

    def test_critic_order_omission_cannot_drop_first_or_final_scene(self):
        job = self._divided_job(4)
        # order omits scene 1 (hook) and scene 4 (payoff) — both protected
        ops = {"changed": True, "notes": [], "rewrites": [], "deletes": [],
               "inserts": [], "order": [2, 3]}
        with mock.patch.object(backend.story_mode, "critique_scenes", return_value=ops):
            res = backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        self.assertEqual(len(res["scenes"]), 4)
        self.assertEqual(res["passes"][0]["deleted"], [])

    def test_critic_explicit_delete_of_final_scene_is_refused(self):
        job = self._divided_job(3)
        ops = {"changed": True, "notes": [], "rewrites": [], "inserts": [],
               "order": None, "deletes": [3]}
        with mock.patch.object(backend.story_mode, "critique_scenes", return_value=ops):
            res = backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        self.assertEqual(len(res["scenes"]), 3)
        self.assertEqual(res["passes"][0]["deleted"], [])

    def test_critic_cannot_wipe_the_script_hook_and_payoff_survive(self):
        # A degenerate "delete everything" response: the first and final scenes
        # are protected, so the script can never be emptied.
        job = self._divided_job(4)
        ops = {"changed": True, "notes": [], "rewrites": [], "inserts": [],
               "deletes": [1, 2, 3, 4], "order": None}
        with mock.patch.object(backend.story_mode, "critique_scenes", return_value=ops):
            res = backend._do_critic_run(job["job_id"], backend.CriticRunBody(passes=1))
        self.assertEqual(res["passes"][0]["deleted"], [2, 3])
        self.assertEqual([s["narration"] for s in res["scenes"]],
                         ["Narration 1.", "Narration 4."])

    # ── automation auto-critic ───────────────────────────────────────────────

    def test_music_video_manual_critic_preserves_script_and_history(self):
        job = self._divided_job(4)
        wd = Path(job["work_dir"])
        (wd / "song.json").write_text(json.dumps({"lyrics": "[Verse]\nHello"}))
        script_before = (wd / "script.json").read_bytes()
        report = wd / "critic.json"
        report.write_text('{"passes": []}')
        with mock.patch.object(backend.story_mode, "critique_scenes") as crit, \
             mock.patch.object(backend, "_apply_critic_ops") as apply:
            backend._run_critic_task("music-critic-test", job["job_id"], backend.CriticRunBody())
        task = backend._script_tasks.pop("music-critic-test")
        self.assertEqual(task["status"], "error")
        self.assertIn("disabled for music videos", task["error"])
        crit.assert_not_called()
        apply.assert_not_called()
        self.assertEqual((wd / "script.json").read_bytes(), script_before)
        self.assertEqual(report.read_text(), '{"passes": []}')
        self.assertFalse((wd / "script_versions").exists())

    def test_music_video_auto_critic_is_skipped(self):
        body = backend.GenerateScriptBody(video_title="Song QC", topic="t", n_scenes=4,
                                          style_name="Plain", format="song", auto_critic=True)
        scenes = _fake_scenes(4)
        for scene in scenes:
            scene.mode = "silent"
        with stub_script(scenes), \
             mock.patch.object(backend, "_pick_song_singer", return_value=("", "")), \
             mock.patch.object(backend.story_mode, "write_song",
                               return_value={"lyrics": "[Verse]\nHello", "caption": "folk"}), \
             mock.patch.object(backend, "_do_critic_run") as crit:
            res = backend._do_script_generate(body)
        crit.assert_not_called()
        self.assertEqual(len(res["scenes"]), 4)
        self.assertTrue(all(s["singing"] for s in res["scenes"]))
        windows = [s["song_window"] for s in res["scenes"]]
        self.assertEqual(windows[0][0], 0)
        self.assertTrue(all(a[1] == b[0] for a, b in zip(windows, windows[1:])))
        self.assertEqual((Path(res["work_dir"]) / "lyrics.txt").read_text(), "[Verse]\nHello\n")
        self.assertFalse((Path(res["work_dir"]) / "critic.json").exists())

    def test_auto_critic_runs_before_result_when_flagged(self):
        body = backend.GenerateScriptBody(video_title="Auto QC", topic="t", n_scenes=3,
                                          style_name="Plain", auto_critic=True)
        ops = {"changed": True, "notes": [], "order": None, "inserts": [],
               "deletes": [2],   # a middle scene: first/final are protected
               "rewrites": [{"id": 1, "narration": "Critiqued."}]}
        with stub_script(_fake_scenes(3)), \
             mock.patch.object(backend.story_mode, "critique_scenes",
                               side_effect=[ops, {"changed": False, "notes": [],
                                                  "rewrites": [], "deletes": [],
                                                  "inserts": [], "order": None}]) as crit:
            res = backend._do_script_generate(body)
        self.assertGreaterEqual(crit.call_count, 1)
        # the returned payload reflects the critic's edits (rewrite + delete)
        self.assertEqual(len(res["scenes"]), 2)
        self.assertEqual(res["scenes"][0]["narration"], "Critiqued.")

    def test_auto_critic_off_by_default_and_failure_is_non_fatal(self):
        with stub_script(_fake_scenes(2)), \
             mock.patch.object(backend.story_mode, "critique_scenes") as crit:
            res = backend._do_script_generate(backend.GenerateScriptBody(
                video_title="No QC", topic="t", n_scenes=2, style_name="Plain"))
        crit.assert_not_called()
        self.assertEqual(len(res["scenes"]), 2)
        # and a critic crash never fails script creation
        with stub_script(_fake_scenes(2)), \
             mock.patch.object(backend.story_mode, "critique_scenes",
                               side_effect=RuntimeError("boom")):
            res = backend._do_script_generate(backend.GenerateScriptBody(
                video_title="QC crash", topic="t", n_scenes=2,
                style_name="Plain", auto_critic=True))
        self.assertEqual(len(res["scenes"]), 2)

    def test_auto_critic_covers_headless_story_mode(self):
        body = backend.GenerateScriptBody(video_title="Story QC", topic="t", n_scenes=4,
                                          style_name="Hero", auto_critic=True)
        ops = {"changed": True, "notes": [], "order": None, "inserts": [],
               "deletes": [], "rewrites": [{"id": 2, "narration": "Story critiqued."}]}
        with mock.patch.object(backend.story_mode, "generate_story",
                               return_value=_fake_story(4)), \
             mock.patch.object(backend.story_mode, "divide_story",
                               return_value=(_fake_scenes(4), "m", "st", [])), \
             mock.patch.object(backend.story_mode, "critique_scenes",
                               side_effect=[ops, {"changed": False, "notes": [],
                                                  "rewrites": [], "deletes": [],
                                                  "inserts": [], "order": None}]):
            res = backend._do_script_generate(body)
        self.assertEqual(res["scenes"][1]["narration"], "Story critiqued.")

    # ── story fetch endpoint ─────────────────────────────────────────────────

    def test_get_job_story_roundtrip_and_404_without_a_draft(self):
        draft = self._draft(4)
        story = backend.get_job_story(draft["job_id"])
        self.assertEqual(story["status"], "draft")
        # a script folder with no story.json — e.g. written before story-first
        wd = self.output_dir / "older-script"
        wd.mkdir()
        (wd / "script.json").write_text("[]")
        with self.assertRaises(HTTPException) as ctx:
            backend.get_job_story(backend.job_id_from_work_dir(wd))
        self.assertEqual(ctx.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
