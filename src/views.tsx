import { useEffect, useState } from 'react'
import { isScriptureLabel, seedThemes, type Slide } from './data'
import { Screen, TitleText } from './Screen'
import { OBS_TITLE } from './obs'
import { asLook, myLook } from './over'
import { type Live, mmss, useLive, useNow, useSpeaker, isFacebook } from './store'

const full = () => document.documentElement.requestFullscreen?.().catch(() => {})
/** An output fills its screen as soon as it opens, like pressing F11. The browser allows it only with the presenter's click passed on; if not, the first click or key here does it. The desktop app does it itself (electron/main.mjs). */
/** The window OBS films: never full screen and always silent, as the projector or the presenter's window already plays the sound. */
const forObs = new URLSearchParams(location.search).get('for') === 'obs'
/** A second computer on the Wi-Fi: silent, never the camera, and it can be given something of its own. */
const isSecond = new URLSearchParams(location.search).has('second')
function useFull() {
  useEffect(() => {
    if (!opener || forObs || navigator.userAgent.includes('Electron')) return
    const once = () => { stop(); if (!document.fullscreenElement) full() }
    const stop = () => { removeEventListener('pointerdown', once); removeEventListener('keydown', key) }
    const key = (e: KeyboardEvent) => e.key !== 'Escape' && e.key !== 'F11' && once()
    const go = (e: MessageEvent) => { if (e.origin === location.origin && e.data === 'sc-full') full()?.then(() => document.fullscreenElement && stop()) }
    addEventListener('message', go); addEventListener('pointerdown', once); addEventListener('keydown', key)
    opener.postMessage('sc-ready', location.origin)
    return () => { stop(); removeEventListener('message', go) }
  }, [])
}
const textOf = (s?: Slide | null) =>
  s?.kind === 'text' || s?.kind === 'title' ? s.text : s?.kind === 'media' ? s.text || `[${s.name}]` : s?.kind === 'countdown' ? s.label || '[Countdown]' : s?.kind === 'camera' ? `[Camera: ${s.name}]` : s?.kind === 'web' ? `[Web: ${s.name}]` : s?.kind === 'clock' ? '[Clock]' : ''

/** Everything on the main screen, so each place that shows it shows the same. */
export const mainScreen = (l: Live | null, muted = false) => ({
  slide: l?.slide ?? null, under: l?.under, part: l?.part, strip: l?.strip, theme: l?.theme ?? seedThemes[0], bg: l?.bg, bgSince: l?.bgSince, mode: l?.mode, alert: l?.alert, alertStyle: l?.alertStyle, alertPlace: l?.alertPlace, alertSize: l?.alertSize, startedAt: l?.startedAt, transition: l?.transition,
  video: l?.video && { ...l.video, muted: muted || l.video.muted }, logoId: l?.logoId, logoPosition: l?.logoPosition, logoSize: l?.logoSize, videoControls: l?.videoControls, ahead: l?.ahead, held: l?.held, churchName: l?.churchName, corner: l?.corner,
})

/** Projector: full-bleed slide, nothing else. Double-click for fullscreen. */
/** Shown only where no slide has ever arrived, e.g. OBS loading the web version, which can't receive slides. */
function NoFeed({ live }: { live: unknown }) {
  const [late, setLate] = useState(false)
  useEffect(() => { const t = setTimeout(() => setLate(true), 4000); return () => clearTimeout(t) }, [])
  if (live || !late) return null
  return <p className="nofeed">No slides are reaching this window. In OBS, use the Windows app’s address from Settings › Remote &amp; OBS, or add the projector window as a Window Capture.</p>
}

export function Output() {
  useFull()
  const all = useLive(), own = isSecond ? all?.second : undefined, look = isSecond ? 'words' : myLook(all), live = asLook(all, look), pic = live?.under ?? live?.slide
  useEffect(() => {
    if (!forObs) return
    document.title = OBS_TITLE
    // Closed, minimised or, in a browser, fully covered: it is no longer drawn, so OBS films a frozen picture.
    const gone = () => { if (document.hidden) opener?.dispatchEvent(new CustomEvent('sc-stream', { detail: 'OBS can’t see the picture. Its window was closed or is covered: press Show in OBS, and keep it in view.' })) }
    document.addEventListener('visibilitychange', gone)
    return () => document.removeEventListener('visibilitychange', gone)
  }, [])
  const sound = useSpeaker(!forObs && !isSecond && !(look === 'words' && all?.under) && !(pic?.kind === 'web' && isFacebook(pic.url) && !navigator.userAgent.includes('Electron')))
  if (own?.show === 'stage') return <Stage silent />
  if (own) return <div className="fullscreen" onDoubleClick={full}><Screen key={own.startedAt} slide={own.slide} theme={own.theme} bg={own.bg} startedAt={own.startedAt} transition={all!.transition} video={{ playing: true, token: 0, muted: true, from: own.startedAt }} alert={all!.alert} alertStyle={all!.alertStyle} alertPlace={all!.alertPlace} alertSize={all!.alertSize} /></div>
  const extra = window.name.startsWith('sc-screen-') // a screen besides the projector has its own choice, and may see the private messages
  if (!forObs && !isSecond && (extra ? look === 'stage' : live?.projectorLook === 'stage')) return <Stage onProjector={!extra} silent={!sound} />
  return (
    <div className="fullscreen" onDoubleClick={forObs ? undefined : full}>
      <NoFeed live={live} />
      <Screen {...mainScreen(live, forObs || !sound)} />
    </div>
  )
}

/** Stage / confidence monitor: now, next, clock, service timer and private messages. */
/** onProjector: the room sees it, so private stage messages and stage-only items stay off. */
export function Stage({ onProjector, silent }: { onProjector?: boolean; silent?: boolean }) {
  useFull()
  const all = useLive(), live = isSecond ? asLook(all, 'words') : all
  const now = useNow()
  return (
    <div className="stage" onDoubleClick={full}>
      <NoFeed live={live} />
      <header>
        <span>{live?.title}</span>
        <span className="stage__timer">{live?.serviceStart ? `Service ${mmss(now - live.serviceStart)}` : ''}</span>
        <time>{new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
      </header>
      {live?.stageMsg && !onProjector && <div className="stage__msg">{live.stageMsg}</div>}
      {/* The same picture the room sees, plus what's coming next. */}
      <div className="stage__screens">
        {live?.stageSlide && !onProjector ? (
          <>
            {/* Something sent to the stage only, e.g. a timer for the speaker; the room still sees the main screen. */}
            <figure className="stage__now">
              <Screen slide={live.stageSlide.slide} theme={live.stageSlide.theme} bg={live.stageSlide.bg} startedAt={live.stageSlide.startedAt} video={{ playing: true, token: 0, muted: true, from: live.stageSlide.startedAt }} />
              <figcaption className="is-stage">Stage only · {live.stageSlide.title}</figcaption>
            </figure>
            <figure className="stage__next">
              <Screen {...mainScreen(live, true)} />
              <figcaption>On the main screen</figcaption>
            </figure>
          </>
        ) : (
          <>
            <figure className="stage__now">
              <Screen {...mainScreen(live, !onProjector || silent)} /> {/* the projector carries the sound */}
              <figcaption>Live</figcaption>
            </figure>
            <figure className="stage__next">
              {live?.next ? <Screen slide={live.next} theme={live.nextTheme ?? live.theme ?? seedThemes[0]} bg={live.nextTheme ? live.nextBg : live.bg} small /> : <div className="stage__end">End of lineup</div>}
              <figcaption>Next</figcaption>
              {live?.next && <p>{textOf(live.next)}</p>}
            </figure>
          </>
        )}
      </div>
    </div>
  )
}

/** Alternate output: lyrics as a lower third on a transparent page. Add as an OBS Browser Source. */
export function Lower() {
  useFull()
  const live = useLive()
  document.documentElement.classList.add('is-transparent')
  const slide = live?.mode === 'normal' || (live?.mode === 'logo' && live.logoPosition !== 'center') ? live.slide : null // a corner logo leaves the words up, as on the projector
  const text = slide?.kind === 'text' || slide?.kind === 'media' ? slide.text ?? '' : ''
  const cite = slide?.kind === 'text' ? slide.cite || (isScriptureLabel(slide.label) ? slide.label : '') : ''
  return (
    <div className="lower">
      <NoFeed live={live} />
      {text && <div className="lower__bar" key={text}><p>{text}</p>{cite && <cite>{cite}</cite>}</div>}
      {slide?.kind === 'title' && slide.text.trim() && <div className={`lower__bar is-title tp-${slide.preset}`} key={slide.text + live?.startedAt}><TitleText slide={slide} /></div>}
      {live?.alert && live.mode !== 'black' && <div className="lower__alert">{live.alert}</div>}
    </div>
  )
}

/** Phone remote over the church Wi-Fi (served by the local server). */
export function Remote() {
  const live = useLive()
  const [pin, setPin] = useState(() => localStorage.getItem('sc1:remotePin') ?? '')
  const [err, setErr] = useState('')
  const send = async (cmd: string, itemId?: string) => {
    try {
      const r = await fetch('/api/cmd', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pin': pin }, body: JSON.stringify({ cmd, itemId }) })
      setErr(r.status === 403 ? 'Wrong PIN. It’s shown in SMΛT Church › Settings.' : r.ok ? '' : 'The presenter computer didn’t respond.')
      if (navigator.vibrate) navigator.vibrate(10)
    } catch {
      setErr('Can’t reach the presenter computer. Same Wi-Fi?')
    }
  }
  return (
    <div className="remote">
      <header className="remote__head">
        <strong>{live?.title || 'SMΛT Church remote'}</strong>
        <input className="field field--sm" value={pin} inputMode="numeric" placeholder="PIN" aria-label="Remote PIN" onChange={e => { setPin(e.target.value); localStorage.setItem('sc1:remotePin', e.target.value) }} />
      </header>
      {err && <p className="remote__err" role="alert">{err}</p>}
      <div className="remote__now">{textOf(live?.slide) || <span className="muted">Nothing live</span>}</div>
      <div className="remote__next"><span className="label">Next</span> {textOf(live?.next) || 'End'}</div>
      <div className="remote__pad">
        <button className="btn btn--ghost" onClick={() => send('prev')}>← Back</button>
        <button className="btn btn--primary" onClick={() => send('next')}>Next →</button>
      </div>
      <div className="segmented segmented--full">
        {(['black', 'clear', 'logo'] as const).map(m => <button key={m} className={live?.mode === m ? 'is-on' : ''} onClick={() => send(m)}>{m[0].toUpperCase() + m.slice(1)}</button>)}
      </div>
      <ul className="list">
        {live?.items.map(i => <li key={i.id}><button className="row" onClick={() => send('goto', i.id)}><span className="row__main"><strong>{i.title}</strong></span></button></li>)}
      </ul>
    </div>
  )
}
