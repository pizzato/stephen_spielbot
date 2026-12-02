"""Migrate only workers that have opted in to H3 video."""
import os
from pathlib import Path
import shutil
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[1]
VAE = "minimax_h3_video_vae_int8_convrot.safetensors"
OLD = "vae/minimax_h3_video_vae_fp16.safetensors"


@pytest.mark.parametrize("marker,upgrade", [
    (None, False),
    ("diffusion_models/minimax_h3_image_pruned_int8_convrot.safetensors", False),
    ("vae/minimax_h3_audio_vae_fp32.safetensors", False),
    (OLD, True),
    ("diffusion_models/minimax_h3_fl2va_int8_convrot.safetensors", True),
    ("diffusion_models/minimax_h3_ref2va_pruned_w4a8_mixed.safetensors", True),
])
@pytest.mark.parametrize("worker", [False, True], ids=["download-models", "worker-upgrade"])
def test_h3_vae_migration(tmp_path, marker, upgrade, worker):
    comfy = tmp_path / "comfy"
    models = comfy / "models"
    models.mkdir(parents=True)
    if marker:
        path = models / marker
        path.parent.mkdir(exist_ok=True)
        path.write_text("original")

    # Exercise the deployed worker invocation or the direct bulk download with
    # a fake HF CLI that preserves remote subdirectories like the real CLI.
    build = tmp_path / "spielbot-worker"
    build.mkdir()
    script = build / "download_models.sh"
    shutil.copyfile(ROOT / "scripts/download_models.sh", script)
    bin_dir = tmp_path / ".venv/bin"
    bin_dir.mkdir(parents=True)
    hf = bin_dir / "hf"
    hf.write_text('''#!/bin/bash
set -eu
[[ "$1" == download && "$2" == Comfy-Org/MiniMax-H3 && "$4" == --local-dir ]]
[[ -z "${FAIL_HF:-}" ]] || exit 1
f="$5/$3"
mkdir -p "$(dirname "$f")"
echo model > "$f"
echo "$3" >> "$HF_LOG"
''')
    hf.chmod(0o755)
    env = {**os.environ, "HOME": str(tmp_path), "HF_TOKEN": "test",
           "HF_LOG": str(tmp_path / "downloads"), "SKIP_LTX": "1", "SKIP_ACE": "1",
           "SKIP_FLUX2": "1", "ENGINE_MODELS": "", "INSTALL_PIH3": "0", "INSTALL_FLUX3": "0",
           "INSTALL_FLUX1": "0", "INSTALL_QWEN_TURBO": "0"}
    if worker:
        install = (ROOT / "scripts/install_worker_container.sh").read_text()
        command = install[install.index("# Migrate this worker"):install.index("# ── 4. Stop")]
        command = 'set -euo pipefail; _sh() { bash -c "$*"; }; hf_token() { echo test; };\n' + command
        cmd = ["bash", "-c", command]
        env.update(REMOTE_MODELS=str(models), REMOTE_BUILD_DIR=build.name)
    else:
        cmd = ["bash", str(script), str(comfy)]

    if upgrade:
        failed = subprocess.run(cmd, env={**env, "FAIL_HF": "1"}, capture_output=True)
        assert failed.returncode != 0
        assert not (models / "vae" / VAE).exists()
    for _ in range(2):
        subprocess.run(cmd, env=env, capture_output=True, check=True)
    assert (models / "vae" / VAE).is_file() == upgrade
    if upgrade:
        assert (tmp_path / "downloads").read_text().splitlines() == [f"vae/{VAE}"]
    else:
        assert not (tmp_path / "downloads").exists()
    if marker:
        assert (models / marker).read_text() == "original"
