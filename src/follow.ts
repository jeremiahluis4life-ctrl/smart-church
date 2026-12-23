// Following a reader (logic): whatever is on screen in words (a Bible chapter, uploaded slides, text), the slide keeps up with the voice.
// Runs on this computer for every few words heard, so it's instant and needs no AI.
import { stem } from './spot.ts'

/** The words of a slide or of speech, ready to compare: no numbers (verse and page numbers aren't read out), endings cut ("believeth" = "believes"). */
export const readable = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).map(stem)

const COMMON = new Set(readable('a an the and or but of to in on at by for from with as is are was were be been am it its he him his she her they them their we us our you your ye thou thee thy i me my that this these those which who whom not no so if then than there shall will should would unto upon into have has had hath do did what when all'))

/** The slides ready to compare. A word counts for more the fewer slides have it; small words count little. Kept until the item changes. */
const made = new Map<string, { words: string[][]; weight: (w: string) => number }>()
function prepare(slides: string[]) {
  const key = slides.join('\n')
  const was = made.get(key)
  if (was) return was
  if (made.size > 12) made.clear()
  const words = slides.map(readable), df = new Map<string, number>()
  for (const s of words) for (const w of new Set(s)) df.set(w, (df.get(w) ?? 0) + 1)
  const out = { words, weight: (w: string) => (COMMON.has(w) ? 0.35 : 1 + 0.5 * Math.log(Math.max(1, slides.length / (df.get(w) ?? 1)) ) / Math.log(slides.length + 1)) }
  made.set(key, out)
  return out
}

/** The best run of `said` inside a slide, in order; skipped, added and changed words cost a little. `end` is where the run stops, counted only if it reaches the last words said. */
function place(said: string[], slide: string[], weight: (w: string) => number) {
  let prev = new Float64Array(slide.length + 1), score = 0, end = -1, n = 0
  let cnt = new Uint8Array(slide.length + 1)
  for (let i = 0; i < said.length; i++) {
    const row = new Float64Array(slide.length + 1), c = new Uint8Array(slide.length + 1)
    for (let j = 1; j <= slide.length; j++) {
      const hit = said[i] === slide[j - 1]
      const d = prev[j - 1] + (hit ? weight(said[i]) : -0.35), up = prev[j] - 0.35, left = row[j - 1] - 0.35, m = Math.max(0, d, up, left)
      row[j] = m
      c[j] = !m ? 0 : m === d ? cnt[j - 1] + +hit : m === up ? cnt[j] : c[j - 1]
      if (i >= said.length - 2 && m > score) { score = m; end = j; n = c[j] }
    }
    prev = row; cnt = c
  }
  return { score, end, n }
}

/**
 * Where the reader is: `said` is everything heard since slide `index` came up. The last words are looked for in every slide of the item,
 * so it doesn't matter what was read before them: skipping to the end, stopping early, jumping ahead and going back all work.
 * `versions` are the same verses in other Bibles, for a reader holding one of those.
 * `to` is the slide to go to; `reading` is true while the words follow the item.
 */
export function followReader(said: string, slides: string[], index: number, versions: string[][] = []): { to?: number; reading: boolean } {
  const all = readable(said)
  if (all.length < 3 || !slides[index]) return { reading: false }
  const tail = all.slice(-9)
  const at = [slides, ...versions].map(v => prepare(v)).map(({ words, weight }) => words.map(s => ({ ...place(tail, s, weight), slide: s })))
    .reduce((a, b) => a.map((x, i) => (b[i]?.score > x.score ? b[i] : x))), here = at[index]
  // The last words of this slide were just said: on to the next.
  const slide = here.slide, ended = here.end >= slide.length - 1 && slide.slice(-2).includes(all[all.length - 1])
  const rival = Math.max(0, ...at.map((x, i) => (i === index ? 0 : x.score)))
  if (ended && here.n >= Math.min(3, slide.length) && here.score >= Math.min(END, slide.length * 0.6) && here.score >= rival) return { to: index + 1 < slides.length ? index + 1 : undefined, reading: true }
  // Another slide fits the last words clearly better than this one and every other: the reader is there. The next one needs less proof.
  let best = -1
  at.forEach((x, i) => { if (i !== index && (best < 0 || x.score > at[best].score)) best = i })
  if (best >= 0) {
    const b = at[best], second = Math.max(here.score, ...at.map((x, i) => (i === best ? 0 : x.score))), near = best === index + 1
    const whole = Math.min(near ? 3 : 4, b.slide.length)
    if (b.n >= whole && b.score >= (near ? NEAR : FAR) && b.score >= second + (near ? 0.8 : 1.3)) return { to: best, reading: true }
  }
  return { reading: here.n >= 4 && here.score >= 2.5 }
}
const END = 2.4, NEAR = 3, FAR = 4.2

/** Lines printed on most pages of a presentation (a footer, the church's name, a page number) are left out: nobody reads those. */
export function withoutFooters(pages: string[][]) {
  const key = (l: string) => l.replace(/\d+/g, '#').trim(), count = new Map<string, number>()
  for (const p of pages) for (const k of new Set(p.map(key))) count.set(k, (count.get(k) ?? 0) + 1)
  return pages.map(p => p.filter(l => pages.length < 3 || count.get(key(l))! <= pages.length / 2).join('\n'))
}
