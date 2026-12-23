import { type CSSProperties, useEffect, useRef } from 'react'
import { draw } from './shaders'
import './motion.css'

// Config-driven presets: each text effect is a split unit plus the "from" state it animates out of.
type Unit = 'char' | 'word' | 'line' | 'whole'
/** The paid plan a look belongs to; none means everyone has it. */
export type Paid = 'premium' | 'pro'
/** `css` stays on the piece all the time; `pace`: seconds between pieces when the effect is meant to be read slowly; `dur`: seconds for one piece. */
type TextFx = { id: string; name: string; cat: string; unit: Unit; from: string; ease?: string; extra?: string; steps?: boolean; dir?: boolean; css?: CSSProperties; pace?: number; dur?: number; plan?: Paid }
export const TEXT_FX: TextFx[] = [
  { id: 'word', name: 'Word by word', cat: 'Entrance', unit: 'word', from: 'opacity:0;transform:translateY(.35em)' },
  { id: 'char', name: 'Character stagger', cat: 'Entrance', unit: 'char', from: 'opacity:0;transform:translateY(.6em)' },
  { id: 'line', name: 'Line by line', cat: 'Entrance', unit: 'line', from: 'opacity:0;transform:translateY(110%)' },
  { id: 'split', name: 'Split text', cat: 'Entrance', unit: 'char', from: 'opacity:0;transform:translate(calc(var(--r)*1.6em),calc(var(--q)*1.4em)) rotate(calc(var(--r)*40deg))' },
  { id: 'blur', name: 'Blur to focus', cat: 'Entrance', unit: 'whole', from: 'opacity:0;filter:blur(.35em);transform:scale(1.06)' },
  { id: 'type', name: 'Typewriter', cat: 'Entrance', unit: 'char', from: 'opacity:0', steps: true },
  { id: 'pop', name: 'Scale pop-in', cat: 'Entrance', unit: 'word', from: 'opacity:0;transform:scale(.2)', ease: 'cubic-bezier(.34,1.56,.64,1)' },
  { id: 'rise', name: 'Slide-up stagger', cat: 'Entrance', unit: 'word', from: 'opacity:0;transform:translateY(1.2em)' },
  { id: 'left', name: 'Slide from left', cat: 'Entrance', unit: 'whole', from: 'opacity:0;transform:translateX(calc(var(--d)*-40%))', dir: true },
  { id: 'right', name: 'Slide from right', cat: 'Entrance', unit: 'whole', from: 'opacity:0;transform:translateX(calc(var(--d)*40%))', dir: true },
  { id: 'flip', name: '3D flip reveal', cat: 'Entrance', unit: 'char', from: 'opacity:0;transform:perspective(400px) rotateX(-95deg)' },
  { id: 'mask', name: 'Mask reveal', cat: 'Entrance', unit: 'whole', from: 'clip-path:inset(0 100% 0 0)' },
  { id: 'elastic', name: 'Elastic bounce', cat: 'Advanced', unit: 'word', from: 'opacity:0;transform:scale(.4) translateY(.4em)', ease: 'linear(0,.6 12%,1.12 24%,.95 38%,1.03 52%,.99 70%,1)' },
  { id: 'wave', name: 'Wave text', cat: 'Advanced', unit: 'char', from: 'opacity:0;transform:translateY(.5em)', extra: 'wave' },
  { id: 'circle', name: 'Circular reveal', cat: 'Advanced', unit: 'char', from: 'opacity:0;transform:rotate(calc(var(--r)*180deg)) translateY(-1.6em) rotate(calc(var(--r)*-180deg))' },
  { id: 'track', name: 'Tracking expansion', cat: 'Advanced', unit: 'whole', from: 'opacity:0;letter-spacing:-.45em' },
  { id: 'glitch', name: 'Glitch reveal', cat: 'Advanced', unit: 'char', from: 'opacity:0;transform:translateX(calc(var(--r)*.4em)) skewX(calc(var(--q)*30deg));color:#00f0ff', steps: true },
  { id: 'merge', name: 'Split and merge', cat: 'Advanced', unit: 'word', from: 'opacity:0;transform:translateX(calc(var(--s)*3em))' },
  { id: 'kinetic', name: 'Kinetic type', cat: 'Advanced', unit: 'word', from: 'opacity:0;transform:scale(2.4) rotate(calc(var(--s)*10deg))', ease: 'cubic-bezier(.2,1.4,.4,1)', extra: 'kinetic' },
  { id: 'float', name: 'Floating text', cat: 'Advanced', unit: 'word', from: 'opacity:0;transform:translate(calc(var(--r)*.6em),1.4em) rotate(calc(var(--r)*8deg))', ease: 'cubic-bezier(.22,.8,.3,1)', extra: 'float' },
  { id: 'read', name: 'Read along', cat: 'Premium', unit: 'word', from: 'opacity:.16', pace: 0.26, dur: 0.6, plan: 'premium' },
  { id: 'soft', name: 'Soft focus', cat: 'Premium', unit: 'char', from: 'opacity:0;filter:blur(.26em);transform:scale(1.35)', dur: 1.3, plan: 'premium' },
  { id: 'curtain', name: 'Curtain rise', cat: 'Premium', unit: 'line', from: 'transform:translateY(125%) rotate(7deg)', css: { transformOrigin: '0 100%' }, dur: 1.2, plan: 'premium' },
  { id: 'unfold', name: 'Unfold', cat: 'Premium', unit: 'word', from: 'opacity:0;transform:perspective(4em) rotateX(92deg)', css: { transformOrigin: '50% 0' }, dur: 1.2, plan: 'premium' },
  { id: 'open', name: 'Open from the middle', cat: 'Premium', unit: 'char', from: 'opacity:0;transform:translateX(calc(var(--c)*-.42em)) scaleX(.6)', dur: 1.3, pace: 0, plan: 'premium' },
  { id: 'gold', name: 'Gold', cat: 'Premium', unit: 'word', from: 'opacity:0;transform:translateY(.2em)', extra: 'gold', dur: 1.1, plan: 'premium' },
  { id: 'sweep', name: 'Passing light', cat: 'Premium', unit: 'whole', from: 'opacity:0', extra: 'sweep', dur: 1.1, plan: 'premium' },
  { id: 'afar', name: 'From far away', cat: 'Premium', unit: 'word', from: 'opacity:0;filter:blur(.12em);transform:perspective(6em) translateZ(-14em)', dur: 1.4, plan: 'premium' },
  { id: 'write', name: 'Written in light', cat: 'Pro', unit: 'whole', from: 'mask-position:100% 0;filter:brightness(2.4) drop-shadow(0 0 .25em rgb(255 226 160))', css: { maskImage: 'linear-gradient(90deg,#000 44%,transparent 56%)', maskSize: '230% 100%' }, dur: 2.2, ease: 'cubic-bezier(.45,.1,.3,1)', plan: 'pro' },
  { id: 'mist', name: 'Out of the mist', cat: 'Pro', unit: 'char', from: 'opacity:0;filter:blur(.5em);transform:translate(calc(var(--r)*.7em),calc(.35em + var(--q)*.5em)) rotate(calc(var(--r)*24deg)) scale(1.5)', dur: 1.9, plan: 'pro' },
  { id: 'born', name: 'Born of light', cat: 'Pro', unit: 'char', from: 'opacity:0;filter:brightness(2.5) drop-shadow(0 0 .3em #ffcf7a);transform:scale(1.18)', dur: 1.7, plan: 'pro' },
  { id: 'door', name: 'Opening doors', cat: 'Pro', unit: 'word', from: 'opacity:0;transform:perspective(5em) rotateY(calc(var(--s)*100deg))', css: { transformOrigin: 'calc(50% - var(--s)*50%) 50%' }, dur: 1.4, plan: 'pro' },
  { id: 'fall', name: 'Falling into place', cat: 'Pro', unit: 'char', from: 'opacity:0;transform:translateY(calc(-1.5em + var(--q)*.6em)) rotate(calc(var(--r)*38deg))', ease: 'linear(0,.25 14%,1 34%,.86 44%,1 55%,.96 64%,1 74%,1)', dur: 1.5, plan: 'pro' },
  { id: 'fire', name: 'Tongues of fire', cat: 'Pro', unit: 'word', from: 'opacity:0;filter:blur(.2em);transform:translateY(.4em) scaleY(1.5)', css: { transformOrigin: '50% 100%' }, extra: 'fire', dur: 1.3, plan: 'pro' },
  { id: 'pearl', name: 'Pearl', cat: 'Pro', unit: 'word', from: 'opacity:0;filter:blur(.15em)', extra: 'pearl', dur: 1.4, plan: 'pro' },
  { id: 'tide', name: 'Tide of light', cat: 'Pro', unit: 'char', from: 'opacity:0', extra: 'tide', dur: 1.2, plan: 'pro' },
]

type BgFx = { id: string; name: string; cat: string; c: [string, string]; plan?: Paid }
export const BG_FX: BgFx[] = [
  { id: 'mesh', name: 'Mesh gradient', cat: 'Gradient', c: ['#ff6a3d', '#1e6bff'] },
  { id: 'aurora', name: 'Aurora', cat: 'Gradient', c: ['#2de0a7', '#1a4dff'] },
  { id: 'liquid', name: 'Liquid gradient', cat: 'Gradient', c: ['#ff3d7f', '#ffb13d'] },
  { id: 'pulse', name: 'Radial pulse', cat: 'Gradient', c: ['#ffcf6e', '#7a1f00'] },
  { id: 'linear', name: 'Moving gradient', cat: 'Gradient', c: ['#0f9bff', '#ff4fa3'] },
  { id: 'particles', name: 'Floating particles', cat: 'Geometric', c: ['#ffffff', '#0b1a2e'] },
  { id: 'geo', name: 'Geometric motion', cat: 'Geometric', c: ['#ffd23f', '#14213d'] },
  { id: 'blobs', name: 'Morphing blobs', cat: 'Geometric', c: ['#ff5e8a', '#2a1060'] },
  { id: 'grid', name: 'Moving grid', cat: 'Geometric', c: ['#3df2ff', '#05070f'] },
  { id: 'wire', name: 'Wireframe waves', cat: 'Geometric', c: ['#7dffb2', '#03130b'] },
  { id: 'stars', name: 'Starfield', cat: 'Cinematic', c: ['#ffffff', '#02030a'] },
  { id: 'nebula', name: 'Nebula clouds', cat: 'Cinematic', c: ['#ff4f9a', '#2b6cff'] },
  { id: 'fog', name: 'Fog and smoke', cat: 'Cinematic', c: ['#c9d3dd', '#1b2027'] },
  { id: 'rays', name: 'Light rays', cat: 'Cinematic', c: ['#fff1c4', '#0d0a05'] },
  { id: 'bokeh', name: 'Bokeh lights', cat: 'Cinematic', c: ['#ffb347', '#120a1f'] },
  { id: 'matrix', name: 'Digital matrix', cat: 'Digital', c: ['#39ff6a', '#010802'] },
  { id: 'cyber', name: 'Cyberpunk glow', cat: 'Digital', c: ['#ff2bd6', '#00e5ff'] },
  { id: 'grain', name: 'Noise and grain', cat: 'Digital', c: ['#e8d9c4', '#2a2420'] },
  { id: 'circuit', name: 'Circuit board', cat: 'Digital', c: ['#00ffa3', '#031410'] },
  { id: 'holo', name: 'Holographic', cat: 'Digital', c: ['#9ff3ff', '#ffc6f0'] },
  { id: 'silk', name: 'Silk', cat: 'Premium', c: ['#e7b98c', '#3a1626'], plan: 'premium' },
  { id: 'sunrise', name: 'Sunrise', cat: 'Premium', c: ['#ffc477', '#1d2350'], plan: 'premium' },
  { id: 'deep', name: 'Under the sea', cat: 'Premium', c: ['#5fe0e6', '#03202f'], plan: 'premium' },
  { id: 'dust', name: 'Golden dust', cat: 'Premium', c: ['#f5b85a', '#140c07'], plan: 'premium' },
  { id: 'northern', name: 'Northern lights', cat: 'Premium', c: ['#3df0a4', '#8a5cff'], plan: 'premium' },
  { id: 'candle', name: 'Candlelight', cat: 'Premium', c: ['#ff9a3c', '#120805'], plan: 'premium' },
  { id: 'heaven', name: 'Above the clouds', cat: 'Premium', c: ['#f7c9a0', '#2b5ea6'], plan: 'premium' },
  { id: 'ripple', name: 'Still water', cat: 'Premium', c: ['#4fb6c9', '#062331'], plan: 'premium' },
  { id: 'chapel', name: 'Chapel window', cat: 'Pro', c: ['#ffc56b', '#150f14'], plan: 'pro' },
  { id: 'heavens', name: 'Night sky', cat: 'Pro', c: ['#e8a07c', '#2a4a9c'], plan: 'pro' },
  { id: 'sea', name: 'Evening sea', cat: 'Pro', c: ['#ff9d5c', '#1b2452'], plan: 'pro' },
  { id: 'fluted', name: 'Ribbed glass', cat: 'Pro', c: ['#ff8a5c', '#3a3fc4'], plan: 'pro' },
  { id: 'ember', name: 'Holy fire', cat: 'Pro', c: ['#ff7a2e', '#0c0504'], plan: 'pro' },
  { id: 'gold', name: 'Gold marble', cat: 'Pro', c: ['#d9a648', '#0e2a26'], plan: 'pro' },
  { id: 'peaks', name: 'Misty mountains', cat: 'Pro', c: ['#f4b98f', '#2f4a72'], plan: 'pro' },
  { id: 'cross', name: 'Light of the cross', cat: 'Pro', c: ['#ffd08a', '#0f1430'], plan: 'pro' },
]

export type LoopMode = 'once' | 'loop'
const EASE = 'cubic-bezier(.22,1,.36,1)'

/** One cycle's timing. A looping title comes in, holds, goes out and pauses, so the loop has no jump. Pure, for selftest. */
export function textTiming(dur: number, loop: boolean, hold = 3, pause = 0.6) {
  const total = loop ? dur * 2 + hold + pause : dur
  return { total, inEnd: (dur / total) * 100, outStart: loop ? ((dur + hold) / total) * 100 : 100, iterations: loop ? 'infinite' : '1' }
}


// Deterministic pseudo-random per index, so the same text always animates the same way.
const rnd = (i: number, k: number) => Math.sin(i * 12.9898 + k * 78.233) * 0.5 * 2

export function AnimatedText({ text, fxId, size, loop, tiny }: { text: string; fxId: string; size: number; loop: boolean; tiny?: boolean }) {
  return (
    <div className="ms-text" style={{ fontSize: tiny ? '26cqw' : `calc(${size}cqw * var(--fit, 1))` }}>
      <FxText text={text} fxId={fxId} loop={loop} />
    </div>
  )
}

/** The animation rules of every effect, once per window: a copy in each piece of text made the whole page work out its styles again. */
let ruled = false
function rules() {
  if (ruled || typeof document === 'undefined') return
  ruled = true
  const shown = 'opacity:1;transform:none;filter:none;clip-path:inset(0);letter-spacing:inherit;color:inherit;text-shadow:inherit;mask-position:0 0'
  document.head.append(Object.assign(document.createElement('style'), { textContent: TEXT_FX.map(fx => {
    const t = textTiming(fx.dur ?? 0.9, true)
    return `@keyframes tx-${fx.id}-l{0%{${fx.from}}${t.inEnd}%,${t.outStart}%{${shown}}100%{${fx.from}}}@keyframes tx-${fx.id}-o{0%{${fx.from}}100%{${shown}}}`
  }).join('') }))
}

/** The animated words alone, in the surrounding text's own font, size and colour (song and scripture slides use it inside their paragraph). */
export function FxText({ text, fxId, loop = false }: { text: string; fxId: string; loop?: boolean }) {
  // A title set to No effect keeps its size, colour and place, just without motion.
  if (fxId === 'none') return <>{(text || ' ').split('\n').map((l, i) => <span key={i} className="ms-line">{l}</span>)}</>
  const fx = TEXT_FX.find(f => f.id === fxId) ?? TEXT_FX[0]
  const t = textTiming(fx.dur ?? 0.9, loop)
  const name = `tx-${fx.id}-${loop ? 'l' : 'o'}`
  rules()
  let n = 0
  // Long slides (a whole verse) still finish in about 1.5 s; short titles keep the 0.06 s step.
  const count = fx.unit === 'char' ? text.replace(/\s/g, '').length : fx.unit === 'word' ? text.split(/\s+/).filter(Boolean).length : text.split('\n').length
  const step = Math.min(fx.pace ?? 0.06, (fx.pace ? 6 : 1.5) / Math.max(count, 1))
  const piece = (s: string, key: string, block: boolean, c = 0) => {
    if (/^\s+$/.test(s)) return <span key={key}>{s}</span>
    const i = n++
    const style = { ...fx.css, '--i': i, '--c': c.toFixed(1), '--r': rnd(i, 1).toFixed(2), '--q': rnd(i, 2).toFixed(2), '--s': i % 2 ? 1 : -1, '--d': 1,
      animation: `${name} ${t.total}s ${fx.steps ? 'steps(2,jump-none)' : fx.ease ?? EASE} ${(i * step).toFixed(3)}s ${t.iterations} both` } as CSSProperties
    const inner = fx.extra ? <span className={`ms-loop ms-${fx.extra}`} style={{ '--i': i } as CSSProperties}>{s}</span> : s
    return <span key={key} className={`ms-u ${block ? 'ms-block' : ''}`} style={style}>{inner}</span>
  }
  const lines = (text || ' ').split('\n')
  const before = (li: number, wi: number) => [...lines[li].split(/(\s+)/).filter(Boolean).slice(0, wi).join('')].length // letters ahead of this word on its line
  return (
    <>
      {lines.map((line, li) => (
        <span key={li} className={`ms-line ${fx.unit === 'line' ? 'ms-clip' : ''}`}>
          {fx.unit === 'line' || fx.unit === 'whole' ? piece(line, `${li}`, true)
            // Letters stay grouped by word, so a long line wraps between words, never inside one.
            : line.split(/(\s+)/).filter(Boolean).map((w, wi) => fx.unit === 'word' || /^\s+$/.test(w) ? piece(w, `${li}-${wi}`, false)
              : <span key={`${li}-${wi}`} className="ms-word">{[...w].map((c, ci) => piece(c, `${li}-${wi}-${ci}`, false, fx.id === 'open' ? before(li, wi) + ci - ([...line].length - 1) / 2 : 0))}</span>)}
          {fx.id === 'type' && li === lines.length - 1 && <span className="ms-caret" aria-hidden />}
        </span>
      ))}
    </>
  )
}

export function Background({ bgId }: { bgId: string }) {
  const bg = BG_FX.find(b => b.id === bgId) ?? BG_FX[1], ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => draw(ref.current!, bg.id, bg.c), [bg])
  return <div className={`ms-bg msb-${bg.id}`} aria-hidden style={{ '--c1': bg.c[0], '--c2': bg.c[1] } as CSSProperties}><canvas ref={ref} /></div>
}
