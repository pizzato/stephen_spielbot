import json
import time
from unittest import mock

import pytest
import requests

from pipeline import x
from webapp.backend import main as backend


@pytest.fixture
def me(tmp_path, monkeypatch):
    monkeypatch.setattr(x, "_CONFIG_DIR", tmp_path)
    monkeypatch.setattr(x, "_auth_cache", {})
    fetch = mock.Mock(return_value={"data": {"id": "42", "username": "account"}})
    monkeypatch.setattr(x, "_fetch_me", fetch)
    return fetch


def http_error(code, url, error):
    response = requests.Response()
    response.status_code = code
    response.url = url
    response._content = json.dumps({"error": error}).encode()
    return requests.HTTPError(response=response)


def test_oauth1_is_connected_without_oauth2_app_credentials(me, monkeypatch):
    x._save_token("42", {"auth": "oauth1", "api_key": "key", "api_secret": "secret",
                         "access_token": "access", "access_secret": "private"})
    cfg = {"x_accounts": [{"id": "42", "account_id": "42", "name": "account"}]}
    monkeypatch.setattr(backend.gapp, "load_config", lambda: cfg)
    row, = backend.x_accounts()["accounts"]
    assert row["status"] == "connected" and row["connected"]
    assert "oauth1" in me.call_args.args[0]
    assert backend.x_auth_status("42")["status"] == "connected"
    me.assert_called_once()


@pytest.mark.parametrize(("error", "state"), [
    (http_error(401, x.API_BASE + "/users/me", "Unauthorized"), "disconnected"),
    (http_error(429, x.API_BASE + "/users/me", "Too many requests"), "unverified"),
    (http_error(503, x.API_BASE + "/users/me", "Unavailable"), "unverified"),
    (requests.Timeout("private details"), "unverified"),
])
def test_account_verification_failure(me, error, state):
    x._save_token("42", {"access_token": "test", "expires_at": time.time() + 3600})
    me.side_effect = error
    result = x.check_auth_status("", account="42")
    assert result["status"] == state and not result["connected"]
    assert "private" not in result["error"]


@pytest.mark.parametrize(("error", "state"), [
    (http_error(400, x.TOKEN_URL, "invalid_grant"), "disconnected"),
    (http_error(401, x.TOKEN_URL, "invalid_client"), "unverified"),
    (requests.ConnectionError(), "unverified"),
])
def test_expired_refreshes_distinguish_bad_grants_and_provider_failures(me, monkeypatch, error, state):
    x._save_token("42", {"access_token": "old", "refresh_token": "grant", "expires_at": 0})
    refresh = mock.Mock(side_effect=error)
    monkeypatch.setattr(x.requests, "post", refresh)
    for _ in range(2):
        assert x.check_auth_status("client", account="42")["status"] == state
    refresh.assert_called_once()
    me.assert_not_called()


def test_expired_bearer_needs_client_id_only_for_refresh(me, monkeypatch):
    x._save_token("42", {"access_token": "old", "refresh_token": "grant", "expires_at": 0})
    refresh = mock.Mock()
    monkeypatch.setattr(x.requests, "post", refresh)
    status = x.check_auth_status("", account="42")
    assert status["status"] == "unverified"
    assert "client ID" in status["error"]
    assert x.check_auth_status("", account="43")["status"] == "disconnected"
    me.assert_not_called()
    refresh.assert_not_called()


def test_rejected_access_token_recovers_with_a_working_refresh_grant(me, monkeypatch):
    x._save_token("42", {"access_token": "old", "refresh_token": "grant", "expires_at": time.time() + 3600})
    me.side_effect = [http_error(401, x.API_BASE + "/users/me", "Unauthorized"),
                      {"data": {"id": "42", "username": "account"}}]
    response = mock.Mock()
    response.json.return_value = {"access_token": "fresh", "refresh_token": "rotated"}
    monkeypatch.setattr(x.requests, "post", mock.Mock(return_value=response))
    assert x.check_auth_status("client", account="42")["status"] == "connected"
    assert [call.args[0] for call in me.call_args_list] == [{"bearer": "old"}, {"bearer": "fresh"}]
    assert x._load_token("42")["refresh_token"] == "rotated"


def test_slow_verification_does_not_restore_removed_token(me):
    x._save_token("42", {"access_token": "old", "expires_at": time.time() + 3600})
    def remove(*_):
        x.disconnect_x("42")
        return {"data": {"id": "42", "username": "other"}}
    me.side_effect = remove
    x.check_auth_status("", account="42")
    assert not x._token_path("42").exists()
    assert x.check_auth_status("", account="42")["status"] == "disconnected"
