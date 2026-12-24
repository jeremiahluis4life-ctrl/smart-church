// The pill in a switch, as a drop of liquid. Its two sides are separate springs and the leading one is quicker, so it stretches as it
// slides, squashes against the end and settles with a small bounce. It can also be held and dragged; let go, it falls into the nearest place.
import { useEffect, useRef } from 'react'

type Spot = { l: number; w: number }
type Parts = {
  spots: () => Spot[]
  /** the chosen place, -1 for none */
  on: () => number
  pick: (i: number) => void
  /** where the pill's sides are now, and the place it's over */
  paint?: (left: number, right: number, i: number) => void
}
const still = matchMedia('(prefers-reduced-motion: reduce)')

export function bubble(box: HTMLElement, pill: HTMLElement, { spots, on, pick, paint }: Parts) {
  let at: Spot[] = [], l = 0, r = 0, vl = 0, vr = 0, goal = -1, raf = 0, last = 0
  let hold: { id: number; x: number; grab: number; c: number; w: number; moved: boolean; v: number; t: number } | undefined, dragged = 0
  const mid = (i: number) => at[i].l + at[i].w / 2
  const nearest = (x: number) => at.reduce((b, _, i) => (Math.abs(mid(i) - x) < Math.abs(mid(b) - x) ? i : b), 0)
  const draw = () => {
    if (goal < 0 || !at.length) { pill.style.opacity = '0'; paint?.(0, 0, -1); return }
    const rest = at[nearest((l + r) / 2)].w, lo = at[0].l, hi = at.at(-1)!.l + at.at(-1)!.w
    const a = Math.max(lo, Math.min(l, hi - rest * 0.6)), b = Math.min(hi, Math.max(r, a + rest * 0.6)), long = (b - a) / rest
    pill.style.opacity = ''
    pill.style.width = `${b - a}px`
    pill.style.transform = `translateX(${a}px) scaleY(${Math.max(0.8, Math.min(1.07, 1 - (long - 1) * 0.28))})`
    paint?.(a, b, nearest((a + b) / 2))
  }
  const step = (now: number) => {
    const time = Math.min(0.1, (now - last) / 1000 || 0.016), n = Math.ceil(time / 0.006), dt = time / n; last = now // small steps, so a busy computer drops frames but never slows the pill
    let L: number, R: number
    if (hold?.moved) {
      hold.w += (at[nearest(hold.c)].w - hold.w) * 0.25
      L = hold.c - hold.w / 2; R = hold.c + hold.w / 2
    } else { L = at[goal].l; R = L + at[goal].w; if (hold) { L -= 2; R += 2 } } // swells a little while pressed
    const right = hold?.moved ? hold.v > 0 : (L + R) > (l + r)
    for (let k = 0; k < n; k++) {
      const kl = right ? 260 : 620, kr = right ? 620 : 260
      vl += ((L - l) * kl - vl * 1.1 * Math.sqrt(kl)) * dt; l += vl * dt
      vr += ((R - r) * kr - vr * 1.1 * Math.sqrt(kr)) * dt; r += vr * dt
    }
    if (hold?.moved) { if (right) { r = R; vr = hold.v } else { l = L; vl = hold.v } hold.v *= 0.9 } // the leading side is the finger
    draw()
    if (hold || Math.abs(L - l) + Math.abs(R - r) > 0.1 || Math.abs(vl) + Math.abs(vr) > 4) raf = requestAnimationFrame(step)
    else { raf = 0; l = L; r = R; draw() }
  }
  const run = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step) } }
  const snap = () => { cancelAnimationFrame(raf); raf = 0; vl = vr = 0; if (goal >= 0) { l = at[goal].l; r = l + at[goal].w } draw() }
  const go = (i: number, jump = false) => {
    const first = goal < 0
    goal = at[i] ? i : -1
    if (jump || first || goal < 0 || still.matches || document.documentElement.dataset.motion === 'reduced') snap()
    else run()
  }
  const measure = () => { at = spots(); box.style.touchAction = box.scrollWidth > box.clientWidth + 1 ? '' : 'pan-y'; if (!hold) go(on(), !raf) } // a choice that also resizes the row must not cut its own slide short

  const down = (e: PointerEvent) => {
    if (e.button || goal < 0 || box.matches(':disabled, :disabled *') || box.scrollWidth > box.clientWidth + 1) return
    const x = e.clientX - box.getBoundingClientRect().left - box.clientLeft
    if (x < l - 3 || x > r + 3) return // a press on another choice is a click
    hold = { id: e.pointerId, x, grab: x - (l + r) / 2, c: (l + r) / 2, w: r - l, moved: false, v: 0, t: e.timeStamp }
    if (!still.matches) run()
  }
  const move = (e: PointerEvent) => {
    if (!hold || e.pointerId !== hold.id) return
    const x = e.clientX - box.getBoundingClientRect().left - box.clientLeft
    if (!hold.moved) { if (Math.abs(x - hold.x) < 4) return; hold.moved = true; box.setPointerCapture(e.pointerId); run() }
    const c = x - hold.grab, lo = mid(0), hi = mid(at.length - 1), to = c < lo ? lo - (lo - c) * 0.25 : c > hi ? hi + (c - hi) * 0.25 : c
    hold.v = hold.v * 0.4 + ((to - hold.c) / Math.max(1, e.timeStamp - hold.t)) * 600; hold.c = to; hold.t = e.timeStamp
  }
  const up = (e: PointerEvent) => {
    if (!hold || e.pointerId !== hold.id) return
    const { moved, c, v } = hold
    hold = undefined
    if (!moved) return run()
    dragged = e.timeStamp
    const i = e.type === 'pointercancel' ? goal : nearest(c + v * 0.08) // a flick carries it on
    vl = vr = v
    go(i)
    if (i !== on()) { pick(i); setTimeout(() => go(on()), 300) } // back again if the app said no
  }
  // The browser sends a click after a drag: it isn't one.
  const click = (e: MouseEvent) => { if (e.isTrusted && dragged && e.timeStamp - dragged < 80) { e.stopPropagation(); e.preventDefault() } }
  box.addEventListener('pointerdown', down); box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('click', click, true)
  const size = new ResizeObserver(measure), chosen = new MutationObserver(() => { const i = on(); if (!hold && i !== goal) go(i) })
  size.observe(box); chosen.observe(box, { subtree: true, attributes: true, attributeFilter: ['aria-checked', 'aria-selected'] })
  measure()
  return () => {
    cancelAnimationFrame(raf); size.disconnect(); chosen.disconnect()
    box.removeEventListener('pointerdown', down); box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); box.removeEventListener('click', click, true)
  }
}

/** For a row of choices: put the ref on the row, and `<i className="bubble" />` last in it. */
export function useBubble<T extends HTMLElement>() {
  const box = useRef<T>(null)
  useEffect(() => {
    const el = box.current!, all = () => [...el.querySelectorAll('button')]
    return bubble(el, el.querySelector<HTMLElement>('.bubble')!, {
      spots: () => all().map(b => ({ l: b.offsetLeft, w: b.offsetWidth })),
      on: () => all().findIndex(b => b.matches('[aria-checked="true"], [aria-selected="true"]')),
      pick: i => all()[i]?.click(),
      // The words change color exactly at the pill's sides, even through the middle of a letter.
      paint: (a, b, i) => all().forEach((e, k) => { e.toggleAttribute('data-near', k === i); e.style.setProperty('--a', `${a - e.offsetLeft}px`); e.style.setProperty('--b', `${b - e.offsetLeft}px`) }),
    })
  }, [])
  return box
}
