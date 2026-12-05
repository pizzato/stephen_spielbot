# Installation

Stephen Spielbot has two roles. The **controller** runs the web app, holds the config
and the finished videos, and drives everything else. The **workers** are GPU machines
that render images, video, narration, and music.

They can be the same machine. `make install` with no worker list sets up a
single-machine install where the controller is also the (localhost) worker.

On an existing Mac controller, run `make install` there: it reads `comfy_workers`
from `~/.config/video-generator/config.yaml`, downloads missing models once, then
syncs them and deploys the containers to each configured worker over SSH.
The command uses the code in your current checkout.

## Requirements

=== "Controller"

    - Python 3.11+; the song-conversion runtimes use Python 3.10–3.12, discovered
      automatically or selected with [`SVC_PYTHON`](environment.md#install-time-variables)
    - Node.js 20+ — builds the React frontend (`make install` skips the UI build without it)
    - FFmpeg — final assembly
    - A local vLLM server **or** an API key for Claude, Grok, or OpenAI (script writing)
    - Passwordless SSH to each worker (`ssh-copy-id`) — not needed for a single-machine install
    - Optional: [c2patool](https://github.com/contentauth/c2pa-rs) + OpenSSL, for
      [C2PA Content Credentials](manual/settings.md#content-credentials-c2pa) on published
      videos. Signing is skipped silently when it isn't installed.

=== "Workers (GPU machines)"

    - An NVIDIA GPU with enough VRAM for LTX 2.5 (the default models total ~90 GB on disk)
    - Docker Engine + Docker Compose v2
    - The [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html)

    ComfyUI (LTX 2.5 / FLUX / ACE-Step / MiniMax Music 3) and F5-TTS/Chatterbox run as
    **containers** that `make install` builds and deploys. A worker needs no Python,
    conda, or ComfyUI install of its own.

## Quick start

```bash
git clone https://github.com/pizzato/stephen_spielbot
cd stephen_spielbot
make install WORKERS="s1 s2 s3"   # deps, models, workers, config.yaml, web UI
make start                        # start the workers, then launch the app
```

Then open [http://localhost:8001](http://localhost:8001).

For optional **FLUX 3 Image Klein NVFP4** on Blackwell workers, accept the
[BFL model conditions](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy),
save a Hugging Face read token in Settings (or set `HF_TOKEN`), then run:

```bash
make install INSTALL_FLUX3=1
```

This also repairs the four-file FLUX 3 bundle on existing workers, including the
local prompt upsampler and renamed checkpoint (~17.2 GB total). It installs
ComfyUI 0.45.0; existing style selections are unchanged. Select it afterwards
under **Settings → Styles → Image model → Generation**. Plain `make install`
installs the supporting ComfyUI snapshot without downloading the optional weights.
See [model requirements and licence](models.md#image-engines-per-style).

For optional **Qwen-Image 2.1 Turbo** (research/evaluation only), use:

```bash
make install INSTALL_QWEN_TURBO=1
# Install or repair both optional bundles across all configured workers:
make install INSTALL_FLUX3=1 INSTALL_QWEN_TURBO=1
```

Turbo downloads the official INT8 diffusion model, INT8 Qwen3-VL 8B encoder
and VAE (~17 GB total). Files already present are reused. The installer checks
every file in each requested bundle even when the default models already exist,
syncs missing files to the other workers, and fails if a requested bundle remains
incomplete. It does not select either engine for your styles. Turbo requires a
separate commercial licence from Qwen for commercial use.

For **MiniMax H3 video**, install the scene engine under **Settings → Infrastructure
→ Video models** or **Acted-scene models**. Its bundle includes the shared 2.81 GB
INT8 video VAE. When upgrading a worker that already has H3 video weights, rerun
`make install` to fetch the VAE if missing. H3 video remains opt-in on new workers.

For optional **pi-H3 2-step DWD** video generation, use:

```bash
make install INSTALL_PIH3=1
```

This installs or repairs the five-file bundle (~42.3 GB total, about 2.2 GB extra
when the current base H3 video stack is installed) and deploys the supporting ComfyUI
0.45.0 worker with pinned piFlow and Kijai BF16 Sol-Attn nodes. Re-run it to update
workers installed with the earlier INT8 attention workflow; no replacement model
weights are needed. Select **pi-H3 2-step DWD** afterwards under
**Settings → Styles → Video models → Narrated & silent scenes**. Existing style
selections are unchanged. The adapter and base model use the MiniMax H3 Community
License; see [requirements and limits](models.md#pi-h3-two-step-dwd).

Omit `WORKERS=...` for a single-machine (localhost) setup, or run `make install` with no
arguments and it prompts once. An existing `config.yaml` is never overwritten.

!!! tip "Single machine"
    On one Linux box with a GPU, `make install` (no arguments, blank at the prompt)
    configures `localhost` as the worker. It's managed with plain local commands — no
    SSH — but still needs Docker and the NVIDIA Container Toolkit.

### What `make install` does

Model downloads and worker builds use credentials in this order: `HF_TOKEN`,
`HUGGING_FACE_HUB_TOKEN`, the saved `hf_token` in config, then local Hugging Face
CLI credentials. The token prompt appears only when none is available; leaving it
blank lets the download worker use its own CLI credentials. Tokens are passed to
workers through standard input and to download tools through their environment.

1. Creates `.venv` and installs the Python requirements
2. Seeds `~/.config/video-generator/config.yaml` with your worker list (first run only)
3. Downloads the [models](models.md) (~90 GB) and the 10-voice LibriVox character voice library
4. Builds and deploys the [worker containers](cluster.md) over SSH, verifies each one
   registers the ComfyUI nodes the workflows need, and points the config at them
5. Installs **SoulX-Singer SVC** and **Seed-VC** in separate virtual environments on
   the controller and workers, including the SoulX conversion checkpoint, pitch
   extractor and content encoder; shared Demucs weights are prefetched on the
   controller, and lyric alignment stays available
   (SoulX updates its own virtual environment's pip automatically before installing
   dependencies; it does not upgrade system Python packages)
6. Installs the web backend deps and builds the React frontend

The macOS login service (a LaunchAgent that keeps the app running) is opt-in — the
installer asks, or set `INSTALL_SERVICE=1 make install` to install it without asking.

### Suno account connection

Suno is an optional cloud music provider. It needs no music weights or GPU worker;
the app's backend dependencies include its MCP client. Choose **Sign in to Suno**
in the **Generate on Suno** dialog or under **Settings → Infrastructure → Music
models**, then complete the browser authorization. A free account can connect.
The available models, voices, generation credits and download entitlements come
from the account.

Spielbot has its own connection, separate from Codex's Suno MCP authorization.
The callback returns to the controller's localhost, so complete sign-in in a
browser on that machine or forward its callback port when using a remote browser.
The **Generate on Suno** dialog in the Song tab or film editor lets you configure the
request, including a saved Suno Voice. Optional model and voice defaults are under
**Styles → Narrator & audio**. See
[Music models](manual/settings.md#music-models) for credits and take handling.
Suno requires explicit generation and **Use this take** to download and like the
chosen song. New takes are filed in **Stephen Spielbot** and the Style playlist. Automatic
music generation, including scoring during rendering, always uses MiniMax Music 3,
which must be available on a GPU worker even when you use Suno for manual songs.
An already imported soundtrack is reused.

### Song voice conversion

Both [singing voice conversion engines](models.md#singing-voice-conversion-per-style)
are part of `make install`. **SoulX-Singer SVC** is the default; select **Seed-VC** per
style under **Settings → Styles → Narrator & audio → Singing voice conversion**.
This choice does not enable automated re-voicing.

Controller runtimes live under `~/.local/share/video-generator/seed-vc` and
`~/.local/share/video-generator/soulx-singer`, each with its own virtual environment.
The worker copies live at `/opt/seed-vc` and `/opt/soulx-singer` inside ComfyUI's
container, with persistent model storage. Keep the Seed-VC environment even when
using SoulX: the shared Demucs separator and lyric aligner use it.

Run `make install` on the controller to install or repair the application, including
both re-voicing engines and their models. No separate script is needed.
For a repair limited to re-voicing, without rebuilding the application:

```bash
make svc-install               # controller + workers; W=s2 limits the worker side
```

The app tries the selected engine on available workers, then on the controller.
SoulX uses CUDA when available and CPU otherwise; CPU conversion is slower. Missing
SoulX models produce an install error rather than switching to another voice engine.
SoulX uses its prefetched local models; Seed-VC weights and the shared faster-whisper
lyric-alignment model are downloaded on their first use.

SoulX prefetching uses resumable HTTP downloads. Worker builds retain downloads
in a per-host Docker build cache and copy the models into the finished image
for offline use. The controller's `HF_TOKEN` (or saved Hugging Face CLI login)
is forwarded as a temporary build secret and over stdin for worker repairs;
the token is not stored in the image or worker configuration. The download log
reports whether a token is available. See
[slow startup downloads](troubleshooting.md#make-start-waits-at-a-soulx-model-download).

## Day-to-day commands

```bash
make start      # start every worker's containers + the web app
make stop       # stop everything
make restart    # stop, then start
make status     # health of the app and every worker container
make logs W=s2  # tail one worker's container logs
```

`start`, `stop`, `restart`, `status`, and `logs` all accept `W=<host>` to target a single
worker. `make restart-server` restarts only the web app and leaves the workers running.

`make start` also keeps the workers in step with the repo: a host whose image predates a
change to `docker/` is rebuilt before the app starts, and every worker is checked for the
ComfyUI nodes the workflows need. See
[workers stay in step with the repo](cluster.md#workers-stay-in-step-with-the-repo).

!!! note "Frontend changes need a rebuild"
    The backend serves the *built* SPA. After changing frontend code run `make web-build`
    (or use `make web-dev` for hot reload on port 5174), then `make restart-server`.

## Running the web app

The interface is a React + FastAPI app in `webapp/`, served from a single uvicorn
process on port 8001. `make install` builds it; these targets manage it afterwards:

| Target | What it does |
|---|---|
| `make web` | Build the SPA and serve UI + API on `localhost:8001` |
| `make web-build` | Production build of the frontend into `webapp/frontend/dist` |
| `make web-dev` | FastAPI (autoreload) + Vite dev server with `/api` proxy on `localhost:5174` |
| `make restart-server` | Restart just the web app, serving the last build |

## Remote access

`make tailscale` shares the app with your [Tailscale](https://tailscale.com) devices over
tailnet-only HTTPS, so you can drive it from your phone. Turn it off with
`tailscale serve reset`.

Open **Settings → Channels** at that HTTPS address to connect a publishing account
from your phone. Register each provider's displayed callback URL once. Google needs
a Web application OAuth client for this address. A Desktop app client can still
connect channels from localhost on the controller. [YouTube setup](youtube_setup.md)
and [X setup](x_setup.md).

Never expose it publicly — [there is no authentication](security.md).

## Resetting parts of the install

```bash
make clean queue      # clear the render + publish queues (keeps rendered videos)
make clean workers    # remove the worker Docker stacks (containers, volumes, images)
make clean settings   # delete config.yaml + YouTube/X credentials
make clean all        # all of the above
```

Each mode prints what it will delete and asks for confirmation first.

## Uninstalling

```bash
make uninstall
```

Stops everything and removes the service and the worker container stacks (containers,
volumes, and the built `spielbot-*` images), keeping config, models, and rendered videos.

To go further:

```bash
bash scripts/uninstall.sh --purge-data --purge-models
```

`--purge-models` deletes `~/github/ComfyUI` **only where the installer created it** — a
pre-existing ComfyUI install is never deleted, and interactive runs ask first. Videos in
`~/videos` are never touched. Delete the repo folder to finish.

## Next

- [Your first film](first-film.md) — the end-to-end walkthrough
- [Cluster & workers](cluster.md) — multi-worker deployment, GPU injection modes
- [Configuration](configuration.md) — the single config file and the Settings screen
- [Troubleshooting](troubleshooting.md) — when something doesn't come up
