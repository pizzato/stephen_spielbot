"""Exercise phone sign-in through the routes used by Settings, with a fake X exchange."""
import base64
import hashlib
import json
import time
from unittest import mock
from urllib.parse import parse_qs, urlsplit

from fastapi.testclient import TestClient

from pipeline import x
from webapp.backend import main as backend


def test_x_remote_sign_in(tmp_path):
    origin = "https://video.example.ts.net"
    client = TestClient(backend.api, base_url=origin)
    flow = x._AuthFlow()
    token = {"access_token": "test-token", "refresh_token": "test-refresh"}
    with (mock.patch.object(x, "_auth_flow", flow),
          mock.patch.object(x, "_CONFIG_DIR", tmp_path),
          mock.patch.object(backend, "_x_client_creds", return_value=("test-client", "")),
          mock.patch.object(backend, "_finalize_new_x_account", return_value="stored-key") as finalize,
          mock.patch.object(x.requests, "post") as exchange,
          mock.patch.object(x, "_fetch_me", return_value={"data": {"id": "1234", "username": "account"}}),
          mock.patch("webbrowser.open") as open_browser):
        exchange.return_value.json.return_value = token
        start = client.post("/api/x/auth/start", json={"origin": origin}, headers={"Origin": origin})
        assert start.status_code == 200
        url = start.json()["authorize_url"]
        params = parse_qs(urlsplit(url).query)
        assert params["redirect_uri"] == [origin + "/api/x/auth/callback"]
        polling = client.post("/api/x/auth/poll").json()
        assert polling["authorize_url"] == url and polling["origin"] == origin
        assert not client.post("/api/x/auth/start", json={"origin": origin}).json()["ok"]

        callback = "/api/x/auth/callback"
        assert client.get(callback, params={"state": "wrong", "code": "test-code"}).status_code == 400
        exchange.assert_not_called()
        args = {"state": params["state"][0], "code": "test-code"}
        resp = client.get(callback, params=args)
        assert resp.status_code == 200
        assert resp.headers["cache-control"] == "no-store"
        assert "test-code" not in resp.text
        assert client.get(callback, params=args).status_code == 400
        deadline = time.monotonic() + 3
        while flow.poll()["running"] and time.monotonic() < deadline:
            time.sleep(.01)
        assert flow.poll()["result"]["success"]
        assert not flow.poll()["authorize_url"]
        open_browser.assert_not_called()
        exchange.assert_called_once()
        sent = exchange.call_args.kwargs["data"]
        assert sent["redirect_uri"] == params["redirect_uri"][0]
        assert sent["code"] == "test-code"
        challenge = base64.urlsafe_b64encode(hashlib.sha256(sent["code_verifier"].encode()).digest())
        assert challenge.decode().rstrip("=") == params["code_challenge"][0]
        finalize.assert_called_once_with("1234", "account")
        assert json.loads((tmp_path / "x_token_stored-key.json").read_text())["username"] == "account"


def test_remote_http_and_mismatched_browser_origins_are_rejected_for_both_providers():
    client = TestClient(backend.api)
    for provider in ("youtube", "x"):
        path = f"/api/{provider}/auth/start"
        assert client.post(path, json={"origin": "http://100.64.0.20"}).status_code == 400
        assert client.post(path, json={"origin": "https://wrong.example"},
                           headers={"Origin": "https://video.example.ts.net"}).status_code == 400
