# Films

`#/films`

Your library. Everything that finished, plus anything still in flight.

## Active and unfinished

Above the library, films that are rendering or need attention.

- **Rendering** → **View render** opens [Render](render.md)
- **Needs attention** → **Continue** resumes it

Every started-but-unfinished film appears here, including ones you stopped yourself and
ones whose script has already been rendered before — a second render of the same title,
or the same script at another size, gets its own card. **Continue** picks up from the
scenes already on disk, so a film stopped one scene short only re-renders that scene.

**Delete** (with a confirm) removes a partial render and its files, cancelling it first if
it's running.

## Filters

The segmented control filters by publish state, and each option carries a count. Buckets
only appear once they have films, so a channel with no approval gate never sees the
approval filters.

| Filter | Meaning |
|---|---|
| **All** | Everything finished (except archived) |
| **★ Starred** | Films you starred |
| **Needs approval** | Held by the [publish approval gate](settings.md#publishing-schedule) |
| **Approved** | Approved, waiting on cadence or a manual publish |
| **Published** | Live somewhere |
| **Not published** | Finished, no approval gate, not published |
| **Archived** | Archived films — hidden from every other view |

Next to it, **channel** and **style** dropdowns narrow the library to one channel or one
style profile; they only appear once your films span more than one. Filters combine —
publish state, channel and style all apply at once, and the status counts follow the
narrowed set. The active filters live in the URL (`#/films?status=published&channel=…`),
so the browser's Back button returns you to the same filtered view, and a filtered URL
can be bookmarked or shared. Clicking **Films** in the sidebar starts fresh, unfiltered.

Finished films are shown **24 per page**, with **Previous** and **Next** controls above
the cards. Filters and their counts apply across the loaded library, not just the current
page. Changing a filter returns to page 1; the page number also lives in the URL so Back
returns to the same page. Covers load as they approach the visible area.

## The cards

Cover previews use a portrait-friendly frame and fit the entire image without cropping.
Portrait shorts and landscape films can appear together; any extra space stays neutral.
Preview height is capped to fit comfortably on screen. The library uses the available
width beside the sidebar, adding more columns as the window grows instead of stopping
at three. Cards keep enough room for their titles and actions; smaller screens show
fewer columns, with one column on phones.

Each film shows its cover, its title, and a state chip — **Published**, **Needs
approval**, **Approved**, or **New** for a film you haven't opened yet. Its resolution sits
in the opposite corner, which is how two renders of the same script
([Render at another size](edit-film.md#render-at-another-size)) tell themselves apart.

The **star** next to the title marks a favourite — starred films get their own **★
Starred** filter. Click it again to unstar.

Published films list their destinations as chips (YouTube, X, with the channel name) that
link straight to the live post.

| Button | Effect |
|---|---|
| **Edit** | Opens [Edit film](edit-film.md) — also what clicking the card does |
| **New version** | Clones the film into a fresh work folder, so you can re-render variations without overwriting |
| **Rename** (pen) | Edits the film's display title in place — Enter saves, Esc cancels |
| **Archive** (box) | Tucks the film away under the **Archived** filter without deleting anything; **Unarchive** brings it back |
| **Approve** | Releases a held film to publish on its normal schedule |
| **Publish** | Opens [Publishing](publishing.md) for this film |

!!! note "What renaming changes"
    Renaming sets the film's *display title* — the name on the card and the title used
    when publishing (the same one the [Publishing](publishing.md) screen edits). The work
    folder and the final video file keep their original names, so published links, deep
    links and the durable job record are untouched.

Archiving moves the film into `~/videos/archived/` and hides it from the default
view, the Home screen's recent list, and the auto-publish sweep. A film already
queued for publishing keeps its queue entry. Choose **Unarchive** in the
**Archived** filter to return the film to its current stage.

!!! note "New version vs re-render"
    **New version** duplicates into a *new* work folder, and so does
    [Render at another size](edit-film.md#render-at-another-size) — the new size lands in
    the Library as its own film. Only *per-scene* re-renders from
    [Edit film](edit-film.md) overwrite in place, keeping the same job id and published
    path.

## Where the files are

Spielbot keeps each film's work directory and its final MP4 together under `~/videos/`.

| Folder | What you will find |
|---|---|
| `scripts/` | Drafts and queued scripts waiting for their first render |
| `rendering/` | Films that have started rendering, including paused and failed renders. Finished films stay here until approved or archived |
| `approved/` | Films approved for publishing |
| `archived/` | Archived films, including ones previously approved for publishing |

Inside each stage, folders follow the parent and child styles in [Settings → Styles](settings.md#styles).
For example, a film approved for publishing in **Documentary Shorts**, a child of
**Documentary**, has this layout.

```text
~/videos/approved/Documentary/Documentary Shorts/
├── my-film-20261129-143000/
└── my-film-20261129-143000.mp4
```

A film assigned directly to **Documentary** lives in `approved/Documentary/`.
Style folders keep display names, including spaces, accents and ampersands.
Spielbot escapes slashes, backslashes, colons, tildes, control characters and leading dots
in folder names. It adds a short suffix to names that exceed the filename length limit
or would coincide on a case-insensitive or Unicode-normalizing filesystem.
Projects with **No style** sit directly in their stage folder. A project with a saved
style name that is no longer in Settings keeps a folder with that name under its stage.
When you change a parent in Settings, the controller moves projects already filed by
style to the updated path on its next check. Busy projects move once their work finishes.
Links to the film in Spielbot keep working as it moves between folders.

A sweep keeps the final in step when a film's parts change, once that
film's parts have been quiet for ~5 minutes and nothing is editing or publishing it. The
sweep never touches a film whose published cut is a curated version (an upscale, a
localization, or a hand-burnt cover) — use **Reassemble film** in
[Edit film](edit-film.md) for those.

To reclaim disk space without deleting the film, open **Edit → Film →
[Clean up working files](edit-film.md#clean-up-working-files)**. It previews and
removes working scene videos, duplicate renders, older visual versions and caches
while keeping the final, scripts, captions, music, narration and reusable images.
Manual cleanup is per video; automatic cleanup is configured per style in
[Settings](settings.md#automatic-working-file-cleanup), after approval or a successful upload.
Archiving preserves the film's working files.

### Organize an existing library

To organize existing projects, run the following in the repository with the controller's
Python environment active. It can migrate both older flat libraries and stage-only
layouts. The first command previews the destinations. The second moves each
recognized project and its matching final MP4.

```bash
python scripts/organize_video_library.py
python scripts/organize_video_library.py --apply
```

Use `--leave NAME` to keep a project at its current location during that run.
Give its folder basename and repeat the option for additional projects.

```bash
python scripts/organize_video_library.py --apply --leave my-film-20261129-143000
```

Loose files with no matching project stay in place. The organizer skips active
renders. Run it again when they finish to move those projects too.
