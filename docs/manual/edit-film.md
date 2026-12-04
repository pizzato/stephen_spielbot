# Edit film

`#/edit/<film>` — `#/remix/<film>` is a deep-link alias for the same screen.

Post-production on a finished film. Tabs: **Film**, **Characters & Artifacts** (plain
**Characters** on films with no takes shot on the reference engine), and **Scenes**.
The Scenes tab always contains the complete ordered film: narrated, dialogue,
performance, singing, and [performed silent](../performance_films.md#silent-scenes-performed)
scenes can all appear together, with the controls each one needs on its own card.

Nothing here re-renders the whole film. Every operation touches the smallest thing it can
and re-muxes the final cut atomically when it's done.

---

## Film

Whole-film changes.

### Film details

The **title** (with a regenerate button) and the description that publishing will use.
Also **Approve** when the film is held by the [approval gate](settings.md#publishing-schedule),
**Publish** to open [Publishing](publishing.md), and **Delete**.
For a published film, **View on YouTube** and **View on X** appear beside **Publish**
for each platform with a saved link. Each opens the published post in a new tab.

### Clean up working files

Use **Film → Clean up working files → Clean up now…** when you want to keep the
finished video and reusable assets. Expand **Files to remove** to see every
candidate with its size, or **Files to keep / download** to inspect and download
retained files. **Delete … working files** confirms permanent deletion. The final
must be complete; rendering, editing and uploads block cleanup until they finish.

Cleanup removes:

- Generated scene video clips, including the current clips and localized copies.
- Intermediate assembled videos (`combined.mp4`), duplicate final-video history
  copies, scene-video histories and upscale caches.
- Unselected image/cover history versions. Current images and selected image
  versions remain.

It keeps:

- The final video exactly as it is, with its language and processing metadata.
- Scripts, scene descriptions, prompts, song lyrics (`song.json` and the plain-text
  `lyrics.txt` beside it), settings and publishing records. `lyrics.txt` keeps the
  song's section tags and line breaks and is available under **Files to keep / download**.
- **All music and narration files**, alternate music versions, source vocals,
  ambient audio, soundtrack slices and localized narration. Speech held only in a
  current scene video is extracted to a separate `scene_NN_original_audio.wav`
  before deleting that clip; an extraction failure stops cleanup.
- **Closed captions (SRT)**, saved with the final cut's timing before removing clips.
- The **[Spotify Canvas](#spotify-canvas)** for a music video.
- Current images, cover artwork, character/original reference assets and metadata.

Unknown files and symbolic links are left alone. The finished film remains in
Films and can still be played, downloaded or published, including its captions.
Scene media editing, remixing and reassembly are unavailable after cleanup:
**render a new copy from the saved script** to edit the video again. The Scenes
tab still shows saved descriptions, images and narration. Deleted clips and old
versions cannot be restored.

The card reports actual files and bytes removed, any failures, and an expandable
**Last cleanup** filename record. Older cleanups only recorded totals, so their
filenames cannot be recovered. Empty folders and retained WAVs are expected.

Automatic cleanup belongs to **[Settings → Styles](settings.md#automatic-working-file-cleanup)**,
not individual videos. There is no per-video automatic-cleanup control, and
legacy per-video preferences are ignored. Manual cleanup remains available here.

### Spotify Canvas

Each new music video gets a Canvas after final assembly. The default adds a gentle
camera push to a scene image and then reverses it. If the automatic export fails,
you can retry from the Film tab. For an older music video, open
**Film → Spotify Canvas → Generate Canvas**. Leave the prompt blank for the same
automatic treatment.

Enter a **Canvas prompt** to generate a new shot with the film's image and video
engines. Describe both the image and a small motion that will look natural in
reverse, such as curtains swaying in blue light. **Regenerate Canvas** replaces
the current download after the new render succeeds. The Film tab previews the
loop and offers **Download MP4**. Both actions remain available after cleanup.

The file is a silent six-second 576 × 1024 MP4 with matching first and last frames.
Upload it yourself under **Spotify for Artists → Music → select the track → Add Canvas**.
See [Spotify's Canvas guidelines](https://support.spotify.com/us/artists/article/canvas-guidelines/).

### Cover image

The thumbnail, plus the **cover phrase** — the short text drawn on the cover with the
style's [cover typography](settings.md#cover-first-frame). It follows the title until you
edit it, then stays put. Only words wrapped in `*asterisks*` get the accent colour —
the title-derived phrase arrives with the style's accent word already marked
(`The Silent *City*`), so move the asterisks, add more, or delete them for no accent.
Press Enter in the box to force a line break on the cover.
Saving the phrase re-draws the title on the cover instantly (the artwork is untouched),
and **Re-apply title text** does the same after a typography tweak in Settings.

**Re-generate** rerolls the artwork. The cover uses cast and setting for performed
scenes, including songs, so stale scene
image prompts cannot replace a character's saved outfit. Without an instruction,
the saved character appearance and portrait apply. Its *tell it how* caret accepts
an instruction for the reroll: the
direction you type leads the prompt and outranks both the film's own scene imagery and the
composition guidance. It also takes priority over conflicting character descriptions and
portrait details: for example, "Amelia is wearing a yellow raincoat"
can change her outfit while the portrait still guides her identity. Submit with the
**Re-generate** button inside the popover to apply the instruction; the main button
rerolls without one. The style's visual look and the no-text rule still hold, so the
reroll stays part of the same production and the title is still drawn on afterwards.

**Edit cover** opens a masked inpaint. The edit runs on the cover's text-free background
and the title is re-drawn on top, so inpainting can't smear the lettering.

Regenerated and edited covers are kept as **versions** — click one to make it the film's
cover. For styles whose opening burn is `image`, picking a different cover also marks the
final stale, so the automatic reassembly re-burns the chosen cover into the opening a few
quiet minutes later.

### Opening cover

**Burn into the opening** stamps the cover image onto the start of the final video —
YouTube Shorts ignore uploaded thumbnails and pick their own frame, which is what this
is for. The cover already carries the title (cover typography), so there is nothing to
choose: the burn is always the cover image.

**Hold for (seconds)** is how long it stays on screen, prefilled from the style's
[cover hold](settings.md#cover-first-frame) and overridable for this one burn. A single
frame is a 40ms flash that YouTube's frame picker throws away; a second reads as its own
shot. Nothing is prepended, so the timing never shifts — the cover freezes the picture
while the audio keeps running. Re-renders re-apply the burn automatically.

### Subtitles

Burn the film's captions into the picture itself (open captions) — or remove a burn
again. The track covers everything spoken or sung: narration, the dialogue lines acted
scenes perform, and a song film's lyrics, paced through the measured singing so
instrumental stretches stay clean. Either way the final is rebuilt from the clean scene
clips, so a film rendered without the style's
[burned-in subtitles](settings.md#cover-first-frame) toggle can gain them after the
fact, and one rendered with them can shed them. The choice is saved on the film, so
every later rebuild (re-mix, re-voice, reassemble, localize) keeps it.

One exception keeps your work: when the cut picked under [Versions](#upscale-video) is
one a rebuild cannot reproduce — an [upscale](#upscale-video) or a
[localized re-voicing](#localize) — the captions are drawn straight onto *that* cut,
which keeps its resolution, and the burnt result is kept as a new version. Removing a
burn always rebuilds from the scene clips (captions live in the pixels, so only a fresh
picture is free of them), and the message says which picked cut that replaced — pick it
again under Versions to get it back.

The card also offers the caption file itself: **Download** hands you the SRT with
timings — one button per language the film has (the original narration plus every
saved [localization](#localize)), each timed to the published cut. It is the very
track publishing attaches, so it drops straight into YouTube Studio, a video editor,
or any player that loads sidecar subtitles. The look of burned-in subtitles, and the
timing of every track (minimum time on screen, two-line merging of short lines, a delay
nudge), is set per style under [Settings → Subtitle style](settings.md#cover-first-frame).

### Ending fade

A film — a music video especially — can stop dead on its last beat: by the time the
film is rendered, the song is baked into the scenes, so a blunt ending can no longer be
fixed from the [Song tab](script.md#song). **Fade the ending** softens it on the
published cut itself: the last few seconds dip to black while the sound fades to
silence with them. Nothing is trimmed or appended, so the film's length, caption
timing and title cards all stay put. **Fade the last (seconds)** sets how long the dip
lasts — the control starts at **2.5 s** until a fade length is saved on the film.
Click **Fade the ending** to apply it; the fade stays off until you do. A longer fade
plays as a slow goodbye (the fade is capped at a quarter of the film, so a short
film never becomes one long decay).

The clean cut is faded in place and kept as a selectable [version](#upscale-video),
and the choice is saved on the film, so every later rebuild (re-mix, re-voice,
reassemble, localize) fades again — end credits added under
[Titles & Credits](#titles--credits) still play *after* the fade, untouched. A fade
lives in the pixels, though, so changing its length or **Remove the ending fade**
rebuilds the final from the clean scene clips — like removing burned subtitles, and
with the same caveat: a picked cut a rebuild cannot reproduce (an upscale, a localized
re-voicing) is replaced by a fresh build, and the message says which — pick it again
under Versions to get it back.

### Titles & Credits

Stack title cards before the film and credit cards after it. **Add card** under
**Opening** or **End** adds one; each card is a still — a **solid colour** or a still
image of your own (**Upload a still**, cover-cropped to the film's frame) — with its
own text, **font**, **text colour**, **text size** and **fade**, **shown for** as many
seconds as you like. A live **preview** above each card shows exactly what will be
drawn, at the film's aspect. Every row of the text box is a line on the card, blank
rows leave a gap. Cards of one placement play one after another in the order listed
(the arrows reorder them), so an opening can be a title, then a dedication, then a
chapter line. A new card starts with the look of the one before it (the last card of
its placement), so a stack reads as one sequence; the first card takes the style's
cover font.

**Add titles & credits to the film** joins the cards onto the finished film — before and
after, nothing inside the film changes — and keeps the previous cut as a selectable
version. It works on any final, an upscaled one included, and the order doesn't matter:
the cards are saved on the film, so every later rebuild (re-mix, re-voice, reassemble,
localize, and the by-scene AI upscales) puts them back — drawn at the new size, so
cards added before a 4K upscale come out as crisp as ones added after. Running it again
**replaces** the cards rather than stacking a second set, and **Remove titles &
credits** trims them off again.

Because the opening cards shift the timeline, the caption track publishing attaches
(and the SRT download) is shifted with them; burned-in subtitles are drawn before the
cards go on, so they stay aligned with the picture. The cover burn, likewise, stamps the
film's own opening frames — the title cards play first, then the cover shot.

### Re-mix audio

Three sliders — **Voice**, **Music**, **Ambient** (0–150%) — then **Re-mix film**. This
balances the levels and re-muxes without re-rendering any video.

A [music video](../performance_films.md#singing-films-the-music-video-format) gets the **Music**
slider alone: the song is the entire soundtrack, so voice and ambience stay at 0% however
the film is re-mixed — including the slice of the song each take carries for checking it
on its own.

### Narrator

Regenerate the narrated scenes with the selected narrator voice and rebuild the final
audio. This uses the film style's **current Voice model**, including an inherited model,
and saves that engine on the film. Change **Settings → Styles → Narrator & audio → Voice
model**, then press **Regenerate narration** to switch an already-rendered film to it.
Dialogue and silent scenes keep their existing takes.

The per-scene **Narration** re-render button also uses the style's current voice model.
The film's saved narration language, pacing and mix settings stay in effect.

### Localize this film

Translate the narration and re-speak it in another language — same voice, same visuals,
same music, no re-rendering. Pick a **target language** and **Localize film**.

#### Localizations

Each localization is kept as a **switchable version** of the film, with its own translated
title, description, captions, and **cover**: the same cover art is re-titled with the
translated cover phrase (no image regeneration), and that localized cover is what gets
uploaded as the thumbnail and burned into the opening when the localized cut publishes.
Covers that predate text-free backgrounds need one regeneration before this works.
[Publishing](publishing.md) lets you pick which version to post, so one film can serve
several channels.

Dialogue and silent scenes keep their original language.

### Upscale video

Upscale the finished film and keep the result as a selectable final version.

The target list goes beyond what a film can be *rendered* at: **QHD** and **4K** are
finishing sizes the video engines cannot generate at directly. (The render and style
pickers offer them too — as targets: such a film renders at FHD and the pipeline runs
this same upscale as its finishing step.) Only targets larger than the film's current
size are listed.

In AI modes, scenes are upscaled one per worker in parallel and kept on disk as they
finish — and after the film is assembled — so if a scene fails the completed ones are
reused when you run it again, and the same target can be rebuilt later without redoing
the GPU work. The upscale uses each scene's selected video take, including an older
take picked from its history.
Re-shooting, re-voicing or selecting a different take replaces that scene's cached upscale;
unchanged scenes keep theirs. Each upscaled scene is put back on its source's exact length
with the source's audio before the film is joined the same way the original was — the same
dip-to-black between scenes included — so the upscaled cut keeps the film's timing.

**Fast** resamples the currently assembled final video. After selecting different scene
takes, run **Reassemble film** before using **Fast** to include them in the upscaled cut.

The scene clips in the editor stay at the render size: the upscale is a *final version*,
not a new set of scenes. The editor says so rather than leaving you to guess: a film
whose published final is bigger than its scene clips carries an **Upscaled to …** chip
under its title, a size chip beside *Final cut* on the player (e.g. `3840×2160 ·
upscaled`), and a note at the top of the Scenes tab confirming that re-rendering one
scene never redoes the upscale. Any later edit that rebuilds the film — a re-voiced or re-mixed
song, a trim, a re-shot scene — assembles from the render-size
scenes again, so run **Upscale video** once more afterwards. The cached upscaled scenes
make that quick: only scenes whose clip actually changed go back to the GPU (a new
singer changes the audio mix, not the clips, so that is just the join), and the new
upscaled version sits alongside the old ones in the version picker.
Workers are shared with everything else through [per-worker leases](../cluster.md#one-job-per-worker-no-matter-who-asks):
scenes beyond the free workers wait as *queued* rows, and an upscale started while a
film renders (or a second upscale) queues behind it instead of overloading the GPUs.
Each scene is upscaled in one piece; only a scene that exhausts its worker is retried
in smaller chunks, because joining separately upscaled pieces shows at the seams.

| Mode | What it does |
|---|---|
| **FlashVSR** | The default. [FlashVSR](https://github.com/OpenImagingLab/FlashVSR) video super-resolution — recovers real texture and edges, keeps colour, no cross-hatch. 2× normally; 4× (slower, tiled) only when the target is more than 2.5× the source |
| **Fast** | Plain ffmpeg scale |
| **LTX latent** | The simple model upscaler (latent 2×) |
| **LTX IC-LoRA** | The generative [Pixel Spatial Upscaler](https://huggingface.co/Lightricks/LTX-2.3-22b-IC-LoRA-Pixel-Spatial-Upscaler) |
| **H3 latent** | The [MiniMax H3 latent upscaler](https://huggingface.co/LBH-123-AI/Minimax_h3_latent_Upscaler) — resizes inside H3's own latent space, at any factor up to 4×. Recovers real detail that **Fast** cannot (faces and edges resolve properly), at the cost of a fine cross-hatch texture on smooth areas like skin. Suits films rendered on H3. The worker needs the shared [INT8 video VAE](../models.md#video-engines-per-style) |

Pick a **target resolution** — only larger ones are offered — then a mode. The original
stays available.

### Render at another size

Shoots the *same script* again at a different resolution. Unlike upscaling, nothing is
resampled: the copy goes through the whole pipeline — the cached first frames no longer
match the new dimensions, so the images are regenerated and fresh takes are shot. Expect a
full render, and expect the footage to differ.

Pick any resolution other than this film's — a smaller one and the other orientation both
count, so a landscape film can be re-shot portrait for Shorts. **QHD** and **4K** targets
are offered too: the copy renders at FHD and the pipeline finishes it with an upscale to
the target (the style's [Finishing upscaler](settings.md#render-quality) picks the mode).
Click **Render at this size**. The copy is duplicated exactly as [Duplicate](script.md) would (scenes, cast,
cover, brief, and a music video's song all travel with it) and goes into the
[queue](queue.md) approved, so it starts immediately if auto-start is on and nothing else
is rendering.

The result is a **separate film**, not a version of this one: its own folder, its own
final video, its own publishing. This film is left exactly as it is. Both appear in
[Films](films.md) under the same title, each card showing its resolution.

### Restyle this film

Shoots the *same script* again in another **visual style** — the story, narration, scenes
and cast stay exactly as they are; only the look changes. Every style sits at the head of
each scene's image prompt as a sentence (the style's *Visual style* from
[Settings → Styles](settings.md)), so swapping styles by editing prompts was slow and easy
to get wrong — and a re-render then reused the first frames painted in the old look anyway.

Pick a **Style**: its visual-style sentence fills in and is locked, exactly as on
[Create](create.md). Pick **No style** to write the look yourself. **Repaint the cast's
looks** (on by default) also retires the cast's portraits so they are painted afresh in
the new style — untick it to keep portraits you uploaded. Click **Restyle and render**.

The copy is duplicated as [Duplicate](script.md) would, then restyled: the old style
sentence is stripped from every scene prompt and the new one put in its place, acted
scenes get their H3 prompt re-assembled under the new style, and the scene images, cover
and (if ticked) cast looks that carried the old style are retired — kept as versions —
so the render paints everything in the new look. It goes into the [queue](queue.md)
approved. The result is a **separate film** with the new style's settings (narrator,
engines, mix) and its own project folder in the new style's [library folder](films.md#where-the-files-are).

To change the style of a script that has *not* rendered yet, use **Restyle** on the
[Script screen](script.md#restyle) instead — it works in place.

### Background music

Edit the music prompt and **Regenerate music** to use **MiniMax Music 3** on a GPU
worker and re-mux with your current levels. Every generated track is kept in a
version strip. **Generate on Suno** opens a dialog with the current music prompt,
duration and style model. If the connection expires, choose **Sign in to Suno** in
the dialog and complete authorization in your browser. Your edits stay in the dialog.
A prompt longer than 1,000 characters opens with a
shorter, editable Sound. **Generate two takes** files both songs in the
**Stephen Spielbot** workspace and the film's Style playlist in Suno.
Open **Generate on Suno** again after a completed batch to add another pair.
The preview list follows submission order, oldest batch first, and keeps each pair together.
Open **Play on Suno** to listen there before choosing.
**Use this take** downloads the chosen song, gives it a thumbs-up in Suno,
adds it to the version strip and re-muxes the film. The import may spend one download credit, separately from the
generation charge. Already imported takes reuse their local file.
If the request times out while Suno is still working, the saved links appear as
**Still generating**. **Use this take** waits for that song before importing it;
generating another pair is unnecessary.

#### A song film's song

For a [music video](../performance_films.md#singing-films-the-music-video-format) the
card becomes **The film's song**: the lyrics as sung (read-only here — the words are the
[Script screen's](script.md#song) to edit), the sound caption, **Sing it again**,
**Sing it as [voice]**, and **Realign lyrics to song**.

##### Realign lyrics to song

Use **Realign lyrics to song** when the words under **Sung in this shot** do not match
the audio, including songs imported from a file. It measures the current song's vocal
stem again and matches the saved lyric sheet in order across the whole song, so a
repeated chorus stays with its own occurrence. It updates the lyric rows, line timings,
vocal windows, assembled scene prompts and downloadable captions within the existing
shot boundaries. It replaces manual edits to the lyric rows and timings; the song,
scene lengths, staging and rendered clips stay in place.
The previous scene fields are saved in a `lyric_alignment_backup_*.json` file in
the film folder before the corrected assignments are applied.

The result reports matched words and lines, and lists any wholly unmatched lines whose
timings were estimated from neighbouring lines. Listen to those passages and review
**Sung in this shot** in **Scenes**. If fewer than half the lyric words match, or the
alignment tools cannot run, realignment reports the failure and leaves the saved
assignments unchanged. Unlike the initial scene divide, this action never applies an
energy-paced fallback as a successful repair. It runs regardless of the style's
automatic lyric-timing setting.

Corrected instructions affect the next **Shoot again**; they do not change mouth
movements already rendered into a clip. Hand-edited prompts remain pinned: choose
**Rebuild from the fields** for those scenes before re-shooting. Captions already
burned into a video also need to be applied again after reviewing the new timings.

**Sing it again** always uses MiniMax Music 3 and expands a short sound caption into
detailed Global Metadata and Arrangement sections and supplies the saved vocalist separately.
The expanded caption is kept for later takes. Voice and accent instructions still
need a listening check; see the [Song tab](script.md#song).

**Generate on Suno** opens the same [Suno settings](script.md#song) as the Song tab,
with the film's current Sound and lyrics and the style's model. A Suno Voice with
the same name as the film’s lead singer takes precedence over the style’s voice.
You can change the voice and adjust the generation controls before creating two
previews. Both are filed as described under [Background music](#background-music).
**Use this take** downloads and likes your choice in Suno and updates the film. **Sing it as**
converts the existing take to a Spielbot library voice.

*Sing it as* uses the style's **Singing voice conversion** engine: **SoulX-Singer SVC**
by default, or **Seed-VC** selected under [Settings → Styles → Narrator & audio](settings.md#narrator-audio).
It converts the singer's timbre to a library voice while preserving the source song's
melody, timing and words, then re-muxes the finished cut with the new vocals.
Only one re-voicing can run per film at a time, including the final remix. A second
request reports that the current one must finish first; it cannot overwrite that take.
Two things make it safe to try:

- **Nothing is thrown away.** The sung original and every re-voicing are kept side by
  side in the version strip — play each one, and **Use** puts it back and re-mixes the
  final immediately (ffmpeg only, no GPU). Before and after are both one click from
  being the released soundtrack.
- **It always converts the original vocals**, never the previous re-voicing, so trying a
  second voice doesn't clone a clone.

The picture doesn't change: the takes were shot against the original song, so re-voicing
after the render swaps the soundtrack alone (the slice each take carries stays the
original vocals — it is a check track, never part of the mix). (Re-voice from the Script
screen's [Song tab](script.md#song) *before* rendering and the per-scene stretches pinned
into the takes sing in that voice too.)

`make install` installs both conversion runtimes and prefetches the SoulX models. The
selected engine must be ready on the controller; otherwise the button is disabled
with an install hint. Conversion runs on an available
[GPU worker](../cluster.md#song-re-voicing-rides-along-in-the-comfyui-container),
falling back to the same engine on the controller. CPU fallback is slower. If an
engine fails, the app reports the error rather than switching models for you.

---

## Characters & Artifacts

The same reference wall as the [Script screen](script.md#characters-artifacts): one bar
adds **character · location · wardrobe · image · video · soundtrack**, the film's own
entries are editable cards, and the catalogue members the film uses appear read-only with
their portraits and voice clips. Visual cards take generated images, uploads, pasted
images, or a URL; a
[soundtrack artifact](../performance_films.md#editing-an-acted-scene) is an uploaded
audio file that the takes it applies to are generated *against*. **Save to catalogue**
copies a film character into
[Settings → Characters](settings.md#characters) under the film's style.

See [Characters](../characters.md) for how consistency actually works.

---

## Scenes

One card per scene, in film order, regardless of scene type. Collapsed, a card shows its
first frame, current clip and prompt summaries; **Edit** opens the fields. Acted cards
also show their resolved cast portraits, voices, location/wardrobe/reference slots and
song slice on that same card, so editing, rewriting, re-shooting and choosing takes never
requires switching to another tab.

The **On screen** and dialogue speaker choices include the film's style characters
and its own script characters. Style inheritance rules apply, including the opt-out
from parent and global characters; characters belonging only to other styles are
excluded. Names already used in the film's cast or dialogue remain selectable.

On music scenes, regeneration uses the scene's chosen composition and strips known
legacy style prefixes. Every named person needs an actual portrait reference; a missing
portrait stops the take even when a first frame exists. Song conditioning stays enabled
for every shot. These changes do not alter already-rendered images or clips.

On a film whose final was [upscaled](#upscale-video), a note above the cards says the
published final's size and that the clips here stay at the render resolution —
re-rendering one scene only replaces that clip; it never redoes the upscale.

### Review marks

A long film is edited scene by scene, so every scene sits in one of three review
categories, picked on its own card:

| Category | Means |
|---|---|
| **To be reviewed** | Nobody has looked at it yet — where every scene starts |
| **To work on** | Looked at, and it still needs work |
| **Approved** | Signed off, leave it alone |

The category shows as a chip on the collapsed card and is saved on the film, so come
back tomorrow and the pass is where you left it.

The filter above the cards is the point of it: **All**, then one segment per category
with its count. Work through *To be reviewed*, park what needs another pass in *To
work on*, and the film is fully edited when everything is approved — the line beside
the filter counts how many scenes are.

Filtering only hides cards. Scene numbering, the chevrons and **Reassemble film** all
still act on the whole film, and deleting a scene takes its mark with it.

### Editable fields

| Field | Notes |
|---|---|
| **Title** | With a regenerate button |
| **Scene type** | Narration, dialogue, or silent — and who speaks |
| **Continues the previous scene** | Pick up the previous scene's shot without a cut ([mechanics](../performance_films.md#continued-shots)); hidden on the first scene and singing beats. Applies at the next render of the scene |
| **Narration** | With a regenerate button |
| **Spoken text** | Optional split, see below |
| **Narrator voice** | Per-scene override; defaults to the film narrator |
| **Image prompt** | Static frame, using the style's current first-frame source: image model or official MiniMax H3 Image and its selected still size (see [Settings → Image model](settings.md#image-model)) |
| **Video prompt** | LTX — motion & camera |

Every regenerate button takes a free-text instruction plus quick chips, so you can say
*"make it less dramatic"* rather than rewriting the line yourself.

#### Splitting spoken text

**Split spoken text from the narration** gives the voice its own line while the captions
keep the written narration. Use it to respell tricky words (*lead pipes* → *led pipes*) and
to place real silence with `[pause]` or `[pause:1.5]`. Untick it to go back to speaking the
narration.

### Re-rendering a scene

A narrated scene has separate controls for each part:

| Button | Re-renders |
|---|---|
| **Narration** | Just the audio for this scene |
| **Image** | Just the first frame (takes an instruction) |
| **Edit image** | Masked inpaint — draw a region, describe the fix |
| **Upload** | Use your own image file as the initial frame — saved at the film's render size |
| **Paste** | Same, from an image on the clipboard |
| **Video** | Just this scene's clip (takes an instruction) |
| **Trim** | Cuts the tail off the existing clip — no re-render |

An **acted** scene keeps the same image buttons — its Image button reads **Add first
frame** while it has none — but the frame is a reference the take opens on, not a render
input (see [acted scenes](../performance_films.md#editing-an-acted-scene)), so it also
gets **Remove first frame** and a **No first frame** switch — two ways to set one thing:
the take renders from portraits and visuals only, and keeps doing so through every later
shoot. Re-generating the image, picking a kept version or uploading one clears it.
With **No first frame**, the scene's visual description and character references
still guide its medium; removing the frame does not drop the cartoon-style guidance.
H3 can still drift towards photography without a full-scene image reference;
the guidance does not guarantee an exact style match.
Its Video button reads **Shoot again**: the whole take re-renders from the references, and
its instruction directs the performance (*"make her angrier"*, *"hold the pause longer"*)
rather than the picture. Silent and music-video re-shoots preserve their saved duration.
The opening image and its shot description also anchor the visual medium, with
illustrated openings explicitly directed to remain illustrated throughout the take. It also
gains **Continue**, which shoots more of the take it already has instead of replacing it.

**Rewrite scene** changes an acted scene's dialogue, action, setting and prompts,
including new opening-image and motion descriptions for the rewritten scene. The
existing first image and video stay in place until regenerated. **Recreate scene** replaces the
whole take in one action: it writes a fresh scene concept and opening-image prompt,
generates a new first frame, then shoots a new video. Use the adjacent instruction
menu to describe the scene you want instead. This also works for performed silent
and music-video scenes. It keeps the film's context and cast rules, plus a music-video
beat's song segment and timing. **No first frame** skips the image step; recreation
turns off **Continues the previous scene** so the replacement starts an independent shot.
The old images and video takes stay in their version strips. Use **Reassemble film**
afterward to include the new take in the finished film.

The **scene type** switch converts a scene between narration, dialogue and silent — same
theme, the other shape — and keeps the version you leave, so switching back restores it.

#### Trimming a scene

When a clip is fine except for its tail — a drifting last second, a gesture that overruns —
**Trim** cuts it without spending a re-render. Drag the handle to the new end point; the
player seeks there so you see the frame the scene will hold, and the readout shows what is
kept and what is cut. Applying it cuts the audio with the video, so watch (and listen to)
the tail before trimming into narration. The trimmed cut becomes a new video take and the
untrimmed one stays in the strip, one click away.

#### Continuing an acted scene

When a dialogue take ends too early — the line lands but the moment has nowhere to go, or
you simply want a few seconds more — **Continue** shoots the next clip carrying on from the
last frame, rather than re-shooting the scene and losing the take you liked. The camera does
not cut: the new clip is conditioned on the motion the previous one ended with, so the room,
the framing, the faces and the voices carry across the join.

The dialog shows the take parked on its final frame — the moment being continued — and asks
for three things: **how much longer** (4 to 12 seconds), an optional note for what happens
next ("she finally looks up"), and any **dialogue** spoken in the continuation, in the same
voices as the scene. Leave the dialogue empty and the moment simply plays on. Anything said
here is added to the scene's script, so captions and the description stay in step with what
the film actually says.

The join is made once the clip renders, and the shorter take is kept in the takes strip —
if the continuation is not what you wanted, click back to the take before it. Continue again
to keep going: each continuation picks up where the last one stopped.

One caveat for scenes that [continue the previous scene](../performance_films.md#continued-shots):
a per-scene re-shoot renders that scene alone, without the cross-scene join — the new take
no longer picks up (or hands off) the exact moment its neighbour holds, so the butt-join at
that boundary can jump until the other side is re-shot too.

Continue is offered only where it can actually work, so the button is absent when:

- the scene is narrated (only acted takes carry the motion context);
- the take was shot before this feature existed — shoot it again once and it becomes
  continuable from then on;
- the clip in the cut is no longer the take the continuation point belongs to, because a
  different take was selected or this one was trimmed;
- the worker that shot the take is offline. The context lives on that machine's disk, so a
  continuation can only render there — bring it back, or shoot the scene again.

**Reassemble film** (top of the list) re-cuts the published final from the scene parts —
after re-shoots, take picks, or reorders — re-mixing music only where the film has it.

### H3 face repair

Use **Repair face** on an existing scene to create an alternate take. Manual repair
supports up to two matched character references. With one reference, it tracks
the main face. With two, choose a character and click the centre of their face
in the take’s opening frame. Repeat for the second character if you want to
repair both faces. Click again to move the selected character’s
marker, or choose **Clear marker** to leave their face untouched. Confirm your
selection to create one take with all the marked faces. Each face uses its own
character portrait or sheet and adds one H3 pass.

If a marked character leaves the frame and comes back through the same edge,
the tracker checks their position, size and appearance before resuming the repair.
The frames while they are out of view keep the original footage for that character.
If the tracker cannot confirm the returning face, it stops before saving a take.

Face repair blends the tracked crops into the scene at the original dimensions
and frame rate, and copies the source audio. Choose the **Repair** take in
**Video takes** to use it, then select
**Reassemble film** or run the film upscale again. Review the eyes and mouth in
motion, since the redraw may change an expression.

The **H3 face repair** selector under each scene overrides its style’s setting on the
next video render. **Style default** follows Settings → Styles → Render quality.
**Automatic** checks whether the median tracked face height is up to 150 pixels at
1080p, scaled to the clip’s height. **On** checks every eligible shot. Both modes
apply full repair at and below 110 px, fade through 180 px and keep larger faces.
Automatic renders select a successful repaired take and retain the original in
history. Both **Automatic** and **On** skip scenes with multiple matched character
references. Use **Repair face** in the editor to mark faces in those scenes. Scenes
with no matched reference or an unreliable track also keep their original take.

On the controller, run `make install-face-repair` once. The first run downloads
the small face detector. A ComfyUI worker needs the MiniMax H3 Ref2VA Turbo
(LightX2V) bundle, which includes the shared INT8 video VAE, and VideoHelperSuite. The
pass accepts constant 24, 25 or 30 fps scenes up to 360 frames. Start from an
original take for another repair or to continue the original H3 motion.

### Version history

Two strips under each scene: **image takes** and **video takes**. Click one to select it,
or delete the ones you don't want. Selecting a video take changes the scene clip used for
the next assembly, including when you pick an older take. Run **Reassemble film** or use
an AI mode under [Upscale video](#upscale-video) to include it in the final film; you do
not need to re-render the scene. For **Fast** upscaling, reassemble first.

Whatever is being replaced is kept first — including a frame or clip the render itself
produced (an acted scene's painted opening frame, the take from the original render), which
joins the strip the first time you regenerate over it.

Video takes keep the last ten (plus whichever is selected).

### Restructuring

The chevrons move a scene up or down; **Delete** removes it. Both re-cut the final film.

!!! tip "Re-renders are queued, not fired in parallel"
    Scene re-renders share the render pool, so hitting several at once won't overload a
    worker — they queue, and survive a restart.

---

### Acted staging on the scene card

The same staging the [Script screen](script.md#acted-staging) shows sits directly below
each acted scene: numbered cast slots with portraits and voices, artifact reference
thumbnails, soundtrack slice and warnings — and, on a music-video beat, the editable
[**Sung in this shot** rows](script.md#acted-staging): the lyric lines the take mouths
and when each is heard, saved straight onto the scene so the assembled prompt and the
captions follow. The card's editor contains the dialogue and
assembled prompt, while **Rewrite scene**, **Recreate scene**, **Shoot again**,
**Continue**, trim and the image/video version strips stay with it. Performed silent scenes use the same layout,
marked *silent* and without dialogue controls.

For timing errors across many shots, use [**Realign lyrics to song**](#realign-lyrics-to-song)
on the Film tab before correcting individual rows or re-shooting performances.
