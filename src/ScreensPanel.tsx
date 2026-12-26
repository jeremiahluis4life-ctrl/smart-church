import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react'
import { openGuide } from './Connect'
import type { Look } from './data'
import { Icon, type IconName } from './icons'
import { ask, type Feature } from './plan'
import { Tag } from './Plans'
import type { ScreenInfo } from './screens'
import { SecondPick } from './Second'
import { Seg, under } from './ui'

const ID = 'screens', BTN = 'screens-btn'
let turn: (row: string) => void = () => {}
/** Opens the panel, on one screen's choices if asked. */
export const openScreens = (row?: string) => { if (row) turn(row); document.getElementById(ID)?.showPopover() }
export const ScreensButton = () => <button id={BTN} type="button" className="btn btn--ghost btn--sm" popoverTarget={ID}><Icon name="monitor" size={14} /> Screens</button>

const wins = new Map<string, Window>()
const LOOKS: { value: Look; label: string }[] = [{ value: 'both', label: 'All' }, { value: 'camera', label: 'Camera' }, { value: 'words', label: 'Words' }]
const STAGE = { value: 'stage' as Look, label: 'Stage' }
const SAYS: Record<Look, string> = { both: 'Everything that’s live', camera: 'The camera, without words', words: 'Words, without the camera', stage: 'Words, what’s next and the time' }

type Row = { id: string; icon: IconName; name: string; f?: Feature; says: string; win?: string; open?: () => void; more?: ReactNode }

/** Every screen in one place: what each one shows, and the button that opens it. */
export function Screens({ notify, screens, findScreens, noProjector, projectorLook, setProjectorLook, looks, onLooks, stageTitle, pickTitle, onStagePick, onStageFollow, ...second }: {
  notify: (m: string) => void
  screens: ScreenInfo[] | null
  findScreens: () => void
  /** the projector was asked for, but there is only one screen */
  noProjector: () => void
  projectorLook: 'slides' | 'stage'
  setProjectorLook: (l: 'slides' | 'stage') => void
  looks: Record<string, Look>
  onLooks: (looks: Record<string, Look>) => void
  /** What the stage display shows on its own, if anything, and the selected item, offered for it. */
  stageTitle?: string
  pickTitle?: string
  onStagePick: () => void
  onStageFollow: () => void
} & ComponentProps<typeof SecondPick>) {
  const [row, setRow] = useState(''), [shown, setShown] = useState(false), [, look] = useState(0), box = useRef<HTMLDivElement>(null)
  turn = setRow
  const place = () => under(document.getElementById(BTN), box.current!, 360)
  // An output window asks to fill its screen; the click that opened it is passed on, which is what lets it.
  useEffect(() => {
    const f = (e: MessageEvent) => { if (e.origin === location.origin && e.data === 'sc-ready') try { (e.source as Window).postMessage('sc-full', { targetOrigin: location.origin, delegate: 'fullscreen' } as WindowPostMessageOptions) } catch { notify('Click the output window once to fill its screen') } } // the click is too old to pass on, e.g. the window was reloaded
    addEventListener('message', f)
    return () => removeEventListener('message', f)
  }, [])
  useEffect(() => { if (!shown) return; const t = setInterval(() => look(n => n + 1), 1000); addEventListener('resize', place); return () => { clearInterval(t); removeEventListener('resize', place) } }, [shown]) // a window closed by hand shows as closed
  const pop = (url: string, name: string, features: string) => {
    const w = window.open(`${location.pathname}?view=${url}`, name, features)
    if (w) { wins.set(name, w); look(n => n + 1) } else notify('Allow pop-ups for SMΛT Church to open output windows')
  }
  const open = async (view: string) => {
    if (view === 'output' && screens?.length === 1) noProjector()
    let features = 'popup,width=1280,height=720'
    // Put the projector on the second display, and the stage on a third if there is one, when the browser can tell us where it is (Chrome/Edge).
    if (view !== 'lower' && 'getScreenDetails' in window) {
      try {
        const d = await (window as unknown as { getScreenDetails: () => Promise<{ screens: { isPrimary: boolean; availLeft: number; availTop: number; availWidth: number; availHeight: number }[] }> }).getScreenDetails()
        const s = d.screens.filter(x => !x.isPrimary)[view === 'output' ? 0 : 1]
        if (s) features = `popup,left=${s.availLeft},top=${s.availTop},width=${s.availWidth},height=${s.availHeight}`
      } catch { /* permission declined: open normally */ }
    }
    pop(view, `sc-${view}`, features)
  }
  const choose = (name: string, key: string, value: Look, options = LOOKS, set = (v: Look) => onLooks({ [key]: v })) => <Seg full label={`${name} shows`} value={value} options={options} onChange={set} />
  const main = projectorLook === 'stage' ? 'stage' : looks['sc-output'] ?? 'both'
  const extra = (screens ?? []).map((s, i) => ({ ...s, i })).filter(s => !s.isPrimary).slice(1) // the first one is the projector
  const rows: Row[] = [
    { id: 'projector', icon: 'image', name: 'Projector', says: SAYS[main], win: 'sc-output', open: () => open('output'),
      more: choose('Projector', 'sc-output', main, [...LOOKS, STAGE], v => { if (v === 'stage' && !ask('stage')) return; setProjectorLook(v === 'stage' ? 'stage' : 'slides'); if (v !== 'stage') onLooks({ 'sc-output': v }) }) },
    ...extra.map((s): Row => { // one window per screen, named after it, so each can show something different
      const key = `sc-screen-${s.i}`, name = s.label || `Screen ${s.i + 1}`
      return { id: key, icon: 'image', name, says: SAYS[looks[key] ?? 'both'], win: key, open: () => pop('output', key, `popup,left=${s.left},top=${s.top},width=${s.width},height=${s.height},fullscreen`), more: choose(name, key, looks[key] ?? 'both', [...LOOKS, STAGE], v => { if (v !== 'stage' || ask('stage')) onLooks({ [key]: v }) }) }
    }),
    { id: 'stage', icon: 'monitor', name: 'Stage display', f: 'stage', says: stageTitle ? `Only “${stageTitle}”` : SAYS.stage, win: 'sc-stage', open: () => { if (ask('stage')) void open('stage') },
      more: <><p>For the people on the stage. It opens on a screen plugged into this computer.</p>
        {stageTitle && <button type="button" className="btn btn--ghost btn--sm" onClick={onStageFollow}>Show words, next and time</button>}
        {pickTitle && pickTitle !== stageTitle && <button type="button" className="btn btn--ghost btn--sm" onClick={onStagePick}><span className="screens__cut">Show only “{pickTitle}”</span></button>}</> },
    { id: 'second', icon: 'globe', name: 'Second computer', says: second.second?.title ?? 'The projector’s words', more: <SecondPick {...second} /> },
    { id: 'stream', icon: 'camera', name: 'Stream', says: SAYS[looks['sc-stream'] ?? 'both'], more: choose('Stream', 'sc-stream', looks['sc-stream'] ?? 'both') },
    { id: 'lower', icon: 'text', name: 'Lower third', f: 'lower', says: 'Only the words, for OBS', win: 'sc-lower', open: () => { if (ask('lower')) void open('lower') } },
  ]
  return (
    <div ref={box} id={ID} popover="auto" className="asked__help screens" role="dialog" aria-label="Screens" onBeforeToggle={e => { if (e.newState === 'open') place() }} onToggle={e => { setShown(e.newState === 'open'); if (e.newState !== 'open') setRow('') }}>
      {shown && <ul>{rows.map(r => {
        const on = !!r.win && wins.get(r.win)?.closed === false, wide = row === r.id && !!r.more
        const text = <><i><Icon name={r.icon} size={16} /></i><span><b>{r.name}{r.f && <> <Tag f={r.f} /></>}</b><small>{r.says}</small></span></>
        return (
          <li key={r.id} className={wide ? 'is-wide' : ''}>
            <div className="screens__row">
              {r.more ? <button type="button" className="screens__name" aria-expanded={wide} onClick={() => setRow(wide ? '' : r.id)}>{text}<Icon name="chevronDown" size={14} /></button> : <div className="screens__name">{text}</div>}
              {r.open && <button type="button" className={`btn btn--sm ${!on && r.id === 'projector' ? 'btn--primary' : 'btn--ghost'}`} aria-label={`${on ? 'Close' : 'Open'} ${r.name}`} onClick={() => { if (on) { wins.get(r.win!)!.close(); setTimeout(() => look(n => n + 1), 100) } else r.open!() }}>{on ? 'Close' : 'Open'}</button>}
            </div>
            {wide && <div className="screens__more">{r.more}</div>}
          </li>
        )
      })}</ul>}
      <div className="screens__foot">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => openGuide()}>How to connect</button>
        {'getScreenDetails' in window && <button type="button" className="btn btn--ghost btn--sm" onClick={findScreens}>{screens ? `${screens.length} screen${screens.length === 1 ? '' : 's'} found` : 'Find screens'}</button>}
      </div>
    </div>
  )
}
