// The Listen card (bottom left): a sound wave and the sentence being heard, nothing else.
import type { CSSProperties } from 'react'
import type { useListener } from './listening'

export function ListenPanel({ listener }: { listener: ReturnType<typeof useListener> }) {
  const { error, lines, level, ready, interim } = listener
  // The words being heard, in grey. A finished sentence only comes back (bright, with its tag) when it found a verse, song or quote:
  // the cleaned-up text of a plain sentence is used in the background, never shown again.
  const last = lines.at(-1)
  // A find stays up 2.5 s, then gives way to new words (or fades after 7 s if none come).
  const age = last ? Date.now() - last.id : Infinity
  const find = last?.found && age < 7000 && (age < 2500 || !interim || interim === last.text) ? last : undefined
  return (
    <section className="listen" aria-label="AI is listening" aria-live="polite">
      {error ? <p className="listen__error">{error}</p>
        : !ready ? <span className="listen__spin" role="status" aria-label="Starting to listen" />
        : <>
            <span className="listen__meter" aria-hidden="true" style={{ '--lv': level } as CSSProperties}><i /><i /><i /><i /></span>
            {find ? <p className="listen__line" key={find.id}>{tail(find.text)}<span className="listen__found">{find.found}</span></p>
              : interim && <p className="listen__line is-live">{tail(interim)}</p>}
          </>}
    </section>
  )
}

// A long sentence stays one short line: only its last words show.
const tail = (t: string) => { const w = t.split(/\s+/); return w.length > 12 ? `…${w.slice(-12).join(' ')}` : t }
