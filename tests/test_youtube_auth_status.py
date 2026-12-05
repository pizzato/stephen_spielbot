"""Channel sign-in, provider availability and pending publishing are distinct states."""
import time
from unittest import mock

import pytest

from pipeline import youtube as yt
from webapp.backend import main as backend


@pytest.fixture
def provider(tmp_path, monkeypatch):
    monkeypatch.setattr(yt, "_auth_cache", {})
    monkeypatch.setattr(yt, "_quota_blocked_until", 0)
    monkeypatch.setattr(yt, "_CONFIG_DIR", tmp_path)
    secrets = tmp_path / "client.json"
    secrets.touch()
    classes, build = mock.Mock(), mock.Mock()
    creds = classes.from_authorized_user_file.return_value
    creds.valid = True
    execute = build.return_value.channels.return_value.list.return_value.execute
    execute.return_value = {"items": [{"id": "UC1", "snippet": {"title": "One"}}]}
    monkeypatch.setattr(yt, "_google_imports", lambda: (classes, mock.Mock(), None, build, None))
    yt._token_path("UC1").touch()
    return str(secrets), creds, execute


def test_quota_changes_override_cached_status_in_both_directions(provider, monkeypatch):
    secrets, _, execute = provider
    assert yt.check_auth_status(secrets, channel="UC1")["status"] == "connected"
    monkeypatch.setattr(yt, "_quota_blocked_until", time.time() + 60)
    quota = yt.check_auth_status(secrets, channel="UC1")
    assert quota["status"] == "unverified" and not quota["connected"]
    assert "quota" in quota["error"]
    assert yt.check_auth_status(secrets, channel="UC2")["status"] == "disconnected"
    execute.assert_called_once()
    monkeypatch.setattr(yt, "_quota_blocked_until", 0)
    assert yt.check_auth_status(secrets, channel="UC1")["connected"]
    assert execute.call_count == 2


def test_new_quota_error_activates_backoff_without_reconnect(provider):
    secrets, _, execute = provider
    execute.side_effect = RuntimeError("quotaExceeded")
    assert yt.check_auth_status(secrets, channel="UC1")["status"] == "unverified"
    assert yt.quota_blocked()
    assert "quota" in yt.check_auth_status(secrets, force=True, channel="UC1")["error"]
    execute.assert_called_once()


@pytest.mark.parametrize(("error", "expected"), [
    (RuntimeError("invalid_grant", {"error": "invalid_grant"}), "disconnected"),
    (ConnectionError("unable to reach Google"), "unverified"),
])
def test_quota_still_distinguishes_refresh_rejection_from_network_failure(
        provider, monkeypatch, error, expected):
    secrets, creds, execute = provider
    monkeypatch.setattr(yt, "_quota_blocked_until", time.time() + 60)
    creds.valid = False
    creds.refresh.side_effect = error
    for _ in range(2):
        assert yt.check_auth_status(secrets, channel="UC1")["status"] == expected
    creds.refresh.assert_called_once()
    execute.assert_not_called()


@pytest.mark.parametrize(("status", "expected"), [(401, "disconnected"), (503, "unverified")])
def test_channel_lookup_rejections(provider, status, expected):
    secrets, _, execute = provider
    exc = RuntimeError("provider error")
    exc.resp = mock.Mock(status=status)
    execute.side_effect = exc
    result = yt.check_auth_status(secrets, channel="UC1")
    assert result["status"] == expected
    assert not result["connected"]


@pytest.mark.parametrize("items", [[], [{"id": "UC2", "snippet": {"title": "Other"}}]])
def test_wrong_or_missing_channel_cannot_relabel_a_saved_channel(provider, items):
    secrets, _, execute = provider
    execute.return_value = {"items": items}
    result = yt.check_auth_status(secrets, channel="UC1")
    assert result["status"] == "disconnected"
    assert result["channel_id"] == ""


def test_legacy_token_must_match_the_channels_existing_identity(provider, monkeypatch):
    secrets, _, _ = provider
    monkeypatch.setattr(yt, "_TOKEN_PATH", yt._token_path("UC1"))
    assert yt.check_auth_status(secrets, channel="default")["status"] == "connected"
    cfg = {"youtube_client_secrets": secrets,
           "youtube_channels": [{"id": "default", "name": "Two", "channel_id": "UC2"}]}
    monkeypatch.setattr(backend.gapp, "load_config", lambda: cfg)
    result = backend.yt_channels()["channels"][0]
    assert result["status"] == "disconnected" and result["name"] == "Two"
    assert not backend._youtube_channel_connected("default")


def test_backfill_preserves_edits_during_a_slow_channel_check(provider, monkeypatch):
    secrets, _, _ = provider
    before = {"youtube_client_secrets": secrets, "youtube_channels": [{"id": "UC1", "name": "Old"}]}
    after = {"youtube_client_secrets": secrets, "youtube_channels": [
        {"id": "UC1", "name": "Old", "language": "pt"}, {"id": "UC3", "name": "Three"}]}
    monkeypatch.setattr(backend.gapp, "load_config", mock.Mock(side_effect=[before, after]))
    saved = mock.Mock()
    monkeypatch.setattr(backend.gapp, "save_config", saved)
    backend.yt_channels()
    saved.assert_called_once_with(after)
    assert after["youtube_channels"] == [
        {"id": "UC1", "name": "One", "language": "pt", "channel_id": "UC1"},
        {"id": "UC3", "name": "Three"},
    ]


@pytest.mark.parametrize("disconnect", [False, True])
def test_refresh_cannot_undo_an_intervening_connection_change(provider, disconnect):
    secrets, creds, _ = provider
    creds.valid = False
    path = yt._token_path("UC1")
    def replace(*_):
        if disconnect:
            yt._remove_credentials("UC1")
        else:
            newer = mock.Mock()
            newer.to_json.return_value = "new login"
            yt._save_credentials("UC1", newer)
    creds.refresh.side_effect = replace
    yt._load_credentials(secrets, "UC1", raise_on_error=True)
    creds.to_json.assert_not_called()
    if disconnect:
        assert not path.exists()
    else:
        assert path.read_text() == "new login"
        assert path.stat().st_mode & 0o777 == 0o600


def test_only_confirmed_disconnects_show_reconnect_banner(provider, monkeypatch):
    secrets, _, _ = provider
    monkeypatch.setattr(yt, "_quota_blocked_until", time.time() + 60)
    monkeypatch.setattr(backend.gapp, "load_config", lambda: {
        "youtube_client_secrets": secrets,
        "youtube_channels": [{"id": "UC1", "name": "One"}, {"id": "UC2", "name": "Two"}]})
    monkeypatch.setattr(backend.pq, "load_queue", lambda: [
        {"youtube": {"status": "pending", "channel": key}} for key in ("UC1", "UC2")])
    assert [c["status"] for c in backend.yt_channels()["channels"]] == ["unverified", "disconnected"]
    assert backend.badges()["youtube_disconnected"] == [{"channel": "UC2", "name": "Two"}]
    assert not backend._youtube_channel_connected("UC1")
