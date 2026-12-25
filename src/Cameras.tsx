import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { encode, type QrCodeGenerateResult } from 'uqr'
import { codeDust } from './code'
import { type Camera, dropCamera, findCameras, hideCameras, restoreCameras, useFound } from './camera'
import type { ServiceItem } from './data'
import { Icon, type IconName } from './icons'
import { dropPhone, isPhone, listenBoth, listenOnline, onPhones, phones, windowId } from './phones'
import { ask } from './plan'
import { Tag } from './Plans'
import { useCamera, useOnline, useSaved } from './store'
import { Asked, Seg } from './ui'

const WAYS: Record<string, { chain: [IconName, string][]; steps: string[]; tip?: string }> = {
  Webcam: { chain: [['camera', 'Webcam'], ['monitor', 'Computer']], steps: ['Plug the webcam into a USB port on this computer.', 'It shows up in the list by itself.'] },
  Camera: {
    chain: [['camera', 'Camera'], ['card', 'Capture card'], ['monitor', 'Computer']],
    steps: ['Get an HDMI capture card. It turns the camera’s picture into USB.', 'Run an HDMI cable from the camera to the card.', 'Plug the card into a USB 3 port on this computer.', 'In the camera’s menu, turn on clean HDMI output and turn off auto power off. Keep it on mains power.'],
    tip: 'Some newer cameras need no card. Plug in their USB cable and pick “USB streaming” or “Webcam” on the camera.',
  },
  Phone: { chain: [], steps: [] },
  Network: { chain: [['camera', 'Camera'], ['globe', 'Network'], ['monitor', 'OBS']], steps: ['In OBS on this computer, add a Media Source with the camera’s network address.', 'Press Start Virtual Camera in OBS.', 'Pick OBS Virtual Camera in the list.'], tip: 'This is for cameras on the church network, often called IP or PTZ cameras.' },
}

const PAGE = 'https://jeremiahluis4life-ctrl.github.io/smart-church/app/phone'
type Info = { nets: { name: string; ip: string }[]; key: string; port: number }

function Code({ code, pattern }: { code: QrCodeGenerateResult; pattern: number }) {
  const box = useRef<HTMLCanvasElement>(null), dust = useRef<ReturnType<typeof codeDust>>(undefined)
  useEffect(() => { const d = dust.current = codeDust(box.current!); return () => { d.stop(); dust.current = undefined } }, [])
  useEffect(() => dust.current?.show(code, pattern), [code, pattern])
  return <canvas ref={box} className="cam__code" role="img" aria-label="Code to scan with the phone" onClick={() => dust.current?.again()} />
}

/** The same in the online version, where phone and computer find each other over the internet. */
function OnlineCode() {
  const online = useOnline()
  const code = useMemo(() => encode(`${new URL('phone.html', location.href).href}#online:${listenOnline()}`, { border: 0, ecc: 'M' }), [])
  if (!online) return <p>Connect to the internet and the code shows up.</p>
  return (
    <>
      <Code code={code} pattern={0} />
      <ol><li>Join the phone to the same Wi-Fi as this computer.</li><li>Scan the code with the phone’s camera.</li><li>Tap Allow camera. It connects by itself.</li></ol>
    </>
  )
}

/** The code a phone scans to become a camera, over the Wi-Fi or over its own cable. */
function PhoneCode() {
  const [info, setInfo] = useState<Info | null | undefined>()
  const [by, setBy] = useState<'Wi-Fi' | 'Cable'>('Wi-Fi')
  const [skip, setSkip] = useState(0)
  useEffect(() => { // asked again and again: a phone's cable adds an address
    const load = () => fetch('/api/info').then(r => r.json()).then((i: Info) => setInfo(old => (JSON.stringify(old) === JSON.stringify(i) ? old : i)), () => setInfo(null))
    load()
    const t = setInterval(load, 2000)
    return () => clearInterval(t)
  }, [])
  const nets = info?.nets ?? [], cable = nets.filter(n => !/wi-?fi|wlan|wireless|vEthernet|WSL|VirtualBox|VMware|Hyper-V/i.test(n.name)).sort((a, b) => Number(/^(172\.20\.10|192\.168\.42)\./.test(b.ip)) - Number(/^(172\.20\.10|192\.168\.42)\./.test(a.ip)) || Number(b.name.match(/\d+$/)?.[0] ?? 0) - Number(a.name.match(/\d+$/)?.[0] ?? 0))
  const list = by === 'Wi-Fi' ? nets : cable, net = list[skip % (list.length || 1)]
  const code = useMemo(() => net && info && encode(`${location.search.includes('phonetest') ? location.origin + '/phone.html' : PAGE}#${net.ip}:${info.port}:${info.key}:${windowId()}:1`, { border: 0, ecc: 'M' }), [net, info])
  const key = info?.key
  useEffect(() => { if (key) listenBoth(key) }, [key])
  if (info === null) return <OnlineCode />
  return (
    <>
      <Seg full label="How the phone connects" value={by} options={['Wi-Fi', 'Cable']} onChange={v => { setBy(v); setSkip(0) }} />
      {code ? <Code code={code} pattern={skip} />
        : info && <p>{by === 'Wi-Fi' ? 'This computer isn’t on a network yet. Join the church Wi-Fi and the code shows up.' : 'Waiting for the phone’s cable…'}</p>}
      {by === 'Wi-Fi' ? <ol><li>Join the phone to the same Wi-Fi as this computer.</li><li>Scan the code with the phone’s camera.</li><li>Tap Allow camera. It connects by itself. If a Connect button shows, tap it.</li></ol>
        : <ol><li>Plug the phone into this computer.</li><li>On Android 14 or newer, tap the USB message on the phone and pick Webcam. That’s all, no code needed.</li><li>If there’s no Webcam choice, turn on USB tethering (on iPhone, Personal Hotspot), then scan the code.</li></ol>}
      {list.length > 1 && <button type="button" className="btn btn--ghost btn--sm cam__find" onClick={() => setSkip(skip + 1)}>Didn’t connect? Try another code</button>}
    </>
  )
}

function usePhones() {
  const [linked, setLinked] = useState(phones)
  useEffect(() => onPhones(() => setLinked(phones())), [])
  return linked
}

const play = (stream: MediaStream) => (el: HTMLVideoElement | null) => { if (el && el.srcObject !== stream) el.srcObject = stream }

function CameraTile({ cam, live, onShow, onLarge, onRemove }: { cam: Camera; live: boolean; onShow: () => void; onLarge: () => void; onRemove: () => void }) {
  const { stream, problem } = useCamera(cam.id, cam.name)
  return (
    <div className={`switcher__cam ${live ? 'is-live' : ''}`}>
      <button className="switcher__hit" aria-pressed={live} onClick={onShow} title={live ? `${cam.name} is live` : `Put ${cam.name} on the screen`}>
        <span>{stream && <video ref={play(stream)} autoPlay muted playsInline />}{!stream && <em>{problem ?? 'Starting…'}</em>}{live && <i>Live</i>}</span>
        <b>{cam.name}</b>
      </button>
      <span className="thumb__tools">
        <button aria-label={`Expand ${cam.name}`} title="View large" onClick={onLarge}><Icon name="expand" size={16} /></button>
        <button aria-label={`Remove ${cam.name}`} title="Remove" onClick={onRemove}><Icon name="trash" size={16} /></button>
      </span>
    </div>
  )
}

/** One camera, large, on this window only: a look before it goes live. */
function CameraView({ cam, live, onShow, onClose }: { cam: Camera; live: boolean; onShow: () => void; onClose: () => void }) {
  const { stream, problem } = useCamera(cam.id, cam.name)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { // the main window's slide keys must not fire underneath
      if (e.key === 'Escape') onClose()
      else if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  })
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={cam.name}>
      <div className="lightbox__scrim" onClick={onClose} />
      <header className="lightbox__head"><div>{cam.name} {live && <span className="lightbox__live">Live</span>}</div><button className="lightbox__close" autoFocus onClick={onClose} aria-label="Close"><Icon name="x" size={20} /></button></header>
      <div className="lightbox__stage"><span /><div className="lightbox__screen cam__large">{stream ? <video ref={play(stream)} autoPlay muted playsInline /> : problem ?? 'Starting…'}</div><span /></div>
      <footer className="lightbox__foot"><span /><div className="lightbox__actions"><button className="btn btn--live" disabled={live} onClick={() => { onShow(); onClose() }}>{live ? 'Live now' : 'Go live'}</button></div></footer>
    </div>,
    document.body,
  )
}

/** Every connected camera, always above the slides: one tap puts it on the screen. */
export function Switcher({ liveId, onShow }: { liveId?: string; onShow: (cam: Camera) => void }) {
  const { list } = useFound(), all = [...usePhones(), ...(list ?? [])]
  const [view, setView] = useSaved<'row' | 'grid'>('cameraView', 'row'), [large, setLarge] = useState<string>(), big = all.find(c => c.id === large)
  useEffect(() => { restoreCameras() }, [])
  if (!all.length) return null
  const show = (c: Camera) => { if (ask('camera')) onShow(c) }
  return (
    <div className="switcher" role="group" aria-label="Cameras">
      <div className={`switcher__list is-${view}`} style={{ '--n': all.length } as React.CSSProperties} onWheel={e => { if (view === 'row' && !e.deltaX) e.currentTarget.scrollLeft += e.deltaY }}>
        {all.map(c => <CameraTile key={c.id} cam={c} live={liveId === c.id} onShow={() => show(c)} onLarge={() => setLarge(c.id)} onRemove={() => (isPhone(c.id) ? dropPhone(c.id) : dropCamera(c.id))} />)}
      </div>
      <div className="switcher__side">
      {all.length > 2 && <button className="icon-btn switcher__off" aria-label={view === 'row' ? 'Show cameras in a grid' : 'Show cameras in one row'} title={view === 'row' ? 'Grid' : 'One row, swipe'} onClick={() => setView(view === 'row' ? 'grid' : 'row')}><Icon name={view === 'row' ? 'grid' : 'row'} size={16} /></button>}
      {list && <button className="icon-btn switcher__off" aria-label="Turn cameras off" title="Turn cameras off" onClick={hideCameras}><Icon name="x" size={16} /></button>}
      </div>
      {big && <CameraView cam={big} live={liveId === big.id} onShow={() => show(big)} onClose={() => setLarge(undefined)} />}
    </div>
  )
}

function CameraRow({ cam, onAdd }: { cam: Camera; onAdd: () => void }) {
  const { stream, problem } = useCamera(cam.id, cam.name)
  return (
    <li className="row-wrap">
      <button className="row" onClick={onAdd}>
        <span className="cam__pic">{stream ? <video ref={el => { if (el && el.srcObject !== stream) el.srcObject = stream }} autoPlay muted playsInline /> : <Icon name="camera" size={16} />}</span>
        <span className="row__main"><strong>{cam.name}</strong><span>{problem ?? (stream ? 'Ready' : 'Starting…')}</span></span>
        <span className="row__add" aria-hidden="true"><Icon name="plus" size={14} /></span>
      </button>
    </li>
  )
}

/** Finds every camera, and keeps the list right as cameras are plugged in and out. */
export function Cameras({ addItem }: { addItem: (item: Omit<ServiceItem, 'id' | 'themeId'>) => unknown }) {
  const { list: found, blocked, busy, none } = useFound(), linked = usePhones(), had = useRef(linked.length)
  const [help, setHelp] = useState(false)
  const [way, setWay] = useState('Webcam')
  useEffect(() => { if (none) setHelp(true) }, [none])
  useEffect(() => { if (linked.length > had.current) setHelp(false); had.current = linked.length }, [linked]) // a phone joined: its picture is the answer
  const all = [...linked, ...(found ?? [])]

  const { chain, steps, tip } = WAYS[way]
  return (
    <>
      <Asked title={<>Cameras <Tag f="camera" /></>} open={help} onOpen={setHelp}>
        <Seg full label="What are you connecting?" value={way} options={Object.keys(WAYS)} onChange={setWay} />
        {way === 'Phone' ? <PhoneCode /> : <><div className="cam__chain" aria-hidden="true">{chain.map(([icon, name]) => <span key={name}><i><Icon name={icon} size={18} /></i>{name}</span>)}</div>
        <ol>{steps.map(s => <li key={s}>{s}</li>)}</ol>
        {tip && <p>{tip}</p>}</>}
      </Asked>
      {!!all.length && <ul className="list">{all.map(c => <CameraRow key={c.id} cam={c} onAdd={() => addItem({ kind: 'camera', title: c.name, slides: [{ kind: 'camera', deviceId: c.id, name: c.name }] })} />)}</ul>}
      <p className="muted" role="status" hidden={!blocked && !(found && !all.length)}>{blocked || 'No camera found. Plug one in and it shows up here.'}</p>
      <div className="cam__btns">
      <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => { if (ask('camera')) findCameras() }}><Icon name="camera" size={14} /> {busy ? 'Looking…' : found ? 'Look again' : 'Find cameras'}</button>
      <button className="btn btn--ghost btn--sm" onClick={() => { if (ask('camera')) { setWay('Phone'); setHelp(true) } }}><Icon name="phone" size={14} /> Add phone</button>
      </div>
    </>
  )
}
