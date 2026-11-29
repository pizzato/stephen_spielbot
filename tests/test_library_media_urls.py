"""Media URLs round-trip the display names used as style folders."""
from urllib.parse import parse_qs, urlsplit

from fastapi.testclient import TestClient

import app
from webapp.backend import main as backend


def test_song_plays_from_style_with_query_punctuation(tmp_path, monkeypatch):
    root = tmp_path / "videos"
    wd = root / "approved" / "R&B + 100% #1?" / "Beyoncé" / "song-film"
    wd.mkdir(parents=True)
    (wd / "song.json").write_text("{}")
    track = wd / "background_music.wav"
    track.write_bytes(b"song from the selected style")
    monkeypatch.setattr(app, "OUTPUT_DIR", root)
    monkeypatch.setattr(app, "_job_work_dir", lambda job_id: wd)

    client = TestClient(backend.api)
    song = client.get("/api/jobs/song-film/song")
    assert song.status_code == 200
    url = song.json()["song_url"]
    assert parse_qs(urlsplit(url).query) == {
        "path": [str(track)], "t": [str(int(track.stat().st_mtime))],
    }
    audio = client.get(url)
    assert audio.status_code == 200
    assert audio.content == track.read_bytes()
