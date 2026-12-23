// The name in the top bar, made of dust: it gathers when the app opens, parts around the pointer and bursts on a tap.
// At rest it's ordinary text, so it stays sharp, follows dark and light, and costs nothing during a service.
import { useEffect, useRef } from 'react'
import { Mark } from './Screen'

const PAD = 40 // room around the name for the dust to fly in

export function Brand() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current!, name = el.firstElementChild as HTMLElement, canvas = el.lastElementChild as HTMLCanvasElement
    const ctx = canvas.getContext('2d')!, S = Math.max(2, devicePixelRatio)
    const still = matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0, alive = true, busy = false, mx = -1e4, my = 0
    // One grain for every pixel of the name: where it belongs, where it is, how fast it moves, and its color.
    let n = 0, hx = new Float32Array(), hy = hx, x = hx, y = hx, vx = hx, vy = hx, ink = new Uint32Array(), img: ImageData, px: Uint32Array

    const read = async () => {
      const b = el.getBoundingClientRect(), svg = name.querySelector('svg')!, s = svg.getBoundingClientRect(), css = getComputedStyle(name)
      const words = document.createRange(); words.selectNode(name.lastChild!)
      const w = words.getBoundingClientRect()
      const copy = svg.cloneNode(true) as SVGElement
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', `${s.width * S}`); copy.setAttribute('height', `${s.height * S}`); copy.style.color = getComputedStyle(svg).color
      const icon = new Image()
      icon.src = 'data:image/svg+xml,' + encodeURIComponent(copy.outerHTML)
      await icon.decode()
      canvas.width = (b.width + PAD * 2) * S; canvas.height = (b.height + PAD * 2) * S
      ctx.drawImage(icon, (s.left - b.left + PAD) * S, (s.top - b.top + PAD) * S)
      ctx.scale(S, S)
      ctx.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; ctx.letterSpacing = css.letterSpacing; ctx.fillStyle = css.color; ctx.textBaseline = 'middle'
      ctx.fillText(name.textContent!.trim(), w.left - b.left + PAD, w.top - b.top + PAD + w.height / 2)
      img = ctx.getImageData(0, 0, canvas.width, canvas.height); px = new Uint32Array(img.data.buffer)
      const at: number[] = []
      px.forEach((c, i) => { if (c >>> 24 > 24) at.push(i) })
      n = at.length
      hx = Float32Array.from(at, i => i % canvas.width); hy = Float32Array.from(at, i => Math.floor(i / canvas.width)); ink = Uint32Array.from(at, i => px[i])
      x = hx.slice(); y = hy.slice(); vx = new Float32Array(n); vy = new Float32Array(n)
    }
    const step = () => {
      px.fill(0)
      let moving = 0
      const R = 20 * S, W = canvas.width, H = canvas.height
      for (let i = 0; i < n; i++) {
        const dx = x[i] - mx, dy = y[i] - my, d = Math.hypot(dx, dy)
        if (d < R) { const f = (1 - d / R) * S * 1.1; vx[i] += (dx / (d || 1) - dy / R) * f; vy[i] += (dy / (d || 1) + dx / R) * f } // away, with a little swirl
        vx[i] = (vx[i] + (hx[i] - x[i]) * 0.009) * 0.9; vy[i] = (vy[i] + (hy[i] - y[i]) * 0.009) * 0.9
        x[i] += vx[i]; y[i] += vy[i]
        if (Math.abs(hx[i] - x[i]) + Math.abs(hy[i] - y[i]) > 0.6) moving++
        const X = Math.round(x[i]), Y = Math.round(y[i])
        if (X >= 0 && X < W && Y >= 0 && Y < H) px[Y * W + X] = ink[i]
      }
      ctx.putImageData(img, 0, 0)
      if (moving) raf = requestAnimationFrame(step)
      else { raf = 0; el.classList.remove('is-dust') }
    }
    const play = async (burst: number) => {
      if (busy || still.matches || document.documentElement.dataset.motion === 'reduced') return
      if (!raf) { // read again each time: the colors or the size may have changed
        busy = true
        const ok = await read().then(() => true, () => false)
        busy = false
        if (!ok || !alive) return
      }
      for (let i = 0; burst && i < n; i++) { const a = Math.random() * 6.283, f = Math.random() * burst * S; vx[i] += Math.cos(a) * f; vy[i] += Math.sin(a) * f }
      el.classList.add('is-dust')
      if (!raf) raf = requestAnimationFrame(step)
    }
    const move = (e: PointerEvent) => { const b = el.getBoundingClientRect(); mx = (e.clientX - b.left + PAD) * S; my = (e.clientY - b.top + PAD) * S; if (!raf) play(0) }
    const leave = () => { mx = -1e4 }
    const tap = () => { play(9) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave); el.addEventListener('pointerdown', tap)
    const opened = setTimeout(() => document.fonts.ready.then(() => { if (alive) play(12) }), 1200) // once the loading screen has gone
    return () => { alive = false; clearTimeout(opened); cancelAnimationFrame(raf); el.classList.remove('is-dust'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); el.removeEventListener('pointerdown', tap) }
  }, [])
  return <div className="brand" ref={box}><span className="brand__name"><Mark /> SMΛT Church</span><canvas aria-hidden="true" /></div>
}
