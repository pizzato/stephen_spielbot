"""Google channel sign-in using the same OAuth library as production and no provider calls."""
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import urlopen

from google_auth_oauthlib.flow import InstalledAppFlow

from pipeline import youtube as yt


class GoogleChannelSignInTests(unittest.TestCase):
    origin = "https://studio.example.ts.net"

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        directory = Path(temp.name)
        self.secrets = directory / "client.json"
        self.callback = self.origin + "/api/youtube/auth/callback"
        self.write_client("web", [self.callback])
        self.auth = yt._AuthFlow()
        self.enterContext(mock.patch.object(yt, "_quota_blocked_until", 0))
        self.build = mock.Mock()
        self.items = self.build.return_value.channels.return_value.list.return_value.execute
        self.items.return_value = {"items": [{"id": "UCchannel", "snippet": {"title": "My channel"}}]}
        self.finalize = mock.Mock(return_value="legacy-key")
        self.token = {"access_token": "test-access", "refresh_token": "test-refresh",
                      "token_type": "Bearer", "expires_at": time.time() + 3600, "scope": yt.SCOPES}
        self.exchange = self.enterContext(mock.patch.object(
            InstalledAppFlow, "fetch_token", autospec=True, side_effect=self.exchange_token))
        self.enterContext(mock.patch.object(yt, "_google_imports",
                          return_value=(None, None, InstalledAppFlow, self.build, None)))
        self.enterContext(mock.patch.object(yt, "_CONFIG_DIR", directory))
        self.enterContext(mock.patch.object(yt, "_TOKEN_PATH", directory / "legacy.json"))
        self.open_browser = self.enterContext(mock.patch("webbrowser.open"))
        self.saved = yt._token_path("legacy-key")
        self.saved.write_text("previous credential")

    def write_client(self, kind, redirects):
        self.secrets.write_text(json.dumps({kind: {
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "client_id": "test-client", "client_secret": "test-secret",
            "redirect_uris": redirects}}))

    def exchange_token(self, flow, *, code, timeout):
        self.assertEqual(code, "one-time-code")
        self.assertTrue(flow.code_verifier)
        flow.oauth2session.token = self.token
        return self.token

    def start(self, origin=None):
        result = self.auth.start(str(self.secrets), self.finalize, origin=origin or self.origin)
        self.assertTrue(result["ok"], result["message"])
        return parse_qs(urlsplit(result["authorize_url"]).query)

    def finish(self):
        self.auth._thread.join(timeout=3)
        status = self.auth.poll()
        self.assertFalse(status["running"])
        self.assertEqual(status["authorize_url"], "")
        return status["result"]

    def test_remote_sign_in_checks_state_exchanges_once_and_saves_to_resolved_key(self):
        query = self.start()
        self.assertEqual(query["redirect_uri"], [self.callback])
        self.assertEqual(query["code_challenge_method"], ["S256"])
        self.assertEqual(query["access_type"], ["offline"])
        self.assertIn("consent", query["prompt"][0])
        self.assertTrue(self.auth.poll()["authorize_url"])
        self.assertEqual(self.auth.poll()["origin"], self.origin)
        self.assertFalse(self.auth.start(str(self.secrets), origin=self.origin)["ok"])
        with self.assertRaises(ValueError):
            self.auth.complete_web("wrong-state", "one-time-code", "")
        self.auth.complete_web(query["state"][0], "one-time-code", "")
        with self.assertRaises(ValueError):
            self.auth.complete_web(query["state"][0], "one-time-code", "")
        self.assertTrue(self.finish()["success"])
        self.assertEqual(json.loads(self.saved.read_text())["refresh_token"], "test-refresh")
        self.assertEqual(self.saved.stat().st_mode & 0o777, 0o600)
        self.assertFalse(yt._TOKEN_PATH.exists())
        self.finalize.assert_called_once_with("UCchannel", "My channel")
        self.exchange.assert_called_once()
        self.open_browser.assert_not_called()

    def test_desktop_client_rejects_remote_and_web_requires_exact_registered_url(self):
        for kind, redirects in [("installed", ["http://localhost"]), ("web", [self.callback + "/"])]:
            with self.subTest(kind=kind):
                self.write_client(kind, redirects)
                result = self.auth.start(str(self.secrets), origin=self.origin)
                self.assertFalse(result["ok"])
                self.assertIn(self.callback, result["message"])
                self.assertFalse(self.auth.poll()["running"])
        self.open_browser.assert_not_called()

    def test_known_quota_exhaustion_stops_before_consent_and_shows_reset(self):
        reset = yt._next_quota_reset()
        with mock.patch.object(yt, "_quota_blocked_until", reset), mock.patch.object(yt, "OAuthCallback") as listener:
            result = self.auth.start(str(self.secrets), origin=self.origin)
            self.assertFalse(result["ok"])
            self.assertIn(time.strftime("%d %b %Y at %H:%M %Z", time.localtime(reset)), result["message"])
            self.assertNotIn("authorize_url", result)
            self.assertFalse(self.auth.poll()["running"])
            self.write_client("installed", ["http://localhost"])
            self.assertIn(self.callback, self.auth.start(str(self.secrets), origin=self.origin)["message"])
            listener.assert_not_called()
        self.open_browser.assert_not_called()
        self.exchange.assert_not_called()
        self.assertEqual(self.saved.read_text(), "previous credential")

    def test_quota_exhausted_while_consent_is_open_preserves_saved_token(self):
        query = self.start()
        with mock.patch.object(yt, "_quota_blocked_until", yt._next_quota_reset()):
            self.auth.complete_web(query["state"][0], "one-time-code", "")
            result = self.finish()
        self.assertFalse(result["success"])
        self.assertIn("midnight Pacific", result["error"])
        self.exchange.assert_not_called()
        self.assertEqual(self.saved.read_text(), "previous credential")

    def test_desktop_callback_runs_over_loopback_from_link_in_current_browser(self):
        self.write_client("installed", ["http://localhost"])
        query = self.start("http://localhost:8001")
        localhost = query["redirect_uri"][0]
        self.assertEqual(urlsplit(localhost).hostname, "127.0.0.1")
        with self.assertRaises(ValueError):
            self.auth.complete_web(query["state"][0], "one-time-code", "")
        callback = localhost + "?" + urlencode({"state": query["state"][0], "code": "one-time-code"})
        with urlopen(callback, timeout=3) as response:
            self.assertEqual(response.status, 200)
        self.assertTrue(self.finish()["success"])
        self.open_browser.assert_not_called()

    def test_web_api_round_trip_from_tailnet_origin(self):
        from fastapi.testclient import TestClient
        from webapp.backend import main as backend

        client = TestClient(backend.api, base_url=self.origin)
        self.addCleanup(client.close)
        self.enterContext(mock.patch.object(yt, "_auth_flow", self.auth))
        self.enterContext(mock.patch.object(backend, "_client_secrets_path", return_value=str(self.secrets)))
        self.enterContext(mock.patch.object(backend, "_finalize_new_channel", self.finalize))
        started = client.post("/api/youtube/auth/start", json={"origin": self.origin},
                              headers={"Origin": self.origin})
        self.assertEqual(started.status_code, 200)
        authorize_url = started.json()["authorize_url"]
        self.assertEqual(client.post("/api/youtube/auth/poll").json()["authorize_url"], authorize_url)
        state = parse_qs(urlsplit(authorize_url).query)["state"][0]
        returned = client.get("/api/youtube/auth/callback", params={"state": state, "code": "one-time-code"})
        self.assertEqual(returned.status_code, 200)
        self.assertEqual(returned.headers["Cache-Control"], "no-store")
        self.assertEqual(returned.headers["Referrer-Policy"], "no-referrer")
        self.assertNotIn("one-time-code", returned.text)
        self.assertTrue(self.finish()["success"])
        self.assertEqual(client.post("/api/youtube/auth/poll").json()["result"]["channel"], "legacy-key")

    def test_remote_flow_times_out_and_releases_next_attempt(self):
        with mock.patch.object(yt, "_AUTH_FLOW_TIMEOUT", 0.01):
            self.start()
            self.assertIn("timed out", self.finish()["error"].lower())
        query = self.start()
        self.auth.complete_web(query["state"][0], "", "access_denied")
        self.assertFalse(self.finish()["success"])
        self.exchange.assert_not_called()
        self.assertEqual(self.saved.read_text(), "previous credential")

    def test_exchange_failure_is_reported_and_retains_credentials(self):
        self.exchange.side_effect = RuntimeError("sensitive provider response")
        query = self.start()
        self.auth.complete_web(query["state"][0], "one-time-code", "")
        error = self.finish()["error"]
        self.assertIn("token exchange", error)
        self.assertNotIn("sensitive", error)
        self.finalize.assert_not_called()
        self.assertEqual(self.saved.read_text(), "previous credential")

    def test_channel_must_be_verified_and_refreshable_before_replacement(self):
        for failure in ("quota", "empty", "no_refresh", "partial_permissions", "finalize"):
            with self.subTest(failure=failure):
                self.items.side_effect = RuntimeError("quotaExceeded") if failure == "quota" else None
                self.items.return_value = ({"items": []} if failure == "empty" else
                                           {"items": [{"id": "UCchannel", "snippet": {"title": "Test"}}]})
                self.token["refresh_token"] = "" if failure == "no_refresh" else "test-refresh"
                self.token["scope"] = yt.SCOPES[:1] if failure == "partial_permissions" else yt.SCOPES
                self.finalize.side_effect = RuntimeError("config save failed") if failure == "finalize" else None
                query = self.start()
                with mock.patch.object(yt, "_quota_blocked_until", 0):
                    self.auth.complete_web(query["state"][0], "one-time-code", "")
                    result = self.finish()
                self.assertFalse(result["success"])
                self.assertTrue(result["error"])
                self.assertEqual(self.saved.read_text(), "previous credential")
                self.assertFalse(yt._TOKEN_PATH.exists())
