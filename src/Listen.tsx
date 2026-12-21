// The Listen card (bottom left): a sound wave and the sentence being heard, nothing else.
import type { CSSProperties } from 'react'
import type { useListener } from './listening'

export function ListenPanel({ listener }: { listener: ReturnType<typeof useListener> }) {
  const { error, lines, level, ready, interim } = listener
  // One- and two-word scraps ("Okay.", "Bye!") are usually noise between sentences, so only the last real sentence shows.
  const last = [...lines].reverse().find(l => l.found || l.text.split(/\s+/).length > 2)
  return (
    <section className="listen" aria-label="AI is listening" aria-live="polite">
      {error ? <p className="listen__error">{error}</p>
        : !ready ? <span className="listen__spin" role="status" aria-label="Starting to listen" />
        : <>
            <span className="listen__meter" aria-hidden="true" style={{ '--lv': level } as CSSProperties}><i /><i /><i /><i /></span>
            {interim ? <p className="listen__line is-live">{tail(interim)}</p>
              : last && <p className="listen__line" key={last.id}>{tail(last.text)}{last.found && <span className="listen__found">{last.found}</span>}</p>}
          </>}
    </section>
  )
}

// A long sentence stays one short line: only its last words show.
const tail = (t: string) => { const w = t.split(/\s+/); return w.length > 12 ? `…${w.slice(-12).join(' ')}` : t }
