"""YouTube Data API v3 integration for Stephen Spielbot.

Handles:
- OAuth2 authentication with browser-based web or desktop callbacks
- Fetching channel comment threads
- LLM-based video-request evaluation
- Video upload with thumbnail support
- Comments cache and video request queue (JSON files in config dir)
"""
from __future__ import annotations

import contextlib
import fcntl
import functools
import json
import logging
import os
import re
import concurrent.futures
import threading
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from pipeline.oauth_callback import OAuthCallback

logger = logging.getLogger("video_gen")

# ── Auth status cache (avoids a live API call on every tab visit) ─────────────
# Keyed by channel key (issue #22) — each connected channel has its own token
# and its own cached status entry {result, ts, path}.
_auth_cache: dict[str, dict] = {}
_AUTH_CACHE_TTL = 60.0  # retry failed checks in a minute
_CONNECTED_CACHE_TTL = 600.0  # queue badges poll frequently; live identity checks cost quota
_credentials_lock = threading.RLock()

_CONFIG_DIR = Path.home() / ".config" / "video-generator"
_TOKEN_PATH = _CONFIG_DIR / "youtube_token.json"
COMMENTS_CACHE_PATH = _CONFIG_DIR / "youtube_comments.json"
ANALYTICS_CACHE_PATH = _CONFIG_DIR / "youtube_analytics.json"
QUEUE_PATH = _CONFIG_DIR / "youtube_queue.json"
SUGGESTIONS_PATH = _CONFIG_DIR / "youtube_suggestions.json"
# Persistent cache of channel video titles so idea generation can dedup against
# the published library without hitting the YouTube API on every call.
VIDEO_TITLES_CACHE_PATH = _CONFIG_DIR / "youtube_video_titles.json"
_VIDEO_TITLES_TTL = 6 * 3600.0  # seconds before a channel's title list is re-fetched

# Reserved channel key for the pre-multi-channel login: its token lives at the
# legacy youtube_token.json path, so existing setups keep working unchanged.
DEFAULT_CHANNEL_KEY = "default"

# ── Daily-quota backoff ───────────────────────────────────────────────────────
# The YouTube Data API quota is per Google Cloud project and resets at midnight
# US Pacific time. Once a call fails with quotaExceeded, every further call is
# guaranteed to fail until then, so periodic callers check quota_blocked() and
# go quiet instead of hammering the API with doomed retries.
_quota_blocked_until = 0.0


def _next_quota_reset() -> float:
    from datetime import datetime, timedelta
    from zoneinfo import ZoneInfo
    now = datetime.now(ZoneInfo("America/Los_Angeles"))
    reset = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return reset.timestamp()


def note_quota_error(exc: Exception | str) -> bool:
    """If ``exc`` is a YouTube quotaExceeded error, start the backoff and return
    True. Callers pass every YouTube failure through here."""
    global _quota_blocked_until
    if "quotaExceeded" not in str(exc):
        return False
    if time.time() >= _quota_blocked_until:
        _quota_blocked_until = _next_quota_reset()
        logger.warning("YouTube daily quota exhausted — backing off API calls until "
                       "the midnight-Pacific reset (%s)",
                       time.strftime("%Y-%m-%d %H:%M %Z", time.localtime(_quota_blocked_until)))
    return True


def quota_blocked() -> bool:
    return time.time() < _quota_blocked_until


def _channel_quota_message() -> str:
    reset = time.strftime("%d %b %Y at %H:%M %Z", time.localtime(_quota_blocked_until))
    return f"YouTube's daily quota is exhausted. Channel verification can resume on {reset} (midnight Pacific)."


def _token_path(channel: str = "") -> Path:
    """Token file for a channel key. '' / 'default' → the legacy single-channel
    token; anything else (normally the YouTube channel ID) gets its own file."""
    key = (channel or "").strip()
    if not key or key == DEFAULT_CHANNEL_KEY:
        return _TOKEN_PATH
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", key)
    return _CONFIG_DIR / f"youtube_token_{safe}.json"

SCOPES = [
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.force-ssl",
    "https://www.googleapis.com/auth/yt-analytics.readonly",
]

CATEGORY_OPTIONS = {
    "People & Blogs": "22",
    "Education": "27",
    "Entertainment": "24",
    "Science & Technology": "28",
    "Film & Animation": "1",
    "Howto & Style": "26",
    "News & Politics": "25",
}
PRIVACY_OPTIONS = ["private", "unlisted", "public"]


# ── Lazy imports ──────────────────────────────────────────────────────────────

def _google_imports():
    """Import Google API libraries, raising a clear error if missing."""
    try:
        from google.oauth2.credentials import Credentials
        from google.auth.transport.requests import Request
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
        from googleapiclient.http import MediaFileUpload
        return Credentials, Request, InstalledAppFlow, build, MediaFileUpload
    except ImportError as exc:
        raise ImportError(
            "YouTube API libraries not installed. "
            "Run: pip install google-auth google-auth-oauthlib "
            "google-auth-httplib2 google-api-python-client"
        ) from exc


# ── Credentials management ────────────────────────────────────────────────────

def _save_credentials(channel: str, creds) -> None:
    path = _token_path(channel)
    path.parent.mkdir(parents=True, exist_ok=True)
    with _credentials_lock:
        fd, tmp = tempfile.mkstemp(dir=path.parent)  # private (0600) from creation
        try:
            with os.fdopen(fd, "w") as fh:
                fh.write(creds.to_json())
            os.replace(tmp, path)
        finally:
            Path(tmp).unlink(missing_ok=True)


def _remove_credentials(channel: str) -> None:
    with _credentials_lock:
        _token_path(channel).unlink(missing_ok=True)


def _load_credentials(client_secrets_path: str, channel: str = "", *, raise_on_error=False) -> Any | None:
    """Refresh saved credentials. Status checks distinguish provider failures from missing credentials."""
    Credentials, Request, _Flow, _build, _MFU = _google_imports()
    token_path = _token_path(channel)
    try:
        with _credentials_lock:
            version = token_path.stat()
            try:
                creds = Credentials.from_authorized_user_file(str(token_path), SCOPES)
            except ValueError:  # malformed or incomplete token file
                return None
        if creds.valid:
            return creds
        if not creds.refresh_token:
            return None
        creds.refresh(Request())
        with _credentials_lock:
            # A reconnect, disconnect or faster refresh may have completed
            # while Google responded. Never restore the older credentials.
            if os.path.samestat(version, token_path.stat()):
                _save_credentials(channel, creds)
                return creds
            current = Credentials.from_authorized_user_file(str(token_path), SCOPES)
            return current if current.valid else None
    except FileNotFoundError:
        return None
    except Exception as exc:
        if raise_on_error:
            raise
        logger.warning("Failed to load or refresh YouTube token: %s", exc)
        return None


def _clear_auth_cache(channel: str = "") -> None:
    # Replace the entry so a check started before this login/disconnect cannot
    # repopulate it with an obsolete result.
    _auth_cache[(channel or "").strip() or DEFAULT_CHANNEL_KEY] = {}


def check_auth_status(client_secrets_path: str, force: bool = False, channel: str = "",
                      expected_channel_id: str = "") -> dict:
    """Check channel access without treating a quota, timeout or outage as a lost login."""
    def status(state, error="", name="", channel_id=""):
        return {"status": state, "connected": state == "connected",
                "channel_name": name, "channel_id": channel_id, "error": error}

    if not client_secrets_path or not Path(client_secrets_path).expanduser().exists():
        return status("unverified", "Set the client secrets file in Settings → Channels to check YouTube.")
    cache_key = (channel or "").strip() or DEFAULT_CHANNEL_KEY
    expected_id = cache_key if cache_key.startswith("UC") else expected_channel_id
    now = time.time()
    cached = _auth_cache.get(cache_key)
    quota_at_start = quota_blocked()
    if (not force and cached and cached["path"] == client_secrets_path
            and cached["expected_id"] == expected_id
            and cached["quota_blocked"] == quota_at_start
            and now - cached["ts"] < cached["ttl"]):
        return cached["result"]
    # Wrap the ENTIRE check (credential load + possible token refresh + API call)
    # in a background thread with a hard timeout.  _load_credentials() calls
    # creds.refresh(Request()) which is a network call with no built-in timeout
    # and can block for 30+ seconds if the network is slow or stalled.
    def _full_check() -> dict:
        creds = _load_credentials(client_secrets_path, channel, raise_on_error=True)
        if not creds:
            return status("disconnected", "No usable YouTube credentials. Connect this channel in Settings → Channels.")
        if quota_blocked():
            return status("unverified", _channel_quota_message())
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        yt = build("youtube", "v3", credentials=creds)
        resp = yt.channels().list(part="snippet", mine=True).execute()
        items = resp.get("items", [])
        if not items:
            return status("disconnected", "Google returned no YouTube channel for this login. Connect the account that owns the channel.")
        item = items[0]
        if expected_id and item["id"] != expected_id:
            return status("disconnected", "The saved login belongs to a different YouTube channel. Reconnect this channel.")
        return status("connected", name=item["snippet"]["title"], channel_id=item["id"])

    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    future = pool.submit(_full_check)
    try:
        result = future.result(timeout=5)
    except concurrent.futures.TimeoutError:
        result = status("unverified", "YouTube connection check timed out. Spielbot will retry.")
    except Exception as exc:
        if note_quota_error(exc):
            result = status("unverified", _channel_quota_message())
        elif (getattr(getattr(exc, "resp", None), "status", None) == 401
              or any(isinstance(arg, dict) and arg.get("error") == "invalid_grant" for arg in exc.args)):
            result = status("disconnected", "Google rejected the saved credentials. Reconnect this channel.")
        else:
            result = status("unverified", "Could not verify the channel with YouTube. Spielbot will retry.")
    finally:
        pool.shutdown(wait=False)  # don't block — let any slow I/O finish in background
    if _auth_cache.get(cache_key) is cached and quota_blocked() == quota_at_start:
        _auth_cache[cache_key] = {"result": result, "ts": now, "path": client_secrets_path, "expected_id": expected_id,
                                  "quota_blocked": quota_at_start,
                                  "ttl": _CONNECTED_CACHE_TTL if result["connected"] else _AUTH_CACHE_TTL}
    return result


# ── OAuth2 flow ───────────────────────────────────────────────────────────────

_AUTH_FLOW_TIMEOUT = 300.0
_WEB_CALLBACK = "/api/youtube/auth/callback"


class _AuthFlow:
    def __init__(self):
        self._lock = threading.Lock()
        self._callback: OAuthCallback | None = None
        self._authorize_url = ""
        self._origin = ""
        self._thread: threading.Thread | None = None
        self.result: dict | None = None

    def start(self, client_secrets_path: str, finalize=None, origin: str = "",
              open_browser: bool = False) -> dict:
        """Prepare the exact redirect for this browser before returning the Google link."""
        with self._lock:
            if self._callback:
                return {"ok": False, "message": "A Google sign-in is already in progress."}
            secrets = Path(client_secrets_path).expanduser()
            if not client_secrets_path or not secrets.is_file():
                return {"ok": False, "message": "Google client secrets file not found. Check Settings → Channels."}

            _, _, Flow, _, _ = _google_imports()
            flow = Flow.from_client_secrets_file(str(secrets), SCOPES, autogenerate_code_verifier=True)
            local_browser = not origin or urlsplit(origin).hostname in ("localhost", "127.0.0.1", "::1")
            redirect_uri = origin + _WEB_CALLBACK
            if flow.client_type == "installed" and not local_browser:
                return {"ok": False, "message": (
                    "For sign-in on this device, create a Google Web application OAuth client "
                    f"with the authorized redirect URI {redirect_uri}. Download its JSON and "
                    "select it under Settings → Channels → Google API.")}
            web = flow.client_type == "web"
            if web and redirect_uri not in flow.client_config.get("redirect_uris", []):
                return {"ok": False, "message": (
                    f"Add {redirect_uri} to the Google Web client's authorized redirect URIs, "
                    "then download its updated JSON and select it under Settings → Channels → Google API.")}
            if quota_blocked():
                return {"ok": False, "message": _channel_quota_message() + " Connect again after the reset."}

            callback = OAuthCallback(path=_WEB_CALLBACK if web else "/",
                                     local_port=None if web else 0, timeout=_AUTH_FLOW_TIMEOUT)
            try:
                flow.redirect_uri = redirect_uri if web else callback.local_uri
                url, _ = flow.authorization_url(state=callback.state, prompt="select_account consent",
                                                access_type="offline")
                self._callback = callback
                self._authorize_url = url
                self._origin = origin
                self.result = None
                self._thread = threading.Thread(target=self._run, args=(flow, callback, finalize), daemon=True)
                self._thread.start()
            except Exception:
                callback.close()
                self._callback = None
                self._authorize_url = ""
                raise

        # Older local clients call /start with no body and expect the desktop browser.
        if open_browser and local_browser:
            import webbrowser
            webbrowser.open(url)
        return {"ok": True, "message": "Continue to Google to connect your channel.",
                "authorize_url": url, "origin": origin}

    def _run(self, flow, callback: OAuthCallback, finalize):
        try:
            code = callback.wait()
            if quota_blocked():
                raise RuntimeError(_channel_quota_message() + " Connect again after the reset.")
            try:
                flow.fetch_token(code=code, timeout=30)
                creds = flow.credentials
            except Exception as exc:
                # OAuth/token responses can carry credentials. Only return our own
                # message from this boundary to the polling client.
                raise RuntimeError("Google could not complete the token exchange. "
                                   "Connect again and approve the requested permissions.") from exc
            if not creds.refresh_token:
                raise RuntimeError("Google did not grant offline access. Connect again and approve the permissions.")
            if creds.granted_scopes and set(SCOPES).difference(creds.granted_scopes):
                raise RuntimeError("Google did not grant all channel permissions. Connect again and approve them.")
            _, _, _, build, _ = _google_imports()
            try:
                youtube = build("youtube", "v3", credentials=creds)
                items = youtube.channels().list(part="snippet", mine=True).execute().get("items", [])
            except Exception as exc:
                if note_quota_error(exc):
                    raise RuntimeError(_channel_quota_message() + " Connect again after the reset.") from exc
                raise RuntimeError("YouTube could not verify the selected channel. Try connecting again.") from exc
            if len(items) != 1 or not items[0].get("id"):
                raise RuntimeError("Google did not return a unique YouTube channel. "
                                   "Connect again and select the intended channel.")
            channel_id = items[0]["id"]
            channel_name = items[0]["snippet"]["title"]
            with self._lock:
                if self._callback is not callback:
                    return
                try:
                    key = finalize(channel_id, channel_name) if finalize else channel_id
                    if not key:
                        raise ValueError("Missing channel key")
                    _save_credentials(key, creds)
                except Exception as exc:
                    raise RuntimeError("Could not save the channel credentials or settings. "
                                       "Check the server configuration directory and connect again.") from exc
                _clear_auth_cache(key)
            result = {"success": True, "error": "", "channel": key,
                      "channel_id": channel_id, "channel_name": channel_name}
        except Exception as exc:
            result = {"success": False, "error": str(exc)[:300]}
        finally:
            callback.close()
        with self._lock:
            if self._callback is callback:
                self.result = result
                self._callback = None
                self._authorize_url = ""

    def poll(self) -> dict:
        with self._lock:
            callback = self._callback
            return {"running": callback is not None, "result": self.result,
                    "origin": self._origin if callback else "",
                    "authorize_url": self._authorize_url if callback and not callback.received else ""}

    def complete_web(self, state: str, code: str, error: str):
        with self._lock:
            if self._callback is None or self._callback.local_uri:
                raise ValueError("No Google web sign-in is waiting. Start again in Settings → Channels.")
            self._callback.receive(state, code, error)

    def disconnect(self, channel: str = ""):
        with self._lock:
            if self._callback is not None:
                self._callback.close()
                self._callback = None
                self._authorize_url = ""
            self.result = None
            _remove_credentials(channel)
            _clear_auth_cache(channel)


_auth_flow = _AuthFlow()


def start_auth_flow(client_secrets_path: str, finalize=None, origin: str = "",
                    open_browser: bool = False) -> dict:
    return _auth_flow.start(client_secrets_path, finalize=finalize, origin=origin,
                            open_browser=open_browser)


def poll_auth_flow() -> dict:
    return _auth_flow.poll()


def complete_web_auth(state: str, code: str, error: str):
    _auth_flow.complete_web(state, code, error)


def disconnect_youtube(channel: str = ""):
    _auth_flow.disconnect(channel)


# ── Comment fetching ──────────────────────────────────────────────────────────

def _reply_dict(reply: dict, owner_channel_id: str) -> dict:
    """Normalise a YouTube reply resource into the cached thread format.

    ``is_owner`` flags replies authored by the channel itself, so re-engagement
    never tries to answer our own messages (issue #84 thread continuation)."""
    snip = reply.get("snippet", {})
    author_id = (snip.get("authorChannelId") or {}).get("value", "")
    return {
        "reply_id": reply.get("id", ""),
        "commenter": snip.get("authorDisplayName", "Unknown"),
        "text": snip.get("textOriginal", ""),
        "published_at": snip.get("publishedAt", ""),
        "is_owner": bool(owner_channel_id) and author_id == owner_channel_id,
    }


def _thread_replies(youtube, parent_id: str) -> list[dict]:
    """Fetch every reply under a top-level comment (paginated). Best-effort:
    returns [] on error so the caller falls back to the inline replies."""
    out: list[dict] = []
    page = None
    try:
        for _ in range(10):  # ≤1000 replies; guards against runaway pagination
            resp = youtube.comments().list(
                part="snippet", parentId=parent_id, maxResults=100, pageToken=page,
            ).execute()
            out.extend(resp.get("items", []))
            page = resp.get("nextPageToken")
            if not page:
                break
    except Exception as exc:
        note_quota_error(exc)
        logger.warning("thread replies fetch failed for %s: %s", parent_id, exc)
        return []
    return out


def fetch_channel_comments(client_secrets_path: str, max_results: int = 50, channel: str = "") -> list[dict]:
    """Fetch recent comment threads from the authenticated user's channel."""
    if quota_blocked():
        raise RuntimeError("YouTube daily quota exhausted — waiting for the midnight-Pacific reset.")
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        raise RuntimeError("Not authenticated. Connect YouTube first.")
    _Creds, _Req, _Flow, build, _MFU = _google_imports()
    youtube = build("youtube", "v3", credentials=creds)

    ch_resp = youtube.channels().list(part="id", mine=True).execute()
    items = ch_resp.get("items", [])
    if not items:
        return []

    channel_id = items[0]["id"]
    ct_resp = youtube.commentThreads().list(
        part="snippet,replies",
        allThreadsRelatedToChannelId=channel_id,
        maxResults=min(max_results, 100),
        order="time",
        moderationStatus="published",
    ).execute()

    results = []
    for item in ct_resp.get("items", []):
        top_snippet = item["snippet"]["topLevelComment"]["snippet"]
        total = int(item["snippet"].get("totalReplyCount", 0))
        inline = item.get("replies", {}).get("comments", [])
        # commentThreads carries only up to 5 inline replies, so a viewer's reply
        # to our reply goes missing on a busy thread — pull the full reply list via
        # comments.list whenever the thread has more than what rode along.
        reply_items = _thread_replies(youtube, item["id"]) if total > len(inline) else inline
        replies = [_reply_dict(r, channel_id) for r in (reply_items or inline)]
        results.append({
            "comment_id": item["id"],
            "video_id": item["snippet"].get("videoId", ""),
            "commenter": top_snippet.get("authorDisplayName", "Unknown"),
            "text": top_snippet.get("textOriginal", ""),
            "published_at": top_snippet.get("publishedAt", ""),
            "like_count": int(top_snippet.get("likeCount", 0)),
            "total_reply_count": total,
            "replies": replies,
        })
    return results


def thread_anchor(comment: dict) -> dict:
    """Summarise a comment thread for community engagement (issue #84 follow-up).

    Walks the top-level comment plus its replies in time order and reports who
    spoke last and the latest *viewer* message — the one we'd answer:
      - ``last_is_owner``: the channel posted the most recent message (we already
        had the last word → nothing to do).
      - ``anchor_id`` / ``anchor_text`` / ``anchor_author``: the latest viewer message.
      - ``thread_text``: the conversation BEFORE the anchor, labelled, as LLM context.
    """
    replies = comment.get("replies") or []
    msgs = [{
        "id": comment.get("comment_id", ""),
        "author": comment.get("commenter", "viewer"),
        "text": comment.get("text", ""),
        "is_owner": False,            # top-level comments are always viewers'
        "at": comment.get("published_at", ""),
    }]
    for i, r in enumerate(replies):
        msgs.append({
            "id": r.get("reply_id") or f"{comment.get('comment_id', '')}#{i}",
            "author": r.get("commenter", "viewer"),
            "text": r.get("text", ""),
            "is_owner": bool(r.get("is_owner")),
            "at": r.get("published_at", ""),
        })
    msgs.sort(key=lambda m: m["at"] or "")   # ISO-8601 timestamps sort lexically
    last = msgs[-1]
    viewer_msgs = [m for m in msgs if not m["is_owner"]]
    anchor = viewer_msgs[-1] if viewer_msgs else None
    thread_text = "\n".join(
        f"{'Channel' if m['is_owner'] else m['author']}: {m['text']}"
        for m in msgs if anchor is None or m["id"] != anchor["id"]
    )
    return {
        "last_is_owner": bool(last["is_owner"]),
        "anchor_id": (anchor or {}).get("id", ""),
        "anchor_text": (anchor or {}).get("text", ""),
        "anchor_author": (anchor or {}).get("author", "viewer"),
        "thread_text": thread_text,
    }


# ── LLM evaluation ────────────────────────────────────────────────────────────

_EVAL_PROMPT = """\
You are evaluating a YouTube comment for a channel that produces \
high-quality AI-generated videos — documentaries, short films, and music videos.

Comment from "{commenter}":
{comment_text}

Respond with a JSON object with EXACTLY these fields:
- "is_request": boolean — is this comment clearly asking for a video about a specific, identifiable topic?
- "suggested_title": string — if is_request is true, a clear YouTube video title (e.g. "The Rise and Fall of the Ottoman Empire"); otherwise ""
- "confidence": number 0.0–1.0 — how confident you are this is a genuine video request
- "interestingness": number 0.0–1.0 — if is_request is true, how interesting and suitable this topic is \
for this channel (consider: broad audience appeal, fit with the channel's style, \
topic depth, likely view count, uniqueness vs over-done topics); otherwise 0.0
- "reason": string — one sentence explanation covering both the request classification and interestingness rating
- "suggested_scene_count": integer 6–50 — estimate how many scenes (each ~30–60 seconds) \
would be needed to properly cover this topic; otherwise 20. Use three tiers: \
SHORT (6–11 scenes) for simple or very focused topics; \
MEDIUM (12–39 scenes) for standard topics; \
LARGE (40–50 scenes) for epic, sweeping, or deeply multi-faceted topics \
(e.g. entire civilisations, long historical arcs, complex science subjects).

Classify as is_request=true ONLY if the comment explicitly asks for a video about a named topic.
Vague compliments, questions about the channel, spam, or off-topic messages are NOT requests.
For interestingness: 0.9–1.0 = outstanding topic with broad appeal; 0.7–0.9 = solid topic; \
0.5–0.7 = decent but niche; below 0.5 = poor fit for the channel.

Output ONLY the JSON object, no other text."""

_SAFE_DEFAULT = {
    "is_request": False,
    "suggested_title": "",
    "confidence": 0.0,
    "interestingness": 0.0,
    "reason": "Could not parse LLM response",
    "suggested_scene_count": 20,
}


def _parse_eval(text: str) -> dict:
    try:
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if m:
            result = json.loads(m.group())
            return {
                "is_request": bool(result.get("is_request", False)),
                "suggested_title": str(result.get("suggested_title", "")),
                "confidence": float(result.get("confidence", 0.0)),
                "interestingness": float(result.get("interestingness", 0.0)),
                "reason": str(result.get("reason", "")),
                "suggested_scene_count": max(6, min(50, int(result.get("suggested_scene_count", 20)))),
            }
    except Exception:
        pass
    return _SAFE_DEFAULT.copy()


_SENTIMENT_PROMPT = """\
Classify the sentiment of this YouTube viewer comment toward the video or channel.

Comment:
{comment_text}

Answer with exactly one word: "positive", "neutral" or "negative".
"negative" means the viewer dislikes, criticises, or mocks the video or channel \
(including complaints about AI-generated content). Questions, requests, spam, and \
off-topic chatter are "neutral"."""


def comment_sentiment(comment_text: str, cfg: dict) -> str:
    """Classify a viewer comment as "positive" / "neutral" / "negative" via LLM.

    Returns "" on LLM failure so callers can leave the comment unstamped and
    retry on a later pass.
    """
    text = (comment_text or "").strip()
    if not text:
        return "neutral"
    try:
        from pipeline.llm import _chat_complete
        out = _chat_complete(cfg, "", _SENTIMENT_PROMPT.format(comment_text=text[:2000]),
                             max_tokens=8, label="comment_sentiment")
        word = (out or "").strip().lower()
        for s in ("negative", "positive", "neutral"):
            if s in word:
                return s
    except Exception as exc:
        logger.warning("Comment sentiment failed: %s", exc)
    return ""


def evaluate_comment(comment_text: str, commenter: str, cfg: dict) -> dict:
    """Return {is_request, suggested_title, confidence, reason} via LLM."""
    prompt = _EVAL_PROMPT.format(
        commenter=(commenter or "Unknown")[:100],
        comment_text=(comment_text or "").strip()[:2000],
    )
    try:
        from pipeline.llm import _chat_complete
        text = _chat_complete(cfg, "", prompt, max_tokens=256, label="comment_eval")
        return _parse_eval(text)
    except Exception as exc:
        logger.warning("Comment evaluation failed: %s", exc)
        return {**_SAFE_DEFAULT, "reason": f"Evaluation error: {str(exc)[:120]}"}


# ── Video upload ──────────────────────────────────────────────────────────────

def upload_video(
    client_secrets_path: str,
    video_path: str,
    title: str,
    description: str = "",
    tags: list[str] | None = None,
    category_id: str = "22",
    privacy_status: str = "private",
    thumbnail_path: str | None = None,
    progress_callback=None,
    channel: str = "",
    default_language: str = "en",
    default_audio_language: str = "en",
    captions_path: str | None = None,
    captions_name: str = "English",
    extra_captions: list[dict] | None = None,
    playlist_id: str = "",
    made_for_kids: bool = False,
) -> dict:
    """Upload video to YouTube. Returns {video_id, url, error}.

    ``channel`` selects which connected channel's credentials to upload with.
    progress_callback(pct, msg) is called during upload if provided.
    ``default_language``/``default_audio_language`` declare the metadata and
    spoken language (BCP-47, e.g. "en"). ``captions_path`` is an optional SRT
    file uploaded as a subtitle track once the video is in place, displayed as
    ``captions_name``. ``extra_captions`` adds further subtitle tracks in other
    languages, each ``{"path", "language", "name"}`` (best-effort, like the
    main track).
    ``playlist_id`` (optional) adds the finished video to that playlist (which
    must belong to ``channel``); best-effort, never fails the upload.
    ``made_for_kids`` sets the required self-declared "Made for Kids" status.
    """
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return {"video_id": "", "url": "", "error": "Not authenticated. Connect YouTube first."}
    if not video_path or not Path(video_path).exists():
        return {"video_id": "", "url": "", "error": f"Video file not found: {video_path}"}

    try:
        _Creds, _Req, _Flow, build, MediaFileUpload = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)

        snippet = {
            "title": (title or "Untitled Video")[:100],
            "description": description or "Generated by Stephen Spielbot.",
            "tags": tags or [],
            "categoryId": category_id,
        }
        if default_language:
            snippet["defaultLanguage"] = default_language
        if default_audio_language:
            snippet["defaultAudioLanguage"] = default_audio_language
        body = {
            "snippet": snippet,
            "status": {
                "privacyStatus": privacy_status,
                "selfDeclaredMadeForKids": bool(made_for_kids),
                "containsSyntheticMedia": True,
            },
        }
        media = MediaFileUpload(
            video_path, mimetype="video/mp4", resumable=True, chunksize=5 * 1024 * 1024
        )
        request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)

        file_size = Path(video_path).stat().st_size
        response = None
        while response is None:
            status, response = request.next_chunk()
            if status and progress_callback:
                uploaded = status.resumable_progress
                pct = uploaded / file_size * 100 if file_size else 0
                progress_callback(pct, f"Uploading… {pct:.0f}% ({uploaded / 1024 / 1024:.1f} MB)")

        video_id = response.get("id", "")

        if thumbnail_path and Path(thumbnail_path).exists() and video_id:
            try:
                youtube.thumbnails().set(
                    videoId=video_id,
                    media_body=MediaFileUpload(thumbnail_path),
                ).execute()
                logger.info("Thumbnail uploaded for video %s", video_id)
            except Exception as exc:
                logger.warning("Thumbnail upload failed: %s", exc)

        caption_tracks = []
        if captions_path:
            caption_tracks.append({
                "path": captions_path,
                "language": default_audio_language or default_language or "en",
                "name": captions_name or "English",
            })
        caption_tracks.extend(extra_captions or [])
        for track in caption_tracks:
            if not (track.get("path") and Path(track["path"]).exists() and video_id):
                continue
            try:
                youtube.captions().insert(
                    part="snippet",
                    body={"snippet": {
                        "videoId": video_id,
                        "language": track.get("language") or "en",
                        "name": track.get("name") or (track.get("language") or "en").upper(),
                        "isDraft": False,
                    }},
                    media_body=MediaFileUpload(track["path"], mimetype="application/octet-stream"),
                ).execute()
                logger.info("Captions (%s) uploaded for video %s", track.get("language"), video_id)
            except Exception as exc:
                logger.warning("Caption upload (%s) failed: %s", track.get("language"), exc)

        if playlist_id and video_id:
            try:
                youtube.playlistItems().insert(
                    part="snippet",
                    body={"snippet": {
                        "playlistId": playlist_id,
                        "resourceId": {"kind": "youtube#video", "videoId": video_id},
                    }},
                ).execute()
                logger.info("Added video %s to playlist %s", video_id, playlist_id)
            except Exception as exc:
                logger.warning("Add to playlist %s failed: %s", playlist_id, exc)

        logger.info("YouTube upload complete: %s (video_id=%s)", title, video_id)
        return {
            "video_id": video_id,
            "url": f"https://www.youtube.com/watch?v={video_id}",
            "error": "",
        }
    except Exception as exc:
        logger.exception("YouTube upload failed")
        err_str = str(exc)
        if any(s in err_str for s in ("uploadLimitExceeded", "dailyLimitExceeded",
                                       "rateLimitExceeded", "Video Uploads per day")):
            return {"video_id": "", "url": "", "error": f"UPLOAD_LIMIT_EXCEEDED: {err_str[:300]}"}
        return {"video_id": "", "url": "", "error": err_str[:400]}


def list_playlists(client_secrets_path: str, channel: str = "") -> dict:
    """Return {playlists: [{id, title, item_count}], error} for one channel.

    Lists the connected account's own playlists so a style can pick which one its
    uploads are added to. Read-only; covered by the youtube.force-ssl scope.
    """
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return {"playlists": [], "error": "Not authenticated. Connect YouTube first."}
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)
        out: list[dict] = []
        next_page: str | None = None
        while True:
            resp = youtube.playlists().list(
                part="snippet,contentDetails", mine=True,
                maxResults=50, pageToken=next_page,
            ).execute()
            for item in resp.get("items", []):
                out.append({
                    "id": item["id"],
                    "title": item.get("snippet", {}).get("title", ""),
                    "item_count": item.get("contentDetails", {}).get("itemCount", 0),
                })
            next_page = resp.get("nextPageToken")
            if not next_page:
                break
        return {"playlists": out, "error": ""}
    except Exception as exc:
        logger.warning("List playlists failed: %s", exc)
        return {"playlists": [], "error": str(exc)[:300]}


def ensure_playlist(client_secrets_path: str, title: str, channel: str = "",
                    description: str = "", privacy_status: str = "public") -> dict:
    """Find the channel's playlist titled ``title`` (case-insensitive), or create
    it. Returns {playlist_id, created, error}. Used for per-style auto-create.
    """
    title = (title or "").strip()
    if not title:
        return {"playlist_id": "", "created": False, "error": "Empty playlist title."}
    existing = list_playlists(client_secrets_path, channel)
    if existing.get("error"):
        return {"playlist_id": "", "created": False, "error": existing["error"]}
    for pl in existing["playlists"]:
        if pl["title"].strip().lower() == title.lower():
            return {"playlist_id": pl["id"], "created": False, "error": ""}
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        creds = _load_credentials(client_secrets_path, channel)
        youtube = build("youtube", "v3", credentials=creds)
        resp = youtube.playlists().insert(
            part="snippet,status",
            body={
                "snippet": {"title": title, "description": description},
                "status": {"privacyStatus": privacy_status},
            },
        ).execute()
        pid = resp.get("id", "")
        logger.info("Created playlist %s (%s) on channel %s", pid, title, channel or "default")
        return {"playlist_id": pid, "created": True, "error": ""}
    except Exception as exc:
        logger.warning("Create playlist %r failed: %s", title, exc)
        return {"playlist_id": "", "created": False, "error": str(exc)[:300]}


def set_thumbnail(client_secrets_path: str, video_id: str, thumbnail_path: str, channel: str = "") -> dict:
    """Replace the thumbnail on an already-uploaded video. Returns {success, error}.

    YouTube allows updating the thumbnail of an existing video in place (unlike
    the video bytes, which cannot be replaced), so this is how a regenerated
    cover gets pushed to a published video.
    """
    if not video_id:
        return {"success": False, "error": "Missing video ID."}
    if not thumbnail_path or not Path(thumbnail_path).exists():
        return {"success": False, "error": f"Thumbnail not found: {thumbnail_path}"}
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return {"success": False, "error": "Not authenticated. Connect YouTube first."}
    try:
        _Creds, _Req, _Flow, build, MediaFileUpload = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)
        youtube.thumbnails().set(
            videoId=video_id,
            media_body=MediaFileUpload(thumbnail_path),
        ).execute()
        logger.info("Thumbnail updated for video %s", video_id)
        return {"success": True, "error": ""}
    except Exception as exc:
        logger.exception("Thumbnail update failed")
        return {"success": False, "error": str(exc)[:400]}


# ── Bulk video management (Channel Analytics → Manage Videos) ─────────────────
# All three are single-video operations the /api/youtube/videos/bulk endpoint
# loops over; each is covered by the youtube.force-ssl scope already granted at
# connect time, so no re-auth is needed.

def set_video_privacy(client_secrets_path: str, video_id: str, privacy: str, channel: str = "") -> dict:
    """Change one video's privacy status in place. Returns {success, error}.

    videos().update replaces the whole ``status`` part, so the current status is
    fetched first and only privacyStatus is changed — otherwise fields like
    selfDeclaredMadeForKids or embeddable would silently reset to defaults.
    """
    if privacy not in PRIVACY_OPTIONS:
        return {"success": False, "error": f"Invalid privacy value: {privacy!r}"}
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return {"success": False, "error": "Not authenticated. Connect YouTube first."}
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)
        resp = youtube.videos().list(part="status", id=video_id).execute()
        items = resp.get("items", [])
        if not items:
            return {"success": False, "error": "Video not found."}
        status = items[0].get("status", {})
        status["privacyStatus"] = privacy
        # publishAt only makes sense on a private video scheduled to go public;
        # keeping a stale one alongside any other privacy value is rejected.
        status.pop("publishAt", None)
        youtube.videos().update(
            part="status", body={"id": video_id, "status": status}
        ).execute()
        logger.info("Privacy set to %s for video %s", privacy, video_id)
        return {"success": True, "error": ""}
    except Exception as exc:
        logger.warning("Set privacy failed for %s: %s", video_id, exc)
        return {"success": False, "error": str(exc)[:300]}


def delete_video(client_secrets_path: str, video_id: str, channel: str = "") -> dict:
    """Permanently delete one video from YouTube. Returns {success, error}."""
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return {"success": False, "error": "Not authenticated. Connect YouTube first."}
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)
        youtube.videos().delete(id=video_id).execute()
        logger.info("Deleted video %s", video_id)
        return {"success": True, "error": ""}
    except Exception as exc:
        logger.warning("Delete video failed for %s: %s", video_id, exc)
        return {"success": False, "error": str(exc)[:300]}


def add_video_to_playlist(client_secrets_path: str, video_id: str, playlist_id: str, channel: str = "") -> dict:
    """Append one video to a playlist. Returns {success, error}."""
    if not playlist_id:
        return {"success": False, "error": "Missing playlist ID."}
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return {"success": False, "error": "Not authenticated. Connect YouTube first."}
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)
        youtube.playlistItems().insert(
            part="snippet",
            body={"snippet": {
                "playlistId": playlist_id,
                "resourceId": {"kind": "youtube#video", "videoId": video_id},
            }},
        ).execute()
        logger.info("Added video %s to playlist %s", video_id, playlist_id)
        return {"success": True, "error": ""}
    except Exception as exc:
        logger.warning("Add to playlist failed for %s: %s", video_id, exc)
        return {"success": False, "error": str(exc)[:300]}


# ── Comment replies ───────────────────────────────────────────────────────────

def reply_to_comment(client_secrets_path: str, parent_comment_id: str, text: str, channel: str = "") -> dict:
    """Post a reply to a top-level comment thread. Returns {success, error}.

    ``channel`` must be the channel the comment was fetched from — the reply is
    posted as that channel.
    """
    if not parent_comment_id or not text:
        return {"success": False, "error": "Missing comment ID or reply text"}
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return {"success": False, "error": "Not authenticated"}
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)
        youtube.comments().insert(
            part="snippet",
            body={
                "snippet": {
                    "parentId": parent_comment_id,
                    "textOriginal": text,
                }
            },
        ).execute()
        logger.info("Replied to comment %s", parent_comment_id)
        return {"success": True, "error": ""}
    except Exception as exc:
        logger.warning("reply_to_comment failed: %s", exc)
        return {"success": False, "error": str(exc)[:300]}


# ── Comments cache ────────────────────────────────────────────────────────────

def load_comments_cache() -> list[dict]:
    try:
        return json.loads(COMMENTS_CACHE_PATH.read_text())
    except Exception:
        return []


def save_comments_cache(comments: list[dict]) -> None:
    COMMENTS_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    COMMENTS_CACHE_PATH.write_text(json.dumps(comments, indent=2))


# ── Analytics cache ───────────────────────────────────────────────────────────
# Persisted per channel key (issue #22) so the dashboard loads instantly across
# server restarts; a manual refresh re-fetches from YouTube and overwrites the
# channel's entry. Mirrors the comments cache above.

def load_analytics_cache() -> dict[str, dict]:
    try:
        return json.loads(ANALYTICS_CACHE_PATH.read_text())
    except Exception:
        return {}


def save_analytics_cache(cache: dict[str, dict]) -> None:
    ANALYTICS_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    ANALYTICS_CACHE_PATH.write_text(json.dumps(cache, indent=2))


def get_pending_requests(cache: list[dict] | None = None) -> list[dict]:
    """Return comments evaluated as video requests that haven't been approved/rejected."""
    if cache is None:
        cache = load_comments_cache()
    return [
        c for c in cache
        if c.get("is_request") and c.get("status") not in ("approved", "rejected")
    ]


def get_pending_community_replies(cache: list[dict] | None = None) -> list[dict]:
    """Return non-request comments with a drafted engagement reply awaiting approval (issue #84)."""
    if cache is None:
        cache = load_comments_cache()
    return [c for c in cache if c.get("engagement_status") == "draft"]


# ── Video request queue ───────────────────────────────────────────────────────

@contextlib.contextmanager
def queue_locked():
    """Hold the render queue's write lock across a read-modify-write cycle.

    Same reason as the publish queue's lock: the automation tick and the request
    handlers both load-change-save this file, and an unsynchronised pair loses
    whichever change landed second — an approval, most visibly."""
    QUEUE_PATH.parent.mkdir(parents=True, exist_ok=True)
    lock_path = QUEUE_PATH.with_suffix(".lock")
    with open(lock_path, "a+") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)


def load_queue() -> list[dict]:
    """The queue as stored. A missing file is an empty queue; an *unreadable* one
    raises rather than reading as empty, so no caller can save the queue away
    after mistaking damage for emptiness."""
    try:
        raw = QUEUE_PATH.read_text()
    except FileNotFoundError:
        return []
    data = json.loads(raw)
    return data if isinstance(data, list) else []


def save_queue(queue: list[dict]) -> None:
    """Write the queue atomically, so a reader never sees a half-written file."""
    QUEUE_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = QUEUE_PATH.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(queue, indent=2))
    os.replace(tmp, QUEUE_PATH)


def add_to_queue(comment: dict, final_title: str, source: str = "",
                 source_platform: str = "youtube") -> dict:
    """Add an approved video request to the queue. Returns the new entry (or {} if duplicate).

    source: "comment" | "suggestion" | "manual". Inferred from comment_id if not provided.
    source_platform: "youtube" | "x" — which platform the request came from, so the
    completion reply goes back to the right place (issue #107). Defaults to youtube;
    existing items keep their original shape.
    Comment requests are inserted before suggestions (FIFO within each group).
    """
    with queue_locked():
        return _add_to_queue_locked(comment, final_title, source, source_platform)


def _add_to_queue_locked(comment: dict, final_title: str, source: str,
                         source_platform: str) -> dict:
    queue = load_queue()
    existing_ids = {e.get("comment_id") for e in queue if e.get("comment_id")}
    comment_id = comment.get("comment_id", "")
    if comment_id and comment_id in existing_ids:
        return {}
    if not source:
        source = "comment" if comment_id else "suggestion"
    entry = {
        "id": str(uuid.uuid4())[:8],
        "comment_id": comment_id,
        "video_id": comment.get("video_id", ""),
        # Channel/account the source comment was fetched from (issue #22/#107) —
        # the completion reply must be posted as that channel/account.
        "channel": comment.get("channel", ""),
        "source_platform": source_platform,
        "commenter": comment.get("commenter", ""),
        "comment_text": comment.get("text", ""),
        "final_title": final_title,
        # 0 when the source carries no count (comment pickups never stamp one) →
        # the render falls back to the item's style n_scenes, so auto videos match
        # the short default instead of always rendering 20 scenes.
        "suggested_scene_count": comment.get("suggested_scene_count", 0),
        "interestingness": float(comment.get("interestingness", 0.5)),
        "source": source,
        "status": "pending",
        # Explicit render approval, separate from script_ready: a script can be
        # written/linked (script_ready) without yet being approved to render.
        # Auto-start in review mode renders only approved items.
        "approved": False,
        "created_at": time.time(),
        "video_job_id": None,
        "youtube_video_id": None,
        "youtube_url": None,
    }
    # Insert at the correct priority position among pending items.
    # Non-pending items (creating/done/posted) stay at the end.
    pending_indices = [i for i, q in enumerate(queue) if q.get("status") == "pending"]
    if source == "comment":
        # After the last existing pending comment, before the first pending suggestion
        insert_at = next(
            (i for i in pending_indices if queue[i].get("source", "suggestion") != "comment"),
            pending_indices[-1] + 1 if pending_indices else 0,
        )
    else:
        # After all pending items
        insert_at = pending_indices[-1] + 1 if pending_indices else 0
    queue.insert(insert_at, entry)
    save_queue(queue)
    return entry


def move_queue_item(item_id: str, direction: int) -> bool:
    """Move a pending queue item up (direction=-1) or down (direction=1) among pending items."""
    with queue_locked():
        queue = load_queue()
        pending_indices = [i for i, q in enumerate(queue) if q.get("status") == "pending"]
        try:
            item_idx = next(i for i, q in enumerate(queue) if q.get("id") == item_id)
        except StopIteration:
            return False
        pos_in_pending = pending_indices.index(item_idx) if item_idx in pending_indices else -1
        if pos_in_pending == -1:
            return False  # item is not pending, cannot reorder
        target_pos = pos_in_pending + direction
        if target_pos < 0 or target_pos >= len(pending_indices):
            return False
        other_idx = pending_indices[target_pos]
        queue[item_idx], queue[other_idx] = queue[other_idx], queue[item_idx]
        save_queue(queue)
        return True


def update_queue_item(item_id: str, **updates) -> bool:
    with queue_locked():
        queue = load_queue()
        for entry in queue:
            if entry.get("id") == item_id:
                entry.update(updates)
                # Staleness checks (_is_job_running, _reconcile_queue) and the
                # lifecycle sort all read updated_at — keep it honest on every write.
                if "updated_at" not in updates:
                    entry["updated_at"] = time.time()
                save_queue(queue)
                return True
        return False


def remove_queue_item(item_id: str) -> bool:
    with queue_locked():
        queue = load_queue()
        new_q = [e for e in queue if e.get("id") != item_id]
        if len(new_q) == len(queue):
            return False
        save_queue(new_q)
        return True


# ── Suggestions ───────────────────────────────────────────────────────────────

def load_suggestions() -> list[dict]:
    """Load LLM-generated video topic suggestions from disk."""
    try:
        return json.loads(SUGGESTIONS_PATH.read_text())
    except Exception:
        return []


@contextlib.contextmanager
def suggestions_locked():
    """Serialize idea reviews and background news additions across processes."""
    SUGGESTIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(SUGGESTIONS_PATH.with_suffix(".lock"), "a+") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)


def save_suggestions(suggestions: list[dict]) -> None:
    SUGGESTIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=SUGGESTIONS_PATH.parent,
                                     delete=False) as fh:
        json.dump(suggestions, fh, indent=2)
    os.replace(fh.name, SUGGESTIONS_PATH)


def suggestions_transaction(fn):
    @functools.wraps(fn)
    def wrapped(*args, **kwargs):
        with suggestions_locked():
            return fn(*args, **kwargs)
    return wrapped


# ── Channel analytics ─────────────────────────────────────────────────────────

def _parse_duration(iso: str) -> str:
    """Convert ISO 8601 video duration (PT5M30S) to m:ss / h:mm:ss."""
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    if not m:
        return ""
    h, mins, s = int(m.group(1) or 0), int(m.group(2) or 0), int(m.group(3) or 0)
    if h:
        return f"{h}:{mins:02d}:{s:02d}"
    return f"{mins}:{s:02d}"


def fetch_channel_analytics(client_secrets_path: str, max_videos: int = 25, channel: str = "") -> dict:
    """Return channel-level stats and per-video stats for the most recent uploads.

    Returns:
        {
          channel: {name, subscriber_count, view_count, video_count,
                    watch_time_minutes, avg_view_duration_secs},
          videos: [{video_id, title, published_at, thumbnail_url, view_count,
                    like_count, dislike_count, comment_count, duration, privacy,
                    watch_time_minutes, avg_view_duration_secs}]

    ``dislike_count`` comes from the owner-scoped Analytics API (the public Data
    API stopped returning dislikes in 2021, but channel-owner reports still do).
        }
    """
    import datetime
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return {"channel": {}, "videos": []}
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)

        # Channel stats + uploads playlist ID in one call
        ch_resp = youtube.channels().list(
            part="snippet,statistics,contentDetails", mine=True
        ).execute()
        ch_items = ch_resp.get("items", [])
        if not ch_items:
            return {"channel": {}, "videos": []}
        ch = ch_items[0]
        stats = ch.get("statistics", {})
        channel = {
            "name": ch["snippet"]["title"],
            "subscriber_count": int(stats.get("subscriberCount") or 0),
            "view_count": int(stats.get("viewCount") or 0),
            "video_count": int(stats.get("videoCount") or 0),
            "watch_time_minutes": None,
            "avg_view_duration_secs": None,
            "subscribers_gained": None,
            "subscribers_lost": None,
            "impressions": None,
            "ctr": None,
            "daily_views": [],
            "traffic_sources": [],
            "top_countries": [],
        }
        uploads_id = ch["contentDetails"]["relatedPlaylists"]["uploads"]

        # Collect video IDs from the uploads playlist
        video_ids: list[str] = []
        seen_ids: set[str] = set()
        next_page: str | None = None
        while len(video_ids) < max_videos:
            resp = youtube.playlistItems().list(
                part="contentDetails",
                playlistId=uploads_id,
                maxResults=min(50, max_videos - len(video_ids)),
                pageToken=next_page,
            ).execute()
            for item in resp.get("items", []):
                vid = item["contentDetails"].get("videoId", "")
                # Pagination can repeat a page-edge item; duplicate ids become
                # duplicate rows (and duplicate React keys) in the table.
                if vid and vid not in seen_ids:
                    seen_ids.add(vid)
                    video_ids.append(vid)
            next_page = resp.get("nextPageToken")
            if not next_page:
                break

        # Batch-fetch snippet + statistics + contentDetails + status
        videos: list[dict] = []
        for i in range(0, len(video_ids), 50):
            batch = video_ids[i:i + 50]
            vresp = youtube.videos().list(
                part="snippet,statistics,contentDetails,status",
                id=",".join(batch),
            ).execute()
            for v in vresp.get("items", []):
                snip = v.get("snippet", {})
                vstats = v.get("statistics", {})
                thumb = (
                    snip.get("thumbnails", {}).get("medium", {}).get("url")
                    or snip.get("thumbnails", {}).get("default", {}).get("url")
                    or ""
                )
                videos.append({
                    "video_id": v["id"],
                    "title": snip.get("title", ""),
                    "published_at": snip.get("publishedAt", ""),
                    "thumbnail_url": thumb,
                    "view_count": int(vstats.get("viewCount") or 0),
                    "like_count": int(vstats.get("likeCount") or 0),
                    "dislike_count": None,
                    "comment_count": int(vstats.get("commentCount") or 0),
                    "duration": _parse_duration(v.get("contentDetails", {}).get("duration", "")),
                    "privacy": v.get("status", {}).get("privacyStatus", ""),
                    "watch_time_minutes": None,
                    "avg_view_duration_secs": None,
                    "impressions": None,
                    "ctr": None,
                    "avg_view_pct": None,
                })

        # Re-sort newest first (playlist order, but batch call may shuffle)
        id_order = {vid: idx for idx, vid in enumerate(video_ids)}
        videos.sort(key=lambda v: id_order.get(v["video_id"], 999))

        # ── YouTube Analytics API (yt-analytics.readonly scope) ───────────────
        # Each query is wrapped individually so a single failure doesn't wipe
        # out the rest of the data.
        today = datetime.date.today().isoformat()
        start_28 = (datetime.date.today() - datetime.timedelta(days=28)).isoformat()

        _TRAFFIC_LABELS = {
            "YT_SEARCH": "YouTube Search",
            "SUGGESTED_VIDEO": "Suggested Videos",
            "EXT_URL": "External",
            "DIRECT_OR_UNKNOWN": "Direct / Unknown",
            "YT_CHANNEL": "Channel Page",
            "YT_OTHER_PAGE": "Other YouTube",
            "NO_LINK_EMBEDDED": "Embedded",
            "NOTIFICATION": "Notifications",
            "END_SCREEN": "End Screen",
            "YT_PLAYLIST_PAGE": "Playlists",
            "HASHTAGS": "Hashtags",
            "SHORTS": "YouTube Shorts",
        }

        def _rows(rep: dict, *metric_names) -> dict[str, list]:
            """Extract named columns from an Analytics API response."""
            headers = [h["name"] for h in rep.get("columnHeaders", [])]
            idxs = {m: headers.index(m) for m in metric_names if m in headers}
            result: dict[str, list] = {m: [] for m in metric_names}
            for row in rep.get("rows", []):
                for m, i in idxs.items():
                    result[m].append(row[i])
            return result

        try:
            yt_analytics = build("youtubeAnalytics", "v2", credentials=creds)

            # 1. Channel totals: watch time, avg duration, subs gained/lost
            try:
                ch_rep = yt_analytics.reports().query(
                    ids="channel==MINE", startDate="2000-01-01", endDate=today,
                    metrics="estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost",
                ).execute()
                ch_rows = ch_rep.get("rows", [])
                if ch_rows:
                    channel["watch_time_minutes"] = int(ch_rows[0][0] or 0)
                    channel["avg_view_duration_secs"] = int(ch_rows[0][1] or 0)
                    channel["subscribers_gained"] = int(ch_rows[0][2] or 0)
                    channel["subscribers_lost"] = int(ch_rows[0][3] or 0)
            except Exception as exc:
                logger.info("Analytics totals query failed: %s", exc)

            # 2. Impressions + CTR (available from 2018 onwards)
            try:
                imp_rep = yt_analytics.reports().query(
                    ids="channel==MINE", startDate="2018-01-01", endDate=today,
                    metrics="impressions,impressionClickThroughRate",
                ).execute()
                imp_rows = imp_rep.get("rows", [])
                if imp_rows:
                    channel["impressions"] = int(imp_rows[0][0] or 0)
                    channel["ctr"] = round(float(imp_rows[0][1] or 0), 4)
            except Exception as exc:
                logger.info("Analytics impressions query failed: %s", exc)

            # 3. Daily views — last 28 days
            try:
                daily_rep = yt_analytics.reports().query(
                    ids="channel==MINE", startDate=start_28, endDate=today,
                    dimensions="day", metrics="views",
                ).execute()
                channel["daily_views"] = [
                    {"date": row[0], "views": int(row[1] or 0)}
                    for row in daily_rep.get("rows", [])
                ]
            except Exception as exc:
                logger.info("Analytics daily views query failed: %s", exc)

            # 4. Traffic sources
            try:
                traffic_rep = yt_analytics.reports().query(
                    ids="channel==MINE", startDate="2000-01-01", endDate=today,
                    dimensions="insightTrafficSourceType",
                    metrics="views", sort="-views", maxResults=10,
                ).execute()
                total_traffic = sum(int(r[1] or 0) for r in traffic_rep.get("rows", []))
                channel["traffic_sources"] = [
                    {
                        "source": r[0],
                        "label": _TRAFFIC_LABELS.get(r[0], r[0].replace("_", " ").title()),
                        "views": int(r[1] or 0),
                        "pct": round(int(r[1] or 0) / total_traffic * 100) if total_traffic else 0,
                    }
                    for r in traffic_rep.get("rows", [])
                ]
            except Exception as exc:
                logger.info("Analytics traffic sources query failed: %s", exc)

            # 5. Top countries
            try:
                country_rep = yt_analytics.reports().query(
                    ids="channel==MINE", startDate="2000-01-01", endDate=today,
                    dimensions="country", metrics="views",
                    sort="-views", maxResults=5,
                ).execute()
                total_country = sum(int(r[1] or 0) for r in country_rep.get("rows", []))
                channel["top_countries"] = [
                    {
                        "country": r[0],
                        "views": int(r[1] or 0),
                        "pct": round(int(r[1] or 0) / total_country * 100) if total_country else 0,
                    }
                    for r in country_rep.get("rows", [])
                ]
            except Exception as exc:
                logger.info("Analytics countries query failed: %s", exc)

            # 6. Per-video: watch time, avg duration, impressions, CTR, avg view %.
            # The Analytics API caps a video== filter at 500 ids and report rows
            # at 200, so query in chunks — the table now spans every upload.
            for start in range(0, len(video_ids), 200):
                chunk = video_ids[start:start + 200]
                try:
                    vid_rep = yt_analytics.reports().query(
                        ids="channel==MINE", startDate="2000-01-01", endDate=today,
                        dimensions="video",
                        metrics="estimatedMinutesWatched,averageViewDuration,impressions,impressionClickThroughRate,averageViewPercentage",
                        filters="video==" + ",".join(chunk),
                        maxResults=len(chunk),
                    ).execute()
                    headers = [h["name"] for h in vid_rep.get("columnHeaders", [])]
                    def _col(name): return headers.index(name) if name in headers else None
                    vid_idx = _col("video")
                    vid_map: dict[str, dict] = {}
                    for row in vid_rep.get("rows", []):
                        if vid_idx is not None:
                            def _v(c): return row[c] if c is not None else None
                            vid_map[row[vid_idx]] = {
                                "watch_time_minutes": int(_v(_col("estimatedMinutesWatched")) or 0),
                                "avg_view_duration_secs": int(_v(_col("averageViewDuration")) or 0),
                                "impressions": int(_v(_col("impressions")) or 0),
                                "ctr": round(float(_v(_col("impressionClickThroughRate")) or 0), 4),
                                "avg_view_pct": round(float(_v(_col("averageViewPercentage")) or 0), 1),
                            }
                    for v in videos:
                        if v["video_id"] in vid_map:
                            v.update(vid_map[v["video_id"]])
                except Exception as exc:
                    logger.info("Analytics per-video query failed: %s", exc)

                # 7. Per-video dislikes — only channel-owner Analytics reports
                # still expose these (the public Data API dropped them in 2021).
                # Queried separately so a failure can't wipe the metrics above.
                try:
                    dis_rep = yt_analytics.reports().query(
                        ids="channel==MINE", startDate="2000-01-01", endDate=today,
                        dimensions="video", metrics="dislikes",
                        filters="video==" + ",".join(chunk),
                        maxResults=len(chunk),
                    ).execute()
                    dis_map = {row[0]: int(row[1] or 0) for row in dis_rep.get("rows", [])}
                    for v in videos:
                        if v["video_id"] in dis_map:
                            v["dislike_count"] = dis_map[v["video_id"]]
                except Exception as exc:
                    logger.info("Analytics dislikes query failed: %s", exc)

        except Exception as exc:
            logger.info("YouTube Analytics API unavailable (may need re-auth): %s", exc)

        logger.info("Fetched analytics for %d videos", len(videos))
        return {"channel": channel, "videos": videos}
    except Exception as exc:
        logger.warning("fetch_channel_analytics failed: %s", exc)
        return {"channel": {}, "videos": [], "error": str(exc)[:300]}


# ── Engagement-model training data ────────────────────────────────────────────

_ISO8601_DURATION_RE = re.compile(r"^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$")


def _iso8601_duration_seconds(s: str) -> int:
    """Parse a YouTube ISO-8601 duration like 'PT1M30S' into total seconds (0 if unparseable)."""
    m = _ISO8601_DURATION_RE.match(s or "")
    if not m:
        return 0
    h, mn, sec = (int(g) if g else 0 for g in m.groups())
    return h * 3600 + mn * 60 + sec


def fetch_training_rows(client_secrets_path: str, max_videos: int = 500, channel: str = "",
                        days_window: int = 6) -> list[dict]:
    """Return raw per-video rows for the engagement model (issue #50).

    For every upload on the authenticated channel (newest first, up to
    ``max_videos``) returns the title, description, full publish timestamp,
    privacy status, video duration (seconds), and a ``{date: views}`` map
    covering the video's first days. The caller sums the first-N-day view counts
    (N = the configured prediction horizon), derives a Short/long-form flag, and
    decides which rows are usable (public, old enough to have a complete window);
    see ``pipeline.engagement.build_dataset``.

    Returns:
        [{video_id, title, description, published_at, privacy, duration_seconds,
          day_views: {"YYYY-MM-DD": int, ...}}]

    Note: the Analytics API omits days with zero views, so an absent date means
    "no views that day", not "missing data" — the caller's data-lag filter is
    what guarantees the first N days are complete.
    """
    import datetime
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return []
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)

        ch_resp = youtube.channels().list(part="contentDetails", mine=True).execute()
        ch_items = ch_resp.get("items", [])
        if not ch_items:
            return []
        uploads_id = ch_items[0]["contentDetails"]["relatedPlaylists"]["uploads"]

        # Full uploads playlist (newest first) — no 25-video cap.
        video_ids: list[str] = []
        seen_ids: set[str] = set()
        next_page: str | None = None
        while len(video_ids) < max_videos:
            resp = youtube.playlistItems().list(
                part="contentDetails",
                playlistId=uploads_id,
                maxResults=min(50, max_videos - len(video_ids)),
                pageToken=next_page,
            ).execute()
            for item in resp.get("items", []):
                vid = item["contentDetails"].get("videoId", "")
                # Pagination can repeat a page-edge item; duplicate ids become
                # duplicate training samples for the predictive model.
                if vid and vid not in seen_ids:
                    seen_ids.add(vid)
                    video_ids.append(vid)
            next_page = resp.get("nextPageToken")
            if not next_page:
                break
        if not video_ids:
            return []

        # Title + description + publish time + privacy + duration (batched, 50 at a time).
        meta: dict[str, dict] = {}
        for i in range(0, len(video_ids), 50):
            batch = video_ids[i:i + 50]
            vresp = youtube.videos().list(
                part="snippet,status,contentDetails", id=",".join(batch),
            ).execute()
            for v in vresp.get("items", []):
                snip = v.get("snippet", {})
                meta[v["id"]] = {
                    "video_id": v["id"],
                    "title": snip.get("title", ""),
                    "description": snip.get("description", ""),
                    "published_at": snip.get("publishedAt", ""),
                    "privacy": v.get("status", {}).get("privacyStatus", ""),
                    "duration_seconds": _iso8601_duration_seconds(
                        v.get("contentDetails", {}).get("duration", "")),
                    "day_views": {},
                }

        # Per-video daily views over each video's first days. One Analytics query
        # per video, each bounded to a short post-publish window (`days_window`
        # past publish — wide enough to cover the prediction horizon plus the
        # analytics data lag, while keeping every query tiny). Failures are
        # isolated so one bad video doesn't wipe the batch.
        today = datetime.date.today()
        try:
            yt_analytics = build("youtubeAnalytics", "v2", credentials=creds)
        except Exception as exc:
            logger.info("YouTube Analytics API unavailable for training rows: %s", exc)
            yt_analytics = None
        if yt_analytics is not None:
            for vid, row in meta.items():
                iso = row["published_at"]
                if not iso:
                    continue
                try:
                    pub = datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).date()
                except Exception:
                    continue
                end = min(today, pub + datetime.timedelta(days=days_window))
                try:
                    rep = yt_analytics.reports().query(
                        ids="channel==MINE",
                        startDate=pub.isoformat(), endDate=end.isoformat(),
                        dimensions="day", metrics="views",
                        filters="video==" + vid,
                    ).execute()
                    headers = [h["name"] for h in rep.get("columnHeaders", [])]
                    di = headers.index("day") if "day" in headers else 0
                    vi = headers.index("views") if "views" in headers else 1
                    for r in rep.get("rows", []):
                        row["day_views"][r[di]] = int(r[vi] or 0)
                except Exception as exc:
                    logger.info("Per-video daily-views query failed for %s: %s", vid, exc)

        rows = [meta[vid] for vid in video_ids if vid in meta]
        logger.info("Fetched %d engagement training rows", len(rows))
        return rows
    except Exception as exc:
        logger.warning("fetch_training_rows failed: %s", exc)
        return []


# ── Channel video title fetching ──────────────────────────────────────────────

def fetch_channel_video_titles(client_secrets_path: str, max_results: int = 50, channel: str = "") -> list[str]:
    """Return titles of videos uploaded to the authenticated user's channel (newest first)."""
    creds = _load_credentials(client_secrets_path, channel)
    if not creds:
        return []
    try:
        _Creds, _Req, _Flow, build, _MFU = _google_imports()
        youtube = build("youtube", "v3", credentials=creds)

        # Get the uploads playlist ID for this channel
        ch_resp = youtube.channels().list(part="contentDetails", mine=True).execute()
        items = ch_resp.get("items", [])
        if not items:
            return []
        uploads_id = items[0]["contentDetails"]["relatedPlaylists"]["uploads"]

        titles: list[str] = []
        next_page: str | None = None
        while len(titles) < max_results:
            resp = youtube.playlistItems().list(
                part="snippet",
                playlistId=uploads_id,
                maxResults=min(50, max_results - len(titles)),
                pageToken=next_page,
            ).execute()
            for item in resp.get("items", []):
                t = item["snippet"].get("title", "")
                if t and t not in ("Private video", "Deleted video"):
                    titles.append(t)
            next_page = resp.get("nextPageToken")
            if not next_page:
                break
        logger.info("Fetched %d channel video titles", len(titles))
        return titles
    except Exception as exc:
        logger.warning("fetch_channel_video_titles failed: %s", exc)
        return []


def load_video_titles_cache() -> dict:
    try:
        data = json.loads(VIDEO_TITLES_CACHE_PATH.read_text())
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_video_titles_cache(data: dict) -> None:
    VIDEO_TITLES_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    VIDEO_TITLES_CACHE_PATH.write_text(json.dumps(data, indent=2))


def cached_channel_video_titles(client_secrets_path: str, channel: str = "",
                                max_results: int = 500,
                                max_age: float = _VIDEO_TITLES_TTL,
                                force: bool = False) -> list[str]:
    """Channel video titles backed by a persistent per-channel cache, so idea
    generation doesn't re-query the YouTube API on every call. Re-fetches only
    when the cached entry is older than ``max_age`` (or ``force``); on a fetch
    failure it falls back to the last-known list so callers degrade gracefully."""
    key = channel or DEFAULT_CHANNEL_KEY
    cache = load_video_titles_cache()
    entry = cache.get(key) if isinstance(cache.get(key), dict) else None
    if entry and not force:
        age = time.time() - float(entry.get("fetched_at", 0) or 0)
        if age < max_age:
            return list(entry.get("titles", []))
    titles = fetch_channel_video_titles(client_secrets_path, max_results=max_results, channel=channel)
    if not titles and entry:
        # Fetch failed or returned nothing — keep serving the last good list.
        return list(entry.get("titles", []))
    cache[key] = {"titles": titles, "fetched_at": time.time(), "count": len(titles)}
    save_video_titles_cache(cache)
    return titles
