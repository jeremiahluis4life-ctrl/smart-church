// Read Bible files a church has licensed (OSIS, Zefania, USFX XML, or JSON) into Smart Church's format.
// Pure functions, no DOM, so the self-test can run them in Node.
import { BOOKS, type BibleData } from './bible.ts'

// OSIS book names, in the same canonical order as BOOKS.
const OSIS = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split(' ')
const byOsis = new Map(OSIS.map((o, i) => [o.toLowerCase(), BOOKS[i].id]))
const byUsfm = new Set(BOOKS.map(b => b.id))

const decode = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()])

type Attrs = Record<string, string>
/** Minimal streaming XML walk: open/close/text callbacks. Skips comments, CDATA markers, processing instructions. */
function walk(xml: string, on: { open: (name: string, a: Attrs, selfClose: boolean) => void; close: (name: string) => void; text: (t: string) => void }) {
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g
  let last = 0
  for (let m; (m = re.exec(xml)); ) {
    if (m.index > last) on.text(decode(xml.slice(last, m.index)))
    last = re.lastIndex
    if (m[1] !== undefined) on.text(m[1])
    if (!m[3]) continue
    const name = m[3].replace(/^.*:/, '').toLowerCase()
    if (m[2]) { on.close(name); continue }
    const a: Attrs = {}
    for (const p of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[p[1].replace(/^.*:/, '').toLowerCase()] = decode(p[2] ?? p[3])
    on.open(name, a, !!m[5])
    if (m[5]) on.close(name)
  }
}

class Builder {
  books = new Map<string, string[][]>()
  add(book: string | undefined, ch: number, v: number, text: string) {
    if (!book || !(ch > 0) || !(v > 0) || !text) return
    const chapters = this.books.get(book) ?? []
    this.books.set(book, chapters)
    const verses = (chapters[ch - 1] ??= [])
    verses[v - 1] = ((verses[v - 1] ?? '') + text)
  }
  done(name: string, id: string): BibleData {
    const clean = (s?: string) => (s ?? '').replace(/\s+/g, ' ').replace(/\s([,.;:!?’”])/g, '$1').trim()
    const books = BOOKS.filter(b => this.books.has(b.id)).map(b => ({
      id: b.id, name: b.name,
      chapters: Array.from(this.books.get(b.id)!, c => Array.from(c ?? [], clean)),
    }))
    return { id, name, books }
  }
}

// Elements whose text is never verse text: footnotes, cross-references, headings, Strong's markup labels.
const SKIP = new Set(['note', 'title', 'f', 'x', 'fe', 'rf', 'ref', 'caption', 'h', 's', 'd', 'header', 'information', 'gr', 'xt', 'fr', 'fq', 'ft'])

function parseXml(xml: string) {
  const b = new Builder()
  let book: string | undefined, ch = 0, v = 0, inVerse = false, containerVerse = false, skip = 0, name = ''
  let grabName = false
  walk(xml, {
    open(n, a, selfClose) {
      if (skip || SKIP.has(n)) {
        if (n === 'title' && !name && !book) grabName = true // the file's own title, before any book starts
        skip++
        return
      }
      if (n === 'xmlbible' && a.biblename) name = a.biblename
      // OSIS
      if (n === 'div' && a.type === 'book' && a.osisid) book = byOsis.get(a.osisid.toLowerCase())
      if (n === 'chapter' && (a.osisid || a.sid)) { const p = (a.osisid || a.sid).split('.'); book = byOsis.get(p[0].toLowerCase()) ?? book; ch = Number(p[1]) }
      if (n === 'verse' && (a.osisid || a.sid)) { const p = (a.sid || a.osisid).split(/\s+/)[0].split('.'); book = byOsis.get(p[0].toLowerCase()) ?? book; ch = Number(p[1]); v = Number(p[2]); inVerse = true; containerVerse = !selfClose }
      if (n === 'verse' && a.eid) inVerse = false
      // Zefania
      if (n === 'biblebook') { book = BOOKS[Number(a.bnumber) - 1]?.id; ch = 0 }
      if (n === 'chapter' && a.cnumber) ch = Number(a.cnumber)
      if (n === 'vers') { v = Number(a.vnumber); inVerse = true }
      // USFX
      if (n === 'book' && a.id && byUsfm.has(a.id.toUpperCase())) { book = a.id.toUpperCase(); ch = 0 }
      if (n === 'c' && a.id) { ch = Number(a.id); inVerse = false }
      if (n === 'v' && a.id) { v = Number(a.id); inVerse = true }
      if (n === 've') inVerse = false
    },
    close(n) {
      if (skip) { skip--; if (n === 'title') grabName = false; return }
      if (n === 'vers') inVerse = false
      if (n === 'verse' && containerVerse) { inVerse = false; containerVerse = false } // container-style OSIS verse; milestones end at eID
    },
    text(t) {
      if (grabName && !name && t.trim()) name = t.trim()
      if (!skip && inVerse) b.add(book, ch, v, t)
    },
  })
  return { b, name }
}

/** Parse a Bible file. Throws with a plain-language message if nothing usable is found. */
export function importBible(fileName: string, raw: string): BibleData {
  const stem = fileName.replace(/\.[^.]+$/, '')
  const code = (stem.match(/[A-Za-z0-9]+/g) ?? ['BIBLE']).find(w => /[A-Za-z]/.test(w))!.toUpperCase().slice(0, 8)
  let data: BibleData
  if (raw.trimStart().startsWith('{')) {
    const j = JSON.parse(raw) as { name?: string; translation?: { name?: string }; books?: { id: string; chapters: (string[] | { chapter: { content: { type: string; number?: number; content?: unknown[] }[] } })[] }[] }
    const b = new Builder()
    for (const book of j.books ?? []) {
      const id = byUsfm.has(book.id?.toUpperCase()) ? book.id.toUpperCase() : byOsis.get(String(book.id).toLowerCase())
      book.chapters.forEach((c, ci) => {
        if (Array.isArray(c)) c.forEach((t, vi) => b.add(id, ci + 1, vi + 1, t))
        else for (const it of c.chapter.content) if (it.type === 'verse' && it.number) b.add(id, ci + 1, it.number, (it.content ?? []).map(x => (typeof x === 'string' ? x : (x as { text?: string })?.text ?? '')).join(' '))
      })
    }
    data = b.done(j.name || j.translation?.name || stem, code)
  } else {
    const { b, name } = parseXml(raw)
    data = b.done(name || stem, code)
  }
  const verses = data.books.reduce((n, bk) => n + bk.chapters.reduce((m, c) => m + c.filter(Boolean).length, 0), 0)
  if (!verses) throw new Error('No verses found. Supported files: OSIS, Zefania or USFX XML, or Smart Church JSON.')
  return data
}
