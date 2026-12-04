<p align="center">
  <img src="assets/StephenSpielbot.png" alt="Stephen Spielbot" width="220">
</p>

# Stephen Spielbot

An AI video generator that turns a topic into a fully produced short film — complete with cinematic visuals, narration or scenes acted out by its characters, and background music.

<p align="center">
  <a href="https://www.youtube.com/watch?v=1XMU1_QnRa4">
    <img src="https://img.youtube.com/vi/1XMU1_QnRa4/maxresdefault.jpg" alt="Watch: how Stephen Spielbot works" width="640"><br>
    ▶️ Watch how it works
  </a>
</p>

<p align="center">
  <b><a href="https://pizzato.github.io/stephen_spielbot/">📖 Documentation &amp; manual</a></b>
  &nbsp;·&nbsp;
  <b><a href="https://medium.com/@pizzato/i-will-never-direct-a-movie-again-65bd4e9e6797">✍️ The story: “I will never direct a movie again”</a></b>
</p>

## What it does

1. **Script** — an LLM (local vLLM, Claude, Grok, or OpenAI) drafts and critiques the whole story as prose, you review it, and it is then divided into scenes with visual prompts, narration, and a mood-matched music description
2. **Images** — FLUX.2 Klein (the default per-style image engine) generates each scene's first-frame still, with optional recurring [characters](docs/characters.md) kept consistent via reference images. [Qwen-Image 2.1](https://huggingface.co/Qwen/Qwen-Image-2.1) is an opt-in alternative for generation, with NVFP4 weights for GB10 and an official **8-step Turbo** engine (research licence only; `make install INSTALL_QWEN_TURBO=1`). [FLUX 3 Image Klein NVFP4](docs/models.md#image-engines-per-style) adds optional 16-step generation with local prompt upsampling, a 2-megapixel native canvas and character references on Blackwell workers, with conditional commercial-use terms; install its gated weights with `make install INSTALL_FLUX3=1`. Both flags can be combined and repair missing files across existing workers. Masked edits stay on FLUX.2. **Scene first frames** can optionally use official **[MiniMax H3 Image](docs/models.md#minimax-h3-image-scene-first-frames)** to generate a still directly with character references. Its per-style size setting saves either the video-size image (default) or a 4K still with a 3840-pixel long edge; video resolution and the selected generation/edit engines stay unchanged. Download the optional bundle under Infrastructure → Image models and regenerate existing scene images to apply it (see [Settings](docs/manual/settings.md#image-model))
3. **Video** — [LTX 2.5](https://huggingface.co/Lightricks/LTX-2.5) animates each scene from its still via ComfyUI (local or distributed workers). Optional **[pi-H3 2-step DWD](docs/models.md#pi-h3-two-step-dwd)** adds fast image-to-video with native stereo audio; install with `make install INSTALL_PIH3=1`, then select it per style. LTX remains the default. Standard MiniMax H3 and Ref2VA scenes use the shared [INT8 video decoder](docs/models.md#video-engines-per-style)
4. **Narration** — [F5-TTS](https://github.com/SWivid/F5-TTS) synthesises speech with voice cloning from a reference WAV. The default weights are the Apache-2.0 [OpenF5-TTS-Base](https://huggingface.co/mrfakename/OpenF5-TTS-Base) so narration is licensed for commercial use — see [docs/tts_licensing.md](docs/tts_licensing.md). A per-style voice-model picker adds [Chatterbox Multilingual](https://github.com/resemble-ai/chatterbox) (23 languages, with a per-style narration language that also drives the script's language)
5. **Dialogue** — scenes can instead be [acted or silent](docs/performance_films.md): the characters speak on screen, with MiniMax H3 Ref2VA generating picture and voice together from their portraits
6. **Music** — [MiniMax Music 3](https://huggingface.co/MiniMaxAI/MiniMax-Music3) generates automatic background music from the LLM's mood description during rendering, under its community license, and the score is mixed in at the very end (switch it off per style or per film). The Song tab’s normal **Generate** action also uses MiniMax; **Generate on Suno** offers a connected Suno account for that request. The [**Music video** format](docs/performance_films.md#singing-films-the-music-video-format) goes further: the LLM writes the story as tagged lyrics, the music model **sings** them (a lead singer is cast from the style's character catalogue and the vocalist is described by sex, age and background; MiniMax expands short Sound briefs into detailed genre and arrangement instructions), and the cast performs the song on camera — or you upload a song you already have and the film is built around that instead. Re-voice either kind of song with a library voice using **SoulX-Singer SVC** (default) or **Seed-VC**, selected per style; both are installed by `make install`
7. **Assembly** — Optional [H3 face repair](docs/manual/edit-film.md#h3-face-repair) redraws tracked faces from character references. Enable it by style or scene for single-character shots. In the film editor you can mark individual faces in a group shot and create a repaired take. FFmpeg mixes everything into a single video with synced audio. Films aimed at QHD/4K (or upscaled later from the film editor) go through [FlashVSR](https://github.com/OpenImagingLab/FlashVSR) video super-resolution by default — see [upscaler modes](docs/models.md#upscaler-modes)

**Suno** is also available through its official MCP connection. Choose **Generate
on Suno** in the Song tab or film editor to review the song, pick a saved Suno
Voice, and set duration, Max Mode and other generation controls. If Suno needs
you to sign in again, choose **Sign in to Suno** in the dialog to keep your edits.
You can also manage the connection under [Settings → Infrastructure → Music models](docs/manual/settings.md#music-models).
If a saved Suno Voice has the same name as the song’s lead singer, the dialog
selects it for you. Otherwise it uses the voice default from **Styles →
Narrator & audio**, where you can also set the model. Spielbot files both takes
in Suno's **Stephen Spielbot** workspace and the film's Style playlist.
Importing a new take gives that song a thumbs-up in Suno. Automatic music
generation, including scoring during rendering, always uses MiniMax Music 3; imported
soundtracks are reused. Suno uses account generation
and download entitlements, with usage rights subject to Suno's terms and your plan.

Finished music videos can [**Realign lyrics to song**](docs/manual/edit-film.md#realign-lyrics-to-song)
to correct scene lyric assignments and caption timings while keeping the existing cuts.
Each new music video also gets a downloadable [**Spotify Canvas**](docs/manual/edit-film.md#spotify-canvas).
Preview it or generate a new shot from a prompt on the Film tab, even after working-file cleanup.

A film's **format** decides how the story is staged: narrated throughout, entirely
[**acted**](docs/performance_films.md) — the characters speaking on screen, no narrator and
no music — a [**music video**](docs/performance_films.md#singing-films-the-music-video-format)
sung end to end, or mixed, with acted, narrated and silent scenes side by side. Each scene then
takes the render path its mode asks for — and a style can send its
[silent scenes down the acted path too](docs/performance_films.md#silent-scenes-performed),
performed on H3 from their own first frame (plus the portraits of anyone in shot) so a
wordless beat matches the takes it cuts against.

Around the pipeline, the web app also handles the full channel workflow: a render
queue with automation — global or per style, unattended in any format, music videos
included, their song written, sung and re-voiced before the pictures are made —
AI-suggested video ideas, optional per-style [news research](docs/manual/ideas.md#news-monitor)
in a dedicated News tab using OpenAI, Claude or Grok web tools with existing API keys
(or optional X post search), shared cached research and a global daily research cap,
with on-demand, AI Ideas page-visit or scheduled checks (default once daily when scheduled),
self-contained, sourced directions, people appearance references with best-guess
character fallbacks and uncertainty warnings, and unattended news-to-video
or news-to-song creation, per-scene editing with image
inpainting, clip trimming, per-scene review marks (to be reviewed / to work on /
approved) and version history, per-video [working-file cleanup](docs/manual/edit-film.md#clean-up-working-files)
(manual per video, automatic per style after approval or upload; keeps the final,
scripts, captions, music and narration), opening titles and end credits
joined onto the finished film, an ending fade that dips the last seconds to
black, one-click **restyling** (the same script
or finished film in another visual style), misspelling-proof cover thumbnails (text-free
artwork in the style's own engine + real-font typography with per-style fonts,
colours, and accent words), publishing to **YouTube** (multi-channel, with
playlists, captions — attached or burned into the picture — and tags) and **X**, a publish scheduler with per-channel
cadence, comment fetching / AI replies / community engagement, a predictive
engagement model, and optional per-style video attribution metadata and C2PA
"AI-generated" content credentials on published videos.

Spielbot organizes the [video library](docs/manual/films.md#where-the-files-are)
under `~/videos/` into `scripts/`, `rendering/`, `approved/`, and `archived/`.
Within each stage, projects follow the parent and child folders from Settings → Styles.
Each finished film's MP4 sits alongside its project folder.

## Quick start

**Controller** (runs the web app): Python 3.11+, Node.js 20+, FFmpeg, and a local
vLLM server **or** an API key (Claude, Grok, or OpenAI) for script generation.
**Workers** (GPU machines): Docker + the
[NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) —
ComfyUI and TTS run as containers that `make install` builds and
deploys, so a worker needs no Python of its own. One machine can be both.

```bash
git clone https://github.com/pizzato/stephen_spielbot
cd stephen_spielbot
make install WORKERS="s1 s2 s3"   # deps, models, workers, config.yaml, web UI
make start                        # start ComfyUI on all workers, then launch the app
```

Omit `WORKERS=...` for a single-machine (localhost) setup, or run `make install`
with no args to be prompted. Then open [http://localhost:8001](http://localhost:8001).

`make install` also installs SoulX-Singer SVC and Seed-VC on the controller and workers,
plus the controller's shared re-voicing tools. Re-run it to repair missing runtimes or
models; no separate re-voicing script needs to be run. SoulX model downloads use
resumable HTTP and a per-worker Docker build cache; the controller's Hugging Face
token or saved CLI login is forwarded securely during installation and repair.

```bash
make stop      # stop everything
make status    # check health of the app and all workers
```

Full setup, cluster deployment, and uninstall instructions:
**[Installation](https://pizzato.github.io/stephen_spielbot/installation/)**.

## Security

The web app has **no authentication** and is meant to run bound to `localhost`
as a single-user tool — anyone who can reach port 8001 has full control. Don't
expose it to untrusted networks. `make tailscale` shares it with your tailnet
(no app auth, tailnet-only — never public). See [`SECURITY.md`](SECURITY.md).

You can connect publishing accounts in **Settings → Channels** from localhost or
from your phone over Tailscale HTTPS. For phone sign-in, register the callback URL
shown there with each provider. [YouTube setup](docs/youtube_setup.md) and [X setup](docs/x_setup.md).

## Documentation

Everything lives at **[pizzato.github.io/stephen_spielbot](https://pizzato.github.io/stephen_spielbot/)**:

- [Installation](https://pizzato.github.io/stephen_spielbot/installation/) — requirements, `make install`, day-to-day commands
- [Your first film](https://pizzato.github.io/stephen_spielbot/first-film/) — topic → script → render → publish, end to end
- [The manual](https://pizzato.github.io/stephen_spielbot/manual/) — every screen in the web app, control by control
- [Configuration](https://pizzato.github.io/stephen_spielbot/configuration/) · [Environment variables](https://pizzato.github.io/stephen_spielbot/environment/) · [Models](https://pizzato.github.io/stephen_spielbot/models/)
- [Cluster & workers](https://pizzato.github.io/stephen_spielbot/cluster/) · [Architecture](https://pizzato.github.io/stephen_spielbot/architecture/) · [Troubleshooting](https://pizzato.github.io/stephen_spielbot/troubleshooting/)

The source for that site is [`docs/`](docs/) — `make docs-serve` previews it locally.
Guides that also read well on GitHub:

- [`docs/characters.md`](docs/characters.md) — recurring characters: consistent looks, reference images, voices, and uploaded or generated turnaround sheets used automatically for images and acted-scene wardrobe
- [`docs/performance_films.md`](docs/performance_films.md) — acted scenes and performance films: portraits + dialogue straight to video, no first frame or TTS
- [`docs/orchestration.md`](docs/orchestration.md) — the durable SQLite task layer and how renders execute
- [`docs/browsing-performance.md`](docs/browsing-performance.md) — browsing optimisations, measurements, and remaining bottlenecks
- [`docs/youtube_setup.md`](docs/youtube_setup.md) — Google Cloud / OAuth setup for YouTube publishing
- [`docs/x_setup.md`](docs/x_setup.md) — X (Twitter) developer app setup for posting
- [`docker/README.md`](docker/README.md) — the containerized worker stack in detail
- [`webapp/README.md`](webapp/README.md) — web UI architecture and development workflow
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — dev setup, tests, and the CI gate

## Channels using this tool

<!-- CHANNELS:START -->
- [Stephen Spielbot (@StephenSpielbot)](https://www.youtube.com/@StephenSpielbot) — YouTube · The original
- [Stephen Spielbot Music (@SpielbotMusic)](https://www.youtube.com/@SpielbotMusic) — YouTube
- [A Brief History of Botkind (@BHOBk)](https://www.youtube.com/@BHOBk) — YouTube
- [A Brief History of Botkind (@aBHOBk)](https://x.com/aBHOBk) — X
- [Amelia and the World (@AmeliaAndTheWorld)](https://www.youtube.com/@AmeliaAndTheWorld) — YouTube
<!-- CHANNELS:END -->

Making films with Stephen Spielbot? Add your channel to
[`channels.yaml`](channels.yaml) and open a pull request — that file is the only
thing you need to edit. On merge, a GitHub Action regenerates this list and the
app's **About** screen, and opens a follow-up pull request with the result. Run
`make channels` if you want to preview the result locally.

## License

Stephen Spielbot's code is licensed under [Apache-2.0](LICENSE).

The AI **models** it downloads each carry their own licenses — see
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and
[`docs/tts_licensing.md`](docs/tts_licensing.md).
The bundled FLUX.2 Klein, LTX-Video, ACE-Step, and OpenF5 narration models
are commercial-friendly; the original F5-TTS narration weights are offered only
as an opt-in **non-commercial** preview, Qwen-Image 2.1 is an opt-in
research-only image engine. MiniMax Music 3, used for standard and automatic music
generation, and the optional MiniMax visual engines carry their own community licenses.
Optional FLUX 3 Klein has conditional commercial-output
permission under the FLUX Kommunity License. Review the notices before monetizing.

> "Stephen Spielbot" is a playful name and is not affiliated with, endorsed by,
> or connected to Steven Spielberg or any of his companies.
