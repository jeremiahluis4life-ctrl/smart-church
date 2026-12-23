import { useEffect, useRef, useState } from 'react'
import { gradients, lyricsToSlides, motions, uid, type Background, type ServiceItem, type Slide, type Song, type Theme } from './data'
import { BgLayer, Motion, Screen } from './Screen'
import { BG_FX } from './motion'
import { ask, lookOf } from './plan'
import type { MediaInfo } from './store'
import { Dropdown, EffectPicker, Seg, Toggle } from './ui'
import { Icon } from './icons'

export function SongEditor({ song, onDone }: { song: Song; onDone: (s?: Song) => void }) {
  const [d, setD] = useState(song)
  const slides = lyricsToSlides(d.lyrics, { lines: d.lines, arrangement: d.arrangement })
  const set = (p: Partial<Song>) => setD(prev => ({ ...prev, ...p }))
  return (
    <div className="style-ed">
      <header className="ed-bar">
        <input className="ed-bar__name" value={d.title} onChange={e => set({ title: e.target.value })} aria-label="Song title" placeholder="Song title" />
        <span className="ed-bar__count">{slides.length} slide{slides.length === 1 ? '' : 's'}</span>
        <button className="btn btn--ghost btn--sm" onClick={() => onDone()}>Cancel</button>
        <button className="btn btn--primary btn--sm" disabled={!d.title.trim() || !slides.length} onClick={() => onDone(d)}>Save</button>
      </header>
      <div className="editor__meta">
        <input className="field" value={d.author} onChange={e => set({ author: e.target.value })} placeholder="Author" aria-label="Author" />
        <input className="field" value={d.copyright ?? ''} onChange={e => set({ copyright: e.target.value })} placeholder="Copyright" aria-label="Copyright" />
        <input className="field" value={d.ccli ?? ''} onChange={e => set({ ccli: e.target.value.replace(/\D/g, '') })} placeholder="CCLI song #" aria-label="CCLI song number" inputMode="numeric" />
      </div>
      <div className="editor__row">
        <input className="field" value={d.arrangement ?? ''} onChange={e => set({ arrangement: e.target.value })} placeholder="Order, e.g. V1 C V2 C B C (blank = as written)" aria-label="Song order" />
        <Seg label="Lines per slide" value={d.lines ?? 0} onChange={lines => set({ lines })} options={[{ value: 0, label: 'Stanza' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 4, label: '4' }]} />
      </div>
      <textarea className="field field--area text-ed__area" value={d.lyrics} onChange={e => set({ lyrics: e.target.value })} aria-label="Lyrics" />
      <p className="muted text-ed__hint">Leave an empty line to start a new slide. Put a label like [Chorus] on its own line to name a section.</p>
    </div>
  )
}

export function TextEditor({ title, source, onDone }: { title: string; source: string; onDone: (r?: { title: string; source: string }) => void }) {
  const [t, setT] = useState(title)
  const [s, setS] = useState(source)
  const count = s.split(/\n\s*\n/).filter(b => b.trim()).length
  return (
    <div className="style-ed">
      <header className="ed-bar">
        <input className="ed-bar__name" value={t} onChange={e => setT(e.target.value)} aria-label="Title" placeholder="Title" />
        <span className="ed-bar__count">{count} slide{count === 1 ? '' : 's'}</span>
        <button className="btn btn--ghost btn--sm" onClick={() => onDone()}>Cancel</button>
        <button className="btn btn--primary btn--sm" disabled={!t.trim() || !count} onClick={() => onDone({ title: t, source: s })}>Save</button>
      </header>
      <textarea className="field field--area text-ed__area" value={s} onChange={e => setS(e.target.value)} aria-label="Slide text" placeholder={'Type your first slide here.\n\nLeave an empty line to start a new slide.'} autoFocus />
      <p className="muted text-ed__hint">Leave an empty line between blocks of text to split them into separate slides.</p>
    </div>
  )
}

const colors = ['#ffffff', '#fff6e0', '#e6f2ff', '#1d1a14', '#ffd166']

/** Matches the .size-* rules in index.css, so the slider starts where the old S/M/L/XL setting was. */
const SIZE_CQW = { s: 3.6, m: 4.6, l: 5.6, xl: 6.8 } as const

export function ThemeEditor({ themes, themeId, item, usedBy, startNew, mediaList, defaultFor, isDefault, onSave, onSaveSlide, onDelete, onClose }: {
  /** Saves edited words on the previewed slide. */
  onSaveSlide: (index: number, slide: Slide) => void
  themes: Theme[]
  /** How many items in this service use the style being edited. */
  usedBy: number
  themeId: string
  item: ServiceItem
  startNew?: boolean
  mediaList: MediaInfo[]
  /** e.g. "hymns": offers to save this look as the style new ones get. */
  defaultFor?: string
  /** This style is already what new ones of this kind get. */
  isDefault?: boolean
  onSave: (t: Theme, keepItemBg: boolean, asDefault?: boolean) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [t, setT] = useState(() => {
    const base = themes.find(x => x.id === themeId) ?? themes[0]
    return startNew ? { ...base, id: uid(), name: 'New style' } : base
  })
  // An item can carry its own background (picked in the Backgrounds tab); it wins over the style's.
  const [keepItemBg, setKeepItemBg] = useState(!!item.bg)
  const [asDefault, setAsDefault] = useState(false)
  const [tab, setTab] = useState<'text' | 'bg' | 'fx'>('text')
  const set = (p: Partial<Theme>) => setT(prev => ({ ...prev, ...p }))
  const preview = useRef<HTMLDivElement>(null), [plays, setPlays] = useState(0)
  useEffect(() => { // every click plays the effect from the start, also on the one already picked
    if (plays) for (const a of preview.current?.querySelector('.screen__text')?.getAnimations({ subtree: true }) ?? []) { a.currentTime = 0; a.play() }
  }, [plays])
  const isNew = !themes.some(x => x.id === t.id)
  const users = themes.length > 1 && !isNew
  const images = mediaList.filter(m => /^(image|video)/.test(m.type) && m.tag !== 'pdf' && m.tag !== 'logo')
  // Preview this item's own slide: words, or a picture/video with its words on top.
  const first = item.slides.find(s => (s.kind === 'text' || s.kind === 'media') && s.text?.trim()) ?? item.slides.find(s => s.kind === 'media' || s.kind === 'countdown')
  // The words on the previewed slide can be edited right here, next to the look.
  const firstIndex = first ? item.slides.indexOf(first) : -1
  const wordsOf = (s?: Slide) => (s?.kind === 'countdown' ? s.label : s?.kind === 'text' || s?.kind === 'media' ? s.text ?? '' : '')
  const [words, setWords] = useState(() => wordsOf(first))
  const withWords = (s: Slide): Slide => (s.kind === 'countdown' ? { ...s, label: words } : s.kind === 'text' || s.kind === 'media' ? { ...s, text: words } : s)
  const sample = first ? withWords(first) : { kind: 'text' as const, text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!' }
  const save = (theme: Theme) => {
    if (first && words !== wordsOf(first) && (first.kind !== 'text' || words.trim())) onSaveSlide(firstIndex, withWords(first))
    onSave(theme, keepItemBg, asDefault)
  }
  const pickBg = (bg: Background) => { set({ bg }); setKeepItemBg(false) }
  const isBg = (bg: Background) => !keepItemBg && JSON.stringify(bg) === JSON.stringify(t.bg)

  return (
    <div className="style-ed">
      <header className="ed-bar">
        <span className="ed-bar__count">Style</span>
        <input className="ed-bar__name" value={t.name} onChange={e => set({ name: e.target.value })} aria-label="Style name" placeholder="Style name" />
        {(!isNew || (users && themes.length > 1)) && (
          <Dropdown align="right" label={<><Icon name="more" size={16} /><span className="sr-only">More style actions</span></>} items={[
            // The name field above is the preset's name: rename it there, then save. The style being edited stays as it was.
            ...(!isNew ? [{ label: 'Save as a new preset', onSelect: () => {
              const was = themes.find(x => x.id === t.id)?.name, name = t.name.trim() || was || 'Preset'
              save({ ...t, id: uid(), name: name === was ? `${name} copy` : name })
            } }] : []),
            ...(users && themes.length > 1 ? [{ label: 'Delete this style', danger: true, onSelect: () => onDelete(t.id) }] : []),
          ]} />
        )}
        <button className="btn btn--ghost btn--sm" onClick={onClose}>Cancel</button>
      </header>

      <div className="style-ed__body">
        <div className="style-ed__side">
          <div className="style-ed__preview proj" ref={preview}><Screen slide={sample} theme={t} bg={keepItemBg ? item.bg : undefined} /></div>
        </div>

        <div className="style-ed__list">
          <div className="style-ed__tabs"><Seg full label="What to change" value={tab} onChange={setTab} options={[{ value: 'text', label: 'Text' }, { value: 'bg', label: 'Background' }, { value: 'fx', label: 'Animation' }]} /></div>
          <div className="style-ed__tab" key={tab}>
          {tab === 'text' && <>
          {first && (
            <label className="style-ed__words">
              <span className="label">{first.kind === 'countdown' ? 'Words above the timer' : `Text on slide ${firstIndex + 1}`}</span>
              <textarea className="field field--area" value={words} onChange={e => setWords(e.target.value)} rows={first.kind === 'countdown' ? 1 : 3} aria-label="Slide text" />
            </label>
          )}
          <div className="set-list">
            <Field label="Colour">
              <div className="swatches">
                {colors.map(c => <button key={c} className={`swatch ${t.color === c ? 'is-on' : ''}`} style={{ background: c }} onClick={() => set({ color: c })} aria-label={`Text colour ${c}`} />)}
                <label className={`swatch swatch--custom ${colors.includes(t.color) ? '' : 'is-on'}`} style={colors.includes(t.color) ? undefined : { background: t.color }} title="Pick any colour">
                  <input type="color" value={t.color} onChange={e => set({ color: e.target.value })} aria-label="Custom text colour" />
                </label>
              </div>
            </Field>
            <Field label="Font"><Seg label="Font" value={t.font} onChange={font => set({ font })} options={[{ value: 'sans', label: <span className="face-sans">Modern</span> }, { value: 'serif', label: <span className="face-serif">Classic</span> }]} /></Field>
            <Field label="Size">
              <div className="size-slider">
                <span aria-hidden="true" className="size-slider__a size-slider__a--s">A</span>
                <input type="range" min={2.4} max={10} step={0.1} value={t.textSize ?? SIZE_CQW[t.size]} onChange={e => set({ textSize: Number(e.target.value) })} aria-label="Text size" aria-valuetext={`${Math.round(((t.textSize ?? SIZE_CQW[t.size]) / SIZE_CQW.m) * 100)}%`} />
                <span aria-hidden="true" className="size-slider__a">A</span>
                <output className="size-slider__val">{Math.round(((t.textSize ?? SIZE_CQW[t.size]) / SIZE_CQW.m) * 100)}%</output>
              </div>
            </Field>
            <Field label="Position"><Seg label="Position" value={t.position} onChange={position => set({ position })} options={[{ value: 'top', label: 'Top' }, { value: 'middle', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }, { value: 'lower', label: 'Lower third' }]} /></Field>
            <Field label="Align"><Seg label="Align" value={t.align} onChange={align => set({ align })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }]} /></Field>
            <Field label="Stand out">
              <div className="chips">
                <button className={`chip ${t.shadow ? 'is-on' : ''}`} aria-pressed={t.shadow} onClick={() => set({ shadow: !t.shadow })}><span className="fx-shadow">Shadow</span></button>
                <button className={`chip ${t.outline ? 'is-on' : ''}`} aria-pressed={t.outline} onClick={() => set({ outline: !t.outline })}><span className="fx-outline">Outline</span></button>
              </div>
            </Field>
          </div>
          </>}
          {tab === 'bg' && <>
          <div className="set-list">
            {keepItemBg && item.bg && (
              <div className="style-note">
                <span>This item uses its own background from the Backgrounds tab.</span>
                <button className="btn btn--ghost btn--sm" onClick={() => setKeepItemBg(false)}>Use style background</button>
              </div>
            )}
            <div>
              <span className="label">Moving</span>
              <div className="tiles tiles--small">
                {motions.map(m => <button key={m.id} className={`tile ${isBg({ type: 'motion', id: m.id }) ? 'is-on' : ''}`} onClick={() => pickBg({ type: 'motion', id: m.id })} aria-label={m.name} title={m.name}><Motion id={m.id} paused /></button>)}
                {BG_FX.map(b => <button key={b.id} className={`tile ${isBg({ type: 'fx', id: b.id }) ? 'is-on' : ''}`} onClick={() => { const f = lookOf(b); if (!f || ask(f)) pickBg({ type: 'fx', id: b.id }) }} aria-label={b.name} title={b.name}><BgLayer bg={{ type: 'fx', id: b.id }} small /></button>)}
              </div>
            </div>
            <div>
              <span className="label">Colours</span>
              <div className="tiles tiles--small">
                {gradients.map(g => <button key={g} className={`tile ${isBg({ type: 'css', value: g }) ? 'is-on' : ''}`} style={{ background: g }} onClick={() => pickBg({ type: 'css', value: g })} aria-label="Colour background" />)}
              </div>
            </div>
            {!!images.length && <div>
              <span className="label">Your pictures and videos</span>
              <div className="tiles tiles--small">
                {images.map(m => <button key={m.id} className={`tile ${isBg({ type: 'media', mediaId: m.id, mediaType: m.type }) ? 'is-on' : ''}`} onClick={() => pickBg({ type: 'media', mediaId: m.id, mediaType: m.type })} title={m.name} aria-label={m.name}><MediaThumb m={m} /></button>)}
              </div>
            </div>}
            <Field label="Darken"><Seg label="Darken" value={t.dim} onChange={dim => set({ dim })} options={[{ value: 0, label: 'Off' }, { value: 0.25, label: 'Low' }, { value: 0.45, label: 'Med' }, { value: 0.65, label: 'High' }]} /></Field>
            <Field label="Blur"><Seg label="Blur" value={t.blur} onChange={blur => set({ blur })} options={[{ value: 0, label: 'Off' }, { value: 4, label: 'Low' }, { value: 10, label: 'Med' }, { value: 20, label: 'High' }]} /></Field>
          </div>
          </>}
          {tab === 'fx' && <>
          <p className="muted style-ed__hint">How the words arrive when a slide comes on screen. Pick one to see it on the preview.</p>
          <EffectPicker none value={t.fx} onChange={fx => { set({ fx }); setPlays(n => n + 1) }} sample="Amazing grace" />
          <div className="set-list">
            <Field label="Repeat">
              <fieldset className="fs-plain" disabled={!t.fx}><Seg label="Repeat" value={t.fxLoop ? 'repeat' : 'once'} onChange={v => set({ fxLoop: v === 'repeat' })} options={[{ value: 'once', label: 'Play once' }, { value: 'repeat', label: 'Repeat' }]} /></fieldset>
            </Field>
            {!t.fx && <p className="muted style-ed__hint">Pick an effect above to repeat it.</p>}
          </div>
          </>}
          </div>
        </div>
      </div>
      <footer className="style-ed__foot">
        {/* One Save: this switch decides whether new items of this kind also get the style. */}
        {defaultFor && (() => {
          // Already the default: the switch stays visible, on and locked, so the choice is always in the same place.
          const locked = !!isDefault && t.id === themeId
          return (
            <label className={`style-ed__default ${locked ? 'is-locked' : ''}`} title={locked ? `This is already the style new ${defaultFor} get` : undefined}>
              <fieldset className="fs-plain" disabled={locked}><Toggle checked={locked || asDefault} onChange={setAsDefault} label={`Use for new ${defaultFor}`} /></fieldset>
              <span>Use for new {defaultFor}</span>
            </label>
          )
        })()}
        {!isNew && usedBy > 1 ? (
          <>
            <button className="btn btn--ghost btn--sm" onClick={() => save({ ...t, id: uid(), name: `${item.title} style` })} disabled={!t.name.trim()} title={`Make a copy just for “${item.title}”`}>Save for this item</button>
            <button className="btn btn--primary btn--sm" onClick={() => save(t)} disabled={!t.name.trim()}>Save for all {usedBy}</button>
          </>
        ) : (
          <button className="btn btn--primary btn--sm" onClick={() => save(t)} disabled={!t.name.trim()}>Save</button>
        )}
      </footer>
    </div>
  )
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="fieldset"><span className="label">{label}</span>{children}</div>
)

function MediaThumb({ m }: { m: MediaInfo }) {
  // Lazy: Screen's BgLayer already handles object URLs and video
  return <Screen slide={null} theme={{ id: '', name: '', font: 'sans', size: 'm', position: 'middle', align: 'center', shadow: false, outline: false, dim: 0, blur: 0, color: '#fff', bg: { type: 'media', mediaId: m.id, mediaType: m.type } }} small />
}
