import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import { Sidebar, Banner, Icon } from './components.jsx'
import { api } from './api.js'
import { parseHash, buildHash, nameOf, pathOf } from './nav.js'
import Home from './screens/Home.jsx'
const Create = lazy(() => import('./screens/Create.jsx'))
const Script = lazy(() => import('./screens/Script.jsx'))
const Progress = lazy(() => import('./screens/Progress.jsx'))
const Activity = lazy(() => import('./screens/Activity.jsx'))
const Queue = lazy(() => import('./screens/Queue.jsx'))
const ChannelAnalytics = lazy(() => import('./screens/ChannelAnalytics.jsx'))
const Community = lazy(() => import('./screens/Community.jsx'))
const Publishing = lazy(() => import('./screens/Publishing.jsx'))
const Ideas = lazy(() => import('./screens/Ideas.jsx'))
const Library = lazy(() => import('./screens/Library.jsx'))
const EditFilm = lazy(() => import('./screens/EditFilm.jsx'))
const Settings = lazy(() => import('./screens/Settings.jsx'))
const Prompts = lazy(() => import('./screens/Prompts.jsx'))
const About = lazy(() => import('./screens/About.jsx'))

export default function App() {
  // The URL hash is the single source of truth for which page is shown and, for
  // video-scoped pages, which video (#/edit/<slug>). Everything below derives
  // from `nav`; navigation = updating the hash (see `go`).
  const [nav, setNav] = useState(() => parseHash(window.location.hash))
  const [topic, setTopic] = useState('')          // hero quick-start text
  const [createSeed, setCreateSeed] = useState(null)  // {title, description, scenes} prefill for Create
  const [job, setJob] = useState(null)            // {job_id, work_dir, title, style, music_desc, scenes, voice, resolution}
  const [meta, setMeta] = useState({ config: {}, voices: [], resolutions: [], default_resolution: '', videos_dir: '' })
  const [badges, setBadges] = useState({})
  // A screen can register a guard here to veto navigating away — Settings uses it
  // to warn about unsaved edits. Returns false to cancel the navigation.
  const leaveGuardRef = useRef(null)
  // Mobile nav: ≤720px the sidebar collapses into a hamburger-triggered drawer.
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    api.getConfig().then(setMeta).catch(() => {})
  }, [])

  // Keep `nav` in sync with the address bar: back/forward, manual edits, and
  // deep links all arrive as hashchange events.
  useEffect(() => {
    const onHash = () => { setNav(parseHash(window.location.hash)); window.scrollTo({ top: 0 }) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const route = nav.route
  const videosDir = meta.videos_dir || ''
  // Use a stage-independent path for deep links. The backend resolves the
  // film's current folder when a screen requests it.
  const workDir = nav.name ? pathOf(nav.name, videosDir) : ''
  // The Publish page is film-scoped (#/publish/<slug>); the slug resolves to the
  // film to publish, or empty to let the page pick the newest finished film.
  const publishWorkDir = (route === 'publish' && workDir) ? workDir : ''

  // Poll the "needs attention" counts for the sidebar (render activity, queue,
  // YouTube, new films) on a light interval so the indicators stay live.
  const refreshBadges = useCallback(() => api.getBadges().then(setBadges).catch(() => {}), [])
  useEffect(() => {
    refreshBadges()
    const t = setInterval(refreshBadges, 5000)
    return () => clearInterval(t)
  }, [refreshBadges])

  // Heartbeat: tell the backend the UI is actively in use (issue #98) so the
  // render holds one worker idle for cover/preview jobs. We ping only on real
  // interaction (throttled, tab-visible) — an idle-but-open tab stops counting
  // after the configured timeout and the worker rejoins the render pool.
  useEffect(() => {
    let last = 0
    const ping = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - last < 30000) return
      last = now
      api.uiHeartbeat().catch(() => {})
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart']
    events.forEach((e) => window.addEventListener(e, ping, { passive: true }))
    document.addEventListener('visibilitychange', ping)
    ping()  // opening the app counts as using it
    return () => {
      events.forEach((e) => window.removeEventListener(e, ping))
      document.removeEventListener('visibilitychange', ping)
    }
  }, [])

  // Poll the UI-worker reservation so the global banner can say when a worker
  // will free up while the UI waits on a busy render (issue #98).
  const [uiWorker, setUiWorker] = useState(null)
  useEffect(() => {
    let alive = true
    const tick = () => api.uiWorker().then((u) => { if (alive) setUiWorker(u) }).catch(() => {})
    tick()
    const t = setInterval(tick, 5000)
    return () => { alive = false; clearInterval(t) }
  }, [])

  const go = useCallback((id, payload) => {
    setMenuOpen(false)  // any navigation closes the mobile drawer
    // Video-scoped pages carry the work_dir basename in the URL. Resolve the
    // destination first so an active screen can veto a *real* navigation (a
    // changed URL) before we run any side effects below.
    const wd = payload?.workDir ?? payload?.publishWorkDir ?? ''
    const hash = buildHash(id, { name: wd ? nameOf(wd) : undefined })
      + (id === 'settings' && payload?.tab === 'channels' ? '?tab=channels' : '')
    const sameUrl = window.location.hash === hash
    if (!sameUrl && leaveGuardRef.current && !leaveGuardRef.current()) return

    if (payload?.topic != null) setTopic(payload.topic)
    // Carry an idea's title/description/scene-count into the Create form.
    // queueItemId links the resulting script back to an existing queue slot so
    // approving it updates that slot in place instead of appending (issue #43).
    // This prefill is transient (not shareable), so it rides in state, not the URL.
    if (id === 'create') setCreateSeed({
      title: payload?.title ?? payload?.topic ?? '',
      description: payload?.description ?? '',
      minutes: payload?.minutes ?? null,
      scenes: payload?.scenes ?? null,
      // The explicit scene count (0 = Auto), distinct from `scenes` above —
      // that one is a legacy count the form reads as a length.
      sceneCount: payload?.sceneCount ?? null,
      resolution: payload?.resolution ?? '',
      styleName: payload?.styleName ?? '',
      voice: payload?.voice ?? '',
      songVoice: payload?.songVoice ?? '',
      format: payload?.format ?? '',
      visualStyle: payload?.visualStyle ?? '',
      autoApprove: payload?.autoApprove,
      queueItemId: payload?.queueItemId ?? null,
      ideaId: payload?.ideaId ?? '',
    })
    // Visiting Films marks the new ones as seen (mailbox-style clear).
    if (id === 'library') api.markSeen('films').then(refreshBadges).catch(() => {})
    if (sameUrl) {
      // Same URL → no hashchange fires; refresh + scroll manually.
      setNav(parseHash(hash))
      window.scrollTo({ top: 0 })
    } else {
      window.location.hash = hash
    }
  }, [refreshBadges])

  // Deep link / refresh on a Script page: hydrate the job behind the URL slug.
  // In-app navigation pre-sets `job`, so the guard skips a redundant load.
  useEffect(() => {
    if (route !== 'script' || !nav.name || !videosDir) return
    if (job && nameOf(job.work_dir) === nav.name) return
    api.loadScript(pathOf(nav.name, videosDir))
      .then((loaded) => setJob({
        ...loaded,
        voice: loaded.voice || meta.config?.default_voice || '',
        resolution: loaded.resolution || meta.config?.resolution || meta.default_resolution || '',
      }))
      .catch(() => {})
    // `job` is intentionally omitted: the guard above prevents reload loops, and
    // re-running on every job change would fight in-app navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, nav.name, videosDir])

  // Create → Script: a fresh script was generated. If the user opted to
  // auto-approve, launch generation immediately and jump to the render screen.
  const onScriptGenerated = useCallback(async (data, choices) => {
    const nextJob = { ...data, voice: choices.voice, resolution: choices.resolution, style_name: data.style_name || choices.styleName || '', queue_item_id: choices.queueItemId || '' }
    setJob(nextJob)
    if (choices.autoApprove) {
      if (data.auto_approved) {
        if (data.started) {
          go('progress', { workDir: data.started.work_dir || nextJob.work_dir })
        } else {
          go('queue')
        }
        return
      }
      try {
        const r = await api.queueFromJob({
          job_id: nextJob.job_id, work_dir: nextJob.work_dir,
          video_title: nextJob.video_title || nextJob.title || '',
          minutes: nextJob.create_brief?.minutes || 0,
          n_scenes: nextJob.scenes?.length || 0,
          style: nextJob.style || '', resolution: choices.resolution || '',
          voice: choices.voice || '',
          music_desc: nextJob.music_desc || '',
          queue_item_id: choices.queueItemId || '',
          style_name: nextJob.style_name || '',
          approved: true,  // auto-approve opt-in → render without parking for review
        })
        if (r.started) go('progress', { workDir: nextJob.work_dir })
        else go('queue')
        return
      } catch {
        // fall through to manual review if enqueue failed
      }
    }
    go('script', { workDir: nextJob.work_dir })
  }, [go])

  // Script → Progress: generation launched.
  const onGenerationStarted = useCallback((workDir) => {
    go('progress', { workDir })
  }, [go])

  // Render/Films → Script: load the script behind a given work_dir and open the
  // Script tab on it. Throws so the caller can surface the error inline.
  const onOpenScript = useCallback(async (workDir) => {
    const loaded = await api.loadScript(workDir)
    setJob({
      ...loaded,
      voice: loaded.voice || meta.config?.default_voice || '',
      resolution: loaded.resolution || meta.config?.resolution || meta.default_resolution || '',
    })
    go('script', { workDir })
  }, [go, meta])

  // Library/Films → Script: copy an already-rendered film's script into a fresh
  // work dir and open the copy, so the user can tweak and render another film
  // without touching the original. Throws so the caller can surface the error.
  const onNewVersion = useCallback(async (workDir) => {
    const loaded = await api.duplicateScript(workDir)
    setJob({
      ...loaded,
      voice: loaded.voice || meta.config?.default_voice || '',
      resolution: loaded.resolution || meta.config?.resolution || meta.default_resolution || '',
    })
    go('script', { workDir: loaded.work_dir })
  }, [go, meta])

  // Queue → Script/Create: edit the script behind a pending queue item, linked
  // to its slot so "Approve → queue" updates it in place (issue #43). Items that
  // already have a ready script open straight in the Script tab; script-less
  // ones go to the Create form, prefilled, to draft a script first.
  const onEditQueueScript = useCallback(async (item) => {
    if (item.script_ready && item.work_dir && item.video_job_id) {
      const loaded = await api.loadScript(item.work_dir)
      setJob({
        ...loaded,
        voice: item.gen_voice || loaded.voice || meta.config?.default_voice || '',
        resolution: item.gen_resolution || loaded.resolution || meta.config?.resolution || meta.default_resolution || '',
        style: item.gen_style || loaded.style || '',
        style_name: item.gen_style_name || loaded.style_name || '',
        queue_item_id: item.id,
      })
      go('script', { workDir: item.work_dir })
      return
    }
    go('create', {
      title: item.final_title || item.title || '',
      description: item.video_prompt || item.comment_text || '',
      minutes: item.suggested_minutes || null,
      scenes: item.suggested_scene_count || null,
      resolution: item.gen_resolution || '',
      styleName: item.gen_style_name || '',
      queueItemId: item.id,
      news: !!item.news,
    })
  }, [go, meta])

  const screen = (() => {
    // A deep link to a video page before config has loaded can't resolve its
    // work_dir yet; wait so we open the linked video, not the active one.
    if (nav.name && !videosDir && ['script', 'progress', 'remix', 'editfilm'].includes(route)) {
      return <div style={{ padding: 40 }}>Loading…</div>
    }
    switch (route) {
      case 'home': return <Home go={go} initialTopic={topic} setTopic={setTopic} />
      case 'create': return <Create seed={createSeed} meta={meta} onGenerated={onScriptGenerated} />
      case 'script': return <Script job={job} setJob={setJob} meta={meta} onGenerate={onGenerationStarted} go={go} />
      case 'progress': return <Progress workDir={workDir} job={job} go={go} onOpenScript={onOpenScript} />
      case 'activity': return <Activity go={go} />
      // remix is kept as a deep-link alias for the unified Edit film screen.
      case 'remix': return <EditFilm workDir={workDir} go={go} meta={meta} initialTab="film" />
      case 'queue': return <Queue go={go} onEditScript={onEditQueueScript} meta={meta} />
      case 'analytics': return <ChannelAnalytics meta={meta} go={go} initialTab="analytics" />
      case 'community': return <Community />
      case 'publish': return <Publishing go={go} meta={meta} initialWorkDir={publishWorkDir} />
      case 'ideas': return <Ideas go={go} meta={meta} />
      case 'library': return <Library go={go} onOpenProgress={(wd) => go('progress', { workDir: wd })} onOpenEdit={(wd) => go('editfilm', { workDir: wd })} onNewVersion={onNewVersion} />
      case 'editfilm': return <EditFilm workDir={workDir} go={go} meta={meta} />
      case 'engagement': return <ChannelAnalytics meta={meta} go={go} initialTab="predictive" />
      case 'settings': return <Settings meta={meta} setMeta={setMeta} leaveGuardRef={leaveGuardRef} go={go} />
      case 'prompts': return <Prompts go={go} leaveGuardRef={leaveGuardRef} />
      case 'about': return <About />
      default: return <Home go={go} />
    }
  })()

  // Only surface the banner when we can name a wait time — i.e. the UI is in use
  // but every render worker is busy and we have an ETA until one frees.
  const uiWait = uiWorker?.active && !uiWorker.available && uiWorker.eta_text

  return (
    <div className={`shell${menuOpen ? ' is-nav-open' : ''}`}>
      {/* Mobile top bar — the hamburger opens the sidebar as a drawer (≤720px). */}
      <header className="topbar">
        <button className="topbar__menu" onClick={() => setMenuOpen(true)} aria-label="Open menu">
          <Icon name="bars" />
        </button>
        <span className="topbar__title">Spielbot</span>
      </header>
      <Sidebar route={route} go={go} badges={badges} />
      <div className="scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />
      <main className={`main${route === 'library' ? ' main--library' : ''}`} key={route}>
        {uiWait && (
          <Banner tone="info">A render worker for the UI will be free in {uiWorker.eta_text}.</Banner>
        )}
        {badges?.youtube_disconnected?.length > 0 && (
          <Banner tone="danger">
            YouTube disconnected — reconnect {badges.youtube_disconnected.map((c) => c.name).join(', ')} to resume publishing.{' '}
            <a href="#/settings?tab=channels" onClick={(e) => { e.preventDefault(); go('settings', { tab: 'channels' }) }} style={{ color: 'inherit', fontWeight: 600 }}>Reconnect →</a>
          </Banner>
        )}
        <Suspense fallback={<p className="muted" role="status">Loading…</p>}>{screen}</Suspense>
      </main>
    </div>
  )
}
