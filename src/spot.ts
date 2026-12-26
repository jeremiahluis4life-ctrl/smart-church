// Spots scripture in what the preacher says, instantly and offline: spoken references ("John chapter 3 verse 16")
// and quoted Bible words ("for God so loved the world"). Verses described by meaning go to the AI (listen.ts).
import { BOOKS, type BibleData } from './bible.ts'

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const W = `(?:${[...ONES, ...TENS.filter(Boolean), 'hundred', 'and'].join('|')})`

const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth']
const TENTHS = TENS.map(t => t.replace(/y$/, 'ieth'))
const ORDINAL = new RegExp(`(?<!hundred\\s(?:and\\s)?)\\b(?:(?:(${TENS.filter(Boolean).join('|')})[\\s-]+)?(${NTH.join('|')})|(${TENTHS.filter(Boolean).join('|')})|(\\d{1,3})(?:st|nd|rd|th))\\s+(verse|chapter)\\b`, 'gi')

/** "the seventh verse" → "the verse 7", then "chapter twenty-three verse one" → "chapter 23 verse 1"; "a hundred and nineteen" → 119. */
export function spokenToDigits(text: string) {
  // "13 verse for" is verse four, but "verse for verse" isn't
  return text.replace(/(\d\s+verse\s+)(for|to|too|won|ate)\b(?!\s+(?:verse|\d))/gi, (_, v, n) => v + { for: 4, to: 2, too: 2, won: 1, ate: 8 }[n.toLowerCase() as 'for']).replace(ORDINAL, (_, ten = '', nth = '', tenth = '', n, what) => `${what} ${n ?? (tenth ? TENTHS.indexOf(tenth.toLowerCase()) * 10 : Math.max(0, TENS.indexOf(ten.toLowerCase())) * 10 + NTH.indexOf(nth.toLowerCase()) + 1)}`).replace(new RegExp(`\\b(?:a\\s+)?${W}(?:[\\s-]+${W})*\\b`, 'gi'), run => {
    const words = run.toLowerCase().split(/[\s-]+/).filter(w => w !== 'a' && w !== 'and')
    if (!words.length) return run
    // Consecutive numbers stay apart: "three sixteen" is 3 16, "twenty three" is 23, "one hundred and nineteen" is 119.
    const nums: number[] = []
    let cur: number | null = null, last = ''
    for (const w of words) {
      const o = ONES.indexOf(w), t = TENS.indexOf(w)
      if (w === 'hundred') { cur = (cur || 1) * 100; last = 'h'; continue }
      if (t > 0) { if (cur !== null && cur % 100) { nums.push(cur); cur = null } cur = (cur ?? 0) + t * 10; last = 't'; continue }
      if (cur !== null && (last === 'o' || (last === 't' && o >= 10))) { nums.push(cur); cur = null }
      cur = (cur ?? 0) + o; last = 'o'
    }
    if (cur !== null) nums.push(cur)
    return (run.match(/^\s*/)?.[0] ?? '') + nums.join(' ')
  })
}

const EVERYDAY = /^(?:mark|acts|act|job|numbers|judges|ruth|root|roots|roof|john|james|jude|daniel|joel|amos|titus|kings|esther|hosea|jonah|micah|palm|palms|sam|matt|roman|romance|filipino|filipinos|hebrew)$/i

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// "1 John" may be said "first John", "1st John" or "one John" (already a digit by then).
const bookPattern = (name: string) => {
  const m = name.match(/^([123]) (.+)$/)
  const rest = esc(m ? m[2] : name).replace(/ /g, '\\s+')
  if (!m) return rest
  const ord = ['', 'first|1st', 'second|2nd', 'third|3rd'][Number(m[1])]
  return `(?:${m[1]}|${ord})\\s+${rest}`
}
// How book names come out of speech recognition when it mishears them ("root 1" is Ruth 1).
const SOUNDS: Record<string, string[]> = {
  GEN: ['genisis', 'jenesis', 'genesys', 'genesis\'s'], DEU: ['duteronomy', 'deuteronomie'], RUT: ['root', 'roots', 'rooth', 'roof', 'ruth\'s'], JOB: ['jobe', 'job\'s'],
  PSA: ['psalms', 'palm', 'palms', 'psalm\'s', 'sam', 'salm', 'salms'], PRO: ['proverb', 'provers'], ECC: ['ecclesiastics', 'ecclesiastic', 'ecclesiastes\'s'],
  SNG: ['song of solomon', 'songs of solomon', 'song of songs'], ISA: ['isiah', 'isaya', 'isaiah\'s'], LAM: ['lamentation'], EZK: ['ezekial', 'ezekiel\'s'],
  NEH: ['nehemia'], HAB: ['habakuk', 'habbakuk', 'habakkuk\'s'], ZEC: ['zachariah', 'zacharia'], MAL: ['malachai', 'malaki'],
  MAT: ['mathew', 'matthews', 'matt'], JHN: ['john\'s'], ACT: ['act', 'acts\''], ROM: ['roman', 'romance'], GAL: ['galatian', 'galations'], EPH: ['ephesian', 'efesians'],
  PHP: ['phillipians', 'philipians', 'philippian', 'filipinos', 'filipino'], COL: ['colossian', 'collossians'], HEB: ['hebrew'], REV: ['revelations', 'revelation\'s'],
  '1CO': ['1 corinthian'], '2CO': ['2 corinthian'], '1TH': ['1 thessalonian'], '2TH': ['2 thessalonian'],
}
const NAMES = [...BOOKS.map(b => ({ b, re: bookPattern(b.name) })), ...Object.entries(SOUNDS).flatMap(([id, said]) => said.map(n => ({ b: BOOKS.find(b => b.id === id)!, re: bookPattern(n) })))]
  .sort((x, y) => y.re.length - x.re.length) // "1 John" before "John"
const BOOK = `(${NAMES.map(n => n.re).join('|')})`
const TO = `(?:\\s*(?:-|–|to|through|and)\\s*(\\d{1,3}))?`
const REF = new RegExp(
  `\\b${BOOK}\\s*(?:,\\s*)?(?:chapter\\s+)?(\\d{1,3})(?:(?:\\s*(?::|\\.|[,.]?\\s*(?:(?:and|then|now)\\s+)*(?:from\\s+)?(?:the\\s+)?(?:verses?|vs?\\.?))\\s*|\\s+)(\\d{1,3})${TO})?`,
  'gi',
)

// The book said last: "chapter 3 of Luke", "verse 7 of Luke 3".
const OF = `\\s+(?:of|in|from)\\s+(?:the\\s+)?(?:book\\s+of\\s+)?${BOOK}\\b`
const CH_OF = new RegExp(`\\bchapter\\s+(\\d{1,3})${OF}(?!\\s+(?:chapter\\s+)?\\d)`, 'gi')
const V_OF = new RegExp(`\\bverses?\\s+(\\d{1,3})${TO}${OF}\\s+(?:chapter\\s+)?(\\d{1,3})\\b`, 'gi')

/** Every reference in the text, as "Book chapter:verse–verse" (verse left off for a whole chapter). */
export const findRefs = (said: string) => findRefsAt(said).map(r => r.ref)

/** Each reference with the words said after it. */
export function findRefsAt(said: string) {
  const text = spokenToDigits(said).replace(CH_OF, '$2 chapter $1').replace(V_OF, (_, v, to, book, ch) => `${book} ${ch}:${v}${to ? `-${to}` : ''}`)
  const out: { ref: string; after: string }[] = []
  for (const m of text.matchAll(REF)) {
    const whole = m[0].toLowerCase()
    // "Genesis 2" is clearly scripture, but a bare "Mark 5" or "John 2" is too easily ordinary speech: those need "chapter" or a verse.
    // …unless asked for: "open John 3", "turn to Mark 5", "read from John 2".
    const asked = /\b(?:open|opening|turn(?:ing)? to|go(?:ing)? to|read(?:ing)?(?: from)?|book of|in)\s*$/i.test(text.slice(0, m.index))
    // …or said on its own: "John 1." ends there, while "Mark 5 people" goes on.
    const alone = /^[A-Z1-3]/.test(m[1].trim()) && /^\s*(?:[.,!?;]|$)/.test(text.slice((m.index ?? 0) + m[0].length)) // the verb "mark" isn't capitalised
    if (!m[3] && !whole.includes('chapter') && !asked && !alone && EVERYDAY.test(m[1].trim())) continue
    const said = m[1].toLowerCase().replace(/\s+/g, ' ').replace(/^(first|1st)/, '1').replace(/^(second|2nd)/, '2').replace(/^(third|3rd)/, '3')
    const book = NAMES.find(n => new RegExp(`^${n.re}$`, 'i').test(said))?.b
    if (!book) continue
    const ch = Number(m[2]), v = m[3] && Number(m[3]), to = m[4] && Number(m[4])
    out.push({ ref: `${book.name} ${ch}${v ? `:${v}${to && to > v ? `-${to}` : ''}` : ''}`, after: text.slice((m.index ?? 0) + m[0].length) })
  }
  return out
}

export type Move = { step: number } | { verse: number; to?: number } | { chapter: number } | { chapterStep: number } | { act: 'clear' | 'show' }

// Polite and filler words people wrap a command in: "okay, go back please" is "back".
const FILLER = /\b(?:please|pls|now|okay|ok|alright|right|so|and|then|lets|let|us|can|could|would|will|you|me|for|go|to|the|a|an|just|again|yes|yeah|kindly|quickly|it|that|this|there|church|brethren|operator|media|team|sir|ma|uh|um|oh|hey|lord)\b/g
const NEXT = /^(?:next|next one|forward|forwards|ahead|on|onward|onwards|continue|proceed|advance|keep going|carry on|move on|move forward|move|further|down|after|following|skip)$/
const PREV = /^(?:back|backward|backwards|back up|previous|previous one|before|rewind|return|reverse|up|last one|go back|move back)$/
// Only words that can't be preaching ("Stop it!", "Enough.", "Show me."): the AI works out the rest.
const CLEAR = /^(?:clear|clear screen|blank|blank screen|hide screen|take down|take off screen|clear out)$/
const SHOW = /^(?:show|show on screen|display|project|put up|put on screen|bring up|on screen)$/

/** A spoken command for the passage on screen: "next", "go back", "verse 4", "chapter 5", "next chapter", "clear the screen". */
export function findMove(said: string): Move | undefined {
  const s = spokenToDigits(said).toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim()
  if (/\b(?:next|following) chapter\b/.test(s)) return { chapterStep: 1 }
  if (/\b(?:previous|last) chapter\b|\bchapter before\b|\bback a chapter\b/.test(s)) return { chapterStep: -1 }
  const short = s.split(' ').length <= 6
  if (short && /\b(?:next|following) (?:1|scripture|line)\b/.test(s)) return { step: 1 } // "our next scripture is found in…" is an announcement
  if (short && /\b(?:previous|last) (?:1|scripture|line)\b/.test(s)) return { step: -1 }
  if (/\b(?:next|following) (?:verse|slide)s?\b|\bverse after\b|\bforward a verse\b/.test(s)) return { step: 1 }
  if (/\b(?:previous|last) (?:verse|slide)s?\b(?! (?:of|in|from)\b)|\bverse before\b|\bback (?:a|one) verse\b/.test(s)) return { step: -1 }
  if (/\b(?:beginning of the chapter|from the top)\b/.test(s)) return { verse: 1 }
  const v = /\b(?:verses?|vs)\s+(\d{1,3})(?:\s*(?:-|to|through|till|until)\s*(\d{1,3}))?/.exec(s)
  if (v) return { verse: +v[1], to: v[2] ? +v[2] : undefined }
  const c = /(?<!\b(?:new|another|my|your|our|his|her|their|a) )\bchapter\s+(\d{1,3})\b(?! (?:of|in) (?:my|your|our|his|her|their|life|a)\b)/.exec(s) // not "a new chapter 3 in your life"
  if (c) return { chapter: +c[1] }
  // A bare word ("next", "go back", "stop") only counts said on its own, not inside a sentence like "next Sunday we…".
  if (!short) return
  const core = s.replace(FILLER, ' ').replace(/\s+/g, ' ').trim()
  if (NEXT.test(core)) return { step: 1 }
  if (PREV.test(core)) return { step: -1 }
  if (CLEAR.test(core)) return { act: 'clear' }
  if ((SHOW.test(core) && !/\bshow (?:me|us)\b/.test(s)) || s === 'go live') return { act: 'show' }
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
const COMMON = new Set('that this with have from they will your were what there their them then when unto into upon which about would could should going because'.split(' '))
// Every verse, and for each three words in a row the verses that have them, so a check looks at a handful of verses, not 31,000.
type Flat = { verses: { ref: string; text: string }[]; tri: Map<string, number[]> }
const flat = new WeakMap<BibleData, Flat>()
/** Built a book at a time: all at once, the app stands still for seconds on a slower computer. */
function* flatIndex(bible: BibleData) {
  const ix: Flat = { verses: [], tri: new Map() }
  for (const b of bible.books) {
    const name = BOOKS.find(x => x.id === b.id)?.name ?? b.name
    b.chapters.forEach((ch, c) => ch.forEach((t, v) => {
      if (!t) return
      const k = ix.verses.push({ ref: `${name} ${c + 1}:${v + 1}`, text: ` ${plain(t)} ` }) - 1
      const w = plain(t).split(' ')
      for (let j = 0; j + 2 < w.length; j++) {
        const key = `${w[j]} ${w[j + 1]} ${w[j + 2]}`, list = ix.tri.get(key)
        if (!list) ix.tri.set(key, [k]); else if (list.at(-1) !== k) list.push(k)
      }
    }))
    yield
  }
  flat.set(bible, ix)
  return ix
}
const finish = <T>(steps: Generator<unknown, T>) => { let x = steps.next(); while (!x.done) x = steps.next(); return x.value }
/** Gets a Bible ready to be recognised while the app stays usable: `quoted` word for word, else in other wordings. */
export async function prepareBible(bible: BibleData, quoted: boolean) {
  if (isPrepared(bible, quoted) || building.has(bible)) return
  building.add(bible)
  for (const _ of { [Symbol.iterator]: () => (quoted ? flatIndex(bible) : looseIndex(bible)) }) await new Promise(r => setTimeout(r, 15))
  building.delete(bible)
}
const building = new WeakSet<BibleData>()
export const isPrepared = (bible: BibleData, quoted: boolean) => (quoted ? flat : loose).has(bible)

/** A verse the preacher is quoting word for word: at least `min` words in a row (three of them real words) that match one verse. Best (longest) match wins. */
export function findQuoted(said: string, bible: BibleData, min = 7) {
  const ix = flat.get(bible) ?? finish(flatIndex(bible))
  const words = plain(said).split(' ').filter(Boolean)
  // Longest run first, so "for God so loved the world that he gave" beats a common six-word phrase.
  for (let len = Math.min(words.length, 14); len >= min; len--)
    for (let i = words.length - len; i >= 0; i--) {
      const ws = words.slice(i, i + len)
      if (ws.filter(w => w.length > 3 && !COMMON.has(w)).length < 3) continue // everyday phrases ("going to the house of the") aren't quotes
      let fewest: number[] | undefined
      for (let j = 0; j + 2 < len; j++) {
        const list = ix.tri.get(`${ws[j]} ${ws[j + 1]} ${ws[j + 2]}`) ?? []
        if (!fewest || list.length < fewest.length) fewest = list
        if (!list.length) break
      }
      const run = ` ${ws.join(' ')} `
      const hits = (fewest ?? []).filter(k => ix.verses[k].text.includes(run))
      if (hits.length === 1 || (hits.length > 1 && len >= 9)) return ix.verses[hits[0]].ref // a short phrase found in many verses is ambiguous
    }
  return null
}

// A verse quoted in another version (NIV, NKJV…): the small words change, the rare ones stay ("fig tree", "vines", "olive", "fields").
// Every verse is scored by the rare words it shares with what was just said, rarer words counting more.
const STOP = new Set('a an and are as at be but by for from had has have he her him his i if in is it its me my no not of on or our she so that the their them then there they this to up us was we were what when which who will with you your shall unto thee thou thy ye hath'.split(' '))
export const stem = (w: string) => w.replace(/(eth|est|ing|ed|es|s)$/, '').replace(/(.)\1$/, '$1').slice(0, 7) // believeth, believes, believed → believ
const content = (s: string) => plain(s).split(' ').filter(w => w.length > 2 && !STOP.has(w)).map(stem)
/** How many of the verse's own words were said in the verse's order. "Open it immediately or wait" has three words of Luke 12:36, but isn't it. */
function inOrder(said: string[], verse: string[]) {
  let was = new Array<number>(verse.length + 1).fill(0)
  for (const w of said) {
    const row = [0]
    verse.forEach((v, j) => row.push(w === v ? was[j] + 1 : Math.max(was[j + 1], row[j])))
    was = row
  }
  return was[verse.length]
}
type Loose = { refs: string[]; texts: string[]; words: Map<string, number[]> }
const loose = new WeakMap<BibleData, Loose>()
function* looseIndex(bible: BibleData) {
  const ix: Loose = { refs: [], texts: [], words: new Map() }
  for (const b of bible.books) {
    const name = BOOKS.find(x => x.id === b.id)?.name ?? b.name
    b.chapters.forEach((ch, c) => ch.forEach((t, v) => {
      if (!t) return
      const k = ix.refs.push(`${name} ${c + 1}:${v + 1}`) - 1
      ix.texts.push(t)
      for (const w of new Set(content(t))) {
        const list = ix.words.get(w)
        if (list) list.push(k); else ix.words.set(w, [k])
      }
    }))
    yield
  }
  loose.set(bible, ix)
  return ix
}
/**
 * The verse a sentence quotes in any wording: at least 4 rare words in common, clearly ahead of the next best verse.
 * A verse the sermon is heading to (`expected`) needs less, so it's found sooner: 3 of them, and close to the best match in the whole Bible.
 */
export function findLoose(said: string, bible: BibleData, expected?: Set<string>) {
  const ix = loose.get(bible) ?? finish(looseIndex(bible))
  const n = ix.refs.length, words = content(plain(said).split(' ').slice(-24).join(' '))
  const ordered = (k: number) => inOrder(words, content(ix.texts[k])) >= 3
  const q = [...new Set(words)]
  const score = new Map<number, { s: number; c: number }>()
  for (const w of q) {
    const list = ix.words.get(w)
    if (!list || list.length > 1500) continue // "lord", "god", "people": in too many verses to point at one
    const idf = Math.log(n / list.length)
    for (const k of list) { const e = score.get(k); if (e) { e.s += idf; e.c++ } else score.set(k, { s: idf, c: 1 }) }
  }
  let best: [number, { s: number; c: number }] | undefined, second = 0
  for (const e of score) if (!best || e[1].s > best[1].s) { second = best?.[1].s ?? 0; best = e } else if (e[1].s > second) second = e[1].s
  if (expected?.size && best) {
    let near: [number, { s: number; c: number }] | undefined, rival = 0
    for (const e of score) if (expected.has(ix.refs[e[0]])) { if (!near || e[1].s > near[1].s) { rival = near?.[1].s ?? 0; near = e } else if (e[1].s > rival) rival = e[1].s }
    if (near && near[1].c >= 3 && near[1].s >= 14 && near[1].s >= best[1].s * 0.8 && near[1].s >= rival * 1.15 && ordered(near[0])) return ix.refs[near[0]]
  }
  return best && best[1].c >= 4 && best[1].s >= 20 && best[1].s >= second * 1.15 && ordered(best[0]) ? ix.refs[best[0]] : null
}

// ---------------- Songs: follow along while the church sings ----------------

export type SongText = { key: string; slides: string[] }
const songWords = (s: string) => plain(s).split(' ').filter(Boolean)
const tri = (w: string[]) => w.slice(2).map((_, k) => `${w[k]} ${w[k + 1]} ${w[k + 2]}`)
const songIndex = new WeakMap<SongText[], { key: string; i: number; w: string[]; t: Set<string> }[]>()

/**
 * Which song slide the last sung words belong to. Needs about 5 matching words to pick a new song,
 * 4 within the song already up; repeats (a chorus sung again) go to the nearest one ahead.
 * `end` is set when the slide's last words were just sung, so the next slide can go up.
 */
export function findSong(said: string, list: SongText[], at?: { key: string; index: number }) {
  let idx = songIndex.get(list)
  if (!idx) {
    idx = list.flatMap(s => s.slides.map((text, i) => { const w = songWords(text); return { key: s.key, i, w, t: new Set(tri(w)) } }))
    songIndex.set(list, idx)
  }
  const q = tri(songWords(said).slice(-10))
  if (q.length < 2) return
  let best: { e: (typeof idx)[number]; hits: number; near: number } | undefined
  for (const e of idx) {
    const hits = q.filter(t => e.t.has(t)).length
    const mine = at?.key === e.key
    if (hits < (mine ? 2 : 4)) continue // a new song needs more than a Bible phrase it shares ("so loved the world that he gave")
    // The slide just left beats a later copy of the same words: a chorus's last line heard as the next verse starts
    // is the end of that chorus, not the next chorus three slides on.
    const near = mine ? (e.i === at.index ? 0 : e.i === at.index - 1 ? 0.5 : e.i > at.index ? e.i - at.index : 100 + at.index - e.i) : 1000
    if (!best || hits > best.hits || (hits === best.hits && near < best.near)) best = { e, hits, near }
  }
  if (!best) return
  const pos = tri(best.e.w).lastIndexOf(q[q.length - 1])
  return { key: best.e.key, index: best.e.i, end: pos >= 0 && pos + 3 >= best.e.w.length }
}
