# Publishing

`#/publish` — one film: `#/publish/<film>`

Four tabs: **Schedule** (only the videos actually scheduled to release),
**Approvals** (films held for the approval gate), **Published** (everything
already released), and **Publish a film** (the upload form).

Before anything can post, connect a channel — see [YouTube setup](../youtube_setup.md) and
[X setup](../x_setup.md).

---

## Publish a film

The manual upload form.

### What to publish

- **Film** — pick any finished film
- **Version** — which final cut. A [localized](edit-film.md#localizations) version swaps in
  its translated title, description, and cover (the same art re-titled in that language);
  an upscale swaps in the upscaled cut
- **Publish to** — YouTube, X, or both. YouTube uploads go to the channel prefilled from
  the film's style, overridable here. **Status unavailable** means Spielbot could not
  verify that destination. Check the reason alongside the badge. Return to the tab after
  the service recovers to refresh its status. Use **Settings → Channels** to reconnect a
  destination marked **not connected**.

### Metadata

- **Title** — max 100 characters, with a regenerate button (*Shorter / Punchier / More
  literal*)
- **Description** — **Generate** writes one from the script
- **Category** and **Privacy** — privacy defaults to `private`; raise it deliberately
- **Thumbnail** and **cover phrase** — the phrase is the short text painted on the cover
  and burned into the opening frames. **Upload thumbnail to YouTube** is on for long-form
  films and off for Shorts — square or portrait films no longer than 3 minutes (the same
  limit the [Analytics](analytics.md) Shorts split uses). Shorts ignore custom thumbnails,
  and a thumbnail pushed at a square Short has been seen to break its playback, so the
  automatic publisher skips it too; tick the box to send one anyway
- **Opening cover** — the burn hold for this film, same control as
  [Edit film](edit-film.md#opening-cover)

### What happens automatically

- **Captions** — the film's SRT is attached on upload, in the film's language.
  It covers everything spoken or sung: narration, the dialogue lines acted scenes
  perform, and a [music video's](../performance_films.md#singing-films-the-music-video-format)
  lyrics, paced through the measured singing. Styles with
  [burned-in subtitles](settings.md#cover-first-frame) carry the same
  captions in the picture itself as well
- **Tags** — the LLM's topic tags become YouTube tags and X hashtags
- **Playlist** — the style's playlist, if it has one (`__auto__` finds or creates one named
  after the style)
- **Content Credentials** — when enabled for the film’s style and `c2patool` is installed,
  the file is signed as AI-generated as the last step before upload. Configure signing
  and the separate video metadata comment under
  [Settings → Styles](settings.md#video-file-metadata). Disabling signing does not
  remove a signature already in a file; rebuild the film to replace it

### Best time to post

When the [predictive model](analytics.md#predictive-model) has data, a weekday × hour
heatmap suggests when to post, with the best slot called out. It's **advisory** — uploads
still post immediately, and the times are UTC.

!!! warning "X can't take long video"
    The X API cannot post video longer than 2 minutes 20 seconds, or larger than 512 MB.
    Films over either limit fall back to posting the YouTube link; there is no other path.

---

## Schedule

The **publish queue** is always on. Every finished, unpublished film collects here —
a manual post completes only that platform and preserves the other platform’s schedule and publishing history.

What happens to the queue depends on
[Settings → Automation](settings.md#publishing-schedule):

| Setting | Behaviour |
|---|---|
| Nothing enabled | Films wait here until you publish them by hand |
| *Auto-post the moment a film finishes* | They post as soon as they render |
| *Publish on a schedule* | They're released on each channel's and account's own **Videos per day** cadence |

The last two are mutually exclusive.

The tab carries only videos genuinely scheduled to go out — queued or uploading.
Films held for approval are on the [Approvals tab](#approvals); everything
finished with — published, skipped, or errored out — is on the
[Published tab](#published).

### The counters

**Queued** (waiting on cadence) · **Publishing** (uploading now) · **Awaiting
approval** and **Published** (each linking to its tab).

### Filters

Below the counters, a segmented status filter — **Queued**, **Publishing**, each with a
count — and a **channel/account**
dropdown (shown once the queue spans more than one destination). Filters combine and
narrow the list; the counters follow the channel filter. A film heading to two
platforms can match both buckets at once — queued on YouTube while uploading
to X. Filters live in the URL (`#/publish?status=queued&dest=…`), so Back returns to the
same filtered view. They are view-only — unlike the sort, they never change what the
scheduler releases.

### Waiting & in progress

The queue in release order — top first, as each cadence allows.

- The arrows reorder it, in **Manual order** sort. The other sorts — newest, oldest,
  interestingness, predicted views — are saved and become the real release order (the
  scheduler publishes each channel's top waiting item first); only the arrows disable
  while one is active
- **Publish now** releases an entry immediately, ignoring the cadence
- **Remove** cancels waiting destinations and remembers the choice; published history and schedule timestamps are retained

Release estimates and positions count destinations ready to publish. When a film is
also going to YouTube, its X row shows **Waiting for YouTube upload** until the link is
available, including after **Publish now**. It does not reserve an X slot or delay a
later film whose YouTube upload is already complete. The X estimate appears once that
dependency clears; ready forced posts show **now**.

Each line shows the channel or account the film will publish to — its style's, looked up
fresh each time the queue loads. Reassign a style to a different channel and everything
still waiting moves with it; already-published entries keep the channel they went out on.
Assigning an X account also activates queued destinations previously disabled because
no account was configured. Clearing a style's X account cancels its pending X destinations;
uploads already in progress and published history are retained. Destinations you explicitly
removed stay removed.

**Scan for unpublished** pulls in the backlog — every finished film that never made it into
the queue. **Cadence settings** jumps to Settings.

### Comment requests

By default, videos made from an approved [viewer request](community.md) **skip the
schedule** and post immediately, so the requester isn't left waiting on cadence. Turn that
off in Settings if you'd rather they queue like everything else.

---

## Approvals

With *Require approval before publishing* on
([Settings → Automation](settings.md#publishing-schedule)), finished films are held here —
and in [Films](films.md), which has the same gate — until you approve them; the scheduler
won't release an unapproved film. **Approve** moves the film to the Schedule tab, where it
releases on its channel/account cadence. Comment-requested videos still post
automatically.

There's a deliberate escape hatch: *…but let automation publish them without waiting for
approval* releases films on cadence while still showing them as unapproved. Turning it back
off re-holds anything not yet published.

An approval is recorded on the film itself, not just on its publish-queue entry, so it
sticks: re-scanning the queue, or rebuilding an entry that had gone, brings the film back
already approved rather than asking you a second time. Only **Approve** and its undo
change it — nothing else in the app un-approves a film.

---

## Published

**[Automatic working-file cleanup](settings.md#automatic-working-file-cleanup)**
is configured per style, with an off-by-default choice to run after final-film
approval or a successful YouTube/X upload (including manual publishing). It
preserves the final, captions, scripts, music, narration and reusable images while
removing working video clips, duplicate renders and caches. Other pending
publishing destinations can still use the final and captions. Busy films retry
later; failed uploads never trigger cleanup. Each video also offers a manual
**[Clean up working files](edit-film.md#clean-up-working-files)** action and file list.

The record of everything finished with — published, skipped, or errored out — newest
first, on its own tab so the Schedule view only loads what's still in play. Each entry
shows where and when it went out, with a link to the upload. **Remove** only forgets the
record — it never takes an upload down.

Every release attempt counts against the cadence — even one that later errors — so a
failure can't make the scheduler release the next film early.

### Deleted films

Deleting a film — in [Films](films.md), or by removing its folder by hand — takes it out
of the publish queue with it: entries still waiting (and their approvals) just leave, and
a stale *work dir missing* error never sticks around — including on a film whose folder
came back (a re-render reusing the name), where the disproven error clears itself. Only
what actually mattered survives: a platform that already published stays on this tab
(deleting the local film doesn't remove the upload), and a release attempt still inside
its channel's cadence spacing keeps its slot spent so the next film isn't released early.
