// A gallery on the inside of a round wall, seen from the middle: each picture is bent, and leans towards you at the sides.
// The pictures are the live backgrounds; without a graphics card the plain row underneath stays and scrolls.
const STEP = Math.PI / 3.5, WIDE = STEP * 0.95, TALL = (WIDE * 9) / 16, SLICES = 32
const VERT = `attribute vec2 q; uniform float mid, f, ratio; uniform mediump float flip; varying vec2 uv; varying float side;
void main(){ float a = mid + (q.x - .5) * ${WIDE.toFixed(4)}; float y = (q.y - .5) * ${TALL.toFixed(4)};
  y = mix(y, -y - ${(TALL * 1.03).toFixed(4)}, flip) + ${(TALL * 0.16).toFixed(4)};
  uv = q; side = abs(a); gl_Position = vec4(sin(a) * f, y * f * ratio, 0., cos(a) + .06); }`
const FRAG = `precision mediump float; uniform sampler2D pic; uniform mediump float flip; varying vec2 uv; varying float side;
void main(){ vec3 c = texture2D(pic, uv).rgb * mix(1., .74, smoothstep(.3, 1.1, side)); 
  c *= mix(1., .34 * pow(1. - uv.y, 2.6), flip); gl_FragColor = vec4(c, 1.); }`

export function curve(box: HTMLElement, live: (c: HTMLCanvasElement, on: boolean) => void, calm: MediaQueryList) {
  const pics = [...box.querySelectorAll('canvas')], names = [...box.querySelectorAll('figcaption')].map(x => x.textContent!), label = box.parentElement!.querySelector('.curve__name')!
  const moves = box.parentElement!.querySelectorAll<HTMLButtonElement>('[data-rail]')
  const view = document.createElement('canvas'), gl = view.getContext('webgl', { antialias: true, alpha: false })
  const wrap = (k: number) => ((k % pics.length) + pics.length) % pics.length
  if (!gl) {
    pics.forEach(c => live(c, true))
    moves.forEach(b => b.addEventListener('click', () => box.scrollBy({ left: Number(b.dataset.rail) * box.clientWidth * 0.7, behavior: 'smooth' })))
    return
  }
  view.ariaHidden = 'true'
  box.append(view); box.classList.add('is-curved')

  const tex: WebGLTexture[] = [], u: Record<string, WebGLUniformLocation | null> = {}
  const start = () => {
    const p = gl.createProgram()!
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s) }
    gl.linkProgram(p); gl.useProgram(p)
    for (const n of ['mid', 'f', 'ratio', 'flip']) u[n] = gl.getUniformLocation(p, n)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: SLICES + 1 }, (_, i) => [i / SLICES, 0, i / SLICES, 1]).flat()), gl.STATIC_DRAW)
    const q = gl.getAttribLocation(p, 'q'); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    pics.forEach((_, i) => {
      gl.bindTexture(gl.TEXTURE_2D, (tex[i] = gl.createTexture()!))
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([14, 14, 18]))
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    })
  }
  start()
  view.addEventListener('webglcontextlost', e => e.preventDefault()); view.addEventListener('webglcontextrestored', start)

  let at = calm.matches ? 0 : -2.2, to = 0, held: { x: number; at: number; v: number; last: number; time: number } | undefined, raf = 0, shown = -1, seen = false, was = 0
  const painted = new Set<number>()
  const width = () => Math.tan(Math.min(STEP / 2, 0.5)) * 2 * focal() * box.clientWidth / 2 // one picture, in dots on the screen
  const focal = () => 1 / Math.tan(box.clientWidth < 700 ? 0.5 : 0.93) // how much of the wall fits: less on a phone, so a picture stays big
  const frame = (now: number) => {
    raf = seen ? requestAnimationFrame(frame) : 0
    const dt = Math.min(50, now - was || 16); was = now
    if (!held) at = calm.matches ? to : at + (to - at) * (1 - Math.exp(-dt / 170))
    const R = Math.min(2, devicePixelRatio), W = Math.round(box.clientWidth * R), H = Math.round(box.clientHeight * R), f = focal()
    if (view.width !== W || view.height !== H) { view.width = W; view.height = H }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform1f(u.f, f); gl.uniform1f(u.ratio, W / H)
    const near = new Set<number>()
    for (let k = Math.round(at) - 2; k <= Math.round(at) + 2; k++) {
      const mid = (k - at) * STEP, i = wrap(k)
      if (Math.abs(mid) - WIDE / 2 > Math.atan(1.1 / f)) continue
      near.add(i)
      gl.bindTexture(gl.TEXTURE_2D, tex[i])
      if (pics[i].width > 1 && pics[i].style.opacity === '1') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, pics[i])
      gl.uniform1f(u.mid, mid)
      for (const flip of [0, 1]) { gl.uniform1f(u.flip, flip); gl.drawArrays(gl.TRIANGLE_STRIP, 0, (SLICES + 1) * 2) }
    }
    near.forEach(i => { if (!painted.has(i)) { painted.add(i); live(pics[i], true) } })
    painted.forEach(i => { if (!near.has(i)) { painted.delete(i); live(pics[i], false) } })
    const mid = wrap(Math.round(at))
    if (mid !== shown) { shown = mid; label.textContent = names[mid] }
  }
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting
    if (seen && !raf) { was = 0; raf = requestAnimationFrame(frame) }
    if (!seen) { painted.forEach(i => live(pics[i], false)); painted.clear() }
  }).observe(box)

  box.addEventListener('pointerdown', e => { if (e.button) return; box.setPointerCapture(e.pointerId); held = { x: e.clientX, at, v: 0, last: e.clientX, time: e.timeStamp }; box.classList.add('is-held') })
  box.addEventListener('pointermove', e => {
    if (!held) return
    const dt = Math.max(1, e.timeStamp - held.time)
    held.v = held.v * 0.6 + ((e.clientX - held.last) / dt) * 0.4; held.last = e.clientX; held.time = e.timeStamp
    at = held.at - (e.clientX - held.x) / width()
  })
  const drop = (e: PointerEvent) => {
    if (!held) return
    const fling = e.timeStamp - held.time > 80 ? 0 : held.v
    to = Math.round(at - Math.max(-2, Math.min(2, (fling * 260) / width())))
    held = undefined; box.classList.remove('is-held')
  }
  box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop)
  box.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); to += d } })
  let push = 0, rest = 0
  box.addEventListener('wheel', e => { // sideways on a trackpad; up and down still scrolls the page
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
    e.preventDefault()
    push += e.deltaX; clearTimeout(rest); rest = window.setTimeout(() => (push = 0), 160)
    if (Math.abs(push) > 90) { to += Math.sign(push); push = 0 }
  }, { passive: false })
  moves.forEach(b => b.addEventListener('click', () => { to += Number(b.dataset.rail) }))
}
