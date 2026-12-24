// The code a phone scans, made of dust: it gathers into the church mark, turns into a phone, then into the code. It parts around the pointer like the name in the top bar, and closes again when the pointer leaves. A tap plays it again.
// Phones have to read it, so it stays black on white with an empty band around it, and only the dust outside that band keeps moving.
import type { QrCodeGenerateResult } from 'uqr'

const TAU = Math.PI * 2
const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }
type Ctx = CanvasRenderingContext2D

const church = (c: Ctx, w: number, lw: number) => { // the same lines as Mark
  c.save(); c.scale(w / 24, w / 24); c.translate(-12, -11.6); c.lineWidth = lw; c.lineCap = c.lineJoin = 'round'
  c.stroke(new Path2D('M12 2v5M9.5 4.5h5M4 21V11l8-4 8 4v10M10 21v-4a2 2 0 0 1 4 0v4')); c.restore()
}
const phone = (c: Ctx, w: number) => {
  c.save(); c.scale(w / 24, w / 24); c.lineWidth = 1.7
  c.beginPath(); c.roundRect(-7, -12.5, 14, 25, 3.2); c.stroke()
  c.beginPath(); c.arc(0, -3, 4.1, 0, TAU); c.stroke()
  c.beginPath(); c.arc(0, -3, 1.6, 0, TAU); c.fill()
  c.beginPath(); c.roundRect(-2.4, 8.2, 4.8, 1.3, 0.65); c.fill(); c.restore()
}
const diamond = (c: Ctx, x: number, y: number, r: number) => { c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath() }
/** The code in our look, with a slow ripple through it and the church in the middle. The church covers a few dots; the code can lose far more than that.
 *  Each new code gets the next pattern: dots, tall drops, diamonds. Not lines lying down: readers scan sideways and lose their place in them. */
const LOOKS = 3
const drawCode = (c: Ctx, q: QrCodeGenerateResult, m: number, look: number, now = 0, ripple = 0) => {
  const n = q.size, mid = (n - 1) / 2, at = (v: number) => (v - mid) * m
  const eye = (x: number, y: number) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9)
  const on = (x: number, y: number) => q.data[y]?.[x] && !eye(x, y) && Math.hypot(x - mid, y - mid) >= 4.3
  c.beginPath()
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!on(x, y)) continue
    const X = at(x), Y = at(y), s = m * (0.5 - 0.09 * ripple * Math.max(0, Math.sin(Math.hypot(x - mid, y - mid) * 0.42 - now * 0.0019)) ** 2)
    if (look === 2) { diamond(c, X, Y, s * 1.42); continue }
    const r = look ? s * 0.88 : s
    c.moveTo(X + r, Y); c.arc(X, Y, r, 0, TAU)
    if (look === 1 && on(x, y + 1)) c.rect(X - r, Y, r * 2, m)
  }
  c.fill()
  c.lineWidth = m
  for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    const X = at(x), Y = at(y)
    const box = (r: number, round: number) => { c.beginPath(); c.roundRect(X - r * m, Y - r * m, r * 2 * m, r * 2 * m, round * m) }
    const gem = (r: number, cut: number) => { c.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = (r - cut) * m; for (const [i, j] of a === b ? [[a * r * m, b * v], [a * v, b * r * m]] : [[a * v, b * r * m], [a * r * m, b * v]]) c.lineTo(X + i, Y + j) } c.closePath() }
    if (look === 1) { box(3, 1.9); c.stroke(); box(1.5, 0.9); c.fill() }
    else if (look === 2) { gem(3, 1.1); c.stroke(); gem(1.6, 0.6); c.fill() }
    else { c.beginPath(); c.arc(X, Y, m * 3, 0, TAU); c.stroke(); c.beginPath(); c.arc(X, Y, m * 1.6, 0, TAU); c.fill() }
  }
  church(c, m * 6.6, 2.3)
}

export function codeDust(canvas: HTMLCanvasElement) {
  const W = canvas.width = canvas.height = Math.round(canvas.clientWidth * Math.max(2, devicePixelRatio)), C = W / 2, ctx = canvas.getContext('2d')!
  const pad = new OffscreenCanvas(W, W), draft = pad.getContext('2d', { willReadFrequently: true }) as unknown as Ctx
  const img = ctx.createImageData(W, W), px = new Uint32Array(img.data.buffer)
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced'
  let raf = 0, n = 0, look = 0, q: QrCodeGenerateResult, m = 1, x = new Float32Array(), y = x, fx = x, fy = x, tx = x, ty = x, late = x, turn = x, ink = new Uint32Array()
  let steps: { draw: (c: Ctx) => void; ms: number; hold: number }[] = [], began = 0, ms = 1, hold = 0
  let mx = -1e4, my = 0, here = false, over = 0, parted = false, rested = 0, vx = x, vy = x // the pointer, how much the rings give way to it, and the grains' speed

  const pixels = (draw: (c: Ctx) => void) => {
    draft.setTransform(1, 0, 0, 1, 0, 0); draft.clearRect(0, 0, W, W); draft.translate(C, C); draft.fillStyle = draft.strokeStyle = '#000'
    draw(draft)
    const p = new Uint32Array(draft.getImageData(0, 0, W, W).data.buffer), at: number[] = []
    p.forEach((c, i) => { if (c >>> 24 > 20) at.push(i) })
    return { p, at }
  }
  const next = (now: number) => {
    const s = steps.shift()
    if (!s) return false
    const { p, at } = pixels(s.draw), old = n
    n = Math.max(at.length, steps.length ? n : 0) // the code needs a grain for every pixel; the smaller pictures share theirs out
    const from = (a: Float32Array) => Float32Array.from({ length: n }, (_, i) => a[Math.floor(i * old / n)])
    fx = from(x); fy = from(y); x = fx.slice(); y = fy.slice()
    tx = new Float32Array(n); ty = new Float32Array(n); late = new Float32Array(n); turn = new Float32Array(n); ink = new Uint32Array(n)
    for (let i = 0; i < n; i++) {
      const t = at[Math.floor(i * at.length / n)]
      tx[i] = t % W; ty[i] = Math.floor(t / W); ink[i] = p[t]
      late[i] = Math.hypot(tx[i] - C, ty[i] - C) / C * 0.28 + Math.random() * 0.22 // from the middle outward
      turn[i] = (0.35 + Math.random() * Math.random() * 1.5) * (Math.random() < 0.88 ? 1 : -1)
    }
    began = now; ms = s.ms; hold = s.hold; parted = false; rested = now + ms
    return true
  }
  // Rings of dust turning around the code, each the other way, with a wave running through them. The dots shrink away before they get near.
  const around = (now: number, much: number) => {
    const edge = (q.size / 2 + 1.6) * m
    ctx.fillStyle = '#000'; ctx.beginPath()
    for (let k = 0; k < 6; k++) {
      const r = C - m * (1.3 + k * 1.75) + (1 - much) * m * 6, of = Math.round(r * TAU / (m * 1.75)), turn = now * 0.00003 * (k % 2 ? -1 : 1) * (1 + k * 0.2)
      for (let i = 0; i < of; i++) {
        const a = i / of * TAU + turn
        let X = Math.cos(a) * r, Y = Math.sin(a) * r
        const s = m * (0.3 + 0.2 * Math.sin(a * 3 - now * 0.0011 + k * 0.8)) * smooth((Math.max(Math.abs(X), Math.abs(Y)) - edge) / (m * 2.5)) * much
        const dx = X + C - mx, dy = Y + C - my, d = Math.hypot(dx, dy) || 1, by = m * 5 * over * (1 - smooth(d / (m * 11)))
        X += (dx - dy * 0.5) / d * by; Y += (dy + dx * 0.5) / d * by
        if (s <= 0.3) continue
        const px = C + X, py = C + Y
        if (look === 2) { diamond(ctx, px, py, s * 1.35); continue }
        if (!look) { ctx.moveTo(px + s, py); ctx.arc(px, py, s, 0, TAU); continue }
        const w = s * 0.62, ux = Math.cos(a) * s, uy = Math.sin(a) * s // a short stroke outward for the drops
        ctx.moveTo(px + ux + Math.sin(a) * w, py + uy - Math.cos(a) * w)
        ctx.arc(px + ux, py + uy, w, a - Math.PI / 2, a + Math.PI / 2); ctx.arc(px - ux, py - uy, w, a + Math.PI / 2, a + Math.PI * 1.5); ctx.closePath()

      }
    }
    ctx.fill()
  }
  // The same push, swirl and return as in dust.ts.
  const part = () => {
    if (!parted) { parted = true; x = tx.slice(); y = ty.slice(); vx = new Float32Array(n); vy = new Float32Array(n) }
    px.fill(0)
    let moving = false
    const S = W / canvas.clientWidth, R = 30 * S
    for (let i = 0; i < n; i++) {
      const dx = x[i] - mx, dy = y[i] - my, dd = dx * dx + dy * dy
      if (here && dd < R * R) { const d = Math.sqrt(dd), f = (1 - d / R) * S * 1.1; vx[i] += (dx / (d || 1) - dy / R) * f; vy[i] += (dy / (d || 1) + dx / R) * f }
      vx[i] = (vx[i] + (tx[i] - x[i]) * 0.009) * 0.9; vy[i] = (vy[i] + (ty[i] - y[i]) * 0.009) * 0.9
      x[i] += vx[i]; y[i] += vy[i]
      if (Math.abs(tx[i] - x[i]) + Math.abs(ty[i] - y[i]) > 0.6) moving = true
      const X = Math.round(x[i]), Y = Math.round(y[i])
      if (X >= 0 && X < W && Y >= 0 && Y < W) px[Y * W + X] = ink[i]
    }
    ctx.putImageData(img, 0, 0)
    return moving
  }
  const frame = (now: number) => {
    const t = (now - began) / ms, last = !steps.length
    if (t < 1) {
      px.fill(0)
      for (let i = 0; i < n; i++) {
        const k = smooth((t - late[i]) / 0.5), arc = Math.sin(k * Math.PI) * turn[i], dx = tx[i] - fx[i], dy = ty[i] - fy[i]
        const gx = fx[i] + dx * k, gy = fy[i] + dy * k, cx = gx - C, cy = gy - C // a turn around the middle, and a little outward
        x[i] = gx + (-cy * 0.55 + cx * 0.16 - dy * 0.2) * arc; y[i] = gy + (cx * 0.55 + cy * 0.16 + dx * 0.2) * arc
        const X = Math.round(x[i]), Y = Math.round(y[i])
        if (X >= 0 && X < W && Y >= 0 && Y < W) px[Y * W + X] = ink[i]
      }
      ctx.putImageData(img, 0, 0)
    } else {
      if (now - began > ms + hold && next(now)) return void (raf = requestAnimationFrame(frame))
      over += ((here ? 1 : 0) - over) * 0.08
      if (last && (here || parted)) { if (!part() && !here) { parted = false; rested = now } }
      else ctx.clearRect(0, 0, W, W)
      if (last && !parted) { ctx.save(); ctx.translate(C, C); ctx.fillStyle = ctx.strokeStyle = '#000'; drawCode(ctx, q, m, look, now, smooth((now - rested) / 1200)); ctx.restore() } else if (!last) ctx.drawImage(pad, 0, 0)
    }
    if (last) around(now, smooth(t * 1.4 - 0.4))
    raf = requestAnimationFrame(frame)
  }
  const code = { draw: (c: Ctx) => drawCode(c, q, m, look), ms: 1500, hold: 0 }
  /** Turns whatever is there now into this code; the first time it tells the whole story. */
  const show = (to: QrCodeGenerateResult, pattern: number, story = !n) => {
    q = to; look = pattern % LOOKS; m = C / (q.size * Math.SQRT1_2 + 1.6)
    cancelAnimationFrame(raf)
    if (calm()) { pixels(code.draw); ctx.clearRect(0, 0, W, W); ctx.drawImage(pad, 0, 0); around(0, 1); return }
    if (!n) { n = 40_000; x = new Float32Array(n); y = new Float32Array(n); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, r = C * (0.5 + Math.random()); x[i] = C + Math.cos(a) * r; y[i] = C + Math.sin(a) * r } }
    steps = [...(story ? [{ draw: (c: Ctx) => church(c, W * 0.5, 1.9), ms: 900, hold: 120 }, { draw: (c: Ctx) => phone(c, W * 0.52), ms: 850, hold: 160 }] : []), code]
    next(performance.now())
    raf = requestAnimationFrame(frame)
  }
  const move = (e: PointerEvent) => { if (calm()) return; const b = canvas.getBoundingClientRect(), k = W / b.width; here = true; mx = (e.clientX - b.left) * k; my = (e.clientY - b.top) * k }
  const leave = () => { here = false }
  canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerleave', leave)
  return { show, again: () => show(q, look, true), stop: () => { cancelAnimationFrame(raf); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerleave', leave) } }
}
