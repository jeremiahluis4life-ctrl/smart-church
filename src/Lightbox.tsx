import { useEffect, useState, type ComponentProps } from 'react'
import { isScriptureLabel, TITLE_MAX, type ServiceItem, type Slide, type Theme, type Transition } from './data'
import { Icon } from './icons'
import { Screen } from './Screen'
import { TitleStyle } from './ui'

/** Big view of one slide. Browse with ← →, send it live, or edit its text right here. */
export function Lightbox({ item, theme, index, liveIndex, live, startedAt, transition, startEditing, onIndex, onClose, onGoLive, onSave, onStyle }: {
  /** What sits on top of the live slide on the projector (corner timer, messages, logo, black/clear), shown when this is the live slide. */
  live?: Partial<ComponentProps<typeof Screen>>
  item: ServiceItem
  theme: Theme
  index: number
  liveIndex: number
  /** When the live slide went live, so a live countdown keeps counting here too. */
  startedAt?: number
  transition: Transition
  startEditing?: boolean
  onIndex: (i: number) => void
  onClose: () => void
  onGoLive: (i: number) => void
  onSave: (i: number, slide: Slide) => void
  /** Open the style editor (font, size, colour, position) for this item. */
  onStyle: () => void
}) {
  const slide = item.slides[index]
  const [editing, setEditing] = useState(!!startEditing)
  const [draft, setDraft] = useState(slide)
  const [stamp, setStamp] = useState(() => Date.now()) // when a title not on air last replayed here
  useEffect(() => setDraft(item.slides[index]), [index, item.slides])

  // Pictures and videos take text on top, edited the same way as any slide.
  const canEdit = slide?.kind === 'text' || slide?.kind === 'title' || slide?.kind === 'countdown' || slide?.kind === 'clock' || (slide?.kind === 'media' && /^(image|video)/.test(slide.type))
  const isText = draft.kind === 'text'
  const isTitle = slide?.kind === 'title'
  const shown = editing ? draft : slide
  // A countdown's words are the line above the timer, e.g. "Service begins in".
  const words = draft.kind === 'countdown' || draft.kind === 'clock' ? draft.label ?? '' : draft.kind === 'text' || draft.kind === 'media' ? draft.text ?? '' : ''
  const setWords = (v: string) => setDraft(draft.kind === 'countdown' ? { ...draft, label: v } : draft.kind === 'clock' ? { ...draft, label: v || undefined } : draft.kind === 'text' || draft.kind === 'media' ? { ...draft, text: v } : draft)
  const count = item.slides.length
  const go = (d: number) => !editing && onIndex(Math.min(count - 1, Math.max(0, index + d)))

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea')) return e.key === 'Escape' && (setDraft(slide), setEditing(false)) // Escape drops the unsaved draft
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go(1)
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go(-1)
      else if (e.key === 'Enter' && !editing) onGoLive(index) // while editing, Enter belongs to the focused button
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    addEventListener('keydown', k, true) // capture: the main window's slide keys must not fire underneath
    return () => removeEventListener('keydown', k, true)
  })

  if (!slide) return null
  const label = slide.kind === 'text' && slide.label && !isScriptureLabel(slide.label) ? slide.label : ''

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`${item.title}, slide ${index + 1}`}>
      <div className="lightbox__scrim" onClick={onClose} />
      <header className="lightbox__head">
        <div>
          <strong>{item.title}</strong>
          <span className="muted"> · Slide {index + 1} of {count}{label ? ` · ${label}` : ''}{index === liveIndex ? ' · ' : ''}</span>
          {index === liveIndex && <span className="lightbox__live">Live</span>}
        </div>
        <button className="lightbox__close" onClick={onClose} aria-label="Close"><Icon name="x" size={20} /></button>
      </header>

      <div className={`lightbox__stage ${editing ? 'is-editing' : ''}`}>
        <button className="lightbox__nav" onClick={() => go(-1)} disabled={editing || index === 0} aria-label="Previous slide"><Icon name="chevronLeft" size={28} /></button>
        <div className="lightbox__screen">
          <Screen slide={editing ? draft : slide} theme={theme} bg={item.bg} transition={editing ? 'cut' : transition} startedAt={index === liveIndex ? startedAt : shown?.kind === 'title' ? stamp : undefined} {...(index === liveIndex && !editing ? live : undefined)} />
        </div>
        <button className="lightbox__nav" onClick={() => go(1)} disabled={editing || index === count - 1} aria-label="Next slide"><Icon name="chevronRight" size={28} /></button>

        {editing && (draft.kind === 'text' || draft.kind === 'media' || draft.kind === 'countdown' || draft.kind === 'clock' || draft.kind === 'title') && (
          <aside className="lightbox__editor">
            {draft.kind === 'title' ? (
              <>
                <span className="label">Announcement</span>
                <input className="field" autoFocus maxLength={TITLE_MAX} value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} aria-label="Announcement text" placeholder="Opening Prayer"
                  onKeyDown={e => { if (e.key === 'Enter' && draft.text.trim()) { onSave(index, { ...draft, text: draft.text.trim() }); setEditing(false) } }} />
                <TitleStyle value={draft} onChange={v => { setDraft({ ...draft, ...v }); setStamp(Date.now()) }} />
                <button className="btn btn--ghost" onClick={() => setStamp(Date.now())}><Icon name="replay" size={14} /> Replay</button>
              </>
            ) : (
              <>
                <span className="label">Slide text</span>
                <textarea className="field field--area" autoFocus value={words} onChange={e => setWords(e.target.value)} aria-label="Slide text" placeholder={isText ? 'Type your text here' : draft.kind === 'countdown' ? 'Words above the timer, e.g. Service begins in' : draft.kind === 'clock' ? 'Words above the time, e.g. Welcome' : 'Type words to show on top of this picture'} />
                {draft.kind === 'text' && <>
                  <span className="label">Label</span>
                  <input className="field" value={draft.label ?? ''} onChange={e => setDraft({ ...draft, label: e.target.value || undefined })} placeholder="e.g. Chorus" aria-label="Slide label" />
                </>}
                <span className="label">Look</span>
                <button className="btn btn--ghost lightbox__style" onClick={() => { if (draft !== slide && (!isText || draft.text?.trim())) onSave(index, draft); onStyle() }}>
                  <Icon name="text" size={14} /> Text style <span className="muted">· font, size, colour, position</span>
                </button>
                {item.kind === 'song' && <p className="muted">Saves into the song, so it stays changed every time you use it.</p>}
              </>
            )}
            <div className="lightbox__editor-foot">
              <button className="btn btn--ghost" onClick={() => { setDraft(slide); setEditing(false) }}>Cancel</button>
              <button className="btn btn--primary" disabled={(draft.kind === 'text' || draft.kind === 'title') && !draft.text.trim()} onClick={() => { onSave(index, draft.kind === 'media' && !draft.text?.trim() ? { ...draft, text: undefined } : draft.kind === 'title' ? { ...draft, text: draft.text.trim() } : draft); setEditing(false) }}>{draft.kind === 'title' ? 'Save announcement' : 'Save slide'}</button>
            </div>
          </aside>
        )}
      </div>

      {!editing && (
        <footer className="lightbox__foot">
          <div className="lightbox__dots" role="tablist" aria-label="Slides">
            {item.slides.map((_, i) => (
              <button key={i} role="tab" aria-selected={i === index} aria-label={`Slide ${i + 1}`} className={`${i === index ? 'is-on' : ''} ${i === liveIndex ? 'is-live' : ''}`} onClick={() => onIndex(i)} />
            ))}
          </div>
          <div className="lightbox__actions">
            {canEdit && !isTitle && <button className="btn btn--ghost" onClick={onStyle}><Icon name="text" size={14} /> Text style</button>}
            {canEdit && <button className="btn btn--ghost" onClick={() => setEditing(true)}><Icon name="pencil" /> {isTitle ? 'Edit announcement' : 'Edit slide'}</button>}
            <button className="btn btn--live" onClick={() => onGoLive(index)}><Icon name="play" size={14} /> Go live</button>
          </div>
        </footer>
      )}
    </div>
  )
}
