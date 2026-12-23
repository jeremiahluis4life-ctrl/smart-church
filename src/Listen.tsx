// What the AI hears, in the top bar beside its button so it never covers the lineup: a sound wave and the sentence being heard, nothing else.
import { useEffect, useRef } from 'react'
import type { useListener } from './listening'
import { Icon } from './icons'
import { Alert } from './ui'

export function ListenPanel({ listener, hidden, setHidden }: { listener: ReturnType<typeof useListener>; hidden: boolean; setHidden: (v: boolean) => void }) {
  const { error, lines, level, ready, interim, looking } = listener
  // The words being heard, in grey. A finished sentence only comes back (bright, with its tag) when it found a verse or song:
  // the cleaned-up text of a plain sentence is used in the background, never shown again.
  const last = lines.at(-1)
  // A find stays up 2.5 s, then gives way to new words (or fades after 7 s if none come).
  const age = last ? Date.now() - last.id : Infinity
  const find = last?.found && age < 7000 && (age < 2500 || !interim || interim === last.text) ? last : undefined
  return (
    <section className={`listen ${error ? 'is-error' : ''}`} aria-label="AI is listening" aria-live="polite">
      {error ? <Alert key={error} icon="mic" text={error} />
        : !ready ? <span className="listen__spin" role="status" aria-label="Starting to listen" />
        : <>
            {hidden ? null : find ? <p className="listen__line" key={find.id}>{tail(find.text)}<span className="listen__found">{find.found}</span></p>
              : (interim || looking) && <p className="listen__line is-live">{tail(interim)}{looking && <span className="listen__found">Still looking…</span>}</p>}
            {!hidden && (find || interim || looking) && <button type="button" className="listen__btn listen__hide" aria-label="Hide the words being heard" title="Hide the words" onClick={() => setHidden(true)}><Icon name="x" size={16} /></button>}
            <button type="button" className="listen__btn" aria-label={hidden ? 'Show the words being heard' : 'Hide the words being heard'} title={hidden ? 'Show the words' : 'Hide the words'} onClick={() => setHidden(!hidden)}>
              <Wave level={level} />
            </button>
          </>}
    </section>
  )
}

// The voice as thin flowing lines, faint ones behind the main one: flat in silence. Each sound starts in the middle and travels out to the ends, as loud as it was heard.
// Drawn on a canvas, so React isn't asked for every frame.
export function Wave({ level }: { level: number }) {
  const ref = useRef<HTMLCanvasElement>(null), now = useRef(level)
  now.current = level
  useEffect(() => {
    const c = ref.current!, ctx = c.getContext('2d')!, S = Math.max(2, devicePixelRatio), W = 40, H = 24
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced'
    c.width = W * S; c.height = H * S
    ctx.scale(S, S); ctx.lineCap = ctx.lineJoin = 'round';
    const heard = new Float32Array(W / 2 + 1) // loudness from the middle (now) to the end (a third of a second ago)
    let raf = 0, loud = 0, turn = 0, move = 0, last = performance.now()
    const draw = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000), to = now.current
      last = t
      loud += (to - loud) * (1 - Math.exp(-dt * (to > loud ? 30 : 12))) // up with the voice at once, down a little softer
      for (move += dt * 60; move >= 1; move--) { heard.copyWithin(1, 0); heard[0] = loud }
      if (!still) turn += dt * (2 + loud * 7)
      ctx.clearRect(0, 0, W, H)
      ctx.strokeStyle = getComputedStyle(c).color
      for (const [size, waves, speed, alpha, width] of [[-0.6, 0.24, 0.6, 0.35, 0.9], [0.65, 0.42, -0.8, 0.45, 0.9], [1, 0.33, 1, 1, 1.4]]) {
        ctx.globalAlpha = alpha; ctx.lineWidth = width
        ctx.beginPath()
        for (let x = 1; x < W; x += 0.5) {
          const d = Math.abs(x - W / 2), k = Math.floor(d), was = heard[k] + ((heard[k + 1] ?? 0) - heard[k]) * (d - k)
          ctx.lineTo(x, H / 2 + Math.sin(x * waves - turn * speed) * size * (0.8 + was * (H / 2 - 2.3)) * Math.cos((d / W) * Math.PI) ** 2)
        }
        ctx.stroke()
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} className="listen__wave" aria-hidden="true" />
}

// A long sentence stays one short line: only its last words show.
const tail = (t: string) => { const w = t.split(/\s+/); return w.length > 12 ? `…${w.slice(-12).join(' ')}` : t }
