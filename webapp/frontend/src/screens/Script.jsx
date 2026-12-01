import { useState, useEffect, useRef } from 'react'
import { Card, Field, Segmented, ResolutionPicker, Button, Chip, Icon, Thumb, Banner, RegenLabel, GuidedRegenButton, Check, VersionStrip, MusicVersionStrip, InpaintModal, voiceMetaMap, voiceLabel, SceneTypeControls, ActedPrompt, isActedMode, hasActedShape, continuationHonoured, ContinuationFrameNote, CatalogueRefCard, fmtDuration, DurationInput, SONG_FILE_ACCEPT, SONG_UPLOAD_MAX, FilterSelect, RestyleForm, NO_STYLE } from '../components.jsx'
import { api, fileUrl } from '../api.js'
import { useHashParams } from '../nav.js'
import ScriptVisuals from './ScriptVisuals.jsx'
import SunoTakes from './SunoTakes.jsx'
import SunoGeneration from './SunoGeneration.jsx'
import { CastMember, RefTile, SoundtrackSlice, StagingWarnings, SungLines, ActedTakes } from '../acted.jsx'
import { styleLineage, resolveStyle } from '../styleUtils.js'

// Quick-instruction presets for the "tell it how" Re-generate popovers.
const REGEN_CHIPS = {
  title: ['Shorter', 'Punchier', 'More literal'],
  narration: ['Shorten', 'Expand', 'Simpler', 'More dramatic'],
  image_prompt: ['More detail', 'Simpler', 'Wider shot'],
  video_prompt: ['More motion', 'Slower pace', 'Static camera'],
  image: ['More detail', 'Brighter', 'Different angle'],
  cover: ['Bolder', 'Simpler', 'More dramatic'],
  look: ['More detail', 'Different angle', 'Friendlier'],
  sound: ['Slower', 'Bigger', 'Stripped back', 'Different genre'],
  lyrics: ['Simpler words', 'Fewer words', 'Stronger chorus', 'More hopeful'],
  story: ['Simpler, more visual', 'Raise the stakes', 'Different setting', 'Different ending'],
}

// Shared style for the floating arrow / close controls in the enlarged-image view.
const LB_BTN = {
  position: 'absolute', zIndex: 2, border: 'none', color: '#fff',
  background: 'rgba(20,22,24,.55)', backdropFilter: 'blur(6px)',
  width: 46, height: 46, borderRadius: '50%', fontSize: 18,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}

// Read a picked file into a base64 data-URL for upload (same shape the backend's
// image endpoints expect).
const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result)
  r.onerror = () => reject(new Error('Could not read that file.'))
  r.readAsDataURL(file)
})

export default function Script({ job, setJob, meta, onGenerate, go }) {
  // An acted scene has no narration and no still, and cites its references by
  // slot number, so it gets its own view. A film made ENTIRELY of them replaces
  // the narration-shaped Scenes tab with it; a mixed film keeps both.
  const acted = (s) => s.mode === 'dialogue' || s.mode === 'performance'
  const allActed = !!(job?.scenes || []).length && (job?.scenes || []).every(acted)
  const [view, setView] = useState(job ? 'scenes' : 'scripts')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  // Scripts tab
  const [savedScripts, setSavedScripts] = useState([])
  // Scripts-tab filters, kept in the URL (#/script?status=…&channel=…&style=…&rendered=…)
  // so they accumulate and survive back-navigation.
  const [scriptFilters, setScriptFilters] = useHashParams({ status: 'all', channel: '', style: '', rendered: '' })
  const [confirmDel, setConfirmDel] = useState('')

  // Shared (used across Cover + Scenes)
  const [style, setStyle] = useState(job?.style || '')
  const [resolution, setResolution] = useState(job?.resolution || meta.default_resolution || '')

  // Cover tab
  const [coverTitle, setCoverTitle] = useState(job?.title || '')
  const [description, setDescription] = useState('')
  const [coverUrl, setCoverUrl] = useState('')
  const [ytBusy, setYtBusy] = useState('')
  const [coverMsg, setCoverMsg] = useState('')
  const [coverHist, setCoverHist] = useState(null)
  const [coverEdit, setCoverEdit] = useState(false)
  const [coverEditErr, setCoverEditErr] = useState('')

  // Characters tab — per-script cast the LLM identified (lives in the work dir,
  // not the global catalogue). charBusy holds the char id currently mutating.
  const [characters, setCharacters] = useState(job?.characters || [])
  const [newsPeople, setNewsPeople] = useState(null)
  const [charBusy, setCharBusy] = useState('')
  const [charMsg, setCharMsg] = useState('')
  const [aliasDraft, setAliasDraft] = useState({})
  // Character look lightbox — { id, ver }: which character and which of its kept
  // look versions is shown full-resolution.
  const [charLightbox, setCharLightbox] = useState(null)
  // Named voices (per-character voice picker) + the global character catalogue
  // (their names are valid dialogue speakers too), refreshed when tabs change.
  const [voiceOpts, setVoiceOpts] = useState([])
  const [voiceMeta, setVoiceMeta] = useState({})
  const [globalCast, setGlobalCast] = useState([])
  const [castCatalogue, setCastCatalogue] = useState([])   // style catalogue, read-only
  const [castStyles, setCastStyles] = useState({ styles: [], defaultStyle: '' })
  useEffect(() => {
    api.getConfig().then((c) => {
      // /api/config nests the config under "config"; voices there are
      // {name,path,gender,age,accent} rows while top-level "voices" is names.
      const cfg = c?.config || c || {}
      setVoiceOpts((cfg.voices || []).map((v) => v?.name).filter(Boolean))
      setVoiceMeta(voiceMetaMap(cfg.voices))
      // Keep each character's home style so the speaker options can be
      // narrowed to the cast this job's style actually inherits.
      setGlobalCast((cfg.characters || [])
        .map((x) => ({ name: x?.name || '', style: x?.style || '' }))
        .filter((x) => x.name))
      setCastStyles({ styles: cfg.styles || [], defaultStyle: cfg.default_style || '' })
    }).catch(() => {})
  }, [view, job?.job_id])

  // Does this job's style perform its SILENT scenes on H3 (h3_silent_scenes)?
  // Those scenes are then staged exactly like the acted ones — same fields,
  // same portraits and reference images — so the editor shows them the same way.
  // (Keyed on the style NAME — see `styleKey` below, which the cast picker
  // shares; a loaded script keeps the visual-style TEXT in `style`.)
  const actedSilent = !!resolveStyle(castStyles.styles,
    job?.style_name || job?.style || castStyles.defaultStyle)?.h3_silent_scenes
  const someActed = (job?.scenes || []).some(acted)
  // Every scene that renders as an H3 take — the acted ones plus, when the
  // style performs them, the silent ones. Those takes are conditioned on
  // reference images, so this is what decides whether the film needs the
  // visuals wall (locations, wardrobe, stills) beside its characters.
  const someActedShape = (job?.scenes || []).some((s) => hasActedShape(s.mode, actedSilent, s.singing))

  // Story tab (story-first scripts only) — the prose draft the scenes come
  // from; null hides the tab (classic scripts 404 here). Chapters are editable:
  // Save persists edits into story.json (resume later); Divide turns the story
  // into scenes — in place for a fresh draft, or FORKING into a new script when
  // scenes already exist (so scene edits/previews are never clobbered).
  const [story, setStory] = useState(null)
  const [storyDrafts, setStoryDrafts] = useState({})   // chapter -> edited text
  const [storyMsg, setStoryMsg] = useState('')
  // Length control (minutes): editing it away from the story's own length
  // swaps Divide for "Redraft to N min" — a full prose retell at the new
  // length (the scene count then follows the narrator's cadence).
  // Set by the backend when the story was divided for chained H3 takes that
  // the style no longer chains (see _chain_plan_mismatch).
  const chainMismatch = story?.chain_mismatch || null
  const storyMinutes = (s) => s?.scene_plan?.minutes
    || Math.round(((Number(s?.n_scenes) || 6) * 9 / 60) * 100) / 100
  const [minutesTarget, setMinutesTarget] = useState('')
  const [confirmRedraft, setConfirmRedraft] = useState(false)
  useEffect(() => {
    setStory(null); setStoryDrafts({}); setStoryMsg(''); setMinutesTarget(''); setConfirmRedraft(false)
    if (job?.job_id) api.getStory(job.job_id)
      .then((s) => { setStory(s); setMinutesTarget(String(storyMinutes(s))) })
      .catch(() => setStory(null))
  }, [job?.job_id])
  // A song film's song (music-video format): caption + tagged lyrics the music
  // model sings. 404 for every other film — the tab simply doesn't appear.
  const [song, setSong] = useState(null)
  const sunoSong = song?.music_engine === 'suno'
  const musicVideo = !!song || job?.create_brief?.format === 'song'
    || (job?.scenes || []).some((s) => s.singing)
  const [songDraft, setSongDraft] = useState(null)   // {caption, lyrics} while editing
  const [songMsg, setSongMsg] = useState('')
  const [singersBusy, setSingersBusy] = useState(false)
  const [songVoiceSel, setSongVoiceSel] = useState('')  // "Sing this as" voice
  // How many performed scenes the song splits into. The film runs the SONG's
  // length, so this is the only division there is — same "Scenes" control as
  // every other film, just dividing a fixed length instead of a chosen one.
  const [scenesSong, setScenesSong] = useState(0)
  // How much a blunt ending is stretched by — as a padded tail, or as a longer
  // re-generation (both take the same number of seconds).
  const [extendSecs, setExtendSecs] = useState('3')
  const extendSecsN = Number(extendSecs)
  const extendOk = Number.isFinite(extendSecsN) && extendSecsN >= 0.5 && extendSecsN <= 30
  const songStudioOpened = useRef(false)
  const refreshSong = () => api.getSong(job.job_id).then(setSong).catch(() => setSong(null))
  useEffect(() => {
    setSong(null); setSongDraft(null); setSongMsg(''); songStudioOpened.current = false
    if (job?.job_id) api.getSong(job.job_id).then(setSong).catch(() => setSong(null))
  }, [job?.job_id])
  // Refresh only the choices: returning from Settings must preserve unsaved
  // lyrics, direction, vocalist and the user's explicit singer selection.
  const refreshSingers = async () => {
    setSingersBusy(true)
    try {
      const fresh = await api.getSong(job.job_id)
      setSong((cur) => cur ? { ...cur, singers: fresh.singers || [] } : cur)
    } catch (e) { setError(e.message) }
    finally { setSingersBusy(false) }
  }
  useEffect(() => {
    if (view !== 'song' || !job?.job_id) return
    let alive = true
    const reload = () => api.getSong(job.job_id)
      .then((fresh) => { if (alive) setSong((cur) => cur ? { ...cur, singers: fresh.singers || [], music_engine: fresh.music_engine } : cur) })
      .catch(() => {})
    reload()
    window.addEventListener('focus', reload)
    return () => { alive = false; window.removeEventListener('focus', reload) }
  }, [view, job?.job_id])
  // A song-first job lands here BEFORE any story or scenes exist — open
  // straight onto the studio, once.
  useEffect(() => {
    if (song && !(job?.scenes || []).length && !songStudioOpened.current) {
      songStudioOpened.current = true
      setView('song')
      if (song.voice && !songVoiceSel) setSongVoiceSel(song.voice)
      // Open on the count asked for at Create (0 = Auto), so the same choice
      // isn't made twice.
      const asked = Number(job?.create_brief?.n_scenes) || 0
      if (asked > 0 && !scenesSong) setScenesSong(asked)
    }
  }, [song])
  // A direction saved from the studio lands in create_brief.json server-side —
  // mirror it into the in-memory brief so the Brief button and "draft the
  // story" see it without a reload.
  const syncBriefTopic = (direction) => {
    const topic = (direction || '').trim()
      || (job.create_brief?.video_title || job.video_title || job.title || '').trim()
    if (!topic || topic === (job.create_brief?.topic || '')) return
    setJob({ ...job, create_brief: { ...(job.create_brief || {}), topic } })
  }
  const saveSong = async () => {
    setBusy('song-save'); setError(''); setSongMsg('')
    try {
      const cur = songDraft ?? song
      const s = await api.saveSong(job.job_id, cur.caption, cur.lyrics, cur.direction ?? null,
                                   cur.vocalist ?? null, cur.singer ?? null)
      setSong({ ...song, caption: s.caption, lyrics: s.lyrics,
                vocalist: s.vocalist ?? (cur.vocalist || ''),
                singer: s.singer ?? (cur.singer || ''),
                direction: s.direction ?? (cur.direction || '') })
      setSongDraft(null)
      syncBriefTopic(s.direction ?? cur.direction)
      setSongMsg('Song saved — the next generation sings this version.')
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  // Re-write the words or the sound with the LLM. The half that isn't being
  // re-written travels along as the editor shows it, so unsaved edits survive
  // — and both halves come back saved. The direction travels too: it is
  // persisted into the brief first, so it steers this re-write and the next.
  const regenSong = async (field, instruction) => {
    setBusy(`song-regen-${field}`); setError(''); setSongMsg('')
    try {
      const cur = songDraft ?? song
      const s = await api.regenSong(job.job_id, field, cur.caption, cur.lyrics,
                                    instruction, cur.direction ?? null, cur.vocalist ?? null,
                                    cur.singer ?? null)
      setSong({ ...song, caption: s.caption, lyrics: s.lyrics,
                vocalist: s.vocalist ?? (cur.vocalist || ''),
                singer: cur.singer ?? song.singer,
                direction: s.direction ?? (cur.direction || '') })
      setSongDraft(null)
      syncBriefTopic(s.direction ?? cur.direction)
      setSongMsg(field === 'lyrics'
        ? 'Lyrics re-written — generate the song again to hear them sung.'
        : 'Sound re-written — generate the song again to hear it.')
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  // Re-generate the song. `addSeconds` continues the take marked "In use"
  // that much: MiniMax Music 3 reuses the same seed at a longer length so
  // the song stays the same and only the new tail is generated; otherwise
  // it falls back to a fresh longer take. Either way the current one stays
  // in the version list.
  const generateSongTrack = async (addSeconds = 0, musicEngine = 'minimax-music3', sunoOptions) => {
    setBusy(musicEngine === 'suno' ? 'song-gen-suno' : addSeconds ? 'song-gen-longer' : 'song-gen'); setError(''); setSongMsg('')
    try {
      const cur = songDraft ?? song
      const s = await api.songGenerate({ work_dir: job.work_dir, caption: cur.caption,
                                         lyrics: cur.lyrics, voice: songVoiceSel,
                                         vocalist: cur.vocalist ?? null,
                                         singer: cur.singer ?? null,
                                         add_seconds: addSeconds, music_engine: musicEngine,
                                         suno_options: sunoOptions })
      setSongDraft(null); await refreshSong()
      setSongMsg(!addSeconds
        ? musicEngine === 'suno' ? 'Suno takes ready — preview them below, then use the take you want to download.'
          : 'Song generated with MiniMax Music 3 — listen below, re-voice it, or draft the story.'
        : s?.result?.extended
          ? `Same song, about ${addSeconds}s longer — the take you had is the context and is kept as-is; only the new ending is generated.`
            : `Sung again about ${addSeconds}s longer — this take can't be continued in place, so it's a fresh take. Pick whichever ends better below.`)
    } catch (e) {
      setError(e.message)
      if (musicEngine === 'suno') await api.getSong(job.job_id).then(setSong).catch(() => {})
      return false
    } finally { setBusy('') }
  }
  const importSunoTake = async (clipId) => {
    setBusy(`song-suno-import:${clipId}`); setError(''); setSongMsg('')
    try {
      await api.songSunoImport(job.job_id, clipId)
      await refreshSong()
      setSongMsg('Chosen Suno take imported and selected — listen below, re-voice it, or draft the story.')
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  // The other half of the same problem: keep this take and just give it a
  // proper ending — its last seconds fade out into a tail of silence.
  const extendSongTail = async () => {
    setBusy('song-extend'); setError(''); setSongMsg('')
    try {
      await api.songExtend(job.work_dir, extendSecsN)
      await refreshSong()
      setSongMsg(`Ending extended by ${extendSecsN}s — the abrupt take is still in the list below.`)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const convertSongVoice = async () => {
    setBusy('song-convert'); setError(''); setSongMsg('')
    try {
      await api.songConvert(job.work_dir, songVoiceSel)
      await refreshSong()
      setSongMsg(`Re-voiced as ${songVoiceSel} — listen and keep it, or pick an earlier version below.`)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const selectSongVersion = async (versionId) => {
    setBusy('song-select'); setError('')
    try { await api.songSelectVersion(job.job_id, versionId); await refreshSong() }
    catch (e) { setError(e.message) } finally { setBusy('') }
  }
  // Landing a song takes many takes and every one is kept — this is how the
  // ones nobody wants leave the list.
  const deleteSongVersion = async (versionId) => {
    setBusy('song-select'); setError(''); setSongMsg('')
    try { await api.songDeleteVersion(job.job_id, versionId); await refreshSong() }
    catch (e) { setError(e.message) } finally { setBusy('') }
  }
  // A song from the user's own files takes the place of the generated one — an
  // upload is a version like any other, so the take it replaces can be put back.
  const uploadSongFile = async (file) => {
    if (!file) return
    if (file.size > SONG_UPLOAD_MAX) {
      setError('That file is over 80 MB — upload an mp3, or a shorter track.'); return
    }
    setBusy('song-upload'); setError(''); setSongMsg('')
    try {
      await api.songUpload(job.work_dir, file.name, await fileToDataUrl(file))
      setSongDraft(null); await refreshSong()
      setSongMsg(`“${file.name}” is now the film’s song — write its lyrics above so the scenes follow the words, then draft the story.`)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const draftStoryFromSong = async () => {
    setBusy('song-story'); setError(''); setSongMsg('')
    try {
      const b = job.create_brief || {}
      const data = await api.generateStory({
        video_title: job.video_title || job.title || '',
        topic: b.topic || job.topic || '', minutes: b.minutes || 0,
        style_name: job.style_name || '', format: 'song',
        voice: b.voice || '', resolution: b.resolution || '',
        n_scenes: Number(scenesSong) || 0,   // 0 = Auto (the backend splits it)
        work_dir: job.work_dir,
      })
      setStory(data.story || null)
      setMinutesTarget(String(storyMinutes(data.story)))
      setView('story')
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const minutesTargetN = Number(minutesTarget)
  const minutesTargetOk = Number.isFinite(minutesTargetN) && minutesTargetN >= 0.25 && minutesTargetN <= 40
  const minutesTargetChanged = !!story && minutesTargetOk
    && Math.abs(minutesTargetN - storyMinutes(story)) > 0.01
  const storyChapters = () => (story?.chapters || []).map((c) => ({
    chapter: c.chapter, text: storyDrafts[c.chapter] ?? c.text,
  }))
  const saveStory = async () => {
    setBusy('story-save'); setError(''); setStoryMsg('')
    try {
      const s = await api.saveStory(job.job_id, storyChapters())
      setStory(s); setStoryDrafts({})
      setStoryMsg('Story saved — you can come back to it any time.')
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  // Redraft = rewrite the WHOLE prose story: at a new length (the Length box
  // moved), with the changes typed into "tell it how", or both. Either way the
  // draft is replaced, so the click asks for confirmation first; the
  // instruction waits with it.
  const [redraftInstruction, setRedraftInstruction] = useState('')
  const askRedraft = (instruction) => { setRedraftInstruction(instruction || ''); setConfirmRedraft(true) }
  const redraftStory = async () => {
    setBusy('story-redraft'); setError(''); setStoryMsg(''); setConfirmRedraft(false)
    try {
      const s = await api.redraftStory(job.job_id, {
        minutes: minutesTargetChanged ? minutesTargetN : 0,
        instruction: redraftInstruction,
        chapters: storyChapters(),
      })
      setStory(s); setStoryDrafts({}); setMinutesTarget(String(storyMinutes(s)))
      setRedraftInstruction('')
      setStoryMsg(`Story redrafted for ${fmtDuration(storyMinutes(s))} (${s.n_scenes} scenes) — review it, then divide into scenes.`)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  // replan: size the scenes from the style's current settings rather than the
  // plan stored when the story was drafted (the chain-mismatch fix below).
  const divideStory = async (replan = false) => {
    setBusy('story-divide'); setError(''); setStoryMsg('')
    try {
      const data = await api.divideStory({
        replan,
        work_dir: job.work_dir,
        chapters: storyChapters(),
        voice: job.voice || '',
        resolution: job.resolution || '',
        style_name: job.style_name || '',
        queue_item_id: job.queue_item_id || '',
        // Chosen at Create: skip the scene review and queue it once divided.
        auto_approve: !!job.create_brief?.auto_approve,
      })
      if (data.auto_approved) {
        go(data.started ? 'progress' : 'queue',
           data.started ? { workDir: data.started.work_dir || data.work_dir } : undefined)
        return
      }
      const forked = data.job_id !== job.job_id
      setJob({ ...job, ...data })
      if (!forked) {
        // same job: the job-load effect won't re-run, sync by hand
        setScenes(data.scenes || [])
        setCharacters(data.characters || [])
        api.getStory(data.job_id).then(setStory).catch(() => {})
        setView('scenes')
      }
      refreshScripts()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  // Back to the brief that made this film: Create, prefilled from the saved
  // create_brief, so the prompts and settings can be read, edited and run
  // again. Reachable from every view — a music video hands off to the Song tab
  // before a story exists, and its brief is otherwise nowhere to be seen.
  const editBrief = () => {
    const b = job.create_brief || {}
    // A music video has no narrator: its brief keeps the SINGING voice in
    // `voice`, so it goes back into the singing picker, not the narrator one.
    const isSong = (b.format || '') === 'song'
    go('create', {
      title: b.video_title || job.video_title || job.title || '',
      description: b.topic || job.topic || '',
      minutes: b.minutes || null,
      sceneCount: b.n_scenes ?? null,
      resolution: b.resolution || job.resolution || '',
      styleName: b.style_name || job.style_name || '',
      voice: isSong ? '' : (b.voice || job.voice || ''),
      songVoice: isSong ? (b.voice || '') : '',
      visualStyle: b.visual_style || '',
      format: b.format || '',
      autoApprove: b.auto_approve,
      queueItemId: job.queue_item_id || null,
    })
  }

  // Script critic (post-generation QC): rewrites weak narrations, deletes
  // redundant scenes, adds bridging scenes, reorders for flow. Run 1..5 passes
  // or until the critic proposes nothing (converged, capped server-side). The
  // script is snapshotted before every applied pass — restorable below.
  const [criticBusy, setCriticBusy] = useState(false)
  const [criticMsg, setCriticMsg] = useState('')
  const [criticPasses, setCriticPasses] = useState('1')   // '1'..'5' | 'auto'
  const [versions, setVersions] = useState([])
  const [versionSel, setVersionSel] = useState('')
  const refreshVersions = (jobId) => api.listScriptVersions(jobId)
    .then((d) => { setVersions(d.versions || []); setVersionSel((d.versions || [])[0]?.file || '') })
    .catch(() => setVersions([]))
  useEffect(() => { if (job?.job_id) refreshVersions(job.job_id); else setVersions([]) }, [job?.job_id])
  const runCritic = async () => {
    setCriticBusy(true); setError(''); setCriticMsg('')
    try {
      const r = await api.runCritic(job.job_id, {
        passes: criticPasses === 'auto' ? 1 : Number(criticPasses),
        untilConverged: criticPasses === 'auto',
      })
      setScenes(r.scenes || [])
      setCur((c) => Math.max(0, Math.min(c, (r.scenes || []).length - 1)))
      setVersions(r.versions || []); setVersionSel((r.versions || [])[0]?.file || '')
      const sum = (k) => r.passes.reduce((n, p) => n + (Array.isArray(p[k]) ? p[k].length : (p[k] || 0)), 0)
      const rewrites = sum('rewrites'), deleted = sum('deleted'), added = sum('added')
      const reordered = r.passes.some((p) => p.reordered)
      const parts = []
      if (rewrites) parts.push(`${rewrites} narration${rewrites === 1 ? '' : 's'} rewritten`)
      if (deleted) parts.push(`${deleted} scene${deleted === 1 ? '' : 's'} deleted`)
      if (added) parts.push(`${added} scene${added === 1 ? '' : 's'} added`)
      if (reordered) parts.push('scenes reordered')
      if (!parts.length) parts.push('no changes needed')
      const notes = r.passes[r.passes.length - 1]?.notes || []
      setCriticMsg(`Critic — ${r.passes.length} pass${r.passes.length === 1 ? '' : 'es'}`
        + `${r.converged ? ', converged' : ''}: ${parts.join(', ')}.`
        + (notes.length ? ` “${notes[0]}”` : ''))
    } catch (e) { setError(e.message) } finally { setCriticBusy(false) }
  }
  const restoreVersion = async () => {
    if (!versionSel) return
    setCriticBusy(true); setError(''); setCriticMsg('')
    try {
      const r = await api.restoreScriptVersion(job.job_id, versionSel)
      setScenes(r.scenes || [])
      setCur(0)
      setVersions(r.versions || [])
      setVersionSel((r.versions || [])[0]?.file || '')
      setCriticMsg('Script restored to the selected version (the pre-restore state was saved too).')
    } catch (e) { setError(e.message) } finally { setCriticBusy(false) }
  }

  // Scenes tab
  const [scenes, setScenes] = useState(job?.scenes || [])
  // The scenes were divided against the song on disk THEN; a take generated,
  // re-voiced, uploaded or picked since may be another length, and the scenes
  // do not follow it — the render stops on this before shooting anything, so
  // say it here first. Mirrors pipeline.performance.song_windows_past_track.
  const songFit = (() => {
    const dur = Number(song?.duration) || 0
    const windows = scenes.filter((s) => s.singing && Array.isArray(s.song_window) && s.song_window.length > 1)
    if (!dur || !windows.length) return null
    const end = Math.max(...windows.map((s) => Number(s.song_window[1]) || 0))
    const past = windows.filter((s) => Number(s.song_window[1]) > dur + 0.25).map((s) => s.id)
    if (past.length) {
      const which = past.length === 1 ? `scene ${past[0]}` : `scenes ${past[0]}–${past[past.length - 1]}`
      return { tone: 'warn', text: `The song in use is ${dur.toFixed(0)} s long but the scenes were divided for ${end.toFixed(0)} s of song — ${which} would perform past its end, and the render stops on it. Draft the story from this song again (${view === 'song' ? 'below' : 'Song tab'}) and divide it, or put the take the story was divided for back in use.` }
    }
    if (dur - end > 3) {
      return { tone: 'info', text: `The scenes cover ${end.toFixed(0)} s of the ${dur.toFixed(0)} s song in use — the film will end ${(dur - end).toFixed(0)} s before the song does. Draft the story from this song again to use all of it.` }
    }
    return null
  })()
  const [cur, setCur] = useState(0)
  // The acted STAGING for every scene this film shoots on H3 — resolved by the
  // backend with the renderer's own predicate and reference resolver, the same
  // payload the film edit screen's acted scene cards read, so what a scene card shows
  // is exactly what renders. Refreshed after any edit that can move a slot
  // (mode/cast/dialogue changes, character look/voice edits, first frames).
  const [perf, setPerf] = useState(null)
  const refreshPerf = () => {
    if (!job?.work_dir) return
    api.loadPerformanceScript(job.work_dir).then(setPerf).catch(() => {})
  }
  useEffect(() => { setPerf(null); refreshPerf() }, [job?.job_id])
  const [recreateTask, setRecreateTask] = useState(null)
  useEffect(() => {
    setRecreateTask(null)
    setBusy((current) => current.startsWith('recreate:') ? '' : current)
  }, [job?.job_id])
  useEffect(() => {
    if (!recreateTask) return undefined
    let stopped = false
    let timer
    const poll = async () => {
      try {
        const r = await api.filmTaskStatus(recreateTask.taskId)
        if (stopped) return
        if (r.status === 'done' || r.status === 'error' || r.status === 'cancelled') {
          if (r.status !== 'done') setError(r.error || 'Scene recreation cancelled')
          const fresh = await api.getScenes(job.job_id)
          if (stopped) return
          const scene = (fresh.scenes || []).find((s) => s.id === recreateTask.sceneId)
          if (scene) setScenes((arr) => arr.map((s) => s.id === scene.id
            ? { ...s, preview_path: scene.preview_path, has_preview: scene.has_preview, history: scene.history, cb: Date.now() }
            : s))
          refreshPerf()
          setRecreateTask(null)
          setBusy('')
        } else timer = setTimeout(poll, 3000)
      } catch (e) {
        if (!stopped) { setError(e.message); setRecreateTask(null); setBusy('') }
      }
    }
    poll()
    return () => { stopped = true; clearTimeout(timer) }
  }, [recreateTask, job?.job_id])
  const perfById = new Map((perf?.scenes || []).map((s) => [s.id, s]))
  const [lightbox, setLightbox] = useState(null)
  const [inpaint, setInpaint] = useState(null)   // scene INDEX being inpainted
  const [inpaintErr, setInpaintErr] = useState('')
  const [genAll, setGenAll] = useState(false)
  const [genAllMsg, setGenAllMsg] = useState('')
  const [regenStatus, setRegenStatus] = useState('')
  const [fieldBusy, setFieldBusy] = useState('')
  const [confirmDelScript, setConfirmDelScript] = useState(false)
  // Restyle modal: null when closed, else { styleName, style, repaintCast }.
  const [restyle, setRestyle] = useState(null)
  const [restyleMsg, setRestyleMsg] = useState('')
  const [confirmDelScene, setConfirmDelScene] = useState(null)  // scene INDEX pending delete

  // Sync state and switch to Cover when a new job loads
  useEffect(() => {
    setScenes(job?.scenes || [])
    setCharacters(job?.characters || [])
    setNewsPeople(null)
    setAliasDraft({})
    setCharMsg('')
    setCur(0)
    setStyle(job?.style || '')
    setResolution(job?.resolution || meta.config?.resolution || meta.default_resolution || '')
    setCoverTitle(job?.title || '')
    setDescription('')
    setCoverUrl('')
    setCoverMsg('')
    // A story draft (no scenes yet) opens straight into the Story view for
    // review + division; a script with scenes opens on the SCENES — what you
    // came to review. (Cover is the publishing step, and now sits last.)
    if (!job?.job_id) return
    const hasScenes = (job.scenes || []).length
    setView(hasScenes ? 'scenes' : 'story')
  }, [job?.job_id, meta.config?.resolution, meta.default_resolution])

  // Load saved description + cover whenever the Cover tab is opened. A fresh
  // script's description is written by a background task right after
  // generation, so if it isn't there yet keep polling briefly until it lands.
  useEffect(() => {
    if (view !== 'cover' || !job?.work_dir) return
    let alive = true
    let tries = 0
    let timer = null
    const load = async () => {
      try {
        const p = await api.ytPostPrefill(job.work_dir)
        if (!alive) return
        if (p.description) setDescription((cur) => cur || p.description)
        setCoverUrl(p.cover_url || '')
        api.coverHistory(job.work_dir).then((r) => { if (alive) setCoverHist(r.history) }).catch(() => {})
        if (!p.description && tries++ < 10) timer = setTimeout(load, 3000)
      } catch { /* prefill is best-effort */ }
    }
    load()
    return () => { alive = false; clearTimeout(timer) }
  }, [view, job?.work_dir])

  const refreshScripts = () => api.listJobs('scripts')
    .then((d) => setSavedScripts(d.scripts || []))
    .catch(() => {})
  useEffect(() => { refreshScripts() }, [])

  // Generate any missing scene previews as soon as the script loads.
  // An acted scene needs no first frame — it is conditioned on the character
  // portraits instead — and painting one anyway supersedes the scene's
  // location references (and resurrects a frame the user removed). Singing and
  // acted-silent scenes carry mode "silent", so the acted-SHAPE predicate, not
  // acted(), decides. A mixed film still needs its narrated ones.
  useEffect(() => {
    if (!job?.job_id || allActed) return
    if (!(job.scenes || []).some((s) => !s.has_preview && !hasActedShape(s.mode, actedSilent, s.singing))) return
    setGenAll(true)
    setGenAllMsg('Generating missing scene previews…')
    // Generate previews at the SAME resolution the render will use (what approve
    // sends), so the render reuses these images instead of regenerating them at a
    // different size. Mirrors the `resolution` state init below.
    api.generateAllPreviews(job.job_id, job.resolution || meta.config?.resolution || meta.default_resolution || '', job.style || '')
      .then((r) => {
        if (r.scenes) setScenes((prev) => prev.map((s) => {
          const u = r.scenes.find((x) => x.id === s.id)
          return u ? { ...s, preview_path: u.preview_path, has_preview: u.has_preview, history: u.history } : s
        }))
      })
      .catch((e) => setError(e.message))
      .finally(() => setGenAll(false))
  }, [job?.job_id])

  // The job snapshot's cast can be stale: story division persists the
  // identified characters server-side WITHOUT changing job_id (so the sync
  // effect above never re-seeds), and background passes keep adding looks.
  // Re-pull the list from the server whenever the tab is opened.
  const reloadCharacters = () => api.scriptCharacters(job.job_id)
    .then((r) => { setCharacters(r.characters || []); setCastCatalogue(r.catalogue || []); setNewsPeople(r.news_people || null) })
    .catch(() => { /* keep the snapshot */ })
  useEffect(() => {
    // Not gated on the Characters tab: the Scenes tab's staging needs the
    // catalogue portraits too (most casts are catalogue members).
    if (!job?.job_id) return
    let alive = true
    api.scriptCharacters(job.job_id)
      .then((r) => { if (alive) { setCharacters(r.characters || []); setCastCatalogue(r.catalogue || []); setNewsPeople(r.news_people || null) } })
      .catch(() => { /* keep the snapshot */ })
    return () => { alive = false }
  }, [view, job?.job_id])

  // Character look images are rendered by a background task right after the
  // script is created, so on the Characters tab keep polling briefly while any
  // character is still missing its look. Skips while the user is mid-edit.
  useEffect(() => {
    if (view !== 'characters' || !job?.job_id) return
    if (charBusy) return
    if (!characters.some((c) => !c.has_image)) return
    let alive = true
    let tries = 0
    let timer = null
    const poll = async () => {
      try {
        const r = await api.scriptCharacters(job.job_id)
        if (!alive) return
        setCharacters(r.characters || [])
        setNewsPeople(r.news_people || null)
        if ((r.characters || []).some((c) => !c.has_image) && tries++ < 12) timer = setTimeout(poll, 4000)
      } catch { /* best-effort */ }
    }
    timer = setTimeout(poll, 4000)
    return () => { alive = false; clearTimeout(timer) }
  }, [view, job?.job_id, characters, charBusy])

  // ── Scripts tab ──────────────────────────────────────────────────────────────
  // Drop a loaded/duplicated script into the editor (fills voice/resolution
  // defaults the render needs). The job-id effect above switches to the Cover tab.
  const applyLoaded = (loaded) => setJob({
    ...loaded,
    voice: loaded.voice || meta.config?.default_voice || '',
    resolution: loaded.resolution || meta.config?.resolution || meta.default_resolution || '',
  })

  const loadScript = async (workDir) => {
    setBusy('load:' + workDir); setError('')
    try { applyLoaded(await api.loadScript(workDir)) }
    catch (e) { setError(e.message) } finally { setBusy('') }
  }

  // Copy this script into a fresh work dir and open the copy, so rendering it
  // again produces a new film without overwriting the original.
  const duplicateScript = async (workDir) => {
    setBusy('dup:' + workDir); setError('')
    try {
      applyLoaded(await api.duplicateScript(workDir))
      await refreshScripts()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  // Swap this script's visual style in place: every prompt loses the old style
  // sentence and gains the new one, and the previews/first frames/cover (and,
  // if ticked, the cast's looks) painted in the old style are retired so the
  // render paints the new one. Everything else — narration, scenes, cast — stays.
  const openRestyle = () => {
    const name = job?.style_name || castStyles.defaultStyle
    setRestyle({ styleName: name, style: job?.style || resolveStyle(castStyles.styles, name)?.visual_style || '', repaintCast: true })
  }
  const applyRestyle = async () => {
    if (!job || !restyle) return
    setBusy('restyle'); setError(''); setRestyleMsg('')
    try {
      const r = await api.restyleJob(job.job_id, {
        style_name: restyle.styleName, style: restyle.style, repaint_cast: restyle.repaintCast,
      })
      applyLoaded(r)
      // Same job id, so the job-sync effect above won't re-seed — refresh the
      // editor's scene/cast/style state from the restyled payload by hand.
      setScenes(r.scenes || [])
      setCharacters(r.characters || [])
      setStyle(r.style || '')
      setRestyle(null)
      const n = (r.retired || []).length
      const asWhat = r.style_name === NO_STYLE ? 'with your own look' : `as “${r.style_name}”`
      setRestyleMsg(`Restyled ${asWhat}${n ? ` — ${n} image${n === 1 ? '' : 's'} retired (kept as versions) so the render paints the new look` : ''}. Approve to render.`)
      await refreshScripts()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const deleteScript = async (workDir) => {
    setBusy('del:' + workDir); setError('')
    try {
      await api.deleteJob(workDir)
      setConfirmDel('')
      if (job?.work_dir === workDir) setJob(null)
      await refreshScripts()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  // ── Cover tab ─────────────────────────────────────────────────────────────────
  const regenTitle = async (instruction = '') => {
    setYtBusy('title'); setError('')
    try {
      const r = await api.ytPostTitle(job.work_dir, coverTitle || job.title || '', instruction)
      setCoverTitle(r.title || '')
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const genDescription = async () => {
    setYtBusy('desc'); setError(''); setCoverMsg('')
    try {
      const r = await api.ytDescribe({ work_dir: job.work_dir, title: coverTitle || job.title || '' })
      setDescription(r.description || '')
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  // Persist the edited title + description back to the script so they survive a
  // reload and feed render/publish; also updates the in-memory job so Approve
  // (which sends job.title) renders with the edited title.
  const saveCover = async () => {
    setBusy('savecover'); setError(''); setCoverMsg('')
    try {
      const title = coverTitle.trim()
      await api.ytPostSave({ work_dir: job.work_dir, title, description, queue_item_id: job.queue_item_id || '' })
      setJob({ ...job, title, video_title: title })
      setCoverMsg('Title and description saved.')
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const regenCover = async (instruction = '') => {
    setYtBusy('cover'); setError('')
    let pollTimer = null
    try {
      const { task_id: tid } = await api.ytCover({ work_dir: job.work_dir, title: coverTitle || job.title || '', resolution, instruction })
      await new Promise((resolve, reject) => {
        const check = async () => {
          try {
            const s = await api.ytCoverStatus(tid)
            if (s.status === 'succeeded') { setCoverUrl(s.cover_url || ''); if (s.history) setCoverHist(s.history); resolve() }
            else if (s.status === 'failed_terminal') reject(new Error(s.error || 'Cover generation failed'))
            else pollTimer = setTimeout(check, 2000)
          } catch (e) { reject(e) }
        }
        check()
      })
    } catch (e) { setError(e.message) } finally {
      clearTimeout(pollTimer)
      setYtBusy('')
    }
  }

  // Pick a kept cover version, or masked-edit the cover with the style's edit engine.
  const selectCover = async (versionId) => {
    setYtBusy('cover'); setError('')
    try {
      const r = await api.coverSelect(job.work_dir, versionId)
      setCoverUrl(r.cover_url || ''); setCoverHist(r.history)
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const deleteCover = async (versionId) => {
    setYtBusy('cover'); setError('')
    try {
      const r = await api.coverDelete(job.work_dir, versionId)
      setCoverHist(r.history)
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const applyCoverEdit = async (mask, editPrompt, denoise) => {
    setYtBusy('coveredit'); setCoverEditErr('')
    try {
      const r = await api.coverInpaint(job.work_dir, mask, editPrompt, denoise)
      setCoverUrl(r.cover_url || ''); setCoverHist(r.history); setCoverEdit(false)
    } catch (e) { setCoverEditErr(e.message) } finally { setYtBusy('') }
  }

  const deleteCurrent = async () => {
    setBusy('delete'); setError('')
    try {
      await api.deleteJob(job.work_dir)
      setJob(null)
      setView('scripts')
      await refreshScripts()
    } catch (e) { setError(e.message); setBusy('') }
  }

  const regenAll = async () => {
    setGenAll(true)
    setGenAllMsg('Regenerating all scene images — this may take several minutes…')
    setError('')
    setRegenStatus('')
    try {
      const r = await api.regenAllPreviews(job.job_id, resolution, style)
      if (r.scenes) setScenes((prev) => prev.map((s) => {
        const u = r.scenes.find((x) => x.id === s.id)
        return u ? { ...s, preview_path: u.preview_path, has_preview: u.has_preview, history: u.history, cb: Date.now() } : s
      }))
      const generated = r.generated ?? 0
      const failedCount = r.failed?.length ?? 0
      setRegenStatus(r.skipped
        ? `Nothing to regenerate — ${r.skipped}.`
        : failedCount > 0
          ? `Regenerated ${generated} scene image${generated !== 1 ? 's' : ''} (${failedCount} failed)`
          : `Regenerated ${generated} scene image${generated !== 1 ? 's' : ''}`)
    } catch (e) { setError(e.message) } finally { setGenAll(false) }
  }

  // ── Scenes tab ────────────────────────────────────────────────────────────────
  // Every scene renders as its own card, so the handlers take the scene INDEX
  // rather than closing over a single "current" one. `cur` remains only as the
  // scene the lightbox / inpaint modal is on.
  const total = scenes.length
  const d = scenes[cur] || {}
  const setField = (idx, k, v) => setScenes((arr) => arr.map((s, i) => i === idx ? { ...s, [k]: v } : s))
  const patchScene = (idx, patch) => setScenes((arr) => arr.map((s, i) => i === idx ? { ...s, ...patch } : s))
  const aspect = (() => { const m = /\((\d+)[×x](\d+)\)/.exec(resolution || ''); return m ? `${m[1]} / ${m[2]}` : '16 / 9' })()
  const imgUrl = (s) => (s && s.preview_path) ? fileUrl(s.preview_path) + (s.cb ? `&t=${s.cb}` : '') : ''

  // ── Lightbox (enlarged scene image) ──────────────────────────────────────────
  // The enlarged image always shows the CURRENT scene — stepping left/right moves
  // the page's scene too (same as clicking a thumb), so closing the lightbox on a
  // bad image leaves you on that scene's editor. `lightbox` is { ver }: which of
  // the scene's generated image versions is enlarged; up/down step between those.
  const selVerIdx = (s) => {
    const vs = s?.history?.versions || []
    const i = vs.findIndex((v) => v.id === s?.history?.selected)
    return i < 0 ? 0 : i
  }
  const openLightbox = (idx) => {
    lbCur.current = idx
    setCur(idx)
    setLightbox({ ver: selVerIdx(scenes[idx]) })
  }
  // A held arrow key fires faster than React re-renders, so stepping reads the
  // scene it is on from a ref — reading `cur` would make every repeat start from
  // the same index and collapse the whole burst into one step.
  const lbCur = useRef(cur)
  useEffect(() => { lbCur.current = cur }, [cur])
  const lbMove = (delta) => {
    const from = lbCur.current
    const ns = Math.min(total - 1, Math.max(0, from + delta))
    if (ns === from) return
    lbCur.current = ns
    setLightbox({ ver: selVerIdx(scenes[ns]) })
    // Save the scene being left and move the page with the image, exactly like
    // `move` — but without awaiting the save, so the next press isn't held up.
    persist(from)
    setConfirmDelScene(null)
    setCur(ns)
  }
  const lbVerMove = (delta) => setLightbox((lb) => {
    if (!lb) return lb
    const vs = d?.history?.versions || []
    const nv = Math.min(vs.length - 1, Math.max(0, lb.ver + delta))
    return nv === lb.ver ? lb : { ...lb, ver: nv }
  })
  const lbArrow = (icon, title, disabled, onPress, pos) => (
    <button type="button" title={title} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onPress() }}
      style={{ ...LB_BTN, ...pos, opacity: disabled ? 0.28 : 1, cursor: disabled ? 'default' : 'pointer' }}>
      <Icon name={icon} />
    </button>
  )

  // Arrow keys navigate the enlarged image; Escape closes it. Active only while open.
  useEffect(() => {
    if (!lightbox) return
    const onKey = (e) => {
      const k = e.key
      if (k === 'ArrowLeft') { e.preventDefault(); lbMove(-1) }
      else if (k === 'ArrowRight') { e.preventDefault(); lbMove(1) }
      else if (k === 'ArrowUp') { e.preventDefault(); lbVerMove(-1) }
      else if (k === 'ArrowDown') { e.preventDefault(); lbVerMove(1) }
      else if (k === 'Escape') { e.preventDefault(); setLightbox(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox, scenes, total, cur])

  const lbVersions = lightbox ? (d.history?.versions || []) : []
  const lbMulti = lbVersions.length > 1
  const lbSrc = lightbox
    ? (lbMulti && lbVersions[lightbox.ver] ? fileUrl(lbVersions[lightbox.ver].path) : imgUrl(d))
    : ''

  const regenField = async (idx, field, instruction = '') => {
    const s = scenes[idx]
    if (!s) return
    setFieldBusy(`${idx}:${field}`); setError('')
    try {
      const r = await api.regenField(job.job_id, s.id, field, {
        title: s.title || '', narration: s.narration || '',
        image_prompt: s.image_prompt || '', video_prompt: s.video_prompt || '',
        instruction,
      })
      setField(idx, field, r.value)
    } catch (e) { setError(e.message) } finally { setFieldBusy('') }
  }

  const fieldLabel = (idx, text, field, icon) => (
    <RegenLabel icon={icon} busy={fieldBusy === `${idx}:${field}`}
      onRegen={(instr) => regenField(idx, field, instr)} chips={REGEN_CHIPS[field]}>{text}</RegenLabel>
  )

  const persist = async (idx = cur, override = null) => {
    const s = override || scenes[idx]
    if (!s) return
    try {
      const r = await api.saveScene(job.job_id, s.id, {
        title: s.title || '', image_prompt: s.image_prompt || '',
        video_prompt: s.video_prompt || '', narration: s.narration || '',
        tts_text: s.tts_text || '',
        mode: s.mode || 'narration', lines: s.lines || [], duration: s.duration || 0,
        // Acted-scene fields — the server assembles the video prompt from these.
        setting: s.setting ?? null, camera: s.camera ?? null,
        soundscape: s.soundscape ?? null, cast: s.cast ?? null,
        beats: s.beats ?? null, seconds: s.seconds ?? null,
        no_wardrobe: !!s.no_wardrobe,
        continues_previous: !!s.continues_previous,
        no_first_frame: !!s.no_first_frame,
        face_repair_mode: s.face_repair_mode || 'inherit',
        // Singing scenes: the sung lines and their in-clip times, edited in
        // the staging panel below the soundtrack slice.
        sings: s.sings ?? null, line_times: s.line_times ?? null,
      })
      // The server rebuilt the prompt (and narration) from the fields — adopt
      // its copy so the read-only prompt on screen is exactly what renders.
      const fresh = (r?.scene && r.scene.id === s.id) ? r.scene : null
      if (fresh) setScenes((arr) => arr.map((x, i) => (i === idx ? { ...x, ...fresh } : x)))
      // Mode/cast/dialogue edits move reference slots — keep the staging honest.
      refreshPerf()
      return true
    } catch (e) { setError(e.message); return false }
  }

  // Pin / unpin the assembled prompt for an acted scene.
  const savePromptOverride = async (idx, text) => {
    const s = scenes[idx]
    if (!s) return
    try {
      const r = await api.saveScene(job.job_id, s.id, {
        title: s.title || '',
        // A dialogue scene renders no image; a performed silent one opens on the
        // frame its image prompt paints, so pinning a prompt must not wipe it.
        image_prompt: isActedMode(s.mode) ? '' : (s.image_prompt || ''),
        video_prompt: s.video_prompt || '',
        narration: s.narration || '', mode: s.mode || 'dialogue', prompt: text,
      })
      const fresh = (r?.scene && r.scene.id === s.id) ? r.scene : null
      if (fresh) setScenes((arr) => arr.map((x, i) => (i === idx ? { ...x, ...fresh } : x)))
      refreshPerf()
    } catch (e) { setError(e.message) }
  }

  // Dialogue speakers: the script's own cast plus the catalogue characters the
  // job's style inherits — the global pool and its style lineage (mirrors the
  // backend's _style_characters; the resolver falls back to catalogue
  // portraits/voices). The shot editing itself lives in SceneTypeControls.
  // Keyed on the style's NAME: a script loaded from disk keeps that in
  // `style_name` and its visual-style TEXT in `style`, and matching the text
  // against the hierarchy offered none of the style's own cast.
  const styleKey = job?.style_name || job?.style || castStyles.defaultStyle
  const castStyle = castStyles.styles.find((s) => s.name === styleKey)
  const lineageNames = new Set(styleLineage(castStyles.styles, styleKey).map((s) => s.name))
  // "(none)" imposes no STYLE cast but still sees the global pool — mirrors
  // the backend's _style_characters, whose resolver casts those at render.
  const styleCast = styleKey === '(none)'
    ? globalCast.filter((x) => !x.style).map((x) => x.name)
    : globalCast.filter((x) => castStyle?.exclude_inherited_characters
      ? x.style === styleKey
      : !x.style || lineageNames.has(x.style)).map((x) => x.name)
  const castOpts = [...new Set([...characters.map((c) => c.name), ...styleCast])].filter(Boolean)

  // Jump the page to a scene's card (the thumbnail rail's click action).
  const jumpTo = (idx) => {
    setCur(idx)
    const s = scenes[idx]
    if (s) document.getElementById(`scene-card-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Structural edits (issue #193): the backend renumbers scene ids to 1..N and
  // returns the fresh list, so replace state wholesale. Every thumb gets a new
  // cache-buster — renaming scene files reuses previously-served URLs.
  const applyStructure = (r, focusIdx) => {
    const fresh = (r.scenes || []).map((s) => ({ ...s, cb: Date.now() }))
    setScenes(fresh)
    setCur(Math.max(0, Math.min(focusIdx, fresh.length - 1)))
    setConfirmDelScene(null)
    refreshPerf()
  }

  const addSceneAfter = async (idx) => {
    setBusy('structure'); setError('')
    try {
      await persist(idx)
      const r = await api.addScene(job.job_id, scenes[idx]?.id || 0)
      applyStructure(r, idx + 1)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const deleteScene = async (idx) => {
    setBusy('structure'); setError('')
    try {
      const r = await api.deleteScene(job.job_id, scenes[idx].id)
      applyStructure(r, idx)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const moveScene = async (idx, di) => {
    const to = idx + di
    if (to < 0 || to >= total) return
    setBusy('structure'); setError('')
    try {
      await persist(idx)
      const order = scenes.map((s) => s.id)
      ;[order[idx], order[to]] = [order[to], order[idx]]
      const r = await api.reorderScenes(job.job_id, order)
      applyStructure(r, to)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const regen = async (idx, instruction = '') => {
    setBusy(`preview:${idx}`); setError('')
    try {
      await persist(idx)
      const r = await api.regenPreview(job.job_id, scenes[idx].id, resolution, style, instruction)
      setScenes((arr) => arr.map((s, i) => i === idx ? { ...s, preview_path: r.preview_path, has_preview: true, history: r.history, no_first_frame: false, cb: Date.now() } : s))
      refreshPerf()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const selectVersion = async (idx, versionId) => {
    setBusy(`preview:${idx}`); setError('')
    try {
      const r = await api.selectPreview(job.job_id, scenes[idx].id, versionId)
      setScenes((arr) => arr.map((s, i) => i === idx ? { ...s, preview_path: r.preview_path, has_preview: true, history: r.history, no_first_frame: false, cb: Date.now() } : s))
      refreshPerf()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const deleteVersion = async (idx, versionId) => {
    setBusy(`preview:${idx}`); setError('')
    try {
      const r = await api.deletePreview(job.job_id, scenes[idx].id, versionId)
      setScenes((arr) => arr.map((s, i) => i === idx ? { ...s, history: r.history } : s))
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  // `inpaint` holds the INDEX of the scene being edited (null when closed).
  const applyInpaint = async (mask, editPrompt, denoise) => {
    const idx = inpaint
    setBusy('inpaint'); setInpaintErr('')
    try {
      const r = await api.inpaintScene(job.job_id, scenes[idx].id, mask, editPrompt, denoise)
      setScenes((arr) => arr.map((s, i) => i === idx ? { ...s, preview_path: r.preview_path, has_preview: true, history: r.history, cb: Date.now() } : s))
      setInpaint(null)
      refreshPerf()
    } catch (e) { setInpaintErr(e.message) } finally { setBusy('') }
  }

  // Remove a scene's painted first frame — the take then renders from
  // portraits and visuals alone. The removal STICKS: the server records
  // "no first frame" on the scene, so the render no longer repaints one.
  // Regenerating the image (or picking a kept version) clears it again.
  const removeFirstFrame = async (idx) => {
    setError('')
    try {
      await api.removeScenePreview(job.job_id, scenes[idx].id)
      setScenes((arr) => arr.map((x, j) => (j === idx ? { ...x, has_preview: false, preview_path: '', no_first_frame: true } : x)))
      refreshPerf()
    } catch (e) { setError(e.message) }
  }

  // The same state as Remove first frame, shown as a switch — so a scene that
  // never had an image can be set to take none, and one that has an image can
  // keep it on file (and in history) while the take opens on its references.
  const setNoFirstFrame = async (idx, on) => {
    const ns = { ...scenes[idx], no_first_frame: on }
    setScenes((arr) => arr.map((x, j) => (j === idx ? ns : x)))
    await persist(idx, ns)
    refreshPerf()
  }

  // Re-shot a scene? The published final still holds the old take until the
  // film is reassembled — same action the film edit screen offers.
  const [assembling, setAssembling] = useState(false)
  const [assembleMsg, setAssembleMsg] = useState('')
  const reassemble = async () => {
    setAssembling(true); setError(''); setAssembleMsg('')
    try {
      const r = await api.reassembleFilm(job.work_dir)
      setAssembleMsg(`Film reassembled from ${r.scene_count} scene(s).${r.note ? ' ' + r.note : ''}`)
    } catch (e) { setError(e.message) } finally { setAssembling(false) }
  }

  // One scene, one card — EVERY scene of the film, in order, whatever its
  // mode. The fields (left) are the single editor; an acted scene also carries
  // its resolved staging (cast slots, references, takes) on the same card,
  // read from the renderer's own payload, so there is no separate acted view
  // to fall out of sync with. A plain function (not a component) so React
  // keeps the DOM — and the focused input — across re-renders.
  const renderSceneCard = (s, i) => {
    const acted = perfById.get(s.id)  // present when this scene renders as an H3 take
    const actedShape = hasActedShape(s.mode, actedSilent, s.singing)
    const previewBusy = busy === `preview:${i}`
    const wpm = job?.create_brief?.scene_plan?.wpm || 150
    const words = String(s.narration || '').split(/\s+/).filter(Boolean).length
    const durChip = actedShape
      ? `${Math.round((acted?.seconds ?? s.seconds ?? s.duration) || 10)}s`
      : words ? `~${Math.max(1, Math.round(words / wpm * 60))}s` : '~12s'
    const modeChip = s.singing ? '♪ music video'
      : isActedMode(s.mode) ? 'acted'
        : s.mode === 'silent' ? (actedShape ? 'silent · acted' : 'silent') : 'narration'
    const rewrite = async (instr, recreate = false) => {
      setBusy(recreate ? `recreate:${s.id}` : 'acted-regen'); setError('')
      let queued = false
      try {
        if (!await persist(i)) return
        const r = await api.regenActedScene(job.job_id, s.id, instr, recreate)
        if (r?.scene) setScenes((arr) => arr.map((x, j) => (j === i ? { ...x, ...r.scene } : x)))
        if (r.task_id) {
          queued = true
          setRecreateTask({ taskId: r.task_id, sceneId: s.id })
        }
        refreshPerf()
      } catch (e) { setError(e.message) } finally { if (!queued) setBusy('') }
    }
    const rewriteButton = (
      <div className="row gap-8 row--wrap">
        <GuidedRegenButton variant="ghost" icon="rotate-right"
          label="Rewrite scene" busyLabel="Rewriting…"
          busy={busy === 'acted-regen'} disabled={!!busy}
          chips={s.singing
            ? ['Nobody sings in this shot', 'More movement', 'Closer in', 'Different setting']
            : s.mode === 'silent'
              ? ['Slower', 'More movement', 'Closer in', 'Different setting']
              : ['Funnier', 'Simpler words', 'More back-and-forth', 'Different setting']}
          onRegen={rewrite} />
        <GuidedRegenButton variant="ghost" icon="wand-magic-sparkles"
          label="Recreate scene" busyLabel="Recreating…"
          busy={busy === `recreate:${s.id}`} disabled={!!busy}
          chips={['A completely different setting', 'A different visual idea', 'Simpler staging']}
          placeholder="Describe the replacement scene…"
          onRegen={(instr) => rewrite(instr, true)} />
      </div>
    )
    return (
      <Card span={12} key={s.id} id={`scene-card-${s.id}`} className="reveal reveal-d2">
        <fieldset disabled={busy === `recreate:${s.id}`}
          style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <div className="row center between row--wrap gap-10">
          <div className="row center gap-10">
            <span className="h-title">Scene {i + 1}<span className="muted" style={{ fontWeight: 400 }}> / {total}</span></span>
            <Chip tone="accent" dot>{durChip}</Chip>
            <Chip>{modeChip}</Chip>
          </div>
          <div className="row center gap-8">
            <Button variant="quiet" icon="arrow-up" title="Move this scene earlier"
              disabled={i === 0 || !!busy} onClick={() => moveScene(i, -1)} />
            <Button variant="quiet" icon="arrow-down" title="Move this scene later"
              disabled={i >= total - 1 || !!busy} onClick={() => moveScene(i, 1)} />
            <Button variant="ghost" icon="plus" disabled={!!busy} onClick={() => addSceneAfter(i)}>
              {busy === 'structure' ? 'Working…' : 'Add scene'}
            </Button>
            {confirmDelScene === i ? (
              <>
                <Button variant="danger" icon="trash-can" disabled={!!busy} onClick={() => deleteScene(i)}>Confirm delete</Button>
                <Button variant="ghost" disabled={!!busy} onClick={() => setConfirmDelScene(null)}>Cancel</Button>
              </>
            ) : (
              <Button variant="quiet" icon="trash-can" title="Delete this scene"
                disabled={total <= 1 || !!busy} onClick={() => setConfirmDelScene(i)} />
            )}
          </div>
        </div>

        <div className="row gap-24 mt-24 row--wrap" style={{ alignItems: 'flex-start' }}>
          {/* ── The scene's fields — the single editor for every mode ── */}
          <div className="stack gap-22" style={{ flex: '1 1 480px', minWidth: 0 }}>
            <Field label={fieldLabel(i, 'Scene title', 'title')}>
              <input className="input" value={s.title || ''} onChange={(e) => setField(i, 'title', e.target.value)} onBlur={() => persist(i)} />
            </Field>

            <SceneTypeControls scene={s} castOpts={castOpts} actedSilent={actedSilent}
              isFirst={i === 0}
              onChange={(patch, commit) => { patchScene(i, patch); if (commit) persist(i, { ...scenes[i], ...patch }) }}
              onCommit={() => persist(i)}
              onConvert={async (m) => {
                setError('')
                try {
                  const r = await api.convertSceneMode(job.job_id, s.id, m)
                  if (r?.scene) setScenes((arr) => arr.map((x, j) => (j === i ? { ...x, ...r.scene } : x)))
                  refreshPerf()
                } catch (e) { setError(e.message) }
              }} />

            <Field label="H3 face repair">
              <select className="select" value={s.face_repair_mode || 'inherit'} onChange={(e) => {
                const face_repair_mode = e.target.value
                setField(i, 'face_repair_mode', face_repair_mode)
                persist(i, { ...s, face_repair_mode })
              }}>
                <option value="inherit">Style default</option>
                <option value="off">Off</option>
                <option value="auto">Automatic (small faces)</option>
                <option value="on">On</option>
              </select>
            </Field>

            {(s.mode || 'narration') === 'narration' && (
              <Field label={fieldLabel(i, 'Narration', 'narration', 'microphone-lines')}>
                <textarea className="textarea" rows={4} value={s.narration || ''} onChange={(e) => setField(i, 'narration', e.target.value)} onBlur={() => persist(i)} />
              </Field>
            )}

            {(s.mode || 'narration') === 'narration' && (s.tts_text || '').trim() && (
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                <Icon name="microphone-lines" /> Spoken text is split from the narration (set on the film's
                edit screen) — the voice reads: “{s.tts_text}”{' '}
                <button type="button" style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontSize: 'inherit' }}
                  onClick={() => { const ns = { ...scenes[i], tts_text: '' }; setField(i, 'tts_text', ''); persist(i, ns) }}>
                  Unsplit — speak the narration
                </button>
              </div>
            )}

            {isActedMode(s.mode) ? (
              <>
                <div>
                  {rewriteButton}
                  <div className="muted mt-8" style={{ fontSize: 12 }}>
                    Rewrite changes the script only. Recreate writes new image text and makes a new frame
                    and video. It respects No first frame and keeps earlier images and takes in history.
                  </div>
                </div>
                <ActedPrompt prompt={s.video_prompt || ''} edited={!!s.prompt_edited}
                  refs={acted?.pictures || (s.cast || []).map((n, j) => ({ slot: j + 1, name: n }))}
                  audios={acted?.audios || []}
                  onSave={(text) => savePromptOverride(i, text)}
                  onRebuild={() => savePromptOverride(i, '')} />
              </>
            ) : (
              <>
                <Field label={fieldLabel(i, 'Image prompt', 'image_prompt', 'image')}
                  hint={actedShape
                    ? 'FLUX — the frame this take opens on.'
                    : 'FLUX — static, highly detailed.'}>
                  <textarea className="textarea" rows={4} value={s.image_prompt || ''} onChange={(e) => setField(i, 'image_prompt', e.target.value)} onBlur={() => persist(i)} />
                </Field>
                <Field label={fieldLabel(i, 'Video prompt', 'video_prompt', 'film')}
                  hint={actedShape
                    ? 'Stands in as the setting while the Setting field above is empty.'
                    : 'For the video engine (LTX / MiniMax H3) — motion & camera.'}>
                  <textarea className="textarea" rows={5} value={s.video_prompt || ''} onChange={(e) => setField(i, 'video_prompt', e.target.value)} onBlur={() => persist(i)} />
                </Field>
                {actedShape && (
                  <>
                    <div>
                      {rewriteButton}
                      <div className="muted mt-8" style={{ fontSize: 12 }}>
                        Rewrite changes the script only. Recreate writes new image text and makes a new frame
                        and video. It respects No first frame, keeps song timing and saves earlier takes.
                      </div>
                    </div>
                    {/* The performed silent take's own H3 prompt, assembled from
                        the fields above — the same view a dialogue scene gets. */}
                    <ActedPrompt label="Acted prompt" prompt={s.acted_prompt || ''} edited={!!s.prompt_edited}
                      refs={acted?.pictures || (s.cast || []).map((n, j) => ({ slot: j + 1, name: n }))}
                      audios={acted?.audios || []}
                      onSave={(text) => savePromptOverride(i, text)}
                      onRebuild={() => savePromptOverride(i, '')} />
                  </>
                )}
              </>
            )}
          </div>

          {/* ── First frame ── */}
          <div className="stack gap-16" style={{ flex: '0 1 300px', minWidth: 240 }}>
            <div>
              <span className="label-sm">First frame</span>
              {isActedMode(s.mode) && (
                <div className="muted mt-8" style={{ fontSize: 12, lineHeight: 1.5 }}>
                  Optional for an acted scene: painted from the <strong>setting</strong> with
                  the cast anchored to their portraits, and passed to the take as its
                  opening-composition reference — it anchors the space and framing
                  (faces and voices still come from their own references).
                </div>
              )}
              {continuationHonoured(s, scenes[i - 1], actedSilent) && (
                <ContinuationFrameNote acted={actedShape} />
              )}
              <div className="mt-16" onClick={() => s.has_preview && openLightbox(i)}
                style={{ position: 'relative', borderRadius: 'var(--r-md)', overflow: 'hidden', aspectRatio: aspect, background: 'var(--paper-2)', cursor: s.has_preview ? 'zoom-in' : 'default' }}>
                {s.has_preview
                  ? <img src={imgUrl(s)} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
                  : <div className={`gfill ${(previewBusy || genAll) ? 'skel' : 'g' + (i % 6)}`} style={{ position: 'absolute', inset: 0 }}></div>}
                {s.has_preview && (
                  <span style={{ position: 'absolute', right: 8, bottom: 8, background: 'rgba(45,51,53,.72)', color: '#fff', fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 6, display: 'inline-flex', alignItems: 'center', gap: 5, backdropFilter: 'blur(4px)' }}>
                    <Icon name="up-right-and-down-left-from-center" /> Full size
                  </span>
                )}
              </div>
              <GuidedRegenButton block variant="ghost" icon="rotate-right"
                label="Regenerate image" busyLabel="Painting…"
                busy={previewBusy} disabled={!!busy}
                onRegen={(instr) => regen(i, instr)} chips={REGEN_CHIPS.image} />
              <Button variant="ghost" block icon="wand-magic-sparkles" disabled={!s.has_preview || !!busy}
                onClick={() => { setInpaintErr(''); setInpaint(i) }}>Edit image</Button>
              {actedShape && s.has_preview && (
                <Button variant="ghost" block icon="trash-can" disabled={!!busy}
                  onClick={() => removeFirstFrame(i)}>Remove first frame</Button>
              )}
              {/* The sticky choice. Removing the image sets it; so does this
                  switch, which also works on a scene that never had one. */}
              {actedShape && (
                <div className="mt-8">
                  <Check checked={!!s.no_first_frame} disabled={!!busy}
                    label="No first frame for this scene"
                    onChange={(on) => setNoFirstFrame(i, on)} />
                  <div className="muted mt-8" style={{ fontSize: 12, lineHeight: 1.5 }}>
                    {s.no_first_frame
                      ? 'This take opens on its references alone — the render will not paint a frame for it, and any image kept here stays out of the take.'
                      : 'Re-generating the image, or picking a kept version, always turns this back off.'}
                  </div>
                </div>
              )}
              <VersionStrip versions={s.history?.versions} selected={s.history?.selected}
                onSelect={(vid) => selectVersion(i, vid)} onDelete={(vid) => deleteVersion(i, vid)}
                aspect={aspect} busy={previewBusy || busy === 'inpaint'} />
            </div>
          </div>
        </div>

        {/* ── Acted staging: everything this take renders from, resolved by the
               renderer itself — cast slots, references, soundtrack, takes. ── */}
        {acted && (
          <div className="stack gap-16 mt-24" style={{ borderTop: '1px solid var(--line)', paddingTop: 18 }}>
            <div className="row between center row--wrap gap-10">
              <span className="label-sm">Acted take — renders from these references</span>
              <span className="muted" style={{ fontSize: 12 }}>
                one continuous shot · no narrator, no music{perf?.engine?.label ? <> · <strong>{perf.engine.label}</strong></> : null}
              </span>
            </div>

            <ActedTakes scene={acted} workDir={job.work_dir} onChanged={refreshPerf}
              hint="The take on screen was shot from the fields above — after an edit it is stale until the scene is shot again." />

            <SoundtrackSlice window={acted.song_window} songUrl={perf?.song_url || ''} />
            <SungLines scene={s} disabled={!!busy}
              onSave={async (sings, line_times) => {
                const ns = { ...scenes[i], sings, line_times }
                setScenes((arr) => arr.map((x, j) => (j === i ? ns : x)))
                await persist(i, ns)
              }} />

            <div className="row gap-16 row--wrap" style={{ alignItems: 'flex-start' }}>
              {acted.cast.map((c) => (
                <CastMember key={c.name} c={c}
                  audio={acted.audios.find((a) => a.name === c.name)}
                  picture={acted.pictures.find((p) => p.name === c.name)}
                  jobId={job.job_id} voiceOpts={voiceOpts} voiceMeta={voiceMeta}
                  onChanged={async () => { await reloadCharacters(); refreshPerf() }} />
              ))}
              {acted.pictures.filter((p) => p.kind && p.kind !== 'character').map((p) => (
                <RefTile key={`ref-${p.slot}`} p={p} busy={!!busy}
                  onRemoveFrame={p.kind === 'frame' ? () => removeFirstFrame(i) : null} />
              ))}
              {!acted.cast.length && (
                <span className="muted" style={{ fontSize: 12.5 }}>Nobody on screen yet — pick the cast above.</span>
              )}
            </div>

            <StagingWarnings missingPortraits={acted.missing_portraits} unvoiced={acted.unvoiced} />
            <div className="muted" style={{ fontSize: 12 }}>
              Portraits and voices are set right here; the scenery &amp; wardrobe reference
              images are managed in <strong>Characters &amp; Artifacts</strong>.
            </div>
          </div>
        )}

        {/* The staging payload hasn't loaded (or the scene was just switched and
            not saved yet): say where the references come from instead of
            silently showing nothing. */}
        {actedShape && !acted && (
          <div className="muted mt-16" style={{ fontSize: 12.5 }}>
            This scene renders as an acted take from its cast portraits and the
            <strong> Characters &amp; Artifacts</strong> references — the resolved
            staging appears here once the scene is saved.
          </div>
        )}
        </fieldset>
      </Card>
    )
  }

  const approve = async () => {
    setBusy('generate'); setError('')
    try {
      await persist(cur)
      const r = await api.queueFromJob({
        job_id: job.job_id, work_dir: job.work_dir,
        video_title: job.video_title || job.title || '', n_scenes: total,
        minutes: job.create_brief?.minutes || 0,
        style, resolution, voice: job.voice || '',
        music_desc: job.music_desc || '',
        queue_item_id: job.queue_item_id || '',
        style_name: job.style_name || '',
        // Approving from the Script screen means the user reviewed these scenes
        // — release it to render (auto-start) rather than parking it for review.
        approved: true,
      })
      setJob({ ...job, scenes, style })
      if (r.started) onGenerate(job.work_dir)
      else go('queue')
    } catch (e) { setError(e.message); setBusy('') }
  }

  // ── Characters tab ─────────────────────────────────────────────────────────────
  // Every mutating call returns the fresh { characters } list; charBusy locks the
  // affected card while its op runs. Field edits are local until blur (saveCharacter).
  const charOp = async (id, run) => {
    setCharBusy(id); setError(''); setCharMsg('')
    try {
      const r = await run()
      setCharacters(r.characters || [])
      setNewsPeople(r.news_people || null)
      // A look or voice change moves the portrait/audio the takes render from.
      refreshPerf()
    }
    catch (e) { setError(e.message) } finally { setCharBusy('') }
  }
  const setCharField = (id, key, val) =>
    setCharacters((arr) => arr.map((c) => (c.id === id ? { ...c, [key]: val } : c)))
  const saveCharacter = (c) => charOp(c.id, () => api.updateScriptCharacter(job.job_id, c.id, {
    name: c.name || '', aliases: c.aliases || [], description: c.description || '',
  }))
  const setCharVoice = (c, v) => { setCharField(c.id, 'voice', v); charOp(c.id, () => api.updateScriptCharacter(job.job_id, c.id, { voice: v })) }
  const addCharacter = () => charOp('add', () =>
    api.addScriptCharacter(job.job_id, { name: '', aliases: [], description: '' }))
  const removeCharacter = (c) => charOp(c.id, () => api.deleteScriptCharacter(job.job_id, c.id))
  const genCharLook = (c, instruction = '') => charOp(c.id, () => api.generateScriptCharacterPortrait(job.job_id, c.id, instruction))
  const clearCharLook = (c) => charOp(c.id, () => api.clearScriptCharacterImage(job.job_id, c.id))
  const uploadCharLook = (c, file) => file && charOp(c.id, async () =>
    api.setScriptCharacterImage(job.job_id, c.id, file.name, await fileToDataUrl(file)))
  const promoteCharacter = (c) => charOp(c.id, async () => {
    const r = await api.promoteScriptCharacter(job.job_id, c.id)
    setCharMsg(job?.style && job.style !== '(none)'
      ? `Saved “${c.name || 'character'}” to the “${job.style}” cast — that style and its child styles can now reuse it.`
      : `Saved “${c.name || 'character'}” to the global character pool.`)
    return r
  })
  const selectCharVersion = (c, versionId) =>
    charOp(c.id, () => api.selectScriptCharacterImage(job.job_id, c.id, versionId))
  const deleteCharVersion = (c, versionId) =>
    charOp(c.id, () => api.deleteScriptCharacterImage(job.job_id, c.id, versionId))

  // ── Character look lightbox ─────────────────────────────────────────────────
  // Open on the selected version; up/down (and arrow keys) flip between the looks
  // kept for that character so the user can compare them at full resolution.
  const charSelVerIdx = (c) => {
    const vs = c?.history?.versions || []
    const i = vs.findIndex((v) => v.id === c?.history?.selected)
    return i < 0 ? Math.max(0, vs.length - 1) : i
  }
  const openCharLightbox = (c) => c.has_image && setCharLightbox({ id: c.id, ver: charSelVerIdx(c) })
  const clbVerMove = (delta) => setCharLightbox((lb) => {
    if (!lb) return lb
    const vs = characters.find((x) => x.id === lb.id)?.history?.versions || []
    const nv = Math.min(vs.length - 1, Math.max(0, lb.ver + delta))
    return nv === lb.ver ? lb : { ...lb, ver: nv }
  })
  useEffect(() => {
    if (!charLightbox) return
    const onKey = (e) => {
      const k = e.key
      if (k === 'ArrowUp' || k === 'ArrowLeft') { e.preventDefault(); clbVerMove(-1) }
      else if (k === 'ArrowDown' || k === 'ArrowRight') { e.preventDefault(); clbVerMove(1) }
      else if (k === 'Escape') { e.preventDefault(); setCharLightbox(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [charLightbox, characters])
  const clbChar = charLightbox ? characters.find((c) => c.id === charLightbox.id) : null
  const clbVersions = clbChar?.history?.versions || []
  const clbSrc = charLightbox
    ? (clbVersions[charLightbox.ver] ? fileUrl(clbVersions[charLightbox.ver].path) : (clbChar?.image_url || ''))
    : ''
  // Aliases edit as a comma-separated string; parse to an array only on blur.
  const aliasValue = (c) => (aliasDraft[c.id] ?? (c.aliases || []).join(', '))
  const commitAliases = (c) => {
    const raw = aliasDraft[c.id]
    setAliasDraft((d) => { const n = { ...d }; delete n[c.id]; return n })
    if (raw === undefined) return
    const aliases = raw.split(',').map((s) => s.trim()).filter(Boolean)
    setCharField(c.id, 'aliases', aliases)
    charOp(c.id, () => api.updateScriptCharacter(job.job_id, c.id, {
      name: c.name || '', aliases, description: c.description || '',
    }))
  }

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div>
      <div className="page-head">
        <div className="page-head__intro">
          <span className="label-sm reveal">Script{job && view === 'scenes' ? ` · ${total} scenes` : ''}</span>
          <h1 className="display-md reveal reveal-d1">{job ? job.title : 'Scripts'}</h1>
        </div>
        <div className="row gap-10 reveal reveal-d1 row--wrap">
          {view === 'scripts' && (
            <Button variant="primary" icon="plus" onClick={() => go('create')}>New script</Button>
          )}
          {view !== 'scripts' && job && (
            <Button variant="ghost" icon="rotate" onClick={editBrief}
              title="Back to Create with this film’s brief — its title, direction, length and settings — restored">Brief</Button>
          )}
          {view === 'cover' && job && (
            <>
              <Button variant="primary" icon="floppy-disk" disabled={busy === 'savecover' || !coverTitle.trim()} onClick={saveCover}>
                {busy === 'savecover' ? 'Saving…' : 'Save'}
              </Button>
              {confirmDelScript ? (
                <>
                  <Button variant="danger" icon="trash-can" disabled={busy === 'delete'} onClick={deleteCurrent}>
                    {busy === 'delete' ? 'Deleting…' : 'Confirm delete'}
                  </Button>
                  <Button variant="ghost" disabled={busy === 'delete'} onClick={() => setConfirmDelScript(false)}>Cancel</Button>
                </>
              ) : (
                <Button variant="ghost" icon="trash-can" onClick={() => setConfirmDelScript(true)}>Delete</Button>
              )}
            </>
          )}
          {view === 'scenes' && job && (
            <>
              <select className="select" value={criticPasses} disabled={criticBusy || musicVideo}
                onChange={(e) => setCriticPasses(e.target.value)}
                style={{ width: 130 }} title="How many critic passes to run">
                <option value="1">1 pass</option>
                <option value="2">2 passes</option>
                <option value="3">3 passes</option>
                <option value="5">5 passes</option>
                <option value="auto">Until stable</option>
              </select>
              <Button variant="ghost" icon="palette" disabled={!!busy} onClick={openRestyle}
                title="Keep everything and change only the visual style — prompts are rewritten and the old-look images retired">Restyle</Button>
              <Button variant="ghost" icon="gavel" disabled={musicVideo || criticBusy || busy === 'generate'}
                title={musicVideo ? 'The script critic is disabled for music videos to preserve song timing.' : undefined}
                onClick={runCritic}>{criticBusy ? 'Critiquing…' : 'Run critic'}</Button>
              <Button variant="primary" iconRight="layer-group" disabled={busy === 'generate'}
                onClick={approve}>{busy === 'generate' ? 'Approving…' : job.queue_item_id ? '2. Save to queue slot' : '2. Approve → queue'}</Button>
            </>
          )}
        </div>
      </div>

      <Banner tone="danger">{error}</Banner>
      {(view === 'scenes' || view === 'song') && songFit && <Banner tone={songFit.tone}>{songFit.text}</Banner>}
      {(view === 'scenes' || view === 'story') && chainMismatch && (
        <Banner tone="warn">
          These scenes were divided for chained H3 takes (~{Math.round(chainMismatch.planned_secs)} s each), but Chained scenes is now off for this style — one H3 clip runs at most ~{Math.round(chainMismatch.clip_secs)} s, so each scene's picture would stop while its narration carries on.
          {' '}Re-divide the story into {chainMismatch.replan_scenes} scenes of ~{Math.round(chainMismatch.replan_secs)} s (a new script; this one is kept), or turn Chained scenes back on in Settings → Styles.
          {' '}<Button size="sm" variant="primary" iconRight="scissors" disabled={!!busy} onClick={() => divideStory(true)}>
            {busy === 'story-divide' ? 'Dividing into scenes…' : `Re-divide into ${chainMismatch.replan_scenes} scenes`}
          </Button>
        </Banner>
      )}
      {job?.queue_item_id && view === 'scenes' && <Banner tone="info">Editing a queued request — “Save to queue slot” keeps its position and lets it render straight from this script.</Banner>}
      {genAll && <Banner tone="info">{genAllMsg}</Banner>}
      {!genAll && regenStatus && <Banner tone="ok">{regenStatus}</Banner>}
      {view === 'cover' && coverMsg && <Banner tone="ok">{coverMsg}</Banner>}
      {view === 'scenes' && criticMsg && <Banner tone="ok">{criticMsg}</Banner>}
      {view === 'scenes' && restyleMsg && <Banner tone="ok">{restyleMsg}</Banner>}
      {view === 'scenes' && criticBusy && <Banner tone="info">The critic is reading the whole script — checking consistency, repetition, and engagement…</Banner>}
      {view === 'scenes' && job && versions.length > 0 && (
        <div className="row center gap-10 reveal" style={{ marginBottom: 16 }}>
          <span className="label-sm">Script history</span>
          <select className="select" value={versionSel} disabled={criticBusy}
            onChange={(e) => setVersionSel(e.target.value)} style={{ maxWidth: 340 }}>
            {versions.map((v) => (
              <option key={v.file} value={v.file}>
                {(v.label || 'snapshot')} — {new Date((v.saved_at || 0) * 1000).toLocaleString()} ({v.scene_count} scenes)
              </option>
            ))}
          </select>
          <Button variant="ghost" icon="clock-rotate-left" disabled={criticBusy || !versionSel}
            onClick={restoreVersion}>Restore</Button>
        </div>
      )}
      {view === 'characters' && charMsg && <Banner tone="ok">{charMsg}</Banner>}

      <div className="reveal reveal-d1" style={{ marginBottom: 20 }}>
        {/* Left to right in the order the work happens: pick a script, write
            the song (a music video starts there), draft the story, cast the
            characters and artifacts, edit the scenes — and the cover, which
            belongs to publishing, last. The tabs are the SAME for every film:
            only Song/Story appear per-format (they have no data otherwise),
            and each scene's card carries whatever its mode needs, so nothing
            about the menu shifts as scenes change shape. */}
        <Segmented value={view} onChange={(v) => { setView(v); setError('') }} options={[
          { value: 'scripts', label: 'Scripts' },
          ...(song ? [{ value: 'song', label: 'Song' }] : []),
          ...(story || (job && !(job.scenes || []).length) ? [{ value: 'story', label: 'Story' }] : []),
          { value: 'characters', label: 'Characters & Artifacts' },
          { value: 'scenes', label: 'Scenes' },
          { value: 'cover', label: 'Cover' },
        ]} />
      </div>

      {/* ── Song tab (music-video films): the words and sound the film sings ── */}
      {view === 'song' && song && (
        <div className="bento">
          <Card span={8} padLg className="reveal reveal-d1">
            <div className="stack gap-22">
              {songMsg && <Banner tone="ok">{songMsg}</Banner>}
              <Field label="Direction"
                hint="Where the film is going — the story or idea behind the song. Lyric re-writes are written from it, and it is saved into the film's brief, so the Brief button brings it back.">
                <textarea className="textarea" rows={3}
                  placeholder="e.g. a farewell on a rooftop at dawn — hopeful, not sad; the city wakes as she leaves"
                  value={(songDraft ?? song).direction || ''}
                  onChange={(e) => setSongDraft({ ...(songDraft ?? song), direction: e.target.value })} />
              </Field>
              <Field label={
                <RegenLabel busy={busy === 'song-regen-caption'} disabled={!!busy}
                  onRegen={(instr) => regenSong('caption', instr)}
                  chips={REGEN_CHIPS.sound}>Sound</RegenLabel>}
                hint="Genre, tempo, mood and arrangement. MiniMax expands a short description into editable Global Metadata and Arrangement sections when you generate the song. The Vocalist below supplies its Vocal Details. Re-generating Sound writes a new description for these lyrics.">
                <textarea className="textarea" rows={(songDraft ?? song).caption?.includes('Arrangement:') ? 10 : 3}
                  value={(songDraft ?? song).caption}
                  onChange={(e) => setSongDraft({ ...(songDraft ?? song), caption: e.target.value })} />
              </Field>
              <Field label="Lead singer"
                hint="The character shown singing. Refresh to pick up new catalogue characters available to this style. Picking one fills the Vocalist line. News subjects keep their identity when the audio voice changes. For catalogue characters, a voice of the other sex makes the story invent a matching performer. Changing the singer applies when you draft the story again.">
                <select className="select" style={{ maxWidth: 340 }}
                  value={(songDraft ?? song).singer || ''}
                  onChange={(e) => {
                    const name = e.target.value
                    const cur = songDraft ?? song
                    const pick = (song.singers || []).find((c) => c.name === name)
                    setSongDraft({ ...cur, singer: name,
                                   vocalist: pick ? (pick.vocalist || cur.vocalist || '') : (cur.vocalist || '') })
                  }}>
                  <option value="">An invented performer, matching the Vocalist below</option>
                  {(songDraft ?? song).singer && !(song.singers || []).some((c) => c.name === (songDraft ?? song).singer) && (
                    <option value={(songDraft ?? song).singer}>{(songDraft ?? song).singer} (unavailable — choose another)</option>
                  )}
                  {(song.singers || []).map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
                <Button variant="ghost" icon="refresh" disabled={singersBusy}
                  onClick={refreshSingers}>{singersBusy ? 'Refreshing…' : 'Refresh singers'}</Button>
              </Field>
              <Field label="Vocalist"
                hint="Who sings — sex, age, background, voice quality. Supplied to the music model, and used to cast the story's performer. Gender, voice and accent are generation requests; listen to check the result. Picking a Singing voice below overrides this description.">
                <input className="input"
                  placeholder="e.g. young female vocalist, Brazilian, warm airy voice"
                  value={(songDraft ?? song).vocalist || ''}
                  onChange={(e) => setSongDraft({ ...(songDraft ?? song), vocalist: e.target.value })} />
              </Field>
              <Field label={
                <RegenLabel busy={busy === 'song-regen-lyrics'} disabled={!!busy}
                  onRegen={(instr) => regenSong('lyrics', instr)}
                  chips={REGEN_CHIPS.lyrics}>Lyrics</RegenLabel>}
                hint="Sung exactly as written. Keep the section tags — [Intro], [Verse], [Chorus], [Bridge], [Outro] — on their own lines; they shape the song without being sung. The song runs the film's length, so cutting or adding many words changes how it fits.">
                <textarea className="textarea" rows={18} style={{ fontFamily: 'ui-monospace, monospace' }}
                  value={(songDraft ?? song).lyrics}
                  onChange={(e) => setSongDraft({ ...(songDraft ?? song), lyrics: e.target.value })} />
              </Field>
              <div className="row gap-8">
                <Button variant="ghost" disabled={!songDraft || !!busy}
                  onClick={saveSong}>{busy === 'song-save' ? 'Saving…' : 'Save edits'}</Button>
                {songDraft && <Button variant="quiet" onClick={() => setSongDraft(null)}>Discard edits</Button>}
              </div>

              <Field label="Singing voice"
                hint="A library voice whose gender/age/tone replaces the Vocalist description at generation, and the target for re-voicing below.">
                <select className="select" style={{ maxWidth: 340 }} value={songVoiceSel}
                  disabled={!!busy} onChange={(e) => setSongVoiceSel(e.target.value)}>
                  <option value="">{((songDraft ?? song).vocalist || '').trim()
                    ? 'The Vocalist described above' : 'The model’s own vocalist'}</option>
                  {voiceOpts.map((v) => <option key={v} value={v}>{voiceLabel(v, voiceMeta)}</option>)}
                </select>
              </Field>

              <div className="row gap-12 center row--wrap">
                <Button variant={song.song_url ? 'ghost' : 'primary'} icon="music"
                  disabled={!!busy || !(songDraft ?? song).lyrics?.trim()}
                  onClick={() => generateSongTrack()}>
                  {busy === 'song-gen' ? 'Singing with MiniMax…' : song.song_url ? 'Generate again' : '1. Generate the song'}
                </Button>
                <SunoGeneration key={job.work_dir} defaults={song.suno_defaults}
                  caption={(songDraft ?? song).caption || ''} lyrics={(songDraft ?? song).lyrics || ''}
                  singer={(songDraft ?? song).singer}
                  busy={busy === 'song-gen-suno'}
                  disabled={!!busy || !(songDraft ?? song).lyrics?.trim()}
                  onGenerate={(options) => generateSongTrack(0, 'suno', options)} />
                {song.song_url && !!songVoiceSel && (
                  <Button variant="ghost" icon="microphone-lines" disabled={!!busy || !song.svc_available}
                    onClick={convertSongVoice}>
                    {busy === 'song-convert' ? 'Re-voicing…' : `2. Sing this as ${songVoiceSel}`}
                  </Button>
                )}
                {song.sung_as && <span className="muted" style={{ fontSize: 12.5 }}>♪ currently sung as <strong>{song.sung_as}</strong></span>}
              </div>
              <p className="muted" style={{ fontSize: 12.5 }}>
                Generate uses <strong>MiniMax Music 3</strong>. Choose <strong>Generate on Suno</strong> to pick a Suno voice and configure the request before creating two takes.
              </p>
              <SunoTakes takes={song.suno_takes} busy={!!busy}
                importing={busy.startsWith('song-suno-import:') ? busy.slice('song-suno-import:'.length) : ''}
                onUse={importSunoTake} />
              {song.song_url && (
                <p className="muted" style={{ fontSize: 12.5 }}>
                  {song.svc_available
                    ? <>Re-voicing uses <strong>{song.svc_engine_label || (song.svc_engine === 'seed-vc' ? 'Seed-VC' : 'SoulX-SVC')}</strong>, selected in Settings → Styles → Narrator &amp; audio. It always converts the sung original, and keeps both versions.</>
                    : <>{song.svc_engine_label || (song.svc_engine === 'seed-vc' ? 'Seed-VC' : 'SoulX-SVC')} is not installed on the controller. Run <code>make install</code> on the controller to install re-voicing and its models.</>}
                </p>
              )}
              {song.song_url && (
                <audio controls src={song.song_url} style={{ width: '100%', height: 36 }} />
              )}

              {/* Ends abruptly? Two different cures for two different faults —
                  a blunt ending needs a tail, an unfinished one needs room. */}
              {song.song_url && (
                <Field label="Ending"
                  hint={`Currently ${(Number(song.duration) || 0).toFixed(0)} s. Extending the take fades its last seconds out into ${extendOk ? extendSecsN : 'X'} s of silence — instant, nothing is re-generated, and the arrangement you approved is untouched. ${sunoSong ? 'Suno continuation is not available here. The current take stays in the list below.' : 'Re-generating longer continues the same song: the take in use is kept as it is and the model sings only the added tail, finishing the words it cut off. Either way the current one stays in the list below.'}`}>
                  <div className="row center gap-8 row--wrap">
                    <input className="input" type="number" min={0.5} max={30} step={0.5}
                      style={{ width: 110 }} value={extendSecs} disabled={!!busy}
                      onChange={(e) => setExtendSecs(e.target.value)} />
                    <span className="muted" style={{ fontSize: 12.5 }}>seconds</span>
                    <Button variant="ghost" icon="wave-square"
                      disabled={!!busy || !extendOk} onClick={extendSongTail}>
                      {busy === 'song-extend' ? 'Extending…' : 'Extend the ending'}
                    </Button>
                    {!sunoSong && <Button variant="ghost" icon="music"
                      disabled={!!busy || !extendOk} onClick={() => generateSongTrack(extendSecsN)}>
                      {busy === 'song-gen-longer' ? 'Singing it longer…' : 'Re-generate that much longer'}
                    </Button>}
                  </div>
                </Field>
              )}

              {/* The song needn't be generated at all: a file the user already
                  has becomes the film's track, and a version like any other. */}
              <Field label="Use a song from a file"
                hint="Uploads a song you already have — your own recording, or a track generated earlier and saved — and makes it this film's soundtrack. Whatever is playing now stays in the list below. The lyrics box above isn't filled in from the file, so write the words in yourself: the story is drafted from them and each scene performs its own stretch of them.">
                <div className="row center gap-8 row--wrap">
                  <input className="input" type="file" accept={SONG_FILE_ACCEPT}
                    style={{ maxWidth: 340 }} disabled={!!busy}
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; uploadSongFile(f) }} />
                  {busy === 'song-upload' && <span className="muted" style={{ fontSize: 12.5 }}>Uploading…</span>}
                </div>
              </Field>

              {/* Accept or go back: every generation and every re-voicing is a
                  kept version — the one marked "In use" is the film's track. */}
              <MusicVersionStrip versions={song.versions || []} selected={song.selected}
                busy={busy === 'song-select'} onSelect={selectSongVersion}
                onDelete={deleteSongVersion} />

              {song.song_url && (
                <div className="row center between row--wrap gap-12 mt-8">
                  {/* Same control, same shape as Create's Scenes: blank = Auto
                      (takes of about SONG_SCENE_SECONDS), a count overrides. */}
                  <Field label="Scenes"
                    hint={(() => {
                      const dur = Number(song.duration) || 0
                      const auto = Math.max(1, Math.round(dur / 5))
                      const n = Number(scenesSong) || 0
                      if (!dur) return 'How many performed scenes the song is split into — each is generated against its own stretch of the track.'
                      return n > 0
                        ? `The song's ${dur.toFixed(0)} s split ${n} way${n === 1 ? '' : 's'} — ~${(dur / n).toFixed(1)} s a scene. Fewer scenes are longer takes.`
                        : `Automatic — the song's ${dur.toFixed(0)} s becomes ${auto} scene${auto === 1 ? '' : 's'} of ~${(dur / auto).toFixed(1)} s. Set a count to make the scenes longer or shorter.`
                    })()}>
                    <div className="row center gap-8">
                      <input className="input" type="number" min={0} max={200} step={1}
                        style={{ width: 110 }} placeholder="Auto"
                        value={scenesSong || ''}
                        onChange={(e) => setScenesSong(Math.max(0, Math.min(200, parseInt(e.target.value, 10) || 0)))} />
                      {scenesSong > 0 && (
                        <Button variant="ghost" onClick={() => setScenesSong(0)}>Auto</Button>
                      )}
                    </div>
                  </Field>
                  <Button variant="primary" size="lg" iconRight="wand-magic-sparkles"
                    disabled={!!busy}
                    onClick={draftStoryFromSong}>
                    {busy === 'song-story' ? 'Drafting the story…' : '3. Draft the story →'}
                  </Button>
                </div>
              )}
            </div>
          </Card>
          <Card span={4} well className="reveal reveal-d2">
            <span className="label-sm">The song studio</span>
            <p className="muted mt-8" style={{ fontSize: 12.5, lineHeight: 1.55 }}>
              This film is a <strong>music video</strong> and the song leads: generate it,
              listen, re-voice it as a library voice (an actual clone — only the vocal stem
              is converted, the instruments stay untouched), and pick the version you want
              from the list. Only then is the story drafted from these lyrics, and every
              scene performs its own stretch of this exact track. It also appears under
              Characters &amp; Artifacts, since it is an input of every singing take.
            </p>
          </Card>
        </div>
      )}

      {/* ── Story tab (story-first scripts): the prose behind the scenes ─────── */}
      {view === 'story' && !story && (
        <Card span={12} well><p className="muted" style={{ fontSize: 13, margin: 0 }}>Loading the story draft…</p></Card>
      )}
      {view === 'story' && story && (
        <div className="bento">
          <Card span={8} padLg className="reveal reveal-d1">
            <div className="stack gap-22">
              {storyMsg && <Banner tone="ok">{storyMsg}</Banner>}
              {busy === 'story-redraft' && (
                <Banner tone="info">Redrafting the story{minutesTargetChanged ? ` to ${fmtDuration(minutesTargetN)}` : ''}{redraftInstruction ? ` — "${redraftInstruction}"` : ''} — every chapter is being rewritten, this takes a while…</Banner>
              )}
              {(story.chapters || []).map((c) => (
                <Field key={c.chapter}
                  label={(story.chapters.length > 1 ? `Chapter ${c.chapter} — ` : '') + (c.title || '') + ` (${c.scenes} scene${c.scenes === 1 ? '' : 's'})`}>
                  <textarea className="textarea"
                    rows={Math.min(12, Math.max(4, Math.ceil(((storyDrafts[c.chapter] ?? c.text) || '').length / 90)))}
                    value={storyDrafts[c.chapter] ?? c.text ?? ''}
                    onChange={(e) => setStoryDrafts((m) => ({ ...m, [c.chapter]: e.target.value }))} />
                </Field>
              ))}
              <div className="row center between mt-8 row--wrap gap-16">
                <Button variant="ghost" icon="floppy-disk" disabled={!!busy} onClick={saveStory}>
                  {busy === 'story-save' ? 'Saving…' : 'Save story'}
                </Button>
                <div className="row center gap-10 row--wrap">
                  <span className="label-sm">Length</span>
                  <DurationInput value={minutesTarget} disabled={!!busy}
                    onChange={(v) => { setMinutesTarget(v); setConfirmRedraft(false) }} />
                  {confirmRedraft ? (
                    <>
                      <Button variant="danger" icon="wand-magic-sparkles" disabled={!!busy} onClick={redraftStory}>
                        {busy === 'story-redraft' ? 'Redrafting…'
                          : minutesTargetChanged ? `Confirm — rewrite for ${fmtDuration(minutesTargetN)}`
                          : 'Confirm — rewrite the whole story'}
                      </Button>
                      <Button variant="ghost" disabled={!!busy} onClick={() => setConfirmRedraft(false)}>Cancel</Button>
                    </>
                  ) : (
                    <>
                      {/* Plain click = a faithful retell (at the new length when
                          the Length box moved); the caret takes the changes to
                          make — the singer, the setting, the ending… */}
                      <GuidedRegenButton icon="wand-magic-sparkles" chips={REGEN_CHIPS.story}
                        variant={minutesTargetChanged ? 'primary' : 'ghost'}
                        size={minutesTargetChanged ? 'lg' : undefined}
                        disabled={!!busy} onRegen={askRedraft}
                        placeholder="e.g. the singer is a man, set it at night, end on the reunion…"
                        label={minutesTargetChanged ? `Redraft to ${fmtDuration(minutesTargetN)}…` : 'Redraft the story…'} />
                      {!minutesTargetChanged && (
                        <Button variant="primary" size="lg" iconRight="scissors" disabled={!!busy} onClick={() => divideStory()}>
                          {busy === 'story-divide'
                            ? 'Dividing into scenes…'
                            : (scenes.length
                              ? 'Divide again → new script'
                              : `Divide into ${story.n_scenes || '?'} scenes →`)}
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </Card>
          <div className="col-4 stack gap-16">
            <Card well className="reveal reveal-d2">
              <span className="label-sm">AI editor verdict</span>
              <p className="muted mt-8" style={{ fontSize: 12.5 }}>
                {story.critique?.verdict === 'pass' && 'Reviewed: coherent, no repetition flagged.'}
                {story.critique?.verdict === 'revise' && 'Issues were flagged and the draft revised before scene division.'}
                {story.critique?.verdict === 'skipped' && 'The critique step was skipped (it failed or was unavailable).'}
              </p>
              {(story.critique?.notes || []).length > 0 && (
                <ul className="muted" style={{ fontSize: 12.5, paddingLeft: 18, marginTop: 8 }}>
                  {story.critique.notes.map((n, i) => <li key={i}>{n}</li>)}
                </ul>
              )}
            </Card>
            <Card well className="reveal reveal-d3">
              <div className="row center gap-10">
                <Icon name="circle-info" style={{ color: 'var(--ink-3)' }} />
                <span className="muted" style={{ fontSize: 12.5 }}>
                  {confirmRedraft
                    ? `Redrafting rewrites the WHOLE prose story${minutesTargetChanged ? ` to run ${fmtDuration(minutesTargetN)}` : ''}${redraftInstruction ? ` with your changes ("${redraftInstruction}")` : ''} — the current draft is replaced and you'll review + divide again afterwards.`
                      + (scenes.length ? ' Existing scenes stay untouched; dividing later forks into a new script.' : '')
                    : minutesTargetChanged
                      ? `Redrafting rewrites the WHOLE prose story to run ${fmtDuration(minutesTargetN)} — the current draft is replaced and you'll review + divide again afterwards.`
                        + (scenes.length ? ' Existing scenes stay untouched; dividing later forks into a new script.' : '')
                      : scenes.length
                        ? 'This script already has scenes, so dividing again forks the edited story into a NEW script — the current scenes stay untouched. Redraft the story to rewrite it with changes (its caret takes them), or change the length to make it longer or shorter first.'
                        : 'Edit freely and Save to come back later — the draft is kept until you divide it into scenes. Redraft the story to rewrite it with changes (its caret takes them), or change the length to make it longer or shorter.'}
                </span>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ── Scripts tab ─────────────────────────────────────────────────────── */}
      {view === 'scripts' && (() => {
        // Filter bar state/options — mirrors the Films list: status buckets are
        // counted on the channel/style-narrowed set, dropdowns only offer values
        // present in the data (plus a stale URL value, so it can be cleared).
        const { status: sFilter, channel: sChannel, style: sStyle, rendered: sRendered } = scriptFilters
        const statusOf = (s) => (s.song_draft ? 'song' : s.story_draft ? 'story' : 'ready')
        const distinct = (key, cur) => {
          const vals = [...new Set(savedScripts.map((s) => s[key]).filter(Boolean))].sort()
          if (cur && !vals.includes(cur)) vals.push(cur)
          return vals
        }
        const channelOpts = distinct('channel', sChannel)
        const styleOpts = distinct('style_name', sStyle)
        const filtered = savedScripts.filter((s) =>
          (!sChannel || s.channel === sChannel) && (!sStyle || s.style_name === sStyle)
          && (!sRendered || (sRendered === 'yes') === !!s.rendered))
        const counts = filtered.reduce((m, s) => { const k = statusOf(s); m[k] = (m[k] || 0) + 1; return m }, {})
        const statusOpts = [
          { value: 'all', label: 'All', n: filtered.length },
          { value: 'ready', label: 'Scenes ready', n: counts.ready || 0 },
          { value: 'story', label: 'Story drafts', n: counts.story || 0 },
          { value: 'song', label: 'Song drafts', n: counts.song || 0 },
        ].filter((o) => o.value === 'all' || o.n > 0 || o.value === sFilter)
          .map((o) => ({ value: o.value, label: `${o.label} (${o.n})` }))
        const shown = sFilter === 'all' ? filtered : filtered.filter((s) => statusOf(s) === sFilter)
        return (
        <div className="bento">
          {savedScripts.length > 0 && (
            <div className="row center gap-10 row--wrap" style={{ gridColumn: 'span 12' }}>
              <Segmented options={statusOpts} value={sFilter} onChange={(v) => setScriptFilters({ status: v })} />
              {(channelOpts.length > 1 || sChannel) && (
                <FilterSelect value={sChannel} onChange={(v) => setScriptFilters({ channel: v })}
                  options={channelOpts} allLabel="All channels" />
              )}
              {(styleOpts.length > 1 || sStyle) && (
                <FilterSelect value={sStyle} onChange={(v) => setScriptFilters({ style: v })}
                  options={styleOpts} allLabel="All styles" />
              )}
              {(savedScripts.some((s) => s.rendered) && savedScripts.some((s) => !s.rendered) || sRendered) && (
                <FilterSelect value={sRendered} onChange={(v) => setScriptFilters({ rendered: v })}
                  options={[{ value: 'no', label: 'Not rendered' }, { value: 'yes', label: 'Rendered' }]}
                  allLabel="Rendered or not" />
              )}
            </div>
          )}
          {savedScripts.length === 0 && (
            <Card span={12} well>
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>No saved scripts yet. Click <strong>New script</strong> to create one.</p>
            </Card>
          )}
          {savedScripts.length > 0 && shown.length === 0 && (
            <Card span={12}><p className="muted" style={{ fontSize: 13, margin: 0 }}>No scripts match this filter.</p></Card>
          )}
          {shown.map((s, i) => (
            <Card key={s.work_dir} span={4} className={`reveal reveal-d${(i % 3) + 1}`}>
              <div className="row center between">
                <span style={{ fontWeight: 700 }}>{s.label}</span>
                <span className="row center gap-8">
                  {s.style_name && <Chip tone="accent"><Icon name="palette" style={{ fontSize: 10 }} /> {s.style_name}</Chip>}
                  {s.story_draft && <Chip dot>{s.song_draft ? 'Song draft' : 'Story draft'}</Chip>}
                  {job?.work_dir === s.work_dir && <Chip tone="ok" dot>Loaded</Chip>}
                </span>
              </div>
              <div className="row gap-10 mt-16 row--wrap">
                <Button variant="primary" icon="folder-open" disabled={!!busy} onClick={() => loadScript(s.work_dir)}>
                  {busy === 'load:' + s.work_dir ? 'Loading…' : job?.work_dir === s.work_dir ? 'Reload' : 'Load'}
                </Button>
                {!s.story_draft && (
                  <Button variant="ghost" icon="copy" disabled={!!busy} onClick={() => duplicateScript(s.work_dir)}>
                    {busy === 'dup:' + s.work_dir ? 'Duplicating…' : 'Duplicate'}
                  </Button>
                )}
                {confirmDel === s.work_dir ? (
                  <>
                    <Button variant="danger" icon="trash-can" disabled={busy === 'del:' + s.work_dir} onClick={() => deleteScript(s.work_dir)}>
                      {busy === 'del:' + s.work_dir ? 'Deleting…' : 'Confirm delete'}
                    </Button>
                    <Button variant="ghost" disabled={!!busy} onClick={() => setConfirmDel('')}>Cancel</Button>
                  </>
                ) : (
                  <Button variant="ghost" icon="trash-can" onClick={() => setConfirmDel(s.work_dir)}>Delete</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
        )
      })()}

      {/* ── Cover tab (no script) ────────────────────────────────────────────── */}
      {view === 'cover' && !job && (
        <div className="bento">
          <Card span={7} well>
            <p className="body-1" style={{ margin: 0 }}>Load a script first to edit its cover settings.</p>
            <div className="row gap-10 mt-16">
              <Button variant="primary" icon="folder-open" onClick={() => setView('scripts')}>Browse scripts</Button>
              <Button variant="ghost" icon="wand-magic-sparkles" onClick={() => go('create')}>Create new</Button>
            </div>
          </Card>
        </div>
      )}

      {restyle && job && (
        <div onClick={() => busy !== 'restyle' && setRestyle(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--paper)', borderRadius: 'var(--r-lg)', padding: 20, width: 'min(560px, 96vw)', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 30px 80px rgba(0,0,0,.5)' }}>
            <div className="row center between" style={{ marginBottom: 12 }}>
              <span className="h-title">Restyle this script</span>
              <button type="button" className="btn btn--quiet" disabled={busy === 'restyle'} onClick={() => setRestyle(null)}><Icon name="xmark" /></button>
            </div>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 0, marginBottom: 14 }}>
              Keeps the story, narration, scenes and cast exactly as they are and changes only the look:
              the old style sentence is stripped from every scene prompt and the new one put in its place,
              and the scene images, cover and (if ticked) cast looks painted in the old style are retired —
              kept as versions — so the render paints everything afresh.
            </p>
            <RestyleForm styles={castStyles.styles} value={restyle} onChange={setRestyle} disabled={busy === 'restyle'} />
            <div className="row gap-10" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
              <Button variant="ghost" disabled={busy === 'restyle'} onClick={() => setRestyle(null)}>Cancel</Button>
              <Button variant="primary" icon="palette" disabled={busy === 'restyle'} onClick={applyRestyle}>
                {busy === 'restyle' ? 'Restyling…' : 'Restyle'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Cover tab (script loaded) ────────────────────────────────────────── */}
      {view === 'cover' && job && (
        <div className="bento">
          <Card span={8} padLg className="reveal reveal-d1">
            <div className="stack gap-22">
              <Field label={<RegenLabel busy={ytBusy === 'title'} disabled={!job.work_dir} onRegen={regenTitle} chips={REGEN_CHIPS.title}>Title</RegenLabel>} hint="Max 100 characters.">
                <input className="input" value={coverTitle} maxLength={100} onChange={(e) => { setCoverTitle(e.target.value); setCoverMsg('') }} />
              </Field>
              <Field label="Resolution">
                <ResolutionPicker value={resolution} onChange={setResolution} meta={meta} />
              </Field>
              <div>
                <Button variant="ghost" icon="rotate-right" disabled={genAll} onClick={regenAll}>
                  {genAll ? 'Regenerating all scenes…' : 'Regenerate all scene images'}
                </Button>
              </div>
              <Field label={
                <span className="row center between">
                  <span>YouTube description</span>
                  <button className="btn btn--quiet" style={{ padding: '4px 10px', fontSize: 12 }}
                    disabled={ytBusy === 'desc'} onClick={genDescription}>
                    <Icon name="wand-magic-sparkles" /> {ytBusy === 'desc' ? 'Writing…' : 'Generate'}
                  </button>
                </span>
              }>
                <textarea className="textarea" rows={8} value={description}
                  onChange={(e) => { setDescription(e.target.value); setCoverMsg('') }}
                  placeholder="Written automatically when the script is generated — click Generate to rewrite it." />
              </Field>
            </div>
          </Card>

          <div className="col-4 stack gap-16">
            <Card className="reveal reveal-d2">
              <span className="label-sm">Cover image</span>
              <div className="mt-16" style={{ position: 'relative', borderRadius: 'var(--r-md)', overflow: 'hidden', aspectRatio: aspect }}>
                {coverUrl
                  ? <img src={coverUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <div className="gfill g2" style={{ position: 'absolute', inset: 0 }}></div>}
              </div>
              <GuidedRegenButton block variant="ghost" icon="rotate-right"
                label={coverUrl ? 'Regenerate cover' : 'Generate cover'} busyLabel="Generating…"
                busy={ytBusy === 'cover'} disabled={!!ytBusy}
                onRegen={regenCover} chips={REGEN_CHIPS.cover} />

              <Button variant="ghost" block icon="wand-magic-sparkles" disabled={!coverUrl || !!ytBusy}
                onClick={() => { setCoverEditErr(''); setCoverEdit(true) }}>Edit cover</Button>
              <VersionStrip versions={coverHist?.versions} selected={coverHist?.selected}
                onSelect={selectCover} onDelete={deleteCover} aspect={aspect} busy={ytBusy === 'cover' || ytBusy === 'coveredit'} />
            </Card>
            <Card well className="reveal reveal-d3">
              <div className="row center gap-10">
                <Icon name="circle-info" style={{ color: 'var(--ink-3)' }} />
                <span className="muted" style={{ fontSize: 12.5 }}>Click <strong>Save</strong> to keep the title and description; the cover image is saved when generated. All are reused when publishing.</span>
              </div>
            </Card>
          </div>

          {coverEdit && (
            <InpaintModal src={coverUrl} aspect={aspect} busy={ytBusy === 'coveredit'} error={coverEditErr}
              onApply={applyCoverEdit} onClose={() => setCoverEdit(false)} />
          )}
        </div>
      )}

      {/* ── Scenes tab (no script) ───────────────────────────────────────────── */}
      {view === 'scenes' && !job && (
        <div className="bento">
          <Card span={7} well>
            <p className="body-1" style={{ margin: 0 }}>Load a script first to edit its scenes.</p>
            <div className="row gap-10 mt-16">
              <Button variant="primary" icon="folder-open" onClick={() => setView('scripts')}>Browse scripts</Button>
              <Button variant="ghost" icon="wand-magic-sparkles" onClick={() => go('create')}>Create new</Button>
            </div>
          </Card>
        </div>
      )}

      {/* ── Scenes tab (script loaded) ───────────────────────────────────────── */}
      {view === 'scenes' && job && (
        <>
          <div className="bento">
            {/* ── The whole film at a glance: click a thumb to jump to its card.
                   Every scene is edited below, whatever its mode — acted ones
                   carry their staging on the same card, so there is no separate
                   view to keep in sync. ── */}
            <Card span={12} className="reveal reveal-d2">
              <div className="row center between row--wrap gap-10">
                <div>
                  <span className="label-sm">All scenes</span>
                  {perf?.scenes?.length ? (
                    <div className="muted mt-8" style={{ fontSize: 12.5 }}>
                      {perf.scenes.length} of {total} scene{total === 1 ? '' : 's'} render as acted takes
                      {perf.engine?.label ? <> on <strong>{perf.engine.label}</strong></> : null} — their
                      cast, references and takes sit on their cards below.
                    </div>
                  ) : null}
                </div>
                <div className="row center gap-8">
                  {(perf?.scenes || []).some((x) => x.has_video) && (
                    <Button variant="primary" icon="circle-nodes" disabled={assembling || !!busy} onClick={reassemble}>
                      {assembling ? 'Assembling…' : 'Reassemble film'}
                    </Button>
                  )}
                  <Button variant="ghost" icon="rotate-right" disabled={genAll} onClick={regenAll}>
                    {genAll ? 'Regenerating…' : 'Regenerate all'}
                  </Button>
                </div>
              </div>
              {assembleMsg && <div className="mt-16"><Banner tone="ok">{assembleMsg}</Banner></div>}
              <div className="scene-grid mt-16">
                {scenes.map((s, i) => (
                  <div key={s.id} className={`scene ${i === cur ? 'is-current' : ''}`} onClick={() => jumpTo(i)}>
                    <Thumb variant={i} aspect={aspect} label={String(i + 1).padStart(2, '0')} src={s.has_preview ? imgUrl(s) : null} />
                    <div className="scene__cap">{s.title || `Scene ${i + 1}`}</div>
                  </div>
                ))}
              </div>
            </Card>

            {scenes.map((s, i) => renderSceneCard(s, i))}
          </div>

          {lightbox && (
            <div onClick={() => setLightbox(null)}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.82)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, cursor: 'zoom-out' }}>
              {lbSrc
                ? <img src={lbSrc} alt="" onClick={(e) => e.stopPropagation()}
                    style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain', borderRadius: 8, boxShadow: '0 24px 70px rgba(0,0,0,.6)', cursor: 'default' }} />
                : <span onClick={(e) => e.stopPropagation()} style={{ color: 'rgba(255,255,255,.8)', fontSize: 14, cursor: 'default' }}>No image for this scene yet.</span>}

              {/* Scene / image counters */}
              <div onClick={(e) => e.stopPropagation()}
                style={{ position: 'absolute', top: 18, left: 22, color: 'rgba(255,255,255,.92)', fontSize: 13, fontWeight: 600, display: 'flex', gap: 10, cursor: 'default' }}>
                <span>Scene {cur + 1} / {total}</span>
                {lbMulti && <span style={{ opacity: 0.65 }}>· Image {lightbox.ver + 1} / {lbVersions.length}</span>}
              </div>

              {/* Close */}
              <button type="button" title="Close (Esc)" onClick={(e) => { e.stopPropagation(); setLightbox(null) }}
                style={{ ...LB_BTN, top: 14, right: 16, width: 40, height: 40, fontSize: 16, cursor: 'pointer' }}>
                <Icon name="xmark" />
              </button>

              {/* Previous / next scene */}
              {total > 1 && lbArrow('chevron-left', 'Previous scene (←)', cur <= 0,
                () => lbMove(-1), { left: 18, top: '50%', transform: 'translateY(-50%)' })}
              {total > 1 && lbArrow('chevron-right', 'Next scene (→)', cur >= total - 1,
                () => lbMove(1), { right: 18, top: '50%', transform: 'translateY(-50%)' })}

              {/* Other images generated for this scene */}
              {lbMulti && lbArrow('chevron-up', 'Previous image for this scene (↑)', lightbox.ver <= 0,
                () => lbVerMove(-1), { top: 64, left: '50%', transform: 'translateX(-50%)' })}
              {lbMulti && lbArrow('chevron-down', 'Next image for this scene (↓)', lightbox.ver >= lbVersions.length - 1,
                () => lbVerMove(1), { bottom: 22, left: '50%', transform: 'translateX(-50%)' })}
            </div>
          )}

          {inpaint !== null && scenes[inpaint] && (
            <InpaintModal src={imgUrl(scenes[inpaint])} aspect={aspect} busy={busy === 'inpaint'} error={inpaintErr}
              onApply={applyInpaint} onClose={() => setInpaint(null)} />
          )}
        </>
      )}

      {/* ── Characters tab ───────────────────────────────────────────────────── */}
      {view === 'characters' && !job && (
        <div className="bento">
          <Card span={7} well>
            <p className="body-1" style={{ margin: 0 }}>Load a script first to manage its characters.</p>
            <div className="row gap-10 mt-16">
              <Button variant="primary" icon="folder-open" onClick={() => setView('scripts')}>Browse scripts</Button>
              <Button variant="ghost" icon="wand-magic-sparkles" onClick={() => go('create')}>Create new</Button>
            </div>
          </Card>
        </div>
      )}

      {view === 'characters' && job && (
        <div className="bento">
          {!!newsPeople?.unresolved?.length && (
            <Card span={12} className="reveal reveal-d1">
              <Banner tone="warn">
                Some news identities or portraits are uncertain. Characters use the best available match or a description-based fallback, and automatic creation continues. Generated portraits are not verified likenesses. You can review the details below and replace a reference if needed.
              </Banner>
              <ul style={{ fontSize: 13, marginBottom: 0 }}>
                {newsPeople.unresolved.map((person, index) => <li key={`${person.name}-${index}`}><strong>{person.name}</strong>: {person.reason}</li>)}
              </ul>
            </Card>
          )}
          <Card span={12} well className="reveal reveal-d1">
            <div className="row center gap-10">
              <Icon name="user-group" style={{ color: 'var(--ink-3)' }} />
              <span className="muted" style={{ fontSize: 12.5 }}>
                The main characters for this video. Their name and look are woven into the scene images so they
                stay consistent across the film. Edit them or accept as is — they stay with this script unless you
                <strong> save one to your catalogue</strong> to reuse in future videos.
              </span>
            </div>
          </Card>

          {/* The SAME wall for every film — characters, locations, wardrobe,
              references — rather than a bare list that grows controls when a
              scene turns acted. References feed the acted takes (and painted
              first frames); a note says so when nothing is acted yet. */}
          <ScriptVisuals jobId={job.job_id}
            onAddCharacter={addCharacter} addingCharacter={charBusy === 'add'}
            sceneIds={(job.scenes || []).map((s) => s.id)}
            castNames={[...new Set([...castCatalogue.map((c) => c.name),
              // Whoever is on screen anywhere — a silent take's cast never
              // speaks, so the lines alone would hide them from "worn by".
              ...(job.scenes || []).flatMap((s) => s.cast || []),
              ...(job.scenes || []).flatMap((s) => (s.lines || []).map((l) => l.speaker))].filter(Boolean))]}
            settingHint={(job.scenes || []).map((s) => s.setting || s.metadata?.setting).find(Boolean) || ''}>
            {!someActedShape && (
              <Card span={12} well>
                <span className="muted" style={{ fontSize: 12.5 }}>
                  No scene is acted yet — location, wardrobe and reference images feed
                  the acted takes, so they wait until a scene switches to
                  <strong> Dialogue</strong> (or a silent beat is performed on H3).
                  Characters are woven into every scene image either way.
                </span>
              </Card>
            )}
          </ScriptVisuals>

          {characters.length === 0 && (
            <Card span={12} well className="reveal reveal-d2">
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                No recurring characters were identified for this script. Click <strong>Add character</strong> to define one.
              </p>
            </Card>
          )}

          {characters.map((c, i) => {
            const b = charBusy === c.id
            return (
              <Card key={c.id} span={6} padLg className={`reveal reveal-d${(i % 3) + 1}`}>
                <div className="row gap-16 row--wrap" style={{ alignItems: 'flex-start' }}>
                  <div style={{ width: 176, flex: '0 0 auto' }}>
                    <div onClick={() => openCharLightbox(c)}
                      style={{ position: 'relative', borderRadius: 'var(--r-md)', overflow: 'hidden', aspectRatio: '1 / 1', background: 'var(--paper-2)', cursor: c.has_image ? 'zoom-in' : 'default' }}>
                      {c.has_image
                        ? <img src={c.image_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                        : <div className={`gfill ${b ? 'skel' : 'g' + (i % 6)}`} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {!b && <Icon name="user" style={{ color: 'var(--ink-3)', fontSize: 26 }} />}
                          </div>}
                      {c.has_image && (
                        <span style={{ position: 'absolute', right: 8, bottom: 8, background: 'rgba(45,51,53,.72)', color: '#fff', fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 6, display: 'inline-flex', alignItems: 'center', gap: 5, backdropFilter: 'blur(4px)' }}>
                          <Icon name="up-right-and-down-left-from-center" /> Full size
                        </span>
                      )}
                    </div>
                    <div className="stack gap-6 mt-10">
                      <GuidedRegenButton block size="sm" variant="ghost" icon="rotate-right"
                        label={c.has_image ? 'Regenerate look' : 'Generate look'} busyLabel="Painting…"
                        busy={b} disabled={b}
                        onRegen={(instr) => genCharLook(c, instr)} chips={REGEN_CHIPS.look} />

                      <label className="btn btn--ghost btn--sm btn--block" style={{ cursor: b ? 'default' : 'pointer' }}>
                        <Icon name="upload" /> Upload
                        <input type="file" accept="image/*" hidden disabled={b}
                          onChange={(e) => { uploadCharLook(c, e.target.files?.[0]); e.target.value = '' }} />
                      </label>
                      {c.has_image && (
                        <Button variant="quiet" size="sm" block icon="trash-can" disabled={b} onClick={() => clearCharLook(c)}>Remove look</Button>
                      )}
                    </div>
                  </div>

                  <div className="stack gap-14" style={{ flex: 1, minWidth: 200 }}>
                    <Field label="Name">
                      <input className="input" value={c.name || ''}
                        onChange={(e) => setCharField(c.id, 'name', e.target.value)}
                        onBlur={() => saveCharacter(c)} />
                    </Field>
                    <Field label="Also called" hint="Comma-separated aliases the narration may use.">
                      <input className="input" value={aliasValue(c)}
                        onChange={(e) => setAliasDraft((d) => ({ ...d, [c.id]: e.target.value }))}
                        onBlur={() => commitAliases(c)} />
                    </Field>
                    <Field label="Appearance" hint="Fixed look — drawn the same way in every scene.">
                      <textarea className="textarea" rows={4} value={c.description || ''}
                        onChange={(e) => setCharField(c.id, 'description', e.target.value)}
                        onBlur={() => saveCharacter(c)} />
                    </Field>
                    <Field label="Voice" hint={someActed
                      ? 'Passed to the video model as this character\u2019s <Audio N> reference so they sound the same in every scene. Leave it unset and the model invents a voice \u2014 which will drift between scenes.'
                      : 'Cloned voice this character speaks with in dialogue scenes.'}>
                      <select className="input" value={c.voice || ''} disabled={b}
                        onChange={(e) => setCharVoice(c, e.target.value)}>
                        <option value="">{someActed
                          ? 'Let the model invent the voice (no reference)'
                          : 'Style narrator (default)'}</option>
                        {voiceOpts.map((v) => <option key={v} value={v}>{voiceLabel(v, voiceMeta)}</option>)}
                      </select>
                    </Field>
                    <div className="row gap-10 row--wrap">
                      <Button variant="ghost" icon="bookmark" disabled={b || !(c.name || '').trim()} onClick={() => promoteCharacter(c)}>Save to catalogue</Button>
                      <Button variant="quiet" icon="trash-can" disabled={b} onClick={() => removeCharacter(c)}>Delete</Button>
                    </div>
                  </div>
                </div>
                <VersionStrip versions={c.history?.versions} selected={c.history?.selected}
                  onSelect={(vid) => selectCharVersion(c, vid)} onDelete={(vid) => deleteCharVersion(c, vid)}
                  aspect="1 / 1" busy={b} />
              </Card>
            )
          })}

          {/* Catalogue members and the film's locations & wardrobe sit at the
              SAME level as the script's own characters — one reference wall. */}
          {castCatalogue.map((c) => (
            <CatalogueRefCard key={`cat-${c.id || c.name}`} name={c.name} kind="Character"
              description={c.description} imageUrl={c.image_url} icon="user"
              voiceName={c.voice} voiceUrl={c.voice_url}
              editHint="Settings → Characters" />
          ))}
          {charLightbox && (
            <div onClick={() => setCharLightbox(null)}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.82)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, cursor: 'zoom-out' }}>
              {clbSrc
                ? <img src={clbSrc} alt="" onClick={(e) => e.stopPropagation()}
                    style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain', borderRadius: 8, boxShadow: '0 24px 70px rgba(0,0,0,.6)', cursor: 'default' }} />
                : <span onClick={(e) => e.stopPropagation()} style={{ color: 'rgba(255,255,255,.8)', fontSize: 14, cursor: 'default' }}>No look for this character yet.</span>}

              {/* Character name / look counter */}
              <div onClick={(e) => e.stopPropagation()}
                style={{ position: 'absolute', top: 18, left: 22, color: 'rgba(255,255,255,.92)', fontSize: 13, fontWeight: 600, display: 'flex', gap: 10, cursor: 'default' }}>
                <span>{clbChar?.name || 'Character'}</span>
                {clbVersions.length > 1 && <span style={{ opacity: 0.65 }}>· Look {charLightbox.ver + 1} / {clbVersions.length}</span>}
              </div>

              {/* Close */}
              <button type="button" title="Close (Esc)" onClick={(e) => { e.stopPropagation(); setCharLightbox(null) }}
                style={{ ...LB_BTN, top: 14, right: 16, width: 40, height: 40, fontSize: 16, cursor: 'pointer' }}>
                <Icon name="xmark" />
              </button>

              {/* Flip between kept looks for this character */}
              {clbVersions.length > 1 && lbArrow('chevron-left', 'Previous look (←)', charLightbox.ver <= 0,
                () => clbVerMove(-1), { left: 18, top: '50%', transform: 'translateY(-50%)' })}
              {clbVersions.length > 1 && lbArrow('chevron-right', 'Next look (→)', charLightbox.ver >= clbVersions.length - 1,
                () => clbVerMove(1), { right: 18, top: '50%', transform: 'translateY(-50%)' })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
