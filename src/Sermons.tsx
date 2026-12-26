// Sermons: the list, and each one's page with everything the preacher said, to correct, save as a PDF, and the recording to download.
import { useEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { Wave } from './Listen'
import { Icon } from './icons'
import { backAt, changed, cleanAll, clock, edit, hold, turnUp, places, recording, release, remove, rename, type Sermon, soundOnly, startRec, stopRec, tidy, useSermons, words } from './sermon'
import { ask, counted } from './plan'
import { Tag } from './Plans'
import { Seg, Toggle, type Toast, Liquid } from './ui'

const day = (s: Sermon) => new Date(s.at).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
const month = (s: Sermon) => new Date(s.at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
/** The recordings worth showing: Record pressed by mistake for a moment isn't one. */
const heard = (s: Sermon) => { const all = s.recs.map((x, r) => ({ ...x, r })).filter(x => x.pieces > 0), long = all.filter(x => x.secs >= 1); return long.length ? long : all }
const name = (s: Sermon) => s.title.trim() || day(s)

/** Starts and stops the recording, and shows how long it has run. It has nothing to do with the AI button: either works without the other. */
export function RecordButton({ notify, label = 'Record' }: { notify: (msg: string) => void; label?: string }) {
  const at = useSermons().rec?.at, [, tick] = useState(0)
  useEffect(() => { if (at) { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t) } }, [at])
  return (
    <button className={`btn btn--ghost btn--sm rec-btn ${at ? 'is-on' : ''}`} aria-label={at ? 'Stop recording' : 'Record the sermon'} title={at ? 'Stop recording' : 'Record the sermon'}
      onClick={() => (at ? stopRec(true) : ask('record') && startRec(problem => notify(problem ?? 'Recording saved in Sermons')).catch(() => notify('Can’t record. Allow the microphone, or check the sound input in Settings → AI')))}>
      <i aria-hidden="true" /> <span>{at ? clock((Date.now() - at) / 1000) : label}</span>
    </button>
  )
}

/** One player for the whole sermon, even when it was recorded in several goes. */
function Player({ s, listening, notify, onDownload }: { s: Sermon; listening: boolean; notify: (msg: string) => void; onDownload: () => void }) {
  const recs = heard(s), el = useRef<HTMLAudioElement>(null), on = useRef({ rec: -1, pieces: 0, turn: 0, from: 0 })
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(false)
  const boost = useRef<ReturnType<typeof turnUp>>(undefined)
  const total = recs.reduce((n, x) => n + x.secs, 0)
  useEffect(() => { const a = el.current!; return () => { a.pause(); boost.current?.close(); URL.revokeObjectURL(a.src) } }, [])
  const go = async (to: number, play: boolean) => {
    const a = el.current!, turn = ++on.current.turn
    if (play) { boost.current ??= turnUp(a); boost.current.ctx.resume() }
    setAt(to)
    let k = 0, from = 0
    while (k < recs.length - 1 && to >= from + recs[k].secs) from += recs[k++].secs
    const x = recs[k]
    try {
      if (on.current.rec !== x.r || on.current.pieces !== x.pieces) {
        const { blob } = await recording(s, x.r)
        if (turn !== on.current.turn || !el.current) return
        URL.revokeObjectURL(a.src)
        a.src = URL.createObjectURL(blob)
        on.current = { rec: x.r, pieces: x.pieces, turn, from }
      }
      a.currentTime = to - from
      if (play) await a.play()
    } catch { if (turn === on.current.turn) { setPlaying(false); notify('This recording can’t be played here. Download it instead') } }
  }
  const toggle = () => {
    if (playing) return el.current!.pause()
    if (listening) return notify('Turn off the AI first, or it will hear the recording')
    go(at >= total - 0.2 ? 0 : at, true)
  }
  const ended = () => { const next = on.current.from + (recs.find(x => x.r === on.current.rec)?.secs ?? 0); if (next < total - 0.05) go(next, true); else { setPlaying(false); setAt(total) } }
  return (
    <div className="player">
      <button className="player__play" aria-label={playing ? 'Pause' : 'Play the recording'} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} size={18} /></button>
      <span className="player__seek"><Liquid p={Math.min(at, total) / total} /><input type="range" min={0} max={total} step={0.1} value={Math.min(at, total)} aria-label="Place in the recording" aria-valuetext={clock(at)} onChange={e => go(Number(e.target.value), playing)} /></span>
      <span className="player__time">{clock(Math.min(at, total))} / {clock(total)}</span>
      <button className="btn btn--ghost player__get" onClick={onDownload}><Icon name="download" size={16} /> Download</button>
      <audio ref={el} onTimeUpdate={e => { if (!e.currentTarget.seeking) setAt(on.current.from + e.currentTarget.currentTime) }} onPlay={() => setPlaying(true)} onPause={e => { if (!e.currentTarget.ended) setPlaying(false) }} onEnded={ended} />
    </div>
  )
}

export function Sermons({ listening, notify, verses, setVerses }: { listening: boolean; /** the AI also finds Bible verses, songs and slides */ verses: boolean; setVerses: (on: boolean) => void; notify: (msg: string, action?: Toast['action']) => void }) {
  const { all, rec, tidy: state } = useSermons()
  const [id, setId] = useState<string>()
  const [printing, setPrinting] = useState(false)
  const [tab, setTab] = useState<'sermons' | 'audio'>('sermons')
  const s = all.find(x => x.id === id)
  const erase = async (x: Sermon) => { const back = await remove(x); notify(`Deleted “${name(x)}”`, { label: 'Undo', run: back }) }
  const busy = (x: Sermon) => (rec?.id === x.id ? 'Stop recording first' : isLive(x) ? 'Turn off the AI first' : undefined) // why it can't be deleted yet
  const isAudio = (x: Sermon) => soundOnly(x) && !(listening && rec?.id === x.id) // with the AI on, its words are on their way
  const isLive = (x?: Sermon) => !!x && listening && !isAudio(x) && x === all[0] && Date.now() - x.last < 20 * 60_000 // still being preached: its last words are growing
  const live = isLive(s)
  const left = s ? s.parts.filter((p, i) => p.text === undefined && !(live && i === s.parts.length - 1)).length : 0
  useEffect(() => { if (s && left) tidy(s.id, live ? 0 : Infinity) }, [s?.id, live]) // eslint-disable-line react-hooks/exhaustive-deps

  const [asked, setAsked] = useState(false) // the AI cleanup button was pressed: shown even while the preacher is speaking
  useEffect(() => { if (state !== 'busy') setAsked(false) }, [state])
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (copied) { const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t) } }, [copied])
  const [show, setShow] = useState(false), [done, setDone] = useState(false) // the changes, and the "Cleaned up" sign
  useEffect(() => { setShow(false); setDone(false) }, [id])
  const list = all.filter(x => isAudio(x) === (tab === 'audio'))
  if (!s) return (
    <div className="slist">
      <div className="slist__top">
        <Seg label="Sermons or audio only" value={tab} onChange={setTab} options={[{ value: 'sermons', label: 'Sermons' }, { value: 'audio', label: 'Audio only' }]} />
        {tab === 'sermons' && <div className="slist__verses"><span>AI controls the Bible</span><Toggle label="AI controls the Bible" checked={verses} onChange={setVerses} /></div>}
        {tab === 'audio' && !listening && <RecordButton notify={notify} label="Record audio" />}
      </div>
      {!list.length && (tab === 'audio'
        ? <div className="empty"><Icon name="volume" size={22} /><p>No audio yet</p><p className="muted">Recordings made without the AI are saved here. They have no text.</p></div>
        : <div className="empty"><Icon name="file" size={22} /><p>No sermons yet</p><p className="muted">Turn on the AI. What the preacher says is saved here while it listens.</p></div>)}
      {[...new Set(list.map(month))].map(m => (
        <section key={m} aria-label={m}>
          <h3>{m}</h3>
          <ul>
            {list.filter(x => month(x) === m).map(x => {
              const d = new Date(x.at), mins = Math.round((x.last - x.at) / 60_000), secs = x.recs.reduce((n, r) => n + r.secs, 0)
              const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
              return (
                <li key={x.id}>
                  <button className="slist__open" onClick={() => setId(x.id)}>
                    <time dateTime={d.toISOString()}><b>{d.getDate()}</b>{d.toLocaleDateString(undefined, { weekday: 'short' })}</time>
                    <span className="slist__main">
                      <strong>{x.title.trim() || (tab === 'audio' ? 'Untitled recording' : 'Untitled sermon')}</strong>
                      <span className="slist__peek">{tab === 'audio' ? `${Math.max(1, Math.round(x.recs.reduce((n, r) => n + r.bytes, 0) / 1e6))} MB` : x.parts.length ? words(x.parts[0]).slice(0, 220) : 'No words yet'}</span>
                    </span>
                    <span className="slist__side">
                      {rec?.id === x.id ? <b className="slist__live">Recording now</b> : isLive(x) ? <b className="slist__live">Listening now</b> : <span>{time}{tab !== 'audio' && mins > 0 && ` · ${mins} min`}</span>}
                      {secs > 0 && <span className="slist__rec"><Icon name="volume" size={14} /> {clock(secs)}</span>}
                    </span>
                  </button>
                  <button className="slist__x" disabled={!!busy(x)} title={busy(x) ?? 'Delete'} aria-label={`Delete ${name(x)}`} onClick={() => erase(x)}><Icon name="trash" size={16} /></button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )

  const audio = isAudio(s)
  const working = state === 'busy' && !!left && (!live || asked)
  const count = audio ? 0 : places(s.parts), marks = show && !working && count > 0
  const clean = async () => {
    if (!ask('cleanup', s.id)) return
    setAsked(true); setShow(false); setDone(false)
    const { undo, done } = cleanAll(s.id)
    const why = await done
    if (why) return notify(why === 'spent' ? `Today’s free AI is used up. Cleanup works again at ${backAt()}. Your words are safe` : 'The AI couldn’t finish. Your words are safe, try again in a moment')
    counted(s.id)
    setShow(true); setDone(true)
    notify('AI cleanup is done', { label: 'Undo', run: undo })
  }
  const pdf = () => {
    const was = document.title
    flushSync(() => setPrinting(true))
    document.title = name(s) // the name the file gets
    print()
    document.title = was
    setPrinting(false)
  }
  const download = async () => { const list = heard(s); for (const [i, x] of list.entries()) await get(x.r, list.length > 1 ? ` (part ${i + 1})` : '') }
  const get = async (r: number, part: string) => {
    const { blob, ext } = await recording(s, r)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name(s).replace(/[\\/:*?"<>|]+/g, '-')}${part}.${ext}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  }
  return (
    <div className="sermons">
      <button className="sermons__back" onClick={() => { setTab(audio ? 'audio' : 'sermons'); setId(undefined) }}><Icon name="chevronLeft" size={16} /> {audio ? 'All audio' : 'All sermons'}</button>
      <header className="sermons__head">
        <label className="sermons__title" title="Rename">
          <input aria-label={audio ? 'Recording title' : 'Sermon title'} placeholder={audio ? 'Untitled recording' : 'Untitled sermon'} value={s.title} onChange={e => rename(s.id, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
          <Icon name="pencil" size={16} />
        </label>
        <p className="muted">{day(s)}</p>
        <button className="btn btn--ghost sermons__del" disabled={!!busy(s)} title={busy(s)} aria-label={audio ? 'Delete this recording' : 'Delete this sermon'} onClick={() => erase(s)}><Icon name="trash" size={16} /></button>
      </header>
      {rec?.id === s.id ? <p className="sermons__on">Recording now</p> : heard(s).length > 0 && <Player key={s.id} s={s} listening={listening} notify={notify} onDownload={download} />}
      {!audio && <div className="sermons__acts">
        <button className="btn btn--primary" disabled={!s.parts.length} onClick={pdf}><Icon name="file" size={16} /> Save as PDF</button>
        <button className="btn btn--ghost" disabled={!s.parts.length || state === 'busy'} onClick={clean}><Icon name="text" size={16} /> AI cleanup <Tag f="cleanup" /></button>
      </div>}
      {!!left && !working && (
        <p className="sermons__note" role="status">
          {state === 'busy' ? `Cleaning up and arranging the words… ${left} ${left === 1 ? 'part' : 'parts'} left` : <>{state === 'spent' ? `Today’s free AI is used up. Cleanup works again at ${backAt()}.` : 'These words haven’t been cleaned up yet.'} <button className="sermons__link" onClick={() => ask('ai') && tidy(s.id, live ? 0 : Infinity)}>Try again</button></>}
        </p>
      )}
      {!left && !working && count > 0 && (
        <p className="sermons__note sermons__done"><Icon name="check" size={16} /> Cleaned up · {count} {count === 1 ? 'change' : 'changes'} <button className="sermons__link" aria-pressed={marks} onClick={() => setShow(!show)}>{marks ? 'Hide changes and edit' : 'Show changes'}</button></p>
      )}
      {!audio && <div className={`sermons__box ${working ? 'is-working' : ''}`} aria-busy={working}>
      <div className="sermons__text">
        {marks ? s.parts.map((p, i) => <div key={i} className="sermons__marks">{p.text === undefined ? words(p) : changed(p).map((x, k) => x.is === 'same' ? x.t.endsWith('\n') ? x.t : `${x.t} ` : x.is === 'out' ? <span key={k}><del>{x.t}</del> </span> : <span key={k}><ins>{x.t}</ins> </span>)}</div>) : s.parts.map((p, i) => <textarea key={i} aria-label={`Sermon text, part ${i + 1}`} value={words(p)} onFocus={() => hold(s.id, i)} onBlur={() => release(s.id, i)} onChange={e => edit(s.id, i, e.target.value)} />)}
        {!s.parts.length && <p className="muted">No words yet.</p>}
      </div>
      {!!s.parts.length && !working && <button className={`sermons__copy ${copied ? 'is-done' : ''}`} aria-label={copied ? 'Copied' : 'Copy the text'} title={copied ? 'Copied' : 'Copy the text'}
        onClick={() => navigator.clipboard.writeText(s.parts.map(words).join('\n\n')).then(() => { setCopied(true); notify('Sermon copied') }, () => notify('Couldn’t copy. Select the text and copy it instead'))}><Icon key={String(copied)} name={copied ? 'check' : 'copy'} size={16} /></button>}
      <div className="sermons__veil" aria-hidden="true"><i /></div>
      {done && !working && <p className="sermons__working is-done" role="status" onAnimationEnd={() => setDone(false)}><Icon name="check" size={18} /> {count ? 'Cleaned up' : 'Cleaned up, no words needed changing'}</p>}
      {working && <p className="sermons__working" role="status"><Wave level={0.6} /> AI is cleaning up… {left} {left === 1 ? 'part' : 'parts'} left</p>}
      </div>}
      <p className="muted sermons__note">{audio && 'Only the audio was recorded, so there is no text. '}Saved on this computer only.</p>
      {printing && createPortal(<article className="print-sermon"><h1>{name(s)}</h1>{s.title.trim() && <p className="print-sermon__day">{day(s)}</p>}{s.parts.flatMap(words).join('\n\n').split(/\n+/).map((t, i) => <p key={i}>{t}</p>)}</article>, document.body)}
    </div>
  )
}
