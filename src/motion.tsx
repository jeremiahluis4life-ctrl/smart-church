import type { CSSProperties } from 'react'
import './motion.css'

// Config-driven presets: each text effect is a split unit plus the "from" state it animates out of.
type Unit = 'char' | 'word' | 'line' | 'whole'
type TextFx = { id: string; name: string; cat: string; unit: Unit; from: string; ease?: string; extra?: string; steps?: boolean; dir?: boolean }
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
]

type BgFx = { id: string; name: string; cat: string; layers: number; c: [string, string] }
export const BG_FX: BgFx[] = [
  { id: 'mesh', name: 'Mesh gradient', cat: 'Gradient', layers: 3, c: ['#ff6a3d', '#1e6bff'] },
  { id: 'aurora', name: 'Aurora', cat: 'Gradient', layers: 3, c: ['#2de0a7', '#1a4dff'] },
  { id: 'liquid', name: 'Liquid gradient', cat: 'Gradient', layers: 2, c: ['#ff3d7f', '#ffb13d'] },
  { id: 'pulse', name: 'Radial pulse', cat: 'Gradient', layers: 1, c: ['#ffcf6e', '#7a1f00'] },
  { id: 'linear', name: 'Moving gradient', cat: 'Gradient', layers: 0, c: ['#0f9bff', '#ff4fa3'] },
  { id: 'particles', name: 'Floating particles', cat: 'Geometric', layers: 0, c: ['#ffffff', '#0b1a2e'] },
  { id: 'geo', name: 'Geometric motion', cat: 'Geometric', layers: 6, c: ['#ffd23f', '#14213d'] },
  { id: 'blobs', name: 'Morphing blobs', cat: 'Geometric', layers: 3, c: ['#ff5e8a', '#2a1060'] },
  { id: 'grid', name: 'Moving grid', cat: 'Geometric', layers: 1, c: ['#3df2ff', '#05070f'] },
  { id: 'wire', name: 'Wireframe waves', cat: 'Geometric', layers: 3, c: ['#7dffb2', '#03130b'] },
  { id: 'stars', name: 'Starfield', cat: 'Cinematic', layers: 3, c: ['#ffffff', '#02030a'] },
  { id: 'nebula', name: 'Nebula clouds', cat: 'Cinematic', layers: 3, c: ['#ff4f9a', '#2b6cff'] },
  { id: 'fog', name: 'Fog and smoke', cat: 'Cinematic', layers: 3, c: ['#c9d3dd', '#1b2027'] },
  { id: 'rays', name: 'Light rays', cat: 'Cinematic', layers: 1, c: ['#fff1c4', '#0d0a05'] },
  { id: 'bokeh', name: 'Bokeh lights', cat: 'Cinematic', layers: 8, c: ['#ffb347', '#120a1f'] },
  { id: 'matrix', name: 'Digital matrix', cat: 'Digital', layers: 12, c: ['#39ff6a', '#010802'] },
  { id: 'cyber', name: 'Cyberpunk glow', cat: 'Digital', layers: 4, c: ['#ff2bd6', '#00e5ff'] },
  { id: 'grain', name: 'Noise and grain', cat: 'Digital', layers: 1, c: ['#e8d9c4', '#2a2420'] },
  { id: 'circuit', name: 'Circuit board', cat: 'Digital', layers: 1, c: ['#00ffa3', '#031410'] },
  { id: 'holo', name: 'Holographic', cat: 'Digital', layers: 1, c: ['#9ff3ff', '#ffc6f0'] },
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

/** The animated words alone, in the surrounding text's own font, size and colour (song and scripture slides use it inside their paragraph). */
export function FxText({ text, fxId, loop = false }: { text: string; fxId: string; loop?: boolean }) {
  // A title set to No effect keeps its size, colour and place, just without motion.
  if (fxId === 'none') return <>{(text || ' ').split('\n').map((l, i) => <span key={i} className="ms-line">{l}</span>)}</>
  const fx = TEXT_FX.find(f => f.id === fxId) ?? TEXT_FX[0]
  const t = textTiming(0.9, loop)
  const name = `tx-${fx.id}-${loop ? 'l' : 'o'}`
  const shown = 'opacity:1;transform:none;filter:none;clip-path:inset(0);letter-spacing:inherit;color:inherit'
  const kf = loop
    ? `@keyframes ${name}{0%{${fx.from}}${t.inEnd}%,${t.outStart}%{${shown}}100%{${fx.from}}}`
    : `@keyframes ${name}{0%{${fx.from}}100%{${shown}}}`
  let n = 0
  // Long slides (a whole verse) still finish in about 1.5 s; short titles keep the 0.06 s step.
  const count = fx.unit === 'char' ? text.replace(/\s/g, '').length : fx.unit === 'word' ? text.split(/\s+/).filter(Boolean).length : text.split('\n').length
  const step = Math.min(0.06, 1.5 / Math.max(count, 1))
  const piece = (s: string, key: string, block: boolean) => {
    if (/^\s+$/.test(s)) return <span key={key}>{s}</span>
    const i = n++
    const style = { '--i': i, '--r': rnd(i, 1).toFixed(2), '--q': rnd(i, 2).toFixed(2), '--s': i % 2 ? 1 : -1, '--d': 1,
      animation: `${name} ${t.total}s ${fx.steps ? 'steps(2,jump-none)' : fx.ease ?? EASE} ${(i * step).toFixed(3)}s ${t.iterations} both` } as CSSProperties
    const inner = fx.extra ? <span className={`ms-loop ms-${fx.extra}`} style={{ '--i': i } as CSSProperties}>{s}</span> : s
    return <span key={key} className={`ms-u ${block ? 'ms-block' : ''}`} style={style}>{inner}</span>
  }
  const lines = (text || ' ').split('\n')
  return (
    <>
      <style>{kf}</style>
      {lines.map((line, li) => (
        <span key={li} className={`ms-line ${fx.unit === 'line' ? 'ms-clip' : ''}`}>
          {fx.unit === 'line' || fx.unit === 'whole' ? piece(line, `${li}`, true)
            // Letters stay grouped by word, so a long line wraps between words, never inside one.
            : line.split(/(\s+)/).filter(Boolean).map((w, wi) => fx.unit === 'word' || /^\s+$/.test(w) ? piece(w, `${li}-${wi}`, false)
              : <span key={`${li}-${wi}`} className="ms-word">{[...w].map((c, ci) => piece(c, `${li}-${wi}-${ci}`, false))}</span>)}
          {fx.id === 'type' && li === lines.length - 1 && <span className="ms-caret" aria-hidden />}
        </span>
      ))}
    </>
  )
}

export function Background({ bgId }: { bgId: string }) {
  const bg = BG_FX.find(b => b.id === bgId) ?? BG_FX[1]
  return (
    <div className={`ms-bg msb-${bg.id}`} aria-hidden style={{ '--c1': bg.c[0], '--c2': bg.c[1], '--spd': 1, '--int': 1, '--ang': '135deg', '--den': 1 } as CSSProperties}>
      {Array.from({ length: bg.layers }, (_, i) => (
        <i key={i} style={{ '--i': i, '--x': `${(i * 37) % 100}%`, '--y': `${(i * 61) % 100}%`, '--m': i % 4, '--k': i % 3 } as CSSProperties}>{bg.id === 'matrix' ? 'ﾊ01ﾐﾋ7ｰｳｼﾅﾓ9ﾆ' : null}</i>
      ))}
    </div>
  )
}
