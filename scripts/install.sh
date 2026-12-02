#!/usr/bin/env bash
# Install Stephen Spielbot dependencies locally and on all cluster workers.
# Worker hosts come from config.yaml (comfy_workers). On a fresh machine with no
# config yet, this installs single-machine; add comfy_workers and re-run for a cluster.
# Usage: bash scripts/install.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# shellcheck source=scripts/_config.sh
source "$REPO_ROOT/scripts/_config.sh"
# shellcheck source=scripts/_hf_token.sh
source "$REPO_ROOT/scripts/_hf_token.sh"

banner() { echo ""; echo "=== $* ==="; }

# ── 1. Local Python venv + dependencies ───────────────────────────────────────

banner "Setting up local Python environment"
VENV="$REPO_ROOT/.venv"
if [[ ! -x "$VENV/bin/python" ]]; then
    # Prefer the newest Python available (3.11+ is what CI tests)
    PYTHON3=""
    for candidate in python3.13 python3.12 python3.11 python3.10; do
        if command -v "$candidate" &>/dev/null; then
            PYTHON3="$(command -v "$candidate")"
            break
        fi
    done
    [[ -z "$PYTHON3" ]] && PYTHON3="python3"
    echo "[venv] creating $VENV with $("$PYTHON3" --version) ..."
    "$PYTHON3" -m venv "$VENV"
fi
"$VENV/bin/pip" install --quiet -r "$REPO_ROOT/requirements.txt"
echo "[venv] requirements installed at $VENV"

# ── 1b. Seed config.yaml (worker lists) on first install ──────────────────────
# Workers can be passed non-interactively:  make install WORKERS="s1 s2 s3"
# (env var WORKERS). Otherwise, if no config exists yet and we're on a TTY,
# prompt once. Existing config is never overwritten.

banner "Configuration"
if [[ -f "$CONFIG_YAML" ]]; then
    echo "[config] $CONFIG_YAML exists — leaving it untouched"
else
    WORKERS="${WORKERS:-}"
    if [[ -z "$WORKERS" ]] && [[ -t 0 ]]; then
        echo "No config yet. List your render worker hostnames (ComfyUI + F5-TTS),"
        echo "space-separated. Leave blank for a single-machine (localhost) setup."
        read -rp "Workers: " WORKERS
    fi
    "$VENV/bin/python" "$REPO_ROOT/scripts/init_config.py" $WORKERS
fi

# Bundled character voice library (public-domain LibriVox clips + gender/age/
# accent metadata) — used to auto-cast voices for story characters. Idempotent;
# best-effort (a network blip must not fail the install).
"$VENV/bin/python" "$REPO_ROOT/scripts/download_voices.py" || \
    echo "[voices] library download incomplete — rerun later with: make download-voices"

if [[ -n "${TEMPORAL_VIDEO_UPSCALER_CMD:-}" || -n "${TEMPORAL_VIDEO_UPSCALER_TIMEOUT:-}" ]]; then
    "$VENV/bin/python" - "$CONFIG_YAML" <<'PY'
import os
import sys
import yaml

path = sys.argv[1]
data = yaml.safe_load(open(path)) or {}
changed = False
cmd = os.environ.get("TEMPORAL_VIDEO_UPSCALER_CMD", "")
timeout = os.environ.get("TEMPORAL_VIDEO_UPSCALER_TIMEOUT", "")
if cmd:
    data["temporal_video_upscaler_cmd"] = cmd
    changed = True
if timeout:
    try:
        data["temporal_video_upscaler_timeout"] = int(timeout)
        changed = True
    except ValueError:
        print(f"[config] WARNING: ignoring invalid TEMPORAL_VIDEO_UPSCALER_TIMEOUT={timeout!r}")
if changed:
    with open(path, "w") as f:
        yaml.safe_dump(data, f, sort_keys=False, allow_unicode=True)
    print("[config] temporal AI upscaler settings updated")
PY
fi

# F5-TTS runs in the worker containers, so the controller needs no local F5-TTS
# environment (the workers handle narration over HTTP).

# Resolve saved credentials before local prefetch and remote model downloads.
HF_TOKEN="$(hf_token)"
export HF_TOKEN

banner "Setting up song revoicing (SoulX-Singer SVC and Seed-VC)"
bash "$REPO_ROOT/scripts/install_svc.sh"

# ── 2. Download models ────────────────────────────────────────────────────────
# Strategy:
#   • Local ComfyUI present  → download directly here
#   • Remote workers only    → download once on MODEL_SOURCE, others rsync from it
# Prompt only when neither environment, Settings nor CLI credentials exist.

banner "Downloading models"

# Fail fast (with a useful message) if a configured worker host is not
# SSH-reachable, instead of dying later in the middle of an rsync.
for host in $(remote_hosts); do
    is_local_host "$host" && continue
    if ! ssh -o BatchMode=yes -o ConnectTimeout=5 -- "$host" true 2>/dev/null; then
        echo "ERROR: cannot SSH to worker host '$host'."
        echo "  Workers must be SSH-reachable Linux hosts with Docker + the NVIDIA Container Toolkit"
        echo "  (passwordless: ssh $host should just work)."
        echo "  For a single-machine setup, leave WORKERS blank — that uses localhost, no SSH needed."
        echo "  Worker hosts live in $CONFIG_YAML (comfy_workers) — fix the list and re-run."
        exit 1
    fi
done

COMFY_DIR="${COMFY_DIR:-$HOME/github/ComfyUI}"

# Use the first cluster node as the model source (download once there, rsync to others)
FIRST_HOST="$(remote_hosts | head -1)"
MODEL_SOURCE="${MODEL_SOURCE:-${FIRST_HOST:-}}"

# Sentinel files — if all exist, the default model set (LTX + LTX upscaler + ACE
# + FLUX.2 Klein) is assumed present. FLUX.1 is opt-in, so it is NOT part of the
# sentinel.
_models_present_on() {
    local host="$1"
    if [[ "${INSTALL_PIH3:-0}" == "1" ]]; then
        if is_local_host "$host"; then
            [[ -f "$COMFY_DIR/models/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors" &&
               -f "$COMFY_DIR/models/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors" &&
               -f "$COMFY_DIR/models/vae/minimax_h3_video_vae_int8_convrot.safetensors" &&
               -f "$COMFY_DIR/models/vae/minimax_h3_audio_vae_fp32.safetensors" &&
               -f "$COMFY_DIR/models/loras/pi_h3_2step_dwd_adapter_int8_convrot.safetensors" ]] || return 1
        else
            ssh "$host" '[[ -f $HOME/github/ComfyUI/models/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors &&
                            -f $HOME/github/ComfyUI/models/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors &&
                            -f $HOME/github/ComfyUI/models/vae/minimax_h3_video_vae_int8_convrot.safetensors &&
                            -f $HOME/github/ComfyUI/models/vae/minimax_h3_audio_vae_fp32.safetensors &&
                            -f $HOME/github/ComfyUI/models/loras/pi_h3_2step_dwd_adapter_int8_convrot.safetensors ]]' || return 1
        fi
    fi
    if [[ "${INSTALL_QWEN_TURBO:-0}" == "1" ]]; then
        if is_local_host "$host"; then
            [[ -f "$COMFY_DIR/models/diffusion_models/qwen_image_2.1_turbo_int8_convrot.safetensors" &&
               -f "$COMFY_DIR/models/text_encoders/qwen3vl_8b_int8_convrot.safetensors" &&
               -f "$COMFY_DIR/models/vae/qwen_image_2.1_vae_bf16.safetensors" ]] || return 1
        else
            ssh "$host" '[[ -f $HOME/github/ComfyUI/models/diffusion_models/qwen_image_2.1_turbo_int8_convrot.safetensors &&
                            -f $HOME/github/ComfyUI/models/text_encoders/qwen3vl_8b_int8_convrot.safetensors &&
                            -f $HOME/github/ComfyUI/models/vae/qwen_image_2.1_vae_bf16.safetensors ]]' || return 1
        fi
    fi
    if [[ "${INSTALL_FLUX3:-0}" == "1" ]]; then
        if is_local_host "$host"; then
            [[ -f "$COMFY_DIR/models/diffusion_models/flux3-image-klein-nvfp4.safetensors" &&
               -f "$COMFY_DIR/models/text_encoders/qwen3vl_4b_int8_convrot.safetensors" &&
               -f "$COMFY_DIR/models/text_encoders/qwen3.5_9b_flux3_prompt_upsampler_w4a8.safetensors" &&
               -f "$COMFY_DIR/models/vae/flux2-vae.safetensors" ]] || return 1
        else
            ssh "$host" '[[ -f $HOME/github/ComfyUI/models/diffusion_models/flux3-image-klein-nvfp4.safetensors &&
                            -f $HOME/github/ComfyUI/models/text_encoders/qwen3vl_4b_int8_convrot.safetensors &&
                            -f $HOME/github/ComfyUI/models/text_encoders/qwen3.5_9b_flux3_prompt_upsampler_w4a8.safetensors &&
                            -f $HOME/github/ComfyUI/models/vae/flux2-vae.safetensors ]]' || return 1
        fi
    fi
    if is_local_host "$host"; then
        [[ -f "$COMFY_DIR/models/diffusion_models/ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors" ]] && \
        [[ -f "$COMFY_DIR/models/checkpoints/ltx-2.3-22b-dev-fp8.safetensors" ]] && \
        [[ -f "$COMFY_DIR/models/latent_upscale_models/ltx-2.3-spatial-upscaler-x2-1.1.safetensors" ]] && \
        [[ -f "$COMFY_DIR/models/diffusion_models/acestep_v1.5_turbo.safetensors" ]] && \
        [[ -f "$COMFY_DIR/models/diffusion_models/flux-2-klein-4b.safetensors" ]]
    else
        ssh "$host" "[[ -f \$HOME/github/ComfyUI/models/diffusion_models/ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors && \
                        -f \$HOME/github/ComfyUI/models/checkpoints/ltx-2.3-22b-dev-fp8.safetensors && \
                        -f \$HOME/github/ComfyUI/models/latent_upscale_models/ltx-2.3-spatial-upscaler-x2-1.1.safetensors && \
                        -f \$HOME/github/ComfyUI/models/diffusion_models/acestep_v1.5_turbo.safetensors && \
                        -f \$HOME/github/ComfyUI/models/diffusion_models/flux-2-klein-4b.safetensors ]]" 2>/dev/null
    fi
}

_ask_hf_token() {
    if [[ -z "$HF_TOKEN" ]] && [[ -t 0 ]]; then
        echo ""
        echo "Missing model files need to be downloaded."
        echo "Gated models (including FLUX 3) need a read token with their HF conditions accepted."
        read -rsp "HuggingFace token (press Enter to use worker CLI credentials): " HF_TOKEN
        echo ""
    fi
}

# Workers mount models from their own ~/github/ComfyUI/models. Download once on
# the first worker (MODEL_SOURCE); install_worker_container.sh rsyncs them to the
# other workers during deploy.
if [[ -z "$MODEL_SOURCE" ]]; then
    echo "[models] No comfy_workers in config.yaml — skipping model download."
elif _models_present_on "$MODEL_SOURCE"; then
    echo "[models] All models already present on $MODEL_SOURCE — skipping download"
elif is_local_host "$MODEL_SOURCE"; then
    _ask_hf_token
    echo "[models] Downloading models to $COMFY_DIR (mounted by the local worker containers)..."
    if [[ ! -d "$COMFY_DIR" ]]; then
        mkdir -p "$COMFY_DIR"
        # Mark that Spielbot created this directory (it holds only our model
        # downloads). uninstall --purge-models deletes the whole dir when the
        # marker is present — a pre-existing ComfyUI install (no marker) is
        # never touched.
        touch "$COMFY_DIR/.spielbot_created"
    fi
    HF_TOKEN="$HF_TOKEN" INSTALL_FLUX3="${INSTALL_FLUX3:-0}" INSTALL_QWEN_TURBO="${INSTALL_QWEN_TURBO:-0}" INSTALL_PIH3="${INSTALL_PIH3:-0}" bash "$REPO_ROOT/scripts/download_models.sh" "$COMFY_DIR"
else
    _ask_hf_token
    echo "[models] Downloading models to $MODEL_SOURCE (first worker; others rsync from it during deploy)..."
    ssh "$MODEL_SOURCE" 'dir="$HOME/github/ComfyUI"; if [[ ! -d "$dir" ]]; then mkdir -p "$dir" && touch "$dir/.spielbot_created"; fi'
    rsync -q "$REPO_ROOT/scripts/download_models.sh" "${MODEL_SOURCE}:/tmp/spielbot_download_models.sh"
    printf -v _download_env 'INSTALL_FLUX3=%q INSTALL_QWEN_TURBO=%q INSTALL_PIH3=%q' "${INSTALL_FLUX3:-0}" "${INSTALL_QWEN_TURBO:-0}" "${INSTALL_PIH3:-0}"
    printf '%s\n' "$HF_TOKEN" | ssh "$MODEL_SOURCE" \
        "$_download_env bash -c 'IFS= read -r HF_TOKEN; export HF_TOKEN; exec bash /tmp/spielbot_download_models.sh \"\$HOME/github/ComfyUI\"'"
fi

# ── 3b. Web UI (FastAPI backend deps + React frontend build) ──────────────────

banner "Setting up web UI"
"$VENV/bin/pip" install --quiet -r "$REPO_ROOT/webapp/backend/requirements.txt"
echo "[web] backend deps installed"

# Pre-fetch the engagement-prediction embedding model (~130 MB, BAAI/bge-small-en-v1.5)
# so the first model build works offline without a surprise download. Non-fatal —
# fastembed lazy-downloads it on first use anyway if this is skipped.
echo "[web] pre-fetching engagement embedding model ..."
if "$VENV/bin/python" -c "from fastembed import TextEmbedding; TextEmbedding(model_name='BAAI/bge-small-en-v1.5')" >/dev/null 2>&1; then
    echo "[web] embedding model ready"
else
    echo "[web] WARNING: could not pre-fetch the embedding model — it will download on first build."
fi
if command -v npm &>/dev/null; then
    if ( cd "$REPO_ROOT/webapp/frontend" && npm ci && npm run build ); then
        echo "[web] frontend built → webapp/frontend/dist"
    else
        echo "[web] WARNING: frontend build failed — run 'make web-build' to retry."
        echo "  (Any existing dist/ is still served; build when ready.)"
    fi
else
    echo "[web] WARNING: npm not found — skipping frontend build."
    echo "  Install Node.js, then run: make web-build"
fi

# ── 3c. Optional system service (launchd, macOS only) ────────────────────────
# Never installed without explicit approval: INSTALL_SERVICE=1 (non-interactive)
# or answering yes at the prompt. On Linux there is no service to install —
# 'make start' runs the app with nohup + a PID file.

banner "System service (optional)"
if [[ "$(uname)" != "Darwin" ]]; then
    echo "[service] skipped — launchd service is macOS-only."
    echo "  On Linux, run 'make start' (nohup + PID file), or set up your own systemd unit."
elif [[ "${INSTALL_SERVICE:-}" == "1" ]]; then
    bash "$REPO_ROOT/scripts/launchd.sh" install
elif [[ -z "${INSTALL_SERVICE:-}" ]] && [[ -t 0 ]]; then
    read -rp "Install the web server as a login service (launchd, auto-start/restart)? [y/N] " REPLY
    if [[ "$REPLY" =~ ^[Yy] ]]; then
        bash "$REPO_ROOT/scripts/launchd.sh" install
    else
        echo "[service] skipped — install later with: make launchd-install"
    fi
else
    echo "[service] skipped — install with: make launchd-install  (or INSTALL_SERVICE=1 make install)"
fi

# ── 4. Deploy worker containers ───────────────────────────────────────────────
# Each render worker runs ComfyUI + F5-TTS as Docker containers, deployed over
# SSH (issue #12) — or locally for "localhost" (single-machine setup). Needs
# Docker + the NVIDIA Container Toolkit on each worker.

HOSTS=$(remote_hosts)
if [[ -z "$HOSTS" ]]; then
    echo ""
    echo "No workers defined in config.yaml (comfy_workers) — nothing to deploy."
    echo "For this machine, add http://localhost:8188 to comfy_workers and re-run;"
    echo "for remote workers add their http://HOST:8188 URLs. Config: $CONFIG_YAML"
    exit 0
fi

for host in $HOSTS; do
    banner "Deploying container worker: $host"
    HF_TOKEN="$HF_TOKEN" MODEL_SOURCE="$MODEL_SOURCE" INSTALL_FLUX3="${INSTALL_FLUX3:-0}" INSTALL_QWEN_TURBO="${INSTALL_QWEN_TURBO:-0}" INSTALL_PIH3="${INSTALL_PIH3:-0}" bash "$REPO_ROOT/scripts/install_worker_container.sh" "$host"
done

# Point the config at the containers we just deployed:
#   tts_workers → http://host:8189  (http:// selects the HTTP transport)
# comfy_workers are already http://host:8188 URLs, so they need no change.
# Cover regen reuses a render worker the backend keeps idle while the UI is in
# use (issue #98) — there is no separate ui_workers list anymore.
"$VENV/bin/python" - "$CONFIG_YAML" $HOSTS <<'PY'
import sys, yaml
path, hosts = sys.argv[1], sys.argv[2:]
data = yaml.safe_load(open(path)) or {}
data["tts_workers"] = [f"http://{h}:8189" for h in hosts]
data.pop("ui_workers", None)  # removed concept (issue #98)
# Same dump options as app.save_config, so this matches an in-app settings save.
with open(path, "w") as f:
    yaml.safe_dump(data, f, sort_keys=False, allow_unicode=True)
print("[config] tts_workers ->", data["tts_workers"])
PY

# ── 5. Pre-warm TTS narration models (issue #176) ────────────────────────────
# Chatterbox Multilingual's weights (~3.5 GB) download into each TTS worker's
# HF cache on first use; fetch them now so the first multilingual narration
# doesn't stall mid-render. Parallel across hosts, best-effort — a failure just
# means the worker downloads lazily later (or via Settings → Voice models).
# Step 4 recreated the TTS container moments ago, so wait for it to answer on
# :8189 before posting — otherwise a perfectly healthy install warns for every
# host just because the container hadn't finished starting.
banner "Pre-warming TTS narration models"
for host in $HOSTS; do
    (
        warn() {
            echo "[tts] WARNING: pre-warm failed on $host — it will download on first use."
            exit 0
        }

        ready=""
        for _ in $(seq 1 60); do  # ≤5 min
            if curl -sf --max-time 5 "http://${host}:8189/health" >/dev/null 2>&1; then
                ready=1
                break
            fi
            sleep 5
        done
        [[ -n "$ready" ]] || warn

        for backoff in 5 15 0; do
            if curl -sf -X POST "http://${host}:8189/prewarm" \
                    -H 'Content-Type: application/json' \
                    -d '{"engine": "chatterbox-multilingual"}' \
                    --max-time 3600 >/dev/null; then
                echo "[tts] chatterbox-multilingual ready on $host"
                exit 0
            fi
            [[ "$backoff" == 0 ]] || sleep "$backoff"
        done
        warn
    ) &
done
wait

echo ""
echo "Installation complete. Containers are up (compose 'restart: unless-stopped')."
echo "Run 'make start' to launch the web app (and (re)start every worker)."
