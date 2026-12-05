# X (Twitter) Integration Setup

Stephen Spielbot can post finished videos to X, reply to mentions, and pull
basic analytics. Posting works on the free API tier; **reading** (mentions,
replies, analytics) requires a paid tier — see [Limits](#limits).

## Step 1 — Create an X developer app

1. Go to the [X Developer Portal](https://developer.x.com/) and sign up
   (the free tier is enough to start)
2. Create a **Project** and an **App** inside it
3. In the app's **User authentication settings**, click **Set up**:
   - App permissions: **Read and write**
   - Type of App: **Native App** (public client with PKCE)
   - For sign-in on the controller at localhost, register `http://127.0.0.1:8723/callback` as a callback URI.
   - For sign-in from a phone, run `make tailscale` on the controller and open the printed HTTPS address on the phone while connected to the tailnet. Under **Settings → Channels → X**, copy the callback URL shown beneath **Client ID**. Add that exact URL to the X app, for example `https://<machine>.<tailnet>.ts.net/api/x/auth/callback`. You can register both callbacks.
   - Website URL: anything valid (e.g. your channel URL)

## Step 2 — Enter the client credentials

1. Copy the app's **OAuth 2.0 Client ID**
2. In Stephen Spielbot: **Settings → Channels → X** → paste it into **Client ID**
3. **Client Secret** is only needed if you created a *confidential* client —
   leave it blank for a Native App

## Step 3 — Connect an account

1. Save settings, then click **Connect X account** under **Settings → Channels → X**
2. Tap **Continue to X**. In the new tab on your device, authorize the account you want to post from. If X redirects repeatedly, open the link in a private tab.
3. Return to Settings to see the connected account. Spielbot stores its token on the controller at `~/.config/video-generator/x_token_<account>.json`.

If X reports a rate limit or the connection check times out, the account shows
**status unavailable**. Return to Settings after access recovers to check again.
If X rejects the saved credentials, reconnect the account.

Repeat for extra accounts, then map each **style** to its X account in the
style's settings. After a reconnect, re-check that mapping — accounts are
matched explicitly, and a stale mapping stops auto-posting.

**Alternative (no browser):** the portal's **Keys and tokens** tab gives OAuth
1.0a user keys (API key/secret + Access token/secret). Entering those instead
also works and uses the classic v1.1 media upload.

## News search

The default news source uses LLM web research and does not require an X connection.
The steps below apply only after selecting **X post search** under
[Settings → Infrastructure → News research](manual/settings.md#news-research).

X news monitoring can reuse the account connected above. Configure its search account
in **Settings → Channels → X**, alongside the app credentials and publishing
accounts. OAuth 2.0 tokens refresh automatically using the saved refresh token;
OAuth 1.0a accounts use their existing keys. Client ID and Client Secret alone are not
enough: complete **Connect X account** before searching.

Select an account under **X account for all news searches**. Every style uses this
global selection, including styles without an X publishing account. With
**Automatic** selected, a saved standalone **X search bearer token (optional)**
(or `X_BEARER_TOKEN`) is used first; otherwise, the sole connected account is used
automatically. If several accounts are connected,
choose one for search. This choice does not change any style's publishing destination.
The bearer field remains available as an optional alternative; you do not need to
paste an expiring OAuth 2.0 access token there.

The X app needs recent-search endpoint access with either method. Enable **News
monitoring** for each chosen style, then open **AI ideas → News**. See the
[monitor settings](manual/settings.md#news-monitoring) and
[News tab](manual/ideas.md#news-monitor) for topic queries, source review and unattended
creation.

## Limits

- **Free tier**: posting tweets and media works; mention fetching, reply
  threads, and analytics return errors — the app degrades gracefully but the
  Community features need a paid tier.
- **Video length**: the public API cannot post videos longer than 2:20 (even
  for Premium accounts). Longer films are posted as a text tweet linking to
  the YouTube upload instead.
- **Captions**: for OAuth 1.0a accounts the script's SRT is attached as a
  soft (closed-caption) track; OAuth 2.0 accounts skip this — it's
  best-effort either way. A style with
  [burned-in subtitles](manual/settings.md#cover-first-frame) sidesteps the
  limitation entirely: the captions are part of the picture.
