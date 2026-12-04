import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import {
  Card, Field, Button, Chip, Check, Icon, Banner, Segmented, RegenLabel, GuidedRegenButton,
  VersionStrip, VideoVersionStrip, MusicVersionStrip, InpaintModal, TrimModal, ContinueModal, voiceMetaMap, voiceLabel, SceneTypeControls, ActedPrompt, isActedMode, hasActedShape, continuationHonoured, ContinuationFrameNote, CatalogueRefCard,
  RestyleForm, NO_STYLE,
} from '../components.jsx'
import { api, fileUrl } from '../api.js'
import ScriptVisuals from './ScriptVisuals.jsx'
import SunoTakes from './SunoTakes.jsx'
import SunoGeneration from './SunoGeneration.jsx'
import WorkingFiles from './WorkingFiles.jsx'
import FaceRepairPicker from './FaceRepairPicker.jsx'
import { CastMember, RefTile, SoundtrackSlice, StagingWarnings, SungLines } from '../acted.jsx'

// Quick-instruction presets for the "tell it how" Re-generate popovers.
const REGEN_CHIPS = {
  title: ['Shorter', 'Punchier', 'More literal'],
  narration: ['Shorten', 'Expand', 'Simpler', 'More dramatic'],
  image_prompt: ['More detail', 'Simpler', 'Wider shot'],
  video_prompt: ['More motion', 'Slower pace', 'Static camera'],
  image: ['More detail', 'Brighter', 'Different angle'],
  video: ['More motion', 'Slower pace', 'Different angle'],
  cover: ['Bolder', 'Simpler', 'More dramatic'],
}

// The review categories a scene can be in (issue #383). 'review' is the
// unmarked default and is stored as an empty mark — the other two are what the
// backend keeps in scene_review.json.
const REVIEW_STATES = [
  { value: 'review', label: 'To be reviewed' },
  { value: 'todo', label: 'To work on' },
  { value: 'approved', label: 'Approved' },
]

const resPixels = (name) => {
  const m = /\((\d+)[×x](\d+)\)/.exec(name || '')
  return m ? Number(m[1]) * Number(m[2]) : 0
}

// Lightbox chrome (matches Script characters / scene enlargements).
const LB_BTN = {
  position: 'absolute', zIndex: 2, border: 'none', color: '#fff',
  background: 'rgba(20,22,24,.55)', backdropFilter: 'blur(6px)',
  width: 46, height: 46, borderRadius: '50%', fontSize: 18,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}

const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result)
  r.onerror = () => reject(new Error('Could not read that file.'))
  r.readAsDataURL(file)
})

// Mirror app._character_mentions: whole-word name/alias in image prompt + narration.
const characterMentions = (scene, character) => {
  const text = `${scene?.image_prompt || ''} ${scene?.narration || ''}`
  const tokens = [character?.name || '', ...((character?.aliases) || [])]
  return tokens.some((tok) => {
    const t = (tok || '').trim()
    if (!t) return false
    try {
      return new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)
    } catch {
      return text.toLowerCase().includes(t.toLowerCase())
    }
  })
}

// Poll film-task status until done/error/cancelled.
const waitFilmTask = (taskId) => new Promise((resolve, reject) => {
  const poll = setInterval(async () => {
    try {
      const t = await api.filmTaskStatus(taskId)
      if (t.status === 'done') { clearInterval(poll); resolve(t) }
      else if (t.status === 'error' || t.status === 'cancelled') {
        clearInterval(poll); reject(new Error(t.error || `Task ${t.status}`))
      }
    } catch (e) { clearInterval(poll); reject(e) }
  }, 3000)
})

// ── Per-scene card (Scenes tab) ───────────────────────────────────────────────

function SceneCard({
  scene, prevScene = null, index, total, jobId, workDir, resolution, style,
  voices, filmVoice, voiceMeta = {}, castOpts = [], actedSilent = false,
  acted = null, performance = null, review = '',
  onDelete, onMove, onReview, onSaved, onRerenderStart, onRerenderDone, initialTask,
}) {
  const [editing, setEditing] = useState(false)
  const [lightbox, setLightbox] = useState(false)
  const [title, setTitle] = useState(scene.title || '')
  const [narration, setNarration] = useState(scene.narration || '')
  // Spoken-text split: normally narration IS what the voice reads; the toggle
  // forks a separate spoken line (kept in scene metadata while on).
  const [split, setSplit] = useState(!!(scene.tts_text || '').trim())
  const [ttsText, setTtsText] = useState(scene.tts_text || '')
  const [voice, setVoice] = useState(scene.voice || '')
  const [imagePrompt, setImagePrompt] = useState(scene.image_prompt || '')
  const [videoPrompt, setVideoPrompt] = useState(scene.video_prompt || '')
  // Scene type (narration | dialogue | silent) + dialogue shots + silent
  // duration — mirrors the Script editor via the shared SceneTypeControls.
  const [sceneType, setSceneType] = useState({
    mode: scene.mode || 'narration', lines: scene.lines || [], duration: scene.duration || 0,
    setting: scene.setting || '', camera: scene.camera || '', soundscape: scene.soundscape || '',
    cast: scene.cast || [], beats: scene.beats || [], seconds: scene.seconds || 0,
    singing: !!scene.singing, no_wardrobe: !!scene.no_wardrobe,
    continues_previous: !!scene.continues_previous,
    no_first_frame: !!scene.no_first_frame,
    face_repair_mode: scene.face_repair_mode || 'inherit',
  })
  const [busy, setBusy] = useState('')
  const [fieldBusy, setFieldBusy] = useState('')
  const [taskId, setTaskId] = useState(null)
  const [taskStatus, setTaskStatus] = useState(null)
  const [error, setError] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const [history, setHistory] = useState(scene.history)
  const [videoHistory, setVideoHistory] = useState(scene.video_history)
  const [selecting, setSelecting] = useState(false)
  const [inpaint, setInpaint] = useState(false)
  const [inpaintErr, setInpaintErr] = useState('')
  const [trim, setTrim] = useState(false)
  const [trimErr, setTrimErr] = useState('')
  const [cont, setCont] = useState(false)
  const [contErr, setContErr] = useState('')
  const [faceOptions, setFaceOptions] = useState(null)
  const pollRef = useRef(null)
  const resumedRef = useRef(null)

  // Load a scene into the editor fields. The card seeds its state from the
  // props once per scene id, so a server-rewritten scene (mode conversion) has
  // to be adopted explicitly — a refetch alone leaves the old values on screen.
  const adopt = (s) => {
    if (!s) return
    setTitle(s.title || '')
    setNarration(s.narration || '')
    setSplit(!!(s.tts_text || '').trim())
    setTtsText(s.tts_text || '')
    setVoice(s.voice || '')
    setImagePrompt(s.image_prompt || '')
    setVideoPrompt(s.video_prompt || '')
    setSceneType({
      mode: s.mode || 'narration', lines: s.lines || [], duration: s.duration || 0,
      setting: s.setting || '', camera: s.camera || '', soundscape: s.soundscape || '',
      no_wardrobe: !!s.no_wardrobe,
      continues_previous: !!s.continues_previous,
      no_first_frame: !!s.no_first_frame,
      face_repair_mode: s.face_repair_mode || 'inherit',
      cast: s.cast || [], beats: s.beats || [], seconds: s.seconds || 0,
      singing: !!s.singing,
    })
  }

  useEffect(() => {
    adopt(scene)
    setEditing(false)
  }, [scene.id])

  const persist = async (override = null) => {
    const st = override || sceneType
    try {
      await api.saveScene(jobId, scene.id, {
        title, narration, tts_text: split ? ttsText : '', voice, image_prompt: imagePrompt, video_prompt: videoPrompt,
        mode: st.mode || 'narration', lines: st.lines || [], duration: st.duration || 0,
        // Acted-scene fields — the server assembles the video prompt from these.
        setting: st.setting ?? null, camera: st.camera ?? null,
        soundscape: st.soundscape ?? null, cast: st.cast ?? null,
        beats: st.beats ?? null, seconds: st.seconds ?? null,
        no_wardrobe: !!st.no_wardrobe,
        continues_previous: !!st.continues_previous,
        no_first_frame: !!st.no_first_frame,
        face_repair_mode: st.face_repair_mode || 'inherit',
      })
      return true
    } catch (e) {
      setError(e.message)
      return false
    }
  }
  // Patch scene-type state; persist the computed value immediately for discrete
  // edits (commit=true) and on blur (commitType) — functional updater reads the
  // latest state so nothing saves a stale value.
  const changeType = (patch, commit) => setSceneType((s) => { const u = { ...s, ...patch }; if (commit) persist(u); return u })
  const commitType = () => setSceneType((s) => { persist(s); return s })

  const setters = { title: setTitle, narration: setNarration, image_prompt: setImagePrompt, video_prompt: setVideoPrompt }
  const regenField = async (field, instruction = '') => {
    setFieldBusy(field); setError('')
    try {
      const r = await api.regenField(jobId, scene.id, field, { title, narration, image_prompt: imagePrompt, video_prompt: videoPrompt, instruction })
      setters[field](r.value)
    } catch (e) { setError(e.message) } finally { setFieldBusy('') }
  }

  const saveAndClose = async () => {
    await persist()
    setEditing(false)
    onSaved()
  }

  const startPolling = useCallback((tid) => {
    if (pollRef.current) clearInterval(pollRef.current)
    setTaskId(tid)
    setTaskStatus('running')
    pollRef.current = setInterval(async () => {
      try {
        const r = await api.filmTaskStatus(tid)
        if (r.status === 'done' || r.status === 'cancelled') {
          clearInterval(pollRef.current)
          pollRef.current = null
          setTaskId(null)
          setTaskStatus(null)
          setBusy('')
          onRerenderDone()
        } else if (r.status === 'error') {
          clearInterval(pollRef.current)
          pollRef.current = null
          setTaskId(null)
          setTaskStatus(null)
          setBusy('')
          setError(r.error || 'Re-render failed')
          onRerenderDone()
        }
      } catch (e) {
        clearInterval(pollRef.current)
        pollRef.current = null
        setTaskId(null)
        setTaskStatus(null)
        setBusy('')
        setError(e.message)
        onRerenderDone()
      }
    }, 3000)
  }, [onRerenderDone])

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current) }, [])

  useEffect(() => {
    if (initialTask && initialTask.task_id !== resumedRef.current && !pollRef.current) {
      resumedRef.current = initialTask.task_id
      if (initialTask.status === 'error') {
        // A re-render that failed while we were away — surface it so the user
        // knows to retry instead of silently seeing the old frame/clip. It's
        // terminal, so don't start polling; the next re-render clears it.
        setError(initialTask.error || 'Re-render failed')
      } else {
        setBusy(initialTask.component || '')
        startPolling(initialTask.task_id)
      }
    }
  }, [initialTask, startPolling])

  useEffect(() => { setHistory(scene.history) }, [scene.history])
  useEffect(() => { setVideoHistory(scene.video_history) }, [scene.video_history])

  const selectVersion = async (versionId) => {
    setSelecting(true)
    setError('')
    try {
      const r = await api.selectFilmPreview(workDir, scene.id, versionId)
      setHistory(r.history)
      setSceneType((st) => ({ ...st, no_first_frame: false }))
    } catch (e) {
      setError(e.message)
    } finally {
      setSelecting(false)
    }
  }

  const selectVideoVersion = async (versionId) => {
    setSelecting(true)
    setError('')
    try {
      const r = await api.selectFilmVideo(workDir, scene.id, versionId)
      setVideoHistory(r.video_history)
    } catch (e) {
      setError(e.message)
    } finally {
      setSelecting(false)
    }
  }

  const deleteVersion = async (versionId) => {
    setSelecting(true)
    setError('')
    try {
      const r = await api.deleteFilmPreview(workDir, scene.id, versionId)
      setHistory(r.history)
    } catch (e) {
      setError(e.message)
    } finally {
      setSelecting(false)
    }
  }

  const deleteVideoVersion = async (versionId) => {
    setSelecting(true)
    setError('')
    try {
      const r = await api.deleteFilmVideo(workDir, scene.id, versionId)
      setVideoHistory(r.video_history)
    } catch (e) {
      setError(e.message)
    } finally {
      setSelecting(false)
    }
  }

  // Bring-your-own first frame: an uploaded or pasted image becomes the
  // scene's initial frame (kept in the version strip like a painted one).
  const applyUpload = async (filename, data) => {
    setSelecting(true)
    setError('')
    try {
      const r = await api.uploadFilmPreview(workDir, scene.id, filename, data)
      setHistory(r.history)
      setSceneType((st) => ({ ...st, no_first_frame: false }))
      onSaved()
    } catch (e) {
      setError(e.message)
    } finally {
      setSelecting(false)
    }
  }

  const pasteFrame = async () => {
    setError('')
    try {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (type) {
          const blob = await item.getType(type)
          return applyUpload(`pasted.${type.split('/')[1] || 'png'}`, await fileToDataUrl(blob))
        }
      }
      throw new Error('No image on the clipboard.')
    } catch (e) {
      setError(e.message)
    }
  }

  const applyInpaint = async (mask, editPrompt, denoise) => {
    setBusy('inpaint'); setInpaintErr('')
    try {
      const r = await api.inpaintFilmScene(workDir, scene.id, mask, editPrompt, denoise)
      setHistory(r.history)
      setInpaint(false)
    } catch (e) { setInpaintErr(e.message) } finally { setBusy('') }
  }

  const applyTrim = async (endSeconds) => {
    setBusy('trim'); setTrimErr('')
    try {
      const r = await api.trimFilmScene(workDir, scene.id, endSeconds)
      setVideoHistory(r.video_history)
      setTrim(false)
    } catch (e) { setTrimErr(e.message) } finally { setBusy('') }
  }

  // The continuation renders like a re-shoot (worker queue, minutes) rather than
  // like a trim, so the modal closes and the card shows the same busy state.
  const applyContinue = async ({ seconds, direction, lines }) => {
    setBusy('continue'); setContErr(''); setError('')
    onRerenderStart('continue')
    try {
      const r = await api.continueFilmScene(workDir, scene.id, { seconds, direction, lines })
      setCont(false)
      if (r.task_id) startPolling(r.task_id)
      else { setBusy(''); onRerenderDone() }
    } catch (e) {
      setBusy(''); setContErr(e.message); onRerenderDone()
    }
  }

  const queueRerender = async (component, instruction, repair) => {
    setBusy(component)
    setError('')
    onRerenderStart(component)
    try {
      const r = await api.rerenderFilmScene(workDir, scene.id, component, instruction, repair)
      if (r.task_id) {
        startPolling(r.task_id)
      } else {
        setBusy('')
        onRerenderDone()
      }
    } catch (e) {
      setBusy('')
      setError(e.message)
      onRerenderDone()
    }
  }

  const rerender = async (component, instruction = '') => {
    if (await persist()) await queueRerender(component, instruction)
  }

  const openFaceRepair = async () => {
    setBusy('face_options')
    setError('')
    try {
      if (editing && !await persist()) { setBusy(''); return }
      const options = await api.faceRepairOptions(workDir, scene.id)
      if (!options.characters.length) {
        throw new Error('Add an on-screen character with a reference portrait or sheet, then try Repair face again.')
      }
      if (options.characters.length === 1) {
        await queueRerender('face_repair', '', { source_token: options.source_token })
      } else {
        setFaceOptions(options)
        setBusy('')
      }
    } catch (e) {
      setError(e.message)
      setBusy('')
    }
  }

  // Recreate also queues a new first frame and take, using the rewritten
  // fields on the server without saving stale editor state over them.
  const rewriteActed = async (instruction = '', recreate = false) => {
    setBusy(recreate ? 'scene' : 'rewrite')
    setError('')
    let queued = false
    try {
      if (!await persist()) return
      const r = await api.regenActedScene(jobId, scene.id, instruction, recreate)
      adopt(r?.scene)
      if (r.task_id) {
        queued = true
        onRerenderStart('scene')
        startPolling(r.task_id)
      }
      await onSaved()
    } catch (e) {
      setError(e.message)
    } finally {
      if (!queued) setBusy('')
    }
  }

  // Sticky: the server records "no first frame" on the scene, so the next
  // render no longer repaints one. Re-generating or picking a kept version
  // clears it again.
  const removeFirstFrame = async () => {
    setError('')
    try {
      await api.removeScenePreview(jobId, scene.id)
      setSceneType((st) => ({ ...st, no_first_frame: true }))
      await onSaved()
    } catch (e) { setError(e.message) }
  }

  const setNoFirstFrame = async (on) => {
    const st = { ...sceneType, no_first_frame: on }
    setSceneType(st)
    await persist(st)
    await onSaved()
  }

  const isRendering = !!busy || !!taskId
  const selectedVersion = history?.versions?.find((v) => v.id === history.selected)
  const previewUrl = selectedVersion ? fileUrl(selectedVersion.path)
    : (scene.preview_url || (scene.preview_path ? fileUrl(scene.preview_path) : ''))
  const selectedTake = videoHistory?.versions?.find((v) => v.id === videoHistory.selected)
  const videoUrl = selectedTake ? fileUrl(selectedTake.path) : scene.video_url
  const aspect = (() => { const m = /\((\d+)[×x](\d+)\)/.exec(resolution || ''); return m ? `${m[1]} / ${m[2]}` : '16 / 9' })()
  const actedShape = hasActedShape(sceneType.mode, actedSilent, sceneType.singing)

  return (
    <>
      {faceOptions && (
        <FaceRepairPicker options={faceOptions} onClose={() => setFaceOptions(null)}
          onApply={(targets) => {
            setFaceOptions(null)
            queueRerender('face_repair', '', { face_targets: targets, source_token: faceOptions.source_token })
          }} />
      )}
      {inpaint && (
        <InpaintModal src={previewUrl} aspect={aspect} busy={busy === 'inpaint'} error={inpaintErr}
          onApply={applyInpaint} onClose={() => setInpaint(false)} />
      )}

      {trim && videoUrl && (
        <TrimModal src={videoUrl} busy={busy === 'trim'} error={trimErr}
          onApply={applyTrim} onClose={() => setTrim(false)} />
      )}

      {cont && videoUrl && (
        <ContinueModal src={videoUrl} castOpts={sceneType.cast?.length ? sceneType.cast : castOpts}
          busy={busy === 'continue'} error={contErr}
          onApply={applyContinue} onClose={() => setCont(false)} />
      )}

      {lightbox && previewUrl && (
        <div
          onClick={() => setLightbox(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(0,0,0,.88)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'zoom-out',
          }}
        >
          <img
            src={previewUrl}
            alt=""
            style={{ maxWidth: '92vw', maxHeight: '92vh', objectFit: 'contain', borderRadius: 6 }}
            onClick={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => setLightbox(false)}
            style={{
              position: 'fixed', top: 18, right: 22,
              background: 'rgba(255,255,255,.15)', border: 'none', borderRadius: '50%',
              width: 36, height: 36, cursor: 'pointer',
              color: '#fff', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Icon name="xmark" />
          </button>
        </div>
      )}

      <Card span={12} className="reveal" style={{ padding: 0, overflow: 'hidden' }}>
        <fieldset disabled={busy === 'scene'} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="film-media" style={{ display: 'flex', gap: 1, background: 'var(--line)' }}>
            <div
              onClick={() => previewUrl && setLightbox(true)}
              style={{
                flex: 1, position: 'relative',
                background: 'var(--paper-2)', aspectRatio: aspect,
                cursor: previewUrl ? 'zoom-in' : 'default',
              }}
            >
              {previewUrl
                ? <img src={previewUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
                : <div className={`gfill g${index % 6}`} style={{ position: 'absolute', inset: 0 }} />
              }
              {isRendering && (
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="spinner" spin style={{ color: '#fff', fontSize: 20 }} />
                </div>
              )}
              <span style={{ position: 'absolute', top: 6, left: 8, fontWeight: 700, fontSize: 11, color: '#fff', background: 'rgba(0,0,0,.5)', padding: '2px 7px', borderRadius: 4 }}>
                {String(index + 1).padStart(2, '0')}
              </span>
              <span style={{ position: 'absolute', top: 6, right: 8, fontSize: 10, letterSpacing: '.04em', textTransform: 'uppercase', color: '#fff', background: 'rgba(0,0,0,.5)', padding: '2px 7px', borderRadius: 4, pointerEvents: 'none' }}>
                Initial frame
              </span>
              {previewUrl && !isRendering && (
                <span style={{ position: 'absolute', bottom: 6, right: 8, color: '#fff', opacity: 0.7, fontSize: 13 }}>
                  <Icon name="magnifying-glass-plus" />
                </span>
              )}
            </div>

            <div style={{ flex: 1, position: 'relative', background: '#000', aspectRatio: aspect }}>
              {videoUrl
                ? <video src={videoUrl} controls style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }} />
                : (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'rgba(255,255,255,.55)' }}>
                    <Icon name="film" style={{ fontSize: 22 }} />
                    <span style={{ fontSize: 12 }}>No video yet</span>
                  </div>
                )
              }
              <span style={{ position: 'absolute', top: 6, left: 8, fontSize: 10, letterSpacing: '.04em', textTransform: 'uppercase', color: '#fff', background: 'rgba(0,0,0,.5)', padding: '2px 7px', borderRadius: 4, pointerEvents: 'none' }}>
                Film
              </span>
            </div>
          </div>

          <div style={{ padding: '14px 16px' }}>
            {continuationHonoured(sceneType, prevScene, actedSilent) && (
              <ContinuationFrameNote acted={actedShape} />
            )}
            {!editing ? (
              <>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 6 }}>
                  <div style={{ flex: 1, fontWeight: 700, fontSize: 14 }}>{title || `Scene ${index + 1}`}</div>
                  <div className="row gap-6" style={{ flexShrink: 0 }}>
                    <Chip>{scene.effective_voice || filmVoice || 'Default (F5-TTS)'}</Chip>
                    {videoUrl
                      ? <Chip tone={scene.has_final ? 'ok' : 'warn'} dot>{scene.has_final ? 'Rendered' : 'Partial'}</Chip>
                      : <Chip tone="warn">No video</Chip>
                    }
                    {review === 'approved'
                      ? <Chip tone="ok"><Icon name="circle-check" /> Approved</Chip>
                      : review === 'todo'
                        ? <Chip tone="warn"><Icon name="screwdriver-wrench" /> To work on</Chip>
                        : <Chip><Icon name="clipboard-check" /> To be reviewed</Chip>}
                  </div>
                </div>
                {narration && (
                  <p style={{ fontSize: 12.5, color: 'var(--ink-2)', margin: 0, lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {narration}
                  </p>
                )}
                {(imagePrompt || videoPrompt) && (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {imagePrompt && (
                      <div style={{ fontSize: 11.5, color: 'var(--ink-3)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                        <span style={{ fontWeight: 600, marginRight: 4 }}>Image:</span>{imagePrompt}
                      </div>
                    )}
                    {videoPrompt && (
                      <div style={{ fontSize: 11.5, color: 'var(--ink-3)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                        <span style={{ fontWeight: 600, marginRight: 4 }}>Video:</span>{videoPrompt}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="stack gap-14">
                <Field label={<RegenLabel busy={fieldBusy === 'title'} onRegen={(instr) => regenField('title', instr)} chips={REGEN_CHIPS.title}>Title</RegenLabel>}>
                  <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <SceneTypeControls scene={sceneType} castOpts={castOpts} actedSilent={actedSilent}
                  isFirst={index === 0}
                  onChange={changeType} onCommit={commitType}
                  onConvert={async (m) => {
                    setError('')
                    try {
                      const r = await api.convertSceneMode(jobId, scene.id, m)
                      adopt(r?.scene)
                      onSaved()
                    } catch (e) { setError(e.message) }
                  }} />
                {(sceneType.mode || 'narration') === 'narration' && (<>
                  <Field label={<RegenLabel busy={fieldBusy === 'narration'} onRegen={(instr) => regenField('narration', instr)} icon="microphone-lines" chips={REGEN_CHIPS.narration}>Narration</RegenLabel>}>
                    <textarea className="textarea" rows={3} value={narration} onChange={(e) => setNarration(e.target.value)} />
                  </Field>
                  <div>
                    <Check checked={split}
                      onChange={(v) => { setSplit(v); if (v && !ttsText.trim()) setTtsText(narration) }}
                      label="Split spoken text from the narration — the voice reads its own line while captions keep the narration" />
                    {split && (
                      <div className="mt-10">
                        <Field label="Spoken text — what the voice reads on re-render"
                          hint="Respell tricky words (lead pipes → led pipes, lives → livz) and add [pause] or [pause:1.5] for real silence. Untick to speak the narration again.">
                          <textarea className="textarea" rows={2} value={ttsText} placeholder={narration}
                            onChange={(e) => setTtsText(e.target.value)} />
                        </Field>
                      </div>
                    )}
                  </div>
                  <Field label="Narrator voice" hint="Leave on film narrator unless this scene should use a different voice. Re-render narration after changing it.">
                    <select className="select" value={voice} onChange={(e) => setVoice(e.target.value)}>
                      <option value="">Film narrator ({filmVoice || 'Default (F5-TTS)'})</option>
                      {(voices || []).map((v) => <option key={v} value={v}>{voiceLabel(v, voiceMeta)}</option>)}
                    </select>
                  </Field>
                </>)}
                {isActedMode(sceneType.mode) ? (
                  <ActedPrompt prompt={videoPrompt} edited={!!scene.prompt_edited}
                    refs={acted?.pictures || (sceneType.cast || []).map((n, i) => ({ slot: i + 1, name: n }))}
                    audios={acted?.audios || []}
                    onSave={async (text) => {
                      try {
                        const r = await api.saveScene(jobId, scene.id, {
                          title, narration, image_prompt: '', video_prompt: videoPrompt,
                          mode: sceneType.mode, prompt: text,
                        })
                        if (r?.scene) setVideoPrompt(r.scene.video_prompt || '')
                        onSaved()
                      } catch (e) { setError(e.message) }
                    }}
                    onRebuild={async () => {
                      try {
                        const r = await api.saveScene(jobId, scene.id, {
                          title, narration, image_prompt: '', video_prompt: videoPrompt,
                          mode: sceneType.mode, prompt: '',
                        })
                        if (r?.scene) setVideoPrompt(r.scene.video_prompt || '')
                        onSaved()
                      } catch (e) { setError(e.message) }
                    }} />
                ) : (<>
                <Field label={<RegenLabel busy={fieldBusy === 'image_prompt'} onRegen={(instr) => regenField('image_prompt', instr)} icon="image" chips={REGEN_CHIPS.image_prompt}>Image prompt</RegenLabel>}
                  hint={hasActedShape(sceneType.mode, actedSilent, sceneType.singing)
                    ? 'FLUX — the frame this take opens on' : 'FLUX — static frame'}>
                  <textarea className="textarea" rows={3} value={imagePrompt} onChange={(e) => setImagePrompt(e.target.value)} />
                </Field>
                <Field label={<RegenLabel busy={fieldBusy === 'video_prompt'} onRegen={(instr) => regenField('video_prompt', instr)} icon="film" chips={REGEN_CHIPS.video_prompt}>Video prompt</RegenLabel>}
                  hint={hasActedShape(sceneType.mode, actedSilent, sceneType.singing)
                    ? 'Stands in as the setting while the Setting field above is empty'
                    : 'For the video engine (LTX / MiniMax H3) — motion & camera'}>
                  <textarea className="textarea" rows={3} value={videoPrompt} onChange={(e) => setVideoPrompt(e.target.value)} />
                </Field>
                {/* A performed silent take gets the same assembled H3 prompt a
                    dialogue scene shows — it is shot the same way. */}
                {hasActedShape(sceneType.mode, actedSilent, sceneType.singing) && (
                  <ActedPrompt label="Acted prompt" prompt={scene.acted_prompt || ''} edited={!!scene.prompt_edited}
                    refs={acted?.pictures || (sceneType.cast || []).map((n, i) => ({ slot: i + 1, name: n }))}
                    audios={acted?.audios || []}
                    onSave={async (text) => {
                      try {
                        await api.saveScene(jobId, scene.id, {
                          title, narration, image_prompt: imagePrompt, video_prompt: videoPrompt,
                          mode: sceneType.mode, prompt: text,
                        })
                        onSaved()
                      } catch (e) { setError(e.message) }
                    }}
                    onRebuild={async () => {
                      try {
                        await api.saveScene(jobId, scene.id, {
                          title, narration, image_prompt: imagePrompt, video_prompt: videoPrompt,
                          mode: sceneType.mode, prompt: '',
                        })
                        onSaved()
                      } catch (e) { setError(e.message) }
                    }} />
                )}
                </>)}
              </div>
            )}

            {error && <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 6 }}>{error}</div>}

            <div className="row gap-6 mt-14" style={{ flexWrap: 'wrap' }}>
              {!editing ? (
                <Button variant="ghost" icon="pencil" size="sm" onClick={() => setEditing(true)}>Edit</Button>
              ) : (
                <>
                  <Button variant="primary" icon="check" size="sm" onClick={saveAndClose}>Save</Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
                </>
              )}

              {(sceneType.mode || 'narration') === 'narration' && (
                <Button variant="ghost" icon="microphone-lines" size="sm" disabled={isRendering}
                  onClick={() => rerender('narration')}>
                  {busy === 'narration' ? 'Rendering…' : 'Narration'}
                </Button>
              )}
              {/* An acted scene's frame is a reference the take opens on, not
                  a render input — it can be painted, replaced (upload/paste)
                  or removed at will; narrated scenes keep the same painters. */}
              <GuidedRegenButton variant="ghost" icon="image" size="sm" disabled={isRendering}
                label={actedShape ? (previewUrl ? 'First frame' : 'Add first frame') : 'Image'}
                busyLabel="Rendering…" busy={busy === 'image'}
                onRegen={(instr) => rerender('image', instr)} chips={REGEN_CHIPS.image} align="left" />
              <Button variant="ghost" icon="wand-magic-sparkles" size="sm" disabled={isRendering || !previewUrl}
                onClick={() => { setInpaintErr(''); setInpaint(true) }}>
                Edit image
              </Button>
              <label className="btn btn--ghost btn--sm" title="Use your own image as this scene's initial frame"
                style={{ cursor: isRendering ? 'default' : 'pointer' }}>
                <Icon name="upload" /> Upload
                <input type="file" accept="image/*" hidden disabled={isRendering}
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) await applyUpload(f.name, await fileToDataUrl(f))
                  }} />
              </label>
              <Button variant="ghost" icon="paste" size="sm" disabled={isRendering}
                title="Use the image on the clipboard as this scene's initial frame"
                onClick={pasteFrame}>Paste</Button>
              {actedShape && previewUrl && (
                <Button variant="ghost" icon="trash-can" size="sm" disabled={isRendering}
                  title="Delete the first-frame image — the take renders from portraits and visuals only, and stays that way through a re-shoot"
                  onClick={removeFirstFrame}>Remove first frame</Button>
              )}
              {/* The same state as Remove first frame, as a switch — so a
                  scene that never had an image can be set to take none. */}
              {actedShape && (
                <Check checked={!!sceneType.no_first_frame} disabled={isRendering}
                  label="No first frame"
                  onChange={setNoFirstFrame} />
              )}
              {actedShape && (
                <GuidedRegenButton variant="ghost" icon="rotate-right" size="sm"
                  label="Rewrite scene" busyLabel="Rewriting…"
                  busy={busy === 'rewrite'} disabled={isRendering}
                  chips={sceneType.singing
                    ? ['Nobody sings in this shot', 'More movement', 'Closer in', 'Different setting']
                    : sceneType.mode === 'silent'
                      ? ['Slower', 'More movement', 'Closer in', 'Different setting']
                      : ['Funnier', 'Simpler words', 'More back-and-forth', 'Different setting']}
                  onRegen={rewriteActed} align="left" />
              )}
              {actedShape && (
                <GuidedRegenButton variant="ghost" icon="wand-magic-sparkles" size="sm"
                  label="Recreate scene" busyLabel="Recreating…"
                  busy={busy === 'scene'} disabled={isRendering}
                  chips={['A completely different setting', 'A different visual idea', 'Simpler staging']}
                  placeholder="Describe the replacement scene…"
                  onRegen={(instr) => rewriteActed(instr, true)} align="left" />
              )}
              <GuidedRegenButton variant="ghost" icon="film" size="sm" disabled={isRendering}
                label={actedShape ? 'Shoot again' : 'Video'} busyLabel="Rendering…" busy={busy === 'video'}
                onRegen={(instr) => rerender('video', instr)} chips={REGEN_CHIPS.video} align="left" />
              <Button variant="ghost" icon="scissors" size="sm" disabled={isRendering || !videoUrl}
                title="Cut the tail off this scene's clip — the untrimmed take is kept"
                onClick={() => { setTrimErr(''); setTrim(true) }}>
                {busy === 'trim' ? 'Trimming…' : 'Trim'}
              </Button>
              {/* Only offered where it can actually work: an acted take whose
                  motion context is still on a worker and still matches the clip
                  in the cut (scene.can_continue). */}
              {actedShape && scene.can_continue && (
                <Button variant="ghost" icon="forward-step" size="sm" disabled={isRendering || !videoUrl}
                  title="Shoot a few more seconds carrying on from the last frame — same take, no cut"
                  onClick={() => { setContErr(''); setCont(true) }}>
                  {busy === 'continue' ? 'Shooting…' : 'Continue'}
                </Button>
              )}

              <div style={{ flex: 1 }} />

              {/* Which of the three review categories this scene is in
                  (issue #383) — every one a single click away. */}
              <Segmented value={review || 'review'} onChange={(v) => onReview(scene.id, v === 'review' ? '' : v)}
                options={REVIEW_STATES.map(({ value, label }) => ({ value, label }))} />

              <Button variant="ghost" icon="chevron-up" size="sm" disabled={index === 0 || isRendering} onClick={() => onMove(index, index - 1)} />
              <Button variant="ghost" icon="chevron-down" size="sm" disabled={index >= total - 1 || isRendering} onClick={() => onMove(index, index + 1)} />

              {confirmDel ? (
                <>
                  <Button variant="danger" icon="trash-can" size="sm" onClick={async () => { setConfirmDel(false); onDelete(scene.id) }}>Confirm</Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDel(false)}>Cancel</Button>
                </>
              ) : (
                <Button variant="ghost" icon="trash-can" size="sm" disabled={isRendering} onClick={() => setConfirmDel(true)}>Delete</Button>
              )}
            </div>

            {actedShape && (
              <div className="muted mt-8" style={{ fontSize: 12 }}>
                Rewrite changes the script only. Recreate writes new image text and makes a new frame
                and video. It respects No first frame and keeps earlier images and takes in history.
              </div>
            )}

            <VersionStrip versions={history?.versions} selected={history?.selected}
              onSelect={selectVersion} onDelete={deleteVersion} aspect={aspect} busy={selecting || isRendering} />

            <div className="row center gap-10 mt-16 row--wrap">
              <label className="label-sm" htmlFor={`face-repair-${scene.id}`}>H3 face repair</label>
              <select id={`face-repair-${scene.id}`} className="select" style={{ width: 'auto' }}
                value={sceneType.face_repair_mode} disabled={isRendering}
                onChange={(e) => changeType({ face_repair_mode: e.target.value }, true)}>
                <option value="inherit">Style default</option>
                <option value="off">Off</option>
                <option value="auto">Automatic (small faces)</option>
                <option value="on">On</option>
              </select>
              <Button variant="ghost" icon="wand-magic-sparkles" size="sm" disabled={isRendering || selecting || !scene.has_final}
                title="Create an alternate take from the current video"
                onClick={openFaceRepair}>{busy === 'face_options' ? 'Checking faces…' : busy === 'face_repair' ? 'Repairing…' : 'Repair face'}</Button>
            </div>

            <VideoVersionStrip versions={videoHistory?.versions} selected={videoHistory?.selected}
              onSelect={selectVideoVersion} onDelete={deleteVideoVersion} aspect={aspect} busy={selecting || isRendering} />

            {/* The same resolved staging shown in the Script editor: acted and
                non-acted scenes stay in film order, while the cards that need
                references expose every portrait, voice and artifact in place. */}
            {acted && (
              <div className="stack gap-16 mt-24" style={{ borderTop: '1px solid var(--line)', paddingTop: 18 }}>
                <div className="row between center row--wrap gap-10">
                  <span className="label-sm">Acted take — renders from these references</span>
                  <span className="muted" style={{ fontSize: 12 }}>
                    one continuous shot{acted.silent ? ' · silent' : ' · no narrator'}
                    {performance?.engine?.label ? <> · <strong>{performance.engine.label}</strong></> : null}
                  </span>
                </div>

                <SoundtrackSlice window={acted.song_window} songUrl={performance?.song_url || ''} />
                <SungLines scene={scene} disabled={isRendering}
                  onSave={async (sings, line_times) => {
                    try {
                      await api.saveScene(jobId, scene.id, {
                        title, narration,
                        image_prompt: isActedMode(sceneType.mode) ? '' : imagePrompt,
                        video_prompt: videoPrompt, mode: sceneType.mode,
                        sings, line_times,
                      })
                      onSaved()
                    } catch (e) { setError(e.message) }
                  }} />

                <div className="row gap-16 row--wrap" style={{ alignItems: 'flex-start' }}>
                  {acted.cast.map((c) => (
                    <CastMember key={c.name} c={c}
                      audio={acted.audios.find((a) => a.name === c.name)}
                      picture={acted.pictures.find((p) => p.name === c.name)}
                      jobId={jobId} voiceOpts={voices} voiceMeta={voiceMeta}
                      onChanged={onSaved} />
                  ))}
                  {acted.pictures.filter((p) => p.kind && p.kind !== 'character').map((p) => (
                    <RefTile key={`ref-${p.slot}`} p={p} busy={isRendering}
                      onRemoveFrame={p.kind === 'frame' ? removeFirstFrame : null} />
                  ))}
                  {!acted.cast.length && (
                    <span className="muted" style={{ fontSize: 12.5 }}>Nobody on screen yet — pick the cast in Edit.</span>
                  )}
                </div>

                <StagingWarnings missingPortraits={acted.missing_portraits} unvoiced={acted.unvoiced} />
                <div className="muted" style={{ fontSize: 12 }}>
                  Looks and voices are set here. Locations, wardrobe and other references are in
                  <strong> Characters &amp; Artifacts</strong>.
                </div>
              </div>
            )}

            {actedShape && !acted && (
              <div className="muted mt-16" style={{ fontSize: 12.5 }}>
                This scene uses an acted take. Its resolved cast and artifact references appear here once the scene is saved.
              </div>
            )}
          </div>
        </fieldset>
      </Card>
    </>
  )
}

// Live preview of one title card — drawn by the backend with the exact code
// that renders the real card, debounced so typing doesn't hammer it.
function TitleCardPreview({ workDir, card, imageUrl, aspect }) {
  const [src, setSrc] = useState('')
  const key = JSON.stringify(card) + (imageUrl || '')
  useEffect(() => {
    let gone = false
    const t = setTimeout(() => {
      fetch('/api/remix/title-cards/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ work_dir: workDir, card }),
      }).then((res) => { if (!res.ok) throw new Error(); return res.blob() })
        .then((blob) => { if (!gone) setSrc((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(blob) }) })
        .catch(() => {})
    }, 350)
    return () => { gone = true; clearTimeout(t) }
  }, [key, workDir])  // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ aspectRatio: aspect, width: '100%', borderRadius: 8, overflow: 'hidden', background: 'var(--line)' }}>
      {src && <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
    </div>
  )
}

// ── Film tab: final cut + whole-video metadata + audio remix ──────────────────

function SpotifyCanvas({ workDir, disabled }) {
  const [canvas, setCanvas] = useState(null)
  const [prompt, setPrompt] = useState('')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const running = canvas?.task?.status === 'running'

  useEffect(() => {
    let active = true
    let timer
    const load = async () => {
      try {
        const result = await api.spotifyCanvas(workDir)
        if (!active) return
        setCanvas(result)
        if (result.task?.status === 'running') timer = setTimeout(load, 2000)
      } catch (e) {
        if (!active) return
        setError(e.message)
        if (running) timer = setTimeout(load, 3000)
      }
    }
    load()
    return () => { active = false; clearTimeout(timer) }
  }, [workDir, running])

  const generate = async () => {
    setStarting(true)
    setError('')
    try {
      const { task_id } = await api.generateSpotifyCanvas(workDir, prompt.trim())
      setCanvas((current) => ({ ...current, task: { task_id, status: 'running', step: 'Preparing Spotify Canvas' } }))
    } catch (e) {
      setError(e.message)
    } finally {
      setStarting(false)
    }
  }

  const busy = starting || running
  const problem = error || canvas?.task?.error
  return (
    <Card span={4} padLg>
      <span className="label-sm">Spotify Canvas</span>
      <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>A silent six-second loop for Spotify for Artists.</p>
      {canvas?.url && <>
        <video key={canvas.url} src={canvas.url} controls muted loop playsInline preload="metadata"
          className="mt-16" aria-label="Spotify Canvas preview"
          style={{ display: 'block', width: '100%', maxWidth: 240, aspectRatio: '9 / 16', borderRadius: 'var(--r-md)', background: '#000' }} />
        <a className="btn btn--ghost mt-8" href={canvas.download_url} download><Icon name="download" /> Download MP4</a>
      </>}
      {canvas && <div className="mt-16">
        <Field label="Canvas prompt" hint={canvas.url ? 'Describe the new shot and how it should move.' : 'Leave blank for a gentle camera move on a film image.'}>
          <textarea className="textarea" rows={3} maxLength={1500} value={prompt} disabled={busy}
            placeholder="Blue light drifts across a dark bedroom as the curtains sway."
            onChange={(e) => setPrompt(e.target.value)} />
        </Field>
        <Button variant="ghost" icon="rotate-right" onClick={generate}
          disabled={disabled || busy || (!!canvas.url && !prompt.trim())}>
          {busy ? 'Generating Canvas…' : canvas.url ? 'Regenerate Canvas' : 'Generate Canvas'}
        </Button>
        {running && <p className="muted" role="status">{canvas.task.step}</p>}
      </div>}
      {problem && <Banner>{problem}</Banner>}
    </Card>
  )
}

function FilmTab({ workDir, go, meta, filmTitle, onTitleChange, onScenesChanged, onSwitchToScenes }) {
  const [data, setData] = useState(null)
  const [cleanupBusy, setCleanupBusy] = useState(false)
  const [vol, setVol] = useState({ voice: 100, music: 18, ambient: 0 })
  const [musicDesc, setMusicDesc] = useState('')
  const [voice, setVoice] = useState('')
  const [musicHistory, setMusicHistory] = useState(null)
  const [videoHistory, setVideoHistory] = useState(null)
  const [musicBusy, setMusicBusy] = useState(false)
  const [musicGenerationEngine, setMusicGenerationEngine] = useState('')
  const [sunoImportId, setSunoImportId] = useState('')
  const [realignBusy, setRealignBusy] = useState(false)
  const [realignResult, setRealignResult] = useState(null)
  const [songVoice, setSongVoice] = useState('')    // "Sing it as" (song films)
  const [narratorBusy, setNarratorBusy] = useState(false)
  const [upscaleBusy, setUpscaleBusy] = useState(false)
  const [localizeLangs, setLocalizeLangs] = useState({})
  const [localizeLang, setLocalizeLang] = useState('')
  const [localizeBusy, setLocalizeBusy] = useState(false)
  const [locData, setLocData] = useState(null)      // saved localizations + original language
  const [locEdit, setLocEdit] = useState('')        // lang code open in the narration editor
  const [locDraft, setLocDraft] = useState({})      // {sceneId: edited translated text}
  const [locSaveBusy, setLocSaveBusy] = useState(false)
  const [locAudioBusy, setLocAudioBusy] = useState('')
  const [upscaleResolution, setUpscaleResolution] = useState('')
  const [upscaleMode, setUpscaleMode] = useState('flashvsr_2x')
  // Re-render the same script at another resolution (a separate film, not a
  // version of this one) — see the "Render at another size" card.
  const [reRenderResolution, setReRenderResolution] = useState('')
  const [reRenderBusy, setReRenderBusy] = useState(false)
  const [reRenderDone, setReRenderDone] = useState(null)
  // Restyle this film: the style list for the picker and the form's draft.
  const [styles, setStyles] = useState([])
  const [restyle, setRestyle] = useState({ styleName: '', style: '', repaintCast: true })
  const [restyleBusy, setRestyleBusy] = useState(false)
  const [restyleDone, setRestyleDone] = useState(null)
  useEffect(() => {
    api.getConfig().then((c) => setStyles((c?.config || c || {}).styles || [])).catch(() => {})
  }, [])
  const [ffCoverBusy, setFfCoverBusy] = useState(false)
  const [ffSeconds, setFfSeconds] = useState(1)
  const [subsBusy, setSubsBusy] = useState(false)
  // Titles & credits: the form draft (pre-filled by the backend), whether the
  // published cut carries cards right now, and the uploaded still per card.
  const [titleCards, setTitleCards] = useState(null)
  const [titleCardsApplied, setTitleCardsApplied] = useState(false)
  const [titleCardImages, setTitleCardImages] = useState({})
  const [titleCardsDefaultFont, setTitleCardsDefaultFont] = useState('')
  const [titleCardsBusy, setTitleCardsBusy] = useState(false)
  // Ending fade (dip to black): the standing length (0 = off), whether the
  // published cut fades right now, and the length the form offers.
  const [fadeOn, setFadeOn] = useState(false)
  const [fadeApplied, setFadeApplied] = useState(false)
  const [fadeSeconds, setFadeSeconds] = useState(2.5)
  const [fadeBusy, setFadeBusy] = useState(false)
  const [fonts, setFonts] = useState([])
  const [captionTracks, setCaptionTracks] = useState(null)  // [{lang, name, url}] downloadable SRTs
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [approving, setApproving] = useState(false)
  const [aspect, setAspect] = useState('16 / 9')
  const [portrait, setPortrait] = useState(false)
  const [videoDims, setVideoDims] = useState(null)

  // Whole-video metadata (like Script Cover)
  const [coverTitle, setCoverTitle] = useState(filmTitle || '')
  const [description, setDescription] = useState('')
  const [ytBusy, setYtBusy] = useState('')
  const [metaMsg, setMetaMsg] = useState('')

  // Cover image (same store + endpoints as the Script Cover tab / Publish)
  const [coverUrl, setCoverUrl] = useState('')
  const [coverHist, setCoverHist] = useState(null)
  const [coverEdit, setCoverEdit] = useState(false)
  const [coverEditErr, setCoverEditErr] = useState('')
  // Cover phrase: the short text on the cover + the opening burn (per film).
  const [coverPhrase, setCoverPhrase] = useState('')
  const [coverPhraseSaved, setCoverPhraseSaved] = useState('')
  const [coverPhraseDefault, setCoverPhraseDefault] = useState('')
  // Whether the cover has a text-free background (cover typography) — drives
  // "Re-apply title text"; covers predating it need one regeneration first.
  const [coverHasBg, setCoverHasBg] = useState(false)

  const onVideoMeta = (e) => {
    const w = e.target.videoWidth, h = e.target.videoHeight
    if (w && h) { setAspect(`${w} / ${h}`); setPortrait(h > w); setVideoDims({ w, h }) }
  }

  useEffect(() => {
    if (filmTitle) setCoverTitle((t) => t || filmTitle)
  }, [filmTitle])

  useEffect(() => {
    setError('')
    api.loadRemix(workDir)
      .then((d) => {
        setData(d)
        setVol({ voice: d.voice_vol, music: d.music_vol, ambient: d.ambient_vol })
        setRestyle({ styleName: d.style_name || '', style: d.style || '', repaintCast: true })
        setVoice(d.voice || d.voices?.[0] || '')
        setMusicDesc(d.music_desc || '')
        setMusicHistory(d.music_history)
        setVideoHistory(d.video_history)
        setTitleCards(d.title_cards || null)
        setTitleCardsApplied(!!d.title_cards_applied)
        setTitleCardImages(d.title_card_images || {})
        setTitleCardsDefaultFont(d.title_cards_default_font || '')
        setFadeOn(!!d.fade_ending)
        setFadeApplied(!!d.fade_ending_applied)
        if (d.fade_ending) setFadeSeconds(d.fade_ending)
        // Re-voicing clones a reference clip, so only library voices qualify —
        // and only one still in the library (a film can name a deleted voice).
        if (d.song) {
          const opts = (d.voices || []).filter((v) => v !== 'Default (F5-TTS)')
          setSongVoice(opts.includes(d.song.sung_as) ? d.song.sung_as : (opts[0] || ''))
        }
      })
      .catch((e) => setError(e.message))

    // Title + description + cover for the finished film (same store as Cover / Publish).
    api.ytPostPrefill(workDir).then((p) => {
      if (p.title) {
        setCoverTitle(p.title)
        onTitleChange?.(p.title)
      }
      if (p.description) setDescription(p.description)
      setCoverUrl(p.cover_url || '')
      setCoverPhrase(p.cover_phrase || '')
      setCoverPhraseSaved(p.cover_phrase || '')
      setCoverPhraseDefault(p.cover_phrase_default || '')
      setCoverHasBg(!!p.cover_has_bg)
      if (p.first_frame_cover_seconds) setFfSeconds(p.first_frame_cover_seconds)
    }).catch(() => {})
    api.coverHistory(workDir).then((r) => setCoverHist(r.history)).catch(() => {})
    api.listFonts().then((r) => setFonts(r.bundled || [])).catch(() => {})
    api.listLocalizeLanguages().then(setLocalizeLangs).catch(() => {})
    api.localizeScripts(workDir).then(setLocData).catch(() => {})
  }, [workDir])

  const refreshLocalizations = () => api.localizeScripts(workDir).then(setLocData).catch(() => {})

  const set = (k) => (e) => setVol((v) => ({ ...v, [k]: +e.target.value }))
  const currentResolution = data?.resolution || meta.default_resolution || ''
  // Square is its own orientation, not a Landscape that happens to be as tall as
  // it is wide: measuring only h > w offered a square film Landscape targets,
  // and upscaling to one crops its top and bottom away.
  const measuredOrientation = (d) => (d.h > d.w ? 'Portrait' : d.w > d.h ? 'Landscape' : 'Square')
  const orientation = videoDims ? measuredOrientation(videoDims) : String(currentResolution || '').split(' ')[0]
  const currentPixels = videoDims ? videoDims.w * videoDims.h : resPixels(currentResolution)
  // Upscale reaches finishing sizes (QHD/4K) that nothing may render at, so it
  // reads its own list rather than the render resolutions.
  const upscaleOptions = (meta?.upscale_resolutions || meta?.resolutions || [])
    .filter((r) => String(r || '').startsWith(`${orientation} `) || String(r || '').startsWith(`${orientation} (`))
    .filter((r) => resPixels(r) > currentPixels)
  // FlashVSR and the LTX latent upsampler only do whole-number factors, so
  // those modes are named by their factor and the final size follows from the
  // film — picking a size they cannot reach is what used to leave the rest of
  // the way to be covered by a plain resample.
  const UPSCALE_FACTORS = { flashvsr_2x: 2, flashvsr_4x: 4, ltx_latent_2x: 2 }
  const upscaleFactor = UPSCALE_FACTORS[upscaleMode] || null
  const filmDims = videoDims || (() => {
    const m = /\((\d+)[×x](\d+)\)/.exec(currentResolution || '')
    return m ? { w: +m[1], h: +m[2] } : null
  })()
  const factorDims = (upscaleFactor && filmDims)
    ? {
      w: Math.floor(filmDims.w * upscaleFactor / 2) * 2,
      h: Math.floor(filmDims.h * upscaleFactor / 2) * 2,
    }
    : null
  const factorSizeLabel = factorDims ? `${factorDims.w} × ${factorDims.h}` : ''
  const canUpscale = upscaleFactor ? !!factorDims : !!upscaleResolution

  useEffect(() => {
    if (!upscaleOptions.length) {
      setUpscaleResolution('')
      return
    }
    if (!upscaleOptions.includes(upscaleResolution)) {
      setUpscaleResolution(upscaleOptions[0])
    }
  }, [upscaleOptions.join('|')])

  // A re-render can be any size, smaller or in the other orientation — it goes
  // through the whole pipeline again, so nothing is being resampled. QHD/4K
  // targets are offered too: those render at the largest render tier and the
  // pipeline finishes them with an upscale to the target.
  const reRenderOptions = (meta?.upscale_resolutions || meta?.resolutions || [])
    .filter((r) => r !== currentResolution)

  useEffect(() => {
    if (!reRenderOptions.includes(reRenderResolution)) {
      setReRenderResolution(reRenderOptions[0] || '')
    }
  }, [reRenderOptions.join('|')])

  const regenTitle = async () => {
    setYtBusy('title'); setError(''); setMetaMsg('')
    try {
      const r = await api.ytPostTitle(workDir, coverTitle || filmTitle || '')
      setCoverTitle(r.title || '')
      onTitleChange?.(r.title || '')
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const genDescription = async () => {
    setYtBusy('desc'); setError(''); setMetaMsg('')
    try {
      const r = await api.ytDescribe({ work_dir: workDir, title: coverTitle || filmTitle || '' })
      setDescription(r.description || '')
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const saveMeta = async () => {
    setYtBusy('save'); setError(''); setMetaMsg('')
    try {
      const title = coverTitle.trim()
      await api.ytPostSave({ work_dir: workDir, title, description })
      onTitleChange?.(title)
      setMetaMsg('Title and description saved.')
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const regenCover = async (instruction = '') => {
    setYtBusy('cover'); setError('')
    let pollTimer = null
    try {
      const { task_id: tid } = await api.ytCover({ work_dir: workDir, title: coverTitle || filmTitle || '', resolution: currentResolution, instruction })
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
      const r = await api.coverSelect(workDir, versionId)
      setCoverUrl(r.cover_url || ''); setCoverHist(r.history)
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const deleteCover = async (versionId) => {
    setYtBusy('cover'); setError('')
    try {
      const r = await api.coverDelete(workDir, versionId)
      setCoverHist(r.history)
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const applyCoverEdit = async (mask, editPrompt, denoise) => {
    setYtBusy('coveredit'); setCoverEditErr('')
    try {
      const r = await api.coverInpaint(workDir, mask, editPrompt, denoise)
      setCoverUrl(r.cover_url || ''); setCoverHist(r.history); setCoverEdit(false)
    } catch (e) { setCoverEditErr(e.message) } finally { setYtBusy('') }
  }

  const savePhrase = async () => {
    setYtBusy('phrase'); setError('')
    try {
      const r = await api.saveCoverPhrase(workDir, coverPhrase)
      setCoverPhrase(r.cover_phrase || '')
      setCoverPhraseSaved(r.cover_phrase || '')
      setCoverPhraseDefault(r.cover_phrase_default || '')
      if (r.cover_url) setCoverUrl(r.cover_url)
      setStatus(r.retexted
        ? 'Saved — the title was re-applied to the cover instantly.'
        : 'Saved the cover phrase — regenerate the cover or burn the opening to use it.')
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  // Re-composite the title onto the cover's saved text-free background —
  // applies phrase or Styles-tab typography changes without regenerating art.
  const retextCover = async () => {
    setYtBusy('retext'); setError('')
    try {
      const r = await api.coverRetext(workDir)
      if (r.cover_url) setCoverUrl(r.cover_url)
    } catch (e) { setError(e.message) } finally { setYtBusy('') }
  }

  const regenMusic = async (musicEngine = 'minimax-music3', sunoOptions) => {
    setMusicBusy(true); setMusicGenerationEngine(musicEngine); setError(''); setStatus('')
    try {
      const { task_id } = await api.regenMusic({ work_dir: data.work_dir, music_desc: musicDesc,
        music_engine: musicEngine, suno_options: sunoOptions })
      await new Promise((resolve, reject) => {
        const poll = setInterval(async () => {
          try {
            const t = await api.filmTaskStatus(task_id)
            if (t.status === 'done') {
              clearInterval(poll)
              if (t.final_url) setData((d) => ({ ...d, final_url: t.final_url }))
              if (t.music_history) setMusicHistory(t.music_history)
              if (t.suno_takes) setData((d) => ({ ...d, suno_takes: t.suno_takes }))
              setStatus(musicEngine === 'suno'
                ? 'Suno takes ready — preview them, then use one to download it and update the film.'
                : 'Regenerated the music with MiniMax Music 3 and re-muxed the film.')
              resolve()
            } else if (t.status === 'error' || t.status === 'cancelled') {
              clearInterval(poll); reject(new Error(t.error || `Music regen ${t.status}.`))
            }
          } catch (e) { clearInterval(poll); reject(e) }
        }, 3000)
      })
    } catch (e) {
      setError(e.message)
      if (musicEngine === 'suno') {
        await api.loadRemix(workDir).then((fresh) => setData((d) => ({ ...d, suno_takes: fresh.suno_takes }))).catch(() => {})
      }
      return false
    } finally { setMusicBusy(false); setMusicGenerationEngine('') }
  }

  const importSunoTake = async (clipId) => {
    setMusicBusy(true); setSunoImportId(clipId); setError(''); setStatus('')
    try {
      const t = await api.remixSunoImport(data.work_dir, clipId)
      if (t.final_url) setData((d) => ({ ...d, final_url: t.final_url }))
      if (t.music_history) setMusicHistory(t.music_history)
      if (t.suno_takes) setData((d) => ({ ...d, suno_takes: t.suno_takes }))
      if (data.song) {
        await api.loadRemix(workDir).then((fresh) => {
          setData((d) => ({ ...d, song: fresh.song, suno_defaults: fresh.suno_defaults }))
          setMusicDesc(fresh.music_desc)
        }).catch(() => {})
      }
      setStatus('Chosen Suno take imported and the film re-muxed with it.')
    } catch (e) { setError(e.message) }
    finally { setMusicBusy(false); setSunoImportId('') }
  }

  // Re-voice a song film's song and re-mux the final with it. Slow
  // — minutes — so it runs as a film task, like the music regen above.
  const revoiceSong = async () => {
    setMusicBusy(true); setError(''); setStatus('')
    try {
      const { task_id } = await api.revoiceSong(data.work_dir, songVoice)
      await new Promise((resolve, reject) => {
        const poll = setInterval(async () => {
          try {
            const t = await api.filmTaskStatus(task_id)
            if (t.status === 'done') {
              clearInterval(poll)
              setData((d) => ({
                ...d,
                ...(t.final_url ? { final_url: t.final_url } : {}),
                song: d.song ? { ...d.song, sung_as: t.sung_as || songVoice } : d.song,
              }))
              if (t.music_history) setMusicHistory(t.music_history)
              setStatus(`Re-voiced the song as ${songVoice} and re-muxed the film — the original is still below.`)
              resolve()
            } else if (t.status === 'error' || t.status === 'cancelled') {
              clearInterval(poll); reject(new Error(t.error || `Re-voicing ${t.status}.`))
            }
          } catch (e) { clearInterval(poll); reject(e) }
        }, 3000)
      })
    } catch (e) { setError(e.message) } finally { setMusicBusy(false) }
  }

  const realignLyrics = async () => {
    setRealignBusy(true); setError(''); setStatus(''); setRealignResult(null)
    try {
      const { task_id } = await api.realignSongLyrics(data.work_dir)
      const result = await waitFilmTask(task_id)
      setRealignResult(result)
      setStatus(result.message || 'Realigned the scene lyrics and caption timings.')
      onScenesChanged?.()
      await api.filmCaptionTracks(data.work_dir)
        .then((r) => setCaptionTracks(r.tracks || [])).catch(() => {})
    } catch (e) { setError(e.message) } finally { setRealignBusy(false) }
  }

  const selectMusic = async (versionId) => {
    setMusicBusy(true); setError(''); setStatus('')
    try {
      const r = await api.selectMusic(data.work_dir, versionId)
      setData((d) => ({
        ...d,
        ...(r.final_url ? { final_url: r.final_url } : {}),
        song: d.song ? { ...d.song, sung_as: r.sung_as || '' } : d.song,
      }))
      if (r.music_history) setMusicHistory(r.music_history)
      const chosen = r.music_history?.versions?.find((v) => v.id === r.music_history.selected)
      // A re-voicing's label ("sung as X") is not a music prompt — only adopt
      // the description of a version that actually came out of the engine.
      if (chosen && chosen.desc && !chosen.voice) setMusicDesc(chosen.desc)
      setStatus('Switched the soundtrack and re-muxed the film.')
    } catch (e) { setError(e.message) } finally { setMusicBusy(false) }
  }

  const upscaleVideo = async () => {
    setUpscaleBusy(true); setError(''); setStatus('')
    try {
      const { task_id } = await api.upscaleRemixVideo({
        work_dir: data.work_dir,
        // A factor mode sizes itself off the film; there is no target to send.
        target_resolution: upscaleFactor ? '' : upscaleResolution,
        upscale_mode: upscaleMode,
      })
      await new Promise((resolve, reject) => {
        const poll = setInterval(async () => {
          try {
            const t = await api.filmTaskStatus(task_id)
            if (t.status === 'done') {
              clearInterval(poll)
              if (t.final_url) setData((d) => ({ ...d, final_url: t.final_url, resolution: upscaleFactor ? factorSizeLabel : upscaleResolution }))
              if (t.video_history) setVideoHistory(t.video_history)
              setStatus('Created an upscaled final-video version.')
              resolve()
            } else if (t.status === 'error' || t.status === 'cancelled') {
              clearInterval(poll); reject(new Error(t.error || `Video upscale ${t.status}.`))
            } else if (t.step === 'final_upscale') {
              setStatus(t.total
                ? `Upscaling scenes (${t.current || 0}/${t.total} done)…`
                : 'Upscaling the final video…')
            } else if (t.step === 'finalize') {
              setStatus('Assembling the upscaled film…')
            }
          } catch (e) { clearInterval(poll); reject(e) }
        }, 3000)
      })
    } catch (e) { setError(e.message) } finally { setUpscaleBusy(false) }
  }

  const reRenderAtResolution = async () => {
    setReRenderBusy(true); setError(''); setStatus(''); setReRenderDone(null)
    try {
      const r = await api.duplicateAndRender(data.work_dir || workDir, reRenderResolution)
      setReRenderDone(r)
    } catch (e) { setError(e.message) } finally { setReRenderBusy(false) }
  }

  // Same script in another look, as its own film: duplicate, restyle the
  // copy (prompts rewritten, old-look images retired) and queue it.
  const restyleFilm = async () => {
    setRestyleBusy(true); setError(''); setStatus(''); setRestyleDone(null)
    try {
      const r = await api.duplicateAndRestyle(data.work_dir || workDir, {
        style_name: restyle.styleName, style: restyle.style, repaint_cast: restyle.repaintCast,
      })
      setRestyleDone(r)
    } catch (e) { setError(e.message) } finally { setRestyleBusy(false) }
  }

  const burnFirstFrameCover = async () => {
    setFfCoverBusy(true); setError(''); setStatus('')
    try {
      const { task_id } = await api.firstFrameCover({
        work_dir: data.work_dir, seconds: ffSeconds,
      })
      await new Promise((resolve, reject) => {
        const poll = setInterval(async () => {
          try {
            const t = await api.filmTaskStatus(task_id)
            if (t.status === 'done') {
              clearInterval(poll)
              if (t.final_url) setData((d) => ({ ...d, final_url: t.final_url }))
              if (t.video_history) setVideoHistory(t.video_history)
              setStatus('Burned the cover into the opening — the previous cut is kept as a version.')
              resolve()
            } else if (t.status === 'error' || t.status === 'cancelled') {
              clearInterval(poll); reject(new Error(t.error || `First-frame cover ${t.status}.`))
            } else {
              setStatus('Burning the cover into the opening…')
            }
          } catch (e) { clearInterval(poll); reject(e) }
        }, 3000)
      })
    } catch (e) { setError(e.message) } finally { setFfCoverBusy(false) }
  }

  // Title cards are an ordered list; each is placed at the start or the end
  // and stacks with the others of its placement in list order.
  const setCard = (id, patch) =>
    setTitleCards((t) => ({ ...t, cards: t.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
  // A new card follows the look of the one before it (the last of its
  // placement, else the last card at all), so a stack reads as one sequence.
  const addCard = (placement) =>
    setTitleCards((t) => {
      const prev = [...t.cards].reverse().find((c) => c.placement === placement) || t.cards[t.cards.length - 1]
      const look = prev
        ? { background: prev.background, color: prev.color, seconds: prev.seconds, font: prev.font,
            text_color: prev.text_color, scale: prev.scale, fade: prev.fade }
        : { background: 'color', color: '#000000', seconds: placement === 'start' ? 4 : 6,
            font: titleCardsDefaultFont, text_color: '#FFFFFF', scale: 1, fade: 0.6 }
      // A still belongs to one card — the new one starts on a solid colour.
      if (look.background === 'image') look.background = 'color'
      return {
        ...t,
        cards: [...t.cards, {
          id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          placement,
          text: placement === 'start' ? (coverTitle || filmTitle || '') : 'Made with Stephen Spielbot',
          ...look,
        }],
      }
    })
  const removeCard = (id) => setTitleCards((t) => ({ ...t, cards: t.cards.filter((c) => c.id !== id) }))
  const moveCard = (id, dir) => setTitleCards((t) => {
    const cards = [...t.cards]
    const i = cards.findIndex((c) => c.id === id)
    // Only reorder within the same placement — the lists are shown separately.
    let j = i + dir
    while (j >= 0 && j < cards.length && cards[j].placement !== cards[i].placement) j += dir
    if (j < 0 || j >= cards.length) return t
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
    return { ...t, cards }
  })

  const uploadTitleCardImage = async (id, file) => {
    if (!file) return
    setError('')
    try {
      const payload = await fileToDataUrl(file)
      const r = await api.uploadTitleCardImage(data.work_dir, id, file.name, payload)
      setTitleCardImages((m) => ({ ...m, [id]: r.url }))
      setCard(id, { background: 'image' })
    } catch (e) { setError(e.message) }
  }

  const applyTitleCards = async () => {
    setTitleCardsBusy(true); setError(''); setStatus('')
    try {
      const { task_id } = await api.titleCards({ work_dir: data.work_dir, title_cards: titleCards })
      await new Promise((resolve, reject) => {
        const poll = setInterval(async () => {
          try {
            const t = await api.filmTaskStatus(task_id)
            if (t.status === 'done') {
              clearInterval(poll)
              if (t.final_url) setData((d) => ({ ...d, final_url: t.final_url }))
              if (t.video_history) setVideoHistory(t.video_history)
              setTitleCardsApplied(true)
              setStatus('Added the titles & credits — the previous cut is kept as a version.')
              resolve()
            } else if (t.status === 'error' || t.status === 'cancelled') {
              clearInterval(poll); reject(new Error(t.error || `Titles & credits ${t.status}.`))
            } else {
              setStatus('Rendering the title cards and joining them to the film…')
            }
          } catch (e) { clearInterval(poll); reject(e) }
        }, 3000)
      })
    } catch (e) { setError(e.message) } finally { setTitleCardsBusy(false) }
  }

  const removeTitleCards = async () => {
    setTitleCardsBusy(true); setError(''); setStatus('')
    try {
      const r = await api.removeTitleCards(data.work_dir)
      if (r.final_url) setData((d) => ({ ...d, final_url: r.final_url }))
      if (r.video_history) setVideoHistory(r.video_history)
      setTitleCardsApplied(false)
      setTitleCards((t) => t && ({ ...t, cards: [] }))
      setStatus(r.message || 'Titles & credits removed.')
    } catch (e) { setError(e.message) } finally { setTitleCardsBusy(false) }
  }

  const selectVideoVersion = async (versionId) => {
    setUpscaleBusy(true); setError(''); setStatus('')
    try {
      const r = await api.selectRemixVideo(data.work_dir, versionId)
      if (r.final_url) setData((d) => ({ ...d, final_url: r.final_url }))
      if (r.video_history) setVideoHistory(r.video_history)
      setStatus('Switched the final-video version.')
    } catch (e) { setError(e.message) } finally { setUpscaleBusy(false) }
  }

  const deleteVideoVersion = async (versionId) => {
    setUpscaleBusy(true); setError(''); setStatus('')
    try {
      const r = await api.deleteRemixVideo(data.work_dir, versionId)
      if (r.video_history) setVideoHistory(r.video_history)
      setStatus('Deleted the final-video version.')
    } catch (e) { setError(e.message) } finally { setUpscaleBusy(false) }
  }

  const regenNarrator = async () => {
    setNarratorBusy(true); setError(''); setStatus('')
    try {
      const { task_id } = await api.regenNarrator({ work_dir: data.work_dir, voice })
      await new Promise((resolve, reject) => {
        const poll = setInterval(async () => {
          try {
            const t = await api.filmTaskStatus(task_id)
            if (t.status === 'done') {
              clearInterval(poll)
              if (t.final_url) setData((d) => ({ ...d, final_url: t.final_url }))
              setStatus('Regenerated narration and reassembled the film.')
              resolve()
            } else if (t.status === 'error' || t.status === 'cancelled') {
              clearInterval(poll); reject(new Error(t.error || `Narrator regen ${t.status}.`))
            } else if (t.step === 'narration' && t.scene_id) {
              setStatus(`Regenerating narration for scene ${t.scene_id}${t.total ? ` (${t.current}/${t.total})` : ''}…`)
            } else if (t.step === 'finalize') {
              setStatus('Reassembling the film…')
            }
          } catch (e) { clearInterval(poll); reject(e) }
        }, 3000)
      })
      setData((d) => ({ ...d, voice }))
    } catch (e) { setError(e.message) } finally { setNarratorBusy(false) }
  }

  // Poll a localize-family film task to completion, narrating progress in the
  // status banner; resolves with the task's final payload.
  const pollLocalizeTask = (taskId) => new Promise((resolve, reject) => {
    const poll = setInterval(async () => {
      try {
        const t = await api.filmTaskStatus(taskId)
        if (t.status === 'done') {
          clearInterval(poll)
          if (t.final_url) setData((d) => ({ ...d, final_url: t.final_url }))
          if (t.video_history) setVideoHistory(t.video_history)
          resolve(t)
        } else if (t.status === 'error' || t.status === 'cancelled') {
          clearInterval(poll); reject(new Error(t.error || `Localization ${t.status}.`))
        } else if (t.step === 'translate') {
          setStatus('Translating narration…')
        } else if (t.step === 'narration' && t.fanout) {
          setStatus(`Synthesizing ${t.total} scenes across the TTS workers (${t.current}/${t.total} done)…`)
        } else if (t.step === 'narration' && t.scene_id) {
          setStatus(`Synthesizing scene ${t.scene_id}${t.total ? ` (${t.current}/${t.total})` : ''}…`)
        } else if (t.step === 'finalize') {
          setStatus('Assembling the localized film…')
        }
      } catch (e) { clearInterval(poll); reject(e) }
    }, 3000)
  })

  const localizeFilm = async () => {
    setLocalizeBusy(true); setError(''); setStatus('')
    try {
      const { task_id } = await api.localizeFilm({ work_dir: data.work_dir, language: localizeLang })
      await pollLocalizeTask(task_id)
      setStatus(`Localized the film to ${localizeLangs[localizeLang] || localizeLang}.`)
      await refreshLocalizations()
    } catch (e) { setError(e.message) } finally { setLocalizeBusy(false) }
  }

  const editingLoc = locData?.localizations?.find((l) => l.lang === locEdit)
  const locChanged = editingLoc ? editingLoc.scenes.reduce((acc, s) => {
    const t = (locDraft[s.id] ?? s.translated).trim()
    if (t && t !== s.translated) acc[String(s.id)] = t
    return acc
  }, {}) : {}
  const locChangedCount = Object.keys(locChanged).length

  const saveLocalized = async () => {
    if (!editingLoc || !locChangedCount) return
    setLocSaveBusy(true); setError(''); setStatus('')
    try {
      const { task_id } = await api.saveLocalizeScript({
        work_dir: data.work_dir, language: locEdit, scenes: locChanged,
      })
      await pollLocalizeTask(task_id)
      setStatus(`Updated the ${editingLoc.name} narration.`)
      setLocDraft({})
      await refreshLocalizations()
    } catch (e) { setError(e.message) } finally { setLocSaveBusy(false) }
  }

  const downloadDubbedAudio = async (lang) => {
    setLocAudioBusy(lang); setError('')
    try {
      const { audio_url } = await api.buildLocalizeAudio({ work_dir: data.work_dir, language: lang })
      const a = document.createElement('a')
      a.href = audio_url
      a.download = `${(filmTitle || 'film').replace(/[^\w-]+/g, '_')}_${lang}_audio.m4a`
      document.body.appendChild(a); a.click(); a.remove()
      await refreshLocalizations()
    } catch (e) { setError(e.message) } finally { setLocAudioBusy('') }
  }

  useEffect(() => {
    if (!data?.work_dir) return
    api.filmCaptionTracks(data.work_dir).then((r) => setCaptionTracks(r.tracks || [])).catch(() => setCaptionTracks([]))
  }, [data?.work_dir])

  const burnSubtitles = async (burn) => {
    setSubsBusy(true); setError(''); setStatus('')
    try {
      const r = await api.remixSubtitles({ work_dir: data.work_dir, burn })
      setStatus(r.message)
      if (r.video_history) setVideoHistory(r.video_history)
      setData((d) => ({
        ...d, burn_subtitles: r.burn_subtitles,
        final_url: r.final_url ? r.final_url + `&t=${Date.now()}` : d.final_url,
      }))
    } catch (e) { setError(e.message) } finally { setSubsBusy(false) }
  }

  const applyFadeEnding = async () => {
    setFadeBusy(true); setError(''); setStatus('')
    try {
      const r = await api.fadeEnding({ work_dir: data.work_dir, seconds: fadeSeconds })
      setStatus(r.message)
      if (r.video_history) setVideoHistory(r.video_history)
      if (r.fade_ending) setFadeSeconds(r.fade_ending)
      setFadeOn(true); setFadeApplied(true)
      setData((d) => ({
        ...d, final_url: r.final_url ? r.final_url + `&t=${Date.now()}` : d.final_url,
      }))
    } catch (e) { setError(e.message) } finally { setFadeBusy(false) }
  }

  const removeFadeEnding = async () => {
    setFadeBusy(true); setError(''); setStatus('')
    try {
      const r = await api.removeFadeEnding(data.work_dir)
      setStatus(r.message)
      if (r.video_history) setVideoHistory(r.video_history)
      setFadeOn(false); setFadeApplied(false)
      setData((d) => ({
        ...d, final_url: r.final_url ? r.final_url + `&t=${Date.now()}` : d.final_url,
      }))
    } catch (e) { setError(e.message) } finally { setFadeBusy(false) }
  }

  const remix = async () => {
    setBusy(true); setError(''); setStatus('')
    try {
      const r = await api.applyRemix({
        work_dir: data.work_dir, voice_vol: vol.voice, music_vol: vol.music, ambient_vol: vol.ambient,
      })
      setStatus(r.message)
      if (r.final_url) setData((d) => ({ ...d, final_url: r.final_url + `&t=${Date.now()}` }))
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const refreshWorkingFileHistories = async () => {
    const d = await api.loadRemix(data.work_dir)
    setData(d)
    setVideoHistory(d.video_history); setMusicHistory(d.music_history)
    const cover = await api.coverHistory(data.work_dir)
    setCoverHist(cover.history)
  }

  const approve = async () => {
    setApproving(true); setError(''); setStatus('')
    try {
      await api.publishApprove(data.work_dir || workDir)
      setData((d) => ({ ...d, approved: true, awaiting_approval: false }))
      await refreshWorkingFileHistories()
      setStatus('Approved — it will publish on the normal schedule.')
    } catch (e) { setError(e.message) } finally { setApproving(false) }
  }

  const del = async () => {
    setDeleting(true); setError('')
    try { await api.deleteFilm(data.work_dir || workDir); go('library') }
    catch (e) { setError(e.message); setConfirmDel(false) } finally { setDeleting(false) }
  }

  if (error && !data) {
    return (
      <div>
        <Banner tone="info">{error}</Banner>
        <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
          The final cut isn’t ready yet — switch to <strong>Scenes</strong> to edit individual shots, or reassemble after rendering.
        </p>
      </div>
    )
  }
  if (!data) return <p className="muted">Loading final cut…</p>

  const anyBusy = busy || musicBusy || realignBusy || narratorBusy || upscaleBusy || ffCoverBusy || subsBusy || titleCardsBusy || fadeBusy || localizeBusy || locSaveBusy || !!locAudioBusy || reRenderBusy || restyleBusy || cleanupBusy

  // Language of the currently selected final cut, for the marking chip. Only
  // shown once the film has language info (a localization or a tagged version).
  const selVersion = videoHistory?.versions?.find((v) => v.id === videoHistory?.selected) || data.retained_cut
  const cutLang = selVersion?.lang || locData?.original_lang || ''
  const isOriginalCut = !selVersion?.lang || selVersion?.lang === locData?.original_lang
  const cutLangName = cutLang ? (localizeLangs[cutLang] || cutLang.toUpperCase()) : ''
  const showLangChip = !!cutLang && ((locData?.localizations?.length || 0) > 0 || !!selVersion?.lang)

  return (
    <div>
      <div className="row gap-10 row--wrap" style={{ marginBottom: 16 }}>
        {data.final_url && <a className="btn btn--ghost" href={data.final_url} download><Icon name="download" /> Download</a>}
        {data.awaiting_approval && (
          <Button variant="primary" icon="check" disabled={approving} onClick={approve}>{approving ? 'Approving…' : 'Approve'}</Button>
        )}
        <Button variant={data.awaiting_approval ? 'ghost' : 'primary'} icon="upload" onClick={() => go('publish', { publishWorkDir: data.work_dir || workDir })}>Publish</Button>
        {data.destinations?.filter((d) => d.url).map((d) => (
          <a key={d.url} className="btn btn--ghost" href={d.url} target="_blank" rel="noreferrer" title={d.name}>
            <Icon name={d.platform === 'x' ? 'x-twitter' : 'youtube'} brand />
            {d.platform === 'x' ? 'View on X' : 'View on YouTube'}
          </a>
        ))}
        {confirmDel ? (
          <>
            <Button variant="danger" icon="trash-can" disabled={deleting} onClick={del}>{deleting ? 'Deleting…' : 'Confirm delete'}</Button>
            <Button variant="ghost" disabled={deleting} onClick={() => setConfirmDel(false)}>Cancel</Button>
          </>
        ) : (
          <Button variant="danger" icon="trash-can" onClick={() => setConfirmDel(true)}>Delete</Button>
        )}
      </div>

      <Banner tone="danger">{error}</Banner>
      {status && <Banner tone="ok">{status}</Banner>}
      {metaMsg && <Banner tone="ok">{metaMsg}</Banner>}
      {data.working_files_cleaned && <Banner tone="info">
        Working video files have been removed. Download reusable audio, captions and scripts
        under “Files to keep / download” below. To edit the video, render a new copy from the saved script.
      </Banner>}

      <div className="bento">
        <Card span={8} className="reveal reveal-d1" style={{ padding: 0, overflow: 'hidden' }}>
          <video src={data.final_url} controls onLoadedMetadata={onVideoMeta}
            style={{ display: 'block', background: '#15171a', aspectRatio: aspect, margin: '0 auto',
              width: portrait ? 'auto' : '100%', height: portrait ? '78vh' : 'auto', maxHeight: '78vh' }} />
          <div className="row center between" style={{ padding: '16px 20px' }}>
            <span className="row center gap-8">
              <Chip tone="ok" dot>Final cut</Chip>
              {videoDims && (
                <Chip>
                  {videoDims.w}×{videoDims.h}{data?.upscale?.upscaled ? ' · upscaled' : ''}
                </Chip>
              )}
              {showLangChip && (
                <Chip>
                  <Icon name="language" /> {cutLangName}{isOriginalCut ? ' · original' : ''}
                </Chip>
              )}
            </span>
            <span className="muted mono">{data.work_dir}</span>
          </div>
          {(videoHistory?.versions?.length || 0) > 1 && (
            <div style={{ padding: '0 20px 18px' }}>
              <VideoVersionStrip versions={videoHistory?.versions} selected={videoHistory?.selected}
                onSelect={selectVideoVersion} onDelete={deleteVideoVersion} aspect={aspect} busy={anyBusy}
                label="Final versions" hint="click to use" />
            </div>
          )}
        </Card>

        {/* Whole-video title + description (Cover-style) */}
        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm">Film details</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>Title and description for the whole video — reused when publishing.</p>
          <div className="stack gap-16 mt-24">
            <Field label={<RegenLabel busy={ytBusy === 'title'} onRegen={regenTitle}>Title</RegenLabel>} hint="Max 100 characters.">
              <input className="input" value={coverTitle} maxLength={100}
                onChange={(e) => { setCoverTitle(e.target.value); setMetaMsg('') }} />
            </Field>
            <Field label={
              <span className="row center between">
                <span>YouTube description</span>
                <button type="button" className="btn btn--quiet" style={{ padding: '4px 10px', fontSize: 12 }}
                  disabled={ytBusy === 'desc'} onClick={genDescription}>
                  <Icon name="wand-magic-sparkles" /> {ytBusy === 'desc' ? 'Writing…' : 'Generate'}
                </button>
              </span>
            }>
              <textarea className="textarea" rows={8} value={description}
                onChange={(e) => { setDescription(e.target.value); setMetaMsg('') }}
                placeholder="Written automatically when the script is generated — click Generate to rewrite it." />
            </Field>
            <Button variant="primary" block icon="floppy-disk" disabled={ytBusy === 'save' || !coverTitle.trim()} onClick={saveMeta}>
              {ytBusy === 'save' ? 'Saving…' : 'Save title & description'}
            </Button>
          </div>
        </Card>

        <WorkingFiles workDir={data.work_dir} busy={anyBusy || approving} onBusyChange={setCleanupBusy}
          onClean={refreshWorkingFileHistories} />

        {data.song && <SpotifyCanvas key={data.work_dir} workDir={data.work_dir} disabled={anyBusy || approving} />}

        {!data.working_files_cleaned && <>
        {/* Cover image (same endpoints as the Script Cover tab / Publish) */}
        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm">Cover image</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>YouTube thumbnail — reused when publishing.</p>
          <div className="mt-16" style={{ position: 'relative', borderRadius: 'var(--r-md)', overflow: 'hidden', aspectRatio: aspect }}>
            {coverUrl
              ? <img src={coverUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
              : <div className="gfill g2" style={{ position: 'absolute', inset: 0 }}></div>}
          </div>
          <div className="mt-16">
            <Field label="Cover phrase" hint="The short text drawn on the cover — follows the title until you edit it. Only words wrapped in *asterisks* get the accent colour (the title's default marks them for you — remove them for no accent). Press Enter to force a line break.">
              <textarea className="textarea" rows={2} value={coverPhrase} maxLength={80} disabled={!!ytBusy}
                onChange={(e) => { setCoverPhrase(e.target.value); setStatus('') }} />
            </Field>
            {coverPhrase !== coverPhraseSaved && (
              <div className="row center gap-8 mt-8">
                <Button variant="primary" icon="floppy-disk" disabled={ytBusy === 'phrase' || !coverPhrase.trim()}
                  onClick={savePhrase}>{ytBusy === 'phrase' ? 'Saving…' : 'Save phrase'}</Button>
                <Button variant="ghost" disabled={ytBusy === 'phrase'}
                  onClick={() => setCoverPhrase(coverPhraseSaved)}>Cancel</Button>
              </div>
            )}
            {coverPhrase === coverPhraseSaved && coverPhraseSaved !== coverPhraseDefault && (
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                Custom phrase — <a role="button" tabIndex={0}
                  style={{ cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2 }}
                  onClick={() => setCoverPhrase(coverPhraseDefault)}>use the title again</a>
                {' '}(“{coverPhraseDefault}”), then Save.
              </div>
            )}
          </div>
          <GuidedRegenButton block variant="ghost" icon="rotate-right"
            label={coverUrl ? 'Regenerate cover' : 'Generate cover'} busyLabel="Generating…"
            busy={ytBusy === 'cover'} disabled={!!ytBusy}
            onRegen={regenCover} chips={REGEN_CHIPS.cover} />
          <Button variant="ghost" block icon="wand-magic-sparkles" disabled={!coverUrl || !!ytBusy}
            onClick={() => { setCoverEditErr(''); setCoverEdit(true) }}>Edit cover</Button>
          {coverHasBg && (
            <Button variant="ghost" block icon="font" disabled={!!ytBusy}
              onClick={retextCover}>{ytBusy === 'retext' ? 'Re-applying title…' : 'Re-apply title text'}</Button>
          )}
          <VersionStrip versions={coverHist?.versions} selected={coverHist?.selected}
            onSelect={selectCover} onDelete={deleteCover} aspect={aspect} busy={ytBusy === 'cover' || ytBusy === 'coveredit'} />
          {/* The burn lives with the cover it stamps — Shorts ignore uploaded
              thumbnails and pick their own frame from the video. */}
          <div className="mt-24" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
            <span className="label-sm">Opening cover</span>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>
              Shorts ignore thumbnails and pick their own frame — burn the cover into the
              opening of the film so there is one worth picking. Nothing is prepended, so
              the timing never shifts; the previous cut is kept as a version.
            </p>
            <div className="mt-16">
              <Field label="Hold for (seconds)"
                hint="The cover freezes the picture for this long while the audio keeps running. Under ~1s and YouTube’s frame picker tends to skip it.">
                <input className="input" type="number" min={0.04} max={3} step={0.1}
                  value={ffSeconds} disabled={anyBusy}
                  onChange={(e) => setFfSeconds(+e.target.value)} style={{ maxWidth: 120 }} />
              </Field>
            </div>
            <div className="mt-16">
              <Button variant="primary" block icon="image"
                disabled={anyBusy || !coverUrl}
                onClick={burnFirstFrameCover}>
                {ffCoverBusy ? 'Burning…' : 'Burn into the opening'}
              </Button>
            </div>
            {!coverUrl && (
              <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                Generate a cover image first.
              </p>
            )}
          </div>
        </Card>

        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="closed-captioning" style={{ color: 'var(--ink-3)', width: 16 }} /> Subtitles</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            Burn the film&apos;s captions into the picture itself (open captions) —
            narration, the dialogue spoken in acted scenes, and a song&apos;s lyrics.
            The final is rebuilt from the clean scene clips, so you can burn them
            in after the fact and remove them again the same way. Once on, every
            later rebuild keeps them. When the cut you picked under Versions is an
            upscale or a localized re-voicing, the captions are drawn onto that cut
            instead, so it keeps its resolution — but removing them again rebuilds
            from the scene clips.
          </p>
          <div className="mt-24">
            {data.burn_subtitles ? (
              <Button variant="ghost" block icon="eye-slash" disabled={anyBusy}
                onClick={() => burnSubtitles(false)}>
                {subsBusy ? 'Removing…' : 'Remove burned subtitles'}
              </Button>
            ) : (
              <Button variant="primary" block icon="closed-captioning" disabled={anyBusy}
                onClick={() => burnSubtitles(true)}>
                {subsBusy ? 'Burning…' : 'Burn subtitles into the picture'}
              </Button>
            )}
          </div>
          {captionTracks && captionTracks.length > 0 && (
            <div className="mt-16">
              <div className="muted" style={{ fontSize: 12 }}>
                Download the caption file with timings (SRT) — the same track publishing attaches:
              </div>
              <div className="row center gap-8 mt-8" style={{ flexWrap: 'wrap' }}>
                {captionTracks.map((t) => (
                  <a key={t.lang} className="btn btn--ghost" href={t.url} download>
                    <Icon name="download" style={{ width: 14 }} /> {t.name} <span className="mono" style={{ fontSize: 11 }}>.srt</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="moon" style={{ color: 'var(--ink-3)', width: 16 }} /> Ending fade</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            A film — a music video especially — can stop dead on its last beat.
            Dip the final seconds to black and fade the sound with them. Nothing
            is trimmed, so the timing never shifts; the previous cut is kept as
            a version, and once on, every later rebuild keeps the fade.
            Changing the length or removing it rebuilds from the clean scene
            clips — a fade lives in the pixels.
            {fadeApplied && <strong> This cut fades out.</strong>}
          </p>
          <div className="mt-16">
            <Field label="Fade the last (seconds)"
              hint="How long the dip to black lasts. Defaults to 2.5 s; longer plays as a slow goodbye.">
              <input className="input" type="number" min={0.5} max={8} step={0.5}
                value={fadeSeconds} disabled={anyBusy}
                onChange={(e) => setFadeSeconds(+e.target.value)} style={{ maxWidth: 120 }} />
            </Field>
          </div>
          <div className="mt-16">
            <Button variant="primary" block icon="moon" disabled={anyBusy}
              onClick={applyFadeEnding}>
              {fadeBusy ? 'Fading…' : fadeOn ? 'Re-apply the ending fade' : 'Fade the ending'}
            </Button>
          </div>
          {fadeOn && (
            <div className="mt-8">
              <Button variant="ghost" block icon="eye-slash" disabled={anyBusy}
                onClick={removeFadeEnding}>
                {fadeBusy ? 'Working…' : 'Remove the ending fade'}
              </Button>
            </div>
          )}
        </Card>

        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="film" style={{ color: 'var(--ink-3)', width: 16 }} /> Titles &amp; Credits</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            Stack title cards before the film and credit cards after it — each a
            solid colour or your own still with its own text, font, colours and
            fade, shown for as long as you like, one after another. A new card
            starts with the look of the one before it.
            They are joined onto the finished film (nothing inside it changes),
            the previous cut is kept as a version, and once on, every later rebuild
            keeps them.
            {titleCardsApplied && <strong> This cut has them on.</strong>}
          </p>
          {titleCards && (
            <div className="stack gap-18 mt-20">
              {['start', 'end'].map((placement) => {
                const list = titleCards.cards.filter((c) => c.placement === placement)
                return (
                  <div key={placement} style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
                    <div className="row center" style={{ justifyContent: 'space-between' }}>
                      <span className="label-sm">{placement === 'start' ? 'Opening' : 'End'}</span>
                      <Button variant="ghost" size="sm" icon="plus" disabled={anyBusy || titleCards.cards.length >= 12}
                        onClick={() => addCard(placement)}>Add card</Button>
                    </div>
                    {list.length === 0 && (
                      <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
                        {placement === 'start' ? 'No opening cards — the film starts straight away.' : 'No end cards — the film ends on its last scene.'}
                      </p>
                    )}
                    {list.map((c, i) => (
                      <div key={c.id} className="stack gap-12" style={{ marginTop: 12, padding: 12, border: '1px solid var(--line)', borderRadius: 10 }}>
                        <div className="row center gap-8" style={{ justifyContent: 'space-between' }}>
                          <span className="muted" style={{ fontSize: 12 }}>Card {i + 1} of {list.length}</span>
                          <div className="row center gap-4">
                            <Button variant="ghost" size="sm" icon="arrow-up" disabled={anyBusy || i === 0} onClick={() => moveCard(c.id, -1)} title="Earlier" />
                            <Button variant="ghost" size="sm" icon="arrow-down" disabled={anyBusy || i === list.length - 1} onClick={() => moveCard(c.id, 1)} title="Later" />
                            <Button variant="ghost" size="sm" icon="xmark" disabled={anyBusy} onClick={() => removeCard(c.id)} title="Remove card" />
                          </div>
                        </div>
                        <TitleCardPreview workDir={data.work_dir} card={c} imageUrl={titleCardImages[c.id]} aspect={aspect} />
                        <Field label="Text" hint="One line per row — blank rows leave a gap.">
                          <textarea className="textarea" rows={2} value={c.text}
                            disabled={anyBusy} onChange={(e) => setCard(c.id, { text: e.target.value })} />
                        </Field>
                        <div className="row gap-12" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                          <Field label="Background">
                            <select className="select" value={c.background} disabled={anyBusy}
                              onChange={(e) => setCard(c.id, { background: e.target.value })}>
                              <option value="color">Solid colour</option>
                              <option value="image" disabled={!titleCardImages[c.id]}>Still image</option>
                            </select>
                          </Field>
                          {c.background === 'color' && (
                            <Field label="Colour">
                              <input className="input" type="color" value={c.color} disabled={anyBusy}
                                onChange={(e) => setCard(c.id, { color: e.target.value })} style={{ width: 56, padding: 2 }} />
                            </Field>
                          )}
                          <Field label="Show for (seconds)">
                            <input className="input" type="number" min={1} max={20} step={0.5} value={c.seconds}
                              disabled={anyBusy} onChange={(e) => setCard(c.id, { seconds: +e.target.value })} style={{ maxWidth: 100 }} />
                          </Field>
                        </div>
                        <div className="row center gap-10" style={{ flexWrap: 'wrap' }}>
                          {titleCardImages[c.id] && (
                            <img src={titleCardImages[c.id]} alt="" style={{ height: 44, borderRadius: 6, objectFit: 'cover', aspectRatio: aspect }} />
                          )}
                          <label className="btn btn--ghost" style={{ cursor: anyBusy ? 'default' : 'pointer' }}>
                            <Icon name="upload" style={{ width: 14 }} /> {titleCardImages[c.id] ? 'Replace still' : 'Upload a still'}
                            <input type="file" accept="image/*" hidden disabled={anyBusy}
                              onChange={(e) => { uploadTitleCardImage(c.id, e.target.files?.[0]); e.target.value = '' }} />
                          </label>
                        </div>
                        <div className="row gap-12" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                          <Field label="Font">
                            <select className="select" value={c.font} disabled={anyBusy}
                              onChange={(e) => setCard(c.id, { font: e.target.value })}>
                              {!fonts.some((f) => f.name === c.font) && <option value={c.font}>{c.font || 'Default'}</option>}
                              {fonts.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}
                            </select>
                          </Field>
                          <Field label="Text colour">
                            <input className="input" type="color" value={c.text_color} disabled={anyBusy}
                              onChange={(e) => setCard(c.id, { text_color: e.target.value })} style={{ width: 56, padding: 2 }} />
                          </Field>
                          <Field label="Text size">
                            <input className="input" type="number" min={0.4} max={2.5} step={0.1} value={c.scale} disabled={anyBusy}
                              onChange={(e) => setCard(c.id, { scale: +e.target.value })} style={{ maxWidth: 90 }} />
                          </Field>
                          <Field label="Fade (seconds)">
                            <input className="input" type="number" min={0} max={3} step={0.1} value={c.fade} disabled={anyBusy}
                              onChange={(e) => setCard(c.id, { fade: +e.target.value })} style={{ maxWidth: 90 }} />
                          </Field>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )}
          <div className="mt-20 stack gap-10">
            <Button variant="primary" block icon="film"
              disabled={anyBusy || !titleCards || titleCards.cards.length === 0}
              onClick={applyTitleCards}>
              {titleCardsBusy ? 'Adding…' : titleCardsApplied ? 'Re-apply titles & credits' : 'Add titles & credits to the film'}
            </Button>
            {titleCardsApplied && (
              <Button variant="ghost" block icon="eye-slash" disabled={anyBusy} onClick={removeTitleCards}>
                Remove titles &amp; credits
              </Button>
            )}
          </div>
        </Card>

        {data.can_remix === false && (
          <Card span={4} padLg className="reveal reveal-d2">
            <span className="label-sm">Audio</span>
            <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
              This film's voices and ambience were generated with the picture, in the
              same pass — there is no separate music or narration track to re-balance,
              re-voice or translate. Re-render a scene to change how it sounds.
            </p>
          </Card>
        )}

        {data.can_remix !== false && (
        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm">Re-mix audio</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            {data?.song
              ? 'A music video plays its song and nothing else — set how loud, and re-mux without re-rendering the video.'
              : 'Balance the levels and re-mux without re-rendering the video.'}
          </p>
          <div className="stack gap-22 mt-24">
            {(data?.song
              ? [['music', 'Music', 'music']]
              : [['voice', 'Voice', 'microphone-lines'], ['music', 'Music', 'music'], ['ambient', 'Ambient', 'wind']]
            ).map(([k, label, ic]) => (
              <Field key={k} label={<span className="row center gap-10"><Icon name={ic} style={{ color: 'var(--ink-3)', width: 16 }} /> {label}</span>} hint={`${vol[k]}%`}>
                <input className="slider" type="range" min={0} max={150} value={vol[k]} onChange={set(k)} />
              </Field>
            ))}
          </div>
          <div className="mt-24"><Button variant="primary" block icon="sliders" disabled={anyBusy} onClick={remix}>{busy ? 'Re-mixing…' : 'Re-mix film'}</Button></div>
        </Card>
        )}

        {data.can_remix !== false && (
        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="microphone-lines" style={{ color: 'var(--ink-3)', width: 16 }} /> Narrator</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>Regenerate narration using this voice and the style's current voice model.</p>
          <div className="mt-24">
            <Field label="Narrator voice">
              <select className="select" value={voice} disabled={anyBusy}
                onChange={(e) => setVoice(e.target.value)}>
                {(data.voices || []).map((v) => <option key={v} value={v}>{voiceLabel(v, voiceMetaMap(meta.config?.voices))}</option>)}
              </select>
            </Field>
          </div>
          <div className="mt-24">
            <Button variant="primary" block icon="microphone-lines" disabled={anyBusy} onClick={regenNarrator}>
              {narratorBusy ? 'Regenerating…' : 'Regenerate narration'}
            </Button>
          </div>
        </Card>
        )}

        {data.can_remix !== false && (
        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="language" style={{ color: 'var(--ink-3)', width: 16 }} /> Localize this film</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            Translate the narration and re-speak it in another language — same
            voice, same visuals and music, no re-rendering. Kept as a switchable
            version below. Dialogue and silent scenes keep their original language.
          </p>
          <div className="mt-24">
            <Field label="Target language">
              <select className="select" value={localizeLang} disabled={anyBusy}
                onChange={(e) => setLocalizeLang(e.target.value)}>
                <option value="">Choose a language…</option>
                {Object.entries(localizeLangs).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="mt-24">
            <Button variant="primary" block icon="language" disabled={anyBusy || !localizeLang} onClick={localizeFilm}>
              {localizeBusy ? 'Localizing…' : 'Localize film'}
            </Button>
          </div>
          {(locData?.localizations?.length || 0) > 0 && (
            <div className="mt-24">
              <span className="label-sm">Localizations</span>
              {locData.localizations.map((l) => (
                <div key={l.lang} className="row center between gap-8 mt-8" style={{ flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13 }}>
                    {l.name} <span className="muted mono" style={{ fontSize: 11 }}>{l.lang.toUpperCase()}</span>
                  </span>
                  <span className="row center gap-8">
                    <Button variant="ghost" icon="pen" disabled={anyBusy}
                      onClick={() => { setLocDraft({}); setLocEdit(locEdit === l.lang ? '' : l.lang) }}>
                      {locEdit === l.lang ? 'Close editor' : 'Edit narration'}
                    </Button>
                    <Button variant="ghost" icon="music" disabled={anyBusy}
                      onClick={() => downloadDubbedAudio(l.lang)}>
                      {locAudioBusy === l.lang ? 'Building…' : 'Dubbed audio'}
                    </Button>
                  </span>
                </div>
              ))}
              <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                Publishing attaches captions in every localized language automatically.
                “Dubbed audio” builds an audio file aligned to the original cut, ready
                for YouTube Studio&apos;s multi-language audio tracks.
              </p>
            </div>
          )}
        </Card>
        )}

        {editingLoc && (
          <Card span={12} padLg className="reveal reveal-d2">
            <div className="row center between">
              <span className="label-sm row center gap-10">
                <Icon name="pen" style={{ color: 'var(--ink-3)', width: 16 }} />
                Edit {editingLoc.name} narration
              </span>
              <Button variant="ghost" icon="xmark" disabled={locSaveBusy}
                onClick={() => { setLocEdit(''); setLocDraft({}) }}>Close</Button>
            </div>
            <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
              Fix any translated line, then apply — only the scenes you changed are
              re-voiced, and the {editingLoc.name} film is reassembled as a new version.
            </p>
            <div className="mt-16" style={{ display: 'grid', gap: 14 }}>
              {editingLoc.scenes.map((s) => {
                const val = locDraft[s.id] ?? s.translated
                const dirty = val.trim() && val.trim() !== s.translated
                return (
                  <div key={s.id}>
                    <span className="label-sm">
                      Scene {s.id}{dirty ? <span style={{ color: 'var(--accent)' }}> · edited</span> : null}
                    </span>
                    <p className="muted" style={{ fontSize: 12, margin: '4px 0 6px' }}>{s.original}</p>
                    <textarea className="textarea" rows={2} value={val} disabled={locSaveBusy}
                      onChange={(e) => setLocDraft((d) => ({ ...d, [s.id]: e.target.value }))} />
                  </div>
                )
              })}
            </div>
            <div className="mt-16 row center gap-10">
              <Button variant="primary" icon="microphone" disabled={anyBusy || !locChangedCount}
                onClick={saveLocalized}>
                {locSaveBusy ? 'Re-voicing…'
                  : locChangedCount ? `Apply — re-voice ${locChangedCount} scene${locChangedCount > 1 ? 's' : ''}`
                  : 'No changes yet'}
              </Button>
              {locChangedCount > 0 && !locSaveBusy && (
                <Button variant="ghost" onClick={() => setLocDraft({})}>Discard edits</Button>
              )}
            </div>
          </Card>
        )}

        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="up-right-and-down-left-from-center" style={{ color: 'var(--ink-3)', width: 16 }} /> Upscale video</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            Upscale the finished film and keep it as a selectable final version.
            <strong> FlashVSR</strong> is the default: real video super-resolution with{' '}
            <a href="https://github.com/OpenImagingLab/FlashVSR" target="_blank" rel="noreferrer">FlashVSR</a>.
            It does whole 2× and 4× only, so you pick the factor and the film ends up at
            exactly that multiple — 4× costs around ten times what 2× does.
            <strong> Fast</strong> is plain ffmpeg.
            <strong> LTX latent</strong> is the simple model upscaler, 2× and nothing else.
            <strong> LTX IC-LoRA</strong> is the generative{' '}
            <a href="https://huggingface.co/Lightricks/LTX-2.3-22b-IC-LoRA-Pixel-Spatial-Upscaler" target="_blank" rel="noreferrer">Pixel Spatial Upscaler</a>.
            <strong> H3 latent</strong> resizes inside MiniMax H3's latent space with the{' '}
            <a href="https://huggingface.co/LBH-123-AI/Minimax_h3_latent_Upscaler" target="_blank" rel="noreferrer">H3 latent upscaler</a>{' '}
            (any factor up to 4×) — best suited to films rendered on H3.
          </p>
          <div className="stack gap-14 mt-24">
            <Field label="Mode">
              <select className="select" value={upscaleMode} disabled={anyBusy}
                onChange={(e) => setUpscaleMode(e.target.value)}>
                <option value="flashvsr_2x">FlashVSR 2× (video super-resolution)</option>
                <option value="flashvsr_4x">FlashVSR 4× (video super-resolution, slow)</option>
                <option value="fast">Fast (ffmpeg)</option>
                <option value="ltx_latent_2x">LTX latent 2× (simple model)</option>
                <option value="ic_lora">LTX IC-LoRA (generative)</option>
                <option value="h3_latent">H3 latent (MiniMax H3)</option>
              </select>
            </Field>
            {upscaleFactor ? (
              <Field label="Final size" hint="The factor decides this — nothing is resampled to reach a different number.">
                <div className="input" style={{ display: 'flex', alignItems: 'center', opacity: 0.85 }}>
                  {factorDims
                    ? `${factorSizeLabel}${filmDims ? `  (from ${filmDims.w} × ${filmDims.h})` : ''}`
                    : 'Measuring the film…'}
                </div>
              </Field>
            ) : (
              <Field label="Target resolution">
                <select className="select" value={upscaleResolution} disabled={anyBusy || upscaleOptions.length === 0}
                  onChange={(e) => setUpscaleResolution(e.target.value)}>
                  {upscaleOptions.length === 0
                    ? <option value="">No larger target</option>
                    : upscaleOptions.map((r) => <option key={r} value={r}>{r.replace(`${orientation} `, '')}</option>)}
                </select>
              </Field>
            )}
          </div>
          <div className="mt-24">
            <Button variant="primary" block icon="up-right-and-down-left-from-center"
              disabled={anyBusy || !canUpscale}
              onClick={upscaleVideo}>
              {upscaleBusy ? 'Upscaling…' : 'Upscale film'}
            </Button>
          </div>
        </Card>

        </>}

        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="clapperboard" style={{ color: 'var(--ink-3)', width: 16 }} /> Render at another size</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            Shoot this same script again at a different resolution — the images and
            the takes are generated afresh, so it is a new film rather than a
            resampled copy of this one, and it takes a full render. This one stays
            exactly as it is; the new size lands in the Library as its own film.
          </p>
          <div className="mt-24">
            <Field label="Resolution" hint={currentResolution ? `This film is ${currentResolution}.` : ''}>
              <select className="select" value={reRenderResolution} disabled={anyBusy || !reRenderOptions.length}
                onChange={(e) => { setReRenderResolution(e.target.value); setReRenderDone(null) }}>
                {reRenderOptions.length === 0
                  ? <option value="">No other resolution</option>
                  : reRenderOptions.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
          </div>
          <div className="mt-24">
            <Button variant="primary" block icon="clapperboard"
              disabled={anyBusy || !reRenderResolution}
              onClick={reRenderAtResolution}>
              {reRenderBusy ? 'Queueing…' : 'Render at this size'}
            </Button>
          </div>
          {reRenderDone && (
            <div className="mt-16">
              <p className="muted" style={{ fontSize: 13 }}>
                {reRenderDone.started
                  ? `Rendering “${reRenderDone.title}” at ${reRenderDone.resolution}.`
                  : `Queued “${reRenderDone.title}” at ${reRenderDone.resolution} — it renders when the queue reaches it.`}
              </p>
              <div className="mt-16">
                <Button variant="ghost" block icon="arrow-right"
                  onClick={() => (reRenderDone.started
                    ? go('progress', { workDir: reRenderDone.work_dir })
                    : go('queue'))}>
                  {reRenderDone.started ? 'Follow the render' : 'Open the queue'}
                </Button>
              </div>
            </div>
          )}
        </Card>

        <Card span={4} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="palette" style={{ color: 'var(--ink-3)', width: 16 }} /> Restyle this film</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            Shoot this same script in another visual style — the story, narration, scenes and
            cast stay as they are; only the style sentence on every prompt changes, and the
            images are painted afresh in the new look. This film stays exactly as it is; the
            restyled copy lands in the Library as its own film.
          </p>
          <div className="mt-24">
            <RestyleForm styles={styles} value={restyle} onChange={(v) => { setRestyle(v); setRestyleDone(null) }} disabled={anyBusy} />
          </div>
          <div className="mt-24">
            <Button variant="primary" block icon="palette"
              disabled={anyBusy || !restyle.styleName}
              onClick={restyleFilm}>
              {restyleBusy ? 'Queueing…' : 'Restyle and render'}
            </Button>
          </div>
          {restyleDone && (
            <div className="mt-16">
              <p className="muted" style={{ fontSize: 13 }}>
                {restyleDone.started
                  ? `Rendering “${restyleDone.title}” ${restyleDone.style_name === NO_STYLE ? 'in your own look' : `as “${restyleDone.style_name}”`}.`
                  : `Queued “${restyleDone.title}” ${restyleDone.style_name === NO_STYLE ? 'in your own look' : `as “${restyleDone.style_name}”`} — it renders when the queue reaches it.`}
              </p>
              <div className="mt-16">
                <Button variant="ghost" block icon="arrow-right"
                  onClick={() => (restyleDone.started
                    ? go('progress', { workDir: restyleDone.work_dir })
                    : go('queue'))}>
                  {restyleDone.started ? 'Follow the render' : 'Open the queue'}
                </Button>
              </div>
            </div>
          )}
        </Card>

        {!data.working_files_cleaned && <>
        <Card span={8} padLg className="reveal reveal-d2">
          <span className="label-sm row center gap-10"><Icon name="music" style={{ color: 'var(--ink-3)', width: 16 }} />
            {data?.song ? 'The film’s song' : 'Background music'}</span>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            {data?.song
              ? 'This film is a music video — the song below is its whole soundtrack, and each scene was generated against its own stretch of it. Pick any kept version (the original vocalist, a re-voicing) and the film re-mixes instantly.'
              : 'Edit the music prompt and regenerate the soundtrack. Regenerate music runs MiniMax Music 3 on a GPU worker, then re-muxes the film with your current levels.'}
          </p>
          {data?.song && (
            <div className="mt-16">
              <Field label={`Lyrics${data.song.sung_as ? ` · sung as ${data.song.sung_as}` : ''}`}
                hint="What the song sings, exactly. Regenerating the music re-sings these words.">
                <pre style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13, lineHeight: 1.6,
                              margin: 0, padding: '12px 14px', whiteSpace: 'pre-wrap',
                              background: 'var(--paper-2)', borderRadius: 'var(--r-sm)',
                              border: '1px solid var(--line)' }}>{data.song.lyrics}</pre>
              </Field>
              <div className="mt-16">
                <Button variant="ghost" icon="rotate-right" disabled={anyBusy || !data.song.lyrics?.trim()}
                  onClick={realignLyrics}>{realignBusy ? 'Aligning lyrics…' : 'Realign lyrics to song'}</Button>
                <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
                  Measures the song again and replaces each scene&apos;s lyric rows and timings, including manual edits.
                  Existing cuts and clips stay in place. Review the results in Scenes, then re-shoot any performance
                  that needs correcting. Captions already burned into the video need to be applied again.
                </p>
                {realignBusy && <p className="muted" style={{ fontSize: 12.5 }}>
                  <Icon name="spinner" spin /> Listening to the vocals and matching the lyrics… This can take a few minutes.
                </p>}
                {realignResult && <div className="stack gap-10">
                  <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>
                    Updated {realignResult.updated_scenes?.length || 0} scenes.
                    {' '}Matched {realignResult.matched_words}/{realignResult.total_words} words
                    across {realignResult.matched_lines}/{realignResult.total_lines} lyric lines.
                    {' '}Hand-edited prompts stay pinned; use <strong>Rebuild from the fields</strong> on those scenes before re-shooting.
                  </p>
                  {realignResult.interpolated_lines?.length > 0 && <Banner tone="warn">
                    These lines have estimated timings and need a listening check:
                    {' '}{realignResult.interpolated_lines.map((line) => `“${line}”`).join('; ')}.
                  </Banner>}
                  <div><Button variant="ghost" size="sm" icon="arrow-right" onClick={onSwitchToScenes}>Review scenes</Button></div>
                </div>}
              </div>
            </div>
          )}
          <div className="mt-24">
            <Field label={data?.song ? 'The sound (music caption)' : 'Music prompt'}
              hint="What the soundtrack should sound like">
              <textarea className="textarea" rows={3} value={musicDesc} disabled={musicBusy || upscaleBusy}
                onChange={(e) => setMusicDesc(e.target.value)}
                placeholder="cinematic orchestral background music, atmospheric, instrumental" />
            </Field>
          </div>
          <div className="mt-24 row center gap-10 row--wrap">
            <Button variant="primary" icon="wand-magic-sparkles" disabled={anyBusy} onClick={() => regenMusic()}>{musicGenerationEngine === 'minimax-music3' ? 'Generating with MiniMax…' : data?.song ? 'Sing it again' : 'Regenerate music'}</Button>
            <SunoGeneration key={workDir} defaults={data.suno_defaults} caption={musicDesc}
              singer={data.song?.singer}
              busy={musicGenerationEngine === 'suno'} disabled={anyBusy}
              onGenerate={(options) => regenMusic('suno', options)} />
            {data?.song && (
              <>
                <select className="select" style={{ maxWidth: 240 }} value={songVoice}
                  disabled={anyBusy} onChange={(e) => setSongVoice(e.target.value)}>
                  {(data.voices || []).filter((v) => v !== 'Default (F5-TTS)').map((v) => (
                    <option key={v} value={v}>{voiceLabel(v, voiceMetaMap(meta.config?.voices))}</option>
                  ))}
                </select>
                <Button variant="ghost" icon="microphone-lines"
                  disabled={anyBusy || !songVoice || !data.song.svc_available}
                  onClick={revoiceSong}>Sing it as {songVoice}</Button>
              </>
            )}
          </div>
          <p className="muted" style={{ fontSize: 12.5 }}>
            {data?.song ? 'Sing it again' : 'Regenerate music'} uses <strong>MiniMax Music 3</strong>. Choose <strong>Generate on Suno</strong> to configure the request before creating two takes.
          </p>
          <SunoTakes takes={data.suno_takes} busy={anyBusy} importing={sunoImportId} onUse={importSunoTake} />
          {data?.song && (
            <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
              {data.song.svc_available
                ? <>Re-voicing uses <strong>{data.song.svc_engine_label || (data.song.svc_engine === 'seed-vc' ? 'Seed-VC' : 'SoulX-SVC')}</strong> to change the singer&apos;s timbre while preserving the melody, timing and words, then re-muxes the film. It always converts the <strong>sung original</strong>, never a previous re-voicing, and both stay below.{data.song.sung_as ? <> Currently sung as <strong>{data.song.sung_as}</strong>.</> : null}</>
                : <>{data.song.svc_engine_label || (data.song.svc_engine === 'seed-vc' ? 'Seed-VC' : 'SoulX-SVC')} is not installed on the controller. Run <code>make install</code> on the controller to install re-voicing and its models.</>}
            </p>
          )}
          <MusicVersionStrip versions={musicHistory?.versions} selected={musicHistory?.selected}
            onSelect={selectMusic} busy={anyBusy} />
        </Card>

        </>}

        {coverEdit && (
          <InpaintModal src={coverUrl} aspect={aspect} busy={ytBusy === 'coveredit'} error={coverEditErr}
            onApply={applyCoverEdit} onClose={() => setCoverEdit(false)} />
        )}
      </div>
    </div>
  )
}

// ── Characters tab ────────────────────────────────────────────────────────────

function CharactersTab({ workDir, onSwitchToScenes, reloadKey = 0 }) {
  const [jobId, setJobId] = useState('')
  const [scenes, setScenes] = useState([])
  const [characters, setCharacters] = useState([])
  const [castCatalogue, setCastCatalogue] = useState([])   // style catalogue, read-only
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [charBusy, setCharBusy] = useState('')
  const [charMsg, setCharMsg] = useState('')
  const [aliasDraft, setAliasDraft] = useState({})
  const [charLightbox, setCharLightbox] = useState(null)
  const [redoBusy, setRedoBusy] = useState('')  // character id currently redoing scenes
  const [confirmRedo, setConfirmRedo] = useState('')  // character id pending confirm

  const load = useCallback(async () => {
    setError('')
    try {
      const r = await api.filmScenes(workDir)
      setJobId(r.job_id || '')
      setScenes(r.scenes || [])
      if (r.job_id) {
        const c = await api.scriptCharacters(r.job_id)
        setCharacters(c.characters || [])
        setCastCatalogue(c.catalogue || [])
      } else {
        setCharacters([])
        setCastCatalogue([])
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoaded(true)
    }
  }, [workDir])

  useEffect(() => { load() }, [load, reloadKey])

  // Background look generation may still be finishing — poll briefly while any
  // character is missing its image (same pattern as Script Characters).
  useEffect(() => {
    if (!jobId || charBusy || redoBusy) return
    if (!characters.some((c) => !c.has_image)) return
    let alive = true
    let tries = 0
    let timer = null
    const poll = async () => {
      try {
        const r = await api.scriptCharacters(jobId)
        if (!alive) return
        setCharacters(r.characters || [])
        if ((r.characters || []).some((c) => !c.has_image) && tries++ < 12) timer = setTimeout(poll, 4000)
      } catch { /* best-effort */ }
    }
    timer = setTimeout(poll, 4000)
    return () => { alive = false; clearTimeout(timer) }
  }, [jobId, characters, charBusy, redoBusy])

  const charOp = async (id, run) => {
    setCharBusy(id); setError(''); setCharMsg('')
    try {
      const r = await run()
      setCharacters(r.characters || [])
    } catch (e) { setError(e.message) } finally { setCharBusy('') }
  }
  const setCharField = (id, key, val) =>
    setCharacters((arr) => arr.map((c) => (c.id === id ? { ...c, [key]: val } : c)))
  const addCharacter = () => charOp('add', () =>
    api.addScriptCharacter(jobId, { name: '', aliases: [], description: '' }))
  const removeCharacter = (c) => charOp(c.id, () => api.deleteScriptCharacter(jobId, c.id))
  const genCharLook = (c) => charOp(c.id, () => api.generateScriptCharacterPortrait(jobId, c.id, ''))
  const clearCharLook = (c) => charOp(c.id, () => api.clearScriptCharacterImage(jobId, c.id))
  const uploadCharLook = (c, file) => file && charOp(c.id, async () =>
    api.setScriptCharacterImage(jobId, c.id, file.name, await fileToDataUrl(file)))
  const promoteCharacter = (c) => charOp(c.id, async () => {
    const r = await api.promoteScriptCharacter(jobId, c.id)
    setCharMsg(`Saved “${c.name || 'character'}” to your character catalogue.`)
    return r
  })
  const selectCharVersion = (c, versionId) =>
    charOp(c.id, () => api.selectScriptCharacterImage(jobId, c.id, versionId))
  const deleteCharVersion = (c, versionId) =>
    charOp(c.id, () => api.deleteScriptCharacterImage(jobId, c.id, versionId))

  const scenesForChar = (c) => scenes.filter((s) => characterMentions(s, c))

  // Re-render image then video for every scene that features this character, so
  // the new look lands in first frames and the motion clips that use them.
  const redoScenes = async (c) => {
    const matching = scenesForChar(c)
    setConfirmRedo('')
    if (!matching.length) {
      setCharMsg(`No scenes mention “${c.name || 'this character'}” by name or alias.`)
      return
    }
    setRedoBusy(c.id); setError(''); setCharMsg('')
    try {
      setCharMsg(`Re-rendering images for ${matching.length} scene${matching.length === 1 ? '' : 's'}…`)
      const imageWaits = []
      for (const s of matching) {
        const r = await api.rerenderFilmScene(workDir, s.id, 'image')
        if (r.task_id) imageWaits.push(waitFilmTask(r.task_id))
      }
      await Promise.all(imageWaits)

      setCharMsg(`Re-rendering video for ${matching.length} scene${matching.length === 1 ? '' : 's'}…`)
      const videoWaits = []
      for (const s of matching) {
        const r = await api.rerenderFilmScene(workDir, s.id, 'video')
        if (r.task_id) videoWaits.push(waitFilmTask(r.task_id))
      }
      await Promise.all(videoWaits)

      setCharMsg(
        `Updated ${matching.length} scene${matching.length === 1 ? '' : 's'} with “${c.name || 'character'}”. `
        + 'Open Scenes to review, then Reassemble film to refresh the final cut.',
      )
    } catch (e) {
      setError(e.message)
    } finally {
      setRedoBusy('')
    }
  }

  // Character look lightbox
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
  const aliasValue = (c) => (aliasDraft[c.id] ?? (c.aliases || []).join(', '))
  const commitAliases = (c) => {
    const raw = aliasDraft[c.id]
    setAliasDraft((d) => { const n = { ...d }; delete n[c.id]; return n })
    if (raw === undefined) return
    const aliases = raw.split(',').map((s) => s.trim()).filter(Boolean)
    setCharField(c.id, 'aliases', aliases)
    charOp(c.id, () => api.updateScriptCharacter(jobId, c.id, {
      name: c.name || '', aliases, description: c.description || '',
    }))
  }

  if (!loaded) return <p className="muted">Loading characters…</p>
  if (!jobId) {
    return (
      <Card span={12} well>
        <p className="muted" style={{ margin: 0 }}>Could not resolve this film’s job id — characters can’t be loaded.</p>
      </Card>
    )
  }

  return (
    <div>
      <Banner tone="danger">{error}</Banner>
      {charMsg && <Banner tone="ok">{charMsg}</Banner>}
      {redoBusy && (
        <Banner tone="info">
          <Icon name="spinner" spin /> Updating scenes for this character’s look… This can take a while.
        </Banner>
      )}

      <div className="bento">
        <Card span={12} well className="reveal reveal-d1">
          <div className="row center gap-10">
            <Icon name="user-group" style={{ color: 'var(--ink-3)' }} />
            <span className="muted" style={{ fontSize: 12.5 }}>
              Edit this film’s cast and looks. After changing a look, use <strong>Redo scenes</strong> so
              image and video picks up the new appearance — then reassemble from the Scenes tab.
            </span>
          </div>
        </Card>

        {characters.length === 0 && (
          <Card span={12} well className="reveal reveal-d2">
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>
              No recurring characters for this film. Click <strong>Add character</strong> to define one.
            </p>
          </Card>
        )}

        {characters.map((c, i) => {
          const b = charBusy === c.id || redoBusy === c.id
          const used = scenesForChar(c)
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
                    <Button variant="ghost" size="sm" block icon="rotate-right" disabled={b} onClick={() => genCharLook(c)}>
                      {charBusy === c.id ? 'Painting…' : c.has_image ? 'Regenerate look' : 'Generate look'}
                    </Button>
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
                      onBlur={(e) => {
                        const name = e.target.value
                        setCharField(c.id, 'name', name)
                        charOp(c.id, () => api.updateScriptCharacter(jobId, c.id, {
                          name, aliases: c.aliases || [], description: c.description || '',
                        }))
                      }} />
                  </Field>
                  <Field label="Also called" hint="Comma-separated aliases the narration may use.">
                    <input className="input" value={aliasValue(c)}
                      onChange={(e) => setAliasDraft((d) => ({ ...d, [c.id]: e.target.value }))}
                      onBlur={() => commitAliases(c)} />
                  </Field>
                  <Field label="Appearance" hint="Fixed look — drawn the same way in every scene.">
                    <textarea className="textarea" rows={4} value={c.description || ''}
                      onChange={(e) => setCharField(c.id, 'description', e.target.value)}
                      onBlur={(e) => {
                        const description = e.target.value
                        setCharField(c.id, 'description', description)
                        charOp(c.id, () => api.updateScriptCharacter(jobId, c.id, {
                          name: c.name || '', aliases: c.aliases || [], description,
                        }))
                      }} />
                  </Field>
                  <div className="row center gap-8 row--wrap">
                    <Chip tone={used.length ? 'ok' : 'neutral'}>
                      {used.length ? `In ${used.length} scene${used.length === 1 ? '' : 's'}` : 'Not in any scene'}
                    </Chip>
                  </div>
                  <div className="row gap-10 row--wrap">
                    {confirmRedo === c.id ? (
                      <>
                        <Button variant="primary" icon="rotate-right" disabled={b || !used.length}
                          onClick={() => redoScenes(c)}>
                          {redoBusy === c.id ? 'Re-rendering…' : `Confirm redo ${used.length}`}
                        </Button>
                        <Button variant="ghost" disabled={b} onClick={() => setConfirmRedo('')}>Cancel</Button>
                      </>
                    ) : (
                      <Button variant="primary" icon="rotate-right" disabled={b || !used.length || !!redoBusy}
                        onClick={() => setConfirmRedo(c.id)}>
                        Redo scenes
                      </Button>
                    )}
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

        {/* Catalogue members appear at the same level — the film uses them,
            but they are shared across films, so they edit in Settings. */}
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

            <div onClick={(e) => e.stopPropagation()}
              style={{ position: 'absolute', top: 18, left: 22, color: 'rgba(255,255,255,.92)', fontSize: 13, fontWeight: 600, display: 'flex', gap: 10, cursor: 'default' }}>
              <span>{clbChar?.name || 'Character'}</span>
              {clbVersions.length > 1 && <span style={{ opacity: 0.65 }}>· Look {charLightbox.ver + 1} / {clbVersions.length}</span>}
            </div>

            <button type="button" title="Close (Esc)" onClick={(e) => { e.stopPropagation(); setCharLightbox(null) }}
              style={{ ...LB_BTN, top: 14, right: 16, width: 40, height: 40, fontSize: 16, cursor: 'pointer' }}>
              <Icon name="xmark" />
            </button>

            {clbVersions.length > 1 && (
              <>
                <button type="button" title="Previous look (←)" disabled={charLightbox.ver <= 0}
                  onClick={(e) => { e.stopPropagation(); clbVerMove(-1) }}
                  style={{ ...LB_BTN, left: 18, top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', opacity: charLightbox.ver <= 0 ? 0.35 : 1 }}>
                  <Icon name="chevron-left" />
                </button>
                <button type="button" title="Next look (→)" disabled={charLightbox.ver >= clbVersions.length - 1}
                  onClick={(e) => { e.stopPropagation(); clbVerMove(1) }}
                  style={{ ...LB_BTN, right: 18, top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', opacity: charLightbox.ver >= clbVersions.length - 1 ? 0.35 : 1 }}>
                  <Icon name="chevron-right" />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {charMsg && !redoBusy && onSwitchToScenes && characters.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <Button variant="ghost" icon="film" onClick={onSwitchToScenes}>Open Scenes</Button>
        </div>
      )}
    </div>
  )
}

// ── Scenes tab ────────────────────────────────────────────────────────────────

function ScenesTab({ workDir, meta = {}, onTitle, onSwitchToFilm }) {
  const voiceMeta = voiceMetaMap(meta.config?.voices)
  const [cleaned, setCleaned] = useState(false)
  const [scenes, setScenes] = useState([])
  const [performance, setPerformance] = useState(null)
  const [performanceError, setPerformanceError] = useState('')
  const perfById = useMemo(() => new Map((performance?.scenes || []).map((s) => [s.id, s])), [performance])
  // The server resolves this film's style and script cast, including existing
  // on-screen names and speakers, rather than offering the whole catalogue.
  const [castOpts, setCastOpts] = useState([])
  const [jobId, setJobId] = useState('')
  const [resolution, setResolution] = useState('')
  const [upscale, setUpscale] = useState(null)
  const [style, setStyle] = useState('')
  // The film's style performs its silent scenes on H3 (h3_silent_scenes): those
  // scenes are then written through the acted fields, same as the dialogue ones.
  const [actedSilent, setActedSilent] = useState(false)
  const [voices, setVoices] = useState([])
  const [filmVoice, setFilmVoice] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [assembling, setAssembling] = useState(false)
  const [assembleResult, setAssembleResult] = useState(null)
  const [activeRenders, setActiveRenders] = useState(0)
  const [resumeTasks, setResumeTasks] = useState({})
  const [adding, setAdding] = useState(false)
  // QA pass over a long film (issue #383): the cards narrow to one review
  // category at a time — everything still to be reviewed, everything flagged
  // to work on, or everything approved.
  const [reviewFilter, setReviewFilter] = useState('all')
  const approvedCount = scenes.filter((s) => s.review === 'approved').length
  const countIn = (value) => scenes.filter((s) => (s.review || 'review') === value).length
  const showScene = (s) => reviewFilter === 'all' || (s.review || 'review') === reviewFilter

  const load = useCallback(async () => {
    setError('')
    try {
      const [r, perfResult] = await Promise.all([
        api.filmScenes(workDir),
        api.loadPerformanceScript(workDir)
          .then((data) => ({ data, error: '' }))
          .catch((e) => ({ data: null, error: e.message })),
      ])
      setCleaned(!!r.working_files_cleaned)
      setScenes(r.scenes || [])
      setCastOpts(r.cast_options || [])
      setPerformance(perfResult.data)
      setPerformanceError(perfResult.error)
      setJobId(r.job_id || '')
      onTitle?.(r.title || '')
      setResolution(r.resolution || '')
      setUpscale(r.upscale || null)
      setStyle(r.style || '')
      setActedSilent(!!r.acted_silent)
      setVoices(r.voices || [])
      setFilmVoice(r.voice || 'Default (F5-TTS)')
    } catch (e) {
      setError(e.message)
    } finally {
      setLoaded(true)
    }
  }, [workDir, onTitle])

  useEffect(() => { load() }, [load])

  // On (re)load, pick up re-renders the server still knows about so returning to
  // this page restores state: running ones resume the per-scene spinner + the
  // "Re-rendering…" banner; recently-failed ones surface their error on the
  // scene (otherwise a failure while we were away just shows the old frame/clip).
  useEffect(() => {
    api.filmTasksForWorkDir(workDir).then((r) => {
      const tasks = r.tasks || []
      const byScene = {}
      tasks.forEach((t) => {
        // A running re-render always wins over a stale error for the same scene.
        const prev = byScene[t.scene_id]
        if (!prev || (prev.status === 'error' && t.status === 'running')) byScene[t.scene_id] = t
      })
      setResumeTasks(byScene)
      setActiveRenders(tasks.filter((t) => t.status === 'running').length)
    }).catch(() => {})
  }, [workDir])

  // activeRenders is client-side bookkeeping (mount snapshot + per-card
  // callbacks). A running task whose card never resumes a poller — two tasks
  // queued on one scene, or a deleted scene's task — would leave the count
  // stuck above zero and the Reassemble button silently disabled forever.
  // While the count claims renders are active, re-sync with the server so the
  // button always frees up once the work is actually done.
  useEffect(() => {
    if (activeRenders <= 0) return undefined
    const poll = setInterval(() => {
      api.filmTasksForWorkDir(workDir).then((r) => {
        setActiveRenders((r.tasks || []).filter((t) => t.status === 'running').length)
      }).catch(() => {})
    }, 5000)
    return () => clearInterval(poll)
  }, [activeRenders > 0, workDir])

  const handleDelete = async (sceneId) => {
    setError('')
    try {
      await api.deleteFilmScene(workDir, sceneId)
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  const setReview = async (sceneId, status) => {
    setError('')
    setScenes((list) => list.map((s) => (s.id === sceneId ? { ...s, review: status } : s)))
    try {
      await api.setFilmSceneReview(workDir, sceneId, status)
    } catch (e) {
      setError(e.message)
      await load()
    }
  }

  const handleMove = async (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= scenes.length) return
    const newScenes = [...scenes]
    const [moved] = newScenes.splice(fromIdx, 1)
    newScenes.splice(toIdx, 0, moved)
    setScenes(newScenes)
    try {
      await api.reorderFilmScenes(workDir, newScenes.map((s) => s.id))
    } catch (e) {
      setError(e.message)
    }
  }

  const reassemble = async () => {
    setAssembling(true)
    setError('')
    setAssembleResult(null)
    try {
      const r = await api.reassembleFilm(workDir)
      setAssembleResult(r)
    } catch (e) {
      setError(e.message)
    } finally {
      setAssembling(false)
    }
  }

  // Append a blank scene (issue #193): write its narration/prompts on the new
  // card, then build it with the re-render buttons (narration → image → video)
  // and reassemble. Position it with the card's move chevrons.
  const addScene = async () => {
    setAdding(true)
    setError('')
    try {
      await api.addFilmScene(workDir)
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setAdding(false)
    }
  }

  if (!loaded) return <p className="muted">Loading scenes…</p>
  if (cleaned) return <>
    <Banner tone="info">Scene video files were cleaned up. The saved script, images and narration remain available.
      Render a new copy from the script to edit the video.</Banner>
    <div className="bento">
      {scenes.map((scene) => <Card key={scene.id} span={6}>
        <strong>{scene.title || `Scene ${scene.id}`}</strong>
        {scene.preview_url && <img src={scene.preview_url} alt="Scene reference" style={{ maxWidth: '100%', maxHeight: 220, display: 'block', marginTop: 12 }} />}
        <p style={{ whiteSpace: 'pre-wrap' }}>{scene.narration}</p>
        {scene.narration_url && <audio src={scene.narration_url} controls />}
        <details><summary>Prompts</summary><p>{scene.image_prompt}</p><p>{scene.video_prompt}</p></details>
      </Card>)}
    </div>
  </>


  return (
    <div>
      <div className="row gap-10 row--wrap" style={{ marginBottom: 16 }}>
        <Button variant="primary" icon="circle-nodes" disabled={assembling || activeRenders > 0 || scenes.length === 0} onClick={reassemble}>
          {assembling ? 'Assembling…' : 'Reassemble film'}
        </Button>
        <Button variant="ghost" icon="plus" disabled={adding || assembling} onClick={addScene}>
          {adding ? 'Adding…' : 'Add scene'}
        </Button>
      </div>

      <Banner tone="danger">{error}</Banner>
      {performanceError && (
        <Banner tone="warn">Acted-scene references could not be loaded: {performanceError}</Banner>
      )}

      {upscale?.upscaled && (
        <p className="muted" style={{ fontSize: 13, marginTop: -6, marginBottom: 16 }}>
          <Icon name="up-right-and-down-left-from-center" /> The published final is upscaled
          to <strong>{upscale.label}</strong>. The scene clips here stay at the render
          resolution ({resolution}) — re-rendering one only replaces that clip; it never
          redoes the upscale. After reassembling, run Upscale video on the Film tab to
          bring the new cut back to full AI-upscale quality.
        </p>
      )}

      {activeRenders > 0 && (
        <Banner tone="info">
          <Icon name="spinner" spin /> Re-rendering {activeRenders} scene{activeRenders > 1 ? 's' : ''}… Reassemble when done.
        </Banner>
      )}

      {assembleResult && (
        <div style={{ marginBottom: 16, padding: '14px 18px', background: 'var(--ok-soft)', borderRadius: 'var(--r-md)', display: 'flex', alignItems: 'center', gap: 14 }}>
          <Icon name="circle-check" style={{ color: 'var(--ok)', fontSize: 20 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Film reassembled — {assembleResult.scene_count} scenes</div>
            <div style={{ fontSize: 12.5, marginTop: 2 }}>
              <a href={assembleResult.final_url} target="_blank" rel="noopener" style={{ color: 'var(--ok)' }}>Download final video</a>
              {' · '}
              <button type="button" className="btn btn--quiet" style={{ fontSize: 12.5, padding: 0 }} onClick={onSwitchToFilm}>View final cut</button>
            </div>
            {assembleResult.note && (
              <div style={{ fontSize: 12.5, marginTop: 6, color: 'var(--warn)' }}>
                <Icon name="triangle-exclamation" /> {assembleResult.note}
              </div>
            )}
          </div>
        </div>
      )}

      {scenes.length > 0 && (
        <div className="row between center row--wrap gap-10" style={{ marginBottom: 12 }}>
          <Segmented className="seg--wrap" value={reviewFilter} onChange={setReviewFilter} options={[
            { value: 'all', label: `All (${scenes.length})` },
            ...REVIEW_STATES.map(({ value, label }) => ({ value, label: `${label} (${countIn(value)})` })),
          ]} />
          <span className="muted" style={{ fontSize: 12.5 }}>
            {approvedCount === scenes.length
              ? <><Icon name="circle-check" style={{ color: 'var(--ok)' }} /> Every scene is approved — this film is fully edited.</>
              : <>{approvedCount} of {scenes.length} scenes approved</>}
          </span>
        </div>
      )}

      {scenes.length === 0 ? (
        <Card span={12} well>
          <p className="muted" style={{ margin: 0 }}>No scenes found for this film. “Add scene” starts a new one from scratch.</p>
        </Card>
      ) : !scenes.some(showScene) ? (
        <Card span={12} well>
          <p className="muted" style={{ margin: 0 }}>
            {reviewFilter === 'approved' ? 'No scene is approved yet.'
              : reviewFilter === 'todo' ? 'No scene is flagged to work on.'
                : 'Every scene has been reviewed — nothing left to look at.'}
          </p>
        </Card>
      ) : (
        <div className="bento" style={{ rowGap: 8 }}>
          {/* Filtered cards keep their real position and count, so the move
              chevrons and the numbering still act on the whole film. */}
          {scenes.map((scene, i) => (showScene(scene) ? (
            <SceneCard
              key={scene.id}
              scene={scene}
              prevScene={scenes[i - 1] || null}
              index={i}
              total={scenes.length}
              jobId={jobId}
              workDir={workDir}
              resolution={resolution}
              style={style}
              voices={voices}
              filmVoice={filmVoice}
              voiceMeta={voiceMeta}
              castOpts={castOpts}
              actedSilent={actedSilent}
              acted={perfById.get(scene.id) || null}
              performance={performance}
              onDelete={handleDelete}
              onMove={handleMove}
              onSaved={load}
              onRerenderStart={() => setActiveRenders((n) => n + 1)}
              onRerenderDone={() => { setActiveRenders((n) => Math.max(0, n - 1)); load() }}
              review={scene.review || ''}
              onReview={setReview}
              initialTask={resumeTasks[scene.id]}
            />
          ) : null))}
        </div>
      )}

      {scenes.length > 0 && (
        <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="primary" icon="circle-nodes" disabled={assembling || activeRenders > 0} onClick={reassemble}>
            {assembling ? 'Assembling…' : 'Reassemble film'}
          </Button>
        </div>
      )}
    </div>
  )
}

// ── Unified Edit Film screen ──────────────────────────────────────────────────

const EDIT_TABS = new Set(['film', 'characters', 'scenes'])
// Old links/bookmarks could point at the removed acted-only tab. Land those on
// the unified scene editor instead of unexpectedly opening Film.
const editTab = (value) => value === 'performance' ? 'scenes' : (EDIT_TABS.has(value) ? value : 'film')

export default function EditFilm({ workDir, go, meta = {}, initialTab = 'film' }) {
  const [tab, setTab] = useState(editTab(initialTab))
  const [filmTitle, setFilmTitle] = useState('')
  // Any scene that renders as an H3 take — the acted ones plus, when the style
  // performs them, the silent ones. Those takes are conditioned on reference
  // images, so this decides whether the film gets the visuals wall. The acted
  // staging itself stays on the matching card in the one Scenes tab.
  const [hasRefTakes, setHasRefTakes] = useState(false)
  const [filmScenes, setFilmScenes] = useState([])    // for the visuals card's scene scoping
  const [filmJobId, setFilmJobId] = useState('')
  // Final-vs-scenes size: the scene clips stay at the render tier, so when the
  // published final was upscaled the header says so ("Upscaled to 4K …").
  const [upscale, setUpscale] = useState(null)
  const [charReload, setCharReload] = useState(0)     // bumped when the bar adds a character
  const [sceneReload, setSceneReload] = useState(0)   // bumped after whole-film lyric timing
  // Prefill page title from film scenes (lightweight enough for the head), and
  // note whether anything here is shot on the reference engine: the Scenes list
  // keeps every scene whatever the mix and adds staging to the takes — spoken
  // or performed silent — that H3 shoots.
  useEffect(() => {
    if (!workDir) return
    api.filmScenes(workDir).then((r) => {
      if (r.title) setFilmTitle(r.title)
      const list = r.scenes || []
      setHasRefTakes(list.some((s) => hasActedShape(s.mode || s.metadata?.mode, r.acted_silent,
        s.singing ?? s.metadata?.singing)))
      setFilmScenes(list)
      setFilmJobId(r.job_id || '')
      setUpscale(r.upscale || null)
    }).catch(() => {})
  }, [workDir, sceneReload])

  useEffect(() => {
    setTab(editTab(initialTab))
  }, [workDir, initialTab])

  const label = workDir ? workDir.replace(/\/+$/, '').split('/').pop() : 'Film'
  const displayTitle = filmTitle || label

  return (
    <div>
      <div className="page-head">
        <div className="page-head__intro">
          <span className="label-sm reveal">Edit film</span>
          <h1 className="display-md reveal reveal-d1">{displayTitle}</h1>
          {upscale?.upscaled && (
            <div className="reveal reveal-d1" style={{ marginTop: 8 }}>
              <Chip tone="ok">
                <Icon name="up-right-and-down-left-from-center" /> Upscaled to {upscale.label}
              </Chip>
            </div>
          )}
        </div>
        <div className="row gap-10 reveal reveal-d1">
          <Button variant="ghost" icon="arrow-left" onClick={() => go('library')}>Films</Button>
        </div>
      </div>

      <div className="reveal reveal-d1" style={{ marginBottom: 20 }}>
        <Segmented value={tab} onChange={setTab} options={[
          { value: 'film', label: 'Film' },
          { value: 'characters', label: hasRefTakes ? 'Characters & Artifacts' : 'Characters' },
          // One ordered editor whatever the mix: every scene mode plus its
          // mode-specific staging, references, editing and re-shoot controls.
          { value: 'scenes', label: 'Scenes' },
        ]} />
      </div>

      {tab === 'film' && (
        <FilmTab
          key={workDir}
          workDir={workDir}
          go={go}
          meta={meta}
          filmTitle={filmTitle}
          onTitleChange={setFilmTitle}
          onScenesChanged={() => setSceneReload((k) => k + 1)}
          onSwitchToScenes={() => setTab('scenes')}
        />
      )}
      {tab === 'characters' && (
        <>
          {/* ONE bar for every reference — characters and things together —
              leading the wall, same as the Script screen. */}
          {hasRefTakes ? (
            <div className="bento" style={{ marginBottom: 20 }}>
              <ScriptVisuals jobId={filmJobId}
                onAddCharacter={filmJobId ? async () => {
                  await api.addScriptCharacter(filmJobId, { name: '', aliases: [], description: '' })
                  setCharReload((k) => k + 1)
                } : undefined}
                sceneIds={filmScenes.map((s) => s.id)}
                castNames={[...new Set([...filmScenes.flatMap((s) => s.cast || []),
                  ...filmScenes.flatMap((s) => (s.lines || []).map((l) => l.speaker))].filter(Boolean))]}
                settingHint={filmScenes.map((s) => s.setting || s.metadata?.setting).find(Boolean) || ''} />
            </div>
          ) : (
            <div className="bento" style={{ marginBottom: 20 }}>
              <Card span={12} well>
                <div className="row between center">
                  <span className="muted" style={{ fontSize: 13 }}>The people this film keeps consistent.</span>
                  <Button variant="primary" size="sm" icon="user-plus" disabled={!filmJobId}
                    onClick={async () => {
                      await api.addScriptCharacter(filmJobId, { name: '', aliases: [], description: '' })
                      setCharReload((k) => k + 1)
                    }}>Add character</Button>
                </div>
              </Card>
            </div>
          )}
          <CharactersTab
            workDir={workDir}
            reloadKey={charReload}
            onSwitchToScenes={() => setTab('scenes')}
          />
        </>
      )}
      {tab === 'scenes' && (
        <ScenesTab
          key={sceneReload}
          workDir={workDir}
          meta={meta}
          onTitle={setFilmTitle}
          onSwitchToFilm={() => setTab('film')}
        />
      )}
    </div>
  )
}
