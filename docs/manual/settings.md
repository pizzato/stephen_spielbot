# Settings

`#/settings`

Studio configuration. Everything here writes to
[`~/.config/video-generator/config.yaml`](../configuration.md).

Seven tabs: **Infrastructure**, **Styles**, **Characters**, **Assets**, **Voices**,
**Channels**, **Automation**.

!!! warning "Unsaved edits are protected"
    Navigating away with staged changes prompts first. And after pulling code that changes
    the config schema, restart the backend (`make restart-server`) before saving — see
    [Troubleshooting](../troubleshooting.md#settings-changes-dont-stick-after-pulling-new-code).

---

## Infrastructure

### Workers

- **ComfyUI workers** — one URL per line; scenes distribute across them in parallel
- **TTS workers** — narration endpoints (port 8189, derived by `make install`)
- **UI worker idle timeout (min)** — how long the UI must be idle before its
  [reserved render worker](../cluster.md#the-reserved-ui-worker) rejoins the pool
- **Temporal AI upscale timeout (min)**
- **Temporal AI upscale chunk (sec)** — a **recovery** setting, not a threshold.
  Every clip is upscaled whole, however long it is. Only when a worker runs out of
  memory — which shows up as a black result — is the clip retried in pieces this long,
  halving until it fits or it gives up. `0` uses the packaged default of 12s.
  Splitting is never the default: joining separately upscaled pieces breaks continuity
  at every seam, worst of all with the generative IC-LoRA upscaler.

A read-only cluster status panel sits alongside, and **Container power** lets you start
and stop worker containers over SSH without leaving the app.

### LLM backend

Pick **Local**, **Claude**, **Grok**, or **OpenAI**, then fill in that backend's fields:

| Backend | Fields |
|---|---|
| Local | Local LLM URL (OpenAI-compatible), model name |
| Claude | API key, model |
| Grok | API key, model |
| OpenAI | API key, model, reasoning effort |

Keys can also come from [environment variables](../environment.md#credentials). Stored
keys are redacted by the API — the field shows a "saved — leave blank to keep"
placeholder.

OpenAI supports GPT-5/GPT-6 and o-series reasoning models using their supported
completion limit and default temperature. Older OpenAI models retain the app's
sampling temperature; Claude and Grok keep their own request formats. If OpenAI
rejects a request, the error includes the API's explanation. Invalid requests are
not retried; temporary server errors and rate limits still are.

**Reasoning effort** applies to those reasoning models only, and defaults to
**none**. A reasoning model pays for its thinking out of the same token budget as
its answer, so on the short calls this app makes — filling one narration, writing
a description, listing tags — a thinking model can spend the entire budget before
writing a single word and return nothing at all. Turning reasoning off gives the
whole budget to the answer. Raise it to `low`/`medium`/`high` if you want the
model to think; pick **model default** to leave the parameter off the request.
Non-reasoning models (`gpt-4o`) and the Grok backend never receive it.

### News research

Choose how every style researches news. **LLM web research** is the default source;
it uses OpenAI, Claude or Grok web-search tools and saves a sourced brief for the video
pipeline. No X account or separate search-provider key is needed. Grok uses its web
tools only, not X search. **X post search** remains available as an alternative.

| Control | Effect |
|---|---|
| **News source** | LLM web research (default), or X post search |
| **Research provider** | Use the LLM backend (default), OpenAI, Claude or Grok; reuses that provider's existing API key |
| **Research model (optional)** | Blank uses the chosen provider's configured model; the model must support web search |
| **Country** | Two-letter country code used to disambiguate subjects; default `AU` |
| **News lookback (hours)** | Recent developments to research; default 48, range 1–168 |
| **Maximum new research checks per day** | Global cap across all styles; default 3, range 1–100, resets at midnight UTC |

A local LLM cannot perform this research. Choose a cloud provider for research while
keeping Local for script writing if desired. Configure its key in the **LLM backend**
fields above or through the existing [environment variables](../environment.md#credentials).

Matching subjects with the same research settings reuse saved research for one hour,
including repeated **Check news now** clicks. Failed attempts have a five-minute
retry cooldown. The global daily cap counts new research attempts, including failures;
cache reuse and subsequent style-specific idea generation do not consume it. A research
attempt may use several tool calls and tokens, and creative idea generation has its
own LLM usage. The limit does not apply to the optional X post-search source.

Settings here do not enable monitoring. Set subjects and choose when each style may
check under [Styles → News monitoring](#news-monitoring). Research and usage records
survive restarts; see [configuration](../configuration.md#shared-web-research) for the
cache and audit-log files.

### Image models

The **Hugging Face token** used to auto-download gated engine weights onto the workers,
then every image engine with its licence and an install state — **Download** pushes the
weights to every ComfyUI worker over SSH. Per-style engine choice lives in the
[Styles](#styles) tab. FLUX 3 Klein NVFP4 requires Blackwell hardware and accepted
BFL model conditions. Its **commercial use subject to licence** label accompanies
the terms shown on the row; **installed** requires its transformer, encoder, VAE, local prompt upsampler
and ComfyUI 0.41.3 with the required nodes.
Qwen-Image 2.1 Turbo is an optional eight-step research engine; its install state
checks the official INT8 transformer, INT8 encoder, VAE and native cache/sampling
nodes. Both bundles can also be installed or repaired with
`make install INSTALL_FLUX3=1 INSTALL_QWEN_TURBO=1`.

**MiniMax H3 Image** (`minimax-h3-image`) is also downloaded here, but selected
only under **Styles → Image model → Scene first frames**. It requires ComfyUI
0.45.0 or newer, the official image diffusion and VAE files (about 21 GB and
1.17 GB), and the shared 32B H3 NVFP4 text encoder. Its row shows its separate
[H3 Image licence](https://huggingface.co/MiniMaxAI/MiniMax-H3-Image/blob/main/LICENSE)
terms; it is not an unrestricted commercial model.

`make install` and `make download-models` also read this saved token automatically.
An explicit `HF_TOKEN` or `HUGGING_FACE_HUB_TOKEN` overrides it; otherwise local
Hugging Face CLI credentials are used when no token is saved.

**Model files downloaded** confirms the download only. If the files are present
but ComfyUI lacks the engine's required nodes or minimum version, the row shows **worker update required**
and identifies the checked worker. Run `make start` on the controller to rebuild
outdated workers, then refresh Settings. The button reads **Downloaded** while an
update is required, so it does not repeat an already successful download. These
states also apply to the video, acted-scene and music model lists.

### Video file metadata

Under **Settings → Styles**, **Embed attribution in video metadata** controls the
MP4 comment containing the Stephen Spielbot credit and repository URL. It is on
by default. Turning it off clears that comment on new renders and rebuilds,
including films without background music and audio-mix fallback output.
It does not remove other source metadata or watermarks in the picture or sound.

### Content Credentials (C2PA)

Also under **Settings → Styles**, **Embed Content Credentials in published videos**
controls signing for that style. Signing declares the video AI-generated by Stephen
Spielbot and includes the repository URL independently of the metadata toggle.
It needs `c2patool` installed (`brew install c2patool`); unavailable or failed signing
is skipped. Existing installations retain their previous C2PA setting and paths
across styles; new installations default to enabled.

- **Signing certificate path** — optional PEM certificate chain for this style.
- **Signing key path** — matching ES256 private key (PKCS#8 PEM).

With both paths blank, the installation reuses its shared local self-signed certificate.
Validators show "issued by an unknown source"; that certificate can link videos across
styles. Set both paths to use a different certificate. All four settings inherit from
parent styles and can be overridden independently.

Rendering/rebuilding and publishing use the film's current style settings. If the
style has been deleted, the film's saved settings are used. Changing these controls
does not rewrite existing files: rebuild a film after disabling them to replace any
comment or signature already embedded in it. Disabling both is not a guarantee of
anonymity and does not change the separate description/footer/hashtag settings.

### Video models

The same list for the scene engines — LTX 2.5, pi-H3 2-step DWD, and the other
MiniMax H3 variants — with each one's licence note. Base nodes ship with ComfyUI;
pi-H3 also needs the piFlow and Kijai BF16 Sol-Attn extensions supplied in the
worker image. Workers from before the BF16 attention correction need a rebuild.
The H3 video engines also require the shared INT8 video VAE. If a worker has
only the older FP16 VAE, use **Download** on the engine or rerun `make install`
to add the missing file. See [Models → Video engines](../models.md#video-engines-per-style).

### Music models

ACE-Step 1.5 and MiniMax Music 3 are downloaded onto workers. **Suno**
runs through an account connection and needs no music model download.

Choose **Sign in to Suno**, finish the authorization in your browser, and return to
Spielbot. The sign-in link is also shown so you can copy it into your default browser.
Use **Cancel sign-in** to discard a pending authorization and start again.
The panel updates when connected and shows the account plan, generation credits,
download credits and available models. **Refresh account** checks the current
entitlements; **Disconnect** removes Spielbot's connection. These actions save
immediately, separately from **Save settings**. A connection made in Codex does not
sign Spielbot in.
The callback returns to the controller's localhost: use a browser on the controller,
or forward the callback port to it when signing in from another machine.

**Generate on Suno** in the Song tab or film editor opens a settings dialog where
you can sign in again if the connection expires, select a Suno Voice and
configure the generation. Sound is prefilled with
a shorter, editable version when the music prompt exceeds 1,000 characters.
**Generate two takes**
files both previews in the **Stephen Spielbot** workspace and the film's Style
playlist in Suno. Spielbot lists preview batches in submission order, oldest first.
**Use this take** downloads and likes the chosen song. Suno generation is manual only;
automatic music generation, including scoring during rendering, always uses MiniMax
Music 3. An already imported soundtrack is reused.
When Suno charges for downloads, importing a take can use one download credit,
in addition to the generation charge. Previewing does not request a download.
Usage rights depend on Suno's terms and the track's plan when
generated. See [Models → Music engines](../models.md#music-engines-per-style).

### Voice models

The available TTS engines, with their licence status shown, so you can see at a glance
which are commercial-safe. See [model licensing](../tts_licensing.md).

### Predictive model

**Prediction horizon (days)**, **Minimum training samples**, and **Data lag / exclusion
(days)** — explained on the [Channel Analytics](analytics.md#predictive-model) page.

### Backup & restore

Export the whole configuration — config, styles, characters, voices, and your prompt
overrides — as one file, and restore it on another machine.

### Prompts

Opens the [prompt editor](prompts.md) at `#/prompts`.

---

## Styles

A **style** is the unit of creative configuration: it owns the voice, the visuals, the
render quality, the channel, and the script instructions. Everything downstream inherits
from it.

Styles can have a **parent**. A child stores only what it overrides and resolves the rest
through the chain, so "Documentary Shorts" can be "Documentary, but portrait and six
scenes". The same parent chain determines the folders for that style in the
[video library](films.md#where-the-files-are). After you reparent a style, the controller refiles projects already
organized by style when they are idle.

A style also carries its own [automation](#automation) — how much of the pipeline runs
unattended for its films — edited on the Automation tab. Its optional [news
monitor](#news-monitoring) is configured on the Styles tab.

### Identity & destination

| Field | Purpose |
|---|---|
| **Name**, **Parent style**, **Description** | Identity and inheritance |
| **YouTube channel** | Which connected channel this style publishes to |
| **YouTube playlist** | None, a playlist id, or `__auto__` to find-or-create one named after the style |
| **X account** | Which connected X account it posts from |

!!! note "A style with no channel never uploads"
    That's a legitimate configuration — a channel-less style gives you a clean dedup scope
    for ideas without publishing anywhere. It is never silently mapped to your first
    channel.

### Automatic working-file cleanup

Under **Styles → Identity & destination**, each style has **Automatic working-file
cleanup**: **Off — clean up manually** (default), **After final-video approval**,
or **After successful upload to YouTube or X**. Save Settings to apply the choice.
This is an explicit setting on that style: it is not inherited by child styles,
there is no global fallback, and a missing/deleted style does not enable cleanup.

The choice applies to existing and future videos of that style. Already eligible
videos are cleaned on the next regular backend check (about every three minutes).
Approval means the final video's publishing approval, not a script or scene
review. Successful uploads also trigger it immediately; failed uploads never do.
Busy films retry later, including after a backend restart. Each milestone runs
at most once successfully. Turning the setting off cancels pending cleanup.

Cleanup permanently removes working scene videos, duplicate renders, old visual
versions and caches. It preserves the final video, scripts, closed captions,
music, narration, Spotify Canvas and reusable current/reference images. Editing the video after
cleanup requires rendering a new copy. See **[Clean up working files](edit-film.md#clean-up-working-files)**
for the exact scope and the per-video manual action, preview and deletion record.

### Cover & first frame

**Opening cover** (`none` / `image`) and **cover hold** — how long the cover stays on
screen, in seconds (0.04–3, default 1). A single frame is a flash YouTube's frame picker
discards; a second reads as its own shot. The burn freezes the picture for that long
while the audio keeps running; the cover already carries the title, so the old
big-title-overlay mode is gone (legacy `text` configs burn the cover image).

**Burned-in subtitles** — burn the script's captions into the video picture itself
(open captions) when a render finishes. The same track that would be attached as an
SRT on upload is rendered into the frames, so it survives any player — including
X posts, where API uploads can't always carry a caption track. Every rebuild that
regenerates the final (remix, re-voice, music change, reassemble) re-burns it, and a
[localized cut](edit-film.md#localize) is burned in its own language. The track covers
everything spoken or sung: narration, the dialogue lines acted scenes perform, and a
song film's lyrics (paced through the measured singing, so instrumental stretches stay
clean); only truly silent scenes carry no cues. A finished film can also gain or lose
the burn after the fact from the film editor's **Subtitles** card
(see [Edit film](edit-film.md#film)). Viewers can't
switch burned captions off, so a channel that also attaches the SRT (the channel's
**Upload captions** toggle) would show doubled text to viewers who turn CC on.

**Subtitle style** — how those burned captions look, per style, with the same kind
of editor as cover typography: a font picker (the bundled display faces or any font
installed on this machine; *Default* keeps the plain sans ffmpeg draws on its own),
text size, text colour, outline width and colour, bold, a drop shadow, an optional
solid backdrop box (colour + opacity) behind each line, position (top / middle /
bottom, left / centre / right) and the margin from the edge. The preview beside the
controls is one frame drawn by the very ffmpeg filter that burns real films, over a
stand-in background, in landscape or portrait. The look is resolved live from the
style at burn time, so a tweak applies to the next render or rebuild — a film that
already carries burned captions picks it up on its next rebuild (or via the film
editor's **Subtitles** card: remove, then burn again). Soft caption tracks (the SRT
uploaded with a video) are unaffected by the look — players style those themselves.

Two **timing** controls sit with the look and shape every caption track the film
produces, burned and soft alike:

- **Minimum on screen** (seconds, default 2.5) — a caption shorter than this is first
  joined with the next one on the same scene into a two-line caption (each half stays
  one line, so the stack never grows past two; a caption that already fills a line, or
  a gap of more than 1.5 s between the two, holds instead), and whatever still falls
  short is held longer — up to the next caption's start, never over it. Short lyric
  lines read as couplets instead of one-second flashes. `0` shows every line exactly as
  it is spoken or sung.
- **Delay** (seconds, default 0) — shifts the whole track later; negative shifts it
  earlier. For a film whose captions read a touch early or late as a whole.

Song films date each lyric line from the measured singing itself: with
[lyric alignment](#narrator-audio) on, the divide whisper-aligns the lyric sheet against
the track's vocal stem and keeps each line's sung time on its scene, so its caption
starts when the line is actually heard rather than at an evenly-paced estimate.

**Cover typography** — how cover titles look. Diffusion models misspell in-image text,
so covers are never asked to paint it: the background is always generated **text-free**,
with the style's own image engine (it matches the film's look instead of the legacy
FLUX.1-schnell pin), and the title is drawn on top with real fonts. Font (a bundled
thumbnail-grade set plus anything installed on the machine), position, alignment, case,
size, colours, an optional backdrop card, and an **accent rule** (first/last/longest
word — a different colour and size for the word that matters) are all set here, with a
live preview rendered by the exact code that composites real covers. The rule only
decides how a new film's title-derived cover phrase is written: the chosen word arrives
wrapped in `*asterisks*` (`The Silent *City*`), and **only marked words are ever
accented**. Edit the film's phrase to move the asterisks, add more, or strip them for a
cover with no accent at all; a line break in the phrase forces a line on the cover. Use
**Re-apply title text** on the cover card to restyle an existing cover instantly
— no image regeneration needed. Regenerating a cover rerolls only the artwork; the words
are always pixel-perfect.

**Non-Latin titles** — the bundled display faces are Latin-only, so a Chinese or Japanese
title set in one of them would come out as a row of empty boxes. When the chosen font has
no glyphs for the phrase, the renderer silently swaps in a face that does: the bundled
**Noto Sans SC Black** (Simplified Chinese, Japanese kanji and kana — so those covers look
the same on every machine), or, for scripts it does not carry (Korean, Arabic, Hebrew,
Devanagari), the first installed font that covers the phrase. Only the fallback changes;
every other typography setting still applies. Chinese and Japanese are written without
spaces, so their titles break **between characters** instead — a long title fills two or
three big lines rather than one small one, and never starts a line on closing punctuation.
The accent rule has nothing word-shaped to grab in those scripts, so the default phrase
marks a single character; `*asterisks*` mark the exact characters they wrap.

### Script & content

| Field | Effect |
|---|---|
| **Default format** | `Narration`, `Dialogue`, `Mixed`, `Silent`, or `Music video` — what this style films by default: the [Create screen](create.md#format) starts on it, [AI ideas](ideas.md) are pitched to suit it, and unattended films are written in it. Every film can still switch formats on the Create screen. A child style inherits its parent's; `Music video` unfolds its song steps under [Automation](#what-automation-makes) |
| **Video length (minutes)** | The style's default runtime. The script's word budget is length × the narrator's cadence, divided into 10–15 s scenes |
| **Scenes** | How many scenes that length becomes. *Auto* leaves it to the scene size (~12 s narrated, ~10 s a take when the scenes are clips); a count divides the length instead, so fewer scenes are longer ones — never past what the video engine holds in one take. [Create](create.md#length-scenes-and-resolution) can override it per film |
| **Visual style** | Appended to every image prompt |
| **Video / motion style** | Camera and subject movement guidance for video prompts |
| **Video negative prompt** | Per-style LTX negative; blank uses the built-in quality default |
| **Title style** | How generated titles should be phrased |
| **Extra script instructions** | Free-text direction handed to the script LLM |
| **Script — avoid** | Things to keep *out* of generated scripts |
| **YouTube description suffix** | Appended to every description |
| **Attribution footer / X hashtags / YouTube tags** | The open-source attribution added to published videos |

For music videos, use **Extra script instructions** to set the balance of singing,
non-singing narrative scenes and artist-free imagery. Ask for cutaways throughout the
song, including sung passages, and describe when people should act without miming.
Keep shot variety there: wides, action, details and portraits belong in separate scenes.
Keep **Visual style** focused on lighting, palette and medium. For music videos, visual
and motion styles guide the script writer, who chooses one concrete composition,
location, outfit and action per scene. The full profile is not appended to music-shot
image or video prompts. Location menus and wardrobe possibilities belong in script
instructions; physical identity comes from the character's portrait.
Each image defaults to one continuous composition, with the same location and clothing
throughout its take. Panels, montages and changing backgrounds must be explicitly
authored exceptions, normally no more than one scene per film.
Clothing changes requested in a style apply to future videos using that style; use a
film's own brief or assigned wardrobe for a change specific to one video.

### Video models

A film can hold two kinds of scene, and each has its own model, picked side by side:

| Picker | Renders |
|---|---|
| **Narrated & silent scenes** | Each scene from its first-frame still (LTX 2.5, pi-H3 2-step DWD or another MiniMax H3 I2V engine) — for narration-only films. In a *mixed* film the narrated scenes are shot as silent takes on the acted-scene engine below, so the whole film comes off one model |
| **Acted (dialogue) scenes** | Each acted scene — picture and spoken dialogue in one pass — from the characters' portraits and cast voices (a MiniMax H3 Ref2VA variant) |

**Sampling steps** beneath them overrides configurable MiniMax scene engines,
including acted Ref2VA. 0 keeps each engine's default (Turbo 4, base H3 15).
**pi-H3 2-step DWD always uses two steps**; LTX and H3 Image ignore this setting.
Selecting pi-H3 leaves the shared control
available for the acted-scene model.

**Chained scenes** continues to apply to acted scenes when pi-H3 is selected.
pi-H3 I2V clips do not chain; their scene budgets remain single-clip.
Install pi-H3 through Infrastructure, or `make install INSTALL_PIH3=1`, before
selecting it. See [pi-H3 requirements and limits](../models.md#pi-h3-two-step-dwd).

### Narrator & audio

**Voice model** (the TTS engine), **narration language** — which also drives the script's
language on multilingual engines — and **narrator voice**. Plus the audio mix, and the
**Music** toggle: score every film in this style, or none. Music is mixed in at the very
end, never baked into a scene — off leaves a film with only its voices and room tone, and
[Create](create.md#music) can override the choice per film. Acted films never get a score.

Changing **Voice model** also applies when you next regenerate narration on an existing
film, either from its **Narrator** card or a scene's **Narration** button. The new engine
is saved on that film; its language, pacing and mix settings stay as recorded. See
[Edit film → Narrator](edit-film.md#narrator).

Music generation has no default-provider picker. The [Song tab](script.md#song)
uses **MiniMax Music 3** for its normal **Generate** action, with a separate
**Generate on Suno** action for a Suno request. The film editor offers the same
choice: **Regenerate music** / **Sing it again** uses MiniMax, while **Generate on
Suno** creates previews. You can sign in directly from that dialog.
**Infrastructure → Music models** also offers Suno sign-in and local weight downloads.

The read-only **Automatic music: MiniMax Music 3** row is shown in both the style's
audio settings and **Automation**. This engine is fixed for automatic songs and
scoring during rendering. An already imported soundtrack is reused. Suno requires
**Generate on Suno** followed by **Use this take**. For music videos, MiniMax expands
short Sound descriptions into a detailed structured caption before generating a
fresh take. It caps a track at 6 minutes and carries its own community licence.

**Suno model** and **Suno singing voice** are optional defaults inherited by child
styles. **Generate on Suno** selects a voice from the connected account if its name
matches the song’s **Lead singer**. Otherwise it uses the style’s singing voice,
or the model’s own vocalist when the style has no voice set. You can change either
selection for the request. **Account default** lets Suno choose the model.
The voices you can select depend on your Suno plan and entitlements. Create or
clone voices in Suno itself.
These voices control Suno generation, independently of Spielbot's library voice
descriptions and the separate conversion engine below.

**Singing voice conversion** chooses **SoulX-Singer SVC** (default) or **Seed-VC** for
this style's **Sing this as…** / **Sing it as…** actions and automated song re-voicing.
Child styles inherit the choice unless they override it. Both convert the original
vocal stem and mix it back with the existing instruments; changing the picker does
not alter a finished song or enable **Re-voice the finished track as that voice**.
Use the Song tab to make a new version with the selected engine. This controls voice
conversion, independently of the music model and narration voice model. See
[singing voice conversion models](../models.md#singing-voice-conversion-per-style).

**Lyric timing** — *Align lyrics to the sung track* (on by default) applies to
[music videos](../performance_films.md#singing-films-the-music-video-format) only: at
divide time the lyric sheet is whisper-aligned against the song's separated vocal stem,
so every scene names and cuts on the words actually sung under it. It needs the
re-voicing tools included in `make install`; without them — or when the alignment can't
be trusted — the energy measurement is used instead, so it is safe to leave on.
Repeated choruses are matched in order across the whole song. Changing this setting
does not retime an existing film: use [**Realign lyrics to song**](edit-film.md#realign-lyrics-to-song)
in the film editor to update lyric assignments within its existing shots. That explicit
action runs independently of this toggle and leaves the assignments unchanged if
alignment fails.

**Cadence** replaces the old voice-speed multiplier: it is the narrator's speaking pace in
**words per minute**. Each voice has a measured *natural* cadence (see the Voices tab);
setting a target cadence speeds the voice up or slows it down (target ÷ natural becomes
the TTS speed), and the same number sizes every script's word budget for the chosen video
length. *Reset to natural pace* clears the target.

### Render quality

**Resolution**, **first-pass steps**, **second-pass steps**. Higher is slower and more
detailed.

**H3 face repair** sets this style’s default for new video renders and scene
re-shoots. **Off** leaves the shot as rendered. **Automatic (small faces)** runs
repair when the detected face is small for the frame. **On** checks each eligible
shot and fades the repair as the face fills the frame. Child styles inherit the
default, and individual scenes can override it. Each repaired scene adds a GPU
pass. See [H3 face repair](edit-film.md#h3-face-repair) for requirements and take
selection.

The resolution picker includes the **QHD** and **4K** finishing targets: the engines
cannot render at those sizes, so a film aimed at one renders at FHD (same orientation)
and is lifted to the target by a finishing upscale before the final is assembled. When
anything in the style targets QHD/4K — the resolution here or a size preset below — a
**Finishing upscaler** picker appears: **FlashVSR** (the default — video super-resolution,
~4 min per 5 s scene at 2× on a GB10), **Fast** (plain ffmpeg resample) or one of the
other AI modes from the [Edit film upscaler](edit-film.md#upscale-video)
(LTX latent, LTX IC-LoRA, H3 latent). The AI modes shoot every scene through a ComfyUI
upscaler and take real render time. If an AI mode fails on a scene, that scene falls
back to Fast rather than failing the film.

### Image model

**Scene first frames** chooses **Image model** (default) or **MiniMax H3 Image**
(`first_frame_source: image` / `h3`). H3 Image generates a still directly from the
scene's image prompt and available character references. Selecting it does not
change the style's generation or edit engine. Existing styles with `h3` selected
now use the official image model for newly generated scene openings.

When H3 Image is selected, **H3 Image size** (`h3_image_size`) offers:

- **Video size** (`video`, default): save the image at the film's render size.
- **4K** (`4k`): save a larger image with a **3840-pixel long edge**, preserving
  the film's aspect ratio. This is an image size, not a 4-megapixel target. The
  video's resolution stays unchanged.

The source and size settings inherit independently from the parent style.
Changing either setting applies to new or regenerated images, not existing files.

The option applies to script previews, film scene-image regeneration, and missing
first frames during rendering, including silent and sung takes. It inherits through
parent styles and is stamped into render jobs for resume. Existing frames are reused:
regenerate a scene image to apply the new source or size. **No first frame**, hand-picked
locations and continuation handoffs retain their existing behaviour. Film-editor
image regeneration uses the style's current source. Portraits, covers and masked
edits keep their selected image engine.

Install **MiniMax H3 Image** (`minimax-h3-image`) on each rendering worker under
**Infrastructure → Image models**. It uses the official native ComfyUI workflow
with six fixed sampling steps; the video sampling-step override does not affect
it. It is available only through **Scene first frames**, not the general generation
or masked-edit picker. A missing model or required node fails the request instead
of silently switching engines. See [model requirements](../models.md#minimax-h3-image-scene-first-frames).

The [MiniMax-H3-Image Community License](https://huggingface.co/MiniMaxAI/MiniMax-H3-Image/blob/main/LICENSE)
has territorial restrictions and requires separate written authorization for
third-party hosted services or annualized revenue above US$1M, including affiliates.
Check its commercial attribution and public-output disclosure requirements before use.

Separate engines for **generation** and for **edit (mask + prompt)** inpainting. Default is
FLUX.2 Klein for both. **Qwen-Image 2.1**, **Qwen-Image 2.1 NVFP4** and
**Qwen-Image 2.1 Turbo** are opt-in generation engines under the research licence.
NVFP4 uses Blackwell FP4 weights; Turbo uses the official INT8 eight-step checkpoint
with its trained sampling schedule and prefix cache. All accept character references. The
worker image for this version of the app includes the ComfyUI release they
need. None appears in the edit picker — masked inpaint stays on FLUX. The
licence note under the picker is the same restriction. **FLUX 3 Image Klein NVFP4**
is another optional generation engine for Blackwell, with 16 steps, local prompt upsampling, a 2-megapixel native canvas and character
references. Only FLUX 3 uses these settings; output sizes and other engines remain
unchanged. Its commercial-output permission is conditional under the FLUX Kommunity
License; read the note beneath the picker. It also stays out of the masked edit picker. See
[Models → Image engines](../models.md#image-engines-per-style).

### Size presets

Three buckets — Small / Medium / Large — each pairing a video **length in minutes** with a
**resolution**. [AI ideas](ideas.md) offers these as a one-tap size, so each style's
"Small" means what that style wants it to mean.

### News monitoring

**When to check news** defaults to **Off — never check**. Choose another mode to turn
researched news into ideas using this style's instructions and default format. For
example, a Music video style can turn Australian political news into songs. The
subjects choose what is monitored; the style's extra instructions choose the angle
and tone. The source and research provider are shared global settings under
[Infrastructure → News research](#news-research).

| Control | Effect |
|---|---|
| **Subjects to research** | Plain-language interests for LLM research, such as `Medicare and public healthcare in Australia` or `OpenAI announcements` |
| **X search query** | Shown instead when X post search is selected; uses X query syntax, for example `(Australia OR Canberra) (politics OR parliament) lang:en -is:retweet` |
| **When to check news** | **Off — never check**, **On demand**, **When opening AI Ideas**, or **Scheduled** |
| **Checks per day** | Shown for Scheduled only; default 1 (daily). Even spacing like publishing: 2 = every 12 hours, 0.5 = every two days. Range 0.5–96 |
| **Maximum ideas per check** | 1–5 ideas for this style; default 1 |
| **Find reference pictures of named people** | Seek appearance references when creating a film from the idea and keep them with that film's characters |
| **Automatically accept news ideas** | Put new ideas directly into Accepted; otherwise they wait in Ideas |
| **Automatically queue accepted news ideas** | Add accepted news ideas to the render queue using their saved size from the style's presets; Small by default |

**Off** prevents every search for this style, including **Check news now**. **On demand**
searches only when you press that button. **When opening AI Ideas** checks opted-in
styles once when you visit AI Ideas, whichever tab you open; switching tabs or styles
does not search again. Quick revisits within one minute share the previous check.
Keeping the page open does not trigger further searches. **Scheduled** runs in the
background while the backend is running, spacing attempts from the last check (including
failures and manual checks). The first scheduled check can run immediately if never checked.
Manual checks bypass that spacing, but still reuse the one-hour research cache and obey
the failed-attempt cooldown and daily research cap. Changing a subject does not bypass
the schedule.

Existing minute-based monitors become **On demand** on upgrade. Choose **Scheduled**
explicitly to resume background checks, starting at one check per day. Matching subjects
share LLM research across styles. Each style still creates its own creative ideas from
the saved facts. Selecting X post search uses X API credits instead.

Automatic queueing is independent of automatic acceptance. Leave auto-accept off to
review ideas yourself; accepted ideas are then queued on the next monitor check.

A child inherits the complete news-monitor settings from its parent. Editing a control
overrides that settings group; use the parent-value link to inherit it again.

**Enable unattended news videos** stages automatic acceptance and queueing, plus the
style's existing **Auto-start** and **Auto-approve scripts** flags. For a Music video
style it also enables **Write and generate the song** and **Auto-approve songs**. These
pipeline flags affect other queued films in this style too, and descendants inherit
them. It keeps the chosen news-check mode; on-demand discovery still requires a click.
**Save settings** applies the changes. Publishing continues to follow the
separate publishing settings.

Choose the shared provider under [Infrastructure → News research](#news-research), or
configure an account under [Channels → X](#x-news-search) if using X post search.
Check status, review saved research and source links, and use **Check news now** in
[AI ideas → News](ideas.md#news-monitor).
Scheduled monitoring runs only while the backend is running. A disabled monitor makes no checks.

### Characters

A summary of the cast available to this style: by default every **global** character, plus
the ones that belong to this style or a style above it in the hierarchy. Manage (and
move) them on the **Characters** tab.

Enable **Do not inherit parent and global characters** to use only library characters
owned by this style. Save settings to apply it to singer selection, script casting,
and rendering. Film-specific characters still work, and assets are unaffected. The
toggle defaults to off and applies only to the selected style; children do not inherit
the toggle. Turning it off restores the global and ancestor cast.

---

## Characters

The character library, browsed by home. A picker mirroring the **Styles** tree sits on
top — **Global** first, then the style hierarchy, each pill counting the characters that
live there — and clicking a pill lists that home's characters. **Global characters** are
inherited by every style unless it enables **Do not inherit parent and global characters**;
a character that **belongs to a style** is used
only by that style and the styles under it — so a parent style's cast flows to all its
children unless they enable that toggle. Each card has **name**, **also known as**, **appearance**, **sex**, **age**,
**background** (nationality, language, accent — free text), **voice**, an enabled
switch, and a **Belongs to** picker to move it between the global pool and any style.
Sex and age drive the library-voice auto-cast; together with background they also define
the character's vocalist identity when a music video casts them as its lead singer (see
[Singing films](../performance_films.md#singing-films-the-music-video-format)). Reference images stay visible while you edit; uploading, portrait rolls, and
version picks apply after **Save settings**. Generated portraits use the owning style's
image model and visual look (global characters use the default style's). Films inherit
their style's cast and can add film-specific characters of their own.

Each saved card also has **Upload sheet** to import a PNG, JPEG or WebP turnaround
image, even without a portrait or worker. Or build a **turnaround sheet** — front,
three-quarter, side and back views in one strip, from the character's reference image.
Pick the engine each time you build
one: the **image model** takes seconds and lays out four clean panels but only
approximates the face, while the **camera orbit** films the character turning on a worker
(minutes) and keeps the real face and the real back of the head. An orbit keeps its clip,
so **Adjust frames** lets you drag each panel to the frame you actually want and
re-stitch without rendering again. Saved sheets are used by default for scene images,
first frames and covers with reference-capable models, and as wardrobe references
alongside portraits in acted and singing scenes. Explicit wardrobe assets take precedence;
**Portrait clothes only** disables the default sheet for a scene. The portrait stays saved
and is the fallback after removing a sheet. Uploading replaces any orbit clip and frame
choices. Re-render existing images and takes to apply a changed sheet.

See [Characters](../characters.md) for how consistency is enforced across scenes.

---

## Assets

The location and wardrobe **catalogue** — reference images that outlive one film, scoped
to styles (global pool + per-style, children inherit). The character inheritance
toggle does not affect assets. A film's
[Characters & Artifacts](script.md#characters-artifacts) wall shows the catalogue entries it
actually uses, read-only; a film's own visual of the same name shadows the catalogue one.
Each asset has a name, kind, description, an owning style, and a reference image —
generated in the owning style's look or uploaded.

---

## Voices

The voice library — the 10 bundled public-domain LibriVox voices plus anything you add.

- **Test voice** synthesises a sample so you can hear one before assigning it
- **Record** opens a modal to record a reference clip in the browser, with a reading
  script provided; the clip is re-encoded to WAV client-side
- Uploaded reference WAVs work the same way
- **Calibrate** measures a voice's natural **cadence** (words per minute) by timing a
  fixed passage — **Calibrate all cadences** does the whole library. The number is shown
  on each row and keeps refining automatically from every real narration render. Cadence
  drives the [length → word budget](create.md#length-scenes-and-resolution) sizing and the
  per-style cadence control

Voices are cloned from a single reference clip, so a clean 10–20 seconds is worth more than
a long noisy one.

---

## Channels

Connect YouTube channels and X accounts here. From a phone on the tailnet, open the HTTPS address printed by `make tailscale` on the controller. Each provider's credentials section shows the exact callback to register for that address.

### YouTube

**Google API** — the path to your `client_secrets.json`. Setting that up is covered in
[YouTube setup](../youtube_setup.md).

Select **Connect channel**, then **Continue to Google**. Approve access in the new tab and return to Settings. A **status unavailable** badge gives the reason Spielbot could not verify the connection, such as a quota limit or a timeout. A **not connected** badge indicates that the credentials need attention.

Each connected channel has the following settings.

| Field | Purpose |
|---|---|
| **Video category** | Default YouTube category |
| **Video language** | Default language |
| **Upload captions** | Attach the script SRT on upload |
| **Publishing cadence** | Videos per day, used by the [scheduler](publishing.md#schedule) |
| **Community engagement prompt** | How replies for this channel should sound |
| **Auto-respond** | Draft and send engagement replies for this channel |

### X

Publishing accounts and optional X news search share this section. LLM web research
does not use these credentials. Enter the app's **Client ID**
and, for a confidential client, **Client Secret**, save settings, then use
**Connect X account → Continue to X**. Authorize the account in the new tab and return to Settings.
A rate limit or timeout shows as **status unavailable**. Return to this tab to refresh
the check after X recovers.

Two import modes are also available: **API keys (no browser)** — key, secret, access
token, access token secret — or **OAuth 2.0 tokens**. See [X setup](../x_setup.md).

Per account: **default post text**, **post language**, **publishing cadence**, **community
engagement prompt**, and **auto-respond**.

!!! note "Re-connecting an account"
    Re-connecting maps orphaned styles back to their X account explicitly. It is opt-in —
    there is deliberately no silent fallback to some other account.

#### X news search

These settings apply only when **News source** is **X post search** under
[Infrastructure → News research](#news-research). LLM web research uses the selected
provider's existing API key, including when the provider is Grok.

Choose a connected account under **X account for all news searches**. This is a
global setting: every style uses it, including styles with no X publishing account
or a different one. Each style still chooses its own query and monitoring settings.
OAuth 2.0 access
tokens refresh automatically using the saved refresh token, and OAuth 1.0a accounts
use their existing keys. There is no need to copy an account's access token into a
separate field. Imported OAuth 2.0 tokens need a refresh token to stay connected
after expiry.

The **X search bearer token (optional)** field is a standalone alternative. An
explicitly selected account takes precedence. With **Automatic** selected, a saved
bearer token (or `X_BEARER_TOKEN`) is used; otherwise the sole connected account is
selected automatically. If several accounts are connected, choose one for search.
Stored bearer tokens are redacted; leave the password box blank to keep the saved
value.

The X app still needs recent-search endpoint access. Save settings, then configure
each style's [news monitor](#news-monitoring).

---

## Automation

Off by default. Each checkbox is one gate you're handing over.

### Scope: Global, then per style

The tab opens on a **scope picker** — the same one the
[Characters](#characters) tab uses: a **Global** pill, then your style hierarchy. Global is
the baseline every style automates by; picking a style shows the same settings for that
style alone, and it records **only what you change**. Everything else keeps following
Global — live, so changing Global later moves every style that hasn't overridden it.

A child style inherits its parent's overrides on top of Global, nearest ancestor winning.
Under each setting a line says where the value comes from — *Follows Global*, *Follows
“BHOB”* — and once you override it, that line offers the inherited value back: click it to
drop the override and follow again. The number on a pill is how many overrides that style
has recorded.

So one channel can prepare scripts for you to review while another renders music videos
end to end, from one queue.

Only the settings that resolve against a single **film** are scoped this way. Comment
fetching, AI-idea top-ups and publishing are queue- or channel-wide — there is no one film
to resolve them against — so they appear under Global only.

### What automation makes

Per style (see above), or globally as the baseline.

- **Auto-write scripts for queued items but don't render** — they wait unapproved for you
  to review, edit, and approve
- **Auto-approve scripts** — also writes missing scripts and renders them without review
- **Auto-start the next queue item with a ready script** — loops until the queue is empty.
  Off for a style, its films are prepared but never started for you
- **Top up the empty queue with AI ideas for this style** — when the queue runs dry,
  automation invents a topic and runs it end to end. Invented films render without review,
  so a style is only fed when its own resolved flags also have *auto-approve* and
  *auto-start* on, and it's included in auto-pick (below). Enabled on several styles,
  top-ups rotate between them
- **Include in auto-picked ideas** — whether queue top-ups may invent films in this style
  at all (per style; child styles inherit it). Unticked, the style is manual-only — the
  [AI ideas](ideas.md) screen still offers it
- **Run the script critic on every automation-written script** — QC for consistency,
  repetition, and engagement before it can render. It may rewrite, delete, add, or reorder
  scenes. Choose **1, 2, 3, 5 passes** or **Until stable (≤5)**. Music videos always
  skip the script critic to preserve song timing; the separate song critic below
  remains available
- **Default format** — set per style in the [Styles tab](#script-content); a style's
  scope here just shows its resolved default and links there. The Global scope keeps a
  picker for the baseline — what a style films unless it sets its own. Choosing
  `Music video` (either place) unfolds the song steps below

The two useful middle grounds: *auto-write scripts but don't render* gives you a queue of
drafts to review, and *auto-start with approval required* renders only what you've ticked.

Choosing **Music video** unfolds the song steps, because a music video is built the other
way round from every other film — the song comes first and the pictures follow it:

- **Write and generate the song before the story** — the whole point of the setting. With
  it on, automation does unattended what the [Song tab](script.md#song) does by hand: the
  scenes are then divided against the real track's length and each performed take has its
  own stretch of the song pinned in, so the cast sings the actual words. Off, the song is
  only made at render time, alongside the takes — which means the takes have nothing to
  sing to and the scene timings are guesses.
  **Automatic music: MiniMax Music 3** is fixed for new music, including scoring
  during rendering. It reuses a soundtrack already imported into the film.
  Suno model and singing voice selections apply only to manual Suno generation.
- **Song critic** — `Off`, or **1, 2, 3 passes** of QC over the lyrics (length against the
  clock, singability, hook, subject) before the track is rendered. A pass is one LLM call;
  a bad song caught after the render costs a worker slot
- **Singing voice** — the [voice](#voices) automation asks for, described to the music
  model by gender, age and tone. Left on *the model's own vocalist*, the film's cast
  lead singer decides — the main available news character for news music videos,
  otherwise a character drawn from the style's
  [catalogue](../characters.md) whose sex, age and background the track is sung to
  match (a style with no catalogue lets the songwriter define the vocalist)
- **Re-voice the finished track as that voice** — runs the style's selected singing
  voice conversion engine, as the Song tab's *Sing this as…* does. An available GPU
  worker runs the conversion, with the same engine on the controller as fallback.
  The sung original is kept as a version, so you can put it back. This toggle remains
  separate from the engine picker
- **Auto-approve songs** — off, automation stops once the song exists and parks it in the
  Song tab: no story, no scenes and no render are built on a song you haven't heard. Open
  the film's Song tab, listen, and **Draft the story** to carry it on into the normal
  script review. Turning it back on releases the songs already parked on it: the next
  automation tick drafts each story from the track that is already there, without singing
  a second one. A style that has since left the *song* format keeps its parked items —
  those still wait for the Song tab

### YouTube automation

Global only.

- **⚡ Fully automated mode** — turns on every global step, in this card and the one above
- **Fetch & evaluate comments on a schedule**
- **Minutes between comment sweeps** — how often the schedule actually polls
  (default 60). Each sweep costs YouTube API quota for every connected channel, so
  polling too often can exhaust the project's 10,000-unit daily quota; the same
  interval also paces the X-mentions sweep. When YouTube reports the daily quota
  exhausted, the backend stops calling the API until the midnight-Pacific reset
  instead of retrying.
- **Auto-approve requests above the confidence threshold**
- **Clear declined ideas** — lets previously declined topics resurface in new AI
  suggestions (ignored ones stay hidden). The AI-ideas top-up itself is per style — see
  [What automation makes](#what-automation-makes)
- **Auto-post to YouTube the moment a film finishes** — off means it waits in the publish
  queue
- **Default privacy** — `private`, `unlisted`, or `public`

### X automation

- **Fetch & evaluate X mentions on a schedule** — needs a paid X API tier
- **Auto-approve X requests above the confidence threshold**
- **Auto-post to X the moment a film finishes** — uses the film's style X account; long
  videos fall back to the YouTube link

### Publishing schedule

Finished videos **always** collect in the publish queue
([Publishing → Schedule](publishing.md#schedule)); a manual post completes only that platform and preserves the other platform’s schedule and publishing history.

- **Publish on a schedule instead of the moment a film finishes** — releases them on each
  channel's and account's own **Videos per day** cadence. Mutually exclusive with the
  auto-post toggles above
- **Let comment-requested videos skip the schedule and post immediately** — on by default
- **Require approval before publishing** — finished videos are held until you approve them
  in [Films](films.md); comment-requested videos still post automatically
- **…but let automation publish them without waiting for approval** — the scheduler
  releases them on cadence while they still show as unapproved. Turning it back off
  re-holds anything not yet published

YouTube and X keep separate publishing clocks. To align upcoming releases, use the
same **Videos per day** and **Publishing clock → Reset clock** time on the channel and
account cards. First let any film already published on only one platform catch up on the
other; otherwise the aligned slots can release different films. X waits for its film's
YouTube upload to finish, so matching clocks allow the same release window rather than
guaranteeing simultaneous posts. Subsequent intervals run from the actual release times.

!!! danger "Automation posts to real channels"
    There is no dry-run mode. Turn the toggles on one at a time, with **Default privacy**
    on `private` until you trust the loop.
