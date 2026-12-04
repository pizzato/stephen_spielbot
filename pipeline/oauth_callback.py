"""Receive one state-bound OAuth callback on loopback or through the web app."""
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit


class OAuthCallback:
    def __init__(self, path: str, local_port: int | None, timeout: float = 300):
        self.state = secrets.token_urlsafe(32)
        self._deadline = time.monotonic() + timeout
        self._lock = threading.Lock()
        self._event = threading.Event()
        self._code = ""
        self._error = ""
        self._server = None
        self.local_uri = ""
        if local_port is None:
            return

        receiver = self

        class Handler(BaseHTTPRequestHandler):
            timeout = 2  # a speculative browser connection may send no request

            def do_GET(self):
                url = urlsplit(self.path)
                if url.path != path:
                    self.send_error(404)
                    return
                query = parse_qs(url.query)
                try:
                    receiver.receive(*(query.get(k, [""])[0] for k in ("state", "code", "error")))
                except ValueError:
                    self.send_error(400, "Invalid or expired authorization response")
                    return
                self.send_response(200)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Referrer-Policy", "no-referrer")
                self.end_headers()
                self.wfile.write(b"Return to Spielbot to see the sign-in result. You can close this tab.")

            def log_message(self, *args):
                pass  # the request URL includes an authorization code

        self._server = HTTPServer(("127.0.0.1", local_port), Handler)
        self.local_uri = f"http://127.0.0.1:{self._server.server_port}{path}"

    @property
    def received(self):
        return self._event.is_set()

    def receive(self, state: str, code: str, error: str):
        with self._lock:
            if (self.received or time.monotonic() >= self._deadline or
                    not secrets.compare_digest(self.state.encode(), state.encode()) or
                    not (code or error)):
                raise ValueError("Invalid or expired authorization response.")
            self._code = code
            self._error = error
            self._event.set()

    def wait(self) -> str:
        try:
            while not self.received:
                remaining = self._deadline - time.monotonic()
                if remaining <= 0:
                    raise RuntimeError("Timed out waiting for authorization. Start the sign-in again.")
                if self._server is None:
                    self._event.wait(remaining)
                else:
                    self._server.timeout = min(remaining, 1)
                    self._server.handle_request()
            if self._error:
                raise RuntimeError("Authorization was declined. Start the sign-in again to allow access.")
            return self._code
        finally:
            self.close()

    def close(self):
        with self._lock:
            if not self.received:
                self._error = "cancelled"
                self._event.set()
        if self._server is not None:
            self._server.server_close()
