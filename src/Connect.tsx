import { useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './icons'
import { openScreens } from './ScreensPanel'
import { Seg } from './ui'

const WAYS: Record<string, { say: string; chain: [IconName, string][]; steps: string[]; tip: string }> = {
  'Same picture': {
    say: 'Every projector shows the same thing.',
    chain: [['monitor', 'Computer'], ['card', 'Splitter'], ['image', 'Projectors']],
    steps: ['Get an HDMI splitter, a small box that turns one cable into many.', 'Run a cable from the computer to the splitter.', 'Run a cable from the splitter to each projector.', 'On the keyboard, press Windows + P. Pick Extend.', 'Here, press Screens. Next to Projector, press Open.'],
    tip: 'The computer sees only one projector here, so they can’t show different things.',
  },
  'Different': {
    say: 'One projector shows the camera, another shows the words.',
    chain: [['monitor', 'Computer'], ['card', 'Two cables'], ['image', 'Two projectors']],
    steps: ['Give each projector its own cable from this computer.', 'Only one HDMI hole? Get a “USB to HDMI adapter”. Plug it into a USB hole, and the second cable into it.', 'On the keyboard, press Windows + P. Pick Extend.', 'Here, press Screens. If it’s there, press Find screens and allow it.', 'Press Open next to each projector.', 'Tap a projector’s name to pick what it shows.'],
    tip: 'A splitter can’t do this. It only copies.',
  },
  'Wi-Fi': {
    say: 'A second computer shows lyrics, a timer, a message or anything in your lineup. Good for a TV facing the stage.',
    chain: [['monitor', 'This computer'], ['globe', 'Wi-Fi'], ['monitor', 'Second one'], ['image', 'TV or projector']],
    steps: ['Plug the TV or projector into a second computer.', 'Join both computers to the same Wi-Fi.', 'On the second computer, open Chrome and type this:', 'Press F11 to fill the screen.'],
    tip: 'It can’t show the camera, and it has no sound. Keep this app open.',
  },
}
const ID = 'connect-guide'
let turn: (way: string) => void = () => {}
export const openGuide = (way?: string) => { if (way) turn(way); document.getElementById(ID)?.showPopover() }

/** The second computer's address. Copied with http:// so it can be tapped when it's sent in a chat. */
function Address({ at }: { at: string }) {
  const [copied, setCopied] = useState(false), text = useRef<HTMLElement>(null)
  useEffect(() => { if (!copied) return; const t = setTimeout(setCopied, 2000, false); return () => clearTimeout(t) }, [copied])
  const copy = async () => { try { await navigator.clipboard.writeText(`http://${at}`); setCopied(true) } catch { getSelection()?.selectAllChildren(text.current!) } } // not allowed to copy: select it, ready for Ctrl + C
  return (
    <span className="hookup__at">
      <code ref={text}>{at}</code>
      <button type="button" className="btn btn--ghost btn--sm" onClick={copy}><Icon key={String(copied)} name={copied ? 'check' : 'copy'} size={14} /><span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span></button>
    </span>
  )
}

/** How to plug in projectors, for someone who has never done it. */
export function ConnectGuide() {
  const [way, setWay] = useState('Same picture'), [at, setAt] = useState<string>(), box = useRef<HTMLDivElement>(null), { say, chain, steps, tip } = WAYS[way]
  const load = () => fetch('/api/info').then(r => r.json()).then((i: { nets: { ip: string }[]; port: number }) => setAt(i.nets[0] ? `${i.nets[0].ip}:${i.port}/screen` : ''), () => setAt(undefined))
  turn = setWay
  useEffect(() => { box.current?.scrollTo(0, 0) }, [way])
  return (
    <div ref={box} id={ID} popover="auto" className="asked__help hookup" role="dialog" aria-label="How to connect projectors" onToggle={e => { if (e.newState === 'open') void load() }}>
      <header><h3>How to connect projectors</h3><button className="icon-btn" aria-label="Close" onClick={() => box.current?.hidePopover()}><Icon name="x" size={16} /></button></header>
      <Seg full label="What do you want?" value={way} options={Object.keys(WAYS)} onChange={setWay} />
      <p>{say}</p>
      <div className="cam__chain" aria-hidden="true">{chain.map(([icon, name]) => <span key={name}><i><Icon name={icon} size={18} /></i>{name}</span>)}</div>
      <ol>{steps.map(s => <li key={s}>{s}{s.endsWith('this:') && (at ? <Address at={at} /> : <code>{at === undefined ? 'This needs the Windows app' : 'Join the Wi-Fi first'}</code>)}</li>)}</ol>
      {way === 'Wi-Fi' && <button type="button" className="btn btn--primary btn--sm" onClick={() => openScreens('second')}>Choose what it shows</button>}
      <p className="muted">{tip}</p>
    </div>
  )
}
