import { useEffect, useRef, useState } from 'react'
import { Icon } from './icons'
import type { useObs } from './obs'
import { ask } from './plan'
import { Tag } from './Plans'
import { InputPicker } from './SoundCheck'
import { onAir, QUALITY, saveSetup, setup, type Setup, type Site, streamApi, useAir } from './stream'
import { mmss, useNow, useSaved } from './store'
import { Alert, Asked, Seg, Toggle } from './ui'

const NAMES: Record<Site, string> = { youtube: 'YouTube', facebook: 'Facebook' }
const SAYS = { connecting: 'Connecting…', live: 'Live', reconnecting: 'Reconnecting…', refused: 'Key refused', ended: 'Ended' }

/** True after a while without any sound: a quiet prayer is not a fault. */
function useQuiet() {
  const air = useAir(), [quiet, setQuiet] = useState(false), heard = useRef(0)
  useEffect(() => {
    if (!air.on) { heard.current = 0; return setQuiet(false) }
    if (air.level > 0.004 || !heard.current) heard.current = Date.now()
    setQuiet(Date.now() - heard.current > 15_000)
  }, [air])
  return quiet
}

/** Always there, whichever tab is open: says when the stream is live or in trouble, and keeps the computer awake. */
export function OnAirSign({ notify, onOpen }: { notify: (m: string) => void; onOpen: () => void }) {
  const air = useAir(), quiet = useQuiet(), slow = Object.values(air.sites).some(x => x.state === 'live' && x.slow)
  const refused = (['youtube', 'facebook'] as const).filter(n => air.sites[n]?.state === 'refused').map(n => NAMES[n]).join(' and ')
  useEffect(() => { const on = (e: Event) => notify((e as CustomEvent<string>).detail); addEventListener('sc-stream', on); return () => removeEventListener('sc-stream', on) }, [notify])
  useEffect(() => { if (quiet) notify('No sound on the stream. Check the mixer or microphone.') }, [quiet, notify])
  useEffect(() => { if (slow) notify('Your internet is too slow for the stream. Viewers may see it stop.') }, [slow, notify])
  useEffect(() => { if (refused) notify(`${refused} refused the stream key. Copy it again and paste it in More.`) }, [refused, notify])
  useEffect(() => { // the computer must not fall asleep while it streams
    if (!air.on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined, over = false
    const hold = () => { if (!document.hidden) navigator.wakeLock.request('screen').then(l => (over ? void l.release() : (lock = l)), () => {}) }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => { over = true; void lock?.release(); document.removeEventListener('visibilitychange', hold) }
  }, [air.on])
  if (!air.on) return null
  return <button className="on-air" onClick={onOpen} title="Open the stream controls"><OnAirTime since={air.since} live={Object.values(air.sites).some(s => s.state === 'live')} /></button>
}

/** Streams to YouTube and Facebook straight from here, or runs OBS for churches that already use it. */
export function Stream({ obs, notify }: { obs: ReturnType<typeof useObs>; notify: (m: string) => void }) {
  const [way, setWay] = useSaved<'direct' | 'obs'>('streamWay', 'direct'), [help, setHelp] = useState(false)
  const air = useAir()
  return (
    <div className="stream">
      <div className="stream__head">
        <Asked title={<>Stream <Tag f="obs" /></>} open={help} onOpen={setHelp}>
          {way === 'obs' ? <>
            <p>Use this only if you already stream with OBS. No key goes here: the YouTube or Facebook key is pasted inside OBS, under Settings, Stream.</p>
            <ol>
              <li>In OBS, open Tools, then WebSocket Server Settings, and turn it on.</li>
              <li>Press Show Connect Info there and copy the password.</li>
              <li>Paste the password here and press Connect. You can then change scenes and start the stream from here.</li>
            </ol>
          </> : <>
          <ol>
            <li>YouTube: open YouTube Studio, press Create, then Go live. Copy the stream key.</li>
            <li>Facebook: open Live Producer, choose Streaming software, and copy the stream key.</li>
            <li>Paste the key here and press Start stream.</li>
            <li>On Facebook you may also have to press Go live there.</li>
          </ol>
          <p>The key stays on this computer. Anyone who has it can stream to your page, so keep it private.</p>
          <p>Turn off Video sound if this computer already plays through your mixer, or it will be heard twice.</p>
          </>}
        </Asked>
        {air.on ? <OnAirTime since={air.since} live={Object.values(air.sites).some(s => s.state === 'live')} /> : way === 'obs' && (obs.status === 'on' || obs.status === 'connecting') && <span className={`status status--${obs.status}`}>{obs.status === 'on' ? 'OBS connected' : 'Connecting…'}</span>}
      </div>
      {!air.on && <Seg label="Stream with" value={way} onChange={setWay} full options={[{ value: 'direct', label: 'Direct' }, { value: 'obs', label: 'With OBS' }]} />}
      {way === 'obs' && !air.on ? <Obs obs={obs} notify={notify} /> : <Direct notify={notify} />}
    </div>
  )
}

function OnAirTime({ since, live }: { since?: number; live: boolean }) {
  const now = useNow()
  return <span className={`status status--${live ? 'live' : 'connecting'}`}>{live && since ? `Live ${mmss(now - since)}` : 'Connecting…'}</span>
}

function Direct({ notify }: { notify: (m: string) => void }) {
  const [s, setS] = useState(setup), air = useAir(), [server, setServer] = useState(true), [starting, setStarting] = useState(false), [sure, setSure] = useState(false)
  const quiet = useQuiet()
  const set = (part: Partial<Setup>) => { const next = { ...s, ...part }; setS(next); saveSetup(next) }
  const ready = onAir(s), q = QUALITY[s.quality]
  useEffect(() => { void streamApi().then(a => setServer(!!a)) }, [])
  useEffect(() => { if (air.on) setStarting(false) }, [air.on])
  useEffect(() => { const on = () => setStarting(false); addEventListener('sc-stream', on); return () => removeEventListener('sc-stream', on) }, [])
  useEffect(() => { if (!sure) return; const t = setTimeout(setSure, 4000, false); return () => clearTimeout(t) }, [sure])
  const start = () => {
    if (!ask('obs')) return
    const w = window.open(`${location.pathname}?view=stream`, 'sc-stream', `popup,width=${q.width},height=${q.height}`)
    if (!w) return notify('Allow pop-ups for SMΛT Church to start the stream')
    setStarting(true)
    const t = setInterval(() => { if (w.closed) { clearInterval(t); setStarting(false) } }, 500)
  }
  if (!server) return <p className="muted">Streaming needs the Windows app.</p>
  const slow = Object.values(air.sites).some(x => x.state === 'live' && x.slow)
  return (
    <>
      {(['youtube', 'facebook'] as const).map(n => {
        const now = air.sites[n], show = now && (air.on || now.state === 'refused' && s[n].on)
        if (air.on && !now) return null
        return (
          <div className="stream__site" key={n}>
            <div className="stream__row">
              <span>{NAMES[n]}</span>
              {show && <span className={`status status--${now.state}`}>{now.why === 'offline' ? 'No internet' : SAYS[now.state]}</span>}
              {!air.on && <Toggle label={`Stream to ${NAMES[n]}`} checked={s[n].on} onChange={on => set({ [n]: { ...s[n], on } })} />}
            </div>
            {!air.on && s[n].on && (
              <label className="linkbar"><Icon name="key" size={16} />
                <input type="password" value={s[n].key} onChange={e => set({ [n]: { ...s[n], key: e.target.value } })} placeholder="Paste the stream key" aria-label={`${NAMES[n]} stream key`} autoComplete="off" spellCheck={false} />
              </label>
            )}
          </div>
        )
      })}
      {!air.on && (s.youtube.on || s.facebook.on) && (
        <>
          <div className="stream__row"><span>Sound</span><InputPicker label="Stream sound" none value={s.input} onChange={input => set({ input })} fresh={starting} /></div>
          <div className="stream__row"><span>Video sound</span><Toggle label="Video sound" checked={s.videoSound} onChange={videoSound => set({ videoSound })} /></div>
          <div className="stream__row"><span>Quality</span><Seg label="Quality" value={s.quality} onChange={quality => set({ quality })} options={(Object.keys(QUALITY) as Setup['quality'][]).map(value => ({ value, label: QUALITY[value].label }))} /></div>
          <p className="muted stream__needs">Needs about {q.needs * Math.max(1, ready.length)} Mbps upload.</p>
        </>
      )}
      {air.on && slow && <Alert icon="send" text={'Your internet is too slow\nViewers may see the picture stop. End the stream and choose a lower quality.'} />}
      {air.on && quiet && <Alert icon="mic" text={'No sound on the stream\nCheck the mixer or microphone.'} />}
      {air.on ? <button className="btn btn--danger" onClick={() => (sure ? (setSure(false), void streamApi('/stop')) : setSure(true))}>{sure ? 'Tap again to end' : 'End stream'}</button>
        : <button className="btn btn--live" disabled={!ready.length || starting} onClick={start}>{starting ? 'Starting…' : 'Start stream'}</button>}
    </>
  )
}

function Obs({ obs, notify }: { obs: ReturnType<typeof useObs>; notify: (m: string) => void }) {
  const [url, setUrl] = useSaved('obsUrl', 'ws://localhost:4455')
  const [password, setPassword] = useState('')
  const safe = (p: Promise<unknown>) => p.catch(e => notify(e?.message || 'OBS refused that'))
  return (
    <>
      {obs.status !== 'on' ? (
        <form className="stream__connect" onSubmit={async e => { e.preventDefault(); if (ask('obs') && await obs.connect(url, password)) notify('Connected to OBS') }}>
          {obs.status !== 'error' ? <p className="muted">Your stream key stays in OBS. This only connects to it.</p>
            : <Alert icon="send" text={/auth|password/i.test(obs.error ?? '') ? 'OBS didn’t accept the password\nCopy it again from Tools, WebSocket Server Settings, Show Connect Info.' : 'Can’t reach OBS\nOpen OBS on this computer. Then turn on Tools, WebSocket Server Settings, and press Connect.'} />}
          <label className="linkbar"><Icon name="link" size={16} /><input value={url} onChange={e => setUrl(e.target.value)} aria-label="OBS address" spellCheck={false} /></label>
          <label className="linkbar"><Icon name="key" size={16} /><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password from OBS" aria-label="OBS password" autoComplete="off" /></label>
          <button className="btn btn--ghost" disabled={obs.status === 'connecting'}>Connect</button>
        </form>
      ) : (
        <>
          <div className="chips" role="radiogroup" aria-label="OBS scene">
            {obs.scenes.map(s => <button key={s} role="radio" aria-checked={s === obs.scene} className={`chip ${s === obs.scene ? 'is-on' : ''}`} onClick={() => safe(obs.setScene(s))}>{s}</button>)}
          </div>
          <div className="stream__actions">
            <button className={`btn ${obs.streaming ? 'btn--danger' : 'btn--live'}`} onClick={() => safe(obs.toggleStream())}>{obs.streaming ? 'End stream' : 'Start stream'}</button>
            <button className={`btn btn--ghost ${obs.recording ? 'is-rec' : ''}`} onClick={() => safe(obs.toggleRecord())}>{obs.recording ? '● Recording' : 'Record'}</button>
            <button className="btn btn--ghost btn--sm" onClick={obs.disconnect}>Disconnect</button>
          </div>
        </>
      )}
    </>
  )
}
