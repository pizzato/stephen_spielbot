# Create

`#/create`

Set the brief for a new film. Pressing **1. Draft the story** (or **1. Write the song** for
a music video) costs one LLM call and produces a draft you then review — no GPU work
happens here.

## Style

The first choice, because it decides the others. A **style** owns the narrator voice,
visual direction, render quality, audio mix, and which channel the film
publishes to. Pick one and the fields it owns lock to it — the hint under the picker shows
the style's description.

Child styles are shown indented under their parent (`↳`), and the default style is marked.

**No style — experiment** unlocks the narrator voice and visual style so you
can try something one-off. Render quality and audio mix still come from the default style.
Switching to it clears the previous style's imprint rather than inheriting it, so you start
clean.

Manage styles in [Settings → Styles](settings.md#styles).

## Title and Direction

**Title** is what the film is about. **Direction** is optional and steers the angle, tone,
or emphasis — *"Focus on the economic decline, the military overreach, and the slow rise of
Christianity."*

Both labels carry a regenerate button: it rewrites the field with the LLM, and you can give
it a free-text instruction or use the chips — *Shorter*, *Punchier*, *More specific* for
the title; *Sharper angle*, *More detail*, *Simpler* for the direction.

Opening Create from an accepted [news idea](ideas.md#news-monitor) fills **Direction**
with the complete production brief: the creative treatment, reported event, collected
post text, attribution, dates, people's roles and appearance-reference setting. The
same brief travels through the queue. The story and song writers work from this text;
they do not need to visit websites. Linked articles are labelled unread citations,
and facts missing from the collected posts remain unknown.

The backend restores saved source context by the idea or queue item's ID when drafting
the story or writing the song, so editing the angle or title does not lose it. If
appearance references are enabled, the app creates this film's named characters and
adds found photographs. Surname and nickname mentions can identify a person too.
Uncertain matches use the best guess with a warning. When lookup cannot supply an
identity or photograph, a description-based character still allows automatic portrait
generation to continue. Generated portraits are not verified likenesses; you can
optionally review or replace them in **Characters & Artifacts**.

For a music video, news characters are prepared before writing the song. The main
available news character is cast as lead singer ahead of the style's recurring cast.
For example, a news idea with Anthony Albanese as its main resolved character makes
him the on-screen singer. The Song tab lets you choose another lead afterward.

## Length, Scenes and Resolution

**Length** is a slider in minutes — for a music video it is how long the *song* runs, and
the film runs exactly as long as the song. The script's word budget comes from the
narrator's cadence (words per minute — measured per voice, see Settings → Voices), and the
story is divided into scenes of 10–15 seconds each; the hint under the slider shows the
estimated word count and scene count live. Picking a style prefills its default length.

**Scenes** decides how many scenes that length becomes. Left on *Auto* it's whatever the
length needs at the usual scene size — about 12 seconds of narration each, or one ~10 s
take in a dialogue or silent film. Type a count and the length is divided by it instead, so
**fewer scenes are longer ones** and more scenes are shorter, quicker cuts. The hint under
the box shows what a scene works out to. Picking a style prefills its default
([Settings → Styles](settings.md#script-content)); the count you type here overrides it for
this film only.

A scene can only run as long as the style's video engine holds in a single take — about
40 s on LTX, and 12 s on MiniMax H3 (23 s where the style
[chains its scenes](../performance_films.md)). pi-H3 two-step DWD stays at the
single-clip limit even when acted-scene chaining is enabled. Ask for a count so low that the scenes
can't fill the length, and **the count wins**: the hint tells you what the film will
actually run.

**Resolution** picks orientation first, then quality — higher is slower. Portrait means the
film is treated as a Short, which the predictive model weighs differently.

**QHD** and **4K** are finishing targets, not render sizes: the video engines cannot
generate at them, so a film aimed at one renders at FHD in the same orientation and a
finishing upscale lifts it to the target before the final is assembled (the picker says
so when one is selected). Which upscaler does the lifting is the style's
[**Finishing upscaler**](settings.md#render-quality) setting.

## Visual style

Visual direction — *"Cinematic 35mm, golden hour, painterly
lighting"*. Locked to the style's own visual style while a style is active — unless that
style leaves it blank, in which case the field stays free and what you write applies to
this film only.

For **music videos**, this guides the script writer, who selects the actual look for each
shot. The broad style profile is not copied into the individual image or video prompts.
Keep artist identity in portrait references and put location or wardrobe options in
script direction.

Describe the **look**, never the camera's movement. In other formats this sentence rides on every scene —
including the still image prompts, which must hold no motion at all, and every
[acted take](../performance_films.md), where each scene already states its own move. Left
blank, the LLM writes the sentence and is told the same thing: *"handheld"*, *"steadicam"*,
*"whip-pans"*, *"crash zooms"* and the rest stay out of it.

## Narrator voice

The cloned voice that reads the narration. Locked while a style is active. Voices come from
the bundled LibriVox library plus anything you've recorded or uploaded in
[Settings → Voices](settings.md#voices).

## Format

| Format | What you get |
|---|---|
| **Narration** | Voice-over throughout. The mature default path |
| **Dialogue** | The characters act and speak on screen. Needs characters with a portrait (a voice keeps them consistent) |
| **Mixed** | The AI blends narration, dialogue, and silent scenes |
| **Silent** | Told in pictures: no narrator, and a spoken line only where a beat truly needs one |
| **Music video** | The story becomes a **song**: the AI writes tagged lyrics from the approved draft, the music model sings them over the whole film, and the visuals interweave the lead's performance, non-singing action and artist-free imagery in silent acted takes. The style and film directions set the balance. Or [bring your own song](#the-song) and the film is built around that |

See [acted scenes](../performance_films.md) for what the modes actually render, and
[singing films](../performance_films.md#singing-films-the-music-video-format) for the
Music-video format in detail. The picker starts on the style's **default format**
([Settings → Styles](settings.md#script-content)) — switching styles re-seeds it, and you
can still change it freely for this film. Films the queue makes on its own have no-one to
ask, so they use that default as-is; the same goes for ideas you send to Create, until
you pick otherwise.

A dialogue, silent or music-video film is measured in clips rather than words: every scene
is one take of about ten seconds, so the length you ask for becomes a scene count at that
rate — unless you set **Scenes** yourself, which stretches or shortens the takes instead.
For a music video the takes then bend a little around that length so each one starts and
ends **between sung lines** rather than mid-sentence — see
[where the scenes cut](../performance_films.md#singing-films-the-music-video-format).

**The direction box outranks the format's balance.** Whatever you pick, an instruction about
staging — "mostly silent, one exchange near the end", "no narrator" — is followed rather
than the format's own default mix. Use *Mixed* plus a direction when you want a balance no
button describes; use *Silent* when pictures carry the whole film. (Instructions aimed at
the narrator still survive in the formats that have one: a topic asking the narrator to
introduce themselves becomes a narration scene saying exactly that.)

## How the script is written

Every script is **story-first**. The LLM drafts and critiques the whole story as prose, you
read and edit it, and only then is it divided into scenes — in whichever format you chose
above. It's what keeps a long video coherent instead of a sequence of scenes that each make
sense alone.

## Music

**Score this film with background music** — on by default, following the style. Music is
mixed in at the very end, never baked into a scene, so switching it off simply leaves the
film with its voices and room tone. An all-dialogue film has no score at all: the acted
takes already carry their own sound, so the toggle is disabled. A **music-video** film is
the opposite extreme — it *is* its song, played at full volume, so the toggle disappears
and a **Singing voice** picker takes its place.

## The song

Music videos only. Where the film's song comes from:

- **Write it for me** — the default. The AI writes the song from the brief above and the
  [Song tab](script.md#song) offers **Generate** with MiniMax Music 3 or **Generate on
  Suno** to review the song, choose a Suno Voice and configure generation before
  creating two takes. You audition the song before anything else is built.
- **I have the song** — a **Song file** picker appears, and the song you upload becomes
  the film's soundtrack exactly as it is. Nothing is written and nothing is generated: no
  LLM, no music model. Use it for your own recording, or for a track this app generated
  for another film and you kept. WAV, mp3, m4a, flac, ogg or opus, up to 80 MB. The
  **Length** above is ignored — an uploaded song *is* the film's length, and it is what
  the scenes are divided out of. Write its lyrics into the [Song tab](script.md#song)
  next, so the story and the performed scenes follow the words.

## Singing voice

Music videos only. Who sings the film: the vocalist is described to the music model from
this voice's gender, age and tone. In the [Song tab](script.md#song),
**Generate on Suno** selects a Suno Voice with the same name as the **Lead singer**
when one is available. You can choose another voice for that request.
Left on **Automatically choose the singer**, news videos
prefer their main available news character; other videos use the style's cast or let
the songwriter define a vocalist when no cast is available. You
can change it, and actually re-voice the finished track, in the
[Song tab](script.md#song). With **I have the song** nothing is described to a music model
— your song is already sung — so it is only the target for re-voicing it there.
Re-voicing uses the style's **Singing voice conversion** choice: **SoulX-Singer SVC**
by default, or **Seed-VC**. Picking a voice or conversion engine alone does not
start a conversion.

## Auto-approve

**Auto-approve the scenes → straight to the queue after dividing** skips the
[Script](script.md) review: once you divide the story, the scenes go to the queue ready to
render. The story review still happens — that's the point of it.

## Predicted reach

If the [predictive model](analytics.md#predictive-model) has been trained, a card estimates
the film's views in its first few days from the title, direction, and format. It updates as
you type. With too little training data it says *rough estimate*; with none, the card
simply doesn't appear.

## Generating

**1. Draft the story** writes the prose and moves you to [Script](script.md), where you
review it and divide it into scenes.

For a **music video** the button reads **1. Write the song** instead, and lands you on the
[Song tab](script.md#song): the song is written first, you generate and audition it there,
and the story is drafted from the finished track. With [I have the song](#the-song) it
reads **1. Use this song** and uploads your file into that same tab.

If you arrived here from a queued request, a banner says so — generating fills that
existing queue slot and keeps its position. If you arrived via **Brief** from an existing
film ([Script](script.md) page header, on every view), your previous settings are restored
— including the format and, for a music video, the singing voice and scene count — and
generating creates a fresh work folder, leaving that film untouched.
