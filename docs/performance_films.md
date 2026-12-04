# Acted Scenes & Performance Films

An **acted scene** is one where the characters speak on screen: **MiniMax H3 Ref2VA
generates the picture and the speech in a single pass** from the characters' portraits.
There is no first frame, no TTS step, and nothing is lip-synced onto a still — the
performance and the voice are made together.

A **performance film** is a film made entirely of them: no narrator, no music. But acted
scenes are not confined to that — a *Mixed* film puts them alongside narrated and silent
scenes, and each scene takes the path its mode asks for.

| | Narrated scene | Acted scene |
|---|---|---|
| Script | image + video prompts + narration | cast, timed beats, quoted dialogue, soundscape |
| First frame | image engine (FLUX) | none |
| Video | LTX 2.5 or H3 I2V | **H3 Ref2VA** from character portraits |
| Voice | TTS (OpenF5 / Chatterbox) | generated with the picture, cast from the voice library |
| Length | the narration audio | what the dialogue needs, ~10 s |

## Turning it on

Choose the **Dialogue** format in [Create](manual/create.md) for a film that is acted all
the way through, **Mixed** to let the writer place acted scenes among narrated and silent
ones, or **Silent** for a film told in pictures where a spoken line is the exception. A
single scene can also be switched to *dialogue* in the
[Script editor](manual/script.md) — any scene with dialogue lines is acted, wherever it sits.

Whichever format you pick, the **direction box outranks its balance**: ask for "mostly
silent scenes, one exchange near the end" and the division follows that rather than the
format's own default mix.

The script is written story-first either way: the prose story is drafted with no scene or
clip-length constraints — whatever the film's size, the draft only learns that its
characters will speak on camera — and the division into scenes is what stages it as
performance, applying the per-clip budgets. Instructions in the topic aimed at the
narrator (say, asking the narrator to introduce themselves) survive that staging: they
stay narration scenes rather than being dropped or handed to a character, and a *Mixed*
film is required to genuinely mix acted and narrated scenes throughout. The video model
is picked per style (Settings → a style → **Video models → Acted (dialogue) scenes**; see
below).

A scene written as dialogue in a mixed script only carries its lines — the cast comes from
who speaks, the length from what they say, and the setting from the scene's own video
prompt.

### Silent scenes, performed

A **silent** scene is a visual beat with no voice-over. By default it is animated from a
first-frame still by the style's I2V engine, like a narrated scene without the narration.
Turn on **Settings → a style → Video models → Silent scenes — act them on H3 too**
(`h3_silent_scenes`) and it is *performed* instead: one H3 Ref2VA take carrying its own
ambience and saying nothing — the same path the acted scenes take, so the silent beat and
the takes around it read as one production rather than two.

**The toggle alone decides**, so every silent scene in the style is shot the same way.
What the take is built from depends on what the scene has:

- **The scene's first frame.** Ref2VA has no literal first-frame input, but the scene's own
  image rides as a reference that defines the opening composition — *begin the take looking
  like this picture*, including the outfit each person keeps throughout the take.
  So the image prompt still composes the shot, exactly as it did on the
  I2V path. The Create screen's preview is used when one exists; otherwise the frame is
  generated at render time, on the same worker, right before the take (anyone the frame
  names is anchored to their character reference portrait, so the painted opening shows the
  same face the take does) — **unless a location reference applies to the scene**: the location is the place, chosen by hand, and a frame
  outranks it, so no frame is invented over it — and **unless the scene is set to take
  no first frame**, which is the explicit way to say the take opens on its references
  alone (see below).
- **Portraits, when anyone is on screen.** The writer names a **cast** on each silent scene
  (at most two, from the same characters), alongside the setting, camera and soundscape a
  dialogue scene gets, and those portraits join the frame as references — which is what
  keeps a face consistent between a silent beat and the acted scene beside it. A scene with
  nobody in it simply opens on its frame.
- **The film's locations, wardrobe and reference stills.** A performed silent take is fed
  the same reference wall as a dialogue take, so those films get the **Characters &
  Artifacts** tab even when nobody in them ever speaks.

Because the take is built from those fields, the [Script editor](manual/script.md) and a
film's edit screen write a silent scene through the **acted setup** whenever the style
performs it — on screen, setting, duration, action beats, camera and sound, the dialogue
editor minus the dialogue — rather than a bare duration. The image and video prompts stay
beside it: the image paints the frame the take opens on, and the video prompt stands in as
the setting while that field is empty. Below them sits the **Acted prompt** — the
assembled H3 text, exactly as a dialogue scene shows it, editable as a pinned override.

A performed silent scene also carries the same staging a spoken take gets — numbered
reference slots, the prompt, the rendered take and its re-shoots — marked *silent* and
without the dialogue editor. In both the Script editor and a film's edit screen it sits
on the scene's own card, in order beside every other kind of scene.

Nothing else about the scene changes: it is still silent by contract. The prompt says so
outright, and the same gate that watches an establishing wide transcribes the take and
retakes (then mutes) it if the model babbles into the silence.

**Length.** A performed silent beat runs 5–12 s, H3's single-clip window — an authored
20 s is held back to 12. With **Chained scenes** on it stretches to ~23 s (the writer is
asked for ~19), shot as two clips joined by Motion Context: the take's own beats are split
across the clips by their timings rather than all landing in the first, so the second clip
has something to do besides hold the frame. A silent scene that already fits one clip stays
one clip either way, rather than paying the join's overhead for nothing.

!!! note "It costs an acted scene, not an I2V clip"
    A performed silent beat renders in ~6 minutes per 10 s on a GB10, against roughly a
    minute for the LTX clip it replaces.

### Singing films (the Music-video format)

The **Music video** format in [Create](manual/create.md#format) makes the film a song.
The script critic is disabled for this format, including automatic passes, so it cannot
delete or reorder scenes and break their timing against the song. The lyrics-only song
critic remains available before song generation.

The pipeline handles the song and its visuals together:

- **Performance shares the screen with the visual story.** Drafting and scene division
  interweave the lead's singing with non-singing action and artist-free imagery,
  including during sung passages. The style's **Extra script instructions** and the
  film's directions set the balance; the planner does not require the lead in most
  scenes. Images may express the song's emotion and associations without literally
  illustrating every lyric. The approved song and lyrics stay unchanged.

- **The story becomes lyrics.** After you approve the prose draft, the divide step also
  writes the film's **song** (`song.json` in the work dir): tagged lyrics —
  `[Verse]`/`[Chorus]`/`[Bridge]` — telling the story's arc in singable lines, plus a
  music **caption** (genre, tempo, mood, arrangement) that becomes the film's music
  description. The music engines sing lyrics natively; the caption reads best structured,
  and for song films it must *not* say "instrumental".
  The lyrics are also saved as UTF-8 `lyrics.txt` beside `song.json`, with section
  tags and line breaks preserved. Saving or re-writing the lyrics updates this
  text copy; archiving and working-file cleanup retain it.
- **One lead singer fronts it.** News music videos prepare the film's news characters
  first and cast the main available subject ahead of the style's recurring performers.
  The selected news identity and portrait persist through the song, story, redrafts
  and scene division. If none is available, the usual catalogue fallback applies.
  Before an ordinary song is written, a **lead singer is cast
  from the style's [character catalogue](characters.md)** — a character the brief names
  wins, otherwise one is drawn at random so a channel's videos rotate through its cast —
  and their identity (sex, age, **background** — the character card's fields, plus their
  library voice's tone and accent) becomes the song's **vocalist** line, stored in
  `song.json` and shown as the Song tab's editable **Vocalist** field. That one line is enforced everywhere it matters: it is appended to the
  caption when the track is sung, so the voice on the track matches; the lyrics are
  written in that singer's voice; and the story and divide prompts cast that character
  by name as the one performer in every singing scene, so the person shown singing is
  the person heard. A style with no usable catalogue character still gets a vocalist —
  the songwriter defines one (sex, age, background, voice quality) and the story invents
  a matching performer. The cast follows the voice: a **Singing voice** picked at Create
  narrows the draw to characters of its sex, and the story (draft, redraft and divide
  alike) is written for whoever the track in use is sung as — the re-voicing, else the
  singing voice, else the Vocalist line. Change the Vocalist (or the voice) to the other
  sex and a catalogue character cast at draft time is dropped rather than cast against the voice.
  A selected news subject keeps their identity when the audio voice changes;
  the Song tab's **Lead singer** picker swaps in another character explicitly.
  Existing characters keep their **canonical outfit and colours** from their saved
  description and portrait unless your directions or an assigned wardrobe explicitly
  request a change. A newly invented performer gets one consistent outfit.
  Song covers use the scenes' cast and setting together with the saved character
  appearance, rather than copying conflicting outfits from legacy image prompts.
- **The cast performs it.** Every scene is staged as a **performed silent take** —
  the same H3 Ref2VA path as [silent scenes, performed](#silent-scenes-performed),
  no style toggle needed — stamped `singing` in its metadata to carry the soundtrack.
  On-screen singing scenes are prompted for a visible performance (mouth moving with
  the words, moving with the beat) instead of the silent film's closed mouth, and the
  take ships carrying **its own slice of the song**: the model's a-cappella audio is replaced by the exact stretch of
  the real track the scene was generated against, so a clip played on its own — on the
  render wall, in the film editor — shows the performance against the music it is meant
  to follow, which is the only way to see whether the mouth lands on the words. That
  audio is never mixed into the film (voice and ambient are pinned to 0 %, below), so
  nothing doubles. The speech gate stands down for these takes — singing is what was
  asked for. Initial scene division preserves `performs: false` for non-singing acting
  and person-free imagery: the song still plays over those shots, but nobody mimes it.
  An existing beat can also be told **not** to sing: **Rewrite scene** with the
  "Nobody sings in this shot" chip (or any instruction to that effect) marks the scene
  as non-performing — the song still plays over it, but the cast listens and moves with
  the music instead of miming.
  **Every song scene keeps its song segment as model conditioning**, including dancing,
  non-singing acting and empty-location shots, so movement can follow the rhythm.
- **The script chooses the shot.** Broad artist/style guidance goes to the writer,
  who commits to a concise first-frame description and concrete actions. It is not
  repeated inside each music-shot prompt. On regeneration, known legacy style prefixes
  are removed from the image prompt. The opening frame anchors the location, lighting
  and outfit throughout the take; the video model receives the chosen setting and
  actions, not the artist profile's alternative locations or appearance descriptions.
- **A shot with nobody in it stays empty.** A song film's story usually includes scenes
  written with no one in frame — an empty street, a sky, a diagram. Those are rendered as
  **scenery**: the song still plays over them, but nothing is asked to mime it. Asking for
  a performer in a shot with no cast and only a landscape reference made the model invent
  one, differently in each such scene, and where the reference was a diagram rather than a
  place it abandoned the art style to fit a singer in.
- **The song is the soundtrack.** Music is forced on and mixed at **full volume** over the
  whole film (a song film with the 18 % bed gain would be a near-silent music video), and
  it is the *whole* mix: voice and ambient levels are pinned to **0 %**, at render and at
  every later re-mix, so a stray spoken beat or a soundscape can never bleed in under the
  track. The film editor offers a music video one level — Music — for that reason. Its
  *Sing it again* uses MiniMax Music 3 to re-sing the same lyrics; edit the caption there to
  change the sound. The script's [Song tab](manual/script.md#song) edits — or re-writes
  with the LLM — both the words and the sound.

**When it stops dead.** The local engines fill the seconds they are asked for, so a
song can end mid-bar or mid-word. The Song tab's **Ending** control cures either fault:
*Extend the ending* fades the take's last seconds out into a tail of silence (ffmpeg on
the controller — the approved arrangement is kept and the extended track becomes the
film's, so the scene division divides the longer length), while *Re-generate that much
longer* continues the take in use: MiniMax Music 3 re-runs the same seed at the longer
length so the extra seconds finish the words it cut off, and the take you heard is
kept as it is (not sung again). A take with no saved seed falls back to a fresh longer
take — the Song tab says which happened. Both keep the previous track as a version.
Suno can choose the length automatically or use a custom duration of 15–360 seconds.
The imported track's actual length becomes the film's song duration.
Suno continuation is not available in Spielbot; **Extend the ending** still works on
the downloaded take.

**Whose voice sings?** The library **Singing voice** selection *describes* the vocalist
at generation time (below). The **Generate on Suno** dialog has a **Suno singing voice**
picker for your own and liked voices in the connected Suno account. It selects a
voice with the same name as the **Lead singer** when available. You can change
the selection for each request. Create voices in Suno itself. The
song panel's **"Sing this as [voice]"** step clones the voice's timbre into the existing
performance. **SoulX-Singer SVC** is the default; choose **Seed-VC** under
[Settings → Styles → Narrator & audio → Singing voice conversion](manual/settings.md#narrator-audio)
for a different conversion engine. Both preserve the source melody, timing and lyrics,
using a short reference clip from the selected library voice. This is voice conversion;
the separate SoulX-Singer SVS model is not part of this workflow.

`make install` installs both engines and the shared Demucs separation tools. The
controller separates the vocal stem, sends it to an available
[GPU worker](cluster.md#song-re-voicing-rides-along-in-the-comfyui-container), and
mixes the converted vocals over the original backing. Vocal level matching preserves
the original balance; the complete mix is attenuated together when needed to keep
its peak at or below −1 dB without clipping. If no worker can run it, the
controller uses the same engine locally; CPU execution is slower. It never silently
switches engines. SoulX-Singer code and weights are Apache-2.0; Seed-VC code remains
GPL-3.0 (see [licensing](tts_licensing.md#singing-voice-conversion)).
The converted track replaces
`background_music.wav` — the film, and every pinned per-scene segment, then sings in
that voice.

**Both sides are kept.** The sung original and every re-voicing live on as music
versions (`music_history/` in the work dir, and they travel with a story re-divide), so
either can be put back with one click — from the Song tab before the render, or from the
finished film's [edit screen](manual/edit-film.md#a-song-films-song), which also *does*
the re-voicing and re-mixes the final with whichever version you pick. A re-voicing
always converts the sung original rather than the last conversion, so a second voice is a
clone of the engine's vocals and not of the first clone. After the render only the
soundtrack changes — the takes were shot against the original song, and the slice each
one carries is that original too. Nothing is
pruned, but a version you aren't using can be **deleted** from the Song tab — the list is
otherwise every take it took to land the song. The one in use can't be (put another back
first), and neither can the last one left: it *is* the film's song.

**The song needn't be generated at all.** Create's [I have the song](manual/create.md#the-song)
starts a music video from an audio file instead — your own recording, or a track this app
sang for another film — and the Song tab's **Use a song from a file** swaps one into an
existing film. The upload is re-encoded to `background_music.wav` and kept as a music
version like any generation, so the take it replaced can be put back, and it can be
re-voiced from there just the same. Everything downstream is unchanged: the uploaded
track's real length is what the scenes are divided out of, and each take gets its stretch
of it pinned in. The lyrics are the one thing nothing can supply — type them into the Song
tab, because the story is drafted from them and the scenes perform them.

At generation time the vocalist is *described*, in this order: an explicitly chosen
**Singing voice**'s casting metadata wins; else the **vocalist line cast at draft time**
(the lead singer's sex/age/background, e.g. *"young female vocalist, Brazilian, warm
smoky voice, light Portuguese accent"*); films predating both fall back to describing the
lead performer's cast library voice. MiniMax Music 3 receives the description verbatim
in a **Vocal Details** section. Before a fresh take, a short Sound brief is expanded into
detailed **Global Metadata** and a section-by-section **Arrangement**, preserving the
original musical constraints. That expanded Sound stays editable in the Song tab and
is reused for later takes; continuing an existing take retains its conditioning. The
finished-film editor's **Sing it again** also expands short MiniMax song descriptions.
Vocal gender, identity and accent are requests to the model, so the result needs a
listening check; prompt formatting
does not guarantee an accent. The singer on screen and the voice on the track are
matched by description, not by cloning.
Lip movement is a performance, not a phoneme-accurate sync — exactly like a real music
video shot without playback.

**Generate** in the Song tab uses MiniMax Music 3, as does **Sing it again** in the
film editor. Music 3 caps a track at ~6 minutes — a longer film loops the song,
restart audible, so keep song films short.

**Suno** uses your account and requires no music weights or GPU worker. Open
**Generate on Suno** in the Song tab or film editor to sign in if prompted,
choose a voice and configure that request.
The dialog prefills a shorter, editable Sound for prompts over 1,000 characters.
The style supplies the default model and the fallback voice when there is no
lead-singer match. **Generate two takes**
files both songs in Suno's **Stephen Spielbot** workspace and the film's Style playlist.
Repeat after a batch completes to add two more previews. Spielbot lists batches
in submission order, oldest first.
**Play on Suno** opens each song to listen. **Use this take** downloads and gives
your chosen song a thumbs-up in Suno. Automatic music generation,
including scoring during rendering, always uses MiniMax Music 3; it reuses an
already imported song. Suno creates two songs per request. Generation credits and download
entitlements are separate: importing a chosen take may spend one download credit.
Usage rights depend on Suno's terms and the track's generation plan;
see [Music engines](models.md#music-engines-per-style).

!!! note "It is still one song under many takes"
    H3 cannot lip-sync to an external track (it writes picture and audio together), so a
    music video is the honest shape of a "singing character": the film's real vocals come
    from the music engine, and the takes perform them.

**Unattended.** A style's [**Default format**](manual/settings.md#script-content) (Styles
tab) seeds the Create screen and is what automation writes when there is no Create screen
to ask. Choosing `Music video` unfolds the song steps under
[Settings → Automation](manual/settings.md#what-automation-makes): write and generate the
song, QC the lyrics, re-voice the track, and a gate that parks the song for you to hear
before anything is built on it.
All of it is set globally or [per style](manual/settings.md#scope-global-then-per-style),
so one channel can be a music-video channel while the rest stay narrated.

The order is the reason those exist rather than one blanket toggle. A music video's scene
windows are timed against the **real** track and each take has its stretch of it pinned
in, so the song has to be finished *before* the story is divided — exactly what the Song
tab enforces by hand. Left to the render, the music task runs alongside the video tasks:
the takes are shot with nothing to sing to and the windows are timed against an estimate.

**The lyrics are placed where the singing is.** Once the track exists, the divide step
*measures* it — on the separated **vocal stem** when demucs is installed (it comes with
`make install`, and the
first divide against a track separates and caches the stem): on a stem, an intro, a solo
and an outro are real silence, so the measurement stays exact however loud the
arrangement is — a distorted-guitar intro used to read as singing on the mix-level
measurement, and the lead mouthed a verse over it. The lyric lines are
then paced through the **singing** rather than through the running time, and each scene
is told two things — the words its own slice actually contains, and when inside its clip
a voice is heard. A lyric line that the seam cuts through is truncated to the words
that fall in the window (a take that opens on the last word of "I love you" is told
"you" from 0s, not the whole line); phrase start/end stay the unit the prompt and
captions use, with word timestamps only deciding the split. That second part is what
keeps a mouth shut over an intro: a song opening with a 7.5-second instrumental used
to have the lead mouthing a verse to silence while the whole film ran a scene ahead
of its own song. A track with no bare-instrumental
stretch is treated as sung end to end, and if the measurement cannot be made the older
proportional split is used unchanged. Without demucs, the coarser mix-level split stands:
it finds intros and breaks on tracks whose bed is quieter than the voice, but cannot
tell a loud instrumental solo from a sung line, since both are simply loud.

Level alone still over-reads a little: separation leaves enough of the arrangement on the
stem for an instrumental intro or outro to clear the bar, and the scene that lands on one
is told a voice sings over it while the lyric sheet has no words to give it — the cast
mimes a guitar. When the lyric sheet is aligned (below), every measured stretch is held
to the words actually transcribed inside it. Held notes and breaths inside a stretch
still count as singing, and any stretch about to be discarded is transcribed **on its
own** first — a wordless "ooh-ooh" intro comes back empty beside the verses and as 130
"oh"s when handed over alone, so it keeps its mouths moving, while a fingerpicked intro
stays empty either way and loses them.

**And they stay editable, per scene.** Each singing scene's card (Script screen and film
editor alike) shows **Sung in this shot** beside its soundtrack slice: the lines its
window carries, with when each is heard in the clip's own seconds, plus the measured
voice-is-heard summary. They are fields, not prose — edit a line's words, retime it, drop
it or add one, and the prompt is re-assembled around the change (editing the times also
rewrites the scene's measured vocal window to match, and the caption cues are dated off
them). Deleting every line marks the shot instrumental — the song plays on, nobody is
asked to sing. This is the fix for a shot the measurement over-fed: when the prompt asks
for more singing than the slice really carries, trim it here instead of hand-editing the
prompt, which would pin it and stop every later field edit from reaching it.

**Each line's time can be measured, not estimated** — the *Align lyrics to the sung
track* option ([Settings → Music](manual/settings.md), `song_align_lyrics`, on by
default). Level measurement knows *where* singing is but never *which* line is being
sung, so line times are otherwise estimated by pacing the lines evenly through the
singing — close, but a line can smear across a phrase gap into the neighbouring scene.
With the option on, the divide transcribes the vocal stem with word timestamps
(faster-whisper, included in `make install` beside demucs) and
matches the transcript against the lyric sheet it already knows. Matching maximises
the number of words matched in order across the whole song, rather than choosing the
longest repeated phrase first: an imperfect first chorus must not jump to a cleaner
final chorus and lose the intervening verses. A garbled word interpolates from its
neighbours, and words "heard" outside the measured singing
are discarded as hallucinations. Scenes then name and cut on the words actually sung
under them. The transcription is pinned to a deterministic decode, so the same track
always times the same way — whisper's default sampling fallback fires constantly on a
sung stem and made the transcript differ run to run, once dropping a song's first 30
seconds outright. When fewer than half the lyric words match — or whisper is not installed —
the paced estimate is used instead. The model
(whisper *small*, multilingual) downloads on the first alignment; the divide's "Timing
the song's lyrics" step covers it in Activity.

**Finished films can be realigned without changing their cuts.** On the film editor's
Film tab, [**Realign lyrics to song**](manual/edit-film.md#realign-lyrics-to-song) measures
the current track and replaces each shot's lyric assignments, timings and caption cues
inside its saved song window. It also replaces manual lyric timing edits. The result
lists unmatched lines that need a listening check; an overall match below half the
lyric words fails without applying estimates. Existing clips and pinned prompts stay
as they are, so review the new assignments, rebuild any pinned prompt from its fields,
and re-shoot the performances that need correcting. Burned captions need reapplying.

**The scenes cut between sentences.** The same lyric timeline decides *where* one take
ends and the next begins. Rather than dividing the track into mathematically equal
windows — which lands cuts mid-line as often as not — each seam snaps to the nearest gap
between lyric lines, so every take carries whole sung lines. The middle of a measured
instrumental break is preferred even over a somewhat nearer line gap: cutting silence is
exact, while the line gaps are estimates. The takes bend around the planned
length to do it, within bounds: no take shrinks below the 5-second acted minimum or
grows past the 12-second single-clip cap, and a seam with no line boundary in reach
falls back to the even grid — takes planned right at the 5-second floor have no slack
and keep the grid exactly. When the lyric lines were whisper-aligned (above), the seams
cut between *measured* lines; when the alignment is off or fell back to the paced
estimate, a cut can still graze a word if the delivery is very uneven. A seam that
still lands inside a line no longer hands the whole line to both takes: each side
keeps only the words whose sung midpoint falls in its window. Cuts that land in
instrumental breaks are exact either way.

**Every cut lands on a frame.** The seams are then snapped forward to the film's 24 fps
grid, so each window is a whole number of frames. A window that is not cannot be trimmed
to exactly — the trim keeps the frame straddling its end, and that spare fraction is
never given back, so it adds up scene by scene until the picture is visibly behind the
song it was shot against. Shipped films drifted up to 0.44 s by their last shot. On the
grid the takes stay sample-aligned with the track from the first frame to the last, and
the film ends a fraction of a frame inside the song rather than running past it.

## What you need first

**Characters with portraits.** The portraits *are* the conditioning: each cast member's
reference image becomes a `<Picture N>` reference for the scenes they appear in. A scene
with any cast member missing a portrait fails rather than inventing a look, even if
other portraits or an opening frame are available — see
[characters](characters.md) for the catalogue and the per-script cast.

An acted story casts **its own** characters: the style's catalogue is only offered as
speakers when the brief names one of them (topic, title, or the style's extra
instructions — see [casting is opt-in](characters.md#casting-is-opt-in-by-name)).
Otherwise the writer invents the cast, and the portraits are generated for those
per-script characters.

**Voices.** Each character's cast voice (assigned automatically at script creation, from
the same library the narrator uses) is passed as an `<Audio N>` reference so the character
sounds the same in every scene. A character with no voice still speaks — the model simply
invents one, and it will drift between scenes.

## The script

The LLM writes a different shape (`pipeline/performance.py`): per scene a `setting`, the
`cast` present, `beats` with timings, `lines` of `{speaker, delivery, text}`, a `camera`
line, and a diegetic `soundscape`. `build_h3_prompt` assembles those into the six-block
prompt the model responds to — reference roles, style, timed beats with the dialogue
quoted verbatim, camera, audio, then a refusal list.

The assembly is deterministic rather than LLM prose, because two of those blocks are not
optional: every reference must be given an explicit job or the model blends them, and the
"do not add subtitles" refusals must be present on every scene or H3 burns subtitles into
the picture.

The assembled prompt is stored in each scene's **video prompt**, so the
[Script editor](manual/script.md) shows and edits exactly what the model receives. The
structured fields stay in the scene metadata, and the renderer rebuilds the prompt from
them so the reference numbering always matches the references actually wired up.

Keep spoken lines short: roughly 2.5 words per second of clip, so about 25 words in a
10-second scene. Over that and the model cuts the line off.

## Editing an acted scene

An acted scene is written through its fields — who is **on screen** (Picture 1, Picture 2…),
the **setting**, the **dialogue** with per-line delivery, timed **action** beats, **camera**
and **sound** — in the [Script editor](manual/script.md) like any other scene. The *Acted
scenes* view adds the resolved references: the portrait that IS `<Picture 1>`, the voice
clip that IS `<Audio 1>`.

**A first frame, optionally.** An acted scene can carry a first-frame image like a
narrated one: on the Script screen its card paints the image from the scene's *setting*
with the cast anchored to their portraits (or use Edit image / upload). Ref2VA has no
literal first-frame input — the image rides as the take's **opening-composition
reference**: a `<Picture N>` whose authority is the space, light, framing and where
everyone stands, plus the clothes visible on each person throughout the take. Portraits
define face, hair and build only when an opening frame is present; their clothing cannot
replace its outfit mid-scene. The opening also governs the visual medium, rendering
style, colours and textures for the whole take: illustrated or animated people and
environments are prompted to retain that treatment as they move. This also applies to
music-video scenes, including shots with no cast; broad artist guidance stays out of
their render prompts. The scene's own image prompt supplies the specific opening
description and medium, with the actual image taking precedence where they differ.
Faces and voices stay bound to their own references. When a scene
has one, it supersedes the location asset for that scene (the frame IS the place,
photographed), keeping the reference budget tight — measured, three picture references
hold; more and the weakest starts dropping.

Re-shooting a silent or music-video scene keeps its saved duration. A five-second
scene stays a five-second generation instead of falling back to a ten-second take.

The source of that still is selected under **Settings → Styles → Image model →
Scene first frames**: the image engine by default, or official **MiniMax H3 Image**
for a directly generated still. H3 Image can save the film's video size or a larger
4K still without changing video resolution. This applies to
silent, sung and opted-in dialogue openings alike; it does not change which
scenes receive a frame. See [Settings → Image model](manual/settings.md#image-model).

Which acted scenes open on a painted frame follows one rule, asked by the renderer and
both editors alike (`performance.takes_first_frame`):

- A **silent or sung** take opens on a painted frame — with no dialogue driving it, the
  image is what carries the shot. **Regenerate all scene images** paints these, so a
  music video is curated on the Script screen like any other film; a scene still without
  one at render time gets it painted right before the take.
- A **dialogue** take opens on its cast portraits and takes no frame, unless the style
  paints every acted opening (`h3_first_frames`, below).
- A scene carrying a hand-picked **location reference** is left alone by both — the
  location is the place, chosen by hand, and a frame would supersede it. Re-generating
  that one scene's image is the deliberate override.
- A scene set to **No first frame** never gets one, from any path.

**No first frame** is the permanent opt-out, on the scene itself: tick it in either
editor, or press **Remove first frame**, which sets it. It holds through every re-render
— and it holds even when an image is still on file, because the flag, not the file,
decides whether the take opens on one. Re-generating the image, selecting a kept version
or uploading one clears it again.
This removes the opening-composition reference, not the visual style: the scene's
image prompt still supplies its visual description, and H3 is instructed to keep
the character references' medium for both the cast and the surroundings.
This is prompt guidance, not a hard style lock. Portrait-only H3 takes can still
become photographic despite illustrated references and an explicit cartoon
description, so inspect the resulting take before accepting it.

For styles where the opening composition is what carries the shot, **Settings → a style →
Video models → First frames — open every acted scene on a painted image**
(`h3_first_frames`) flips the default: every acted scene gets a first frame painted — by
the Script screen's missing-preview pass and, for any scene still without one, at render
time right before the take — from its image prompt, or composed from its **setting** with
the cast anchored to their portraits when there is none. A hand-picked location reference
still outranks painting one, but note that with the toggle on a *removed* frame no longer
stays removed on a location-less scene: the next shoot paints a fresh one.

**Scenery, wardrobe, and free-form references** — the `<Picture N>` slots beyond the
portraits — live with the characters, under **Characters & Artifacts**, on both the Script
screen and the film's edit screen. One bar adds them all: **character, location, wardrobe,
image** (any other thing the model should match — a prop, a vehicle, a logo; the
description tells the model what it is), **video** (a clip whose extracted frame feeds
the slot), and **soundtrack** (an audio file — see below). The free-form kinds — image,
video and soundtrack — take an optional **How it's used** note that rides into the take's
prompt in the user's own words (*"the characters copy this dance's movements"*): for an
image or video it replaces the default *match it exactly* authority line, so a reference
can direct the performance instead of just appearing in it.

**Wardrobe as a worn sheet.** A wardrobe reference is painted as empty garments by
default, but a wardrobe artifact (or catalogue outfit) that names a character offers two
stronger options. **Worn sheet** paints a turnaround of that character *wearing* the
outfit — portrait-conditioned, so the face matches — which locks the exact garments
across scenes: measured on H3, the same outfit written in *text* stays "an emerald
jacket" but is re-tailored in every scene (cravat becomes jabot, braid becomes leaf
embroidery), while a worn sheet holds one costume. **Use character's sheet** copies the
character's own [turnaround sheet](characters.md#turnaround-sheets) in instead.
Saved or uploaded character sheets already apply automatically as wardrobe references
for cast members without an explicit applicable outfit; the portrait continues to anchor
the face. A sheet can also supply identity when no portrait exists, using just one slot.
Scene first frames and covers prefer the sheet when their image model supports references.
The usual cascade applies: a catalogue outfit reaches every film in its scope, a film's own
artifact of the same name shadows it, the artifact's *Used in* list scopes it to chosen
scenes — and an acted scene can opt out entirely with **Portrait clothes only** (scene
editor), which stands every wardrobe reference down and uses the portrait for new scene
images. Without an opening frame, clothing
authority returns to the portraits (a flashback, or a costume change inside one film).
With an opening frame, its visible outfit always remains unchanged throughout the take;
wardrobe references can supply only unseen details consistent with that outfit. To change
an outfit, update the opening image before shooting the scene.

**Soundtrack artifacts.** An **audio** artifact is not a reference picture: the whole
track is **pinned into the H3 generation** of every acted take it applies to
(audio-driven generation, the same mechanism that powers
[singing films](#singing-films-the-music-video-format)), so the performance follows the
sound and the take keeps it as its audio. Its *How it's used* note becomes a
`[SOUNDTRACK]` prompt section telling the performance what to do with the music it hears
(*"the characters dance to this track"*), and the prompt's music refusals stand down to
"no music beyond the clip's own soundtrack". Scope it with the same *Used in* scene list as
any other artifact. The speech gate stands down for those takes — the audio was provided,
not scripted — and a song film's own per-scene segments outrank artifacts. Every card takes an upload, a **pasted** image, or a **URL** — a direct file
link or a page, whose `og:image` / `og:video` is fetched. Everything the film renders from appears there at the same level:
the script's own characters and visuals (editable), and the style catalogue's (marked
*catalogue*, read-only — shared across films, they edit in Settings). A film's own visuals
shadow same-named [assets](manual/settings.md) from the catalogue; both feed the prompt the
moment they have an image. Each acted scene's card also shows its resolved references as
thumbnails — the portraits, location and wardrobe that exact take renders from.

The **video prompt is read-only and assembled from those fields**, so nothing is written
twice. **Edit prompt** pins hand-written text instead: the fields stop rebuilding it, and
the render sends exactly what is on screen. **Rebuild from the fields** drops the override
again.

**Rewrite scene** rewrites the whole take with the LLM — dialogue, action, setting,
camera, sound — keeping the film's context and cast, optionally steered by a free-text
instruction. The opening-image and motion descriptions are rewritten to match the
new setting and action, including on silent and music-video scenes. This changes the
script and prompts only; the existing first image and video stay in place until
regenerated. An acted scene is one coherent take, so it rewrites whole rather than
field by field; a pinned prompt is superseded by the rewrite. On a music-video beat the
rewrite also decides whether the cast **sings on camera**: the singing directives in the
prompt come from the scene's flags rather than from the rewrite's prose, so an
instruction like the default **"Nobody sings in this shot"** chip flips the scene to a
listening beat — the song still plays over the shot (and stays pinned into the take),
but nobody mimes it — and a later rewrite can flip it back.

**Recreate scene** starts the scene over in one action: it writes a new scene concept
and opening-image prompt, generates a fresh first frame, then shoots a new video. Use
the adjacent instruction menu to describe the replacement. It keeps the film's context
and cast rules, and a music-video beat keeps its song segment and timing.
**No first frame** is respected, so that option skips image generation. Recreation
turns off **Continues the previous scene**, making this an independent shot. Previous
images and video takes remain in their version strips.

Editing a scene of a film that has already rendered keeps the existing clip until a
new take succeeds. **Shoot this scene again** re-renders just the video, using the
existing first frame; use **Recreate scene** when the whole scene needs a fresh start.
Every re-shoot is kept as a **take** (the last ten, plus whichever is selected): a strip
under the player flips between them. Use **Reassemble film** to put the selected take
in the finished film.

## Rendering

Each scene is a single Ref2VA generation, run across the ComfyUI workers in parallel
(`resume_generation.py`). An acted scene plans one task — no image, narration or mux task
— and the narrated scenes in the same film plan their usual quartet. Assembly concatenates
everything, keeping each clip's own audio.

**Music** is a final-mix ingredient, never baked into a scene. Switch it off per style
(Settings → *Narrator & audio* → **Music**) or per film (Create → **Music**), and the
final cut is the concatenation itself. An all-acted film never plans a score at all.

**One production, one model.** A mixed film shoots its **narrated scenes as silent takes on
the acted-scene engine** too, rather than cutting them in from a different video model. Each
take is sized to its narration, opens on the scene's own first frame (painted first when
there is none), and anyone the prompts name from the cast rides along as a portrait so faces
match the acted scenes; the take's own sound becomes the scene's ambience and the narration
is laid over it exactly as over an I2V clip. A take is held to the acted-scene cap (12 s, ~23 s
with chained scenes) — under a longer narration its closing frame freezes for the remainder.
The *Narrated & silent scenes* engine only animates narration-only films. The film editor
re-shoots such a scene the same way.

### Continued shots

A scene can **continue the previous scene's shot** instead of cutting: the flag is
explicit per scene (`continues_previous`), set by the scene's writer — the LLM divide
step may mark it where the story flows through a boundary, and both editors carry a
*"Continues the previous scene"* toggle. How the join is made depends on the scenes:

- **Acted → acted**: the take is conditioned on the **motion context** the previous
  take saved (the same mechanism as the editor's **Continue** button), so the camera,
  the people and the sound literally carry through — no cut at all. The context latent
  lives on the worker that shot the take, so a chain of continuing acted scenes holds
  **one worker** and renders in order. If that worker dies mid-chain (or the film is
  resumed later on a different one), the scene falls back to opening on the previous
  take's closing frame — a softer join, never a failed film.
- **Narrated scenes** (and acted → narrated): the previous scene's frame *at its cut
  point* becomes this scene's first frame, and the video prompt is told the shot is
  already in motion — quoting the previous scene's own motion description so the camera
  move carries on.

Continued boundaries are **butt-joined** in assembly — the usual fade-out/fade-in
between scenes would dip to black mid-take.

Either way, the scene's **own painted first frame is not what it opens on** — the
handoff outranks it, and an acted take drops it from its references outright. The
image is kept rather than deleted: it is the fallback if the handoff cannot be
extracted (that drop is logged and the boundary keeps its fade), and it is what the
scene opens on again the moment the toggle is turned off. Both editors say so on the
scene's *First frame* panel while continuation is on.

What it costs and where it stops: scenes in a chain render **in sequence** (unrelated
scenes still fan out across the workers), so a long unbroken chain gives up that
parallelism — use it where the story earns it. Continuation is dropped, with a log
line, where it cannot work: on the first scene, on **singing** scenes (their takes are
pinned to the song's exact timeline), on takes with a pinned soundtrack artifact, and
on an acted scene asked to continue a narrated one (acted scenes render first, in a
pre-pass). A continuing acted scene also renders as a single clip — it never
[chains with itself](models.md#chained-scenes) on top.

One seam to know about: the join is made **at render time**. Re-shooting either side of
a continued boundary from the film editor afterwards re-renders that scene alone — the
new take no longer picks up (or hands off) the exact moment its neighbour holds, so the
butt-join can jump until the other side is re-shot too.

### Video models

A style carries **two video model pickers**, side by side under *Video models*, because a
film can hold two kinds of scene:

- **Narrated & silent scenes** — the I2V engine (LTX 2.5, pi-H3 two-step DWD or another MiniMax H3 variant) that animates each
  scene from its first-frame still. (Silent scenes leave for the Ref2VA picker below when
  the style acts them — see [Silent scenes, performed](#silent-scenes-performed) — and so
  do the narrated scenes of a mixed film, see *One production, one model* above.)
- **Acted (dialogue) scenes** — the Ref2VA engine that performs each acted scene from
  portraits and voices. Always a MiniMax H3 variant:

| Engine | Speed | Notes |
|---|---|---|
| `minimax-h3-ref-w4a8` (default) | ~6.6 min per 10 s scene | 4-bit weights, **15 real steps** — turbo's speed without the distillation look. Needs ComfyUI ≥ 0.31.0 |
| `minimax-h3-ref-turbo` | ~6 min | Distilled 4-step LoRA on the full 34 GB checkpoint — fastest, but over-saturated and over-sharpened |
| `minimax-h3-ref-turbo-lx2v` | half of w4a8 | LightX2V's 4-step LoRA on the same 34 GB checkpoint, this one distilled **on Ref2VA** — no distillation crunch, but softer than the base and looser on reference wardrobe |
| `minimax-h3-ref` | ~23 min | 15 steps + EasyCache on the 21 GB pruned checkpoint — the fidelity reference |

Measured on a DGX Spark GB10, same shot and seed throughout (704×1280): edge
energy 4.2 for w4a8 against turbo's 5.5 (and 6.1 at 8 steps), with the base
engine at 4.4 — the "over-sharpened" look is the distillation, not the step
count, and w4a8 avoids it at turbo's wall clock. Download them from
**Settings → Infrastructure → Acted-scene models** (none are part of the bulk
install — MiniMax H3's license restricts where it may be used, so installing
is an explicit per-engine choice). All four use the same INT8 video decoder.
See [video models](models.md#video-engines-per-style) for installation and decoder timings.

`minimax-h3-ref-turbo-lx2v` was measured separately, on one 14 s two-speaker
acted scene at one seed (704×1280, 345 frames): **19.6 min against w4a8's 40.2**,
spoken-line accuracy 0.969 against 0.938, edge energy 2.76 against w4a8's 3.40
and `ref-turbo`'s 5.16. The crunch that rules out `ref-turbo` comes from a LoRA
distilled for ordinary scenes and pointed at Ref2VA; this one was trained on
Ref2VA and does not show it. It errs soft instead, and drifted further from the
reference wardrobe than w4a8 did — hence opt-in, with w4a8 still the default.

**Sampling steps** beneath both pickers overrides configurable MiniMax H3 engines,
including acted-scene Ref2VA. 0 keeps each engine's own default (Turbo 4, base H3
15); LTX ignores it. The optional **pi-H3 2-step DWD** I2V engine keeps its fixed
two-step schedule and single-clip scene budgets. Selecting it does not change the
acted-scene model or disable chaining for acted scenes; see
[pi-H3 requirements and limits](models.md#pi-h3-two-step-dwd).

### The distilled engines swing the camera

Both turbo engines pan the frame sideways in a shot's opening seconds whatever
the scene's camera line says, and the distilled LoRA — not the step count — is
what does it. Measured with `scripts/video_drift.py` across 120 scene clips from
the 20 most recent song films: mean drift reaches **−37% of frame width at 2 s**
(negative = frame content travels left, so the camera swung right), recovering to
−23% by 4 s, with 111 of 120 clips drifting left and none right. Matched 5 s sung
takes put the blame squarely on the distillation — w4a8 (no LoRA) −2.8%,
`ref-turbo` −19.3%, `ref-turbo-lx2v` −32.9%. Scenes asking for a "locked-off
medium shot; no camera movement" swing just the same, so this is the model's own
motion prior rather than prompt following.

Each turbo engine therefore carries a `lora_strength` (`pipeline/engines.py`),
applied to the `MiniMaxH3TurboLoRA` node. `ref-turbo` stays at **1.0**, the
strength its distill was published at; `ref-turbo-lx2v` renders at **0.6**. Lowering it trades that baked-in motion prior back. One 4.79 s sung scene at one seed, 704×1280, same references and pinned
track throughout:

| `lora_strength` | Peak excursion (2 s) | Edge energy | Wall clock |
|---|---|---|---|
| 1.0 (as published) | −45.3% | 3.25 | 270 s |
| 0.85 | −25.0% | 3.57 | 258 s |
| 0.7 | −16.1% | 3.63 | 258 s |
| **0.6 (`ref-turbo-lx2v` default)** | −10.9% | 3.65 | 256 s |
| 0.5 | −9.9% | 3.65 | 255 s |
| 0.25 | −8.9% | 3.74 | 256 s |

The drift floor is about −9%, reached by 0.6; below that the number stops
moving. Edge energy *rises* slightly as the LoRA is weakened, so the softness
this engine was criticised for does not come back — every arm sits below w4a8's
3.40 at the top of the range and well below `ref-turbo`'s 5.16. The knob is free
in wall clock.

**More steps make the drift worse, not better** — at every strength, and for 77%
more wall clock:

| | 4 steps | 6 steps | 8 steps |
|---|---|---|---|
| strength 1.0 | −45.3% | −50.5% | −55.2% |
| strength 0.85 | −25.0% | −28.1% | −33.9% |
| strength 0.7 | −16.1% | −21.4% | −21.4% |

So raising **Sampling steps** is not a way out of it. The sigma schedule is not
the cause either: `BasicScheduler(simple)` at 4 steps emits
`[1.0, 0.973, 0.9231, 0.8, 0.0]`, which is exactly the grid LightX2V distilled
this LoRA against (NFE 4, video shift 12, audio shift 3).

`ref-turbo-lx2v` ships at 0.6, where the floor is reached. Re-rendered on
2026-09-23 against the same scene and seed, 1.0 measured −50.0% and 0.6 measured
−10.9% again, and the 0.6 take held its framing, face and wardrobe by eye. Dialogue
takes measured zero drift at 1.0, so they gain nothing from 0.6, and dialogue at 0.6
has not been measured. `ref-turbo` keeps 1.0, since it is opt-in and was not
re-measured.

LightX2V's later `ref2v_turbo_8step_v1.0_768p` LoRA was tried on the same scene
and rejected: its −14.6% drift is no better than 0.6, it takes 75% longer (8 steps),
and at 9:16 it ghosts — a translucent double of the singer in most frames.

!!! warning "w4a8 needs ComfyUI ≥ 0.31.0 on every worker"
    Below that version the checkpoint does not error — it renders **black
    frames**. The render refuses up front rather than shipping them, but a
    mixed fleet still means some workers cannot take the job at all. Rebuild
    all of them together (`COMFYUI_REF`), exactly like SageAttention.

!!! warning "Licence"
    MiniMax H3 is **not licensed for use in the USA, EU, UK or South Korea**, and requires
    machine-generated disclosure and "MiniMax H3" attribution. The picker repeats this.

## Consistency

Consistency comes from three mechanisms, each born from a measured failure:

- **One scene, one generation.** A whole conversation renders as a single
  continuous clip — both speakers in frame, placed left/right with locked
  positions, every line in order. Identity is protected by the prompt's
  identity locks and verified by the gate; be aware the model *can* still swap
  two same-kind people in one clip. For content where identity outranks flow,
  `performance_shot_split: true` renders shot/reverse-shot instead — one face
  and one voice per clip (structurally swap-proof), with a silent wide opening
  each scene (`performance_establishing`).
- **A reference budget.** Measured directly: at three picture references
  everything held (face, outfit colour, location); at four the weakest dropped.
  The renderer enforces it — later shots swap the scene's own first frame in
  for the location asset, and the wide drops wardrobe (invisible at that
  distance anyway).
- **A quality gate.** Every talking shot is transcribed (faster-whisper, CPU,
  seconds against a ~6-minute render) and scored against its scripted line; a
  miss is retaken and the better take kept
  (`performance_verify`, `performance_verify_retakes`, default one retake).
  The gate verifies **speech, not picture** — a visually broken shot that says
  its line still passes.
- **A truncated take is retaken LONGER, not just re-rolled.** A shot that says
  the start of its line and then hits the last frame is a separate failure from
  one that says the wrong words: a fresh seed reproduces the same cut, because
  the clip is too short rather than unlucky. The gate spots it (the words that
  came out match the head of the line) and sizes the retake from the pace that
  take actually delivered — so a scene the word count under-bought gets the
  seconds its own delivery needed, capped at the model's 15 s ceiling.

Shots are sized to their words (~2.5 words/second plus a beat of air) rather
than to a share of the scene, because oversized shots left the model padding
the tail with speech nobody scripted. That estimate is a **median**, not a
guarantee: measured across 29 rendered shots, H3 delivers between 1.4 and 2.7
words a second depending on the line — short dramatic sentences run at half the
rate of flowing prose, because each full stop buys a pause. Rather than pay for
the slow tail on every scene, the length stays tuned to the middle and the gate
buys time for the takes that overrun. And cast **distinct voices** for
co-stars: two reference voices five hertz apart will bleed into each other,
and no prompt can separate them.

## Limits

- **15 seconds is a hard ceiling** per single-clip scene, and cost grows faster than
  length — scenes are written to ~10 s, or up to 12 s when
  [Scenes](manual/create.md#length-scenes-and-resolution) asks for fewer, longer takes
  (that is where the script budget stops stretching, so the film comes out shorter than
  the length asked for rather than the takes truncating). With **Chained scenes** on (see
  [Models → Chained scenes](models.md#chained-scenes)) a dialogue or performed silent
  scene may run to ~29 s: it is shot as two clips joined by H3 Motion Context, the
  script budget doubles, and exchanges that used to split into consecutive scenes
  stay one take.
  A take that still stops too early can be extended after the fact with
  [Continue](manual/edit-film.md#continuing-an-acted-scene), which shoots the next
  clip against the same motion context rather than re-shooting the scene — the one
  catch being that the context lives on the worker that shot the take, so that
  machine has to be up.
- **One voice reference bleeds onto other speakers** in the same clip. Give every speaker
  their own voice (the model accepts 3 per scene), or write scenes with one speaker.
- **Nine portraits and three voices** per scene, maximum.
- **Acted-scene captions are paced, not measured.** There is no TTS step to time
  against, so the caption track places a scene's dialogue lines (and a singing
  scene's lyric slice) across the take by spoken length — accurate to the scene,
  approximate within it.
- English is what this has been exercised on; other languages are untested.
