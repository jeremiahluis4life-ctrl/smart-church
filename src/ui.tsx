import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import type { TitleLayout, TitleLook, TitlePlace } from './data'
import { AnimatedText, BG_FX, Background as MotionBg, type Paid, TEXT_FX } from './motion'
import { ask, lookOf } from './plan'
import { Tag } from './Plans'
import { Icon, type IconName } from './icons'
import { bubble, useBubble } from './bubble'
import { useProgress } from './store'

/** Segmented control. Used everywhere instead of native selects and sliders. */
/** A heading whose explanation stays hidden behind a question mark, and floats beside it so nothing moves. */
export function Asked({ title, open, onOpen, children }: { title: ReactNode; open: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  const id = useId(), box = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (box.current!.matches(':popover-open') !== open) box.current!.togglePopover(open) }, [open])
  const place = () => {
    const r = btn.current!.getBoundingClientRect(), w = Math.min(320, innerWidth - 24), edge = btn.current!.closest('.panel')?.getBoundingClientRect().right ?? r.right, beside = edge + 14 + w + 12 <= innerWidth, top = beside ? Math.max(12, r.top - 14) : r.bottom + 10
    Object.assign(box.current!.style, { width: `${w}px`, left: `${beside ? edge + 14 : (innerWidth - w) / 2}px`, top: `${top}px`, maxHeight: `${innerHeight - top - 12}px` })
  }
  return (
    <div className="asked">
      <h3>{title}<button ref={btn} type="button" className="asked__btn" popoverTarget={id} aria-expanded={open} aria-label="Help" title="Help">?</button></h3>
      <div ref={box} id={id} popover="auto" className="asked__help" onBeforeToggle={e => { if (e.newState === 'open') place() }} onToggle={e => onOpen(e.newState === 'open')}>{children}</div>
    </div>
  )
}

export function Seg<T extends string | number>({ value, options, onChange, label, full }: {
  value: T
  options: readonly (T | { value: T; label: ReactNode })[]
  onChange: (v: T) => void
  label: string
  full?: boolean
}) {
  const box = useBubble<HTMLDivElement>()
  return (
    <div ref={box} className={`segmented has-pill ${full ? 'segmented--full' : ''}`} role="radiogroup" aria-label={label}>
      {options.map(o => {
        const v = typeof o === 'object' ? o.value : o
        const text = typeof o === 'object' ? o.label : String(o)
        return (
          <button key={String(v)} type="button" role="radio" aria-checked={v === value} className={v === value ? 'is-on' : ''} onClick={() => onChange(v)}>
            {text}
          </button>
        )
      })}
      <i className="bubble" aria-hidden="true" />
    </div>
  )
}

type Look = TitleLook & { layout: TitleLayout }
/** Effect, background and layout for a title, shared by the Titles tab and the slide editor. Thumbnails animate on hover. */
const PLACES = (['top', 'middle', 'bottom'] as const).flatMap(r => (['left', 'center', 'right'] as const).map(c => `${r}-${c}` as TitlePlace))
const TEXT_COLORS = ['#ffffff', '#ffe08a', '#ffb37a', '#7dd3c8', '#9cc8ff', '#111111']

/** A sample is only made while it is on or near the screen: all of them at once froze the page for seconds. */
function Sample({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null), [near, setNear] = useState(false)
  useEffect(() => {
    const eye = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: ref.current!.closest('.mpick'), rootMargin: '0px 120px' })
    eye.observe(ref.current!)
    return () => eye.disconnect()
  }, [])
  return <span ref={ref} className="mpick__thumb">{near && children}</span>
}

/** The text effect strip: real moving samples, so you see each effect before picking it. `none` adds a No effect tile. */
export function EffectPicker({ value, onChange, none, sample = 'He is risen' }: { value?: string; onChange: (id: string | undefined) => void; none?: boolean; sample?: string }) {
  return (
    <div className="mpick" role="radiogroup" aria-label="Text effect">
      {none && (
        <button type="button" role="radio" aria-checked={!value || value === 'none'} className="mpick__btn" onClick={() => onChange(undefined)}>
          <span className="mpick__thumb mpick__thumb--none">{sample}</span>
          <span className="mpick__name">No effect</span>
        </button>
      )}
      {TEXT_FX.map(p => (
        <button key={p.id} type="button" role="radio" aria-checked={p.id === value} className="mpick__btn" onClick={() => { const f = lookOf(p); if (!f || ask(f)) onChange(p.id) }}>
          {lookOf(p) && <Tag f={lookOf(p)!} />}
          <Sample><AnimatedText text={sample} fxId={p.id} size={10} loop /></Sample>
          <span className="mpick__name">{p.name}</span>
        </button>
      ))}
    </div>
  )
}

export function TitleStyle({ value, onChange }: { value: Look; onChange: (v: Look) => void }) {
  const strip = (label: string, items: { id: string; name: string; plan?: Paid }[], on: string | undefined, pick: (id: string) => void, thumb: (id: string) => ReactNode) => (
    <>
      <span className="label">{label}</span>
      <div className="mpick" role="radiogroup" aria-label={label}>
        {items.map(p => (
          <button key={p.id} type="button" role="radio" aria-checked={p.id === on} className="mpick__btn" onClick={() => { const f = lookOf(p); if (!f || ask(f)) pick(p.id) }}>
            {lookOf(p) && <Tag f={lookOf(p)!} />}
            <Sample>{thumb(p.id)}</Sample>
            <span className="mpick__name">{p.name}</span>
          </button>
        ))}
      </div>
    </>
  )
  return (
    <>
      <span className="label">Effect</span>
      <EffectPicker none value={value.fx} onChange={fx => onChange({ ...value, fx: fx ?? 'none' })} />
      {strip('Background', BG_FX, value.bgfx, bgfx => onChange({ ...value, bgfx }), id => <MotionBg bgId={id} />)}
      <span className="label">Layout</span>
      <Seg label="Layout" value={value.layout} onChange={layout => onChange({ ...value, layout })} options={[{ value: 'full', label: 'Full screen' }, { value: 'lower', label: 'Lower third' }]} />
      {value.layout === 'full' && <>
        <span className="label">Position</span>
        <div className="tplace" role="radiogroup" aria-label="Position">
          {PLACES.map(p => <button key={p} type="button" role="radio" aria-checked={(value.place ?? 'middle-center') === p} aria-label={p.replace('-', ' ')} onClick={() => onChange({ ...value, place: p })}><i /></button>)}
        </div>
      </>}
      <span className="label">Text size</span>
      <Seg label="Text size" value={value.scale ?? 1} onChange={scale => onChange({ ...value, scale })} options={[{ value: 0.7, label: 'Small' }, { value: 1, label: 'Medium' }, { value: 1.3, label: 'Large' }, { value: 1.6, label: 'Huge' }]} />
      <span className="label">Text colour</span>
      <div className="swatches">
        {TEXT_COLORS.map(c => <button key={c} type="button" className={`swatch ${(value.color ?? '#ffffff') === c ? 'is-on' : ''}`} style={{ background: c }} onClick={() => onChange({ ...value, color: c })} aria-label={`Text colour ${c}`} />)}
        <label className={`swatch swatch--custom ${TEXT_COLORS.includes(value.color ?? '#ffffff') ? '' : 'is-on'}`} style={TEXT_COLORS.includes(value.color ?? '#ffffff') ? undefined : { background: value.color }} title="Pick any colour">
          <input type="color" value={value.color ?? '#ffffff'} onChange={e => onChange({ ...value, color: e.target.value })} aria-label="Custom text colour" />
        </label>
      </div>
      <div className="inline-form"><Toggle label="Repeat the effect" checked={!!value.loop} onChange={loop => onChange({ ...value, loop })} /><span className="muted">Repeat the effect</span></div>
    </>
  )
}

/** Drag handle on a panel edge. Clamped so key panels never get too small; double-click resets; arrow keys nudge. */
export function Resizer({ value, min, max, onChange, onReset, side, label }: {
  value: number; min: number; max: number; onChange: (w: number) => void; onReset: () => void; side: 'left' | 'right'; label: string
}) {
  const start = useRef<{ x: number; w: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const clamp = (w: number) => Math.round(Math.min(max, Math.max(min, w)))
  return (
    <div role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
      className={`resizer resizer--${side} ${dragging ? 'is-dragging' : ''} ${value <= min || value >= max ? 'is-limit' : ''}`}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, w: value }; setDragging(true) }}
      onPointerMove={e => start.current && onChange(clamp(start.current.w + (e.clientX - start.current.x) * (side === 'left' ? -1 : 1)))}
      onPointerUp={() => { start.current = null; setDragging(false) }}
      onPointerCancel={() => { start.current = null; setDragging(false) }}
      onDoubleClick={onReset}
      onKeyDown={e => {
        const d = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0
        if (!d) return
        e.preventDefault()
        e.stopPropagation()
        onChange(clamp(value + (side === 'left' ? -d : d)))
      }}>
      <span className="resizer__line" />
      <span className="resizer__grip" />
      {dragging && <span className="resizer__tip">{value}px</span>}
    </div>
  )
}

/** On/off switch for yes/no settings. */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  const box = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = box.current!, on = () => +(el.getAttribute('aria-checked') === 'true')
    return bubble(el, el.firstElementChild as HTMLElement, { spots: () => [{ l: 3, w: 20 }, { l: 21, w: 20 }], on, pick: () => el.click() })
  }, [])
  return <button ref={box} type="button" role="switch" aria-checked={checked} aria-label={label} className={`toggle ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)}><span /></button>
}

/** Custom dropdown with keyboard support (↑ ↓ Enter Esc). `panel` shows something of its own in place of a list. */
export function Dropdown({ label, items = [], panel, align = 'left', wide }: {
  label: ReactNode
  panel?: { title: string; body: (close: () => void) => ReactNode }
  items?: ({ label: ReactNode; onSelect: () => void; active?: boolean; danger?: boolean } | 'divider')[]
  align?: 'left' | 'right'
  wide?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [focus, setFocus] = useState(0)
  const [pos, setPos] = useState<React.CSSProperties>({})
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLUListElement & HTMLDivElement>(null)
  const glow = useRef<HTMLLIElement>(null)

  // The menu lives on <body> so panel edges can't clip it; place it by the button and keep it inside the window.
  const place = useCallback(() => {
    if (!root.current || !menu.current) return
    const b = root.current.getBoundingClientRect()
    const minW = Math.max(b.width, wide ? 280 : 200)
    const w = Math.max(minW, menu.current.scrollWidth)
    const h = menu.current.offsetHeight
    const gap = 6, edge = 8
    if (panel) { // as tall as the window allows, so nothing is hidden below the edge; its list scrolls inside
      const width = Math.min(340, innerWidth - edge * 2)
      return setPos({ position: 'fixed', width, left: Math.min(Math.max(edge, align === 'right' ? b.right - width : b.left), innerWidth - width - edge), top: b.bottom + gap, maxHeight: innerHeight - b.bottom - gap - edge, transformOrigin: 'top' })
    }
    let left = align === 'right' ? b.right - w : b.left
    left = Math.min(Math.max(edge, left), innerWidth - w - edge)
    const below = b.bottom + gap + h <= innerHeight - edge || b.top < h + gap + edge
    setPos({ position: 'fixed', left, top: below ? b.bottom + gap : b.top - gap - h, minWidth: minW, maxWidth: innerWidth - edge * 2, maxHeight: Math.min(360, innerHeight - edge * 2), transformOrigin: below ? 'top' : 'bottom' })
  }, [align, wide, !!panel])
  useLayoutEffect(() => { if (open) place() }, [open, place])
  useEffect(() => {
    if (!open) return
    // Scrolling inside the menu is just scrolling; scrolling the page moves the menu with its button. Only a click outside closes it.
    const follow = (e: Event) => { if (!menu.current?.contains(e.target as Node)) place() }
    addEventListener('resize', place)
    addEventListener('scroll', follow, true)
    return () => { removeEventListener('resize', place); removeEventListener('scroll', follow, true) }
  }, [open, place])
  // One highlight glides from item to item. It starts on the current choice, without gliding there.
  useLayoutEffect(() => {
    const item = menu.current?.querySelector<HTMLElement>('.is-focus')?.parentElement, g = glow.current
    if (!g) return
    if (!open || !item) { g.style.height = ''; return }
    if (!g.style.height) { g.style.transition = 'none'; requestAnimationFrame(() => { g.style.transition = '' }) }
    g.style.height = `${item.offsetHeight}px`; g.style.transform = `translateY(${item.offsetTop}px)`
  }, [open, focus])
  const id = useId()
  const actions = items.filter(i => i !== 'divider')

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !root.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node) && setOpen(false)
    // The button that had focus can go away (a deleted row), so Escape is caught from anywhere, before the app's own shortcuts.
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !root.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) { e.stopPropagation(); setOpen(false) } }
    addEventListener('pointerdown', close); addEventListener('keydown', esc, true)
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', esc, true) }
  }, [open])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); if (panel) root.current?.querySelector('button')?.focus() }
    else if (panel) return
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) setOpen(true)
      setFocus(f => (f + (e.key === 'ArrowDown' ? 1 : actions.length - 1)) % actions.length)
    } else if (e.key === 'Enter' && open) {
      e.preventDefault()
      actions[focus]?.onSelect()
      setOpen(false)
    } else return
    e.stopPropagation()
  }

  let n = -1
  return (
    <div className="dropdown" ref={root} onKeyDown={onKey}>
      <button type="button" className="dropdown__btn" aria-haspopup={panel ? 'dialog' : 'menu'} aria-expanded={open} aria-controls={id} onClick={() => { setOpen(o => !o); setFocus(Math.max(0, actions.findIndex(a => a.active))) }}>
        <span className="dropdown__label">{label}</span> <Icon name="chevronDown" size={14} className="dropdown__chev" />
      </button>
      {createPortal(panel ? <div id={id} ref={menu} role="dialog" aria-label={panel.title} inert={!open} style={pos} onKeyDown={onKey} className={`dropdown__menu dropdown__menu--portal dropdown__menu--panel ${open ? 'is-open' : ''}`}>{open && panel.body(() => setOpen(false))}</div> : <ul id={id} ref={menu} role="menu" style={pos} onKeyDown={onKey} className={`dropdown__menu dropdown__menu--portal ${open ? 'is-open' : ''}`}>
        <li ref={glow} className="dropdown__glow" role="none" />
        {items.map((it, i) => {
          if (it === 'divider') return <li key={i} className="dropdown__div" role="separator" />
          n++
          const idx = n
          return (
            <li key={i} role="none" className="dropdown__item" style={{ '--i': Math.min(i, 8) } as React.CSSProperties}>
              <button type="button" role="menuitem" tabIndex={open ? 0 : -1} className={`${idx === focus ? 'is-focus' : ''} ${it.active ? 'is-active' : ''} ${it.danger ? 'is-danger' : ''}`}
                onMouseEnter={() => setFocus(idx)} onClick={() => { it.onSelect(); setOpen(false) }}>
                {it.label}{it.active && <Icon name="check" size={16} className="dropdown__tick" />}
              </button>
            </li>
          )
        })}
      </ul>, document.body)}
    </div>
  )
}

/** Pick one of many (themes, transitions…): a dropdown that shows the current choice. */
export function Select<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="select" aria-label={label}>
      <Dropdown label={options.find(o => o.value === value)?.label ?? label} items={options.map(o => ({ label: o.label, active: o.value === value, onSelect: () => onChange(o.value) }))} />
    </div>
  )
}

/** Full-height side sheet (settings, reports). Esc or the big × closes it. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [open, onClose])
  return (
    <div className={`sheet ${open ? 'is-open' : ''}`} aria-hidden={!open} inert={!open}>
      <div className="sheet__scrim" onClick={onClose} />
      <section className="sheet__panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet__head">
          <h2>{title}</h2>
          <button className="sheet__close" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </header>
        <div className="sheet__body">{children}</div>
      </section>
    </div>
  )
}

/** Every problem looks the same: what's wrong (first line), then what to do about it. */
export function Alert({ icon, text, onClose }: { icon: IconName; /** "Title\nWhat to do" */ text: string; onClose?: () => void }) {
  const [title, tip] = text.split('\n')
  return (
    <div className="alert" role="alert">
      <span className="alert__icon"><Icon name={icon} size={18} /></span>
      <div className="alert__text"><strong>{title}</strong>{tip && <p>{tip}</p>}</div>
      {onClose && <button className="alert__close" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>}
    </div>
  )
}

export type Toast = { msg: string; action?: { label: string; run: () => void } }
export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<number>(undefined)
  const notify = useMemo(() => (msg: string, action?: Toast['action']) => {
    setToast({ msg, action })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), action ? 8000 : 2600)
  }, [])
  const view = (
    <div className={`toast ${toast ? 'is-in' : ''}`} role="status" aria-live="polite">
      <span>{toast?.msg}</span>
      {toast?.action && <button onClick={() => { toast.action!.run(); setToast(null) }}>{toast.action.label}</button>}
    </div>
  )
  return [notify, view] as const
}

/** Every progress bar: a tube with liquid moving in it. `p` is 0 to 1; NaN while nobody knows how long it takes. */
export const Liquid = ({ p }: { p: number }) => <span className={`liquid ${isNaN(p) ? 'is-moving' : p > 0 ? '' : 'is-empty'}`} aria-hidden="true"><i style={{ '--p': isNaN(p) ? 0.3 : Math.min(1, p) } as React.CSSProperties} /></span>

/** Slim bar under the top bar + label, for any long-running job. */
export function ProgressBar() {
  const p = useProgress()
  return (
    <div className={`progress ${p ? 'is-on' : ''}`} role="progressbar" aria-label={p?.label} aria-valuenow={p && !isNaN(p.value) ? Math.round(p.value * 100) : undefined} aria-valuemin={0} aria-valuemax={100}>
      {p && <Liquid p={p.value} />}
      {p && <span className="progress__label">{p.label}{!isNaN(p.value) && p.value < 1 ? ` · ${Math.round(p.value * 100)}%` : ''}</span>}
    </div>
  )
}

/** Startup splash: shows real progress (fonts, library, media) and fades out. */
export function Preloader({ steps }: { steps: boolean[] }) {
  const done = steps.filter(Boolean).length
  const ready = done === steps.length
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => setGone(true), 500)
    return () => clearTimeout(t)
  }, [ready])
  if (gone) return null
  return (
    <div className={`preloader ${ready ? 'is-done' : ''}`} aria-hidden={ready}>
      <div className="preloader__mark">SMΛT Church</div>
      <div className="preloader__track"><Liquid p={(done + 0.4) / (steps.length + 0.4)} /></div>
    </div>
  )
}

/** Puts a small panel under its button, kept inside the window. */
export const under = (btn: HTMLElement | null, box: HTMLElement, width = 300) => {
  const r = btn?.getBoundingClientRect() ?? new DOMRect(), w = Math.min(width, innerWidth - 24)
  Object.assign(box.style, { width: `${w}px`, left: `${Math.max(12, Math.min(innerWidth - w - 12, r.right - w))}px`, top: `${r.bottom + 8}px`, maxHeight: `${innerHeight - r.bottom - 20}px` })
}
