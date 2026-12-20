import { useEffect, useState } from 'react'
import { seedThemes, type Slide } from './data'
import { Screen, TitleText } from './Screen'
import { mmss, useLive, useNow } from './store'

const full = () => document.documentElement.requestFullscreen?.()
const textOf = (s?: Slide | null) =>
  s?.kind === 'text' || s?.kind === 'title' ? s.text : s?.kind === 'media' ? s.text || `[${s.name}]` : s?.kind === 'countdown' ? s.label : s?.kind === 'camera' ? `[Camera: ${s.name}]` : s?.kind === 'web' ? `[Web: ${s.name}]` : s?.kind === 'clock' ? '[Clock]' : ''

/** Projector: full-bleed slide, nothing else. Double-click for fullscreen. */
/** Shown only where no slide has ever arrived, e.g. OBS loading the web version, which can't receive slides. */
function NoFeed({ live }: { live: unknown }) {
  const [late, setLate] = useState(false)
  useEffect(() => { const t = setTimeout(() => setLate(true), 4000); return () => clearTimeout(t) }, [])
  if (live || !late) return null
  return <p className="nofeed">No slides are reaching this window. In OBS, use the Windows app’s address from Settings › Remote &amp; OBS, or add the projector window as a Window Capture.</p>
}

export function Output() {
  const live = useLive()
  if (live?.projectorLook === 'stage') return <Stage onProjector />
  return (
    <div className="fullscreen" onDoubleClick={full}>
      <NoFeed live={live} />
      <Screen slide={live?.slide ?? null} theme={live?.theme ?? seedThemes[0]} bg={live?.bg} mode={live?.mode} alert={live?.alert} alertStyle={live?.alertStyle} alertPlace={live?.alertPlace} alertSize={live?.alertSize}
        startedAt={live?.startedAt} transition={live?.transition} video={live?.video} logoId={live?.logoId} logoPosition={live?.logoPosition} logoSize={live?.logoSize} videoControls={live?.videoControls} churchName={live?.churchName} corner={live?.corner} />
    </div>
  )
}

/** Stage / confidence monitor: now, next, clock, service timer and private messages. */
/** onProjector: the room sees it, so private stage messages and stage-only items stay off. */
export function Stage({ onProjector }: { onProjector?: boolean }) {
  const live = useLive()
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
              <Screen still slide={live.stageSlide.slide} theme={live.stageSlide.theme} bg={live.stageSlide.bg} startedAt={live.stageSlide.startedAt} video={{ playing: true, token: 0, muted: true }} />
              <figcaption className="is-stage">Stage only · {live.stageSlide.title}</figcaption>
            </figure>
            <figure className="stage__next">
              <Screen slide={live.slide ?? null} theme={live.theme ?? seedThemes[0]} bg={live.bg} mode={live.mode} startedAt={live.startedAt} small />
              <figcaption>On the main screen</figcaption>
            </figure>
          </>
        ) : (
          <>
            <figure className="stage__now">
              <Screen still slide={live?.slide ?? null} theme={live?.theme ?? seedThemes[0]} bg={live?.bg} mode={live?.mode} alert={live?.alert} alertStyle={live?.alertStyle} alertPlace={live?.alertPlace} alertSize={live?.alertSize}
                startedAt={live?.startedAt} transition={live?.transition} video={{ playing: true, token: 0, ...live?.video, muted: !onProjector || !!live?.video?.muted }} /* the projector carries the sound */ logoId={live?.logoId} logoPosition={live?.logoPosition} logoSize={live?.logoSize} videoControls={live?.videoControls} churchName={live?.churchName} corner={live?.corner} />
              <figcaption>Live</figcaption>
            </figure>
            <figure className="stage__next">
              {live?.next ? <Screen slide={live.next} theme={live.nextTheme ?? live.theme ?? seedThemes[0]} bg={live.nextTheme ? live.nextBg : live.bg} small /> : <div className="stage__end">End of service</div>}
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
  const live = useLive()
  document.documentElement.classList.add('is-transparent')
  const slide = live?.mode === 'normal' ? live.slide : null
  const text = slide?.kind === 'text' ? slide.text : ''
  return (
    <div className="lower">
      <NoFeed live={live} />
      {text && <div className="lower__bar" key={text}><p>{text}</p>{slide?.kind === 'text' && slide.label && /\s[A-Z]{2,4}$/.test(slide.label) && <cite>{slide.label}</cite>}</div>}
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
