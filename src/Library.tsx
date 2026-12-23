import type { PDFPageProxy } from 'pdfjs-dist'
import { withoutFooters } from './follow'
import { createPortal } from 'react-dom'
import type { Hymn } from './hymns'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiBibleTranslations, BOOKS, BUNDLED, CHAPTERS, findBooks, hasApiKey, lookup, offlineBible, onlineTranslations, parseRef, removeSaved, saveForOffline, savedTranslations, searchIn, storeImported, type Translation } from './bible'
import { importBible } from './bibleImport'
import { ask, lookOf } from './plan'
import { MediaRoom, roomFor, Tag } from './Plans'
import { Icon } from './icons'
import { defaultTheme, formatDuration, gradients, importSongText, linesToText, makeTitle, MAX_IMAGE_MB, MAX_VIDEO_MB, type PdfLine, maskDuration, motions, parseDuration, scriptureSuggestions, songSlides, TITLE_MAX, uid, type Background, type ServiceItem, type Settings, type Song, type TitleLayout, type TitleLook } from './data'
import { BgLayer, Motion } from './Screen'
import { fetchWithProgress, media, progress, useOnline, useSaved, type MediaInfo } from './store'
import { Dropdown, Seg, TitleStyle, type Toast } from './ui'
import { BG_FX } from './motion'

type Tab = 'songs' | 'bible' | 'titles' | 'media' | 'backgrounds' | 'timers' | 'more'
export type AddItem = (i: Omit<ServiceItem, 'id' | 'themeId'> & { themeId?: string }) => string
export type UpdateItem = (id: string, p: Partial<ServiceItem>) => void
/** Puts a looked-up passage in the service and Preview; keep=false leaves it as a draft the next lookup replaces. */
export type ShowScripture = (i: Pick<ServiceItem, 'title' | 'slides'> & { kind?: ServiceItem['kind'] }, keep: boolean) => void

export function Library({ songs, setSongs, mediaList, setMediaList, addItem, updateItem, hasItem, isLive, showScripture, notify, settings, onApplyBg, onEditNew }: {
  updateItem: UpdateItem
  hasItem: (id: string) => boolean
  /** The item is on screen now, so new typing shouldn't change it. */
  isLive: (id: string) => boolean
  showScripture: ShowScripture
  songs: Song[]
  setSongs: (f: (s: Song[]) => Song[]) => void
  mediaList: MediaInfo[]
  setMediaList: (f: (m: MediaInfo[]) => MediaInfo[]) => void
  addItem: AddItem
  notify: (m: string, a?: Toast['action']) => void
  settings: Settings
  onApplyBg: (bg: Background | undefined) => void
  onEditNew: () => void
}) {
  const [tab, setTab] = useSaved<Tab>('libTab', 'songs')
  return (
    <div className="library">
      <div className="libtabs" role="tablist" aria-label="Library">
        {(['songs', 'bible', 'titles', 'media', 'timers', 'backgrounds', 'more'] as const).map(t => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'is-on' : ''} onClick={() => setTab(t)}>
            {t === 'titles' ? 'Announce' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      {tab === 'songs' && <Songs songs={songs} setSongs={setSongs} addItem={addItem} notify={notify} settings={settings} onEditNew={onEditNew} />}
      {tab === 'bible' && <Bible showScripture={showScripture} notify={notify} />}
      {tab === 'titles' && <Titles addItem={addItem} updateItem={updateItem} hasItem={hasItem} isLive={isLive} />}
      {tab === 'media' && <Media mediaList={mediaList} setMediaList={setMediaList} addItem={addItem} notify={notify} onApplyBg={onApplyBg} onBrowseOnline={() => setTab('backgrounds')} />}
      {tab === 'backgrounds' && <Backgrounds mediaList={mediaList} setMediaList={setMediaList} onApplyBg={onApplyBg} notify={notify} />}
      {tab === 'timers' && <Timers addItem={addItem} notify={notify} />}
      {tab === 'more' && <More addItem={addItem} notify={notify} />}
    </div>
  )
}

const Row = ({ title, sub, onClick, onRemove, removeLabel }: { title: string; sub?: string; onClick: () => void; onRemove?: () => void; removeLabel?: string }) => (
  <li className="row-wrap">
    <button className="row" onClick={onClick}>
      <span className="row__main"><strong>{title}</strong>{sub && <span>{sub}</span>}</span>
      <span className="row__add" aria-hidden="true"><Icon name="plus" size={14} /></span>
    </button>
    {onRemove && <button className="row__x" aria-label={removeLabel} onClick={onRemove}><Icon name="x" size={14} /></button>}
  </li>
)

// ---------------- Songs ----------------

function Songs({ songs, setSongs, addItem, notify, settings, onEditNew }: {
  songs: Song[]; setSongs: (f: (s: Song[]) => Song[]) => void; addItem: AddItem; notify: (m: string, a?: Toast['action']) => void; settings: Settings; onEditNew: () => void
}) {
  const [q, setQ] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const found = songs.filter(s => (s.title + ' ' + s.author + ' ' + s.lyrics + ' ' + (s.ccli ?? '')).toLowerCase().includes(q.toLowerCase()))
  const add = (s: Song, themeId = settings.songTheme) => addItem({ kind: 'song', songId: s.id, title: s.title, slides: songSlides(s, settings), themeId })
  // The hymnal loads only when this tab opens; hymns already in your songs are hidden from it.
  const [hymnal, setHymnal] = useState<Hymn[]>([])
  useEffect(() => { import('./hymns').then(m => setHymnal(m.hymns)) }, [])
  const mine = new Set(songs.map(s => s.title.toLowerCase()))
  const hymnsFound = hymnal.filter(h => !mine.has(h.title.toLowerCase()) && (h.title + ' ' + h.author + ' ' + h.lyrics).toLowerCase().includes(q.toLowerCase()))
  const addHymn = (h: Hymn) => {
    const s: Song = { id: uid(), title: h.title, author: h.author, lyrics: h.lyrics, arrangement: h.arrangement, copyright: 'Public Domain' }
    setSongs(all => [s, ...all])
    add(s, defaultTheme(settings, 'hymn'))
  }

  const importFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? [])
    const added: Song[] = []
    for (const [i, f] of list.entries()) {
      progress.set({ label: `Importing songs ${i + 1} of ${list.length}`, value: i / list.length })
      const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf'
      if (!isPdf && !/\.(txt|text)$/i.test(f.name) && f.type !== 'text/plain') {
        notify(`${f.name}: use a PDF or .txt lyrics file (SongSelect “Download TXT” works)`)
        continue
      }
      try {
        const text = isPdf ? linesToText(await pdfLines(f)) : await f.text()
        if (!text.trim()) { notify(`${f.name}: no text found. Scanned PDFs (pictures of pages) can’t be read.`); continue }
        added.push(importSongText(f.name, text))
      } catch { notify(`Couldn’t read ${f.name}`) }
    }
    progress.set({ label: 'Songs imported', value: 1 })
    progress.done()
    if (added.length) {
      setSongs(all => [...added, ...all])
      notify(`Imported ${added.length} song${added.length > 1 ? 's' : ''}`)
    }
  }

  return (
    <>
      <input className="field" value={q} onChange={e => setQ(e.target.value)} placeholder="Search title, lyric or CCLI #" aria-label="Search songs" />
      <div className="lib-actions">
        <button className="btn btn--ghost btn--sm" onClick={() => {
          const s: Song = { id: uid(), title: q || 'New song', author: '', lyrics: '[Verse 1]\nFirst line\nSecond line\n\n[Chorus]\nChorus line' }
          setSongs(all => [s, ...all])
          add(s)
          setQ('')
          onEditNew()
        }}>+ New song</button>
        <button className="btn btn--ghost btn--sm" onClick={() => file.current?.click()}>Import .txt</button>
        <input ref={file} type="file" accept=".txt,text/plain,.pdf,application/pdf" multiple hidden onChange={e => { importFiles(e.target.files); e.target.value = '' }} />
      </div>
      <ul className="list">
        {found.map(s => (
          <Row key={s.id} title={s.title} sub={[s.author, s.ccli && `CCLI ${s.ccli}`].filter(Boolean).join(' · ')} onClick={() => add(s)} removeLabel={`Delete ${s.title}`}
            onRemove={() => {
              setSongs(all => all.filter(x => x.id !== s.id))
              notify(`Deleted “${s.title}”`, { label: 'Undo', run: () => setSongs(all => [s, ...all]) })
            }} />
        ))}
        {!found.length && !hymnsFound.length && <p className="muted pad">No songs match “{q}”.</p>}
      </ul>
      {!!hymnsFound.length && (
        <>
          <span className="label lib-heading">Hymnal · {hymnsFound.length} hymn{hymnsFound.length === 1 ? '' : 's'}</span>
          <ul className="list">{hymnsFound.map(h => <Row key={h.title} title={h.title} sub={h.author} onClick={() => addHymn(h)} />)}</ul>
        </>
      )}
    </>
  )
}

// ---------------- Bible ----------------

function Bible({ showScripture, notify }: { showScripture: ShowScripture; notify: (m: string) => void }) {
  const online = useOnline()
  const [q, setQ] = useState('')
  const [trId, setTrId] = useSaved('translation', 'KJV')
  useEffect(() => { // changed by voice ("give us that in NIV")
    const on = () => setTrId(JSON.parse(localStorage.getItem('sc1:translation') ?? '"KJV"'))
    addEventListener('sc1:translation', on); return () => removeEventListener('sc1:translation', on)
  }, [setTrId])
  const [per, setPer] = useSaved('versesPerSlide', 1)
  const [list, setList] = useState<Translation[]>(BUNDLED)
  const [result, setResult] = useState<Awaited<ReturnType<typeof lookup>> | 'loading'>(null)
  const [hits, setHits] = useState<{ ref: string; text: string }[]>([])

  const refreshList = useCallback(async () => {
    const [saved, licensed, remote] = await Promise.all([savedTranslations(), apiBibleTranslations(), online ? onlineTranslations() : []])
    const have = new Set([...BUNDLED, ...saved].map(t => t.id))
    setList([...BUNDLED, ...saved, ...licensed, ...remote.filter(t => !have.has(t.id))])
  }, [online])
  useEffect(() => { refreshList() }, [refreshList])

  const tr = list.find(t => t.id === trId) ?? BUNDLED[0]
  useEffect(() => {
    setHits([])
    if (!q.trim()) return setResult(null)
    let live = true
    const t = setTimeout(async () => {
      if (parseRef(q)) {
        setResult('loading')
        const r = await lookup(q, tr, per)
        if (live) setResult(r)
      } else {
        setResult(null)
        const b = tr.offline ? await offlineBible(tr.id) : undefined
        if (live) setHits(b ? searchIn(b, q) : [])
      }
    }, 180)
    return () => { live = false; clearTimeout(t) }
  }, [q, tr, per])

  const passageReady = result && result !== 'loading' ? result : null
  const books = findBooks(q)
  const add = () => passageReady && (showScripture({ title: `${passageReady.title} ${tr.code}`, slides: passageReady.slides }, true), setQ(''))
  // A found passage goes straight to Preview, so typing a reference is all it takes to get it ready to project.
  useEffect(() => {
    if (passageReady) showScripture({ title: `${passageReady.title} ${tr.code}`, slides: passageReady.slides }, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passageReady])
  return (
    <>
      <div className="bible-bar">
        <TranslationPicker list={list} value={tr} online={online} onPick={t => setTrId(t.id)} onSaved={refreshList} notify={notify} />
        <div className="field-icon">
          <Icon name="search" />
          <input className="field" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="John 3:16 or a word" aria-label="Find scripture" />
        </div>
      </div>
      <div className="lib-row">
        <span className="label">Verses per slide</span>
        <Seg label="Verses per slide" value={per} options={[1, 2, 3]} onChange={setPer} />
      </div>
      {result === 'loading' && <div className="passage passage--loading" aria-busy="true"><span /><span /><span /></div>}
      {passageReady && (
        <div className="passage passage--keep" role="button" tabIndex={0} title="Click to keep it in the lineup (or press Enter)" aria-label={`Keep ${passageReady.title} in the lineup`}
          onClick={() => add()} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), add())}>
          <div className="passage__head">
            <strong>{passageReady.title} <span className="muted">{tr.code} · {passageReady.slides.length} slide{passageReady.slides.length === 1 ? '' : 's'}</span></strong>
          </div>
          {passageReady.slides.map((s, i) => <p key={i}>{s.kind === 'text' && s.text}</p>)}
          {passageReady.slides[0]?.kind === 'text' && passageReady.slides[0].footer && <small className="passage__credit">{passageReady.slides[0].footer}</small>}
        </div>
      )}
      {books.exact && (
        <div className="bible-pick">
          <span className="label">{books.exact.name} · chapter</span>
          <div className="chapters">
            {Array.from({ length: CHAPTERS[BOOKS.indexOf(books.exact)] }, (_, i) => <button key={i} onClick={() => setQ(`${books.exact!.name} ${i + 1}`)}>{i + 1}</button>)}
          </div>
        </div>
      )}
      {(!q.trim() || books.list.length > (books.exact ? 1 : 0)) && (
        <div className="bible-pick">
          {!q.trim() && <div className="chips">{scriptureSuggestions.map(s => <button key={s} className="chip" onClick={() => setQ(s)}>{s}</button>)}</div>}
          {(!q.trim() ? [['Old Testament', BOOKS.slice(0, 39)], ['New Testament', BOOKS.slice(39)]] as const : [[books.exact ? 'Other books' : 'Books', books.list.filter(b => b !== books.exact)]] as const).map(([title, list]) => (
            <div key={title}>
              <span className="label">{title}</span>
              <div className="books">{list.map(b => <button key={b.id} onClick={() => setQ(`${b.name} `)}>{b.name}</button>)}</div>
            </div>
          ))}
        </div>
      )}
      {!!hits.length && <ul className="list">{hits.map(h => <Row key={h.ref} title={h.ref} sub={h.text} onClick={() => setQ(h.ref)} />)}</ul>}
      {q.trim() && result === null && !hits.length && !books.list.length && (
        <p className="muted pad">{parseRef(q) ? `Not found in ${tr.code}.` : tr.offline ? 'No verses contain that word.' : 'Word search works in Bibles saved on this computer.'}</p>
      )}
    </>
  )
}

function TranslationPicker({ list, value, online, onPick, onSaved, notify }: {
  list: Translation[]; value: Translation; online: boolean; onPick: (t: Translation) => void; onSaved: () => void; notify: (m: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [saving, setSaving] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    addEventListener('pointerdown', close)
    return () => removeEventListener('pointerdown', close)
  }, [open])
  const match = (t: Translation) => !q || `${t.code} ${t.name} ${t.language}`.toLowerCase().includes(q.toLowerCase())
  const local = list.filter(t => t.offline && match(t))
  const licensed = list.filter(t => t.source === 'api' && match(t))
  const remote = list.filter(t => !t.offline && !t.source && match(t)).slice(0, 120)
  const file = useRef<HTMLInputElement>(null)

  const importFile = async (f?: File) => {
    if (!f) return
    try {
      progress.set({ label: `Reading ${f.name}`, value: 0.3 })
      const data = importBible(f.name, await f.text())
      progress.set({ label: `Saving ${data.name}`, value: 0.8 })
      const t = await storeImported(data)
      progress.set({ label: `${t.code} imported · ${data.books.length} books. Works offline.`, value: 1 })
      progress.done()
      onSaved()
      onPick(t)
    } catch (e) {
      progress.set(null)
      notify(e instanceof Error && e.message.startsWith('No verses') ? e.message : 'Couldn’t read that file. Use OSIS, Zefania or USFX XML.')
    }
    if (file.current) file.current.value = ''
  }
  const remove = async (t: Translation) => {
    await removeSaved(t.id)
    if (t.id === value.id) onPick(BUNDLED[0])
    onSaved()
    notify(`Removed ${t.code} from this computer`)
  }

  const save = async (t: Translation) => {
    setSaving(t.id)
    try {
      await saveForOffline(t, v => progress.set({ label: `Saving ${t.code} for offline`, value: v }))
      progress.set({ label: `${t.code} saved. Works offline now.`, value: 1 })
      progress.done()
      onSaved()
    } catch {
      progress.set(null)
      notify(`Couldn’t download ${t.code}. Try again on a steadier connection.`)
    }
    setSaving(null)
  }

  const row = (t: Translation) => (
    <li key={t.id} className="tp__row">
      <button className={`tp__pick ${t.id === value.id ? 'is-active' : ''}`} disabled={!t.offline && !t.source && !online} onClick={() => { if (!t.offline && !ask('bibles')) return; onPick(t); setOpen(false) }}>
        <strong>{t.code}</strong><span>{t.name}{t.language !== 'English' ? ` · ${t.language}` : ''}</span>
        {t.id === value.id && <Icon name="check" />}
      </button>
      {(t.source === 'import' || (t.offline && !BUNDLED.some(b => b.id === t.id))) && (
        <button className="icon-btn" aria-label={`Remove ${t.code} from this computer`} title="Remove" onClick={() => remove(t)}><Icon name="trash" /></button>
      )}
      {!t.offline && !t.source && online && (
        <button className="icon-btn" aria-label={`Save ${t.code} for offline`} title="Save for offline" disabled={!!saving} onClick={() => ask('bibles') && save(t)}>
          {saving === t.id ? <span className="spinner" /> : <Icon name="download" />}
        </button>
      )}
    </li>
  )

  return (
    <div className="tp" ref={root} onKeyDown={e => e.key === 'Escape' && setOpen(false)}>
      <button className="dropdown__btn tp__btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => { if (!open) { onSaved(); setQ('') } setOpen(o => !o) }} title={value.name}>
        <span className="dropdown__label">{value.code}</span> <Icon name="chevronDown" size={14} className="dropdown__chev" />
      </button>
      <div className={`dropdown__menu dropdown__menu--left tp__menu ${open ? 'is-open' : ''}`} role="dialog" aria-label="Choose a translation">
        <div className="field-icon"><Icon name="search" /><input className="field" value={q} onChange={e => setQ(e.target.value)} placeholder="Search 1,500+ translations" aria-label="Search translations" autoFocus={open} /></div>
        {!!local.length && <><p className="tp__group"><Icon name="monitor" size={14} /> On this computer</p><ul>{local.map(row)}</ul></>}
        {!!licensed.length && <><p className="tp__group"><Icon name="bookmark" size={14} /> Licensed · API.Bible</p><ul>{licensed.map(row)}</ul></>}
        {online ? !!remote.length && <><p className="tp__group"><Icon name="cloud" size={14} /> Online <Tag f="bibles" /></p><ul>{remote.map(row)}</ul></> : <><p className="tp__group"><Icon name="cloud" size={14} /> Online <Tag f="bibles" /></p><p className="muted tp__note">Connect to the internet for more translations. Bibles on this computer still work.</p></>}
        {!local.length && !licensed.length && (!online || !remote.length) && q && <p className="tp__empty">No translation matches “{q}”.</p>}
        {online && list.filter(t => !t.offline && !t.source && match(t)).length > 120 && <p className="muted tp__note">Keep typing to narrow the list.</p>}
        <div className="tp__foot">
          <button className="btn btn--ghost btn--sm" onClick={() => ask('importBible') && file.current?.click()}><Icon name="folder" size={14} /> Import Bible file <Tag f="importBible" /></button>
          {!hasApiKey() && <span className="muted">Add an API.Bible key in Settings › Bibles for AMP, NLT and more.</span>}
          <input ref={file} type="file" accept=".xml,.osis,.usfx,.json,application/xml,text/xml,application/json" hidden onChange={e => importFile(e.target.files?.[0])} />
        </div>
      </div>
    </div>
  )
}

/** Text lines of every page of a PDF, top to bottom, with each line's height and the gap above it. */
async function pdfLines(file: File) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const out: PdfLine[] = []
  for (let p = 1; p <= pdf.numPages; p++) {
    out.push(...(await pageLines(await pdf.getPage(p))))
  }
  return out
}
async function pageLines(page: PDFPageProxy) {
  const out: PdfLine[] = []
  const { items } = await page.getTextContent()
  const rows = new Map<number, { x: number; s: string; h: number }[]>()
  for (const it of items) {
    if (!('str' in it) || !it.str.trim()) continue
    const y = Math.round(it.transform[5])
    rows.set(y, [...(rows.get(y) ?? []), { x: it.transform[4], s: it.str, h: it.height || Math.abs(it.transform[3]) }])
  }
  ;[...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([y, parts], i, all) => {
    out.push({ text: parts.sort((a, b) => a.x - b.x).map(x => x.s).join(' ').replace(/\s+/g, ' ').trim(), h: Math.max(...parts.map(x => x.h)), gap: i ? all[i - 1][0] - y : Infinity })
  })
  return out
}
// ---------------- Media (images, video, audio, PDF / PowerPoint) ----------------

async function importPdf(file: File, onPage: (i: number, n: number) => void) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const ids: string[] = [], pages: string[][] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    onPage(i, pdf.numPages)
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale: 1920 / page.getViewport({ scale: 1 }).width })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('render failed'))), 'image/jpeg', 0.9))
    const id = uid()
    await media.put({ id, name: `${file.name} · ${i}`, type: 'image/jpeg', blob, tag: 'pdf' })
    ids.push(id)
    pages.push((await pageLines(page)).map(l => l.text)) // the page is a picture; its words let listening follow the presenter
  }
  const words = withoutFooters(pages)
  return ids.map((id, i) => ({ id, words: words[i] || undefined }))
}

function Media({ mediaList, setMediaList, addItem, notify, onApplyBg, onBrowseOnline }: {
  mediaList: MediaInfo[]; setMediaList: (f: (m: MediaInfo[]) => MediaInfo[]) => void; addItem: AddItem; notify: (m: string, a?: Toast['action']) => void; onApplyBg: (bg: Background) => void; onBrowseOnline: () => void
}) {
  const file = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [view, setView] = useSaved<'all' | 'local' | 'online' | 'audio'>('mediaView', 'all')
  const [folder, setFolder] = useState<string | null>(null)
  const [extraFolders, setExtraFolders] = useSaved<string[]>('mediaFolders', [])
  const [naming, setNaming] = useState<null | { from?: string }>(null)
  const [renaming, setRenaming] = useState<string | null>(null) // a file

  // Anywhere in the window is close enough: a file dropped beside the box still lands here.
  useEffect(() => {
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const over = (e: DragEvent) => { if (files(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; setDrag(true) } }
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDrag(false) }
    const drop = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer!.files) } }
    addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop)
    return () => { removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop) }
  })

  const addFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? [])
    for (const [i, f] of list.entries()) {
      const label = list.length > 1 ? `Importing ${i + 1} of ${list.length}: ${f.name}` : `Importing ${f.name}`
      if (!(await roomFor(f.size))) return progress.set(null)
      try {
        if (f.type === 'application/pdf') {
          const pages = await importPdf(f, (p, n) => progress.set({ label: `${f.name}: page ${p} of ${n}`, value: (p - 1) / n }))
          addItem({ kind: 'pdf', title: f.name.replace(/\.pdf$/i, ''), slides: pages.map((p, k) => ({ kind: 'media', mediaId: p.id, name: `Slide ${k + 1}`, type: 'image/jpeg', words: p.words })) })
        } else if (/\.(pptx?|key)$/i.test(f.name)) {
          notify('For PowerPoint or Keynote, choose File › Export › PDF, then drop the PDF here.')
        } else if (/^(image|video|audio)\//.test(f.type)) {
          const err = tooBig(f)
          if (err) { notify(err); continue }
          progress.set({ label, value: i / list.length })
          const row = { id: uid(), name: f.name, type: f.type, blob: f as Blob, folder: folder ?? undefined }
          await media.put(row)
          setMediaList(m => [...m, { id: row.id, name: row.name, type: row.type, folder: row.folder }])
        } else notify(`${f.name} isn’t an image, video, audio or PDF file`)
      } catch {
        notify(`Couldn’t import ${f.name}. The file may be damaged or the disk full.`)
      }
    }
    progress.set({ label: 'Import finished', value: 1 })
    progress.done()
  }

  const all = mediaList.filter(m => !m.tag || m.tag === 'background')
  const isOnline = (m: MediaInfo) => m.tag === 'background'
  const folders = [...new Set([...extraFolders, ...all.map(m => m.folder).filter((f): f is string => !!f)])].sort((x, y) => x.localeCompare(y))
  const isAudio = (m: MediaInfo) => m.type.startsWith('audio')
  const inView = all.filter(m => view === 'all' || (view === 'audio' ? isAudio(m) : (view === 'online') === isOnline(m)))
  const shown = folder ? inView.filter(m => m.folder === folder) : inView

  const moveTo = async (m: MediaInfo, to: string | undefined) => {
    await media.patch(m.id, { folder: to })
    setMediaList(l => l.map(x => (x.id === m.id ? { ...x, folder: to } : x)))
    notify(to ? `Moved to “${to}”` : 'Moved out of the folder')
  }
  const rename = async (m: MediaInfo, raw: string) => {
    setRenaming(null)
    const base = raw.trim().slice(0, 80), name = base + (m.name.match(EXT)?.[0] ?? '') // the file type stays on, out of sight
    if (!base || name === m.name) return
    await media.patch(m.id, { name })
    setMediaList(l => l.map(x => (x.id === m.id ? { ...x, name } : x)))
  }
  const remove = async (m: MediaInfo) => {
    const row = await media.get(m.id)
    await media.remove(m.id)
    setMediaList(l => l.filter(x => x.id !== m.id))
    notify(`Removed “${m.name}”`, row && { label: 'Undo', run: () => media.put(row).then(() => setMediaList(l => [...l, m])) })
  }
  const nameFolder = (raw: string) => {
    const name = raw.trim().slice(0, 40)
    const from = naming?.from
    setNaming(null)
    if (!name || name === from) return
    if (folders.includes(name)) return notify(`There’s already a folder called “${name}”`)
    if (from) {
      all.filter(m => m.folder === from).forEach(m => media.patch(m.id, { folder: name }))
      setMediaList(l => l.map(x => (x.folder === from ? { ...x, folder: name } : x)))
      setExtraFolders(f => f.map(x => (x === from ? name : x)))
    } else setExtraFolders(f => [...f, name])
    setFolder(name)
  }
  const deleteFolder = (name: string) => {
    const items = all.filter(m => m.folder === name)
    items.forEach(m => media.patch(m.id, { folder: undefined }))
    setMediaList(l => l.map(x => (x.folder === name ? { ...x, folder: undefined } : x)))
    setExtraFolders(f => f.filter(x => x !== name))
    setFolder(null)
    notify(`Folder “${name}” deleted. ${items.length ? 'Its files are back in the main list.' : ''}`)
  }
  const add = (m: MediaInfo) => {
    const title = m.name.replace(EXT, '')
    addItem(m.type.startsWith('audio')
      ? { kind: 'audio', title, slides: [{ kind: 'audio', mediaId: m.id, name: m.name }] }
      : { kind: 'media', title, slides: [{ kind: 'media', mediaId: m.id, name: m.name, type: m.type }] })
  }

  const tile = (m: MediaInfo) => {
    const kind = m.type.split('/')[0]
    return (
      <li key={m.id} className="mtile" draggable={renaming !== m.id} onDragStart={e => { e.dataTransfer.setData('text/sc-media', m.id); e.dataTransfer.effectAllowed = 'move' }}>
        <button className="mtile__thumb" onClick={() => add(m)} aria-label={`Add ${m.name} to the lineup`} title="Add to lineup">
          {kind === 'audio' ? <span className="mtile__audio"><Icon name="play" size={20} /></span> : <BgLayer bg={{ type: 'media', mediaId: m.id, mediaType: m.type }} small />}
          {kind !== 'image' && <span className="mtile__kind">{kind === 'video' ? 'Video' : 'Audio'}</span>}
          {!folder && m.folder && <span className="mtile__folder"><Icon name="folder" size={12} /> {m.folder}</span>}
          <span className="mtile__add"><Icon name="plus" size={16} /></span>
        </button>
        <div className="mtile__meta">
          {renaming === m.id
            ? <input className="mtile__name mtile__rename" autoFocus defaultValue={m.name.replace(EXT, '')} maxLength={80} aria-label={`New name for ${m.name}`} onFocus={e => e.target.select()} onBlur={e => rename(m, e.target.value)}
                onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.currentTarget.value = ''; e.currentTarget.blur() } }} />
            : isOnline(m) ? <span className="mtile__name" title={m.name}>{m.name.replace(EXT, '')}</span> // its name is also the credit to who made it
            : <button className="mtile__name" title="Rename" onClick={() => setRenaming(m.id)}>{m.name.replace(EXT, '')}</button>}
          <span className="mtile__tools">
            <Dropdown align="right" label={<><Icon name="more" size={16} /><span className="sr-only">More for {m.name}</span></>} items={[
              ...(isOnline(m) ? [] : [{ label: <><Icon name="pencil" size={14} /> Rename</>, onSelect: () => setRenaming(m.id) }]),
              ...(kind !== 'audio' ? [{ label: <><Icon name="image" size={14} /> Use as background</>, onSelect: () => onApplyBg({ type: 'media', mediaId: m.id, mediaType: m.type }) }, 'divider' as const] : []),
              ...folders.map(f => ({ label: <><Icon name="folder" size={14} /> Move to {f}</>, active: m.folder === f, onSelect: () => moveTo(m, f) })),
              ...(m.folder ? [{ label: 'Remove from folder', onSelect: () => moveTo(m, undefined) }] : []),
              { label: <><Icon name="plus" size={14} /> New folder…</>, onSelect: () => setNaming({}) },
              'divider' as const,
              { label: <><Icon name="trash" size={14} /> Delete</>, danger: true, onSelect: () => remove(m) },
            ]} />
          </span>
        </div>
      </li>
    )
  }

  const section = (title: string, items: MediaInfo[], icon: 'music' | 'monitor' | 'cloud') => !!items.length && (
    <section className="mgroup" key={title}>
      <h3><Icon name={icon} size={14} /> {title} <span className="muted">{items.length}</span></h3>
      <ul className="mgrid">{items.map(tile)}</ul>
    </section>
  )

  const dropOn = (to: string | undefined) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('text/sc-media')) { e.preventDefault(); e.currentTarget.classList.add('is-target') } },
    onDragLeave: (e: React.DragEvent) => e.currentTarget.classList.remove('is-target'),
    onDrop: (e: React.DragEvent) => {
      e.currentTarget.classList.remove('is-target')
      const m = all.find(x => x.id === e.dataTransfer.getData('text/sc-media'))
      if (m && m.folder !== to) { e.preventDefault(); moveTo(m, to) }
    },
  })

  return (
    <>
      <button className={`drop ${drag ? 'is-over' : ''}`} onClick={() => file.current?.click()}>
        <span className="drop__files" aria-hidden="true">{(view === 'audio' ? ['music', 'music', 'music'] as const : ['image', 'play', 'music'] as const).map((n, i) => <i key={i}><Icon name={n} size={15} /></i>)}</span>
        <span className="drop__text">
          <strong>{drag ? 'Let go to add' : <>Drop {view === 'audio' ? 'audio' : 'files'} or <u>browse</u></>}</strong>
          <span>{folder ? <>Goes into {folder}</> : view === 'audio' ? 'MP3, WAV or M4A' : 'Photo, video, audio, PDF'}</span>
        </span>
      </button>
      <input ref={file} type="file" accept={view === 'audio' ? 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac' : 'image/*,video/*,audio/*,application/pdf,.ppt,.pptx,.key'} multiple hidden onChange={e => { addFiles(e.target.files); e.target.value = '' }} />

      <Seg label="Show" full value={view} onChange={setView} options={[{ value: 'all', label: 'All' }, { value: 'local', label: 'This computer' }, { value: 'online', label: 'Online' }, { value: 'audio', label: 'Audio' }]} />
      <MediaRoom count={mediaList.length} />

      <div className="folders" role="list" aria-label="Folders">
        <button role="listitem" className={`folder ${!folder ? 'is-on' : ''}`} onClick={() => setFolder(null)} {...dropOn(undefined)}>
          <Icon name="image" size={14} /> All files <span>{inView.length}</span>
        </button>
        {folders.map(f => (
          <span role="listitem" key={f} className={`folder-chip ${folder === f ? 'is-on' : ''}`}>
            <button className={`folder ${folder === f ? 'is-on' : ''}`} onClick={() => setFolder(f)} onDoubleClick={() => setNaming({ from: f })} title={`${f} · drop files here · double-click to rename`} {...dropOn(f)}>
              <Icon name="folder" size={14} /> <span className="folder__name">{f}</span> <span>{inView.filter(m => m.folder === f).length}</span>
            </button>
            {folder === f && (
              <Dropdown align="right" label={<span className="sr-only">Options for {f}</span>} items={[
                { label: <><Icon name="pencil" size={14} /> Rename</>, onSelect: () => setNaming({ from: f }) },
                { label: <><Icon name="trash" size={14} /> Delete folder (keeps files)</>, danger: true, onSelect: () => deleteFolder(f) },
              ]} />
            )}
          </span>
        ))}
        {naming ? (
          <form className="folder folder--input" onSubmit={e => { e.preventDefault(); nameFolder(new FormData(e.currentTarget).get('n') as string) }}>
            <Icon name="folder" size={14} />
            <input name="n" autoFocus defaultValue={naming.from ?? ''} placeholder="Folder name" aria-label="Folder name" onBlur={e => nameFolder(e.target.value)} onKeyDown={e => e.key === 'Escape' && setNaming(null)} />
          </form>
        ) : (
          <button className="folder folder--new" onClick={() => setNaming({})}><Icon name="plus" size={14} /> New folder</button>
        )}
      </div>


      {view === 'audio' && !shown.length && !folder ? (
        <p className="muted pad">No audio yet. Add music from this computer, or search for music online below.</p>
      ) : !all.length ? (
        <p className="muted pad">Images, videos and audio you add appear here. Backgrounds you download online appear too.</p>
      ) : !shown.length ? (
        <div className="pad media-empty">
          <p className="muted">{folder ? 'This folder is empty. Drag files onto its name, or use the folder button on a file.' : view === 'online' ? 'Backgrounds you pick from the online library show up here.' : 'Nothing here yet.'}</p>
          {!folder && view === 'online' && <button className="btn btn--ghost btn--sm" onClick={onBrowseOnline}>Browse online backgrounds</button>}
        </div>
      ) : folder || view !== 'all' ? (
        <ul className="mgrid">{shown.map(tile)}</ul>
      ) : (
        <>
          {section('Audio', shown.filter(isAudio), 'music')}
          {section('This computer', shown.filter(m => !isAudio(m) && !isOnline(m)), 'monitor')}
          {section('Online', shown.filter(m => !isAudio(m) && isOnline(m)), 'cloud')}
        </>
      )}
      {view === 'audio' && <FreeMusic setMediaList={setMediaList} notify={notify} />}
    </>
  )
}

// ---------------- Backgrounds ----------------

/** The size limit for media people upload; null when the file is fine. */
function tooBig(f: File) {
  const mb = f.size / 1048576
  if (f.type.startsWith('video') && mb > MAX_VIDEO_MB) return `${f.name} is ${Math.round(mb)} MB. Videos can be up to ${MAX_VIDEO_MB} MB. Try a shorter clip or export it at 1080p.`
  if (f.type.startsWith('image') && mb > MAX_IMAGE_MB) return `${f.name} is ${Math.round(mb)} MB. Pictures can be up to ${MAX_IMAGE_MB} MB.`
  return null
}

function Backgrounds({ mediaList, setMediaList, onApplyBg, notify }: {
  mediaList: MediaInfo[]; setMediaList: (f: (m: MediaInfo[]) => MediaInfo[]) => void; onApplyBg: (bg: Background | undefined) => void; notify: (m: string) => void
}) {
  const saved = mediaList.filter(m => (m.tag === 'background' || !m.tag) && /^(image|video)/.test(m.type)) // not downloaded music
  const upload = useRef<HTMLInputElement>(null)
  const [view, setView] = useSaved<'motion' | 'colors' | 'saved' | 'online'>('bgView', 'motion')
  return (
    <div className="bgs">
      <Seg label="Background type" value={view} onChange={setView} options={[{ value: 'motion', label: 'Motion' }, { value: 'colors', label: 'Colors' }, { value: 'saved', label: 'Saved' }, { value: 'online', label: 'Online' }]} />
      <div className="bgs__bar">
        <p className="muted">Tap one to use it behind the selected item. {view === 'online' && <Tag f="online" />}</p>
        <button className="btn btn--ghost btn--sm" onClick={() => onApplyBg(undefined)}>Use the style’s background</button>
      </div>
      {view === 'motion' && (
        <div className="tiles">
          {motions.map(m => (
            <button key={m.id} className="tile" onClick={() => onApplyBg({ type: 'motion', id: m.id })} aria-label={`${m.name} motion background`}>
              <Motion id={m.id} paused /><span>{m.name}</span>
            </button>
          ))}
          {BG_FX.map(b => (
            <button key={b.id} className="tile" onClick={() => { const f = lookOf(b); if (!f || ask(f)) onApplyBg({ type: 'fx', id: b.id }) }} aria-label={`${b.name} motion background`}>
              {lookOf(b) && <Tag f={lookOf(b)!} />}
              <BgLayer bg={{ type: 'fx', id: b.id }} small /><span>{b.name}</span>
            </button>
          ))}
        </div>
      )}
      {view === 'colors' && (
        <div className="tiles tiles--small">
          {gradients.map(g => <button key={g} className="tile" style={{ background: g }} onClick={() => onApplyBg({ type: 'css', value: g })} aria-label="Color background" />)}
        </div>
      )}
      {view === 'saved' && (
        <>
          <button className="btn btn--primary btn--sm" onClick={() => upload.current?.click()}><Icon name="plus" size={14} /> Upload a picture or video</button>
          <p className="muted">Videos up to {MAX_VIDEO_MB} MB, pictures up to {MAX_IMAGE_MB} MB. Works offline.</p>
          <input ref={upload} type="file" accept="image/*,video/*" hidden onChange={async e => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            const err = tooBig(f)
            if (err) return notify(err)
            if (!(await roomFor(f.size))) return
            try {
              const row = { id: uid(), name: f.name, type: f.type, blob: f as Blob }
              await media.put(row)
              setMediaList(m => [...m, { id: row.id, name: row.name, type: row.type }])
              onApplyBg({ type: 'media', mediaId: row.id, mediaType: row.type })
            } catch { notify(`Couldn’t save ${f.name}. The disk may be full.`) }
          }} />
          {saved.length ? (
            <div className="tiles">
              {saved.map(m => (
                <button key={m.id} className="tile" onClick={() => onApplyBg({ type: 'media', mediaId: m.id, mediaType: m.type })} aria-label={m.name} title={m.name}>
                  <BgLayer bg={{ type: 'media', mediaId: m.id, mediaType: m.type }} small />
                </button>
              ))}
            </div>
          ) : <p className="muted">Nothing saved yet. Upload one, or pick one from Online.</p>}
        </>
      )}
      {view === 'online' && <OnlineBackgrounds setMediaList={setMediaList} onApplyBg={onApplyBg} notify={notify} />}
    </div>
  )
}

type Photo = { id: string; author: string; score: number; thumb?: string; full?: string; credit?: string }

// Suggestion label → the search that returns church-appropriate photos for it
const BG_IDEAS: [string, string][] = [['Prayer', 'praying hands'], ['Worship', 'worship hands raised'], ['Cross', 'christian cross'], ['Sky', 'sky clouds'], ['Light', 'light rays'], ['Mountains', 'mountains'], ['Water', 'calm water'], ['Candles', 'church candles']]

/** Openverse: openly licensed photos, searchable, no account needed. Commercial-use licences only. */
async function searchPhotos(q: string, page: number): Promise<Photo[]> {
  const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&aspect_ratio=wide&license_type=commercial&mature=false&page_size=20&page=${page}`)
  if (!res.ok) throw new Error(String(res.status))
  const data: { results: { id: string; title?: string; creator?: string; license: string; url: string; thumbnail: string }[] } = await res.json()
  return data.results.map(r => ({ id: r.id, author: r.creator || 'Unknown', score: 0, thumb: r.thumbnail, full: r.url, credit: `${r.title || 'Photo'} by ${r.creator || 'unknown'} (CC ${r.license.toUpperCase()})` }))
}

/** How busy a picture is: mean brightness change between neighbouring pixels of a 48×27 sample. Lower = calmer = better behind text. */
function busyness(img: HTMLImageElement) {
  const c = document.createElement('canvas')
  c.width = 48
  c.height = 27
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, 48, 27)
  const d = ctx.getImageData(0, 0, 48, 27).data
  const lum = (i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  let sum = 0
  for (let y = 0; y < 27; y++) for (let x = 0; x < 47; x++) sum += Math.abs(lum((y * 48 + x) * 4) - lum((y * 48 + x + 1) * 4))
  return sum / (27 * 47)
}

const CALM_LIMIT = 9 // picked by eye: above this, text starts fighting the photo

function OnlineBackgrounds({ setMediaList, onApplyBg, notify }: { setMediaList: (f: (m: MediaInfo[]) => MediaInfo[]) => void; onApplyBg: (bg: Background) => void; notify: (m: string) => void }) {
  const online = useOnline()
  const [photos, setPhotos] = useState<Photo[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const page = useRef(Math.floor(Math.random() * 25) + 1)
  const [query, setQuery] = useState('')
  const [searched, setSearched] = useState('')
  const searchPage = useRef(1)
  const [viewing, setViewing] = useState<number | null>(null)

  const search = async (q: string) => {
    q = q.trim()
    setQuery(q); setSearched(q); setPhotos([]); searchPage.current = 1
    if (!q) return load()
    setLoading(true)
    try { setPhotos(await searchPhotos(q, searchPage.current++)) } catch { notify('Search didn’t work. Check the internet connection.') }
    setLoading(false)
  }

  const load = async () => {
    setLoading(true)
    if (searched) {
      try { const more = await searchPhotos(searched, searchPage.current++); setPhotos(prev => [...prev, ...more]) } catch { notify('Couldn’t load more results.') }
      return setLoading(false)
    }
    try {
      // Picsum serves free Unsplash-licensed photos. We ask for a soft blur so detail never fights the lyrics.
      const res = await fetch(`https://picsum.photos/v2/list?page=${page.current++}&limit=30`)
      const list: { id: string; author: string; width: number; height: number }[] = await res.json()
      const scored = await Promise.all(list.filter(p => p.width > p.height).map(p => new Promise<Photo>(resolve => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => {
          try { resolve({ id: p.id, author: p.author, score: busyness(img) }) } catch { resolve({ id: p.id, author: p.author, score: 0 }) }
        }
        img.onerror = () => resolve({ id: p.id, author: p.author, score: 99 })
        img.src = `https://picsum.photos/id/${p.id}/320/180?blur=2`
      })))
      setPhotos(prev => [...prev, ...scored.filter(p => p.score < CALM_LIMIT).sort((a, b) => a.score - b.score)])
    } catch {
      notify('Couldn’t load online backgrounds. Check the internet connection.')
    }
    setLoading(false)
  }

  useEffect(() => {
    if (online && !photos.length) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online])

  const save = async (p: Photo) => {
    if (!ask('online')) return
    setBusyId(p.id)
    try {
      const blob = await fetchWithProgress(p.full ?? `https://picsum.photos/id/${p.id}/1920/1080?blur=3`, v => progress.set({ label: 'Downloading background', value: v }))
      const row = { id: uid(), name: p.credit ?? `Photo by ${p.author} (Unsplash)`, type: blob.type || 'image/jpeg', blob, tag: 'background' as const }
      if (!(await roomFor(blob.size))) return setBusyId(null), progress.set(null)
      await media.put(row)
      setMediaList(m => [...m, { id: row.id, name: row.name, type: row.type, tag: 'background' }])
      onApplyBg({ type: 'media', mediaId: row.id, mediaType: row.type })
      progress.set({ label: 'Saved for offline use', value: 1 })
      progress.done()
    } catch {
      progress.set(null)
      notify('Download failed. Try again when the connection is steadier.')
    }
    setBusyId(null)
  }

  return (
    <>
      <p className="muted">Pictures you pick are saved for offline use.</p>
      {!online ? (
        <p className="muted pad">Connect to the internet to browse more. Everything above works offline.</p>
      ) : (
        <>
          <form className="search" role="search" onSubmit={e => { e.preventDefault(); search(query) }}>
            <Icon name="search" size={16} />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search, e.g. prayer, sunrise, cross" aria-label="Search backgrounds" />
            {searched && <button type="button" aria-label="Clear search" onClick={() => search('')}><Icon name="x" size={14} /></button>}
          </form>
          <div className="chips">
            {BG_IDEAS.map(([t, q]) => <button key={t} className={`chip ${searched === q ? 'is-on' : ''}`} onClick={() => search(q)}>{t}</button>)}
          </div>
          <div className="tiles">
            {photos.map((p, i) => (
              <div key={p.id} className="ptile">
                <button className={`tile tile--photo ${busyId === p.id ? 'is-busy' : ''}`} onClick={() => save(p)} disabled={!!busyId} aria-label={`Use ${p.credit ?? `photo by ${p.author}`}`} title={p.credit ?? `Photo by ${p.author}`}>
                  <img src={p.thumb ?? `https://picsum.photos/id/${p.id}/320/180?blur=2`} alt="" loading="lazy" />
                </button>
                <button className="ptile__zoom" onClick={() => setViewing(i)} aria-label="View larger" title="View larger"><Icon name="expand" size={14} /></button>
              </div>
            ))}
            {loading && Array.from({ length: 6 }, (_, i) => <div key={i} className="tile tile--skeleton" aria-hidden="true" />)}
          </div>
          {!loading && searched && !photos.length && <p className="muted pad">No photos for “{searched}”. Try a simpler word, like light or sky.</p>}
          {viewing !== null && photos[viewing] && (
            <PhotoView photo={photos[viewing]} index={viewing} count={photos.length} busy={busyId === photos[viewing].id}
              onIndex={setViewing} onClose={() => setViewing(null)} onUse={async () => { await save(photos[viewing]); setViewing(null) }} />
          )}
          {(photos.length > 0 || loading) && <button className="btn btn--ghost btn--sm" onClick={load} disabled={loading}>{loading ? 'Finding photos…' : 'Show more'}</button>}
        </>
      )}
    </>
  )
}

/** Full-size look at one online photo before saving it. ← → browse, Esc closes. */
function PhotoView({ photo, index, count, busy, onIndex, onClose, onUse }: { photo: Photo; index: number; count: number; busy: boolean; onIndex: (i: number) => void; onClose: () => void; onUse: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight' && index < count - 1) onIndex(index + 1)
      else if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    addEventListener('keydown', k, true) // capture: the main window's slide keys must not fire underneath
    return () => removeEventListener('keydown', k, true)
  })
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Background photo">
      <div className="lightbox__scrim" onClick={onClose} />
      <header className="lightbox__head">
        <div><span className="muted">{photo.credit ?? `Photo by ${photo.author}`}</span></div>
        <button className="lightbox__close" onClick={onClose} aria-label="Close"><Icon name="x" size={20} /></button>
      </header>
      <div className="lightbox__stage">
        <button className="lightbox__nav" onClick={() => onIndex(index - 1)} disabled={index === 0} aria-label="Previous photo"><Icon name="chevronLeft" size={28} /></button>
        <div className="lightbox__screen photo-view">
          {/* thumb shows instantly underneath while the full image loads */}
          <img key={photo.id} src={photo.full ?? `https://picsum.photos/id/${photo.id}/1600/900?blur=3`} alt="" style={{ backgroundImage: `url(${photo.thumb ?? `https://picsum.photos/id/${photo.id}/320/180?blur=2`})` }} />
        </div>
        <button className="lightbox__nav" onClick={() => onIndex(index + 1)} disabled={index === count - 1} aria-label="Next photo"><Icon name="chevronRight" size={28} /></button>
      </div>
      <footer className="lightbox__foot">
        <span className="muted lightbox__count">{index + 1} of {count}</span>
        <div className="lightbox__actions">
          <button className="btn btn--primary" onClick={onUse} disabled={busy}>{busy ? 'Saving…' : 'Use as background'}</button>
        </div>
      </footer>
    </div>,
    document.body,
  )
}

// ---------------- More: live feeds, web, timers, text slides, sections ----------------

function More({ addItem, notify }: { addItem: AddItem; notify: (m: string) => void }) {
  const online = useOnline()
  const [cams, setCams] = useState<MediaDeviceInfo[]>([])
  const [url, setUrl] = useState('')
  const [section, setSection] = useState('')

  const findCams = async () => {
    if (!ask('camera')) return
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true })
      s.getTracks().forEach(t => t.stop())
      setCams((await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'))
    } catch {
      notify('Camera access was blocked. Allow it in the browser’s site settings.')
    }
  }

  return (
    <div className="more">
      <h3>Live feeds <Tag f="camera" /></h3>
      <p className="muted">Cameras and capture cards (Blackmagic, Magewell, AJA show up here).</p>
      {cams.length ? (
        <ul className="list">{cams.map((c, i) => <Row key={c.deviceId} title={c.label || `Camera ${i + 1}`} sub="Live video" onClick={() => addItem({ kind: 'camera', title: c.label || `Camera ${i + 1}`, slides: [{ kind: 'camera', deviceId: c.deviceId, name: c.label || `Camera ${i + 1}` }] })} />)}</ul>
      ) : <button className="btn btn--ghost btn--sm" onClick={findCams}>Find cameras</button>}

      <h3>Web page or YouTube</h3>
      <p className="muted">For a live stream, open it on YouTube, press Share, and paste the link. Most other sites (Facebook, Instagram) block being shown inside other apps.</p>
      <form className="inline-form" onSubmit={e => {
        e.preventDefault()
        try {
          const u = new URL(/^https?:\/\//.test(url.trim()) ? url.trim() : `https://${url.trim()}`)
          // new URL() happily accepts "not a url"; a real address has no spaces and a dotted host (or is localhost)
          if (/\s/.test(url.trim()) || !(u.hostname.includes('.') || u.hostname === 'localhost')) throw new Error('bad address')
          if (/youtube\.com\/(@|c\/|user\/)/.test(u.href)) return notify('YouTube can’t play a channel’s @name link. Open the live stream, press Share, and paste that link.')
          addItem({ kind: 'web', title: u.hostname, slides: [{ kind: 'web', url: u.href, name: u.hostname }] })
          setUrl('')
        } catch { notify('That doesn’t look like a web address') }
      }}>
        <input className="field" value={url} onChange={e => setUrl(e.target.value)} placeholder={online ? 'youtube.com/watch?v=…' : 'Needs internet'} disabled={!online} aria-label="Web address" />
        <button className="btn btn--ghost" disabled={!online || !url.trim()}>Add</button>
      </form>

      <h3>Your own text slides</h3>
      <p className="muted">Blank slides you type yourself, for a welcome, announcements or prayer points.</p>
      <button className="btn btn--ghost btn--sm" onClick={() => addItem({ kind: 'text', title: 'Text slides', source: '', slides: [{ kind: 'text', text: '' }] })}><Icon name="plus" size={14} /> New text slides</button>

      <h3>Section divider</h3>
      <p className="muted">A label in the lineup that splits it into parts, like Worship or Sermon. It never shows on the screen.</p>
      <form className="inline-form" onSubmit={e => { e.preventDefault(); if (section.trim()) { addItem({ kind: 'header', title: section.trim(), slides: [] }); setSection('') } }}>
        <input className="field" value={section} onChange={e => setSection(e.target.value)} placeholder="e.g. Worship" aria-label="Divider name" />
        <button className="btn btn--ghost" disabled={!section.trim()}>Add divider</button>
      </form>
    </div>
  )
}

// ---------------- Titles ----------------
const TITLE_IDEAS = ['Welcome', 'Opening Prayer', 'Offering', 'Communion', 'Benediction', 'Worship']

function Titles({ addItem, updateItem, hasItem, isLive }: { addItem: AddItem; updateItem: UpdateItem; hasItem: (id: string) => boolean; isLive: (id: string) => boolean }) {
  const [text, setText] = useState('')
  const [look, setLook] = useSaved<TitleLook>('titleLook', { fx: 'word', bgfx: 'aurora' })
  const [layout, setLayout] = useSaved<TitleLayout>('titleLayout', 'full')
  // The title being worked on: the first letter typed (or a quick option) adds it to the service and shows it; every change after updates it in place.
  const [draftId, setDraftId] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  // fresh: a quick option always adds its own announcement; typing starts a new one once the current one is on screen.
  const put = (t: string, l: TitleLook, lay: TitleLayout, fresh = false) => {
    const item = makeTitle(t.trim() || 'Opening Prayer', 'plain', lay, l)
    if (!fresh && draftId && hasItem(draftId) && !isLive(draftId)) updateItem(draftId, { title: item.title, slides: item.slides })
    else setDraftId(addItem(item))
  }
  return (
    <form className="more" onSubmit={e => {
      e.preventDefault()
      if (!text.trim()) return
      put(text, look, layout)
      setDraftId(null) // the next change starts a new title
      setText('')
      field.current?.focus()
    }}>
      <input ref={field} className="field" autoFocus maxLength={TITLE_MAX} value={text} onChange={e => { setText(e.target.value); if (!e.target.value.trim()) setDraftId(null); else put(e.target.value, look, layout) }} placeholder="Opening Prayer" aria-label="Announcement text" />
      <div className="chips">
        {TITLE_IDEAS.map(t => <button key={t} type="button" className="chip" onClick={() => { setText(t); put(t, look, layout, true); field.current?.focus() }}>{t}</button>)}
      </div>
      <TitleStyle value={{ ...look, layout }} onChange={({ layout: l, ...rest }) => { setLook(rest); setLayout(l); put(text, rest, l) }} />
    </form>
  )
}

// ---------------- Timers ----------------
function Timers({ addItem, notify }: { addItem: AddItem; notify: (m: string) => void }) {
  const [until, setUntil] = useState('10:30')
  const [custom, setCustom] = useState('')
  const [cdLabel, setCdLabel] = useSaved('countdownLabel', 'Service begins in')
  return (
    <div className="more">
      <h3>Quick timers</h3>
      <div className="chips">
        {[5, 10, 15, 30].map(min => <button key={min} className="chip" onClick={() => addItem({ kind: 'countdown', title: `${min}-minute countdown`, slides: [{ kind: 'countdown', minutes: min, label: cdLabel.trim() }] })}>{min} min</button>)}
        <button className="chip" onClick={() => addItem({ kind: 'clock', title: 'Clock', slides: [{ kind: 'clock' }] })}>Clock</button>
      </div>
      <div className="countdown-maker">
        <span className="label">Custom length</span>
        <form className="inline-form" onSubmit={e => {
          e.preventDefault()
          const secs = parseDuration(custom)
          if (!secs) return notify('Type a length like 1:30')
          addItem({ kind: 'countdown', title: `${formatDuration(secs)} countdown`, slides: [{ kind: 'countdown', seconds: secs, label: cdLabel.trim() }] })
        }}>
          <input className="field field--time" value={custom} onChange={e => setCustom(maskDuration(e.target.value))} placeholder="1:30" inputMode="numeric" aria-label="Countdown length, minutes and seconds" />
          <button className="btn btn--ghost">Add</button>
        </form>
        <span className="label">Count down to a time</span>
        <form className="inline-form" onSubmit={e => { e.preventDefault(); if (/^\d{1,2}:\d{2}$/.test(until) && Number(until.split(':')[0]) < 24) addItem({ kind: 'countdown', title: `Countdown to ${until}`, slides: [{ kind: 'countdown', until, label: cdLabel.trim() }] }); else notify('Use a 24-hour time like 10:30') }}>
          <input className="field field--time" value={until} onChange={e => setUntil(maskDuration(e.target.value))} aria-label="Count down to time (24-hour)" placeholder="10:30" inputMode="numeric" />
          <button className="btn btn--ghost">Add</button>
        </form>
        <span className="label">Text above the timer</span>
        <input className="field" value={cdLabel} onChange={e => setCdLabel(e.target.value)} placeholder="Leave empty for timer only" aria-label="Countdown heading" />
      </div>

    </div>
  )
}

// ---------------- Free music ----------------
type Track = { id: string; title: string; creator: string; license: string; url: string; seconds: number }
const EXT = /\.[a-z0-9]{2,5}$/i // the file type at the end of a name
const MUSIC_IDEAS = ['Soft piano', 'Ambient pad', 'Calm guitar', 'Strings', 'Peaceful']

/** Openverse audio from Freesound only: its files allow download, so a picked track works offline. */
async function searchMusic(q: string): Promise<Track[]> {
  const res = await fetch(`https://api.openverse.org/v1/audio/?q=${encodeURIComponent(q)}&license_type=commercial&source=freesound&length=medium,long&page_size=12`)
  if (!res.ok) throw new Error(String(res.status))
  const data: { results: { id: string; title: string; creator?: string; license: string; url: string; duration?: number }[] } = await res.json()
  return data.results.map(r => ({ id: r.id, title: r.title.replace(/\.(wav|mp3|flac|ogg|aiff?)$/i, ''), creator: r.creator || 'unknown', license: r.license, url: r.url, seconds: Math.round((r.duration ?? 0) / 1000) }))
}

function FreeMusic({ setMediaList, notify }: { setMediaList: (f: (m: MediaInfo[]) => MediaInfo[]) => void; notify: (m: string) => void }) {
  const online = useOnline()
  const [query, setQuery] = useState('')
  const [searched, setSearched] = useState('')
  const [tracks, setTracks] = useState<Track[]>([])
  const [loading, setLoading] = useState(false)
  const [playing, setPlaying] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => () => audio.current?.pause(), [])

  const search = async (q: string) => {
    q = q.trim(); if (!q || !ask('music')) return
    setQuery(q); setSearched(q); setLoading(true)
    try { setTracks(await searchMusic(q)) } catch { notify('Music search didn’t work. Check the internet connection.') }
    setLoading(false)
  }

  const toggle = (t: Track) => {
    audio.current?.pause()
    if (playing === t.id) return setPlaying(null)
    audio.current = new Audio(t.url)
    audio.current.onended = () => setPlaying(null)
    audio.current.play().then(() => setPlaying(t.id), () => notify('Couldn’t play that preview.'))
  }

  const save = async (t: Track) => {
    if (!ask('music')) return
    setBusy(t.id)
    try {
      const blob = await fetchWithProgress(t.url, v => progress.set({ label: 'Downloading music', value: v }))
      const row = { id: uid(), name: `${t.title} by ${t.creator} (CC ${t.license.toUpperCase()})`, type: blob.type || 'audio/mpeg', blob, tag: 'background' as const }
      if (!(await roomFor(blob.size))) return setBusy(null), progress.set(null)
      await media.put(row)
      setMediaList(m => [...m, { id: row.id, name: row.name, type: row.type, tag: 'background' }])
      progress.set({ label: 'Saved to Media for offline use', value: 1 }); progress.done()
      notify(`Saved “${t.title}”. It’s under Downloaded online.`)
    } catch {
      progress.set(null); notify('Download failed. Try again.')
    }
    setBusy(null)
  }

  return (
    <div className="music">
      <h3>Music online <Tag f="music" /> <span className="muted">· royalty-free, saved for offline</span></h3>
      {!online ? <p className="muted">Connect to the internet to find music. Saved tracks work offline.</p> : (
        <>
          <form className="search" role="search" onSubmit={e => { e.preventDefault(); search(query) }}>
            <Icon name="search" size={16} />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search, e.g. soft piano" aria-label="Search music" />
          </form>
          <div className="chips">
            {MUSIC_IDEAS.map(t => <button key={t} className={`chip ${searched === t ? 'is-on' : ''}`} onClick={() => search(t)}>{t}</button>)}
          </div>
          {loading && <p className="muted">Finding music…</p>}
          {!loading && searched && !tracks.length && <p className="muted">Nothing found for “{searched}”.</p>}
          <ul className="tracks">
            {tracks.map(t => (
              <li key={t.id} className={`track ${playing === t.id ? 'is-playing' : ''}`}>
                <button className="track__play" onClick={() => toggle(t)} aria-label={playing === t.id ? `Pause ${t.title}` : `Play ${t.title}`}>
                  <Icon name={playing === t.id ? 'pause' : 'play'} size={14} />
                </button>
                <span className="track__text">
                  <span className="track__title" title={t.title}>{t.title}</span>
                  <span className="track__meta">{formatDuration(t.seconds)} · {t.creator}</span>
                </span>
                <button className="track__save" onClick={() => save(t)} disabled={!!busy} aria-label={`Save ${t.title}`} title="Save to Media">
                  <Icon name={busy === t.id ? 'cloud' : 'download'} size={16} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
