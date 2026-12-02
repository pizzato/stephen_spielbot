# Third-Party Notices

Stephen Spielbot's own code is Apache-2.0 (see [`LICENSE`](LICENSE)). It does
**not** redistribute any model weights — every model is downloaded by you at
install time from its original host (Hugging Face). Each model carries its own
license, which **you** accept when you download and use it. The notes below are
a convenience summary, **not** legal advice — always check the linked model card.

> **Commercial use matters here.** This tool publishes generated videos to
> potentially monetized YouTube/X channels. A model whose license forbids
> commercial use makes the *output* unsafe to monetize. The defaults below are
> chosen to be commercial-friendly, with the one exception called out in bold.

## Image models (per-style engine — see `pipeline/engines.py`)

| Model | Hugging Face repo | License | Commercial? |
|---|---|---|---|
| FLUX.2 Klein 4B (**default** generate + edit) | `Comfy-Org/vae-text-encorder-for-flux-klein-4b` (repackaging of `black-forest-labs/FLUX.2-klein-4B`) | Apache-2.0 (per the upstream Black Forest Labs model card — note the **9B** Klein variants are non-commercial; this project uses the 4B) | ✅ Yes |
| FLUX 3 Image Klein NVFP4 (opt-in generation and references; distilled NVFP4 + INT8 Qwen3-VL 4B encoder + W4A8 Qwen3.5 9B prompt upsampler + shared FLUX.2 VAE) | `black-forest-labs/flux-3-image-klein-comfy` | **FLUX Kommunity License v1.0** for the model; Qwen3-VL encoder and BFL prompt upsampler under Apache-2.0 | Conditional commercial output generation for qualifying users below US$5M gross annualised revenue including affiliates; subject to filtering or output review and legally required AI disclosure. Other uses require separate licensing |
| FLUX.1 schnell (legacy, opt-in) | `Comfy-Org/flux1-schnell`, `comfyanonymous/flux_text_encoders`, `black-forest-labs/FLUX.1-schnell` (VAE) | Apache-2.0 | ✅ Yes |
| Qwen-Image 2.1 (opt-in generate only; INT8 diffusion + INT8 Qwen3-VL 8B encoder + bf16 VAE) | `Comfy-Org/Qwen-Image-2.1` (repackaging of `Qwen/Qwen-Image-2.1`) | **Qwen Research License** (2026-09-20; not an OSI license) | ❌ No — research and evaluation only. Commercial use, including a monetized film, needs a separate grant from Qwen. Masked image edits are not offered on this engine |
| Qwen-Image 2.1 NVFP4 (opt-in, faster on GB10; FP4 diffusion + official W4A8 encoder + the same bf16 VAE) | Diffusion: `BennyDaBall/Qwen-Image-2.1-NVFP4` (community NVFP4 quant of the official BF16 checkpoint, pinned revision `1a38d44a`). Encoder and VAE: `Comfy-Org/Qwen-Image-2.1` | **Qwen Research License** — the quant inherits it; not an OSI license | ❌ No — same research-only terms as the INT8 weights. Output is still bound by that license |
| Qwen-Image 2.1 Turbo (opt-in eight-step generation and references; official INT8 diffusion + INT8 Qwen3-VL 8B encoder + bf16 VAE) | `Comfy-Org/Qwen-Image-2.1` (repackaging of `Qwen/Qwen-Image-2.1-Turbo`) | **[Qwen Research License](https://huggingface.co/Qwen/Qwen-Image-2.1-Turbo/blob/main/LICENSE)**; not an OSI licence | ❌ Research and evaluation only; commercial use needs a separate grant from Qwen. Installed through `make install INSTALL_QWEN_TURBO=1`; weights are not bundled |
| MiniMax H3 Image (opt-in scene first frames; official INT8 diffusion and FP16 image VAE, shared H3 32B NVFP4 encoder) | `Comfy-Org/MiniMax-H3-Image`; encoder: `Comfy-Org/MiniMax-H3` | **[MiniMax-H3-Image Community License](https://huggingface.co/MiniMaxAI/MiniMax-H3-Image/blob/main/LICENSE)**; not an OSI licence | Restricted: excludes USA/EU/UK/South Korea. Prior written authorization for third-party hosted services or annualized revenue above US$1M including affiliates. Commercial UI attribution and public-output AI disclosure required; shared encoder retains its H3 licence |

> The non-commercial FLUX engines (FLUX.1 Fill, FLUX.2 dev) have been removed
> from this project precisely to keep generated imagery commercially usable.

FLUX 3's [full licence](https://huggingface.co/black-forest-labs/flux-3-image-klein/blob/main/LICENSE.md)
is revocable and restricts use of the model or outputs to improve competing models.
Its commercial-output exception is not blanket permission for commercial model
training or distribution. The optional weights are downloaded by the operator after
accepting BFL's conditions; no model weights are bundled in this repository. The optional installer downloads
the [BFL prompt upsampler](https://huggingface.co/black-forest-labs/flux-3-image-klein-pup)
under Apache-2.0. `workflows/prompts/flux3.json` contains the plain
text-to-image and reference-image system prompts from BFL's ComfyUI workflows,
revision `feef60b0aaf63a4773ace96636ebbcf43b881312`; the FLUX 3 graph also adapts
those workflows. Their MIT notice is preserved in
[`workflows/flux3_LICENSE.upstream`](workflows/flux3_LICENSE.upstream).

The H3 Image scene workflow follows the [official native ComfyUI image workflow](https://docs.comfy.org/tutorials/image/minimax/minimax-h3-image).
Its weights are downloaded on demand, not bundled. The image model has its own
licence; the video-model terms below do not substitute for it.

## Video model

| Model | Hugging Face repo | License | Commercial? |
|---|---|---|---|
| LTX-Video 2.3 (checkpoint, distilled LoRA, spatial upscaler) | `Lightricks/LTX-2.3-fp8`, `Lightricks/LTX-2.3` | **LTX-2 Community License Agreement** (not an OSI license) | ✅ Free commercial use for entities under **US$10M annual revenue** (all affiliates combined); above that, a paid Commercial Use Agreement with Lightricks is required |
| LTX-2.3 IC-LoRA Pixel Spatial Upscaler (2×/4×) | `Lightricks/LTX-2.3-22b-IC-LoRA-Pixel-Spatial-Upscaler` | **LTX-2 Community License Agreement** | Same terms as above |
| LTX-Video 2.5 (default scene engine: distilled transformer, Gemma-4-based text encoder, video/audio VAEs, latent spatial upscaler) | `Lightricks/LTX-2.5` (click-through gated) | **LTX-2.x Community License Agreement** (not an OSI license); the bundled Gemma 4 encoder also carries Google's **Gemma Terms of Use** | ✅ Free commercial use for entities under **US$10M annual revenue**; above that, a paid Commercial Use Agreement with Lightricks is required |
| Gemma 3 text encoder (required by the LTX graph) | `Comfy-Org/ltx-2` (`gemma_3_12B_it_fp4_mixed`) | Google **Gemma Terms of Use** + Prohibited Use Policy (not an OSI license) | Allowed under Gemma terms; you must comply with the Prohibited Use Policy |
| MiniMax H3 33B (opt-in engine: DiT and Ref2VA sibling checkpoints, Qwen3-VL text encoder, INT8 ConvRot video VAE and FP32 audio VAE) | `Comfy-Org/MiniMax-H3` | **MiniMax H3 Community License** (not an OSI license) | ⚠️ Territory-restricted (not licensed in the USA, EU, UK, South Korea); machine-generated disclosure + "MiniMax H3" attribution required; separate authorization above US$20M yearly revenue |
| faster-whisper + CTranslate2 (performance-shot quality gate, CPU transcription) | `SYSTRAN/faster-whisper` (base.en weights via `Systran/faster-whisper-base.en`) | MIT | ✅ |
| MiniMax H3 w4a8 Ref2VA checkpoint (default performance-film engine; 4-bit weights) | `Kijai/MiniMax-H3-experimental` | Derived from MiniMax H3 — **MiniMax H3 Community License** | ⚠️ Same territory restrictions and attribution as the base H3 weights |
| pi-H3 two-step DWD adapter (opt-in I2V, pinned revision `4a864589`; INT8 ConvRot) | `Lakonik/pi-H3` | **[MiniMax H3 Community License](https://huggingface.co/Lakonik/pi-H3/blob/4a864589b0fac3d14768f932c930c4dcf1a17b56/LICENSE.md)** — the adapter is a Model Derivative; [upstream NOTICE](https://huggingface.co/Lakonik/pi-H3/blob/4a864589b0fac3d14768f932c930c4dcf1a17b56/NOTICE) | ⚠️ Same territory, disclosure and attribution requirements as H3. Its official INT8 video VAE and shared transformer/encoder/audio VAE come from `Comfy-Org/MiniMax-H3` under the H3 terms above; weights are downloaded, not bundled |
| MiniMax H3 Turbo LoRA (opt-in few-step distillation) | `larryvrh/MiniMax-H3-Turbo-Lora` | Apache-2.0 (the base H3 weights it patches keep the MiniMax H3 Community License) | ✅ LoRA itself yes; output remains bound by the H3 terms above |
| MiniMax H3 Ref2VA Turbo LoRA (opt-in few-step distillation trained on Ref2VA; installed with its key names rewritten for the H3 turbo node) | `lightx2v/Minimax-h3-Turbo` (`minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16`) | Apache-2.0 (the base H3 weights it patches keep the MiniMax H3 Community License) | ✅ LoRA itself yes; output remains bound by the H3 terms above |
| MiniMax H3 latent upscaler (opt-in Remix "H3 latent" upscale mode) | `LBH-123-AI/Minimax_h3_latent_Upscaler` | Apache-2.0 (community-trained on H3 latents; the H3 VAE it decodes through keeps the MiniMax H3 Community License) | ✅ Upscaler itself yes; output remains bound by the H3 terms above |
| FlashVSR v1.1 (default "FlashVSR" finishing / Remix upscale mode: streaming DMD diffusion model, LQ projector, TC decoder, Wan2.1 VAE) | `JunhaoZhuang/FlashVSR-v1.1` | Apache-2.0 (OpenImagingLab; built on Wan2.1, itself Apache-2.0) | ✅ |

## Audio models

| Model | Hugging Face repo | License | Commercial? |
|---|---|---|---|
| ACE-Step 1.5 (music — **default**) + Qwen text encoders | `Comfy-Org/ace_step_1.5_ComfyUI_files` | Apache-2.0 | ✅ Yes |
| MiniMax Music 3 (music — opt-in engine: DiT, pruned text encoder, audio VAE) | `Comfy-Org/MiniMax-Music-3` (repackaged from `MiniMaxAI/MiniMax-Music3`) | **MiniMax-Music3 Community License** (not an OSI license) | ⚠️ Yes, with conditions: a prominently displayed "MiniMax-Music3" credit on any commercial product using it, machine-generated disclosure, and separate authorization above US$20M yearly revenue. No territory restriction |
| [SoulX-Singer SVC](https://huggingface.co/Soul-AILab/SoulX-Singer) (`model-svc.pt`; singing-voice conversion — **default**) | `Soul-AILab/SoulX-Singer`, pinned revision `40493ad90286056c7a9095035164434a79daa8c9` | Apache-2.0 (publisher explicitly includes code and model weights) | ✅ Yes |
| [RMVPE](https://huggingface.co/Soul-AILab/SoulX-Singer-Preprocess) (SoulX pitch extraction) | `Soul-AILab/SoulX-Singer-Preprocess`, `rmvpe/rmvpe.pt`, pinned revision `83dc50289d22a81b1e9998f5b9e111aef7c1fdcd` | Apache-2.0 (preprocess repo card; [upstream code](https://github.com/Dream-High/RMVPE/blob/main/LICENSE) also Apache-2.0) | ✅ Yes |
| [Whisper base](https://huggingface.co/openai/whisper-base) (SoulX content encoder) | `openai/whisper-base`, pinned revision `e37978b90ca9030d5170a5c07aadb050351a65bb` | Apache-2.0 per the downloaded model's card; the original [OpenAI Whisper](https://github.com/openai/whisper/blob/main/LICENSE) project is MIT | ✅ Yes |
| **OpenF5-TTS-Base** (narration — **default**) | `mrfakename/OpenF5-TTS-Base` | Apache-2.0 | ✅ Yes |
| F5-TTS Base original (narration — opt-in) | `SWivid/F5-TTS` (`F5TTS_v1_Base`) | CC-BY-NC-4.0 | ❌ No (non-commercial) |
| Chatterbox Multilingual (narration — 23-language option) | `ResembleAI/chatterbox` | MIT | ✅ Yes (embeds Resemble's Perth watermark — kept on purpose) |

> Narration uses a **per-style voice-model picker** (`pipeline/tts_engines.py`):
> the default `openf5` is Apache-2.0 and commercial-safe, and the multilingual
> `chatterbox-multilingual` engine is MIT (code and weights); the original SWivid
> `f5-original` weights are CC-BY-NC and offered only as an opt-in "preview"
> (flagged non-commercial in Settings) for A/B quality checks — **don't** select
> it for monetized output. See [`docs/tts_licensing.md`](docs/tts_licensing.md)
> for the TTS-weights rationale. The bundled reference clip
> (`assets/default_narrator.mp3`) provenance is still pending a public-domain
> replacement (tracked TODO).

## Optional face repair controller tools

- [Ultralytics](https://github.com/ultralytics/ultralytics/blob/main/LICENSE)
  provides the YOLO detector runtime (AGPL-3.0, with a separate commercial licence
  available from its authors). It is installed separately with `make install-face-repair`.
- [Bingsu/adetailer face_yolov8n](https://huggingface.co/Bingsu/adetailer/tree/53cc19de382014514d9d4038601d261a7faa9b7b)
  provides the face detector checkpoint (model repository lists Apache-2.0).
  The pinned checkpoint is downloaded and checksum-verified on first use.
- The mask, size fade, and H3 crop redraw were informed by
  [PixelAI Labs’ H3 Face Fix workflow](https://github.com/Pixelailabs/ComfyUI-H3-FaceFix-PixelAILabs)
  (MIT). The pass uses the existing H3 Ref2VA Turbo model bundle listed above.

## Runtime tools

- **MCP Python SDK** (`mcp`, 1.x) —
  [MIT](https://github.com/modelcontextprotocol/python-sdk/blob/v1.30.0/LICENSE).
  Used for Suno's official hosted MCP service, OAuth account connection and music
  generation. Suno is a separate service; no Suno model weights are bundled.
  Output rights follow the Suno plan active when a song is generated.
- **ComfyUI** — GPL-3.0 (run as a separate service; not linked into this code).
- **FFmpeg** — used as an external binary; your build is typically LGPL/GPL.
  Stephen Spielbot calls it as a subprocess and does not bundle it.
- **SoulX-Singer SVC** (default singing-voice conversion) —
  [Apache-2.0](https://github.com/Soul-AILab/SoulX-Singer/blob/main/LICENSE), code pinned
  to `81aeb3ae772c70093c3de74dc23c92d983801ae4`. The
  [publisher's model terms](https://huggingface.co/Soul-AILab/SoulX-Singer#license)
  explicitly cover the weights. `make install` / `make svc-install` install it into
  its own virtual environment on the controller and workers and download the three
  model components listed above. The app invokes it as a separate process. Retain
  Apache license/attribution notices and identify changes when redistributing it.
  Only SVC is installed; the separate SVS checkpoint and its transcription toolkit
  are not dependencies of the application.
- **Seed-VC** (alternative singing-voice conversion engine) —
  [GPL-3.0](https://github.com/Plachtaa/seed-vc/blob/main/LICENSE). Installed on the
  controller and inside worker ComfyUI containers by
  `make install` or `make svc-install`, in an environment separate from SoulX.
  It is invoked as a **separate process** (`pipeline/svc.py`), never imported into
  the application process; its model weights download from Hugging Face on first use. Selecting
  SoulX does not remove this runtime from an installation. Redistributing it,
  including in a built worker image, carries the GPL's source and notice obligations.
- **Demucs** (shared vocal-stem separation for both conversion engines, and a music
  video's vocal timing measurement) — MIT; its `htdemucs` weights use the same license.
  Installed into the Seed-VC virtual environment and run as a separate process.
  SoulX requires this separator; a missing install produces an error. Seed-VC retains
  its legacy whole-mix fallback when separation is unavailable.
- **faster-whisper** (word-timestamp transcription of the vocal stem, used to
  align a music video's lyric sheet to the sung track — `song_align_lyrics`) —
  MIT, built on CTranslate2 (MIT); the `Systran/faster-whisper-small` weights
  (MIT, converted from OpenAI Whisper) download from Hugging Face on the first
  alignment. Installed into the same seed-vc virtualenv and run as a separate
  process; when it is missing, the energy-based timing measurement is used.

## Code installed into the worker containers

The Dockerfiles under `docker/` clone or pip-install third-party code when
**you** build the images — none of it is part of this repository:

| Project | Installed by | License |
|---|---|---|
| [ComfyUI](https://github.com/comfyanonymous/ComfyUI) | `docker/comfyui` | GPL-3.0 |
| [ComfyUI-VideoHelperSuite](https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite) | `docker/comfyui` | GPL-3.0 |
| [ComfyUI-LTXVideo](https://github.com/Lightricks/ComfyUI-LTXVideo) | `docker/comfyui` (cloned + patched at build time) | LTX-2 Community License Agreement |
| [ComfyUI-piFlow](https://github.com/Lakonik/ComfyUI-piFlow) | `docker/comfyui` (pinned commit `bcb6ffb8`; pi-H3 workflow adapted from this release) | [Apache-2.0](https://github.com/Lakonik/ComfyUI-piFlow/blob/bcb6ffb8ff6191115e5803c4ddddef6a73b0b8a8/LICENSE); model weights retain their separate licence |
| [ComfyUI-SolAttn_triton](https://github.com/kijai/ComfyUI-SolAttn_triton) | `docker/comfyui` (pinned commit `26d816eb`; BF16 sparse attention for pi-H3) | [Apache-2.0](https://github.com/kijai/ComfyUI-SolAttn_triton/blob/26d816ebd4f1e43a2c6e4d4759be3137f10a7a73/LICENSE) |
| [ComfyUI-MiniMax-H3-Turbo](https://github.com/Larryvrh/ComfyUI-MiniMax-H3-Turbo) | `docker/comfyui` | Apache-2.0 |
| [ComfyUI-H3-Motion-Context](https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context) | `docker/comfyui` (pinned; omit with an empty `H3_MOTION_CONTEXT_REF`) | GPL-3.0 |
| [Comfyui_Minimax_h3_latent_Upscaler](https://github.com/LBH-123-AI/Comfyui_Minimax_h3_latent_Upscaler) | `docker/comfyui` (pinned; omit with an empty `H3_LATENT_UPSCALER_REF`) | ⚠️ **No license declared** on the node repo — only the weights it loads are Apache-2.0. Redistributing the built image carries that ambiguity; set the ref empty to leave it out |
| [ComfyUI-FlashVSR_Ultra_Fast](https://github.com/lihaoyun6/ComfyUI-FlashVSR_Ultra_Fast) (FlashVSR upscaler; bundles Sparse SageAttention in place of the upstream Block-Sparse kernel) | `docker/comfyui` (pinned; omit with an empty `FLASHVSR_NODES_REF`) | GPL-3.0 (the FlashVSR weights it loads are Apache-2.0) |
| [SoulX-Singer](https://github.com/Soul-AILab/SoulX-Singer) (default SVC; separate process) | `make install` / `make svc-install`; pinned code at `/opt/soulx-singer`, separate virtualenv and persistent volume | Apache-2.0 |
| [seed-vc](https://github.com/Plachtaa/seed-vc) (alternative song re-voicing; separate process) | `docker/comfyui` and `make install` / `make svc-install`; `/opt/seed-vc` | GPL-3.0 |
| [F5-TTS](https://github.com/SWivid/F5-TTS) (code only) | `docker/tts` | MIT |
| [chatterbox-tts](https://github.com/resemble-ai/chatterbox) | `docker/tts` | MIT |

> Running the built images locally is unremarkable. But **publishing** a built
> `spielbot-comfyui` image to a registry distributes GPL-3.0 code (and
> Lightricks-licensed code), which triggers those licenses' source and notice
> obligations — keep built images private unless you're prepared to meet them.

## Bundled assets

- `assets/StephenSpielbot.png` — original artwork for this project.
- `assets/default_narrator.mp3` — reference voice clip, provenance under review
  (see the narration note above).

## Bundled character voice library

`make install` (via `scripts/download_voices.py`) downloads ten ~18-second voice
reference clips carved from **LibriVox** audiobook recordings hosted on
archive.org. LibriVox recordings are released into the **public domain** by
their readers, so the clips carry no **copyright** restrictions, commercial use
included. Note that copyright is not the whole picture for voice *cloning*: the
readers are (or were) real people, and several jurisdictions protect a person's
voice and likeness separately from copyright — that dimension is yours to
assess for your use. Each voice's source recording is recorded in `config.yaml`
(`voices[].source`) for transparency.

## Bundled display fonts (cover typography)

`assets/fonts/` ships eleven display typefaces used to draw cover titles
(`pipeline/cover_typography.py`), fetched from the
[google/fonts](https://github.com/google/fonts) repository. Each family's
directory includes its own licence file. All are commercial-friendly.

| Font | Licence |
|---|---|
| Abril Fatface, Alfa Slab One, Anton, Archivo Black, Bangers, Bebas Neue, Lilita One, Passion One, Titan One | SIL Open Font License 1.1 (`OFL.txt` in each dir) |
| Luckiest Guy | Apache-2.0 (`LICENSE.txt` in its dir) |
| Noto Sans SC Black | SIL Open Font License 1.1 (`OFL.txt` in its dir) |

`notosanssc/NotoSansSC-Black.ttf` is the Chinese/Japanese fallback face — the
other ten are Latin-only, so titles in those scripts would otherwise draw as
empty boxes. It is not the upstream file: the variable
`ofl/notosanssc/NotoSansSC[wght].ttf` was instanced at `wght=900` and subset to
the GB 2312 and JIS X 0208 character sets plus kana, Latin and punctuation
(10,780 characters, 3.5 MB instead of 17 MB) with `fontTools`. The OFL permits
this; the licence file is shipped unchanged alongside it.
