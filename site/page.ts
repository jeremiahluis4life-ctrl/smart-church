// The landing page's moving parts. It uses the app's own backgrounds and Bible search, so the page shows the real thing.
// Built into site/assets/page.js by `npm run site`; run that after changing this file.
import { draw } from '../src/shaders'
import { parseRef, passage, searchIn, type BibleData } from '../src/bible'
import { findLoose, findMove, findRefs, prepareBible } from '../src/spot'
import { dust } from '../src/dust'
import { curve } from './curve'
import { hear as openMic, type Ears } from './ears'

const $ = <T extends Element = HTMLElement>(s: string, from: ParentNode = document) => from.querySelector<T>(s)!
const $$ = <T extends Element = HTMLElement>(s: string, from: ParentNode = document) => [...from.querySelectorAll<T>(s)]
const calm = matchMedia('(prefers-reduced-motion: reduce)')

// ---------- Backgrounds ----------
const COLORS: Record<string, [string, string]> = {
  dust: ['#f5b85a', '#140c07'], sunrise: ['#ffc477', '#1d2350'], northern: ['#3df0a4', '#8a5cff'], candle: ['#ff9a3c', '#120805'], heaven: ['#f7c9a0', '#2b5ea6'],
  silk: ['#e7b98c', '#3a1626'], chapel: ['#ffc56b', '#150f14'], heavens: ['#e8a07c', '#2a4a9c'], sea: ['#ff9d5c', '#1b2452'], ember: ['#ff7a2e', '#0c0504'],
  gold: ['#d9a648', '#0e2a26'], peaks: ['#f4b98f', '#2f4a72'], cross: ['#ffd08a', '#0f1430'], bokeh: ['#ffb347', '#120a1f'], fluted: ['#ff8a5c', '#3a3fc4'], deep: ['#5fe0e6', '#03202f'],
}
const stops = new Map<HTMLCanvasElement, () => void>()
function paint(c: HTMLCanvasElement, id: string) {
  stops.get(c)?.()
  stops.set(c, draw(c, id, COLORS[id]))
}
dust($('.logo'), 500)
$$<HTMLCanvasElement>('canvas[data-bg]').forEach(c => paint(c, c.dataset.bg!))

// ---------- A slide ----------
/** Words come into focus one after another, as they do in the app. */
function words(el: HTMLElement, text: string, label = '') {
  el.replaceChildren(...text.split('\n').flatMap((line, l) => [...(l ? [document.createElement('br')] : []), ...line.split(' ').flatMap(w => { const s = document.createElement('span'); s.textContent = w; return [s, ' '] })]))
  $$('span', el).forEach((s, i, all) => s.style.setProperty('--i', String(Math.min(i, 24) * Math.min(1, 24 / all.length))))
  if (label) { const s = document.createElement('small'); s.textContent = label; el.append(s) }
  const n = text.length
  el.style.setProperty('--size', `${n < 45 ? 6.4 : n < 90 ? 5.2 : n < 170 ? 4.3 : n < 280 ? 3.5 : 2.8}cqw`)
}

// ---------- The hero: a projector you can use ----------
const room = $('.room'), title = $('h1', room), said = $('.slide__said', room), input = $<HTMLInputElement>('.desk input'), note = $('.desk__note'), wipe = $<HTMLButtonElement>('.desk__clear')
type Show = { text: string; label?: string }
const START: Show[] = [
  { text: '' }, // the headline
  { text: 'The LORD is my shepherd; I shall not want.', label: 'Psalm 23:1 KJV' },
  { text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.' },
  { text: 'Be still, and know that I am God: I will be exalted among the heathen, I will be exalted in the earth.', label: 'Psalm 46:10 KJV' },
]
let at = 0, verse: { chapter: string[]; name: string; n: number } | undefined, bible: Promise<BibleData> | undefined, turn = 0
function show(s: Show) {
  title.classList.toggle('sr', !!s.text)
  said.hidden = !s.text
  if (s.text) words(said, s.text, s.label)
  else { title.style.animation = 'none'; void title.offsetWidth; title.style.animation = '' }
  said.classList.toggle('is-verse', !!s.label)
}
const showVerse = () => verse && show({ text: verse.chapter[verse.n - 1], label: `${verse.name}:${verse.n} KJV` })
type Ref = NonNullable<ReturnType<typeof parseRef>>
let ready: BibleData | undefined // all of it, for finding a verse by its words
const get = (url: string): Promise<BibleData> => fetch(url).then(r => { if (!r.ok) throw Error(String(r.status)); return r.json() })
const load = () => (bible ??= get('app/bibles/KJV.json').then(b => (ready = b)).catch(e => { bible = undefined; throw e }))
// A reference needs only its own book, which is about 30 times smaller
const have = new Map<string, BibleData>(), coming = new Map<string, Promise<BibleData>>()
const book = (id: string) => {
  if (!coming.has(id)) coming.set(id, get(`assets/kjv/${id}.json`).then(b => { have.set(id, b); return b }).catch(e => { coming.delete(id); throw e }))
  return coming.get(id)!
}
const LOST = 'The Bible didn’t load. Check your internet and try again'
const tell = (s = '') => { note.textContent = s; room.classList.toggle('is-told', !!s) }
/** Puts a reference on the screen, or says why it can't. */
function open(b: BibleData, ref: Ref) {
  const chapter = b.books.find(x => x.id === ref.book.id)?.chapters[ref.chapter - 1], hit = chapter && passage(ref, chapter, 'KJV')
  if (!chapter || !hit) return void tell(`${ref.book.name} has no ${ref.chapter}${ref.from ? `:${ref.from}` : ''}`)
  verse = { chapter, name: `${ref.book.name} ${ref.chapter}`, n: ref.from ?? 1 }
  showVerse()
  return true
}
/** The same for the voice: at once if the book is here, or as soon as it is. */
function put(ref: Ref) {
  const mine = ++turn, b = ready ?? have.get(ref.book.id)
  if (b) return void open(b, ref)
  book(ref.book.id).then(b => { if (mine === turn) open(b, ref) }, () => { if (mine === turn) tell(LOST) })
}
const took = $<HTMLOutputElement>('.desk output')
function find(q: string) {
  const mine = ++turn, ref = parseRef(q)
  tell(); took.value = ''; wipe.hidden = !q
  if (!q.trim()) { verse = undefined; at = 0; return show(START[0]) }
  if (!ref && (q.trim().length < 4 || (/\d/.test(q) && q.trim().length < 12))) return
  const go = (b: BibleData) => {
    const from = performance.now()
    if (ref ? open(b, ref) : (() => { const hit = searchIn(b, q.trim(), 1)[0]; return hit ? open(b, parseRef(hit.ref)!) : void tell('No verse with those words') })()) {
      const ms = performance.now() - from
      took.value = ms < 1 ? 'found in under 1 ms' : `found in ${Math.round(ms)} ms`
    }
  }
  const here = ready ?? (ref && have.get(ref.book.id))
  if (here) return go(here)
  tell('Opening the Bible…')
  ;(ref ? book(ref.book.id) : load()).then(b => { if (mine === turn) { tell(); go(b) } }, () => { if (mine === turn) tell(LOST) })
}
const early = () => ['JHN', 'PSA', 'ROM'].forEach(id => void book(id).catch(() => {})) // the examples beside the box
if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) addEventListener('load', () => setTimeout(early, 400))
input.addEventListener('focus', early, { once: true })
let typing = 0
input.addEventListener('input', () => { clearTimeout(typing); find(input.value) })
$('.desk').addEventListener('submit', e => { e.preventDefault(); find(input.value); if (matchMedia('(pointer: coarse)').matches) input.blur() })
wipe.addEventListener('click', () => { input.value = ''; find(''); input.focus() })
// The short ways to write a verse type themselves
$$<HTMLButtonElement>('.quick button').forEach(b => b.addEventListener('click', () => {
  clearTimeout(typing)
  const all = b.textContent!.trim()
  const key = (n: number) => { input.value = all.slice(0, n); if (n < all.length) typing = window.setTimeout(() => key(n + 1), 70); else find(all) }
  key(calm.matches ? all.length : 1)
}))
function step(by: number) {
  if (verse) { verse.n = Math.min(verse.chapter.length, Math.max(1, verse.n + by)); return showVerse() }
  at = (at + by + START.length) % START.length
  show(START[at])
}
$$<HTMLButtonElement>('.desk [data-step]').forEach(b => b.addEventListener('click', () => step(Number(b.dataset.step))))

// ---------- Say a verse: the app's own listening, and the app's own code to find the verse in the words ----------
const mic = $<HTMLButtonElement>('.mic')
let ears: Ears | undefined, quiet = 0, plain: { ref: string; text: string }[] | undefined
const bare = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()} `
/** The verse with the last words just said, five or more in a row. */
function quoted(said: string, b: BibleData) {
  plain ??= b.books.flatMap(k => k.chapters.flatMap((c, i) => c.map((t, v) => ({ ref: `${k.id} ${i + 1}:${v + 1}`, text: bare(t) }))))
  const all = bare(said).trim().split(' ')
  for (let n = Math.min(12, all.length); n >= 5; n--) {
    const run = ` ${all.slice(-n).join(' ')} `, hits = plain.filter(v => v.text.includes(run))
    if (hits.length === 1 || (hits.length && n > 7)) return hits[0].ref
  }
}
let did = '' // what this sentence has already done, so it isn't done again as more of it is heard
let settle = 0
// “John chapter 3…” and “next…” may go on (“verse 16”, “chapter”): they count once the words have stood still for a moment
const soon = (said: string) => { if (!/\b(?:verses?|chapter)$/i.test(said.trim())) settle = window.setTimeout(() => ears && hearing(said, true), findMove(said) ? 450 : 1000) }
function hearing(said: string, last: boolean) {
  clearTimeout(settle)
  tell(`“${said.trim().slice(-90)}”`)
  const refs = findRefs(said), r = refs.at(-1)
  const ref = typeof r === 'string' ? parseRef(r) : undefined
  if (ref && !ref.from && !last) return soon(said)
  if (ref) { if (did !== r) { did = r!; put(ref) } return }
  const move = findMove(said)
  if (move) {
    if (did) return
    if (!last) return soon(said)
    did = 'move'
    if ('step' in move) step(move.step)
    else if ('act' in move) { if (move.act === 'clear') { verse = undefined; at = 0; show(START[0]) } }
    else if (verse) { const m = parseRef(verse.name)!; put('verse' in move ? { ...m, from: move.verse } : { ...m, chapter: 'chapter' in move ? move.chapter : Math.max(1, m.chapter + move.chapterStep) }) }
    return
  }
  if (!ready || did || said.trim().split(/\s+/).length < 5) return
  const q = quoted(said, ready) ?? (last ? findLoose(said, ready) : null), found = q && parseRef(q.replace(/^\S+(?= \d+:)/, id => ready!.books.find(k => k.id === id)?.name ?? id))
  if (found) { did = q!; put(found) }
}
function deaf(why = '') {
  ears?.stop()
  ears = undefined
  clearTimeout(quiet); clearTimeout(most); clearTimeout(settle)
  mic.ariaPressed = 'false'; $('span', mic).textContent = 'Say “open John 3:16”'; room.classList.remove('is-hearing', 'is-opening')
  tell(why)
}
const WHY = { mic: 'Allow the microphone from the icon beside the page address, then try again', none: 'No microphone found', net: 'The AI couldn’t be reached. Check your internet and try again' }
let most = 0
function listen() {
  const later = () => { clearTimeout(quiet); quiet = window.setTimeout(() => deaf(), 45_000) } // nothing said for a while: the microphone goes off by itself
  did = ''
  ears = openMic({
    ready: () => { room.classList.remove('is-opening'); tell('Say “open John 3:16”, then “next verse”'); later() },
    words: (text, last) => { later(); hearing(text, last); if (last) did = '' },
    level: v => mic.style.setProperty('--level', v.toFixed(2)),
    fail: why => deaf(WHY[why]),
  })
  // shortcut: three minutes a go, as every visitor uses the church's AI allowance; count per visitor on the server if it gets busy
  most = window.setTimeout(() => deaf('Stopped after 3 minutes. Press to go on'), 180_000)
  mic.ariaPressed = 'true'; $('span', mic).textContent = 'Stop'; room.classList.add('is-hearing', 'is-opening')
  tell('Opening the microphone…')
  load().then(b => prepareBible(b, false), () => ears && deaf(LOST))
}
mic.addEventListener('click', () => (ears ? deaf() : listen()))
document.addEventListener('visibilitychange', () => { if (document.hidden && ears) deaf() })

// The light on the wall and the floor is the screen's own picture, copied small and soft. Three separate drawings could disagree, and blurring them full size is slow
const lit = $<HTMLCanvasElement>('.screen canvas', room), glow = $<HTMLCanvasElement>('.room__light'), floor = $<HTMLCanvasElement>('.floor canvas'), tiny = document.createElement('canvas')
tiny.width = 48; tiny.height = 20
const [gx, fx, sx] = [glow, floor, tiny].map(c => c.getContext('2d')!)
gx.filter = 'blur(5px)'; fx.filter = 'blur(1.5px)'
let shine = 0, then = 0
const light = (now: number) => {
  shine = requestAnimationFrame(light)
  if (now - then < 50 || lit.width < 2) return
  then = now
  sx.drawImage(lit, 0, 0, 48, 20)
  gx.clearRect(0, 0, 160, 68); gx.drawImage(tiny, 18, 7.5, 124, 53)
  fx.setTransform(1, 0, 0, -1, 0, 136); fx.clearRect(0, 0, 320, 136); fx.drawImage(lit, 5, 0, 310, 136)
}
new IntersectionObserver(([e]) => { cancelAnimationFrame(shine); if (e.isIntersecting) shine = requestAnimationFrame(light) }).observe(room)
const looks = $$<HTMLButtonElement>('.looks button')
const look = (b: HTMLButtonElement) => { looks.forEach(x => { x.ariaChecked = String(x === b); x.tabIndex = x === b ? 0 : -1 }); $$<HTMLCanvasElement>('canvas.is-live', room).forEach(c => paint(c, b.value)) }
looks.forEach((b, i) => {
  b.addEventListener('click', () => look(b))
  b.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); const n = looks[(i + d + looks.length) % looks.length]; n.focus(); look(n) } })
})

// ---------- The AI hears a line and the verse comes up ----------
const HEARD: Show[] = [
  { text: 'Be still, and know that I am God: I will be exalted among the heathen, I will be exalted in the earth.', label: 'Psalm 46:10 KJV' },
  { text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.', label: 'John 3:16 KJV' },
  { text: 'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.', label: 'John 3:17 KJV' },
]
const hear = $('.hear'), lines = $$<HTMLButtonElement>('.hear__line'), heard = $('.hear .slide__said')
let saying = 0
lines.forEach(l => { const t = l.textContent!.trim(); l.ariaLabel = t; l.replaceChildren(...t.split(' ').flatMap(w => { const s = document.createElement('span'); s.textContent = w; return [s, ' '] })) })
function say(i: number, auto = false) {
  clearTimeout(saying)
  lines.forEach((l, k) => { l.ariaPressed = String(k === i); $$('span', l).forEach(s => s.classList.toggle('is-said', k === i && calm.matches)) })
  const spans = $$('span', lines[i])
  const next = (k: number) => {
    if (k < spans.length && !calm.matches) { spans[k].classList.add('is-said'); saying = window.setTimeout(() => next(k + 1), 210); return }
    words(heard, HEARD[i].text, HEARD[i].label)
    if (auto && !calm.matches) saying = window.setTimeout(() => say((i + 1) % HEARD.length, true), 5200)
  }
  next(0)
}
lines.forEach((l, i) => l.addEventListener('click', () => say(i)))
new IntersectionObserver(([e]) => { if (e.isIntersecting) say(0, true); else clearTimeout(saying) }, { threshold: 0.4 }).observe(hear)

// ---------- Dark and light, by dragging ----------
const both = $('.both')
$<HTMLInputElement>('input', both).addEventListener('input', e => both.style.setProperty('--at', `${(e.target as HTMLInputElement).value}%`))

// ---------- The backgrounds, on a curved wall around you ----------
curve($('.curve'), (c, on) => { if (on) paint(c, c.dataset.look!); else { stops.get(c)?.(); stops.delete(c) } }, calm)

// ---------- One press, every screen ----------
const outs = $$('.outs__pic'), OUTS = 4
let slide = 0
$$<HTMLButtonElement>('[data-out]').forEach(b => b.addEventListener('click', () => {
  slide = (slide + Number(b.dataset.out) + OUTS) % OUTS
  outs.forEach(o => $$<HTMLImageElement>('img', o).forEach((img, i) => { img.loading = 'eager'; img.classList.toggle('is-on', i === slide); img.ariaHidden = String(i !== slide) }))
}))

// ---------- Create account | Sign in ----------
const tabs = $$<HTMLButtonElement>('.pill [role=tab]')
const pick = (i: number) => {
  tabs.forEach((t, k) => { t.ariaSelected = String(k === i); t.tabIndex = k === i ? 0 : -1 })
  $('.pill').style.setProperty('--k', String(i))
  $$('.account__pic').forEach((p, k) => { p.classList.toggle('is-on', k === i); p.toggleAttribute('inert', k !== i) })
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => pick(i))
  t.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { pick(1 - i); tabs[1 - i].focus() } })
})

// ---------- Menu on small screens ----------
const nav = $('.nav'), menu = $<HTMLButtonElement>('.nav__menu')
const toggle = (on: boolean) => { nav.classList.toggle('is-open', on); menu.ariaExpanded = String(on); menu.ariaLabel = on ? 'Close menu' : 'Open menu' }
menu.addEventListener('click', () => toggle(menu.ariaExpanded !== 'true'))
document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { toggle(false); menu.focus() } })
document.addEventListener('pointerdown', e => { if (!nav.contains(e.target as Node)) toggle(false) })
$$('.nav a').forEach(a => a.addEventListener('click', () => toggle(false)))
nav.addEventListener('focusout', e => { if (e.relatedTarget && !nav.contains(e.relatedTarget as Node)) toggle(false) })

// ---------- Pictures open larger ----------
const zoom = $<HTMLDialogElement>('.zoom'), big = $<HTMLImageElement>('img', zoom)
$$<HTMLButtonElement>('.shot').forEach(b => b.addEventListener('click', () => { const i = $<HTMLImageElement>('img', b); big.src = i.currentSrc; big.alt = i.alt; zoom.showModal() }))
zoom.addEventListener('click', e => { if (e.target !== big) zoom.close() })

// ---------- The name at the foot: S M Λ T, each to its own length, all in one thickness. The links hang under the short ones ----------
const foot = $('.foot__name'), cols = $$('.foot__col', foot)
/** Each letter is drawn `w` wide, `h` long and `t` thick: only the stems lengthen, so nothing looks squeezed. */
const slab = (x1: number, y1: number, x2: number, y2: number, t: number) => `M${x1} ${y1}h${t}L${x2 + t} ${y2}h${-t}Z`
const lean = (run: number, h: number, t: number) => t * Math.hypot(1, run / h) // how wide a leaning stroke is cut, to look as thick as an upright one
const LETTERS: ((w: number, h: number, t: number) => string)[] = [
  (w, h, t) => { const l = t / 2, r = w - l, rx = (w - t) / 2, ry = Math.min(rx, (h - t) / 4), m = h / 2; return `M${r} ${l + ry}A${rx} ${ry} 0 0 0 ${l} ${l + ry}V${m - ry}A${rx} ${ry} 0 0 0 ${w / 2} ${m}A${rx} ${ry} 0 0 1 ${r} ${m + ry}V${h - l - ry}A${rx} ${ry} 0 0 1 ${l} ${h - l - ry}` },
  (w, h, t) => { const d = h * 0.6, k = Math.min(w / 2, lean(w / 2 - t, d, t)); return slab(0, 0, 0, h, t) + slab(w - t, 0, w - t, h, t) + slab(0, 0, w / 2 - k / 2, d, k) + slab(w - k, 0, w / 2 - k / 2, d, k) },
  (w, h, t) => { const k = lean(w / 2 - t / 2, h, t); return slab(w / 2 - k / 2, 0, 0, h, k) + slab(w / 2 - k / 2, 0, w - k, h, k) },
  (w, h, t) => slab(0, 0, 0, t, w) + slab(w / 2 - t / 2, 0, w / 2 - t / 2, h, t),
]
const stretch = () => {
  const box = foot.getBoundingClientRect(), t = box.width * 0.06, p = calm.matches ? 1 : Math.min(1, Math.max(0, (innerHeight - box.top) / box.height))
  cols.forEach((c, i) => {
    const path = $<SVGPathElement>('path', c), under = c.querySelector('div'), w = c.clientWidth
    const full = box.height - (under ? under.offsetHeight : 0), least = Math.min(full, w * 0.7) // every column ends on the same line
    const k = Math.min(1, Math.max(0, p * 1.7 - 0.25 - i * 0.15)), h = least + (full - least) * (1 - (1 - k) ** 3)
    path.setAttribute('d', LETTERS[i](w, h, t))
    if (i === 0) path.style.strokeWidth = `${t}px`
    if (under) under.style.transform = `translateY(${h}px)`
  })
}
let due = 0
const restretch = () => { due ||= requestAnimationFrame(() => { due = 0; stretch() }) }
addEventListener('scroll', restretch, { passive: true }); new ResizeObserver(restretch).observe(foot); void document.fonts.ready.then(restretch); stretch()
