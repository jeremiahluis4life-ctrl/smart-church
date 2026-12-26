// Types, seed content and pure helpers. Hymn texts and the KJV are public domain, bundled so the app works offline.

export type Slide =
  | { kind: 'text'; text: string; label?: string; footer?: string; /** who said a quote, shown under it */ cite?: string }
  | { kind: 'media'; mediaId: string; name: string; type: string; /** Words shown on top of the picture or video. */ text?: string; /** The words printed on an imported page, so listening can follow along. Never shown. */ words?: string }
  | { kind: 'countdown'; minutes?: number; seconds?: number; until?: string; label: string; /** Go to the next slide when it reaches zero. */ next?: boolean }
  | { kind: 'clock'; /** Words above the time, e.g. "Service begins at 10". */ label?: string }
  | { kind: 'camera'; deviceId: string; name: string }
  | { kind: 'web'; url: string; name: string }
  | { kind: 'audio'; mediaId: string; name: string }
  | { kind: 'title'; text: string; preset: TitlePreset; layout: TitleLayout; /** Text effect and moving background from motion.tsx; older titles use the preset. */ fx?: string; bgfx?: string; loop?: boolean; color?: string; scale?: number; place?: TitlePlace }

export type TitlePreset = 'calm' | 'welcome' | 'celebrate' | 'plain'
export type TitleLayout = 'full' | 'lower'
export type MotionId = 'aurora' | 'ember' | 'tide' | 'haze' | 'bokeh' | 'spark'
export type Background =
  | { type: 'css'; value: string }
  | { type: 'motion'; id: MotionId }
  | { type: 'fx'; id: string } // one of the 20 moving backgrounds in motion.tsx (BG_FX)
  | { type: 'media'; mediaId: string; mediaType: string; dim?: number } // dim: auto-darkening picked from the photo's brightness
  | { type: 'camera'; deviceId: string }

export type Theme = {
  id: string
  name: string
  bg: Background
  color: string
  font: 'sans' | 'serif'
  size: 's' | 'm' | 'l' | 'xl'
  /** Exact text size from the slider, in % of screen width; overrides `size` when set. */
  textSize?: number
  position: 'top' | 'middle' | 'bottom' | 'lower'
  align: 'left' | 'center'
  shadow: boolean
  outline: boolean
  dim: number // 0–0.7 black over the background, keeps text readable
  blur: number // px of background blur
  /** Text effect played as each slide comes in (picked in the style editor). */
  fx?: string
  /** Repeat the text effect while the slide stays up, like a looping title. */
  fxLoop?: boolean
}

export type Song = { id: string; title: string; author: string; lyrics: string; copyright?: string; ccli?: string; arrangement?: string; lines?: number }
export type ItemKind = 'song' | 'scripture' | 'media' | 'countdown' | 'clock' | 'header' | 'text' | 'camera' | 'web' | 'audio' | 'pdf' | 'title'
export type ServiceItem = { id: string; title: string; kind: ItemKind; songId?: string; themeId: string; slides: Slide[]; notes?: string; bg?: Background; source?: string; /** Scripture typed in the Bible tab and not yet shown or kept: the next lookup replaces it. */ draft?: boolean; /** The slide a scripture was last opened at, so the lineup names that verse. */ at?: number }
export type Schedule = { id: string; name: string; items: ServiceItem[]; preset?: boolean }
export type Transition = 'fade' | 'cut' | 'slide' | 'zoom' | 'blur'
export type LogoPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'center'
/** What a screen shows while there are words over a camera. */
export type Look = 'both' | 'camera' | 'words' | 'stage'
/** What a second computer on the Wi-Fi shows instead of the projector's words. */
export type Second = { show: 'timer' | 'message' | 'lineup' | 'stage'; title: string; slide: Slide; theme: Theme; bg?: Background; startedAt: number; itemId?: string; index?: number }
/** How words over a camera look. size: percent. */
export type Strip = { size: number; tone: 'dark' | 'light' | 'none'; place: 'bottom' | 'top'; align: 'left' | 'center' }
export const STRIP: Strip = { size: 100, tone: 'dark', place: 'bottom', align: 'center' }

export type Settings = {
  churchName: string
  logoId?: string
  logoPosition: LogoPosition
  /** Logo size in percent of the normal size. */
  logoSize?: number
  /** Show the YouTube player's buttons on the screen. Off unless "Hide YouTube controls" is switched off. */
  videoControls?: boolean
  transition: Transition
  previewFirst: boolean
  copyright: 'first' | 'all' | 'none'
  ccliLicense: string
  ui: 'system' | 'light' | 'dark'
  songTheme: string
  scriptureTheme: string
  /** Default style for each other kind of item (and hymns), set in Settings. */
  themeFor?: Partial<Record<ItemKind | 'hymn', string>>
  midi: boolean
  apiBibleKey?: string
  /** Titles and motion backgrounds stay still (for a projector computer that ignores the system setting). */
  reduceMotion?: boolean
  hideHeard?: boolean // the AI listens without showing the words it hears
  listenWrite?: boolean // the AI only writes the sermon down: verses, songs and slides are left to the person at the computer
  wordsOver?: boolean // a verse or lyrics go over the live camera instead of replacing it
  strip?: Strip
  looks?: Record<string, Look> // what each output window shows, by its name
  listenLive?: boolean // Listen sends what it hears straight to Live
}

export const defaultSettings: Settings = {
  churchName: 'SMΛT Church', logoPosition: 'top-right', transition: 'fade', previewFirst: false, copyright: 'none', ccliLicense: '', ui: 'system', songTheme: 'dusk', scriptureTheme: 'paper', midi: false,
}

/** Words over a camera have room for about four lines: longer ones are shown in parts, and Next goes through them. */
export function overParts(text: string, max = 240, rows = 4): string[] {
  const t = text.trim(), lines = t.split('\n')
  if (t.length <= max && lines.length <= rows) return [t]
  if (lines.length > 1) {
    const n = Math.max(2, Math.ceil(lines.length / rows)), size = Math.ceil(lines.length / n)
    return Array.from({ length: n }, (_, i) => lines.slice(i * size, (i + 1) * size).join('\n')).filter(Boolean).flatMap(x => overParts(x, max, rows))
  }
  // Even parts, cut at the comma or full stop nearest to the middle, else between two words.
  const n = Math.ceil(t.length / max), goal = t.length / n
  const spots = [...t.matchAll(/\s+/g)].map(m => m.index).filter(i => i <= max).map(i => ({ i, off: Math.abs(i - goal) - (/[,.;:!?]["’”)]*$/.test(t.slice(0, i)) ? max / 5 : 0) }))
  const cut = spots.sort((x, y) => x.off - y.off)[0]?.i ?? max
  return [t.slice(0, cut), ...overParts(t.slice(cut), max, rows)]
}

/** Smaller words leave room for more of them in one part, bigger ones for fewer. */
export const stripParts = (text: string, { size } = STRIP) => overParts(text, Math.round(240 / (size / 100) ** 2), Math.max(2, Math.round(400 / size)))

export const uid = () => Math.random().toString(36).slice(2, 10)

const base = { font: 'sans', size: 'm', position: 'middle', align: 'center', shadow: true, outline: false, dim: 0, blur: 0 } as const
export const seedThemes: Theme[] = [
  { ...base, id: 'dusk', name: 'Songs', color: '#ffffff', bg: { type: 'motion', id: 'aurora' } },
  { ...base, id: 'paper', name: 'Scripture', color: '#1d1a14', shadow: false, font: 'serif', bg: { type: 'motion', id: 'haze' } },
  { ...base, id: 'plain', name: 'Black', color: '#ffffff', shadow: false, bg: { type: 'css', value: '#000000' } },
  { ...base, id: 'lower', name: 'Lower third', color: '#ffffff', position: 'lower', size: 's', bg: { type: 'motion', id: 'bokeh' } },
  { ...base, id: 'ember', name: 'Warm', color: '#ffffff', bg: { type: 'motion', id: 'ember' } },
]

/** Old built-in names → new ones, and old built-ins no longer offered (dropped only if nothing uses them). */
export const THEME_RENAMES: Record<string, [string, string]> = { dusk: ['Dusk', 'Songs'], paper: ['Paper', 'Scripture'], plain: ['Plain', 'Black'], ember: ['Ember', 'Warm'] }
export const THEMES_RETIRED = ['tide', 'dawn']

/** "Large white text · middle": what a style looks like, in words. */
export function describeTheme(t: Theme) {
  const cqw = t.textSize ?? { s: 3.6, m: 4.6, l: 5.6, xl: 6.8 }[t.size]
  const size = cqw < 4.1 ? 'Small' : cqw < 5.1 ? 'Medium' : cqw < 6.2 ? 'Large' : 'Extra large'
  const hex = t.color.replace('#', '')
  const light = hex.length >= 6 && parseInt(hex.slice(0, 2), 16) * 0.3 + parseInt(hex.slice(2, 4), 16) * 0.59 + parseInt(hex.slice(4, 6), 16) * 0.11 > 150
  const pos = { top: 'top', middle: 'middle', bottom: 'bottom', lower: 'lower third' }[t.position]
  return `${size} ${light ? 'light' : 'dark'} text · ${pos}${t.font === 'serif' ? ' · classic font' : ''}`
}

export const gradients = [
  'radial-gradient(120% 90% at 20% 10%, #1c4a52 0%, #0b1e22 55%, #050c0e 100%)',
  'linear-gradient(160deg, #f6c38b 0%, #d9707a 50%, #5a2e24 100%)',
  'radial-gradient(110% 90% at 80% 0%, #1f6f8b 0%, #0b2a3d 55%, #04111a 100%)',
  'linear-gradient(180deg, #f5f1e8 0%, #e8e1d1 100%)',
  'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)',
  'radial-gradient(100% 80% at 50% 100%, #5b3a29 0%, #1d1410 60%, #0a0705 100%)',
  'linear-gradient(200deg, #1e3c2f 0%, #0d1f17 100%)',
  '#000000',
]
export const motions: { id: MotionId; name: string }[] = [
  { id: 'aurora', name: 'Aurora' }, { id: 'ember', name: 'Ember' }, { id: 'tide', name: 'Tide' }, { id: 'haze', name: 'Haze' }, { id: 'bokeh', name: 'Bokeh' },
]

// ---------------- Titles ----------------

export const TITLE_MAX = 60
/** The effect a title animates with and the background behind it. */
/** Where a full-screen title sits: row then column, e.g. 'top-left'. */
export type TitlePlace = `${'top' | 'middle' | 'bottom'}-${'left' | 'center' | 'right'}`
/** Uploads are kept in the browser's storage, so a video background is capped to keep the app quick. */
export const MAX_VIDEO_MB = 150
export const MAX_IMAGE_MB = 25

export type TitleLook = { fx?: string; bgfx?: string; loop?: boolean; color?: string; scale?: number; place?: TitlePlace }
export const TITLE_BG: Record<TitlePreset, Background> = { calm: { type: 'motion', id: 'aurora' }, welcome: { type: 'motion', id: 'ember' }, celebrate: { type: 'motion', id: 'spark' }, plain: { type: 'css', value: '#0b0d12' } }
export const titlePresets: { id: TitlePreset; name: string }[] = [{ id: 'calm', name: 'Calm' }, { id: 'welcome', name: 'Warm' }, { id: 'celebrate', name: 'Celebration' }, { id: 'plain', name: 'Plain' }]
/** A one-slide service item for a typed title. Trimmed and capped; item.bg stays unset so the preset's background applies. */
export function makeTitle(raw: string, preset: TitlePreset, layout: TitleLayout, look: TitleLook = {}) {
  const text = raw.trim().slice(0, TITLE_MAX)
  return { kind: 'title' as const, title: text, themeId: 'plain', slides: [{ kind: 'title' as const, text, preset, layout, ...look }] }
}

// ---------------- Songs ----------------

const HEADING = /^\[?\s*((?:verse|chorus|bridge|pre-?chorus|tag|intro|outro|ending|interlude|refrain|vamp)(?:\s*\d+)?)\s*\]?$/i
const bracket = /^\[(.+?)\]$/

type Section = { label?: string; lines: string[] }
function sections(lyrics: string): Section[] {
  return lyrics
    .split(/\n\s*\n/)
    .map(b => b.split('\n').map(l => l.trim()).filter(Boolean))
    .filter(b => b.length)
    .map(lines => {
      const m = lines[0].match(bracket) ?? lines[0].match(HEADING)
      return m ? { label: m[1].trim(), lines: lines.slice(1) } : { lines }
    })
    .filter(s => s.lines.length)
}

/** "Verse 1" → "V1", "Pre-Chorus" → "PC", "Chorus" → "C" */
const short = (label: string) => label.replace(/(\d+)/, ' $1').split(/[\s-]+/).filter(Boolean).map(w => (/\d/.test(w) ? w : w[0])).join('').toUpperCase()

/**
 * Lyrics → slides. Blank line = new slide; "[Chorus]" or a bare "Chorus" line labels it.
 * lines: reflow each section into slides of N lines (0 = keep stanzas).
 * arrangement: "V1 C V2 C B C" or full labels, comma separated, repeats sections in that order.
 */
export function lyricsToSlides(lyrics: string, opts: { lines?: number; arrangement?: string } = {}): Slide[] {
  let secs = sections(lyrics)
  const tokens = opts.arrangement?.split(/\s*,\s*|\s+(?=[A-Za-z]{1,2}\d*\b)/).map(t => t.trim()).filter(Boolean)
  if (tokens?.length) {
    const find = (t: string) => secs.find(s => s.label && (s.label.toLowerCase() === t.toLowerCase() || short(s.label) === t.toUpperCase()))
      ?? secs.find(s => s.label && short(s.label).replace(/\d+$/, '') === t.toUpperCase()) // "C" matches "Chorus 1"
    const ordered = tokens.map(find).filter((s): s is Section => !!s)
    if (ordered.length) secs = ordered
  }
  const n = opts.lines ?? 0
  return secs.flatMap(s => {
    const chunks = n > 0 ? Array.from({ length: Math.ceil(s.lines.length / n) }, (_, i) => s.lines.slice(i * n, i * n + n)) : [s.lines]
    return chunks.map(c => ({ kind: 'text' as const, text: c.join('\n'), label: s.label }))
  })
}

export function songSlides(song: Song, settings: Pick<Settings, 'copyright' | 'ccliLicense'>): Slide[] {
  const slides = lyricsToSlides(song.lyrics, { lines: song.lines, arrangement: song.arrangement })
  const footer = [song.title, song.author, song.copyright && `© ${song.copyright.replace(/^©\s*/, '')}`, song.ccli && `CCLI Song #${song.ccli}`, settings.ccliLicense && `CCLI License #${settings.ccliLicense}`].filter(Boolean).join(' · ')
  if (settings.copyright === 'none') return slides
  return slides.map((s, i) => (s.kind === 'text' && (settings.copyright === 'all' || i === 0) ? { ...s, footer } : s))
}

export type PdfLine = { text: string; h: number; gap: number }

/** A gap clearly bigger than normal line spacing marks a new verse, so each verse becomes its own slide. */
export function linesToText(lines: PdfLine[]) {
  const gaps = lines.map(l => l.gap).filter(Number.isFinite).sort((a, b) => a - b)
  const normal = gaps[Math.floor(gaps.length / 2)] ?? 0
  return lines.map(l => (Number.isFinite(l.gap) && normal && l.gap > normal * 1.45 ? `\n${l.text}` : l.text)).join('\n')
}

/** Plain text or CCLI SongSelect .txt export → Song. */
export function importSongText(fileName: string, raw: string): Song {
  const lines = raw.replace(/\r/g, '').split('\n')
  const title = lines.find(l => l.trim())?.trim() || fileName.replace(/\.\w+$/, '')
  const body = lines.slice(lines.findIndex(l => l.trim()) + 1)
  const footAt = body.findIndex(l => /^CCLI Song #|^©|^Copyright/i.test(l.trim()))
  const foot = footAt >= 0 ? body.slice(footAt) : []
  const lyricLines = (footAt >= 0 ? body.slice(0, footAt) : body).map(l => (HEADING.test(l.trim()) ? `\n[${l.trim().replace(/^\[|\]$/g, '')}]` : l))
  const ccli = foot.join('\n').match(/CCLI Song #\s*(\d+)/i)?.[1]
  const ccliIdx = foot.findIndex(l => /CCLI Song #/i.test(l))
  const author = ccliIdx >= 0 && foot[ccliIdx + 1] && !/^©|CCLI/i.test(foot[ccliIdx + 1]) ? foot[ccliIdx + 1].trim() : ''
  const copyright = foot.find(l => /^©|^Copyright/i.test(l.trim()))?.trim().replace(/^(©|Copyright)\s*/i, '')
  return { id: uid(), title, author, ccli, copyright, lyrics: lyricLines.join('\n').replace(/\n{3,}/g, '\n\n').trim() }
}

export const sectionTone = (label?: string) => (label ? (label.match(/chorus|refrain/i) ? 'chorus' : label.match(/bridge/i) ? 'bridge' : label.match(/verse/i) ? 'verse' : 'other') : 'none')

export const seedSongs: Song[] = [
  {
    id: 'amazing-grace', title: 'Amazing Grace', author: 'John Newton', copyright: 'Public Domain',
    lyrics: `[Verse 1]
Amazing grace! How sweet the sound
That saved a wretch like me!
I once was lost, but now am found;
Was blind, but now I see.

[Verse 2]
'Twas grace that taught my heart to fear,
And grace my fears relieved;
How precious did that grace appear
The hour I first believed.

[Verse 3]
Through many dangers, toils and snares,
I have already come;
'Tis grace hath brought me safe thus far,
And grace will lead me home.

[Verse 4]
When we've been there ten thousand years,
Bright shining as the sun,
We've no less days to sing God's praise
Than when we'd first begun.`,
  },
  {
    id: 'holy-holy-holy', title: 'Holy, Holy, Holy', author: 'Reginald Heber', copyright: 'Public Domain',
    lyrics: `[Verse 1]
Holy, holy, holy! Lord God Almighty!
Early in the morning our song shall rise to Thee;
Holy, holy, holy, merciful and mighty!
God in three Persons, blessed Trinity!

[Verse 2]
Holy, holy, holy! All the saints adore Thee,
Casting down their golden crowns around the glassy sea;
Cherubim and seraphim falling down before Thee,
Who was, and is, and evermore shall be.

[Verse 3]
Holy, holy, holy! Lord God Almighty!
All Thy works shall praise Thy name, in earth, and sky, and sea;
Holy, holy, holy; merciful and mighty!
God in three Persons, blessed Trinity!`,
  },
  {
    id: 'it-is-well', title: 'It Is Well with My Soul', author: 'Horatio Spafford', copyright: 'Public Domain', arrangement: 'V1 C V2 C V3 C',
    lyrics: `[Verse 1]
When peace like a river attendeth my way,
When sorrows like sea billows roll;
Whatever my lot, Thou hast taught me to say,
It is well, it is well with my soul.

[Chorus]
It is well with my soul,
It is well, it is well with my soul.

[Verse 2]
Though Satan should buffet, though trials should come,
Let this blest assurance control,
That Christ hath regarded my helpless estate,
And hath shed His own blood for my soul.

[Verse 3]
And Lord, haste the day when my faith shall be sight,
The clouds be rolled back as a scroll;
The trump shall resound, and the Lord shall descend,
Even so, it is well with my soul.`,
  },
  {
    id: 'blessed-assurance', title: 'Blessed Assurance', author: 'Fanny Crosby', copyright: 'Public Domain', arrangement: 'V1 C V2 C',
    lyrics: `[Verse 1]
Blessed assurance, Jesus is mine!
O what a foretaste of glory divine!
Heir of salvation, purchase of God,
Born of His Spirit, washed in His blood.

[Chorus]
This is my story, this is my song,
Praising my Savior all the day long;
This is my story, this is my song,
Praising my Savior all the day long.

[Verse 2]
Perfect submission, perfect delight,
Visions of rapture now burst on my sight;
Angels descending bring from above
Echoes of mercy, whispers of love.`,
  },
  {
    id: 'be-thou-my-vision', title: 'Be Thou My Vision', author: 'Irish hymn, tr. Mary Byrne', copyright: 'Public Domain',
    lyrics: `[Verse 1]
Be Thou my vision, O Lord of my heart;
Naught be all else to me, save that Thou art.
Thou my best thought, by day or by night,
Waking or sleeping, Thy presence my light.

[Verse 2]
Be Thou my wisdom, and Thou my true word;
I ever with Thee and Thou with me, Lord;
Thou my great Father, and I Thy true son;
Thou in me dwelling, and I with Thee one.`,
  },
]

// ---------------- Bible (see bible.ts) ----------------

/** Scripture slide labels end in a reference + translation code, e.g. "John 3:16 KJV". */
export const isScriptureLabel = (label?: string) => !!label && /\d+:\d+(?:–\d+)?\s+\S+$/.test(label)
export const scriptureSuggestions = ['Psalm 23', 'John 3:16-17', 'Matthew 11:28-30', 'Proverbs 3:5-6', 'Isaiah 40:31', 'Romans 8:28', 'Philippians 4:13', 'Jeremiah 29:11']

// ---------------- Countdown lengths ----------------

/** Typing digits fills a clock from the right: "1" → "1", "130" → "1:30", "1030" → "10:30", "13000" → "1:30:00". */
export function maskDuration(input: string) {
  const d = input.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 6)
  if (d.length <= 2) return d
  const parts = [d.slice(-2)]
  let rest = d.slice(0, -2)
  if (rest.length > 2) { parts.unshift(rest.slice(-2)); rest = rest.slice(0, -2) }
  parts.unshift(rest)
  return parts.join(':')
}
/** "1:30" → 90, "1:00:00" → 3600, "45" → 45 seconds. 0 if invalid. */
export function parseDuration(s: string) {
  const p = s.split(':').map(Number)
  if (!s || p.some(n => !Number.isFinite(n))) return 0
  return p.reduce((acc, n) => acc * 60 + n, 0)
}
export const formatDuration = (secs: number) => {
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

export const countdownName = (s: { minutes?: number; seconds?: number; until?: string }) => {
  const secs = s.seconds ?? (s.minutes ?? 5) * 60
  return s.until ? `Countdown to ${s.until}` : secs % 60 ? `${formatDuration(secs)} countdown` : `${secs / 60}-minute countdown`
}

/** How a kind of item is named in "Use for new …". */
export const kindPlural: Record<ItemKind | 'hymn', string> = {
  song: 'songs', hymn: 'hymns', scripture: 'scripture', text: 'text slides', media: 'pictures and videos', pdf: 'PDF slides',
  countdown: 'countdowns', clock: 'clocks', camera: 'cameras', web: 'web pages', header: 'sections', audio: 'audio', title: 'announcements',
}
export const setDefaultTheme = (s: Settings, k: ItemKind | 'hymn', id: string): Partial<Settings> =>
  k === 'song' ? { songTheme: id } : k === 'scripture' ? { scriptureTheme: id } : { themeFor: { ...s.themeFor, [k]: id } }

/** The style a newly added item gets: its own default, else songs' (hymns fall back to songs). */
export const defaultTheme = (s: Settings, k: ItemKind | 'hymn'): string =>
  k === 'song' ? s.songTheme : k === 'scripture' ? s.scriptureTheme : s.themeFor?.[k] ?? (k === 'web' || k === 'camera' ? 'plain' : s.songTheme)
