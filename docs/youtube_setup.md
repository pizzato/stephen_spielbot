# YouTube Integration Setup

Stephen Spielbot uses the YouTube Data API v3 to fetch channel comments and upload generated videos.

## Prerequisites

- A Google account with a YouTube channel
- Python packages installed: `pip install google-auth google-auth-oauthlib google-auth-httplib2 google-api-python-client`

---

## Step 1 — Create a Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click **Select a project** → **New Project**
3. Give it a name (e.g. "Stephen Spielbot") → **Create**
4. Make sure the new project is selected in the top dropdown

---

## Step 2 — Enable YouTube Data API v3

1. In the left sidebar: **APIs & Services** → **Library**
2. Search for "YouTube Data API v3"
3. Click it → **Enable**

---

## Step 3 — Configure the OAuth Consent Screen

1. **APIs & Services** → **OAuth consent screen**
2. Choose **External** → **Create**
3. Fill in:
   - App name: "Stephen Spielbot"
   - User support email: your email
   - Developer contact: your email
4. Click **Save and Continue** through the **Scopes** screen (no changes needed)
5. On the **Test users** screen, click **+ Add Users**
6. **Enter your own Google account email address** → click **Add** → **Save and Continue**
7. Click **Back to Dashboard**

> **Critical:** You MUST add yourself as a test user in step 5–6, otherwise Google will show
> "Access blocked: app has not completed verification" when you try to connect. This is a
> Google requirement for apps in testing mode. Only the emails you add here can authorize the app.

---

## Step 4 — Create OAuth 2.0 Credentials

1. For phone access, run `make tailscale` on the controller, connect your phone to the tailnet, and open the printed HTTPS address. **Settings → Channels → Google API** shows the exact redirect URI for that address.
2. Under **APIs & Services → Credentials**, choose **Create credentials → OAuth client ID**.
3. Choose **Web application** for phone access. Under **Authorized redirect URIs**, add the full URI shown in Settings, for example `https://<machine>.<tailnet>.ts.net/api/youtube/auth/callback`. To use the same client from a browser at localhost, also register that browser’s URI, for example `http://localhost:8001/api/youtube/auth/callback`.
4. If you only connect channels on the controller at localhost, a **Desktop app** client also works with Spielbot's local callback.
5. Download the client JSON to the controller. When adding a URI to an existing Web application client, download the updated JSON. [Google’s Web application client setup](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred).

---

## Step 5 — Configure in Stephen Spielbot

1. Open Stephen Spielbot and go to **Settings → Channels**
2. In the **Google API** card, set **Client secrets file** to the JSON path on the controller and save settings. The default path is `~/.config/video-generator/client_secrets.json`. You can keep a Desktop app JSON and a Web application JSON in separate files and choose the one to use for new connections.

---

## Step 6 — Connect a Channel

1. In **Settings → Channels**, select **Connect channel**
2. Tap **Continue to Google** to open consent in a new tab on your current device
3. Sign in with **the same Google account you added as a test user in Step 3**
4. You may see a warning "Google hasn't verified this app" — click **Advanced** → **Go to Stephen Spielbot (unsafe)**
5. Choose the YouTube channel you intend to connect and grant the requested permissions
6. Return to the Settings tab. Spielbot identifies the channel, saves its credentials and updates its status. If sign-in expires after five minutes, select **Connect channel** again.

Each connected channel stores its own OAuth token under
`~/.config/video-generator/` (`youtube_token_<key>.json`; the reserved "default"
channel uses the legacy `youtube_token.json`) and refreshes automatically. You can
connect **multiple channels** — each style picks which channel it publishes to in its
style card, and each channel has its own settings (privacy, category, language,
captions, engagement auto-reply, publish cadence) in the Channels list.

---

## Usage

### Fetching and Evaluating Comments

1. Go to the **Community** screen and click **Fetch & evaluate** — comments are pulled
   from every connected channel and ranked by the LLM; video requests are flagged
2. For a flagged request, click **Approve → queue** to add it to the render queue
   (optionally editing the title first)
3. Non-request comments can get AI-drafted engagement replies per channel, if enabled
   in that channel's settings

### Publishing

Finished videos land in the **publish queue** (Publishing screen). Per channel you can
publish three ways:

- **Manual** — review each finished video and publish it yourself
- **Immediate** — auto-post the moment a render finishes
- **Scheduled** — release queued videos on a per-channel cadence (e.g. N per day);
  reorder with **Manual order**, or force one out with **Publish now**

Uploads attach the script-based captions, topic tags, and the style's playlist, and
respect the channel's privacy/category/language settings. When the video's style has a
narration language set (`tts_language`), that language is stamped on the upload and its
caption track (on both YouTube and X), overriding the channel-level default.

---

## Troubleshooting

**"Access blocked: Stephen Spielbot has not completed the Google verification process"** — You need to add your Google account as a test user. Go back to [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **OAuth consent screen** → **Test users** → **+ Add Users** → enter your email → Save. Then try connecting again.

**"client_secrets.json not configured"** — Check the path in Settings → Channels → Google API. Default: `~/.config/video-generator/client_secrets.json`

**"Not authenticated"** — Connect the channel in Settings → Channels.

**“Status unavailable”** — Spielbot could not verify this channel. The message beside the badge gives the reason, such as exhausted quota or a network timeout. Check again after the quota resets or service recovers.

If the project’s daily quota is exhausted, **Connect channel** shows the reset time before asking for consent. Try again after that time so Spielbot can identify the channel.

**“redirect_uri_mismatch”** — Copy the complete URI from **Settings → Channels → Google API** on the device you are using. Add it to the Web application client, then download the updated JSON to the controller and save its path in Settings.

**"Google hasn't verified this app" warning** — This is expected. Click **Advanced** → **Go to Stephen Spielbot (unsafe)** to proceed.

**Token expired errors** — Reconnect the affected channel in **Settings → Channels**. If this recurs weekly, check the Google OAuth consent screen. For an external project in **Testing**, refresh tokens for YouTube scopes expire after seven days. [Google's refresh token expiration rules](https://developers.google.com/identity/protocols/oauth2#expiration).

**Upload quota errors** — Check the project’s quota usage in Google Cloud Console. Daily quotas reset at midnight Pacific time. [YouTube Data API quota costs](https://developers.google.com/youtube/data/determine_quota_cost).
