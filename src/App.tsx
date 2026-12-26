import { NO_PROJECTOR, useScreens } from './screens'
import { TEXT_FX } from './motion'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { type Second, STRIP, stripParts, countdownName, defaultSettings, defaultTheme, kindPlural, setDefaultTheme, describeTheme, sectionTone, seedSongs, seedThemes, songSlides, lyricsToSlides, THEME_RENAMES, THEMES_RETIRED, uid, isScriptureLabel, titlePresets, type Background, type Schedule, type ServiceItem, type Settings, type Slide, type Song, type Theme } from './data'
import { SongEditor, TextEditor, ThemeEditor } from './Editors'
import { hymns } from './hymns'
import { Library, type AddItem, type ShowScripture, type Tab } from './Library'
import { useObs } from './obs'
import { OnAirSign } from './StreamPanel'
import { useNewer } from './latest'
import { CameraLost, Switcher } from './Cameras'
import { ConnectGuide } from './Connect'
import { openScreens, Screens, ScreensButton } from './ScreensPanel'
import { Brand } from './Brand'
import { useBubble } from './bubble'
import { goesOver, isPicture } from './over'
import { findVideo, videoLink } from './video'
import { hold, countdownLeft, Screen, FacebookUnmute, TimeBar } from './Screen'
import { SettingsPanel, type Usage } from './Settings'
import { autoDimFor, download, media, mmss, publishLive, useMediaUrl, useNow, useOnline, usePresenter, useRemoteCommands, useSaved, type Corner, type Held, type Live, type MediaInfo, type Mode, useMayPlay, useNeedsClick, useSubtitles, useProjectorSound } from './store'
import { Icon, type IconName } from './icons'
import { Lightbox } from './Lightbox'
import { ListenPanel } from './Listen'
import { RecordButton, Sermons } from './Sermons'
import { allowed, ask, canListen, usePlan } from './plan'
import { Plans, Profile, usePlanClock } from './Plans'
import type { Hymn } from './hymns'
import { AI_URL, currentTranslation, useListener, warmUp } from './listening'
import { apiBibleTranslations, BOOKS, BUNDLED, CHAPTERS, chapter as chapterVerses, lookup, onlineTranslations, parseRef, savedTranslations, type Translation } from './bible'
import { Alert, Dropdown, Preloader, ProgressBar, Resizer, Seg, Sheet, useToast } from './ui'

type Pane = 'library' | 'service' | 'slides' | 'live'
type At = { itemId: string; index: number } | null
/** The camera or video that words went over, with all it needs to be alone on the screen again. */
type Under = { slide: Slide; theme: Theme; bg?: Background; bgSince?: number; camera?: boolean; at: At }

export default function App() {
  const [songs, setSongs] = useSaved<Song[]>('songs', seedSongs)
  const [themes, setThemes] = useSaved<Theme[]>('themes', seedThemes)
  const [themesV2, setThemesV2] = useSaved('themesV2', false)
  const [settings, setSettings] = useSaved<Settings>('settings', defaultSettings)
  const [schedules, setSchedules] = useSaved<Schedule[]>('schedules', [{ id: 'main', name: 'Sunday Program', items: [] }])
  const [scheduleId, setScheduleId] = useSaved('scheduleId', 'main')
  const [usage, setUsage] = useSaved<Usage[]>('usage', [])
  const [selectedId, setSelectedId] = useSaved<string | null>('selected', null)
  const [slideWas, setLiveAt] = useSaved<At>('liveAt', null) // stays behind a camera or a slide taken off, so Next goes on from there
  const [previewAt, setPreviewAt] = useState<At>(null)
  const heardAt = useRef<At>(null) // the Preview slide the AI put there, not the operator
  const hear = (at: NonNullable<At>) => { heardAt.current = at; setPreviewAt(at); setService(s => s.map(i => (i.id === at.itemId && i.kind === 'scripture' ? { ...i, at: at.index } : i))) }
  const [audioAt, setAudioAt] = useState<At>(null)
  const [mode, setMode] = useSaved<Mode>('mode', 'normal') // Logo/Black/Clear survive a reload until turned off
  // Everything on the screens is saved, so reloading the presenter mid-service doesn't blank the projector.
  const [alert, setAlert] = useSaved('alert', '')
  const [alertStyle, setAlertStyle] = useSaved<Live['alertStyle']>('alertStyle', 'banner')
  const [alertPlace, setAlertPlace] = useSaved<NonNullable<Live['alertPlace']>>('alertPlace', 'bottom')
  const [alertSize, setAlertSize] = useSaved<NonNullable<Live['alertSize']>>('alertSize', 'm')
  const [stageMsg, setStageMsg] = useSaved('stageMsg', '')
  const [startedAt, setStartedAt] = useSaved('startedAt', Date.now())
  const [serviceStart, setServiceStart] = useSaved<number | undefined>('serviceStart', undefined)
  const [video, setVideo] = useSaved<Live['video']>('video', { playing: true, token: 0, muted: false }) // saved: a reload must not restart the projector's video
  const [mediaList, setMediaList] = useState<MediaInfo[]>([])
  const [mediaReady, setMediaReady] = useState(false)
  const [fontsReady, setFontsReady] = useState(false)
  const [pane, setPane] = useState<Pane>('slides')
  const [editing, setEditing] = useState<'song' | 'newSong' | 'text' | 'theme' | 'newTheme' | null>(null)
  const [sheet, setSheet] = useState(false)
  const [sermons, setSermons] = useState(false)
  const [sent, setSent] = useSaved<{ slide: Slide | null; theme: Theme; bg?: Background; bgSince?: number; camera?: boolean; held?: Held; under?: Under; part?: number } | null>('sent', null) // no slide: cleared to a blank screen; camera: put there by the switcher, not from the lineup
  const liveAt = sent && (sent.camera || !sent.slide) ? null : slideWas
  const [zoom, setZoom] = useState<{ itemId: string; index: number; edit?: boolean } | null>(null)
  const monitor = useRef<HTMLDivElement>(null), [big, setBig] = useState(false)
  const [layout, setLayout] = useSaved('layout', LAYOUT)
  const [notify, toastView] = useToast()
  const screens = useScreens()
  const [presenter, takeOver] = usePresenter()
  const online = useOnline()
  const obs = useObs(), update = useNewer()
  const [libTab, setLibTab] = useSaved<Tab>('libTab', 'songs')
  // Planning: Library + buttons fill a future service instead of the one on screen.
  const [planOn, setPlanOn] = useSaved('planOn', false)
  const [planId, setPlanId] = useSaved<string | null>('planId', null)

  useEffect(() => {
    media.all().then(rows => setMediaList(rows.map(({ blob: _, ...info }) => info)), () => notify('Media storage is unavailable in this browser')).finally(() => setMediaReady(true))
    document.fonts.ready.then(() => setFontsReady(true))
  }, [notify])
  useLayoutEffect(() => { // before the first paint, so light never flashes dark
    const light = matchMedia('(prefers-color-scheme: light)')
    const apply = () => { document.documentElement.dataset.ui = settings.ui === 'system' ? (light.matches ? 'light' : 'dark') : settings.ui }
    apply()
    light.addEventListener('change', apply)
    return () => light.removeEventListener('change', apply)
  }, [settings.ui])
  useEffect(() => { document.documentElement.dataset.motion = settings.reduceMotion ? 'reduced' : '' }, [settings.reduceMotion])

  // One-time move to the 5 plainly named built-in styles; styles you renamed or use are left alone.
  useEffect(() => {
    if (themesV2) return
    const used = new Set(schedules.flatMap(s => s.items.map(i => i.themeId)))
    setThemes(all => all.filter(t => !THEMES_RETIRED.includes(t.id) || used.has(t.id)).map(t => (THEME_RENAMES[t.id]?.[0] === t.name ? { ...t, name: THEME_RENAMES[t.id][1] } : t)))
    // Song credit lines are off by request; take them off songs already in services too.
    setSettings(st => ({ ...st, copyright: 'none' }))
    setSchedules(all => all.map(sc => ({ ...sc, items: sc.items.map(i => (i.kind === 'song' ? { ...i, slides: i.slides.map(sl => (sl.kind === 'text' && sl.footer ? { ...sl, footer: undefined } : sl)) } : i)) })))
    setThemesV2(true)
  }, [themesV2, schedules, setThemes, setThemesV2, setSettings, setSchedules])
  const schedule = schedules.find(s => s.id === scheduleId) ?? schedules[0]
  const service = schedule.items
  const plan = planOn ? schedules.find(s => s.id === planId && s.id !== schedule.id && !s.preset) : undefined
  const setPlanItems = useCallback((f: (s: ServiceItem[]) => ServiceItem[]) => setSchedules(all => all.map(s => (s.id === plan?.id ? { ...s, items: f(s.items) } : s))), [plan?.id, setSchedules])
  const startPlan = () => {
    const id = uid(), d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)) // next Sunday
    setSchedules(all => [...all, { id, name: uniqueName(`Program ${d.toLocaleDateString()}`, all), items: [] }]); setPlanId(id); setPlanOn(true)
  }
  // Leaving Plan drops a plan that never got an item, so peeking leaves no empty services behind.
  const stopPlan = () => { if (plan && !plan.items.length) setSchedules(all => all.filter(s => s.id !== plan.id)); setPlanOn(false) }
  const setService = useCallback((f: (s: ServiceItem[]) => ServiceItem[]) => setSchedules(all => all.map(s => (s.id === schedule.id ? { ...s, items: f(s.items) } : s))), [schedule.id, setSchedules])

  const themeOf = (item?: ServiceItem) => themes.find(t => t.id === item?.themeId) ?? themes[0]
  const slideAt = (at: At) => (at ? service.find(i => i.id === at.itemId)?.slides[at.index] ?? null : null)
  const selected = service.find(i => i.id === selectedId) ?? service.find(i => i.kind !== 'header')
  const liveItem = service.find(i => i.id === liveAt?.itemId)
  // The screen keeps exactly what was sent; edits to the live item wait until it is sent again.
  const liveSlide = (liveAt || sent?.camera) && sent ? sent.slide : null
  const onCamera = [liveSlide && sent?.under?.slide, liveSlide].find(s => s?.kind === 'camera')
  const base = liveSlide && (sent?.under?.slide ?? liveSlide) // what fills the screen: the camera or video, when there are words over it
  const parts = sent?.under && liveSlide?.kind === 'text' ? stripParts(liveSlide.text, settings.strip).length : 1, part = Math.min(sent?.part ?? 0, parts - 1)
  const liveTheme = sent?.theme ?? themeOf(liveItem)
  const liveBg = sent ? sent.bg : liveItem?.bg
  const liveStale = !!(liveItem && sent && JSON.stringify([liveItem.bg, themeOf(liveItem), slideAt(liveAt)]) !== JSON.stringify([sent.bg, sent.theme, sent.slide]))
  const nextPos = step(service, slideWas, 1)
  const nextItem = service.find(i => i.id === nextPos?.itemId)
  const nextSlide = slideAt(nextPos)
  // A countdown leads to what sits under it in the lineup; only a slide the operator puts in Preview while it runs changes that.
  const queued = settings.previewFirst && previewAt && slideAt(previewAt) && !(liveSlide?.kind === 'countdown' && previewAt === heardAt.current) && !(previewAt.itemId === liveAt?.itemId && previewAt.index === liveAt?.index) ? previewAt : null
  const queuedItem = queued && service.find(i => i.id === queued.itemId)
  // What the stage shows as Next: the slide queued in Preview when there is one, else the next in the service.
  const upItem = queued ? queuedItem || undefined : nextItem
  const upSlide = queued ? slideAt(queued) : nextSlide
  const queuedSlide = slideAt(queued), ahead = queuedSlide?.kind === 'web' && videoLink(queuedSlide.url)?.remote ? queuedSlide.url : undefined
  const [corner, setCorner] = useSaved<Corner | null>('corner', null)
  // When a corner countdown runs out, close it (the screens already hide it at 0:00), so its controls go too.
  useEffect(() => {
    if (corner?.slide.kind !== 'countdown') return
    const t = setTimeout(() => setCorner(null), Math.max(0, countdownLeft(corner.slide, corner.startedAt, Date.now())) + 500)
    return () => clearTimeout(t)
  }, [corner, setCorner])
  // Layers the projector draws over the live slide; the Live monitor and its expanded view both show them.
  const fbSilent = useNeedsClick(base?.kind === 'web' ? base.url : undefined) // then it needs its own Unmute
  const [tag, setTag] = useSaved<{ at?: { x: number; y: number }; hidden?: boolean }>('liveTag', {})
  const hasSubtitles = useSubtitles(base?.kind === 'web' ? base.url : undefined)
  useEffect(() => { if (hasSubtitles === false) setVideo(v => (v.subtitles ? { ...v, subtitles: false } : v)) }, [hasSubtitles, setVideo])
  const mayPlay = useMayPlay(), projectorSound = useProjectorSound()
  const onScreen = { mode, alert, alertStyle, alertPlace, alertSize, video: { ...video, muted: true }, videoControls: settings.videoControls, logoId: settings.logoId, logoPosition: settings.logoPosition, logoSize: settings.logoSize, churchName: settings.churchName, corner, bgSince: sent?.bgSince }
  // Black and the big centre logo take the video off the screens; coming back starts it again, on all of them.
  const covered = mode === 'black' || mode === 'clear' || (mode === 'logo' && settings.logoPosition === 'center'), wasCovered = useRef(covered)
  useEffect(() => { if (wasCovered.current && !covered) setVideo(v => ({ ...v, from: Date.now(), at: 0 })); wasCovered.current = covered }, [covered, setVideo])
  const [projectorLook, setProjectorLook] = useSaved<'slides' | 'stage'>('projectorLook', 'slides')
  const [stageAt, setStageAt] = useSaved<{ itemId: string; index: number; startedAt: number } | null>('stageAt', null)
  const [second, setSecond] = useSaved<Second | null>('second', null)
  const stageItem = stageAt ? service.find(i => i.id === stageAt.itemId) : undefined
  const stageSlide = stageAt && stageItem?.slides[stageAt.index] ? { slide: stageItem.slides[stageAt.index], theme: themeOf(stageItem), bg: stageItem.bg, title: stageItem.title, startedAt: stageAt.startedAt } : null

  useEffect(() => {
    if (!presenter) return // another window is driving the screens
    publishLive({
      slide: liveSlide?.kind === 'audio' ? null : liveSlide, under: liveSlide ? sent?.under?.slide : undefined, part, strip: settings.strip, looks: settings.looks, next: upSlide, nextTheme: upItem && themeOf(upItem), nextBg: upItem?.bg, theme: liveTheme, bg: liveBg, mode, alert, alertStyle, alertPlace, alertSize, stageMsg, stageSlide, second, corner, projectorLook,
      title: liveItem?.title ?? (sent?.camera && liveSlide?.kind === 'camera' ? liveSlide.name : ''), startedAt, serviceStart, transition: settings.transition, video, bgSince: sent?.bgSince,
      logoId: settings.logoId, logoPosition: settings.logoPosition, logoSize: settings.logoSize, videoControls: settings.videoControls, ahead, held: sent?.held, reduceMotion: settings.reduceMotion, churchName: settings.churchName, items: service.filter(i => i.slides.length && i.kind !== 'audio').map(i => ({ id: i.id, title: i.title })),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenter, liveSlide, sent?.under, part, liveTheme, liveBg, upSlide, upItem, ahead, liveItem, themes, mode, alert, alertStyle, alertPlace, alertSize, stageMsg, stageSlide, second, corner, projectorLook, startedAt, serviceStart, settings, video, service])

  /** The video now leaving the screen waits where it is; if none is, the one that already waited goes on waiting. */
  const leaving = (to?: Slide) => {
    const held = to && to === sent?.slide ? sent.held : hold(base, video) ?? (base?.kind === 'web' ? undefined : sent?.held)
    return isHeld(to, held) ? undefined : held // back on the screen: no longer waiting
  }
  /** `by`: the AI showing something new, or only keeping up with a reader or singers. Black pressed by hand stays black for both, a cleared screen only comes back for something new. */
  const goLive = (itemId: string, index: number, by?: 'ai' | 'follow') => {
    const item = service.find(i => i.id === itemId)
    const slide = item?.slides[index]
    if (!item || !slide) return
    if (slide.kind === 'audio') return setAudioAt({ itemId, index }) // audio plays under slides; never replaces the screen
    if (slide.kind === 'title' && mode === 'normal' && liveAt?.itemId === itemId && liveAt.index === index && sent?.slide === slide) return // a double-click must not replay a title that is already showing
    setLiveAt({ itemId, index })
    if (settings.previewFirst && (!queued || slide.kind === 'countdown')) setPreviewAt({ itemId, index }) // nothing was waiting: Preview keeps up, so an old slide in it never counts as next
    if (item.draft) updateItem(itemId, { draft: false }) // shown on screen: keep it in the service
    const under: Under | undefined = settings.wordsOver && goesOver(slide) ? sent?.under ?? (sent && isPicture(liveSlide) ? { slide: liveSlide!, theme: sent.theme, bg: sent.bg, bgSince: sent.bgSince, camera: sent.camera, at: liveAt } : undefined) : undefined
    const theme = themeOf(item), look = (s: Slide, t: Theme, bg?: Background) => JSON.stringify([s.kind === 'title' && [s.preset, s.bgfx], bg ?? t.bg])
    setSent({ slide, theme, bg: item.bg, bgSince: sent?.slide && sent.bgSince && look(sent.slide, sent.theme, sent.bg) === look(slide, theme, item.bg) ? sent.bgSince : Date.now(), held: under ? sent?.held : leaving(slide), under }) // the same background keeps moving under the next slide
    if (mode !== 'normal' || slide.kind !== 'text' || sent?.slide !== slide) setStartedAt(Date.now()) // the same words sent again don't replay
    setServiceStart(s => s ?? Date.now())
    if (!under && (base !== slide || !video.playing)) setVideo(v => ({ ...v, playing: true, from: Date.now() - (slide.kind !== 'media' ? 0 : base === slide ? v.at ?? 0 : sent?.held?.mediaId === slide.mediaId ? sent!.held.at : 0) }))
    if ((mode === 'black' && !by) || (mode === 'clear' && by !== 'follow')) setMode('normal')
    const today = new Date().toISOString().slice(0, 10)
    if (item.kind === 'song' && item.songId && !usage.some(u => u.songId === item.songId && u.date === today)) {
      const song = songs.find(s => s.id === item.songId)
      setUsage([...usage, { songId: item.songId, title: item.title, ccli: song?.ccli, date: today }])
    }
  }
  // A video whose name couldn't be looked up when it was added (no internet, a slow site) gets it later.
  const askedName = useRef(new Set<string>())
  const nameless = presenter && service.find(i => { const s = i.slides[0]; return s?.kind === 'web' && i.title === `${videoLink(s.url)?.site} video` && !askedName.current.has(i.id) })
  useEffect(() => {
    if (!nameless || !online) return
    askedName.current.add(nameless.id)
    const s = nameless.slides[0]
    if (s.kind === 'web') void findVideo(s.url).then(({ title }) => title && setService(all => all.map(i => (i.id === nameless.id && i.title === nameless.title ? { ...i, title } : i))))
  }, [nameless && nameless.id, online])
  /** A camera from the switcher goes straight to the screen, without a place in the lineup. */
  const showCamera = (cam: { id: string; name: string }) => {
    const camera: Omit<Under, 'at'> = { slide: { kind: 'camera', deviceId: cam.id, name: cam.name }, theme: liveTheme, bg: { type: 'css', value: '#000' }, camera: true }
    if (settings.wordsOver && sent && goesOver(liveSlide) && mode !== 'clear') { // the words stay, the picture under them changes
      setSent({ ...sent, held: leaving(), under: { ...camera, at: null } })
      if (mode !== 'normal') setMode('normal')
      return
    }
    verseAsk.current++ // a verse still loading doesn't come up over it
    setSent({ ...camera, held: leaving() })
    setStartedAt(Date.now())
    setServiceStart(s => s ?? Date.now())
    if (mode !== 'normal') setMode('normal')
  }
  /** Takes the words off and leaves the camera or video they were over. */
  const dropWords = () => {
    if (!sent?.under) return false
    const { at, ...under } = sent.under
    verseAsk.current++
    setSent({ ...under, held: sent.held })
    if (at) setLiveAt(at)
    return true
  }
  const setWordsOver = (on: boolean) => {
    if (!on && sent?.under) setSent({ ...sent, held: leaving(), under: undefined, part: undefined }) // the words fill the screen again
    setSettings(s => ({ ...s, wordsOver: on }))
  }
  /** When this slide went live, if it is the one on screen. */
  const liveSince = (itemId: string, index: number) => (liveAt?.itemId === itemId && liveAt.index === index ? startedAt : undefined)
  const move = (dir: 1 | -1) => {
    if (sent && part + dir >= 0 && part + dir < parts) return setSent({ ...sent, part: part + dir }) // the next part of long words
    const first = service.find(i => i.slides.length && i.kind !== 'audio')
    const pos = liveAt ? step(service, liveAt, dir) : slideWas && slideAt(slideWas) ? (dir === 1 ? nextPos : slideWas) : first && { itemId: first.id, index: 0 }
    if (!pos) return
    verseAsk.current++ // moved by hand: a verse still loading doesn't come up over it
    goLive(pos.itemId, pos.index)
    setSelectedId(pos.itemId)
  }
  const moveRef = useRef(move)
  moveRef.current = move
  // A countdown goes to the next slide at zero, unless you pressed "Stay here" (or it had already ended when it went live).
  const [stayAt, setStayAt] = useState(0)
  const autoNext = presenter && liveSlide?.kind === 'countdown' && liveSlide.next !== false && (!!nextPos || !!queued) && stayAt !== startedAt && countdownLeft(liveSlide, startedAt, Date.now()) > 0
  const autoRef = useRef(() => {})
  autoRef.current = () => (queued ? goLive(queued.itemId, queued.index) : move(1))
  useEffect(() => {
    if (!autoNext || liveSlide?.kind !== 'countdown') return
    const t = setTimeout(() => autoRef.current(), countdownLeft(liveSlide, startedAt, Date.now()) + 300)
    return () => clearTimeout(t)
  }, [autoNext, liveSlide, startedAt])
  // A corner logo sits over the slide; Black, Clear and the big centre logo hide it.
  const titleHidden = mode === 'black' || mode === 'clear' || (mode === 'logo' && settings.logoPosition === 'center')
  /** Takes everything off the screen, background too. Black, Clear and Logo only cover or hide it. */
  const clearAll = () => {
    const was = { sent, liveAt: slideWas, alert, corner, mode }
    setSent({ slide: null, theme: liveTheme, bg: { type: 'css', value: '#000' } }); setLiveAt(null); setAlert(''); setCorner(null); setMode('normal'); monitor.current?.hidePopover()
    notify('Screen cleared', { label: 'Undo', run: () => { setSent(was.sent); setLiveAt(was.liveAt); setAlert(was.alert); setCorner(was.corner); setMode(was.mode); setStartedAt(Date.now()) } })
  }
  const toggle = (m: Mode) => {
    if (m === 'clear' && mode !== 'clear' && dropWords()) return mode === 'normal' ? undefined : setMode('normal')
    if (m === 'clear' && liveSlide && !liveItem && !sent?.camera) return clearAll() // it was taken out of the lineup, so there is nothing to bring back
    setMode(cur => (cur === m ? 'normal' : m))
  }
  const takenOff = useRef<At>(null)
  /** A click shows a slide, or takes the one on the screen off. `again`: the second click of a double-click, which must leave a live slide live. */
  const clickSlide = (itemId: string, index: number, again = false) => {
    const here = (at: At) => at?.itemId === itemId && at.index === index
    const back = again && here(takenOff.current)
    takenOff.current = null
    if (!again && here(liveAt) && !covered && !liveStale) {
      takenOff.current = { itemId, index }
      if (!dropWords()) { verseAsk.current++; setSent({ slide: null, theme: liveTheme, bg: { type: 'css', value: '#000' }, held: leaving() }) }
    } else if (settings.previewFirst && !back) setPreviewAt({ itemId, index })
    else { verseAsk.current++; goLive(itemId, index) }
  }
  /** A live video is made larger where it is: a second copy would start it again. */
  const expand = (at: { itemId: string; index: number; edit?: boolean }) => ((base?.kind === 'web' || sent?.under) && at.itemId === liveAt?.itemId && at.index === liveAt.index && monitor.current?.offsetParent ? monitor.current.showPopover() : setZoom(at))
  const takePreview = () => { if (previewAt) { verseAsk.current++; goLive(previewAt.itemId, previewAt.index) } }

  /** Songs that came from the hymnal get the hymn default. */
  const kindKey = (i: ServiceItem) => (i.kind === 'song' && hymns.some(h => h.title === songs.find(s => s.id === i.songId)?.title) ? 'hymn' : i.kind)
  const addItem = (item: Parameters<AddItem>[0], heard = false) => {
    const themeId = item.themeId ?? defaultTheme(settings, item.kind)
    const full: ServiceItem = { ...item, id: uid(), themeId: themes.some(t => t.id === themeId) ? themeId : themes[0].id }
    if (plan && !heard) { setPlanItems(s => [...s, full]); notify(`Added “${item.title}” to ${plan.name}`); return full.id }
    setService(s => [...s, full])
    if (full.kind !== 'header') setSelectedId(full.id)
    if (full.kind === 'audio') setAudioAt({ itemId: full.id, index: 0 }) // ready in Live, paused
    if (full.kind === 'text' && full.slides.length === 1 && full.slides[0].kind === 'text' && !full.slides[0].text) { setEditing('text'); setPane('slides') } // blank text: start typing
    notify(`Added “${item.title}”`)
    return full.id
  }
  const showScripture = ({ title, slides, kind = 'scripture' }: Parameters<ShowScripture>[0], keep: boolean, into?: string, heard = false) => {
    if (plan && !heard) { if (keep) addItem({ kind, title, slides, themeId: settings.scriptureTheme }); return } // no live preview while planning
    const draft = service.find(i => (into ? i.id === into : i.draft))
    const id = draft?.id ?? uid()
    const themeId = themes.some(t => t.id === settings.scriptureTheme) ? settings.scriptureTheme : themes[0].id
    setService(s => [...s.filter(i => i.id !== id), { ...(draft ?? { id, themeId }), kind, title, slides, draft: !keep, at: undefined }]) // newest lookup sits at the end
    setSelectedId(id)
    setPreviewAt({ itemId: id, index: 0 })
    if (keep) notify(`Added “${title}”`)
    return id
  }
  // What Listen last showed: "next verse" in the same chapter updates that slide instead of adding another.
  const heardItem = useRef<{ id: string; chapter: string }>(undefined)
  const verseAsk = useRef(0) // the latest verse asked for: a slower, earlier one that loads after it is dropped
  const [goLiveSoon, setGoLiveSoon] = useState<string | { id: string; index: number }>()
  useEffect(() => { const g = typeof goLiveSoon === 'string' ? { id: goLiveSoon, index: 0 } : goLiveSoon; if (g && service.some(i => i.id === g.id)) { goLive(g.id, g.index, 'ai'); setGoLiveSoon(undefined) } }, [service, goLiveSoon]) // eslint-disable-line react-hooks/exhaustive-deps
  // Live listening puts spotted verses in Preview, ready to take live.
  // Once Listen has been used, load the speech model quietly after startup so pressing Listen is instant.
  useEffect(() => { if (localStorage.getItem('sc1:listenUsed') && !AI_URL) { const t = setTimeout(warmUp, 4000); return () => clearTimeout(t) } }, [])
  // Everything the AI can follow while the church sings: your songs, plus hymnal hymns not yet among them.
  const [hymnal, setHymnal] = useState<Hymn[]>([])
  const singable = useMemo(() => {
    const mine = new Set(songs.map(s => s.title.toLowerCase()))
    return [
      ...songs.map(s => ({ key: s.id, slides: songSlides(s, { copyright: 'none', ccliLicense: '' }).map(x => (x.kind === 'text' ? x.text : '')) })),
      ...hymnal.filter(h => !mine.has(h.title.toLowerCase())).map(h => ({ key: `hymn:${h.title}`, slides: lyricsToSlides(h.lyrics, { arrangement: h.arrangement }).map(x => (x.kind === 'text' ? x.text : '')) })),
    ]
  }, [songs, hymnal])
  /** Put a passage heard by the AI in Preview (or live). A guess waits in Preview; `reload` fetches it again in a newly chosen Bible. */
  const openVerse = async (ref: string, unsure = false, reload = false) => {
    const straight = settings.listenLive && !unsure
    const ask = ++verseAsk.current
    // Inside the passage already up (a whole chapter, say): move the highlight to that verse instead of replacing it.
    const p = /^(.+?) (\d+):(\d+)/.exec(ref)
    const host = [previewAt?.itemId, liveAt?.itemId].map(id => service.find(i => i.id === id)).find(i => i && p && !reload && verseSlide(i, p[1], +p[2], +p[3]) >= 0)
    if (host && p) {
      const at = verseSlide(host, p[1], +p[2], +p[3])
      setSelectedId(host.id)
      hear({ itemId: host.id, index: at })
      if (straight) goLive(host.id, at, 'ai')
      heardItem.current = { id: host.id, chapter: `${p[1]} ${p[2]}` }
      return notify(straight ? `Heard ${ref}, it’s live` : unsure ? `Maybe ${ref}? It’s in Preview` : `Heard ${ref}, it’s in Preview`)
    }
    let tr = await currentTranslation()
    let per = 1
    try { per = JSON.parse(localStorage.getItem('sc1:versesPerSlide') ?? '1') } catch {}
    // The whole chapter, at the verse said: "next verse", "verse 14" or the operator's next slide carry on from there.
    const chapter = ref.replace(/:.*/, '')
    let r = await Promise.race([lookup(chapter, tr, per), new Promise<null>(done => setTimeout(done, tr.offline ? 15_000 : 4000, null))])
    // An online Bible that can't be reached must not leave the old verse up: the same passage goes up in the KJV on this computer.
    let instead = ''
    if (!r && !tr.offline && (r = await lookup(chapter, BUNDLED[0], per))) { instead = ` in ${BUNDLED[0].code}: ${tr.code} didn’t load`; tr = BUNDLED[0] }
    if (ask !== verseAsk.current) return // another verse was asked for while this one loaded
    const at = r && p ? verseSlide({ slides: r.slides } as ServiceItem, r.title.replace(/ \d+$/, ''), +p[2], +p[3]) : 0
    if (!r || at < 0) {
      // Asked for a chapter or verse past the end: say where it ends, and leave the screen as it is.
      const want = parseRef(ref)
      if (!want) return
      const last = CHAPTERS[BOOKS.indexOf(want.book)]
      const verses = want.chapter <= last ? await chapterVerses(tr.id, want.book.id, want.chapter) : null
      if (ask !== verseAsk.current) return
      const note = want.chapter > last ? `${want.book.name} has ${last} chapters, there’s no chapter ${want.chapter}`
        : verses && want.from && want.from > verses.length ? `${want.book.name} ${want.chapter} ends at verse ${verses.length}, there’s no verse ${want.from}` : ''
      if (note) {
        notify(note)
        // Also on the projector for 4 s, so the preacher sees it too; a church message already showing is left alone.
        const msg = note.replace(', there’s', '. There’s')
        if (straight && !alert) { setAlert(msg); setTimeout(() => setAlert(a => (a === msg ? '' : a)), 4000) }
      }
      return note ? (want.chapter > last ? `Only ${last} chapters` : `Ends at verse ${verses!.length}`) : undefined
    }
    const into = heardItem.current?.chapter === chapter && service.some(i => i.id === heardItem.current!.id) ? heardItem.current.id : undefined
    const id = showScripture({ title: `${r.title} ${tr.code}`, slides: r.slides }, false, into, true) // also while planning ahead: it goes to the lineup on screen, never into the plan
    if (!id) return
    heardItem.current = { id, chapter }
    hear({ itemId: id, index: at })
    if (straight) setGoLiveSoon({ id, index: at })
    notify(straight ? `Heard ${ref}, it’s live${instead}` : unsure ? `Maybe ${ref}? It’s in Preview${instead}` : `Heard ${ref}, it’s in Preview${instead}`)
  }
  const listener = useListener({
    writeOnly: settings.listenWrite,
    // Only the song someone put up is followed. The AI never brings one up: many songs quote scripture, and a preacher quoting it isn't singing.
    songs: () => {
      const up = mode === 'normal' ? service.find(i => i.id === liveAt?.itemId) : undefined
      return up?.kind === 'song' ? singable.filter(s => s.key === up.songId || s.key === `hymn:${up.title}`).slice(0, 1) : []
    },
    onSong: (_, index) => {
      if (!liveAt) return
      setSelectedId(liveAt.itemId)
      hear({ itemId: liveAt.itemId, index })
      goLive(liveAt.itemId, index, 'follow')
    },
    onVerse: (ref, unsure) => openVerse(ref, unsure),
    onTranslation: async name => {
      const want = name.toLowerCase().replace(/[^a-z0-9]/g, '')
      const find = (all: Translation[]) => all.find(x => x.code.toLowerCase() === want) ?? all.find(x => want.length > 3 && x.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(want))
      const t = find([...BUNDLED, ...(await savedTranslations())]) ?? find([...(await apiBibleTranslations()), ...(await onlineTranslations())]) // the ones on this computer answer at once
      if (!t) return notify(`${name} isn’t in your Bibles`)
      localStorage.setItem('sc1:translation', JSON.stringify(t.id))
      dispatchEvent(new Event('sc1:translation')) // the Bible tab follows
      const s = slideAt(previewAt) ?? slideAt(liveAt), on = s?.kind === 'text' && s.label ? /^(.+? \d+:\d+)/.exec(s.label)?.[1] : undefined
      if (on) openVerse(on, false, true)
      else notify(`Bible set to ${t.code}`)
    },
    view: () => {
      const at = liveAt && mode === 'normal' && service.some(i => i.id === liveAt.itemId) ? liveAt : previewAt // what people are looking at, else what's ready
      const item = service.find(i => i.id === at?.itemId)
      return item && at ? { id: item.id, kind: item.kind, title: item.title, index: at.index, slides: item.slides.map(slideWords), labels: item.slides.map(s => (s.kind === 'text' && s.label) || ''), lineup: service.filter(i => i.slides.length).map(i => ({ id: i.id, title: i.title, count: i.slides.length })) } : undefined
    },
    onSlide: (id, index, unsure) => {
      setSelectedId(id)
      hear({ itemId: id, index })
      if (!unsure && (settings.listenLive || liveAt?.itemId === id)) goLive(id, index, 'follow') // something already on the screen moves on there
    },
    here: () => {
      const s = (settings.listenLive && mode === 'normal' && slideAt(liveAt)) || (slideAt(previewAt) ?? slideAt(liveAt)) // "next" counts from what the church sees
      return s?.kind === 'text' && s.label ? /^(.+? \d+:\d+)/.exec(s.label)?.[1] : undefined
    },
    onAct: a => {
      if (a === 'clear') { if (!dropWords()) setMode('clear'); return notify('Heard “clear”, the screen is clear') }
      const id = heardItem.current?.id
      if (id && service.some(i => i.id === id)) { goLive(id, previewAt?.itemId === id ? previewAt.index : 0); notify('Heard “show”, it’s live') }
      else if (mode === 'clear') setMode('normal')
    },
  })
  const { ask: asking } = usePlan()
  useEffect(() => { if (asking) { setSheet(false); setSermons(false) } }, [asking]) // one panel at a time: closing it lands back on the app
  const [tab, setTab] = useState('church') // of Settings
  usePlanClock(listener.status === 'listening', listener.stop, notify)
  // Listening that was on before a reload comes back on by itself; only the AI button turns it off.
  useEffect(() => { if (localStorage.getItem('sc1:listenOn') && canListen()) listener.start(JSON.parse(localStorage.getItem('sc1:listenInput') ?? '""') || undefined) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (listener.status !== 'off' && !hymnal.length) import('./hymns').then(m => setHymnal(m.hymns)) }, [listener.status, hymnal.length])
  // The lineup names the verse a chapter was last opened at, the live one first. A chapter only just added keeps its own name.
  useEffect(() => {
    for (const { itemId, index } of [liveAt?.itemId === previewAt?.itemId ? null : previewAt, liveAt].filter(a => !!a)) {
      const i = service.find(x => x.id === itemId)
      if (i?.kind === 'scripture' && i.at !== index && (index || i.at !== undefined)) updateItem(itemId, { at: index })
    }
  }, [previewAt, liveAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const updateItem = (id: string, p: Partial<ServiceItem>) => setService(s => s.map(i => (i.id === id ? { ...i, ...p } : i)))
  // Text items are rebuilt from `source` when edited as a whole, so keep it in step.
  const setSlides = (item: ServiceItem, slides: Slide[]) => {
    const first = slides[0]
    updateItem(item.id, item.kind === 'text' ? { slides, source: slides.map(s => (s.kind === 'text' ? s.text : '')).join('\n\n') } : item.kind === 'title' && first?.kind === 'title' ? { slides, title: first.text } : { slides })
  }
  /** Save one slide. Song slides save into the song, so re-adding it or Edit lyrics keeps the change. */
  const saveSlide = (item: ServiceItem, i: number, slide: Slide) => {
    const old = item.slides[i]
    const song = item.kind === 'song' ? songs.find(x => x.id === item.songId) : undefined
    if (song && old?.kind === 'text' && slide.kind === 'text' && old.text.trim() && song.lyrics.includes(old.text)) {
      const updated = { ...song, lyrics: song.lyrics.split(old.text).join(slide.text) }
      setSongs(all => all.map(x => (x.id === song.id ? updated : x)))
      setService(all => all.map(x => (x.songId === song.id ? { ...x, slides: songSlides(updated, settings) } : x)))
      return notify('Lyrics saved to the song')
    }
    setSlides(item, item.slides.map((s, j) => (j === i ? slide : s)))
    // "10-minute countdown" is named after its time: a new time gets a new name, unless you named it yourself.
    if (slide.kind === 'countdown' && item.slides.length === 1 && /^(\d+-minute|[\d:]+) countdown$|^Countdown to [\d:]+$/.test(item.title)) updateItem(item.id, { title: countdownName(slide) })
    notify(song ? 'Slide saved for this lineup' : 'Slide saved')
  }
  const applyBg = async (bg: Background | undefined) => {
    if (!selected) return notify('Pick an item in the lineup first')
    if (bg?.type === 'media' && bg.dim === undefined) {
      const row = await media.get(bg.mediaId).catch(() => undefined)
      bg = { ...bg, dim: row ? await autoDimFor(row.blob) : 0.35 }
    }
    updateItem(selected.id, { bg })
    const isLive = selected.id === liveAt?.itemId
    notify(bg ? `Background set for “${selected.title}”${isLive ? '. The screen updates when you press Update live.' : ''}` : 'Using the style’s background')
  }

  // ---- Inputs: keyboard, clickers, remote, Stream Deck, MIDI ----
  const actions = useRef({ move, toggle, takePreview, goLive, setVideo, setEditing, setSheet, presenter })
  actions.current = { move, toggle, takePreview, goLive, setVideo, setEditing, setSheet, presenter }
  const runCmd = useCallback(({ cmd, itemId }: { cmd: string; itemId?: string }) => {
    const a = actions.current
    if (!a.presenter) return
    if (cmd === 'next') a.move(1)
    else if (cmd === 'prev') a.move(-1)
    else if (cmd === 'black' || cmd === 'clear' || cmd === 'logo') a.toggle(cmd)
    else if (cmd === 'goto' && itemId) a.goLive(itemId, 0)
  }, [])
  useRemoteCommands(runCmd)

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const a = actions.current
      if (e.key === 'Escape') return a.setEditing(null), a.setSheet(false)
      if ((e.target as HTMLElement).closest?.('input, textarea, [contenteditable], [role="menu"], [role="switch"], .sheet') || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (['arrowright', 'arrowdown', ' ', 'pagedown'].includes(k)) a.move(1)
      else if (['arrowleft', 'arrowup', 'pageup'].includes(k)) a.move(-1)
      else if (k === 'enter') a.takePreview()
      else if (k === 'b' || k === 'c' || k === 'l') a.toggle(({ b: 'black', c: 'clear', l: 'logo' } as const)[k])
      else if (k === 'p') a.setVideo(playPause)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])

  const deck = allowed('deck')
  useEffect(() => {
    if (!settings.midi || !deck || !('requestMIDIAccess' in navigator)) return
    let access: MIDIAccess | undefined
    const map: Record<number, string> = { 60: 'next', 59: 'prev', 61: 'black', 62: 'clear', 63: 'logo' }
    const onMsg = (e: MIDIMessageEvent) => {
      const [status, note, vel] = e.data ?? []
      if ((status & 0xf0) === 0x90 && vel > 0 && map[note]) runCmd({ cmd: map[note] })
    }
    navigator.requestMIDIAccess().then(a => {
      access = a
      a.inputs.forEach(i => (i.onmidimessage = onMsg))
    }, () => notify('MIDI access was blocked'))
    return () => access?.inputs.forEach(i => (i.onmidimessage = null))
  }, [settings.midi, deck, runCmd, notify])

  const editingSong = selected?.kind === 'song' ? songs.find(s => s.id === selected.songId) : undefined

  return (
    <div className="app" data-pane={pane} style={{ '--w-lib': `${layout.lib}px`, '--w-svc': `${Math.max(210, layout.svc)}px`, '--w-live': `${layout.live}px` } as React.CSSProperties}>
      <Preloader steps={[true, fontsReady, mediaReady]} />
      <header className="topbar">
        <Brand />
        {listener.status !== 'off' && <ListenPanel listener={listener} hidden={!!settings.hideHeard} setHidden={hideHeard => setSettings(s => ({ ...s, hideHeard }))} />}
        <div className="topbar__status">
          {!online && <span className="pill" title="Everything except streaming and online backgrounds keeps working">Offline</span>}
          {update && <button className="btn btn--alert btn--sm" onClick={update} title="A new version is ready. The page reloads.">Update</button>}
          <OnAirSign notify={notify} onOpen={() => { setLibTab('more'); setPane('library') }} />
          {obs.streaming && <OnAir since={obs.streamSince} />}
          {obs.recording && <span className="pill pill--live">● Rec</span>}
          {mode !== 'normal' && <span className="pill pill--warn">Screen: {mode}</span>}
          <button className={`btn btn--ghost btn--sm ${listener.status === 'listening' ? 'is-listening' : ''}`} onClick={() => { if (listener.status !== 'off' && listener.status !== 'error') return listener.stop(); if (!ask('ai')) return; if (settings.listenWrite) notify('AI is only writing the sermon. You control the Bible'); listener.start(JSON.parse(localStorage.getItem('sc1:listenInput') ?? '""') || undefined) }} aria-pressed={listener.status !== 'off'} aria-label={listener.status === 'off' ? 'Start AI listening' : 'Stop AI listening'}><Icon name="speak" size={20} /> AI</button>
          <RecordButton notify={notify} />
          <button className="btn btn--ghost btn--sm topbar__sermons" onClick={() => setSermons(true)} aria-label="Sermons"><Icon name="file" size={14} /> <span>Sermons</span></button>
          <button className="btn btn--ghost btn--sm topbar__settings" onClick={() => setSheet(true)}><Icon name="settings" size={14} /> Settings</button>
          <Profile church={settings.churchName} onPlan={() => { setTab('plan'); setSheet(true) }} />
        </div>
        <ProgressBar />
      </header>

      <Panel className="p-service" title={isDefaultName(schedule.name) ? 'Lineup' : schedule.name} sub={`${plural(service.filter(i => i.kind !== 'header').length, 'item')}${liveItem ? ` · on item ${Math.max(0, service.filter(i => i.kind !== 'header').findIndex(i => i.id === liveItem.id)) + 1}` : ''}`} resize={<Resizer side="right" label="Resize lineup" min={210} max={380} value={layout.svc} onChange={svc => setLayout(l => ({ ...l, svc }))} onReset={() => setLayout(l => ({ ...l, svc: LAYOUT.svc }))} />} aside={
        <ScheduleMenu schedules={schedules} current={schedule} planId={plan?.id} setSchedules={setSchedules} setScheduleId={setScheduleId} notify={notify} />
      }>
        <Seg full label="Lineup or plan" value={plan ? 'plan' : 'service'} onChange={v => (v === 'plan' ? (schedules.some(s => s.id === planId && s.id !== schedule.id && !s.preset) ? setPlanOn(true) : startPlan()) : stopPlan())}
          options={[{ value: 'service', label: 'Lineup' }, { value: 'plan', label: 'Plan ahead' }]} />
        {plan ? (
          <>
            <div className="plan-bar">
              <Dropdown label={<><Icon name="folder" size={14} /> Change</>} items={[
                ...schedules.filter(s => !s.preset && s.id !== schedule.id).map(s => ({ label: `${s.name} · ${plural(s.items.length, 'item')}`, active: s.id === plan.id, onSelect: () => setPlanId(s.id) })),
                'divider' as const,
                { label: <><Icon name="plus" size={14} /> Plan another program</>, onSelect: startPlan },
              ]} />
              <button className="btn btn--primary btn--sm" disabled={!plan.items.length} onClick={() => { setScheduleId(plan.id); setPlanOn(false); notify(`Opened “${plan.name}”. Ready to present.`) }}>Open now</button>
            </div>
            <input className="field field--sm plan-name" value={plan.name} onChange={e => setSchedules(all => all.map(s => (s.id === plan.id ? { ...s, name: e.target.value } : s)))} aria-label="Planned program name" />
            <ServiceList service={plan.items} setService={setPlanItems} notify={notify} onSelect={() => {}} empty={<Empty title="Plan your lineup" body="Tap + on anything in the Library. It goes into this plan, not the lineup on screen." />} />
          </>
        ) : (
          <ServiceList service={service} setService={setService} selectedId={selected?.id} liveId={liveAt?.itemId} notify={notify}
            onSelect={id => {
              setSelectedId(id); setEditing(null)
              if (service.find(i => i.id === id)?.kind === 'audio') { setAudioAt({ itemId: id, index: 0 }); setPane('live') } else setPane('slides')
            }} />
        )}
      </Panel>

      <Panel className="p-library" title="Library" resize={<Resizer side="right" label="Resize library" min={240} max={440} value={layout.lib} onChange={lib => setLayout(l => ({ ...l, lib }))} onReset={() => setLayout(l => ({ ...l, lib: LAYOUT.lib }))} />}>
        <Library tab={libTab} setTab={setLibTab} obs={obs} songs={songs} setSongs={setSongs} mediaList={mediaList} setMediaList={setMediaList} addItem={addItem} updateItem={plan ? (id, p) => setPlanItems(s => s.map(i => (i.id === id ? { ...i, ...p } : i))) : updateItem} hasItem={id => (plan ? plan.items : service).some(i => i.id === id)} isLive={id => !plan && liveAt?.itemId === id} showScripture={showScripture} notify={notify} settings={settings} onApplyBg={applyBg} onEditNew={() => setEditing('newSong')} />
      </Panel>

      <Panel className="p-slides" top={<Switcher liveId={base?.kind === 'camera' ? base.deviceId : undefined} onShow={showCamera} picture={isPicture(base) ? base! : selected?.slides.find(isPicture)} strip={settings.strip ?? STRIP} onStrip={strip => setSettings(s => ({ ...s, strip }))} theme={themes.find(t => t.id === settings.scriptureTheme) ?? themes[0]} over={!!settings.wordsOver} onOver={setWordsOver} />} title={selected?.title ?? 'Slides'} aside={selected && !editing && selected.kind !== 'audio' && (
        <>
          {selected.kind !== 'title' && <StyleMenu themes={themes} value={selected.themeId} kind={kindPlural[kindKey(selected)]} isDefault={defaultTheme(settings, kindKey(selected)) === selected.themeId} onMakeDefault={() => { setSettings(s => ({ ...s, ...setDefaultTheme(s, kindKey(selected), selected.themeId) })); notify(`New ${kindPlural[kindKey(selected)]} will use “${themes.find(t => t.id === selected.themeId)?.name}”`) }} usage={id => service.filter(i => i.themeId === id && i.kind !== 'header').length} onChange={themeId => updateItem(selected.id, { themeId })} onEdit={() => setEditing('theme')} onNew={() => setEditing('newTheme')} />}
          {editingSong && <button className="btn btn--ghost btn--sm" onClick={() => setEditing('song')}>Edit lyrics</button>}
          {selected.kind === 'text' && <button className="btn btn--ghost btn--sm" onClick={() => setEditing('text')}>Edit text</button>}
          {selected.kind === 'title' && <button className="btn btn--ghost btn--sm" onClick={() => setZoom({ itemId: selected.id, index: 0, edit: true })}>Edit announcement</button>}
          {(selected.slides[0]?.kind === 'countdown' || selected.slides[0]?.kind === 'clock') && (
            <button className="btn btn--ghost btn--sm" onClick={() => {
              const slide = selected.slides[0] as Corner['slide']
              // A timer that is already live keeps its count, so the corner matches what the room just saw.
              setCorner(c => ({ slide, startedAt: liveAt?.itemId === selected.id ? startedAt : Date.now(), place: c?.place ?? 'bottom-right', size: c?.size ?? 'm' }))
              notify(`“${selected.title}” is in the corner of the main screen`)
            }}><Icon name="timer" size={14} /> Show in corner</button>
          )}
        </>
      )}>
        {!selected ? (
          <Empty title="Build your lineup" body="Add songs, scripture or announcements from the Library to the Lineup."
            action={<button className="btn btn--primary btn--sm narrow-only" onClick={() => setPane('library')}>Open the Library</button>} />
        ) : (editing === 'song' || editing === 'newSong') && editingSong ? (
          <SongEditor song={editingSong} onDone={song => {
            if (!song && editing === 'newSong') {
              // Cancelling a brand-new song removes the placeholder it created.
              setSongs(all => all.filter(s => s.id !== editingSong.id))
              setService(all => all.filter(i => i.songId !== editingSong.id))
            }
            if (song) {
              setSongs(all => all.map(s => (s.id === song.id ? song : s)))
              setService(all => all.map(i => (i.songId === song.id ? { ...i, title: song.title, slides: songSlides(song, settings) } : i)))
              notify('Song saved')
            }
            setEditing(null)
          }} />
        ) : editing === 'text' ? (
          <TextEditor title={selected.title} source={selected.source ?? ''} onDone={r => {
            if (r) updateItem(selected.id, { title: r.title, source: r.source, slides: r.source.split(/\n\s*\n/).map(t => t.trim()).filter(Boolean).map(text => ({ kind: 'text', text })) })
            setEditing(null)
          }} />
        ) : editing === 'theme' || editing === 'newTheme' ? (
          <ThemeEditor themes={themes} themeId={selected.themeId} item={selected} defaultFor={kindPlural[kindKey(selected)]} isDefault={defaultTheme(settings, kindKey(selected)) === selected.themeId} onSaveSlide={(i, slide) => saveSlide(selected, i, slide)} usedBy={service.filter(i => i.themeId === selected.themeId && i.kind !== 'header').length} startNew={editing === 'newTheme'} mediaList={mediaList} onClose={() => setEditing(null)}
            onDelete={id => {
              setThemes(all => all.filter(t => t.id !== id))
              setSchedules(all => all.map(s => ({ ...s, items: s.items.map(i => (i.themeId === id ? { ...i, themeId: themes.find(t => t.id !== id)!.id } : i)) })))
              setEditing(null)
              notify('Style deleted')
            }}
            onSave={(t, keepItemBg, asDefault) => {
              setThemes(all => (all.some(x => x.id === t.id) ? all.map(x => (x.id === t.id ? t : x)) : [...all, t]))
              if (asDefault) setSettings(s => ({ ...s, ...setDefaultTheme(s, kindKey(selected), t.id) }))
              updateItem(selected.id, { themeId: t.id, bg: keepItemBg ? selected.bg : undefined })
              setEditing(null)
              notify(`Style “${t.name}” saved${asDefault ? ` as the default for ${kindPlural[kindKey(selected)]}` : ''}${selected.id === liveAt?.itemId ? '. Press Update live to show it on screen.' : ''}`)
            }} />
        ) : selected.kind === 'audio' ? (
          <Empty title={selected.title} body="Audio plays under your slides, not on the screen. It's ready in the Live panel: press Play there to start it." />
        ) : (
          <>
            <SlideGrid held={sent?.held} video={{ ...video, playing: video.playing && !covered, muted: true, subtitles: false }} onSeek={to => setVideo(v => ({ ...v, seek: { to, n: (v.seek?.n ?? 0) + 1 } }))} notify={notify} item={selected} theme={themeOf(selected)} startedAt={startedAt} liveIndex={liveAt?.itemId === selected.id ? liveAt.index : -1} previewIndex={previewAt?.itemId === selected.id ? previewAt.index : -1} onClick={(i, again) => clickSlide(selected.id, i, again)} onZoom={(i, edit) => expand({ itemId: selected.id, index: i, edit })}
              onAdd={() => { setSlides(selected, [...selected.slides, { kind: 'text', text: '' }]); setZoom({ itemId: selected.id, index: selected.slides.length, edit: true }) }}
              onRemove={i => {
                const before = selected.slides
                setSlides(selected, before.filter((_, j) => j !== i))
                notify(`Removed slide ${i + 1}`, { label: 'Undo', run: () => setSlides(selected, before) })
              }} />
          </>
        )}
      </Panel>

      <Panel className="p-live" title="Live" mark={liveSlide && tag.hidden && <button className="live-dot" onClick={() => setTag(t => ({ at: t.at }))} aria-label="Live now. Show the Live tag" title="Show the Live tag" />} aside={<>{(liveSlide || alert || corner || !sent) && <button className="btn btn--ghost btn--sm" onClick={clearAll} title="Take everything off the screen">Clear all</button>}<ScreensButton /></>} resize={<Resizer side="left" label="Resize live panel" min={330} max={600} value={layout.live} onChange={live => setLayout(l => ({ ...l, live }))} onReset={() => setLayout(l => ({ ...l, live: LAYOUT.live }))} />}>
        <div className="monitor" ref={monitor} popover="auto" onToggle={e => setBig(e.newState === 'open')}>
          <div className="proj"><Screen slide={liveSlide?.kind === 'audio' ? null : liveSlide} under={sent?.under?.slide} part={part} strip={settings.strip} theme={liveTheme} bg={liveBg} startedAt={startedAt} transition={settings.transition} {...onScreen} video={{ ...video, muted: video.muted || projectorSound || !mayPlay }} ahead={ahead} held={sent?.held} /></div>
          {liveSlide && !tag.hidden && <LiveTag at={tag.at} onMove={at => setTag({ at })} onHide={() => setTag(t => ({ ...t, hidden: true }))} />}
          {liveStale && liveAt && <button className="monitor__update" onClick={() => goLive(liveAt.itemId, Math.min(liveAt.index, (liveItem?.slides.length ?? 1) - 1))} title="The live item was changed. Send the changes to the screen.">Update live</button>}
          {liveAt && liveSlide && <button className="expand-btn" aria-label={big ? 'Close' : 'Expand live slide'} onClick={() => (big ? monitor.current?.hidePopover() : expand(liveAt))}><Icon name={big ? 'x' : 'expand'} size={big ? 20 : 14} /></button>}
        </div>
        {second && (
          <div className="autonext" role="status">
            <Icon name="monitor" size={14} />
            <span title={second.title}>Second computer: <b>{second.title}</b></span>
            <button className="btn btn--ghost btn--sm" onClick={() => openScreens('second')}>Change</button>
          </div>
        )}
        {stageSlide && (
          <div className="autonext" role="status">
            <Icon name="monitor" size={14} />
            <span>Stage display shows <b>{stageSlide.title}</b></span>
            <button className="btn btn--ghost btn--sm" onClick={() => setStageAt(null)}>Back to screen</button>
          </div>
        )}
        {liveSlide?.kind === 'title' && (
          <div className="autonext" role="status">
            <Icon name="text" size={14} />
            <span>{titleHidden ? 'Announcement hidden' : <>On screen: <b>{liveSlide.text}</b></>}</span>
            <button className="btn btn--ghost btn--sm" onClick={() => setMode(titleHidden ? 'normal' : 'clear')} aria-label={titleHidden ? 'Show announcement' : 'Clear announcement'}>{titleHidden ? 'Show' : 'Clear'}</button>
          </div>
        )}
        {autoNext && liveSlide?.kind === 'countdown' && <AutoNext slide={liveSlide} startedAt={startedAt} next={queuedItem ? (queuedItem.id === liveItem?.id ? 'the slide in Preview' : `“${queuedItem.title}”`) : nextItem?.id === liveItem?.id ? 'the next slide' : `“${nextItem?.title}”`} onStay={() => setStayAt(startedAt)} />}
        {(sent?.under || (isPicture(base) && base?.kind !== 'camera')) && (
          <div className="vidbar">
            {sent?.under && <button className="btn btn--ghost btn--sm" title={`Take the words off and keep the ${onCamera ? 'camera' : 'video'}`} onClick={dropWords}>Remove words</button>}
            {base && base.kind !== 'camera' && <>
            {(base.kind !== 'web' || videoLink(base.url)?.remote) && <>
            <button className={`btn btn--sm ${video.playing ? 'btn--ghost' : 'btn--alert'}`} title={video.playing ? undefined : 'Click to play'} onClick={() => setVideo(playPause)}>{video.playing ? 'Pause' : 'Paused'}</button>
            <button className="btn btn--ghost btn--sm" onClick={() => setVideo(v => ({ ...v, token: v.token + 1, playing: true, from: Date.now() }))}>Restart</button>
            </>}
            {fbSilent && !video.muted && base.kind === 'web' ? <FacebookUnmute key={base.url} url={base.url} /> : <button className={`btn btn--sm ${video.muted ? 'btn--alert' : 'btn--ghost'}`} onClick={() => setVideo(v => ({ ...v, muted: !v.muted }))}>{video.muted ? 'Muted' : 'Mute'}</button>}
            {base.kind === 'web' && hasSubtitles && <button className={`btn btn--sm ${video.subtitles ? 'btn--alert' : 'btn--ghost'}`} aria-pressed={!!video.subtitles} title={video.subtitles ? 'Click to hide subtitles' : 'Show subtitles'} onClick={() => setVideo(v => ({ ...v, subtitles: !v.subtitles }))}>{video.subtitles ? 'Subtitles on' : 'Subtitles'}</button>}
            </>}
          </div>
        )}
        <div className="transport">
          <button className="btn btn--ghost btn--icon" onClick={() => move(-1)} disabled={!!liveAt && !part && !step(service, liveAt, -1)} aria-label="Previous slide"><Icon name="arrowLeft" size={20} /></button>
          <div className="segmented" role="group" aria-label="Screen override">
            {(['black', 'clear', 'logo'] as const).map(m => (
              <button key={m} className={mode === m ? 'is-on' : ''} aria-pressed={mode === m} onClick={() => toggle(m)}>{m[0].toUpperCase() + m.slice(1)}</button>
            ))}
          </div>
          <button className="btn btn--primary btn--icon" onClick={() => move(1)} disabled={!!liveAt && part + 1 >= parts && !nextPos} aria-label="Next slide"><Icon name="arrowRight" size={20} /></button>
        </div>

        {settings.previewFirst ? (
          <div className="next">
            <span className="label">Preview</span>
            <div className="next__thumb">
              {slideAt(previewAt) ? <Screen slide={slideAt(previewAt)} theme={themeOf(service.find(i => i.id === previewAt?.itemId))} bg={service.find(i => i.id === previewAt?.itemId)?.bg} startedAt={previewAt ? liveSince(previewAt.itemId, previewAt.index) : undefined} bgSince={previewAt && liveSince(previewAt.itemId, previewAt.index) ? sent?.bgSince : undefined} held={queuedSlide?.kind === 'web' && queuedSlide.url === sent?.held?.url ? sent?.held : undefined} plays={!!queued} onTake={queued ? takePreview : undefined} small /> : <span className="muted">Click a slide</span>}
              {previewAt && slideAt(previewAt) && <button className="expand-btn" aria-label="Expand preview" onClick={() => expand(previewAt)}><Icon name="expand" size={14} /></button>}
            </div>
            <button className="btn btn--live btn--sm next__go" disabled={!previewAt} onClick={takePreview}><Icon name="play" size={12} /> Go live <kbd>Enter</kbd></button>
          </div>
        ) : (
          <div className="next">
            <span className="label">Next</span>
            <div className="next__thumb">{nextSlide ? <Screen slide={nextSlide} theme={themeOf(nextItem)} bg={nextItem?.bg} small /> : <span className="muted">End of lineup</span>}{nextPos && nextSlide && <button className="expand-btn" aria-label="Expand next slide" onClick={() => setZoom(nextPos)}><Icon name="expand" size={14} /></button>}</div>
          </div>
        )}

        {audioAt && <AudioPlayer slide={slideAt(audioAt)} onStop={() => setAudioAt(null)} />}
        {corner && (
          <section className="msg corner-ctl" aria-label="Corner timer">
            <header className="msg__head">
              <h3><Icon name="timer" size={14} /> Corner timer</h3>
              <button className="btn btn--ghost btn--sm" onClick={() => setCorner(null)}>Remove</button>
            </header>
            <div className="chips">
              <Seg label="Corner" value={corner.place} onChange={place => setCorner(c => c && { ...c, place })} options={[{ value: 'top-left', label: '↖' }, { value: 'top-right', label: '↗' }, { value: 'bottom-left', label: '↙' }, { value: 'bottom-right', label: '↘' }]} />
              <Seg label="Timer size" value={corner.size} onChange={size => setCorner(c => c && { ...c, size })} options={[{ value: 's', label: 'S' }, { value: 'm', label: 'M' }, { value: 'l', label: 'L' }]} />
              <button className="btn btn--ghost btn--sm" onClick={() => setCorner(c => c && { ...c, startedAt: Date.now() })}>Restart</button>
            </div>
          </section>
        )}
        <Messages alert={alert} setAlert={setAlert} alertStyle={alertStyle} setAlertStyle={setAlertStyle} alertPlace={alertPlace} setAlertPlace={setAlertPlace} alertSize={alertSize} setAlertSize={setAlertSize} stageMsg={stageMsg} setStageMsg={setStageMsg} />
      </Panel>

      <nav className="tabbar" aria-label="Sections">
        {(['service', 'library', 'slides', 'live'] as const).map(p => (
          <button key={p} className={pane === p ? 'is-on' : ''} onClick={() => setPane(p)}>{p === 'service' ? 'Lineup' : p[0].toUpperCase() + p.slice(1)}</button>
        ))}
      </nav>

      <Sheet open={sheet} title="Settings" onClose={() => setSheet(false)}>
        <SettingsPanel settings={settings} setSettings={setSettings} themes={themes} usage={usage} setUsage={setUsage} setMediaList={setMediaList} notify={notify} listener={listener} open={sheet} tab={tab} setTab={setTab} />
      </Sheet>

      <Sheet open={sermons} title="Sermons" onClose={() => setSermons(false)}>{sermons && <Sermons verses={!settings.listenWrite} setVerses={on => setSettings(s => ({ ...s, listenWrite: !on }))} listening={listener.status !== 'off'} notify={notify} />}</Sheet>

      <div className="print-only">
        <h1>{schedule.name}</h1>
        {service.map(i => (i.kind === 'header' ? <h2 key={i.id}>{i.title}</h2> : <p key={i.id}>{i.title}</p>))}
      </div>
      {zoom && (() => {
        const item = service.find(i => i.id === zoom.itemId)
        return item && (
          <Lightbox key={item.id + (zoom.edit ? 'e' : '')} item={item} theme={themeOf(item)} index={Math.min(zoom.index, item.slides.length - 1)} startEditing={zoom.edit}
            liveIndex={liveAt?.itemId === item.id ? liveAt.index : -1} live={onScreen} startedAt={startedAt} transition={settings.transition}
            onIndex={index => setZoom({ itemId: item.id, index })} onClose={() => setZoom(null)}
            onGoLive={i => { goLive(item.id, i); setSelectedId(item.id) }}
            onSave={(i, slide) => saveSlide(item, i, slide)}
            onStyle={() => { setZoom(null); setSelectedId(item.id); setEditing('theme'); setPane('slides') }} />
        )
      })()}
      {!presenter && (
        <div className="takeover" role="alertdialog" aria-labelledby="takeover-title">
          <div className="takeover__card">
            <h2 id="takeover-title">SMΛT Church is open in another window</h2>
            <p className="muted">Only one window can control the screens at a time, so this one is paused. Close the other window, or move control here.</p>
            <button className="btn btn--primary" onClick={takeOver}>Use this window</button>
          </div>
        </div>
      )}
      <Plans notify={notify} church={settings.churchName} />
      {toastView}
      <ConnectGuide />
      <Screens screens={screens.list} findScreens={screens.find} noProjector={() => screens.setProblem(NO_PROJECTOR)} notify={notify} projectorLook={projectorLook} setProjectorLook={setProjectorLook} looks={settings.looks ?? {}} onLooks={looks => setSettings(s => ({ ...s, looks: { ...s.looks, ...looks } }))} stageTitle={stageSlide?.title} pickTitle={selected && selected.slides.length && selected.kind !== 'audio' && selected.kind !== 'header' ? selected.title : undefined} onStageFollow={() => setStageAt(null)} onStagePick={() => { if (!selected) return; setStageAt({ itemId: selected.id, index: previewAt?.itemId === selected.id ? previewAt.index : 0, startedAt: Date.now() }); notify(`Stage display shows “${selected.title}” only`) }}
        second={second} onSecond={setSecond} items={service} themeOf={i => themeOf(i)} plain={{ ...(themes.find(t => t.id === 'plain') ?? themes[0]), size: 'xl', textSize: undefined }} />
      {!screens.problem && onCamera && <CameraLost key={onCamera.deviceId} id={onCamera.deviceId} name={onCamera.name} />}
      {screens.problem && <div className="alert-top" key={screens.problem}><Alert icon="monitor" text={screens.problem} onClose={() => screens.setProblem('')} /></div>}
    </div>
  )
}

const LAYOUT = { lib: 280, svc: 230, live: 380 }

/** Next/previous slide position, flowing across service items and skipping section headers. */
export function step(service: ServiceItem[], at: At, dir: 1 | -1): At {
  if (!at) return null
  let i = service.findIndex(s => s.id === at.itemId)
  if (i < 0) return null
  let index = at.index + dir
  while (service[i] && (index < 0 || index >= service[i].slides.length || service[i].kind === 'audio')) {
    i += dir
    if (!service[i]) return null
    index = dir === 1 ? 0 : service[i].slides.length - 1
  }
  return { itemId: service[i].id, index }
}

/** The red tag on the live picture: drag it out of the way, or click it to hide it. */
function LiveTag({ at, onMove, onHide }: { at?: { x: number; y: number }; onMove: (at: { x: number; y: number }) => void; onHide: () => void }) {
  const from = useRef<{ dx: number; dy: number; x: number; y: number } | null>(null), moved = useRef(false)
  return (
    <button className="monitor__badge" title="Drag to move, click to hide" aria-label="Live. Click to hide this tag" style={at && { left: `${at.x * 100}%`, top: `${at.y * 100}%`, translate: `${-at.x * 100}% ${-at.y * 100}%` }}
      onPointerDown={e => { if (e.button) return; const r = e.currentTarget.getBoundingClientRect(); from.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY }; moved.current = false; e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={e => {
        const f = from.current
        if (!f || (!moved.current && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 4)) return
        moved.current = true
        const box = e.currentTarget.offsetParent!.getBoundingClientRect(), r = e.currentTarget.getBoundingClientRect(), part = (v: number) => Math.max(0, Math.min(1, v))
        onMove({ x: part((e.clientX - f.dx - box.left) / (box.width - r.width)), y: part((e.clientY - f.dy - box.top) / (box.height - r.height)) })
      }}
      onPointerUp={() => { from.current = null }} onPointerCancel={() => { from.current = null }} onClick={() => { if (!moved.current) onHide(); moved.current = false }}>Live</button>
  )
}

function Panel({ top, mark, className, title, sub, aside, resize, children }: { top?: ReactNode; mark?: ReactNode; className: string; title: string; sub?: string; aside?: ReactNode; resize?: ReactNode; children: ReactNode }) {
  return (
    <section className={`panel ${className}`} aria-label={title}>
      <header className="panel__head">
        <div className="panel__titles"><h2 title={title}>{title}</h2>{mark}{sub && <small>{sub}</small>}</div>
        {aside && <div className="panel__aside">{aside}</div>}
      </header>
      {top}
      <div className="panel__body">{children}</div>
      {resize}
    </section>
  )
}

const Empty = ({ title, body, action }: { title: string; body: string; action?: ReactNode }) => (
  <div className="empty"><strong>{title}</strong><p>{body}</p>{action}</div>
)

// ---------------- Service ----------------

/** Every program and preset, with rename and delete on its own row. What else can be done with the open program sits in its box. */
function ScheduleMenu({ schedules, current, planId, setSchedules, setScheduleId, notify }: {
  schedules: Schedule[]; current: Schedule; planId?: string; setSchedules: (f: (s: Schedule[]) => Schedule[]) => void; setScheduleId: (id: string) => void; notify: ReturnType<typeof useToast>[0]
}) {
  const [renaming, setRenaming] = useState<string | null>(null) // id of the program or preset being renamed
  const file = useRef<HTMLInputElement>(null)
  const programs = schedules.filter(s => !s.preset), presets = schedules.filter(s => s.preset)
  const add = (s: Schedule) => { setSchedules(all => [...all, s]); setScheduleId(s.id) }
  const empty = (): Schedule => ({ id: uid(), name: uniqueName(`Program ${new Date().toLocaleDateString()}`, schedules), items: [] })
  const copy = (items: ServiceItem[]) => items.map(i => ({ ...i, id: uid() }))
  // Enter saves and removes the field before blur fires, so both paths save.
  const rename = (raw: string) => { const name = raw.trim(); if (name) setSchedules(all => all.map(s => (s.id === renaming ? { ...s, name } : s))); setRenaming(null) }
  const focusName = useCallback((el: HTMLInputElement | null) => { el?.focus(); el?.select() }, [])
  const remove = (gone: Schedule) => {
    const at = schedules.indexOf(gone), k = programs.indexOf(gone), was = gone.id === current.id
    const blank = !gone.preset && programs.length === 1 ? empty() : undefined // there is always a program to work in
    setSchedules(all => [...all.filter(s => s.id !== gone.id), ...(blank ? [blank] : [])])
    if (was) setScheduleId((blank ?? programs[k + 1] ?? programs[k - 1]).id)
    notify(`Deleted “${programName(gone.name)}”`, { label: 'Undo', run: () => {
      setSchedules(all => { const back = all.filter(s => s.id !== blank?.id || s.items.length); back.splice(at, 0, gone); return back })
      if (was) setScheduleId(gone.id)
    } })
  }
  const row = (s: Schedule, close: () => void) => {
    const n = s.items.filter(i => i.kind !== 'header').length, on = s.id === current.id, name = programName(s.name)
    const tag = s.preset ? 'Preset · ' : on ? 'On screen · ' : s.id === planId ? 'Planning · ' : ''
    return (
      <li key={s.id} className={`prog ${on ? 'is-on' : ''}`}>
        <div className="prog__row">
          {renaming === s.id ? (
            <form onSubmit={e => { e.preventDefault(); rename((e.currentTarget.elements.namedItem('name') as HTMLInputElement).value) }}>
              <input className="field field--sm" name="name" ref={focusName} defaultValue={name} aria-label={s.preset ? 'Preset name' : 'Program name'} onBlur={e => rename(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null) } }} />
            </form>
          ) : (
            <button type="button" className="prog__open" aria-current={on || undefined} title={name} onClick={() => { if (s.preset) add({ ...s, preset: false, id: uid(), name: `${s.name} · ${new Date().toLocaleDateString()}`, items: copy(s.items) }); else setScheduleId(s.id); close() }}>
              <Icon name={s.preset ? 'bookmark' : 'folder'} size={16} />
              <span><strong>{name}</strong><small>{tag}{plural(n, 'item')}</small></span>
            </button>
          )}
          <button type="button" className="prog__x" aria-label={`Rename ${name}`} title="Rename" onClick={() => setRenaming(s.id)}><Icon name="pencil" size={16} /></button>
          <button type="button" className="prog__x is-delete" aria-label={`Delete ${name}`} title="Delete" disabled={!s.preset && programs.length === 1 && !s.items.length} onClick={() => remove(s)}><Icon name="trash" size={16} /></button>
        </div>
        {on && (
          <div className="prog__tools">
            <button type="button" onClick={() => { add({ ...s, id: uid(), name: uniqueName(`${s.name} copy`, schedules), items: copy(s.items) }); close() }}><Icon name="copy" size={16} />Duplicate</button>
            <button type="button" title="Save as a preset, to open again any week" onClick={() => {
              if (!s.items.length) return notify('Add items first, then save the routine as a preset')
              const id = uid()
              setSchedules(all => [...all, { ...s, id, preset: true, items: copy(s.items) }])
              setRenaming(id) // name it right away; Enter keeps the suggested name
            }}><Icon name="bookmark" size={16} />Preset</button>
            <button type="button" onClick={() => { close(); setTimeout(() => window.print(), 200) }}><Icon name="print" size={16} />Print</button>
            <button type="button" onClick={() => { download(`${s.name}.smartchurch.json`, JSON.stringify({ app: 'smart-church-service', ...s })); close() }}><Icon name="download" size={16} />Save file</button>
          </div>
        )}
      </li>
    )
  }
  return (
    <>
      <Dropdown align="right" label={<><Icon name="folder" size={14} /> Programs</>} panel={{ title: 'Programs', body: close => (
        <>
          <ul className="progs">
            {programs.map(s => row(s, close))}
            {!!presets.length && <li className="dropdown__div" role="separator" />}
            {presets.map(s => row(s, close))}
          </ul>
          <div className="progs__foot">
            <button type="button" className="btn btn--solid" onClick={() => { add(empty()); close() }}><Icon name="plus" size={16} />New program</button>
            <button type="button" className="btn btn--ghost" onClick={() => { file.current?.click(); close() }}><Icon name="file" size={16} />Open file</button>
          </div>
        </>
      ) }} />
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={async e => {
        try {
          const data = JSON.parse((await e.target.files![0].text()))
          if (data.app !== 'smart-church-service' || !Array.isArray(data.items)) throw new Error()
          add({ id: uid(), name: data.name || 'Imported program', items: data.items })
          notify('Program imported. Media files come from this computer’s library.')
        } catch { notify('That file isn’t a SMΛT Church program.') } finally { e.target.value = '' }
        e.target.value = ''
      }} />
    </>
  )
}

const KIND_ICON: Record<ServiceItem['kind'], IconName> = { song: 'music', scripture: 'book', media: 'image', countdown: 'timer', clock: 'clock', header: 'text', text: 'text', camera: 'camera', web: 'globe', audio: 'volume', pdf: 'file', title: 'text' }

/** One short line under each service item, e.g. "Song · 6 slides". */
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** "John 3:16" and "KJV": a whole chapter goes by the verse it was last opened at. */
function itemName(item: ServiceItem): [string, string?] {
  const s = item.kind === 'scripture' ? item.slides[item.at ?? 0] ?? item.slides[0] : undefined
  const m = s?.kind === 'text' && s.label ? /^(.+? \d+:\d+(?:–\d+)?) (.+)$/.exec(s.label) : null
  if (!m || !item.title.endsWith(` ${m[2]}`)) return [item.title]
  const name = item.title.slice(0, -m[2].length - 1)
  return [item.at === undefined || name.includes(':') ? name : m[1], m[2]]
}

function itemMeta(item: ServiceItem) {
  const n = item.slides.length, s0 = item.slides[0]
  const slides = `${n} slide${n === 1 ? '' : 's'}`
  switch (item.kind) {
    case 'song': return `Song · ${slides}`
    case 'scripture': return `Scripture · ${slides}`
    case 'pdf': return `Presentation · ${n} page${n === 1 ? '' : 's'}`
    case 'text': return `Text · ${slides}`
    case 'media': return s0?.kind === 'media' && s0.type.startsWith('video') ? 'Video' : 'Image'
    case 'countdown': return 'Countdown'
    case 'clock': return 'Clock'
    case 'title': return `Announcement${s0?.kind === 'title' ? ` · ${TEXT_FX.find(f => f.id === s0.fx)?.name ?? titlePresets.find(p => p.id === s0.preset)?.name}` : ''}`
    case 'audio': return 'Audio · plays under slides'
    case 'web': { const site = s0?.kind === 'web' && videoLink(s0.url)?.site; return site ? `${site} video` : 'Web page' }
    case 'camera': return 'Live camera'
    default: return ''
  }
}

function ServiceList({ service, setService, selectedId, liveId, onSelect, notify, empty }: {
  empty?: ReactNode
  service: ServiceItem[]; setService: (f: (s: ServiceItem[]) => ServiceItem[]) => void; selectedId?: string; liveId?: string; onSelect: (id: string) => void; notify: ReturnType<typeof useToast>[0]
}) {
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null) // insert position 0..length
  const liveIndex = service.findIndex(i => i.id === liveId)
  const finish = () => { setDragFrom(null); setDropAt(null) }
  const drop = () => {
    if (dragFrom !== null && dropAt !== null && dropAt !== dragFrom && dropAt !== dragFrom + 1)
      setService(s => { const n = [...s]; const [it] = n.splice(dragFrom, 1); n.splice(dropAt > dragFrom ? dropAt - 1 : dropAt, 0, it); return n })
    finish()
  }
  return (<>
    {!service.length && (empty ?? <Empty title="No items yet" body="Tap + on anything in the Library, or open a preset from Programs." />)}
    <ol className={`service ${dragFrom !== null ? 'is-dragging' : ''}`} onDragLeave={e => !e.currentTarget.contains(e.relatedTarget as Node) && setDropAt(null)}>
      {service.map((item, i) => {
        const header = item.kind === 'header'
        const live = item.id === liveId, [name, bible] = itemName(item)
        return (
          <li key={item.id} draggable
            className={`service__item ${header ? 'is-header' : ''} ${item.id === selectedId ? 'is-selected' : ''} ${live ? 'is-live' : ''} ${liveIndex > i && !header ? 'is-done' : ''} ${dragFrom === i ? 'is-ghost' : ''} ${dropAt === i ? 'drop-before' : ''} ${dropAt === i + 1 && i === service.length - 1 ? 'drop-after' : ''}`}
            onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.title); setDragFrom(i) }}
            onDragOver={e => {
              if (dragFrom === null) return
              e.preventDefault()
              const r = e.currentTarget.getBoundingClientRect()
              setDropAt(e.clientY < r.top + r.height / 2 ? i : i + 1)
            }}
            onDrop={e => { e.preventDefault(); drop() }}
            onDragEnd={finish}>
            {header ? (
              <input className="service__section" value={item.title} maxLength={40} placeholder="Name this part, e.g. Worship" aria-label="Divider name" title="Click to rename" autoFocus={!item.title}
                onChange={e => setService(s => s.map(x => (x.id === item.id ? { ...x, title: e.target.value } : x)))}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }}
                onBlur={() => { if (!item.title.trim()) setService(s => s.filter(x => x.id !== item.id)) }} />
            ) : (
              <button className="service__btn" onClick={() => onSelect(item.id)} aria-current={live ? 'true' : undefined}>
                <span className={`service__icon kind--${item.kind}`} aria-hidden="true">
                  <Icon name={KIND_ICON[item.kind]} size={16} />
                </span>
                <span className="service__text">
                  <span className="service__title" title={bible ? `${name} ${bible}` : name}>{name}{bible && <small> {bible}</small>}</span>
                  <span className="service__meta">{live ? <span className="service__live">Live</span> : null}{itemMeta(item)}</span>
                </span>
              </button>
            )}
            <span className="service__tools">
              <span className="service__grip" aria-hidden="true" title="Drag to reorder"><Icon name="grip" size={14} /></span>
              <button aria-label={`Move ${item.title} up`} title="Move up" disabled={!i} onClick={() => setService(s => { const n = [...s]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n })}><Icon name="arrowUp" size={14} /></button>
              <button aria-label={`Remove ${item.title}`} title="Remove" onClick={() => {
                setService(s => s.filter(x => x.id !== item.id))
                notify(`Removed “${item.title}”`, { label: 'Undo', run: () => setService(s => { const n = [...s]; n.splice(i, 0, item); return n }) })
              }}><Icon name="x" size={14} /></button>
            </span>
          </li>
        )
      })}
    </ol>
    <button className="btn btn--ghost btn--sm service__add" title="A label that splits the lineup into parts. It never shows on the screen." onClick={() => setService(s => [...s, { id: uid(), kind: 'header', title: '', slides: [], themeId: 'plain' }])}><Icon name="plus" size={14} /> Divider</button>
  </>)
}

/** The look of an item's slides: pick a saved style, or edit/create one. */
function StyleMenu({ themes, value, kind, isDefault, onMakeDefault, usage, onChange, onEdit, onNew }: { themes: Theme[]; value: string; kind: string; isDefault: boolean; onMakeDefault: () => void; usage: (id: string) => number; onChange: (id: string) => void; onEdit: () => void; onNew: () => void }) {
  const current = themes.find(t => t.id === value)
  return (
    <Dropdown align="right" wide label={<><span className="muted">Style</span> {current?.name ?? 'None'}</>} items={[
      // Actions first, so they're there without scrolling past every style.
      { label: <><Icon name="pencil" size={14} /> Edit “{current?.name}”…</>, onSelect: onEdit },
      { label: <><Icon name="plus" size={14} /> New style…</>, onSelect: onNew },
      ...(isDefault ? [] : [{ label: <><Icon name="check" size={14} /> Use “{current?.name}” for new {kind}</>, onSelect: onMakeDefault }]),
      'divider' as const,
      ...themes.map(t => ({
        label: (
          <span className="style-row">
            <span className="style-row__thumb"><Screen slide={{ kind: 'text', text: 'Aa' }} theme={t} small /></span>
            <span className="style-row__text"><b>{t.name}</b><small>{describeTheme(t)}{usage(t.id) ? ` · used by ${plural(usage(t.id), 'item')}` : ''}</small></span>
          </span>
        ),
        active: t.id === value, onSelect: () => onChange(t.id),
      })),
    ]} />
  )
}

// ---------------- Slides ----------------

/** Pausing remembers how far in it was; playing carries on from there. */
const playPause = (v: Live['video']): Live['video'] => (v.playing ? { ...v, playing: false, at: Date.now() - (v.from ?? Date.now()) } : { ...v, playing: true, from: Date.now() - (v.at ?? 0) })

function CopyLink({ url, n, notify }: { url: string; n: number; notify: (text: string) => void }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (!copied) return; const t = setTimeout(setCopied, 2000, false); return () => clearTimeout(t) }, [copied])
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); notify('Link copied') } catch { notify(`Couldn’t copy. The link is ${url}`) }
  }
  return <button aria-label={`Copy the link of slide ${n}`} title={copied ? 'Copied' : 'Copy link'} onClick={copy}><Icon name={copied ? 'check' : 'copy'} size={14} /></button>
}

const isHeld = (s: Slide | undefined, held?: Held) => !!held && (s?.kind === 'web' ? s.url === held.url : s?.kind === 'media' && s.mediaId === held.mediaId)

function SlideGrid({ held, video, onSeek, item, theme, startedAt, liveIndex, previewIndex, onClick, onZoom, onRemove, onAdd, notify }: { held?: Held; video: Live['video']; onSeek: (to: number) => void; notify: (text: string) => void; item: ServiceItem; theme: Theme; startedAt: number; liveIndex: number; previewIndex: number; onClick: (i: number, again: boolean) => void; onZoom: (i: number, edit?: boolean) => void; onRemove: (i: number) => void; onAdd: () => void }) {
  const grid = useRef<HTMLDivElement>(null)
  // Keep the highlighted slide in view, so a voice "verse 7" in a long chapter shows where it went.
  useEffect(() => { (grid.current?.querySelector('.is-preview, .is-live') ?? grid.current?.children[item.at ?? -1])?.scrollIntoView({ block: 'nearest', behavior: document.documentElement.dataset.motion === 'reduced' ? 'auto' : 'smooth' }) }, [previewIndex, liveIndex, item.id])
  if (item.kind === 'header') return <Empty title="Section divider" body="A label that splits your lineup into parts, like Worship or Sermon. It never shows on the screen, and stepping through skips it." />
  return (
    <div className={`grid ${item.slides.some(s => s.kind === 'web' && videoLink(s.url)) ? 'grid--video' : ''}`} ref={grid}>
      {item.slides.map((s: Slide, i) => {
        const label = s.kind === 'text' && s.label && !isScriptureLabel(s.label) ? s.label : ''
        return (
          <div key={i} className={`thumb tone--${s.kind === 'text' ? sectionTone(s.label) : 'none'} ${i === liveIndex ? 'is-live' : ''} ${i === previewIndex ? 'is-preview' : ''}`}>
            <button className="thumb__hit" onClick={e => onClick(i, e.detail > 1)} title={i === liveIndex ? 'Click to take it off the screen' : undefined} onDoubleClick={() => onZoom(i)} aria-label={`Slide ${i + 1}${label ? `, ${label}` : ''}`}>
              {s.kind === 'audio' ? <div className="screen screen--small audio-thumb">♪ {s.name}</div> : <Screen slide={s} theme={theme} bg={item.bg} startedAt={i === liveIndex ? startedAt : undefined} small held={isHeld(s, held) ? held : undefined} plays={s.kind === 'web' && (i === liveIndex || isHeld(s, held))} video={s.kind !== 'web' ? undefined : i === liveIndex ? video : isHeld(s, held) ? { ...video, playing: false } : undefined} />}
            </button>
            {s.kind === 'web' && i === liveIndex && <TimeBar url={s.url} onSeek={onSeek} />}
            <span className="thumb__tools">
              {(s.kind === 'text' || s.kind === 'title' || s.kind === 'countdown' || s.kind === 'clock' || (s.kind === 'media' && /^(image|video)/.test(s.type))) && <button aria-label={`Edit slide ${i + 1}`} title="Edit this slide" onClick={() => onZoom(i, true)}><Icon name="pencil" size={14} /></button>}
              {s.kind === 'web' && <CopyLink url={s.url} n={i + 1} notify={notify} />}
              <button aria-label={`Expand slide ${i + 1}`} title="View large" onClick={() => onZoom(i)}><Icon name="expand" size={14} /></button>
              <button aria-label={`Remove slide ${i + 1}`} title="Remove this slide" onClick={() => onRemove(i)}><Icon name="trash" size={14} /></button>
            </span>
            <span className="thumb__label">{i + 1}{label ? ` · ${label}` : ''}</span>
          </div>
        )
      })}
      {item.kind !== 'title' && <button className="thumb thumb--add" onClick={onAdd} aria-label="Add a blank slide">
        <span className="thumb__new"><Icon name="plus" size={18} /> New slide</span>
      </button>}
    </div>
  )
}

// ---------------- Live side ----------------

function AudioPlayer({ slide, onStop }: { slide: Slide | null; onStop: () => void }) {
  const url = useMediaUrl(slide?.kind === 'audio' ? slide.mediaId : undefined)
  const [vol, setVol] = useState(1)
  const [playing, setPlaying] = useState(false)
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => { if (ref.current) ref.current.volume = vol }, [vol, url])
  useEffect(() => setPlaying(false), [url]) // a newly cued track waits, paused
  if (slide?.kind !== 'audio') return null
  return (
    <div className="audio">
      <span className="audio__name"><Icon name="volume" size={14} /> {slide.name}</span>
      {url && <audio ref={ref} src={url} loop preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />}
      <button className="btn btn--primary btn--sm audio__play" disabled={!url} onClick={() => ref.current && (ref.current.paused ? ref.current.play() : ref.current.pause())}>
        <Icon name={playing ? 'pause' : 'play'} size={14} /> {playing ? 'Pause' : 'Play'}
      </button>
      <Seg label="Volume" value={vol} onChange={setVol} options={[{ value: 0.3, label: 'Low' }, { value: 0.65, label: 'Med' }, { value: 1, label: 'Full' }]} />
      <button className="btn btn--ghost btn--sm" onClick={onStop}>Stop</button>
    </div>
  )
}

const TEMPLATES = { screen: ['Parent of child #__, please come to the nursery', 'A car with its lights on is in the lot', 'Please silence your phones'], stage: ['Wrap up in 5 minutes', 'One more song', 'Go to the chorus'] }

function Messages({ alert, setAlert, alertStyle, setAlertStyle, alertPlace, setAlertPlace, alertSize, setAlertSize, stageMsg, setStageMsg }: {
  alert: string; setAlert: (a: string) => void; alertStyle: Live['alertStyle']; setAlertStyle: (s: Live['alertStyle']) => void
  alertPlace: NonNullable<Live['alertPlace']>; setAlertPlace: (p: NonNullable<Live['alertPlace']>) => void
  alertSize: NonNullable<Live['alertSize']>; setAlertSize: (s: NonNullable<Live['alertSize']>) => void
  stageMsg: string; setStageMsg: (s: string) => void
}) {
  const tabs = useBubble<HTMLDivElement>()
  const [to, setTo] = useState<'screen' | 'stage'>('screen')
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useSaved('quickMessages', TEMPLATES)
  const input = useRef<HTMLInputElement>(null)
  const send = (t: string) => (to === 'screen' ? setAlert(t) : setStageMsg(t))
  const showing = to === 'screen' ? alert : stageMsg
  const list = saved[to]
  const t = text.trim()
  const edit = () => { setText(showing); setEditing(true); requestAnimationFrame(() => input.current?.select()) }
  return (
    <section className="msg" aria-label="Messages">
      <header className="msg__head">
        <h3><Icon name="message" size={14} /> Message</h3>
        <div ref={tabs} className="msg__tabs has-pill" role="tablist" aria-label="Send to">
          {(['screen', 'stage'] as const).map(x => (
            <button key={x} role="tab" aria-selected={to === x} className={to === x ? 'is-on' : ''} onClick={() => { setTo(x); setEditing(false); setText('') }}>
              {x === 'screen' ? 'Everyone' : 'Stage only'}{(x === 'screen' ? alert : stageMsg) && <span className="dot-live" aria-label="showing" />}
            </button>
          ))}
          <i className="bubble" aria-hidden="true" />
        </div>
      </header>

      {showing && !editing ? (
        <div className="msg__live">
          <span className="msg__live-tag">On {to === 'screen' ? 'screen' : 'stage'}</span>
          <p title={showing}>{showing}</p>
          <button className="btn btn--ghost btn--sm" onClick={edit}>Edit</button>
          <button className="btn btn--ghost btn--sm" onClick={() => send('')}>Hide</button>
        </div>
      ) : (
        <form className="msg__compose" onSubmit={e => { e.preventDefault(); if (t) { send(t); setText(''); setEditing(false) } }}>
          <input ref={input} className="field" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Escape' && editing) { setEditing(false); setText('') } }}
            placeholder={to === 'screen' ? 'Type a message' : 'Type a note for the band and speaker'} aria-label={editing ? 'Edit the message on screen' : 'Message'} />
          <button type="button" className="btn btn--ghost btn--icon msg__save" disabled={!t || list.includes(t)} onClick={() => setSaved({ ...saved, [to]: [t, ...list] })} aria-label="Save to quick messages" title="Save to quick messages"><Icon name="plus" size={14} /></button>
          <button className="btn btn--primary msg__send" disabled={!t} aria-label={editing ? 'Update message' : 'Show message'}>{editing ? 'Update' : <Icon name="send" size={14} />}</button>
        </form>
      )}

      {!!list.length && (
        <ul className="msg__saved" aria-label="Quick messages">
          {list.map(m => (
            <li key={m}>
              {/* One click puts a saved message on screen; messages with a blank (__) open for typing instead. */}
              <button className="msg__chip" title={m} onClick={() => { if (m.includes('__')) { setText(m); setEditing(!!showing); requestAnimationFrame(() => input.current?.focus()) } else { send(m); setEditing(false); setText('') } }}>{m}</button>
              <button className="msg__chip-x" onClick={() => setSaved({ ...saved, [to]: list.filter(x => x !== m) })} aria-label={`Remove quick message: ${m}`}><Icon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      )}

      {to === 'screen' && (
        <footer className="msg__foot">
          <Seg label="Message style" value={alertStyle} onChange={setAlertStyle} options={[{ value: 'banner', label: 'Banner' }, { value: 'scroll', label: 'Scrolling' }]} />
          <Seg label="Message position" value={alertPlace} onChange={setAlertPlace} options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }]} />
          <Seg label="Message size" value={alertSize} onChange={setAlertSize} options={[{ value: 's', label: 'S' }, { value: 'm', label: 'M' }, { value: 'l', label: 'L' }]} />
        </footer>
      )}
    </section>
  )
}

/** Says what's about to happen when a countdown ends, with a way to stop it. */
function AutoNext({ slide, startedAt, next, onStay }: { slide: Extract<Slide, { kind: 'countdown' }>; startedAt: number; next: string; onStay: () => void }) {
  const now = useNow(true, 250)
  const left = countdownLeft(slide, startedAt, now)
  return (
    <div className={`autonext ${left <= 10_000 ? 'is-soon' : ''}`} role="status">
      <Icon name="arrowRight" size={14} />
      <span>Goes to {next} in <b>{mmss(Math.max(0, left))}</b></span>
      <button className="btn btn--ghost btn--sm" onClick={onStay}>Stay here</button>
    </div>
  )
}

function OnAir({ since }: { since?: number }) {
  const now = useNow()
  return <span className="pill pill--live"><span className="dot-live" /> On air {since ? mmss(now - since) : ''}</span>
}

/** "Service 12/27/2026", or "Service 12/27/2026 (2)" when that name is taken, so two services never look the same in the menu. */
/** Names the app made up ("Service 12/27/2026", "Program 12/27/2026 (2)") rather than ones people typed. */
const isDefaultName = (n: string) => /^(Service|Program) \d|^Sunday (Service|Program)$/.test(n)
// Older copies named new ones "Service <date>"; the list calls them programs now.
const programName = (n: string) => n.replace(/^Service (?=\d)/, 'Program ').replace(/^Sunday Service$/, 'Sunday Program')

function uniqueName(base: string, all: Schedule[]) {
  let name = base, n = 2
  while (all.some(s => s.name === name)) name = `${base} (${n++})`
  return name
}

/** What can be read on a slide: its text, or the words printed on an imported page. */
const slideWords = (s: Slide) => (s.kind === 'media' ? s.words ?? s.text ?? '' : s.kind === 'text' || s.kind === 'title' ? s.text : '')

/** Which slide of a scripture item holds this verse ("Ephesians 2:7" in a chapter of single or grouped verses), or -1. */
function verseSlide(item: ServiceItem, book: string, ch: number, v: number) {
  return item.slides.findIndex(s => {
    const m = s.kind === 'text' && s.label ? /^(.+?) (\d+):(\d+)(?:–(\d+))?/.exec(s.label) : null
    return !!m && m[1] === book && +m[2] === ch && v >= +m[3] && v <= +(m[4] ?? m[3])
  })
}
