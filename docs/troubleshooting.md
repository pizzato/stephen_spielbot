# Troubleshooting

Start with `make status` — it reports the web app plus every worker container's health,
and most problems announce themselves there.

## Installation and startup

### `make start` waits at a SoulX model download

The first start after a worker-image change rebuilds each worker in turn. The
ComfyUI build prefetches the 2.79 GB SoulX conversion checkpoint, RMVPE and
Whisper-base. Docker's `#26` / `#46` step numbers can differ between builds;
the `Prefetching ...` line identifies the model being fetched.

SoulX uses resumable HTTP downloads because Xet transfers can stall on worker
networks. Its build cache preserves partial and complete downloads across build
retries on that host. Each worker has its own cache, so the first build still
downloads the models once per host. Normal starts reuse the built image.

The installer forwards `HF_TOKEN`, `HUGGING_FACE_HUB_TOKEN`, or the controller's
saved Hugging Face CLI token to the build as a temporary BuildKit secret and
to worker repairs over stdin. `HF_TOKEN_PATH`, `HF_HOME`, and `XDG_CACHE_HOME`
are respected when locating saved credentials. The log reports
`authentication: token available` or `authentication: anonymous`, without
printing the token. These public SoulX models also support anonymous downloads.

After updating, retry only the affected worker with `make start W=s2`.
An already-running build continues using the downloader it started with.

### The app doesn't come up on :8001

```bash
make status
make restart-server
```

If the frontend loads but looks stale, the backend is serving the last *build*. Run
`make web-build`, then `make restart-server`.

### Settings changes don't stick after pulling new code

Restart after pulling code that changes the settings schema: the running service still
has the old field definitions and can strip new fields on the next save.

```bash
make restart-server
```

Ordinary edits to `config.yaml` are detected on the next settings read; the parsed-settings
cache does not require a restart. Refresh any already-open Settings tab before saving so
it does not overwrite newer values with its old form contents.

### `ffmpeg: not found`, but only under the service

The macOS LaunchAgent gets a minimal `PATH` without `/opt/homebrew/bin`. Set
[`FFMPEG_PATH`](environment.md#media-tools) explicitly.

## Workers and GPUs

### `nvidia-smi` works but CUDA fails inside the container

The classic symptom is `cuInit` returning "unknown error" (999) in the container while
`nvidia-smi` is fine on the host. It happens when the NVIDIA driver or its kernel modules
were (re)loaded *after* the containers were created.

```bash
make start            # recreates containers, picking up current device nodes
make restart W=s2     # or just one host
```

To stop it happening at boot, load the modules before Docker:

```bash
printf 'nvidia\nnvidia-uvm\n' | sudo tee /etc/modules-load.d/nvidia.conf
```

If it persists on a very new driver, switch that host to
[CDI GPU injection](cluster.md#gpu-injection-mode).

### CDI "broke" after a driver upgrade

The CDI spec embeds versioned driver library paths, so an upgrade stales it. The deploy
preflight detects the mismatch:

```bash
sudo nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml
```

Enable `sudo systemctl enable --now nvidia-cdi-refresh.path` to keep it fresh
automatically. Note that after a plain *reboot* (not an upgrade), the real fix is loading
the kernel modules before Docker — see above — not regenerating the spec.

### A worker is alive but renders are slow or failing

```bash
make logs W=s2
```

Containers silently falling back to CPU is a known failure mode after a host
`systemctl daemon-reload`; `make restart W=s2` fixes it. Out-of-memory contention shows up
as failed scene tasks that succeed on retry — reduce concurrency by removing a worker from
`comfy_workers` temporarily, or lower the resolution.

### A task fails instantly with "the node '…' is not installed on this worker"

The worker's ComfyUI does not register a node the workflow needs, so it rejects the job
the moment it is submitted — every scene fails within seconds, which looks like nothing
happened at all. Check every worker at once:

```bash
bash scripts/check_worker_nodes.sh s2
```

It reads the worker's `/object_info` and names each missing node together with the pack
that provides it. (Do not use `/object_info/<NodeClass>` by hand — current ComfyUI
answers `{}` for a node that is present *and* for one that is not, so it tells you
nothing.) `make status` runs the same check for every worker.

The usual cause is an image built before the node was added to `docker/comfyui/Dockerfile`
— custom nodes live inside the image, not on a mounted volume, so a worker keeps whatever
it was installed with. `make start` now detects this on its own: it fingerprints the build
context, compares it with what each host is running, and re-deploys any worker that has
fallen behind. So the fix is simply:

```bash
make start
```

The first start after a Dockerfile change rebuilds the images and takes a few minutes.
To rebuild one host directly: `bash scripts/install_worker_container.sh s2`.

The nodes that must be present are listed in `docker/comfyui/required_nodes.txt`. If a
node is still missing right after a successful rebuild, the pack cloned but failed to
import — read the build output (`make logs W=s2` shows the container's startup errors),
usually upstream dependency drift.

## Renders

### A render is stuck or phantom

State lives in three places — the queue JSON, the work directory's `job.json`, and
`orchestrator.sqlite3`. A phantom "already running" lock usually comes from an orphaned
work directory.

1. Open [Render](manual/render.md) and try **Cancel**, then **Retry failed**.
2. If the queue still shows it rendering, `make clean queue` clears the render and publish
   queues (rendered videos are kept).
3. As a last resort, delete the job and its files from the Render screen's **Delete job &
   files**, which clears all three stores for that film.

### A worker died mid-render

If a worker loses power or drops off the network while it is rendering a scene, the render
notices within a few minutes and moves that scene to another worker — the dead one is
dropped from the pool for the rest of the film. The [Render](manual/render.md) log names
it: *"answered neither HTTP nor SSH"*.

A worker that stops answering HTTP but is still reachable over SSH with a busy GPU is
left alone: that is what loading a large checkpoint looks like, and the render waits.

Bring a rebooted worker back with `bash scripts/worker.sh start s1|s2|s3`, then
**Continue** the film from [Films](manual/films.md) — scenes already rendered are kept.

### Failures keep retrying

Failed queue items auto-retry up to three times when their style has auto-start on — the
retry lives in the automation loop, so with auto-start off, retry them by hand. The
**Render** screen's task list shows the attempt count and the error for each task.

### The estimate says "rough"

The first render on a given setup has no timing history. ETAs sharpen once a few films
have completed with the same worker count and resolution.

### A scene renders but the film doesn't update

The finished film is `<name>.mp4` beside its [work directory](manual/films.md#where-the-files-are)
under `~/videos/rendering/`, `~/videos/approved/`, or `~/videos/archived/`. Follow the
film's parent and child style folders within that stage. A sweep rebuilds films whose parts are newer
than the final, once that film's parts have been quiet for ~5 minutes and nothing is
editing or publishing it. If the published cut is a curated version — an upscale, a
localization, or a hand-burnt cover — the sweep never touches it: press
**Reassemble film** in [Edit film](manual/edit-film.md) to rebuild it anyway.

### LTX 2.5 scenes briefly blur or pulse every two seconds

Older scene workflows split VAE decoding into 64-frame temporal tiles with an
8-frame overlap. At 24 fps, those joins recur every `(64 - 8) / 24 = 2.33`
seconds and can produce a brief softening that looks like a shake.

The bundled `ltx25_i2v.json` workflow now uses `temporal_size: 4096`, covering
the full supported clip in one temporal tile while retaining spatial tiling.
Existing videos keep their rendered artifacts; regenerate affected scenes with
the updated workflow.

In a controlled 15.375-second, 704×1280 comparison on a GB10 with ComfyUI
0.42.5, both settings decoded the same saved latent sequence twice. The average
sharpness dip at the six former join positions fell from 41.4% to no meaningful
dip. Decode time was 119 seconds versus 120–122 seconds; sampled peak Torch
memory reservation increased from 5.5 to 21.0 GiB. These are measurements for
one scene, not a memory requirement for every resolution or duration.

For custom workflows with limited decoder memory, retain the larger temporal
tile and try reducing the spatial `tile_size` from 512 to 384 or 256. Returning
to short temporal tiles can reintroduce the pulse. See
[video engines](models.md#video-engines-per-style) for the LTX setup.

## Song re-voicing

### The re-voice button is disabled or reports missing models

Check **Settings → Styles → Narrator & audio → Singing voice conversion** for the
selected engine, then re-run the installer on the controller:

```bash
make install             # includes re-voicing runtimes and models on controller and workers
```

Both SoulX-Singer SVC and Seed-VC must have their own runtime; the selected engine
must be installed on the controller even when workers handle conversion. Keep the
controller's Seed-VC environment: it also supplies Demucs and lyric alignment for
SoulX. For a repair limited to re-voicing on an already deployed worker stack, use
`make svc-install` (`W=s2` limits the worker side). See
[installation](installation.md#song-voice-conversion).

### Re-voicing is unexpectedly slow

The selected engine may have fallen back to the controller because workers are busy
or unavailable. SoulX's controller fallback uses CPU when CUDA is unavailable, which
is slower. Check the conversion log and worker availability. The app keeps the engine
you selected; choosing another engine is an explicit style setting.

## Publishing

### Nothing publishes even though films are finished

Check, in order:

1. **Settings → Automation** — is *Require approval before publishing* on? Approve the
   film in [Films](manual/films.md).
2. **Publishing → Schedule** — is the film waiting on its channel's cadence?
3. The style's **channel** — a style with no channel never uploads. See
   [Settings → Styles](manual/settings.md#styles).

### YouTube or X authentication fails

In **Settings → Channels**, read the message beside the account. For YouTube, **status unavailable** means the channel check could not finish. Check again after the reported quota or network issue clears. If credentials have expired or access was revoked, select **Connect channel** and choose the same channel during consent.

On a phone, open the controller's Tailscale HTTPS address. Register the callback shown in Settings with the provider. Google needs a **Web application** client and its updated JSON on the controller. After connecting, tap **Continue to Google** or **Continue to X**, approve access and return to Settings. [YouTube setup](youtube_setup.md) and [X setup](x_setup.md).

### YouTube says `quotaExceeded` (403)

YouTube quotas apply to the Google Cloud project shared by the connected channels.
Check which quota was reached in Google Cloud Console. Spielbot backs off when it
detects an exhausted daily quota and retries after midnight Pacific time.
See the [YouTube Data API quota costs](https://developers.google.com/youtube/data/determine_quota_cost).
To spend less, raise **Minutes between comment sweeps** in
[Settings → Automation](manual/settings.md#youtube-automation), upload fewer
caption languages, or request a bigger quota in the Google Cloud Console.

### X refuses a long video

The X API cannot post video longer than 2 minutes 20 seconds. Longer films fall back to
posting the YouTube link — there is no other path.

## Still stuck?

Open an issue with `make status` output and the relevant lines from `make logs W=<host>`:
[github.com/pizzato/stephen_spielbot/issues](https://github.com/pizzato/stephen_spielbot/issues).
