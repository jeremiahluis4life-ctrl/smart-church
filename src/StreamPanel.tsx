import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { isHere, obsLevels, savedObs, type useObs } from './obs'
import { ask } from './plan'
import { Tag } from './Plans'
import { InputPicker, Meter } from './SoundCheck'
import { onAir, QUALITY, saveSetup, setup, type Setup, type Site, streamApi, streamWay, useAir } from './stream'
import { mmss, useNow, useSaved } from './store'
import { Alert, Asked, Liquid, Seg, Toggle } from './ui'

const NAMES: Record<Site, string> = { youtube: 'YouTube', facebook: 'Facebook' }
const SAYS = { connecting: 'Connecting…', live: 'Live', reconnecting: 'Reconnecting…', refused: 'Key refused', ended: 'Ended' }

/** True after a while without any sound: a quiet prayer is not a fault. */
function useQuiet() {
  const air = useAir(), [quiet, setQuiet] = useState(false), heard = useRef(0)
  useEffect(() => {
    if (!air.on) { heard.current = 0; return setQuiet(false) }
    if (air.level > 0.004 || !heard.current || setup().muted) heard.current = Date.now()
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

const TIPS = {
  none: 'Check the cable and the input above.',
  low: 'Turn up the mixer, or raise Mic volume.',
  good: 'Viewers will hear this well.',
  high: 'The sound is breaking up. Turn the mixer down.',
}

function Slide({ label, of, value, max, step, unit, onChange }: { label: string; /** which sound, for screen readers */ of?: string; value: number; max: number; step: number; unit: string; onChange: (n: number) => void }) {
  return (
    <div className="stream__row stream__slide"><span>{label}</span>
      <span className="size-slider">
        <input type="range" min={0} max={max} step={step} value={value} aria-label={of ? `${label}, ${of}` : label} aria-valuetext={value + unit} onChange={e => onChange(Number(e.target.value))} />
        <output className="size-slider__val">{value}{unit}</output>
      </span>
    </div>
  )
}

/** A box whose title opens it. */
function Fold({ title, start, children }: { title: string; start: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(start)
  return (
    <div className="stream__fix">
      <button aria-expanded={open} onClick={() => setOpen(!open)}>{title} <Icon name="chevronDown" size={16} /></button>
      <div className="stream__fold" inert={!open}><div>{children}</div></div>
    </div>
  )
}

/** Everything about what viewers hear. All of it works before and during the stream. */
function Sound({ s, set, live, fresh }: { s: Setup; set: (part: Partial<Setup>) => void; live: boolean; fresh: boolean }) {
  const [test, setTest] = useState(false), has = s.input !== 'none'
  useEffect(() => { if (!test) return; const t = setTimeout(setTest, 180_000, false); return () => clearTimeout(t) }, [test]) // the microphone doesn't stay open
  return (
    <div className="stream__sound">
      <div className="stream__row"><span>Sound input</span><InputPicker label="Sound input" none value={s.input} onChange={input => set({ input })} fresh={fresh || test} /></div>
      {has && <>
        {(live || test) && !s.muted && <div className="sound"><Meter input={s.input} gain={s.volume / 100} tips={TIPS} /></div>}
        {live ? <button className={`btn btn--sm ${s.muted ? 'btn--alert' : 'btn--ghost'}`} aria-pressed={s.muted} onClick={() => set({ muted: !s.muted })}><Icon name="volume" size={14} /> {s.muted ? 'Muted' : 'Mute'}</button>
          : <button className="btn btn--sm btn--ghost" onClick={() => setTest(!test)}><Icon name="mic" size={14} /> {test ? 'Stop test' : 'Test the sound'}</button>}
        <Slide label="Mic volume" value={s.volume} max={200} step={5} unit="%" onChange={volume => set({ volume })} />
      </>}
      <div className="stream__row"><span>Video sound</span><Toggle label="Video sound" checked={s.videoSound} onChange={videoSound => set({ videoSound })} /></div>
      {s.videoSound && <Slide label="Video volume" value={s.videoVolume} max={200} step={5} unit="%" onChange={videoVolume => set({ videoVolume })} />}
      {has && <Fold title="Sound problems?" start={s.delay > 0 || s.mono}>
          <Slide label="Match lips" value={s.delay} max={1000} step={10} unit=" ms" onChange={delay => set({ delay })} />
          <div className="stream__row"><span>Both ears</span><Toggle label="Both ears" checked={s.mono} onChange={mono => set({ mono })} /></div>
      </Fold>}
    </div>
  )
}

/** Streams to YouTube and Facebook straight from here, or runs OBS for churches that already use it. */
export function Stream({ obs, notify }: { obs: ReturnType<typeof useObs>; notify: (m: string) => void }) {
  const [way, setWay] = useSaved<'direct' | 'obs'>('streamWay', 'direct'), [help, setHelp] = useState(false)
  const air = useAir(), [web, setWeb] = useState(false)
  useEffect(() => { void streamWay().then(w => setWeb(w === 'web')) }, [])
  return (
    <div className="stream">
      <div className="stream__head">
        <Asked title={<>Stream <Tag f="obs" /></>} open={help} onOpen={setHelp}>
          {way === 'obs' ? <>
            <p>Use this only if you already stream with OBS. No key goes here: the YouTube or Facebook key is pasted inside OBS, under Settings, Stream.</p>
            <ol>
              <li>In OBS, open Tools, then WebSocket Server Settings, and turn it on.</li>
              <li>Press Show Connect Info there and copy the password.</li>
              <li>Paste the password here and press Connect. After that it connects by itself.</li>
              <li>Each time, press Show in OBS. A window opens and OBS films it, so cameras, videos and slides all show. Keep that window open and don’t minimise it.</li>
              <li>For sound, add your mixer in OBS: Sources, +, Audio Input Capture. Videos you play come through Desktop Audio.</li>
            </ol>
          </> : <>
          <ol>
            <li>YouTube: open YouTube Studio, press Create, then Go live. Copy the stream key.</li>
            <li>Facebook: open Live Producer, choose Streaming software, and copy the stream key.</li>
            <li>Paste the key here and press Start stream.</li>
            <li>On Facebook you may also have to press Go live there.</li>
          </ol>
          <p>{web ? 'While you stream, the key and the video pass through our streaming service. It never saves them.' : 'The key stays on this computer.'} Anyone who has it can stream to your page, so keep it private.</p>
          {web && <p>Keep the stream window open. Closing it ends the stream.</p>}
          <p>Sound input is the microphone or mixer viewers hear, whichever camera is live. Phones send only their picture.</p>
          <p>Mic volume is for the people speaking and singing. Video volume is for videos you play.</p>
          <p>Under Sound problems: if viewers hear the words before the lips move, raise Match lips. If they hear you in one ear only, turn on Both ears.</p>
          <p>Turn off Video sound if this computer already plays through your mixer, or it will be heard twice.</p>
          </>}
        </Asked>
        {air.on ? <OnAirTime since={air.since} live={Object.values(air.sites).some(s => s.state === 'live')} /> : way === 'obs' && (obs.status === 'on' || obs.status === 'connecting') && <span className={`status status--${obs.status}`}>{obs.status !== 'on' ? 'Connecting…' : obs.phase === 'reconnecting' ? 'Reconnecting…' : obs.streaming ? 'Live' : 'OBS connected'}</span>}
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
  const [s, setS] = useState(setup), air = useAir(), [way, setWay] = useState<'local' | 'web' | null>('local'), [starting, setStarting] = useState(false), [sure, setSure] = useState(false)
  const quiet = useQuiet()
  const set = (part: Partial<Setup>) => { const next = { ...s, ...part }; setS(next); saveSetup(next) }
  const ready = onAir(s), q = QUALITY[s.quality]
  useEffect(() => { void streamWay().then(setWay) }, [])
  useEffect(() => { if (air.on) setStarting(false) }, [air.on])
  useEffect(() => { const on = () => setStarting(false); addEventListener('sc-stream', on); return () => removeEventListener('sc-stream', on) }, [])
  useEffect(() => { if (!sure) return; const t = setTimeout(setSure, 4000, false); return () => clearTimeout(t) }, [sure])
  const start = () => {
    if (!ask('obs')) return
    set({ muted: false }) // a mute left on from last time would make a silent stream
    const w = window.open(`${location.pathname}?view=stream`, 'sc-stream', `popup,width=${q.width},height=${q.height}`)
    if (!w) return notify('Allow pop-ups for SMΛT Church to start the stream')
    setStarting(true)
    const t = setInterval(() => { if (w.closed) { clearInterval(t); setStarting(false) } }, 500)
  }
  const twice = way === 'web' ? 1 : 2 // the helper online copies it for the second site
  if (!way) return <p className="muted">{'MediaStreamTrackProcessor' in window ? 'Can’t reach the streaming service. Check the internet, or use the Windows app.' : 'Streaming works in Chrome or Edge on a computer.'}</p>
  const slow = Object.values(air.sites).some(x => x.state === 'live' && x.slow)
  const add = async (name: Site) => { if (!await streamApi('/add', { name, key: s[name].key.trim() })) notify(`Check the ${NAMES[name]} stream key`) }
  return (
    <>
      {(['youtube', 'facebook'] as const).map(n => {
        const now = air.sites[n], show = now && (air.on || now.state === 'refused' && s[n].on)
        const sending = air.on && !!now && now.state !== 'refused' && now.state !== 'ended' // the others can still join
        return (
          <div className="stream__site" key={n}>
            <div className="stream__row">
              <span>{NAMES[n]}</span>
              {show && <span className={`status status--${now.state}`}>{now.why === 'offline' ? 'No internet' : SAYS[now.state]}</span>}
              {!sending && <Toggle label={`Stream to ${NAMES[n]}`} checked={s[n].on} onChange={on => set({ [n]: { ...s[n], on } })} />}
            </div>
            {!sending && s[n].on && (
              <label className="linkbar"><Icon name="key" size={16} />
                <input type="password" value={s[n].key} onChange={e => set({ [n]: { ...s[n], key: e.target.value } })} placeholder="Paste the stream key" aria-label={`${NAMES[n]} stream key`} autoComplete="off" spellCheck={false} />
              </label>
            )}
            {air.on && !sending && s[n].on && <>
              <button className="btn btn--live" disabled={!s[n].key.trim()} onClick={() => add(n)}>Go live on {NAMES[n]} too</button>
              <p className="muted stream__needs">Both sites need about {q.needs * twice} Mbps upload.</p>
            </>}
          </div>
        )
      })}
      {(air.on || s.youtube.on || s.facebook.on) && <Sound s={s} set={set} live={air.on} fresh={starting || air.on} />}
      {!air.on && (s.youtube.on || s.facebook.on) && (
        <>
          <div className="stream__row"><span>Quality</span><Seg label="Quality" value={s.quality} onChange={quality => set({ quality })} options={(Object.keys(QUALITY) as Setup['quality'][]).map(value => ({ value, label: QUALITY[value].label }))} /></div>
          <p className="muted stream__needs">Needs about {q.needs * (ready.length > 1 ? twice : 1)} Mbps upload.</p>
        </>
      )}
      {air.on && slow && <Alert icon="send" text={'Your internet is too slow\nViewers may see the picture stop. End the stream and choose a lower quality.'} />}
      {air.on && quiet && <Alert icon="mic" text={'No sound on the stream\nCheck the mixer or microphone.'} />}
      {air.on ? <button className="btn btn--danger" onClick={() => (sure ? (setSure(false), void streamApi('/stop')) : setSure(true))}>{sure ? 'Tap again to end' : 'End stream'}</button>
        : <button className="btn btn--live" disabled={!ready.length || starting} onClick={start}>{starting ? 'Starting…' : 'Start stream'}</button>}
    </>
  )
}

/** How loud one of OBS's sounds is. Drawn straight to the page, 20 times a second. */
function ObsMeter({ name }: { name: string }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let voice = 0
    const t = setInterval(() => {
      const v = obsLevels.get(name) ?? 0, bar = el.current?.querySelector('i')
      voice = Math.max(v, voice * 0.6)
      if (!bar || !el.current) return
      bar.style.setProperty('--p', String(Math.max(0, Math.min(1, 1 + Math.log10(v || 1e-6) / 3))))
      el.current.className = `sound__meter is-${voice > 0.985 ? 'high' : voice < 0.06 ? 'low' : 'good'}`
    }, 50)
    return () => clearInterval(t)
  }, [name])
  return <div className="sound__meter is-low" ref={el}><Liquid p={0.001} /></div>
}

function Obs({ obs, notify }: { obs: ReturnType<typeof useObs>; notify: (m: string) => void }) {
  const [url, setUrl] = useState(() => savedObs().url), [password, setPassword] = useState(() => savedObs().password)
  const [sure, setSure] = useState(false), [busy, setBusy] = useState('')
  useEffect(() => { if (!sure) return; const t = setTimeout(setSure, 4000, false); return () => clearTimeout(t) }, [sure])
  const safe = (p: Promise<unknown>) => p.catch(e => notify(e?.message || 'OBS refused that'))
  const put = (what: string, add: () => Promise<string>, done: string) => { setBusy(what); void safe(add().then(scene => notify(`${done} “${scene}” in OBS`))).finally(() => setBusy('')) }
  if (obs.lost) return (
    <>
      <Alert icon="send" text={'Lost OBS\nOpen OBS again. It reconnects by itself.'} />
      <button className="btn btn--ghost" onClick={obs.disconnect}>Stop trying</button>
    </>
  )
  if (obs.status !== 'on') return (
    <form className="stream__connect" onSubmit={async e => { e.preventDefault(); if (ask('obs') && await obs.connect(url.trim(), password)) notify('Connected to OBS') }}>
      {obs.status !== 'error' ? <p className="muted">Your stream key stays in OBS. This only connects to it.</p>
        : <Alert icon="send" text={/auth|password/i.test(obs.error ?? '') ? 'OBS didn’t accept the password\nCopy it again from Tools, WebSocket Server Settings, Show Connect Info.' : 'Can’t reach OBS\nOpen OBS on this computer. Then turn on Tools, WebSocket Server Settings, and press Connect.'} />}
      <label className="linkbar"><Icon name="link" size={16} /><input value={url} onChange={e => setUrl(e.target.value)} aria-label="OBS address" spellCheck={false} /></label>
      <label className="linkbar"><Icon name="key" size={16} /><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password from OBS" aria-label="OBS password" autoComplete="off" /></label>
      <button className="btn btn--ghost" disabled={obs.status === 'connecting'}>Connect</button>
    </form>
  )
  return (
    <>
      {isHere(savedObs().url) && <div className="stream__actions">
        <button className="btn btn--sm btn--ghost" disabled={!!busy} onClick={() => put('picture', obs.addPicture, 'The main screen is now in')}><Icon name="monitor" size={14} /> {busy === 'picture' ? 'Adding…' : 'Show in OBS'}</button>
        <button className="btn btn--sm btn--ghost" disabled={!!busy} onClick={() => { if (ask('lower')) put('lyrics', obs.addLyrics, 'The words are now over') }}><Icon name="plus" size={14} /> {busy === 'lyrics' ? 'Adding…' : 'Words overlay'}</button>
      </div>}
      <div className="chips" role="radiogroup" aria-label="OBS scene">
        {obs.scenes.map(s => <button key={s} role="radio" aria-checked={s === obs.scene} className={`chip ${s === obs.scene ? 'is-on' : ''}`} onClick={() => safe(obs.setScene(s))}>{s}</button>)}
      </div>
      {obs.sounds.length ? (
        <div className="stream__sound">
          {obs.sounds.map(x => (
            <div className="stream__sound" key={x.name}>
              <div className="stream__row"><span className="stream__name" title={x.name}>{x.name}</span><button className={`btn btn--sm ${x.muted ? 'btn--alert' : 'btn--ghost'}`} aria-pressed={x.muted} aria-label={`Mute ${x.name}`} onClick={() => safe(obs.setSound(x.name, { muted: !x.muted }))}><Icon name="volume" size={14} /> {x.muted ? 'Muted' : 'Mute'}</button></div>
              <ObsMeter name={x.name} />
              <Slide label="Volume" of={x.name} value={x.volume} max={200} step={5} unit="%" onChange={volume => safe(obs.setSound(x.name, { volume }))} />
            </div>
          ))}
          <Fold title="Sound problems?" start={obs.sounds.some(x => x.delay > 0)}>
            {obs.sounds.map(x => (
              <div className="stream__sound" key={x.name}>
                {obs.sounds.length > 1 && <span className="muted stream__name">{x.name}</span>}
                <Slide label="Match lips" of={x.name} value={Math.max(0, x.delay)} max={1000} step={10} unit=" ms" onChange={delay => safe(obs.setSound(x.name, { delay }))} />
              </div>
            ))}
          </Fold>
        </div>
      ) : <p className="muted stream__needs">This scene has no sound. In OBS, press + under Sources, choose Audio Input Capture, and pick your mixer.</p>}
      {obs.phase === 'reconnecting' && <Alert icon="send" text={'OBS lost the internet\nIt is trying to reconnect by itself.'} />}
      {obs.slow && <Alert icon="send" text={'Your internet is too slow\nViewers may see the picture stop. Choose a lower bitrate in OBS, under Settings, Output.'} />}
      {obs.quiet && <Alert icon="mic" text={'No sound on the stream\nCheck the mixer or microphone.'} />}
      <div className="stream__actions">
        {obs.streaming ? <button className="btn btn--danger" disabled={obs.phase === 'stopping'} onClick={() => (sure ? (setSure(false), void safe(obs.stopStream())) : setSure(true))}>{obs.phase === 'stopping' ? 'Ending…' : sure ? 'Tap again to end' : 'End stream'}</button>
          : <button className="btn btn--live" disabled={!!obs.phase} onClick={() => safe(obs.startStream())}>{obs.phase === 'starting' ? 'Starting…' : 'Start stream'}</button>}
        <button className={`btn btn--ghost ${obs.recording ? 'is-rec' : ''}`} onClick={() => safe(obs.toggleRecord())}>{obs.recording ? 'Stop recording' : 'Record'}</button>
        <button className="btn btn--ghost btn--sm" onClick={obs.disconnect}>Disconnect</button>
      </div>
    </>
  )
}
