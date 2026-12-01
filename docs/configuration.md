# Configuration

Everything lives in **one YAML file**:

```
~/.config/video-generator/config.yaml
```

The [**Settings** screen](manual/settings.md) is the intended editor — it writes this
file, and a read-only cluster status panel sits alongside it. Editing the file by hand
works too; the next settings read detects the changed file. Parsed YAML is cached while
the file is unchanged, and each caller receives its own mutable copy. A browser already
editing Settings still needs a refresh to show externally changed values.

Missing keys always fall back to their defaults, so a minimal `config.yaml` is perfectly
valid. The full key set, with defaults and inline documentation, is `DEFAULT_CFG` in
[`app.py`](https://github.com/pizzato/stephen_spielbot/blob/main/app.py).

## Styles are the unit of configuration

Almost every creative setting belongs to a **style**, not to the app. A style bundles a
narrator voice, visual and motion direction, render quality, audio mix, YouTube channel
and playlist, X account, scene-count and resolution presets, and the extra instructions
handed to the script LLM.

```yaml
styles:
  - name: Documentary
    voice: narrator_deep
    visual_style: cinematic 35mm, muted palette
    n_scenes: 12
    channel: UC…
  - name: Documentary Shorts
    parent: Documentary          # inherits everything above…
    n_scenes: 6                  # …and overrides only this
    resolution: Portrait FHD (1080×1920)
```

Two rules matter:

- **The `styles` list is the source of truth.** The flat `default_*` keys in the file
  (`default_voice`, `default_n_scenes`, …) are *mirrors* of the default style, kept in
  sync automatically. Change the style, not the mirror.
- **Child styles are stored sparse.** A style with a `parent` only stores what it
  overrides; the rest resolves through the chain at read time.

Character inheritance can be disabled per style with
`exclude_inherited_characters: true`, exposed as **Do not inherit parent and global
characters** under **Settings → Styles → Characters**. That style then uses only its
own library characters, plus film-specific characters. The option defaults to false
and is not inherited by child styles. Other style settings and assets keep their
normal inheritance.

A style can also automate itself differently from the rest of the studio. Its
[automation](manual/settings.md#scope-global-then-per-style) overrides live in a sparse
`automation` block on the style — only the flags it changes — over the global baseline in
the flat `youtube_auto_*` keys:

```yaml
styles:
  - name: Music Channel
    automation:
      auto_format: song      # the style's default format: music videos…
      auto_song: true        # …song first, before the story
```

Everything absent keeps following Global (and, for a child, its parent's overrides on
top). Only the flags that resolve against a single film are scoped this way; comment
fetching, AI-idea top-ups and publishing stay global.

!!! warning "Restart after pulling changes"
    The backend keeps styles in memory. If a merge changes the style schema and the
    service wasn't restarted, sparse children can lose their `parent` on the next save.
    Run `make restart-server` after updating.

## News monitoring

Each style can opt into researching current news about its subjects. Web research
uses OpenAI, Claude or Grok search tools by default; X post search remains an optional
source. The whole `news_monitor` object is inherited by a child unless the child
overrides it. Monitoring and automation are off by default. Choose the shared source
in [Settings → Infrastructure → News research](manual/settings.md#news-research), then
configure subjects and check modes in [Settings → Styles](manual/settings.md#news-monitoring).

```yaml
news:
  source: llm                  # llm (default), or x for legacy X post search
  research_provider: default   # follow llm_backend; or openai, claude, grok
  research_model: ""           # blank uses this provider's configured model
  country: AU                  # two-letter country code
  lookback_hours: 48           # 1–168 hours of recent developments
  max_checks_per_day: 3        # 1–100 new research attempts globally, per UTC day
  x_account: ""                # only for source: x; optional connected account ID
  x_bearer_token: ""           # only for source: x; optional standalone token
styles:
  - name: News Songs
    news_monitor:
      enabled: true
      query: 'Medicare and public healthcare in Australia'
      check_mode: manual        # manual (default), page_open, or scheduled
      checks_per_day: 1         # scheduled only; 0.5–96, default once daily
      max_ideas: 1              # 1–5 per style/check
      include_people: true     # seek appearance references for the film
      auto_accept: false       # review new ideas by default
      auto_queue: false        # queue accepted ideas on a monitor check
    automation:
      auto_format: song
```

### Shared web research

The research provider reuses its existing `openai_api_key`, `claude_api_key` or
`grok_api_key`, including the existing environment-variable fallbacks. There is no
separate search key. `research_provider: default` follows `llm_backend`; Local cannot
perform web research, so select a cloud research provider if scripts use a local model.
The research model must support the provider's web tools. This is a distinct research
request: normal script and idea generation keep their current provider settings.
Grok research enables web search only, never its separately billed X-search tool.

`query` is a plain-language subject in LLM mode. Research uses the requested country
and recent time window, saving a complete factual brief and source citations before
creating style-specific ideas. Directions carry that material through Queue/Create;
song and story writers are not expected to browse. Named news people and the appearance
option remain attached to the idea, including principal-subject singer selection for
music videos.

Matching subjects with the same research settings share a durable one-hour cache
across styles and manual checks. Failed research attempts have a five-minute retry
cooldown. `max_checks_per_day` limits new research attempts across the whole app,
resetting at midnight UTC. Failures consume an attempt; cache reuse and creative
idea-generation calls do not. One research attempt can use multiple web-tool calls and
tokens, so the count is not a dollar budget or a count of individual provider searches.

The cache is saved in `~/.config/video-generator/news_research.json`. The append-only
`news_research_usage.jsonl` beside it records research attempts and provider-reported
usage, including failures. These records survive a restart; credentials are not stored
in them. The News panel shows the selected provider/model, daily research count, source
count and whether a style reused research.

### Optional X post search

Set `news.source: x` to use recent X posts instead of web research. In this mode,
`query` uses X search syntax, for example
`(Australia OR Canberra) (politics OR parliament) lang:en -is:retweet`. The LLM research
provider, cache and daily research limit do not control X post reads.

Configure X search alongside publishing in
[Settings → Channels → X](manual/settings.md#x-news-search). An explicit
`news.x_account` selects one connected account for every style's news searches,
independently of its publishing account. Otherwise, a saved `news.x_bearer_token`
(or `X_BEARER_TOKEN`) takes precedence; with neither set, the sole connected X account
is used automatically. With multiple accounts, select one for search.

Connected OAuth 2.0 accounts reuse and refresh their saved access token; OAuth 1.0a
accounts use their existing keys. Client ID and Client Secret alone are not an account
connection: use **Connect X account** first. The X app must have recent-search access.
Stored bearer tokens are private and redacted in API responses. X post searches consume
X API credits and do not fetch linked article contents.

### Timing and automation

`enabled: false` prevents all checks, including manual ones. An enabled monitor uses
`manual` by default: only **Check news now** searches. `page_open` checks when AI Ideas
is visited (all styles using this mode, with a one-minute debounce across reloads/tabs).
It does not repeat while the page stays open. `scheduled` opts into backend polling,
spaced by `86400 / checks_per_day` seconds from the last attempt, including failures
and manual checks. A new schedule can check immediately when there is no previous
attempt. Manual checks bypass the schedule, but not the LLM cache, failure cooldown
or daily research limit. Editing a query does not bypass scheduled spacing.

Legacy `interval_minutes` is removed during normalization. Existing enabled monitors
become `manual` with `checks_per_day: 1`; explicitly choose `scheduled` to resume
background checks. Disabled styles stay disabled, and sparse children inherit the
parent's complete monitor settings.

Automatic queueing uses the idea's saved size preset, defaulting to Small. Rendering
without intervention also needs `automation.auto_start_job` and
`automation.auto_approve_script`, plus `auto_song` and `auto_song_approve` for music
videos. The Styles panel's **Enable unattended news videos** action stages these flags
together, retaining the selected check mode. Publishing uses the existing settings.

## Worker lists

Worker endpoints are part of the same file — see [Cluster & workers](cluster.md).

```yaml
comfy_workers:
  - http://s1:8188
tts_workers:
  - http://s1:8189
```

Song [re-voicing](performance_films.md#singing-films-the-music-video-format) runs on the
ComfyUI workers too. Choose **Singing voice conversion** under **Settings → Styles →
Narrator & audio**: `soulx-svc` (default) or `seed-vc`. The style's `svc_engine`
inherits from its parent; `default_svc_engine` mirrors the default style. Existing
styles without an explicit choice use SoulX-Singer SVC. Choosing an engine does not
turn on unattended re-voicing.

Two optional YAML-only keys tune execution:

```yaml
svc_diffusion_steps: 32   # explicit override for either engine; higher is slower
svc_worker: s2           # pin to one host; unset = whichever worker is free
```

Omit `svc_diffusion_steps` to use each engine's default: **32** for SoulX-Singer SVC,
**30** for Seed-VC. Worker or controller fallback always keeps the selected engine;
a failed SoulX conversion never silently becomes a Seed-VC conversion.

## The highlights

The Settings screen covers everything; this is the short list of what people change first.
Music generation has no default-provider picker: **Generate** uses MiniMax Music 3,
and **Generate on Suno** selects Suno for that request.

| Setting | Description |
|---|---|
| ComfyUI workers | One URL per line — scenes are distributed across them in parallel |
| TTS workers | F5-TTS/Chatterbox endpoints for parallel narration (port 8189, derived by `make install`) |
| Music | Score films in this style (per-film override in Create); music is mixed in at the very end |
| Automatic music: MiniMax Music 3 | Fixed automatic engine for every style, including scoring during rendering; reuses an already imported soundtrack |
| Suno model / singing voice | In **Generate on Suno**, a blank `suno_model` uses the account’s default model. The dialog selects a Suno Voice with the same name as the lead singer, falling back to `suno_voice_id` and then the model’s own vocalist. You can override either selection per request. Sign in from the dialog or under Infrastructure → Music models |
| Singing voice conversion | Per-style `svc_engine`: `soulx-svc` (default) or `seed-vc`; selects the model that re-voices an existing song, independently of the music generator and automatic re-voicing toggle |
| UI worker idle timeout | Minutes the UI must be idle before its reserved render worker rejoins the pool (default 5) |
| LLM backend | `local` (vLLM), `claude` (Anthropic), `grok` (xAI), or `openai` |
| Local LLM URL | OpenAI-compatible endpoint, e.g. `http://localhost:8000/v1/chat/completions` |
| Claude / Grok / OpenAI key + model | API key (or the matching [environment variable](environment.md)) and model name |
| Voice model / language | Per-style TTS engine — `openf5` (default), `chatterbox-multilingual` (23 languages + a narration language that also drives the script), or the non-commercial `f5-original` preview |
| Image engine | Per-style generate and edit engines; default FLUX.2 Klein. Opt-in `qwen-image-2.1` (official INT8), `qwen-image-2.1-nvfp4` (Blackwell FP4) and `qwen-image-2.1-turbo` (official INT8, 8 steps with prefix caching) generate stills with references under the research licence. Opt-in `flux3-klein-nvfp4` adds 16-step generation, local prompt upsampling, a 2-megapixel native canvas and references on Blackwell under conditional FLUX Kommunity terms. Install optional bundles with `make install INSTALL_FLUX3=1 INSTALL_QWEN_TURBO=1`. See [Models → Image engines](models.md#image-engines-per-style) |
| Scene first frames | `first_frame_source`: `image` (default) or `h3` for official MiniMax H3 Image. H3 generates a still directly; previews and rendering share the resulting PNG. Portraits, covers and edits keep their selected image engines. Existing images are reused until regenerated. See [Settings → Image model](manual/settings.md#image-model) for requirements and scope |
| H3 Image size | `h3_image_size`: `video` (default, match the film's render size) or `4k` (save a larger still with a 3840-pixel long edge and the same aspect ratio). Shown when Scene first frames uses H3 Image; inherits independently from the parent style. Video resolution is unchanged. Regenerate existing images to apply it |
| Video engine | Per-style scene I2V model — `ltx25` (default) or the opt-in `minimax-h3-pi-dwd2`, `minimax-h3` / `minimax-h3-turbo` (see [Models → Video engines](models.md#video-engines-per-style)). Animates narration-only films; a *mixed* film shoots its narrated scenes on the acted-scene engine instead (see [Acted scenes](performance_films.md#rendering)) |
| Sampling steps | Configurable MiniMax scene engines, including acted Ref2VA: 0 keeps the engine default (Turbo 4, base H3 15). pi-H3 DWD always uses its fixed 2 steps. LTX and H3 Image ignore this setting |
| Chained scenes | Render long scenes as **two** clips joined by H3 Motion Context, so a scene can run ~29 s instead of H3's ~15 s ceiling. Always covers acted (dialogue) scenes — Ref2VA is always MiniMax — plus silent scenes where the style performs them, and narrated scenes on base H3 or H3 Turbo. pi-H3 I2V stays single-clip; LTX narrated scenes continue natively. Scripts are planned to match: fewer, longer scenes with roughly twice the content each — fixed when the story is divided, so switching it off later leaves an existing script's long scenes in place (the Script screen warns and offers to re-divide). Needs the Motion Context nodes on the workers (see [Models](models.md#chained-scenes)) |
| Silent scenes — act them on H3 too | Perform every silent scene (a visual beat with no voice-over) as one H3 Ref2VA take instead of animating it from a still. The take opens on the scene's own first frame, plus the portraits of anyone the writer put on screen. Costs an acted scene's render time (see [Acted scenes](performance_films.md#silent-scenes-performed)) |
| First frames — open every acted scene on a painted image | Paint a first-frame image for every acted scene (from its image prompt, or composed from its setting) and open the take on it as its opening-composition reference (see [Acted scenes](performance_films.md#editing-an-acted-scene)). Off by default — acted scenes normally render from portraits alone. A hand-picked location reference still outranks painting one. Adds one image render per acted scene |
| Burned-in subtitles | Burn the film's captions into the picture itself (open captions) on every render and rebuild — narration, acted-scene dialogue and song lyrics alike (see [Settings → Cover & first frame](manual/settings.md#cover-first-frame)) |
| Subtitle style | How burned-in subtitles look: font (bundled or system), size, colours, outline, drop shadow, backdrop box, position and edge margin — plus the timing of every caption track: `min_seconds` (minimum time on screen, short lines merge into two-line cues) and `delay` — `subtitle_style` dict with a live preview in Settings (see [Settings → Cover & first frame](manual/settings.md#cover-first-frame)) |
| Resolution | Portrait FHD (1080×1920) by default; landscape / portrait / square presets from 512×288 to 1920×1080 |
| Render quality | First-pass and second-pass steps — higher is slower and more detailed |

## What lives outside config.yaml

| Path | What it holds |
|---|---|
| `~/videos/` | Film work directories and final MP4s, grouped first by stage (`scripts/`, `rendering/`, `approved/`, `archived/`) and then by the configured style hierarchy. See [Films](manual/films.md#where-the-files-are). |
| `~/.config/video-generator/client_secrets.json` | Google OAuth client for [YouTube](youtube_setup.md) |
| `~/.config/video-generator/*_token.json` | Per-channel YouTube and X tokens |
| `~/.config/video-generator/prompts.yaml` | Your [prompt overrides](manual/prompts.md) — sparse, merged over the packaged baseline |
| `~/.local/share/video-generator/orchestrator.sqlite3` | The [durable task graph](orchestration.md) |
| `publish_queue.json` | The [publish scheduler](manual/publishing.md) inbox |

None of these should ever be committed to a repository — they contain credentials.

## Backup & restore

**Settings → Infrastructure → Backup & restore** exports the whole configuration —
config, styles, characters, voices, and your prompt overrides — as a single file, and
restores it on another machine.

## Prompts

The instructions sent to the language and image models live in `prompts.yaml` and are
editable at `#/prompts` (**Settings → Infrastructure → Prompts**). The packaged baseline
is never overwritten: your edits are stored as a sparse override, merged per field, so
prompts you haven't touched keep improving with app updates. See
[Prompts](manual/prompts.md).

## Related

- [Environment variables](environment.md) — the handful of things that aren't in the YAML
- [Settings manual](manual/settings.md) — every tab, control by control
- [Models](models.md) — what gets downloaded and where
