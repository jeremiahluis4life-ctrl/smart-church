// Bibles. KJV + WEB ship with the app (public domain, offline). When online, ~1,500 more translations come from
// the free helloao.org Bible API; chapters you use are cached, and any translation can be saved for offline.
import type { Slide } from './data'

const B = (id: string, name: string, ...aliases: string[]) => ({ id, name, aliases })
export const BOOKS = [
  B('GEN', 'Genesis', 'gen', 'gn'), B('EXO', 'Exodus', 'ex', 'exod'), B('LEV', 'Leviticus', 'lev', 'lv'), B('NUM', 'Numbers', 'num', 'nm'), B('DEU', 'Deuteronomy', 'deut', 'dt'),
  B('JOS', 'Joshua', 'josh', 'jos'), B('JDG', 'Judges', 'judg', 'jdg'), B('RUT', 'Ruth', 'ru'), B('1SA', '1 Samuel', '1sam', '1sa'), B('2SA', '2 Samuel', '2sam', '2sa'),
  B('1KI', '1 Kings', '1kgs', '1ki'), B('2KI', '2 Kings', '2kgs', '2ki'), B('1CH', '1 Chronicles', '1chr', '1ch'), B('2CH', '2 Chronicles', '2chr', '2ch'), B('EZR', 'Ezra', 'ezr'),
  B('NEH', 'Nehemiah', 'neh'), B('EST', 'Esther', 'est', 'esth'), B('JOB', 'Job', 'jb'), B('PSA', 'Psalm', 'ps', 'psa', 'psalms', 'pss'), B('PRO', 'Proverbs', 'prov', 'pr', 'prv'),
  B('ECC', 'Ecclesiastes', 'eccl', 'ecc', 'qoh'), B('SNG', 'Song of Songs', 'song', 'sos', 'songofsolomon', 'sng'), B('ISA', 'Isaiah', 'isa', 'is'), B('JER', 'Jeremiah', 'jer'), B('LAM', 'Lamentations', 'lam'),
  B('EZK', 'Ezekiel', 'ezek', 'ezk'), B('DAN', 'Daniel', 'dan', 'dn'), B('HOS', 'Hosea', 'hos'), B('JOL', 'Joel', 'jl'), B('AMO', 'Amos', 'am'),
  B('OBA', 'Obadiah', 'obad', 'ob'), B('JON', 'Jonah', 'jnh', 'jon'), B('MIC', 'Micah', 'mic'), B('NAM', 'Nahum', 'nah'), B('HAB', 'Habakkuk', 'hab'),
  B('ZEP', 'Zephaniah', 'zeph', 'zep'), B('HAG', 'Haggai', 'hag'), B('ZEC', 'Zechariah', 'zech', 'zec'), B('MAL', 'Malachi', 'mal'),
  B('MAT', 'Matthew', 'matt', 'mt'), B('MRK', 'Mark', 'mk', 'mrk'), B('LUK', 'Luke', 'lk', 'luk'), B('JHN', 'John', 'jn', 'jhn'), B('ACT', 'Acts', 'ac'),
  B('ROM', 'Romans', 'rom', 'rm'), B('1CO', '1 Corinthians', '1cor', '1co'), B('2CO', '2 Corinthians', '2cor', '2co'), B('GAL', 'Galatians', 'gal'), B('EPH', 'Ephesians', 'eph'),
  B('PHP', 'Philippians', 'phil', 'php'), B('COL', 'Colossians', 'col'), B('1TH', '1 Thessalonians', '1thess', '1th'), B('2TH', '2 Thessalonians', '2thess', '2th'), B('1TI', '1 Timothy', '1tim', '1ti'),
  B('2TI', '2 Timothy', '2tim', '2ti'), B('TIT', 'Titus', 'tit'), B('PHM', 'Philemon', 'phlm', 'phm'), B('HEB', 'Hebrews', 'heb'), B('JAS', 'James', 'jas', 'jm'),
  B('1PE', '1 Peter', '1pet', '1pe'), B('2PE', '2 Peter', '2pet', '2pe'), B('1JN', '1 John', '1jn', '1jhn'), B('2JN', '2 John', '2jn'), B('3JN', '3 John', '3jn'),
  B('JUD', 'Jude', 'jud'), B('REV', 'Revelation', 'rev', 'rv', 'revelations'),
]

const norm = (s: string) => s.toLowerCase().replace(/^(first|i)\s+/, '1').replace(/^(second|ii)\s+/, '2').replace(/^(third|iii)\s+/, '3').replace(/[\s.]/g, '')
/** Chapters per book, in BOOKS order (66 books, Protestant canon). */
export const CHAPTERS = [50, 40, 27, 36, 34, 24, 21, 4, 31, 24, 22, 25, 29, 36, 10, 13, 10, 42, 150, 31, 12, 8, 66, 52, 5, 48, 12, 14, 3, 9, 1, 4, 7, 3, 3, 3, 2, 14, 4,
  28, 16, 24, 21, 28, 16, 16, 13, 6, 6, 4, 4, 5, 3, 6, 4, 3, 1, 13, 5, 5, 3, 5, 1, 1, 1, 22]

/** Books for the picker: as you type a name ("jo", "1 cor") the list narrows. `exact` is set once the text names one book. */
export function findBooks(query: string) {
  const q = query.trim()
  if (!q) return { list: BOOKS, exact: undefined }
  if (!/^(?:[123]\s*)?[a-z][a-z.\s]*$/i.test(q)) return { list: [], exact: undefined } // has a chapter number: not a book search
  const n = norm(q)
  const exact = BOOKS.find(b => norm(b.name) === n || b.aliases.includes(n))
  const list = BOOKS.filter(b => norm(b.name).startsWith(n) || b.aliases.some(a => a.startsWith(n)) || b.name.toLowerCase().split(' ').some(w => w.startsWith(q.toLowerCase())))
  return { list: exact && !list.includes(exact) ? [exact, ...list] : list, exact: exact ?? (list.length === 1 ? list[0] : undefined) }
}

export type Ref = { book: (typeof BOOKS)[number]; chapter: number; from?: number; to?: number }

/** "jn 3:16-18", "john 3 16", "1 Cor 13", "Psalms 23:1" → Ref. Null if it isn't a reference. */
export function parseRef(query: string): Ref | null {
  // chapter and verse may be split by ":", "." or just a space
  const m = query.trim().match(/^((?:[123]|i{1,3}|first|second|third)?\s*[a-z][a-z.\s]*?)\s*(\d+)(?:(?:\s*[:.]\s*|\s+)(\d+)(?:\s*[-–]\s*(\d+))?)?$/i)
  if (!m) return null
  const q = norm(m[1])
  if (!q) return null
  const book = BOOKS.find(b => b.aliases.includes(q) || norm(b.name) === q) ?? (q.length >= 2 ? BOOKS.find(b => norm(b.name).startsWith(q)) : undefined)
  if (!book) return null
  return { book, chapter: Number(m[2]), from: m[3] ? Number(m[3]) : undefined, to: m[4] ? Number(m[4]) : undefined }
}

/** Chapter verses → slides, perSlide verses grouped. */
export function passage(ref: Ref, verses: string[], code: string, perSlide = 1) {
  // Paraphrases like The Message group verses: the text sits on the first one and the rest are empty.
  if (ref.from && ref.from > verses.length) return null // past the end of the chapter: never show the last verse instead
  let from = ref.from ?? 1
  while (from > 1 && !verses[from - 1]) from-- // 3:17 inside a 16–18 group starts at 16
  const to = Math.min(ref.to ?? (ref.from ? ref.from : verses.length), verses.length)
  const end = (v: number) => { let e = v; while (e < verses.length && !verses[e]) e++; return e } // last verse a group covers
  const nums = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i).filter(v => verses[v - 1])
  if (!nums.length) return null
  const slides: Slide[] = []
  for (let i = 0; i < nums.length; i += perSlide) {
    const g = nums.slice(i, i + perSlide)
    const a = g[0], z = end(g[g.length - 1])
    slides.push({ kind: 'text', text: g.map(v => (g.length > 1 ? `${end(v) > v ? `${v}–${end(v)}` : v} ` : '') + verses[v - 1]).join(' '), label: `${ref.book.name} ${ref.chapter}:${a}${z !== a ? `–${z}` : ''} ${code}` })
  }
  const title = `${ref.book.name} ${ref.chapter}${ref.from ? `:${from}${to !== from ? `–${to}` : ''}` : ''}`
  return { title, slides }
}

export type BibleData = { id: string; name: string; books: { id: string; name: string; chapters: string[][] }[] }

export function searchIn(bible: BibleData, word: string, limit = 50) {
  const q = word.trim().toLowerCase()
  const out: { ref: string; text: string }[] = []
  if (q.length < 3) return out
  for (const b of bible.books)
    b.chapters.forEach((ch, c) => ch.forEach((t, v) => {
      if (out.length < limit && t.toLowerCase().includes(q)) out.push({ ref: `${BOOKS.find(x => x.id === b.id)?.name ?? b.name} ${c + 1}:${v + 1}`, text: t })
    }))
  return out
}

// ---------------- Sources ----------------

export type Translation = { id: string; code: string; name: string; language: string; offline: boolean; source?: 'api' | 'import' }
export const BUNDLED: Translation[] = [
  { id: 'KJV', code: 'KJV', name: 'King James Version', language: 'English', offline: true },
  { id: 'WEB', code: 'WEB', name: 'World English Bible', language: 'English', offline: true },
]
const API = 'https://bible.helloao.org/api'

// Tiny key-value store in the same IndexedDB as media (store "kv").
export async function kv<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  const { openDb } = await import('./store')
  const store = (await openDb()).transaction('kv', mode).objectStore('kv')
  return new Promise<T>((resolve, reject) => {
    const r = run(store)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
const kvGet = <T>(k: string) => kv<T | undefined>('readonly', s => s.get(k)).catch(() => undefined)
const kvPut = (k: string, v: unknown) => kv('readwrite', s => s.put(v, k)).catch(() => undefined)

const loaded = new Map<string, Promise<BibleData | undefined>>()
/** A whole Bible that's available offline (bundled or saved earlier). */
export function offlineBible(id: string) {
  if (!loaded.has(id))
    loaded.set(id, BUNDLED.some(t => t.id === id)
      ? fetch(`${import.meta.env.BASE_URL}bibles/${id}.json`).then(r => (r.ok ? r.json() : undefined)).catch(() => undefined)
      : kvGet<BibleData>(`bible:${id}`))
  return loaded.get(id)!
}

export async function savedTranslations(): Promise<Translation[]> {
  return (await kvGet<Translation[]>('saved-translations')) ?? []
}

/** Online catalogue, cached so the list still shows offline. English first. */
export async function onlineTranslations(): Promise<Translation[]> {
  try {
    const res = await fetch(`${API}/available_translations.json`)
    const { translations } = (await res.json()) as { translations: { id: string; shortName: string; englishName: string; name: string; languageEnglishName?: string; languageName?: string; language: string }[] }
    const list = translations
      .map(t => ({ id: t.id, code: t.shortName || t.id, name: t.englishName || t.name, language: t.languageEnglishName || t.languageName || t.language, offline: false }))
      .sort((a, b) => Number(b.language === 'English') - Number(a.language === 'English') || a.language.localeCompare(b.language) || a.name.localeCompare(b.name))
    kvPut('catalogue', list)
    return list
  } catch {
    return (await kvGet<Translation[]>('catalogue')) ?? []
  }
}

type ApiVerse = { type: string; number?: number; content?: (string | { text?: string })[] }
const flatten = (content: ApiVerse['content'] = []) => content.map(c => (typeof c === 'string' ? c : c?.text ?? '')).join(' ').replace(/[¶‹›]/g, '').replace(/\s+/g, ' ').replace(/\s([,.;:!?])/g, '$1').trim()
const toVerses = (content: ApiVerse[]) => {
  const v: string[] = []
  for (const it of content) if (it.type === 'verse' && it.number) v[it.number - 1] = flatten(it.content)
  return Array.from(v, x => x ?? '')
}

// ---------------- API.Bible (key from Settings; licensed versions such as AMP, NLT, MSG) ----------------

const ABIBLE = 'https://rest.api.bible/v1'
const apiKey = () => {
  try { return (JSON.parse(localStorage.getItem('sc1:settings') ?? '{}') as { apiBibleKey?: string }).apiBibleKey?.trim() ?? '' } catch { return '' }
}
export const hasApiKey = () => !!apiKey()

export async function apiBibleTranslations(): Promise<Translation[]> {
  const key = apiKey()
  if (!key) return []
  try {
    const res = await fetch(`${ABIBLE}/bibles`, { headers: { 'api-key': key } })
    if (!res.ok) throw new Error(String(res.status))
    const { data } = (await res.json()) as { data: { id: string; abbreviationLocal: string; nameLocal: string; language: { name: string } }[] }
    const seen = new Set<string>()
    const list = data
      .map(b => ({ id: `api:${b.id}`, code: b.abbreviationLocal, name: b.nameLocal, language: b.language.name, offline: false, source: 'api' as const }))
      .filter(t => !seen.has(t.code + t.name) && seen.add(t.code + t.name))
      .sort((a, b) => Number(b.language === 'English') - Number(a.language === 'English') || a.language.localeCompare(b.language) || a.name.localeCompare(b.name))
    kvPut('api-catalogue', list)
    return list
  } catch {
    return (await kvGet<Translation[]>('api-catalogue')) ?? []
  }
}

type ApiNode = { type: string; name?: string; text?: string; attrs?: { verseId?: string }; items?: ApiNode[] }
export function apiVerses(content: ApiNode[]) {
  const v: string[] = []
  const visit = (n: ApiNode) => {
    if (n.type === 'text' && n.attrs?.verseId) { const num = parseInt(n.attrs.verseId.split('.')[2]); if (num > 0) v[num - 1] = (v[num - 1] ?? '') + n.text }
    if (n.name === 'verse' || n.name === 'note') return // verse-number labels and footnotes
    n.items?.forEach(visit)
  }
  content.forEach(visit)
  return Array.from(v, x => (x ?? '').replace(/\s+/g, ' ').replace(/\s([,.;:!?’”])/g, '$1').trim())
}

// Fair-use reporting API.Bible asks apps to send when licensed text is shown.
// shortcut: reported when a chapter is fetched, not on every display; good enough for church volumes.
function fums(token?: string) {
  if (!token) return
  const id = (k: string, store: Storage) => store.getItem(k) ?? (store.setItem(k, crypto.randomUUID()), store.getItem(k)!)
  new Image().src = `https://fums.api.bible/f3?t=${encodeURIComponent(token)}&dId=${id('sc1:device', localStorage)}&sId=${id('sc-session', sessionStorage)}`
}

const copyrights = new Map<string, string>()
async function apiChapter(tr: string, bookId: string, ch: number) {
  const key = `ch2:${tr}:${bookId}:${ch}`
  const cached = await kvGet<{ verses: string[]; copyright: string }>(key)
  if (cached) return copyrights.set(tr, cached.copyright), cached.verses
  try {
    const res = await fetch(`${ABIBLE}/bibles/${tr.slice(4)}/chapters/${bookId}.${ch}?content-type=json&include-notes=false&include-titles=false&include-verse-numbers=false`, { headers: { 'api-key': apiKey() } })
    if (!res.ok) return null
    const { data, meta } = (await res.json()) as { data: { content: ApiNode[]; copyright: string }; meta?: { fumsToken?: string } }
    const verses = apiVerses(data.content)
    const copyright = data.copyright.replace(/\s+/g, ' ').trim()
    copyrights.set(tr, copyright)
    kvPut(key, { verses, copyright }) // chapters used in a service keep working offline
    fums(meta?.fumsToken)
    return verses
  } catch {
    return null
  }
}

// ---------------- Imported files ----------------

export async function storeImported(data: BibleData) {
  const saved = await savedTranslations()
  let code = data.id, n = 2
  while (BUNDLED.some(t => t.code === code) || saved.some(t => t.code === code)) code = `${data.id}${n++}`
  const t: Translation = { id: `imp:${code}`, code, name: data.name, language: 'Imported', offline: true, source: 'import' }
  await kvPut(`bible:${t.id}`, { ...data, id: t.id })
  loaded.delete(t.id)
  await kvPut('saved-translations', [...saved, t])
  return t
}

export async function removeSaved(id: string) {
  await kv('readwrite', s => s.delete(`bible:${id}`)).catch(() => undefined)
  loaded.delete(id)
  await kvPut('saved-translations', (await savedTranslations()).filter(t => t.id !== id))
}

export async function chapter(tr: string, bookId: string, ch: number): Promise<string[] | null> {
  if (tr.startsWith('api:')) return apiChapter(tr, bookId, ch)
  const off = await offlineBible(tr)
  if (off) return off.books.find(b => b.id === bookId)?.chapters[ch - 1] ?? null
  const key = `ch:${tr}:${bookId}:${ch}`
  const cached = await kvGet<string[]>(key)
  if (cached) return cached
  try {
    const res = await fetch(`${API}/${encodeURIComponent(tr)}/${bookId}/${ch}.json`)
    if (!res.ok) return null
    const verses = toVerses((await res.json()).chapter.content)
    kvPut(key, verses)
    return verses
  } catch {
    return null
  }
}

/** Download a whole online translation for offline use. */
export async function saveForOffline(t: Translation, onProgress: (v: number) => void) {
  const { fetchWithProgress } = await import('./store')
  const blob = await fetchWithProgress(`${API}/${encodeURIComponent(t.id)}/complete.json`, onProgress)
  const raw = JSON.parse(await blob.text()) as { books: { id: string; commonName?: string; name: string; chapters: { chapter: { content: ApiVerse[] } }[] }[] }
  const data: BibleData = { id: t.id, name: t.name, books: raw.books.map(b => ({ id: b.id, name: b.commonName || b.name, chapters: b.chapters.map(c => toVerses(c.chapter.content)) })) }
  await kvPut(`bible:${t.id}`, data)
  loaded.delete(t.id)
  const saved = (await savedTranslations()).filter(x => x.id !== t.id)
  await kvPut('saved-translations', [...saved, { ...t, offline: true }])
}

export async function lookup(query: string, tr: Translation, perSlide = 1) {
  const ref = parseRef(query)
  if (!ref) return null
  const verses = await chapter(tr.id, ref.book.id, ref.chapter)
  const result = verses ? passage(ref, verses, tr.code, perSlide) : null
  const copyright = copyrights.get(tr.id)
  if (result && copyright) result.slides[0] = { ...result.slides[0], footer: copyright } as Slide // licence notice, shown on the first slide
  return result
}
