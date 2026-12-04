# Script

`#/script/<film>`

The review gate. Everything the render will do is decided here, and nothing has touched a
GPU yet except the scene preview images you ask for.

Views along the top, in the order the work happens: **Scripts**, **Song** (music videos
only), **Story** (story-first drafts), **Characters & Artifacts**, **Scenes** — and
**Cover**, which belongs to publishing, last. The tabs are the same for every film:
only Song and Story appear per-format (they have no data otherwise), and each scene's
card carries whatever its mode needs, so nothing about the menu shifts as scenes change
shape.

Whichever view you are on, the page header carries **Brief**: it takes you back to
[Create](create.md) with everything this film was asked for — title, direction, length,
scene count, resolution, style, format and singing voice — filled back in, so you can
read what you set, change it, and run it again into a fresh work folder. The film you came
from is left exactly as it was.

## Scripts

Every saved script, as cards. **Load** opens one, **Duplicate** clones it into a fresh work
folder, **Delete** removes it. A *Story draft* chip marks scripts that are still prose with
no scenes yet, a *Song draft* chip a music video whose song is written but whose story is
not; the loaded one is marked too. Duplicating a [Music video](create.md#format) brings its
song along — the track in use, its lyrics and every kept version — so the copy re-renders
against the same song rather than singing a new one. The copy also keeps the whole
[Characters & Artifacts](#characters-artifacts) wall — the per-script cast with its look
images, locations, wardrobe and uploaded references, scene scoping included — so it
renders with the same anchors as the original.

A filter bar sits above the cards once you have scripts: a segmented control by state —
**Scenes ready**, **Story drafts**, **Song drafts**, each with a count — plus **channel**
and **style** dropdowns (shown once your scripts span more than one) and a
**Rendered / Not rendered** dropdown (shown once you have both) that keys on whether a
finished film exists for the script — handy for finding scripts you haven't rendered yet.
Filters combine, and they live in the URL (`#/script?status=story&style=…&rendered=no`),
so Back returns to the same filtered view. Each card wears its style as a chip.

**New script** goes to [Create](create.md).

## Song

Only for [Music video](create.md#format) films, and the first stop for them: the song
leads and the story is drafted from it afterwards. Because you land here straight from
[Create](create.md), **Brief** in the page header is how you get back to what you asked
for. A song you leave half-finished is kept — it is listed under **Scripts** with a *Song
draft* chip, and reopening it comes back to this tab. See
[Singing films](../performance_films.md#singing-films-the-music-video-format) for what
the format does to the render.

- **Direction** — where the film is going: the story or idea behind the song, the same
  thing the [Direction box](create.md#title-and-direction) in Create asks for. Lyric re-writes are
  written from it, and it is saved into the film's brief with the song — so a direction
  you give (or sharpen) here is what **Brief** restores, and what the story is later
  drafted from. Give the direction here rather than in a *tell it how* instruction:
  the instruction steers one re-write and is then forgotten.
- **Sound** — the song's genre, tempo, mood and arrangement. When generating a fresh
  MiniMax Music 3 take, the app expands a short description into detailed **Global
  Metadata** and **Arrangement** sections, following the lyrics' section order and
  retaining your original musical direction verbatim. The expanded Sound is saved
  here for editing and reused for subsequent takes. You can also write these sections
  yourself. The Vocalist below supplies **Vocal Details** separately, so keep singer
  descriptions in that field.
- **Lead singer** — the news or catalogue character the story shows singing, cast by name
  from the film's current style. **Refresh singers** picks up newly saved catalogue
  characters without losing unsaved song edits. The choices also refresh when you open
  the Song tab or return to the browser window. Eligible catalogue characters are enabled,
  have a name and description, and belong to this style, a parent style, or the global pool.
  Picking a character fills the Vocalist
  line in from their card; *An invented performer* leaves the story to invent one
  matching the Vocalist. A song is drafted with a singer already cast — one the brief
  names, else drawn at random from the style's cast, narrowed to the sex of the Singing
  voice when one was picked at Create. Either way the film ends up with ONE performer:
  whoever the story casts is the singer in every performance shot, and dividing the story
  into scenes may not introduce a second one
  ([Casting is opt-in, by name](../characters.md#casting-is-opt-in-by-name)).
  News music videos first choose the main available news character and retain that
  film-local identity and photograph through story drafting, redrafts and scene
  division. Other news subjects remain selectable here. Without an available news
  character, the normal catalogue fallback applies.
  After changing the singer, use **Draft the story →** to write the new performer into
  the story; refreshing the choices alone does not change the story or existing scenes.
- **Vocalist** — WHO sings, in one editable line: sex, age, background, voice quality
  (e.g. *"adult male vocalist, Australian"*). Filled at draft time from the lead singer,
  or by the songwriter itself when the style has no usable cast (see
  [Singing films](../performance_films.md#singing-films-the-music-video-format)). Edit it
  and generate again to request a different singer — and the story follows: it casts a
  performer of the sex and age this line says. Vocal identity and accent remain model
  requests, not guarantees; listen to the generated take. MiniMax receives this line
  verbatim in its Vocal Details, replacing any older embedded vocalist description.
  Describing (or picking, below) a voice of the other sex
  to a catalogue lead singer drops that character, so the story invents a performer to match the
  voice rather than casting the character against it. A selected news subject keeps
  their identity when the audio voice changes; choose a different Lead singer to
  change the person shown on screen.
- **Lyrics** — sung exactly as written, section tags (`[Verse]`, `[Chorus]`, …) on their
  own lines. The app also saves a plain UTF-8 `lyrics.txt` beside `song.json` in the
  film's work folder, preserving section tags and line breaks. It updates when
  lyrics are saved or re-written, travels with duplicated scripts, and survives
  archiving and [working-file cleanup](edit-film.md#clean-up-working-files).
- The Sound and Lyrics boxes have a **Re-generate** button with a *tell it how* caret:
  re-writing the lyrics keeps the sound you have (and writes to it, in the Vocalist's
  voice), re-writing the sound describes the music for the lyrics you have. Either way
  everything is saved, unsaved edits included.
- **Singing voice** — a library voice whose casting metadata (gender, age, tone)
  *replaces* the Vocalist description at generation. This library selection describes
  the vocalist. **Generate on Suno** has its own picker for voices available in
  your Suno account. The library voice is also the target of the
  re-voicing below, which is an actual clone. The story is drafted for the voice the track
  in use was sung as: the re-voicing when there is one, else this voice, else the Vocalist.
- **Save edits** keeps your typing (**Discard edits** throws it away). The normal
  **Generate the song** / **Generate again** action always uses **MiniMax Music 3**
  on a worker. Choose **Generate on Suno** beside it for a Suno request; there is no
  default provider to configure beforehand. **Sing this as [voice]** re-voices the
  selected track with the style's **Singing voice conversion** engine — **SoulX-Singer SVC** by default,
  or **Seed-VC** selected in [Settings → Styles → Narrator & audio](settings.md#narrator-audio).
  Wait for the current re-voicing to finish before starting another for the same film,
  including one started in the finished-film editor.
  It always converts the sung original, never a previous re-voicing. Every local generation,
  imported Suno take and re-voicing is kept as a version — the one marked *In use* is the film's track and the one every operation
  works from: extending, re-generating longer and re-voicing all act on it (a
  re-voicing in use is converted from its own sung source, not from the newest take),
  and they travel with the film
  so either side of a re-voicing can be
  [put back after the render](edit-film.md#a-song-films-song) too.
- **Suno settings** — **Generate on Suno** opens a dialog with the title, current
  Sound and lyrics, requested duration, and the style's model. If one of your own
  or liked Suno Voices has the same name as the **Lead singer**, the dialog selects
  it. Otherwise it uses the style’s Suno voice, or **Model’s own vocalist** if none
  is set. You can change the voice for this request.
  If the connection expires, choose **Sign in to Suno** in the dialog and finish
  authorizing in your browser. The dialog keeps your edits and enables **Generate
  two takes** once you're connected and your settings are valid.
  If Sound exceeds 1,000 characters, the dialog prefills a shorter, editable
  version. With the model's own vocalist, the Song tab includes the vocalist
  description when space allows.
  The dialog also offers Vocal gender,
  Auto or Custom duration (15–360 seconds), Max Mode, Weirdness, Style influence,
  Variety and Exclude styles. A selected Suno Voice supplies its own vocal gender
  and unlocks Audio influence on eligible plans. Max Mode uses extra credits.
  Dialog edits apply to that request. Choosing a take brings its lyrics and Sound
  into the song.
- **Suno previews** — **Generate two takes** spends generation credits and shows
  both songs. In Suno, Spielbot files them in the **Stephen Spielbot** workspace and
  the playlist named after the film's Style. Choose **Play on Suno** to audition each take; the MCP
  service does not provide an embedded audio stream. Open **Generate on Suno** again
  after a completed batch to add another pair. The preview list follows submission
  order, oldest batch first, and keeps each pair together.
  **Use this take** imports only that song and
  selects it for the film. Downloading the chosen song also gives it a thumbs-up in Suno.
  The song then appears in the saved version strip. Importing
  can spend one download credit, separately from generation credits. Using an
  already imported take reuses its local file. Automatic music generation, including
  scoring during rendering, always uses MiniMax Music 3; it reuses a song you have
  already imported.
  You can also sign in and check your balances under **Settings → Infrastructure → Music models**.
  Set reusable model and voice defaults under **Styles → Narrator & audio**.
  If generation takes longer than the app can wait, its saved song links still
  appear as **Still generating**. Open them on Suno to check progress. **Use this
  take** waits for the selected song to finish before importing it; you do not
  need to generate and pay for another pair.
- **Deleting a version** — landing a song takes takes, and the list only grows. The **×**
  beside a version you aren't using deletes it (click it again to confirm); the file goes
  with it. The version *in use* has no × — put another one back first — and the last
  remaining version can't be deleted, because it *is* the film's song.
- **Use a song from a file** uploads a song you already have — your own recording, or a
  track this app generated for another film and you kept — and makes it the film's
  soundtrack, as it is. Whatever was playing stays in the version list, so an upload can
  be undone by putting the earlier take back. The lyrics box is *not* filled in from the
  file: write the words in yourself, since the story is drafted from them and each scene
  performs its own stretch of them. A film can also *start* from a file — see
  [The song](create.md#the-song) in Create.
- **Ending** fixes a song that stops dead, by however many seconds you type:
    - **Extend the ending** keeps the take you have — its last couple of seconds are faded
      out and that many seconds of silence padded after them. It runs on the controller,
      so it is instant, and the arrangement is untouched.
    - **Re-generate that much longer** is available for MiniMax takes. It keeps the song and gives it a real ending: the
      take in use is kept as it is — it is not sung again — and MiniMax Music 3
      continues from the same seed for only the added seconds, finishing the words it
      cut off. If that take has no seed (generated before this), it falls back to a
      fresh longer take, and the message under the button says which one you got.
      Suno continuation is not available here; its downloaded takes can still use
      **Extend the ending**.
    - Either way the previous track stays in the version list and can be put back.
- **Scenes** splits the finished song into performed takes (blank = automatic), then
  **Draft the story →** writes the story from these lyrics. The song's *current* length is
  what gets divided, so extend it before drafting the story.
- **Changing the song after the story is divided** — every scene performs a fixed stretch
  of the track the story was divided against, and a take generated, re-voiced, uploaded or
  put back *in use* afterwards may be another length. The scenes don't follow it: a
  shorter song leaves the last scenes performing a stretch that no longer exists, and a
  longer one plays on after the film ends. Both tabs show a notice naming the scenes
  affected, and a render stops on it before shooting anything rather than failing an hour
  in. The fix is the same flow as the first time — **Draft the story →** from the song in
  use and divide it (a film that already has scenes forks into a new script, keeping this
  one) — or put the take the story was divided for back in use.

Every step on this tab can also run unattended — see
[what automation makes](settings.md#what-automation-makes). With its song review gate on,
automation writes and generates the song and then leaves it here: listen, change what you
want, and **Draft the story →** picks the film back up in its queue slot. Turning that gate
off later releases the songs still waiting on it — automation drafts each story from the
track already made, so nothing is sung twice.

## Story

The prose behind the scenes, one
editable box per chapter, each labelled with how many scenes it will become.

- **Save story** keeps your edits and lets you come back later — the draft persists until
  you divide it.
- **Divide into N scenes →** hands the story to the scene divider and moves you to
  **Scenes**. Casting follows the current chapter text. Removing a character's name
  and aliases from every chapter removes them from the saved story cast; the original
  brief and earlier lead-singer selection do not add them back during division.
- **Redraft the story…** rewrites the *whole* prose story. Its *tell it how* caret takes
  the changes to make — *the singer is a man*, *set it at night*, *end on the reunion* —
  and the retelling makes exactly those changes and keeps everything else; a plain click
  is a faithful retell. The redraft is staged the way the draft was (a music video is
  still written from its lyrics, around whoever is singing it now). It asks for
  confirmation, because the current draft is replaced.
- Changing the **Length** turns that button into **Redraft to N…**, which retells the
  story at the new length (the caret still takes changes alongside).

If the script already has scenes, dividing again **forks** the edited story into a new
script — the existing scenes stay untouched. The fork carries the film's anchors with it:
a music video's song, the per-script cast (looks, portraits and voices — the re-divide
only *adds* newly identified characters, it never overwrites what you approved), and the
[Characters & Artifacts](#characters-artifacts) wall. Because the fork renumbers scenes,
any visual that was scoped to specific scenes widens to *every* scene — re-scope it on
the wall if it should stay narrow.

Scene lengths are fixed when the story is divided. If it was divided for
[chained scenes](../models.md#chained-scenes) (~23 s each on MiniMax H3) and
**Chained scenes** has since been switched off for the style, a warning appears on the
Scenes and Story views: each scene's narration would outrun the single ~15 s H3 clip it
now gets, so the picture stops while the voice carries on. **Re-divide into N scenes**
forks the story into a new script with the scenes re-planned from the style's current
settings — same runtime, more and shorter scenes — or turn Chained scenes back on.
Switching the style to LTX instead needs neither: LTX renders the long scenes in one pass.

The **AI editor verdict** card shows the critique the drafter ran on itself: *pass*,
*revise* (issues were flagged and fixed before division), or *skipped*, plus the notes.

## Characters & Artifacts

Films created from a [news idea](ideas.md#news-monitor) can include downloaded
appearance references for named people. A notice lists uncertain identity matches
and failed portrait lookups, with the reason. The app still creates each character
using its best match or a description-based fallback, and automatic portrait generation
can continue without manual review. Generated portraits are not verified likenesses.
You can edit the character or upload a replacement reference here. Acquired portraits
retain source and license details in the character description; see
[news people](../characters.md#people-from-news-ideas).

The same wall for every film, whatever the mix of scene modes. Characters are woven into
every scene image; location, wardrobe and reference images feed the acted takes, so when
no scene is acted yet a note says they wait until one switches to **Dialogue** (or a
silent beat is performed on H3) — the controls are all still there, since any scene can
switch mode at any time.

Every reference the film renders from, on one wall, with **one bar to add them all**:
character, location, wardrobe, free-form **image** (any other thing the model should
match — its description tells the model what it is), **video** (a clip whose
extracted frame feeds the slot), and **soundtrack** (an uploaded audio file). Each visual
card takes a generated image, an upload, a **pasted** image, or a **URL** — a direct file
link or a page whose `og:image` / `og:video` points at one.

The free-form kinds — image, video and soundtrack — also carry an optional **How it's
used** note that goes into the take's prompt in your own words: *"the characters copy
this dance's movements"*, *"the characters dance to this music"*. For an image or video
reference it replaces the default *match it exactly* instruction; without one, the model
is simply told to match the reference where it appears.

A **soundtrack** artifact is not a picture slot: the track is pinned into the generation
of every acted take it applies to, so the performance follows the sound and the take keeps
it as its audio — the mechanism behind
[singing films](../performance_films.md#singing-films-the-music-video-format). Its *How
it's used* note becomes a `[SOUNDTRACK]` section of those takes' prompts, telling the
performance what to do with the music it hears. Scope it
with the same *Used in* scene list as any other artifact; a music video's own song is
listed here too, since it is an input of every singing take.

Catalogue members the film uses — characters with their portraits *and voice clips*,
[assets](settings.md#assets) that feed its slots — appear at the same level, marked
*catalogue* and read-only: they are shared across films, so they edit in Settings. See
[Characters](../characters.md) for the consistency mechanism.

Each character has:

| Field | Purpose |
|---|---|
| **Name** | Used verbatim in image prompts, so the look stays keyed to it |
| **Also called** | Comma-separated aliases the narration may use |
| **Appearance** | The fixed look — drawn the same way in every scene |
| **Voice** | The cloned voice they speak with in dialogue scenes |

Each also carries a **reference look** — a portrait the image engine uses for consistency.
**Remove look** clears it; **Save to catalogue** copies the character into
[Settings → Characters](settings.md#characters) under this film's style, so that style
and the styles beneath it reuse it in future films (move it to the global pool there if
every style should have it).

## Scenes

The main event. **Every scene of the film, together, in order** — one card per scene,
whatever its mode. A narrated scene's card carries its narration and prompts; an acted
scene's card carries those *and* its full staging — cast slots, reference images, the
assembled prompt, and the rendered takes — so there is no separate acted view to keep in
sync.

### Navigating

The filmstrip at the top shows the whole film; click any thumbnail to jump to that
scene's card. Each card is headed `Scene 3 / 12` with a `~20s` chip — the rough
per-scene runtime — and a mode chip (*narration*, *acted*, *silent*, *♪ music video*).

### Restructuring

Each card's header has arrow buttons to move that scene earlier or later. **Add scene**
inserts a new one after it. The trash icon deletes it (with a confirm, and never the
last remaining scene).

Scene ids are renumbered 1..N on save, and the edit order is tracked separately, so
reordering is safe.

### The fields

Above the fields sits the **scene type** control — narration, dialogue, or silent — and
the fields below change with it. Switching the type **converts** the scene: the LLM
rewrites the content into the other shape with the same theme and feel (a narrated beat
becomes lines the characters speak, and vice versa). The version you leave is kept —
switch back and it is restored exactly as it was, no rework. This works on the Script
screen and on a film's edit screen alike. An empty scene — one just added — has nothing
to convert, so it simply changes type and waits for you to write it. In a music video the
silent option reads **♪ Music video** — same routing, honest label: those scenes perform
the song.

Below the scene type sits **"Continues the previous scene"** — tick it and the renderer
picks this shot up from the previous scene **without a cut**: acted takes literally
continue the previous take's motion (and render on the same worker, in sequence), narrated
scenes open on the previous scene's closing frame with the prompt carrying the camera move
on, and the boundary is butt-joined in assembly instead of faded. The divide step may set
it on its own where the story flows through a boundary. It is hidden on the first scene
and on singing beats (their takes hold the song's exact timeline); see
[Continued shots](../performance_films.md#continued-shots) for the mechanics.

A **narrated or silent** scene has:

| Field | Feeds |
|---|---|
| **Scene title** | Organisation only — not rendered |
| **Narration** | The TTS voice (narration-mode scenes) |
| **Image prompt** | Static first frame, using the style's image model or official MiniMax H3 Image and its selected still size (see [Settings → Image model](settings.md#image-model)) |
| **Video prompt** | LTX — motion and camera |

A **silent** scene also carries a **Duration** and an **On screen** cast. The cast matters
only for a style that [performs its silent scenes](../performance_films.md#silent-scenes-performed):
name who is in the shot and the scene is acted from their portraits instead of animated
from a still. Leave it empty and nothing changes.

When the style *does* perform them, the silent scene is written through the **acted
fields below** instead — on screen, setting, duration, action, camera, sound — because
that is what the take is built from. It is the dialogue editor minus the dialogue, and
the film gets the **Characters & Artifacts** wall like any other performance film. The
image and video prompts stay: the image still paints the frame the take opens on, and
the video prompt stands in as the setting while that field is empty.
For music scenes with no separate action beats, the authored video prompt also supplies
the take's action, so a populated setting does not cause that direction to be discarded.

Music scripts choose a concrete composition, location, outfit and action for each scene.
The artist's broad style guidance is used during writing, not appended to every shot.
Every visible recurring character must be named in **On screen**, including partial and
back views. Portraits supply identity; missing portraits must be supplied before rendering.
The song remains model conditioning on all scenes, including non-singing shots.
The scene's own image prompt accompanies the opening reference into H3 so its
specific medium also reaches the video model. The opening image takes precedence
where edits have made its appearance differ from that description.
With **No first frame**, the same scene description still reaches H3, and its
character references guide the visual medium for the cast and surroundings.
Portrait-only H3 takes can still drift towards photography despite this guidance.

Every field label has a regenerate button that rewrites just that field with the LLM,
optionally with a free-text instruction. Edits save when you leave the field.

A **dialogue** scene is [acted on camera](../performance_films.md), so it is written
through different fields — and each is stated once, in its proper place:

| Field | Feeds |
|---|---|
| **On screen** | Who appears, in order — the first is `<Picture 1>`, the second `<Picture 2>` (their portraits are the references; keep it to two) |
| **Setting** | The scenery the model builds — and the prompt behind the optional first frame |
| **Dialogue** | The lines, each with a speaker and a delivery note, acted in that character's own voice |
| **Action** | Timed beats — each reaches the model as a `[2s-6s]` window |
| **Camera / Sound** | One continuous shot; diegetic sound only |

The **video prompt is read-only**: it is assembled from those fields (never write the same
thing twice), with a legend above it saying which reference each `<Picture N>` number is.
**Edit prompt** pins hand-written text instead — the fields stop rebuilding it until you
**Rebuild from the fields**. **Rewrite scene** rewrites the whole take with the LLM
(dialogue, action, setting — same theme, optionally steered). It also refreshes the
opening-image and motion descriptions to match the rewritten scene, without
regenerating the existing first image or video. It keeps whoever is **On screen**
unless you ask otherwise, and can only cast people the film already
has — name a catalogue character in the instruction to bring them in
(see [casting is opt-in, by name](../characters.md#casting-is-opt-in-by-name)). An acted scene's
**first frame is optional**: painted from the setting with the cast anchored to their
portraits, it rides as the take's opening-composition reference and keeps the visible
outfit consistent throughout the take. Portraits then control face, hair and build only;
an assigned wardrobe cannot replace clothes already visible in the opening image. To
change those clothes, update the image before shooting the scene.
**Remove first frame** drops it again. That removal is permanent for the scene: it
ticks **No first frame**, so no later render paints one back. Re-generating the
image, or picking a kept version from the strip, clears it.

**Recreate scene** writes a fresh scene concept and opening-image prompt, generates
a new first frame, then shoots a new video automatically. The adjacent instruction
menu lets you describe what should replace the old scene. It follows the same cast
rules, keeps a music-video beat's song segment and timing, and skips the image when
**No first frame** is on. It turns off **Continues the previous scene** so the replacement
starts an independent shot. Old images and video takes remain available in their
version strips; use **Reassemble film** to update the finished film.

Known characters used to generate a first frame are attached to **On screen**
automatically, including when you select an image from its history. Older ComfyUI PNGs
that retain their portrait-reference metadata are supported too. This uses the image's
saved identity information, not face recognition: add the cast yourself for an arbitrary
uploaded image without that information. Artist names in the visual style do not add
characters to a scene.

**H3 face repair** controls the face pass on this scene’s next render. Leave it
on **Style default** or choose **Off**, **Automatic (small faces)**, or **On**.
Attach the intended character or name them in the visual prompt so the renderer
has their portrait. See [H3 face repair](edit-film.md#h3-face-repair).

### Acted staging

A scene that renders as an acted take carries its full staging on the same card, below
the fields, resolved by the very function the renderer uses: the portrait that IS
`<Picture 1>`, the voice clip that IS `<Audio 1>` (look and voice editable in place),
the location / wardrobe / continuity reference thumbnails, a music-video beat's pinned
soundtrack slice, and — once the scene has been shot — the rendered take with its
**Takes** strip (every re-shoot is kept — click one to use it) and **Shoot this scene
again**. The filmstrip card at the top offers **Reassemble film** once takes have
changed.

**Sung in this shot** (music-video beats): the lyric phrases this take mouths sit under
the soundtrack slice as an editable field — one row per phrase, with when each is heard
in seconds into the clip — alongside a summary of when any voice is heard at all. A
phrase the scene seam cuts through is already truncated to the words this window
holds (opening on "you" of "I love you" shows "you" from 0s). The prompt's song
section and its "a voice sings only from…" window are assembled from these rows, and
the burned captions follow the times, so trimming a line a scene was never meant to
sing (or nudging when one lands) is a field edit here, not a hand edit that pins the
whole prompt. Deleting every row marks the shot instrumental: the song still plays
over it, but the prompt asks nobody to sing.

**Every take the film shoots on the reference engine** stages this way, so a
[performed silent scene](../performance_films.md#silent-scenes-performed) carries the
same staging — marked *silent*, with no dialogue editor: it is shot the same way and its
prompt is read the same way. **Rewrite scene** rewrites its action, setting, camera,
image prompt and motion description together, and leaves it silent. **Recreate scene** is also available for these silent and
music-video takes. A music-video beat's card leads its rewrite chips with
**"Nobody sings in this shot"** — the rewrite then marks the scene non-performing, so the
song still plays over it but the cast stops miming (see
[singing films](../performance_films.md#singing-films-the-music-video-format)).

!!! note "Spoken text"
    A scene can have narration text that differs from what the voice reads — useful for
    pronunciation or pacing (`[pause:1.5]` inserts real silence). The split is made on the
    film's [edit screen](edit-film.md); here it shows as a note with an **Unsplit** link.

### First frame

The scene's still, generated on demand:

- **Regenerate image** — repaint it, optionally with an instruction
- **Edit image** — mask a region and describe the fix (masked img2img inpaint)
- **Remove first frame** / **No first frame** — two ways to set one thing: this scene
  opens on its references alone. The switch also works on a scene that has no image
  yet, and an image left on file stays out of the take while it is on. Only acted,
  silent and sung scenes offer it — a narrated scene's image *is* its frame zero.
- The **version strip** keeps every take; click one to make it the frame that renders
- Click the image for a full-size lightbox. **←** / **→** step between scenes and take the
  editor with them — close on a frame you dislike and you are already on its scene, no
  hunting through the filmstrip. **↑** / **↓** flip through that scene's kept versions
  (browsing only; the version strip still chooses which one renders)

### All scenes

The filmstrip at the top of the view, with **Regenerate all** to repaint every frame —
and a line saying how many of the scenes render as acted takes, on which engine.

## Restyle

**Restyle**, in the Scenes view header, changes a script's visual style in place and keeps
everything else — story, narration, scenes, cast. Pick a **Style** (its visual-style
sentence fills in and is locked, as on [Create](create.md)) or **No style** to write the
look yourself, choose whether to **repaint the cast's looks**, and click **Restyle**.

The old style sentence is stripped from the head of every scene's image prompt and the new
one put in its place; acted scenes get their H3 prompt re-assembled under the new style
(a hand-edited prompt is left as written). For music scenes, the writer instead
rewrites the image's medium, palette and lighting into a concise shot description,
preserving its subjects, location, outfit and composition. The scene previews, cover and — if ticked — cast
portraits painted in the old style are retired (kept in their version strips), so the
missing previews are painted in the new look straight away and the render uses them. The
script's brief and queue entry move to the new style too, so approving it renders with
that style's narrator, engines and mix. Restyling also moves the project into the new
style's [library folder](films.md#where-the-files-are).

A film that has already rendered is restyled into a *copy* from the film editor's
[Restyle this film](edit-film.md#restyle-this-film) card, so the original stays intact.

## The critic

In the Scenes view header: pick **1, 2, 3, 5 passes** or **Until stable**, then
**Run critic**. An LLM editor reads the whole script for consistency, repetition, and
engagement, and may rewrite, delete, add, or reorder scenes. Its verdict appears above the
scenes when it finishes.

If an OpenAI critic pass fails, the message above the scenes includes the API's
explanation (for example, an unsupported parameter). A failed request does not
apply edits from that pass.

The script critic is disabled for **Music video** scripts, both manually and in
automation, to preserve each scene's timing against the song. The separate song
critic can still review lyrics before the song is generated.

Automation can run the critic on other auto-written scripts — see
[Settings → Automation](settings.md#automation).

## Script history

Every critic pass and restore point is a snapshot, listed with its label, timestamp, and
scene count. Pick one and **Restore** to roll back.

## Cover

The last view, because it is about publishing rather than the film — everything that
isn't a scene:

- **Title** — max 100 characters, with a regenerate button and *Shorter / Punchier /
  More literal* style chips
- **Resolution** — changing it here re-targets the render
- **Regenerate all scene images** — repaint every first frame the render will
  actually use. Sung and silent scenes are included: those takes open on a painted
  frame, so this is where you curate it. Scenes set to **No first frame**, and acted
  scenes already carrying a hand-picked location reference, are left alone — the
  button says which when it paints nothing. Re-generating one scene's image
  overrides a location reference deliberately.
- **YouTube description** — written automatically when the script was generated;
  **Generate** rewrites it
- **Cover image** — the thumbnail, with **Edit cover** for a masked inpaint.
  Song covers use cast and setting with the saved character appearance; conflicting
  outfits in old scene image prompts are ignored, so restoring the canonical outfit
  does not require a rewrite instruction.
  **Re-generate** rerolls the artwork; its *tell it how* caret accepts a direction
  such as "Amelia is wearing a yellow raincoat". Press the
  **Re-generate** button inside that popover to apply it. The instruction takes
  priority over conflicting scene imagery, character descriptions and portrait
  clothing while the portrait still guides character identity. See
  [Edit film → Cover image](edit-film.md#cover-image) for cover versions and editing.

The page header carries **Save** and **Delete** here, alongside the **Brief** button that
is on every view.

## Approving

**2. Approve → queue** sends the script to the [Queue](queue.md) ready to render.
Its files stay under `~/videos/scripts/`, grouped by the script's style, until the first render starts.

If you got here from a queued request, the button reads **2. Save to queue slot** instead —
it keeps that item's position and lets it render straight from this script.
