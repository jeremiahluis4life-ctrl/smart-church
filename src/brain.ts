// The AI brain (logic): what is sent to the helper so it can work out what the speaker wants, and how its answer is read.
// The word matcher (spot.ts) still handles plain commands at once; the brain handles everything said naturally.
import { parseRef } from './bible.ts'
import { findMove, findRefsAt, spokenToDigits } from './spot.ts'

/** One stretch of speech: its words, what was on screen when it began and what the app did about it. */
export type Turn = { at: number; text: string; on?: string; did?: string; asked?: string; answered?: number; bad?: boolean; /** the AI found what was asked for */ sorted?: boolean; /** passages put up during this stretch */ put?: string[] }
export type Decision = { action: 'none' | 'open' | 'quote' | 'clear' | 'show' | 'translation' | 'slide'; /** 1-based, in the lineup */ item?: number; /** 1-based */ slide?: number; ref?: string; translation?: string; sure?: boolean; heard?: string }

// The transcriber sometimes slips into another script (Hindi, Arabic…) when it can't make out a word: those words are never what was said.
const FOREIGN = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u
const JUNK = /[$*\\#{}=_^|<>]/ // maths, markdown or code written over music or noise
/** The believable part of a transcript, and whether anything had to be cut. */
export function cleanWords(raw: string) {
  const bad = FOREIGN.test(raw) || JUNK.test(raw)
  return { bad, text: !bad ? raw : JUNK.test(raw) ? '' : raw.split(/\s+/).filter(w => !FOREIGN.test(w) && /[\p{L}\d]/u.test(w)).join(' ') }
}

/** The same words written differently ("Verse five." and "verse 5") are asked about once. */
export const wordsKey = (t: string) => spokenToDigits(t).toLowerCase().replace(/[^\p{L}\d ]/gu, ' ').replace(/\s+/g, ' ').trim()

/** A complete, simple command the matcher gets right by itself: "John 3:16", "next verse", "verse 5". */
export function plain(t: string) {
  const words = wordsKey(t).split(' ').length
  const refs = findRefsAt(t)
  if (refs.length) return refs.length === 1 && words <= 9 && refs[0].ref.includes(':') && !/\d/.test(refs[0].after)
  return words <= 4 && !!findMove(t)
}

const ASKING = /\b(?:go(?:ing)? (?:back )?to|turn (?:with me )?to|take us|bring|open (?:to|up|your|the|with)|chapter|(?:scripture|passage|bible)(?! (?:says?|said|tells?|is|it))|wrong|meant?|another|looking for|trying to find|back to|the (?:part|place|one|story) (?:where|that|about|when))\b|\bnot that\b|^no\b/i
/** Asking for something to be put up, in any words. */
export const asking = (t: string) => ASKING.test(wordsKey(t))
/** A passage from another chapter that was up a moment ago (`at`) only comes back when it's asked for: late or reread words never bring it. */
export const comesBack = (at: number | undefined, ref: string, up: string | undefined, words: string, now = Date.now()) =>
  !!at && now - at < 15_000 && !!up && !ref.startsWith(`${up.replace(/:.*/, '')}:`) && !asking(words.split(/\s+/).slice(-10).join(' '))
/**
 * A passage asked for by name stays up while it's being read or explained: "Matthew 7 verse 7"… "ask and ye shall receive" is still Matthew,
 * though those words are also in John 16. For 15 s only the same chapter, a book said by name or a clear new request replaces it.
 */
export function keepsNamed(named: { ref: string; at: number } | undefined, ref: string, turn: Pick<Turn, 'at' | 'text' | 'did'>) {
  const a = named && readRef(named.ref), b = readRef(ref)
  if (!a || !b || turn.at > named.at + 15_000 || (a.book === b.book && a.ch === b.ch)) return false
  const words = wordsKey(turn.text)
  if (new RegExp(`\\b${b.book.name.replace(/^\d /, '').toLowerCase()}\\b`).test(words)) return false
  return turn.did === named.ref || !ASKING.test(words) // named in these very words: the AI may not overrule it
}

/** "Stop it! Stop doing that to yourself" isn't about the screen: it's cleared only when the words can mean the screen. */
export const aboutScreen = (t: string) => /\b(?:screen|display|projector|slide|verse|scripture|picture|image|clear|blank|hide|remove|off|down|away|comot|commot)\b/i.test(t)

/** Worth asking about: more than a lone "Amen", or a number that may finish a request ("Genesis 3"… "five"). */
export const worthAsking = (t: string) => { const k = wordsKey(t); return !!k && (k.includes(' ') || /\d/.test(k)) && !plain(t) }

/** "2 Peter 1:3-4" → its parts, or null when it isn't a real reference. `last` asks for the chapter's last verse. */
export function readRef(ref = '') {
  const last = /:\s*last$/i.test(ref.trim())
  const r = parseRef(ref.trim().replace(/:\s*last$/i, '').replace(/[–—]/g, '-'))
  return r && { book: r.book, ch: r.chapter, last, text: `${r.book.name} ${r.chapter}${r.from ? `:${r.from}${r.to && r.to > r.from ? `-${r.to}` : ''}` : ''}` }
}

/** What the presenter is working with: the item on screen (or ready in Preview), its slides in words, and everything in the lineup. */
export type View = { id: string; kind: string; title: string; index: number; slides: string[]; /** what each slide is called, e.g. "Psalm 23:1 KJV" */ labels?: string[]; lineup: { id: string; title: string; count: number }[] }

/** The view cut down for the helper: the slides around the current one, a line each. Bible chapters are left out, the AI knows those. */
const outline = (v?: View) => v && {
  lineup: v.lineup.slice(0, 40).map((x, i) => `${i + 1}. ${x.title} (${x.count})`),
  title: v.title, slide: v.index + 1, count: v.slides.length,
  slides: v.kind === 'scripture' ? [] : v.slides.map((t, i) => ({ n: i + 1, t: t.replace(/\s+/g, ' ').trim().slice(0, 140) })).filter(x => x.t && Math.abs(x.n - 1 - v.index) <= 20),
}

/** What the AI has understood of the sermon so far, and the passages it expects next. Kept outside the listener, so a dropped connection doesn't forget the message. */
export type Sermon = { at: number; notes: string; expect: string[]; verses: Set<string> }
export const noSermon = (): Sermon => ({ at: 0, notes: '', expect: [], verses: new Set() })

/** The helper's notes, with its expected passages checked and spelled out verse by verse ("Luke 15:20-22" is three). */
export function readSermon(out: { notes?: unknown; expect?: unknown }): Sermon {
  const refs = (Array.isArray(out.expect) ? out.expect : []).slice(0, 8).map(x => parseRef(String(x).replace(/[–—]/g, '-'))).filter(r => r?.from)
  return {
    at: Date.now(),
    notes: String(out.notes ?? '').slice(0, 900),
    expect: refs.map(r => `${r!.book.name} ${r!.chapter}:${r!.from}${r!.to ? `-${r!.to}` : ''}`),
    verses: new Set(refs.flatMap(r => Array.from({ length: Math.min(15, Math.max(1, (r!.to ?? r!.from!) - r!.from! + 1)) }, (_, i) => `${r!.book.name} ${r!.chapter}:${r!.from! + i}`))),
  }
}

/** What the helper gets: the newest words, about the last minute of speech, what has been on screen and what the sermon is about. */
export const question = (turn: Turn, turns: Turn[], shown: string[], translation: string, sermon = noSermon(), view?: View) => ({
  said: turn.text,
  on: turn.on,
  did: turn.did,
  before: turns.filter(t => t !== turn && turn.at - t.at < 75_000 && t.text).slice(-10).map(t => ({ ago: Math.round((turn.at - t.at) / 1000), text: t.text, did: t.did })),
  shown: shown.slice(-10),
  translation,
  sermon: sermon.notes,
  expect: sermon.expect,
  view: outline(view),
})

/** Names and special words from the lineup, the slides and the talk so far, so the transcriber spells them right. */
export function names(view?: View, sermon = noSermon()) {
  const text = [...(view?.lineup.map(x => x.title) ?? []), ...(view && view.kind !== 'scripture' ? view.slides : []), sermon.notes].join('\n')
  // Capitals past the first word of a sentence, or a capital, digit or dot inside the word (iPhone, COVID-19, worker.js).
  const found = [...text.matchAll(/(?<=[^\s.!?:\n] )\p{Lu}[\p{L}’'-]{2,}|[\p{L}\d]+(?:(?<=\p{Ll})\p{Lu}|[-.](?=[\p{L}\d]))[\p{L}\d.-]*[\p{L}\d]/gu)].map(m => m[0])
  return [...new Set(found)].slice(0, 30)
}
