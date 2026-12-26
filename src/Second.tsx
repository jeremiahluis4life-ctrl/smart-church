import { useEffect, useState } from 'react'
import type { Second, ServiceItem, Slide, Theme } from './data'
import { openGuide } from './Connect'
import { ask } from './plan'
import { Icon } from './icons'
import { Screen } from './Screen'
import { Seg } from './ui'

const fits = (s?: Slide) => !!s && s.kind !== 'camera' && s.kind !== 'audio' // a camera and sound stay on this computer

/** What the second computer on the Wi-Fi shows: the projector's words, or something of its own. */
export function SecondPick({ second, onSecond, items, themeOf, plain }: { second: Second | null; onSecond: (s: Second | null) => void; items: ServiceItem[]; themeOf: (i: ServiceItem) => Theme; plain: Theme }) {
  const [tab, setTab] = useState<'words' | Second['show']>(second?.show ?? 'words'), [min, setMin] = useState('5'), [text, setText] = useState('')
  useEffect(() => { setTab(second?.show ?? 'words') }, [second?.show])
  const put = (s: Omit<Second, 'startedAt'>) => onSecond({ ...s, startedAt: Date.now() })
  const pick = (i: ServiceItem, index = 0) => put({ show: 'lineup', title: i.title, slide: i.slides[index], theme: themeOf(i), bg: i.bg, itemId: i.id, index })
  const list = items.filter(i => fits(i.slides[0])), now = second?.show === 'lineup' ? list.find(i => i.id === second.itemId) : undefined, at = second?.index ?? 0, minutes = Number(min)
  return (
    <>
      {second && second.show !== 'stage' && <div className="strip__try"><Screen slide={second.slide} theme={second.theme} bg={second.bg} startedAt={second.startedAt} small /></div>}
      <Seg full label="It shows" value={tab} options={[{ value: 'words', label: 'Words' }, { value: 'timer', label: 'Timer' }, { value: 'message', label: 'Message' }, { value: 'lineup', label: 'Lineup' }, { value: 'stage', label: 'Stage' }]} onChange={v => { if (v === 'stage' && !ask('stage')) return; setTab(v); if (v === 'stage') put({ show: 'stage', title: 'Stage display', slide: { kind: 'clock' }, theme: plain }); if (v === 'words') onSecond(null) }} />
      {tab === 'words' && <p>The same as the projector, but never the camera.</p>}
      {tab === 'stage' && <p>For a TV facing the stage: the words now, what’s next, and the time. Messages sent to “Stage only” show here too.</p>}
      {tab === 'timer' && (
        <form className="second__row" onSubmit={e => { e.preventDefault(); if (minutes > 0) put({ show: 'timer', title: `${min} min timer`, slide: { kind: 'countdown', minutes, label: '', next: false }, theme: plain }) }}>
          <input className="field" inputMode="decimal" value={min} maxLength={5} onChange={e => setMin(e.target.value.replace(/[^\d.]/g, ''))} aria-label="Minutes" /><span>min</span>
          <button className="btn btn--primary btn--sm" disabled={!(minutes > 0)}>Start</button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => put({ show: 'timer', title: 'Clock', slide: { kind: 'clock' }, theme: plain })}>Clock</button>
        </form>
      )}
      {tab === 'message' && (
        <form className="second__row" onSubmit={e => { e.preventDefault(); if (text.trim()) put({ show: 'message', title: text.trim(), slide: { kind: 'text', text: text.trim() }, theme: plain }) }}>
          <input className="field" value={text} maxLength={300} onChange={e => setText(e.target.value)} placeholder="Type a message" aria-label="Message for the second computer" />
          <button className="btn btn--primary btn--sm" disabled={!text.trim()}>Show</button>
        </form>
      )}
      {tab === 'lineup' && (list.length ? <div className="second__list" role="group" aria-label="Lineup">{list.map(i => <button key={i.id} type="button" title={i.title} aria-pressed={now?.id === i.id} onClick={() => pick(i)}>{i.title}</button>)}</div> : <p>Add songs, pictures, videos or announcements to your lineup, then pick one here.</p>)}
      {tab === 'lineup' && now && now.slides.length > 1 && (
        <div className="second__row second__move">
          <button type="button" className="icon-btn" aria-label="Previous slide on the second computer" disabled={!fits(now.slides[at - 1])} onClick={() => pick(now, at - 1)}><Icon name="arrowLeft" size={16} /></button>
          <span>{at + 1} of {now.slides.length}</span>
          <button type="button" className="icon-btn" aria-label="Next slide on the second computer" disabled={!fits(now.slides[at + 1])} onClick={() => pick(now, at + 1)}><Icon name="arrowRight" size={16} /></button>
        </div>
      )}
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => openGuide('Wi-Fi')}>How to connect it</button>
    </>
  )
}
