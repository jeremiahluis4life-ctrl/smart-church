import { Icon } from './icons'
import { AnimatedText, Background as MotionBg, FxText } from './motion'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { tell, videoLink } from './video'
import { isScriptureLabel, STRIP, stripParts, TITLE_BG, type Background, type LogoPosition, type Slide, type Strip, type Theme, type Transition } from './data'
import { type Held, mmss, setFbClicked, setSubtitles, useNeedsClick, useCamera, useMediaUrl, useNow, type Corner, type Live, type Mode } from './store'

type Props = {
  slide: Slide | null
  /** The camera or video the words go over. */
  under?: Slide
  part?: number
  strip?: Strip
  theme: Theme
  bg?: Background
  mode?: Mode
  alert?: string
  alertStyle?: Live['alertStyle']
  alertPlace?: Live['alertPlace']
  alertSize?: Live['alertSize']
  startedAt?: number
  /** When the live background went up. */
  bgSince?: number
  transition?: Transition
  video?: Live['video']
  logoId?: string
  logoPosition?: LogoPosition
  logoSize?: number
  videoControls?: boolean
  /** The video waiting in Preview: loaded behind the live slide, silent and unseen, so it is already running when it goes live. */
  ahead?: string
  held?: Held
  /** A small screen that plays its video (Preview); other thumbnails show a still. */
  plays?: boolean
  churchName?: string
  small?: boolean
  corner?: Corner | null
  /** Preview: clicking the video there puts it live. */
  onTake?: () => void
}

/** One slide as the congregation sees it. Used for the projector, the monitors and every thumbnail. */
export function Screen({ slide, under, part = 0, strip = STRIP, theme, bg, mode = 'normal', alert, alertStyle = 'banner', alertPlace = 'bottom', alertSize = 'm', startedAt, bgSince, transition = 'fade', video, logoId, logoPosition = 'top-right', logoSize = 100, videoControls = false, churchName = 'SMΛT Church', small, corner, ahead, held, plays, onTake }: Props) {
  const clockish = slide?.kind === 'countdown' || slide?.kind === 'clock'
  const now = useNow(clockish, 250) // thumbnails too, or Preview shows the time the slide appeared; often, so every screen changes digit together
  // A corner logo is a watermark over the slide; only the large centre logo replaces it.
  const fullLogo = mode === 'logo' && logoPosition === 'center'
  const hideText = mode !== 'normal' && !(mode === 'logo' && !fullLogo)
  const logoUrl = useMediaUrl(mode === 'logo' ? logoId : undefined)
  const title = slide?.kind === 'title' ? slide : null
  const pic = under ?? slide // what fills the screen
  const over = !!under && slide?.kind === 'text', parts = over ? stripParts(slide.text, strip) : []
  const cite = slide?.kind === 'text' ? (slide.cite || (isScriptureLabel(slide.label) ? slide.label : over ? slide.footer : '')) : ''
  // A title keeps one element while its words are edited (no replay per keystroke) and gets a new one on every take.
  const textKey = title ? 't' + startedAt : slide?.kind === 'text' || slide?.kind === 'media' ? (slide.text ?? slide.kind) + (theme.fx ?? '') + (theme.fxLoop ? 'l' : '') + (over ? `|over${part}|${strip.size}` : '') : slide && slide.kind + (theme.fx ?? '')
  const titleBg = title && (bg ?? TITLE_BG[title.preset])
  // A lower-third title sits at the bottom, so a message banner moves up out of its way.
  const place = title?.layout === 'lower' || (over && strip.place === 'bottom') ? 'top' : over ? 'bottom' : alertPlace

  const words = (text: string) => (theme.fx && text ? <FxText text={text} fxId={theme.fx} loop={!!theme.fxLoop} /> : text) // the style's text effect, on whatever the slide says
  const textRef = useFitText(title ? `${textKey}|${title.text}` : textKey, theme, !!title || over)
  // Every copy of a live slide (Live, Preview, expanded, projector) plays its text effect from the moment it went live, so they move together.
  const box = useRef<HTMLDivElement>(null)
  const inStep = (el: Element | null | undefined, since?: number) => {
    const age = since ? Date.now() - since : 0
    if (age > 0) for (const a of el?.getAnimations({ subtree: true }) ?? []) if (a instanceof CSSAnimation && a.playState !== 'paused') a.startTime = performance.now() - age // age 0 or less: not live, just play it, never hold the words back
  }
  const bgKey = `${title?.preset}${title?.bgfx}${JSON.stringify(bg ?? theme.bg)}${mode === 'black'}`
  const moving = () => box.current?.querySelectorAll(':scope > .bg, :scope > .ms-bg').forEach(e => inStep(e, bgSince))
  useLayoutEffect(() => inStep(textRef.current, startedAt), [startedAt])
  useLayoutEffect(moving, [bgSince, bgKey])
  useEffect(() => { // a window that was hidden or minimised had its animations paused
    const back = () => { if (!document.hidden) requestAnimationFrame(() => { inStep(textRef.current, startedAt); moving() }) }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  })
  return (
    <div ref={box} className={`screen tr-${transition} ${small ? 'screen--small' : ''} ${title ? 'screen--title' : ''}`} style={{ color: theme.color }}>
      {/* Clear keeps the background behind words, but a video or picture was covering it: uncovering it would look as if Clear had not worked. */}
      {under ? mode !== 'black' && mode !== 'clear' && <BgLayer key="under" bg={{ type: 'css', value: '#000' }} /> : mode !== 'black' && title?.bgfx && !bg ? <MotionBg key={title.bgfx} bgId={title.bgfx} /> : mode !== 'black' && !(mode === 'clear' && ['web', 'media', 'camera'].includes(slide?.kind ?? '')) && <BgLayer key={title?.preset} bg={titleBg || (bg ?? theme.bg)} dim={title && bg ? Math.max(theme.dim, 0.45) : theme.dim} blur={theme.blur} small={small} since={bgSince} />}
      {/* An uploaded video waiting behind a camera stays open, paused: opening it again takes seconds. One array, so it keeps its element when it changes place. */}
      {[
        mode !== 'black' && mode !== 'clear' && !fullLogo && pic && <SlideMedia key={pic.kind === 'media' && pic.type.startsWith('video') ? pic.mediaId : 'other'} slide={pic} small={small} video={video} at={small ? held?.at : undefined} />,
        !small && video && held?.mediaId && !(pic?.kind === 'media' && pic.mediaId === held.mediaId) && <SlideMedia key={held.mediaId} slide={{ kind: 'media', mediaId: held.mediaId, name: '', type: 'video/' }} video={{ ...video, playing: false, from: 0, at: held.at }} hidden />,
      ]}
      {/* One player per link, kept while Black or Logo covers it and when it goes from waiting to live: starting it again would bring its advert back. Sorted, because moving an iframe reloads it. */}
      {[...new Set([pic?.kind === 'web' ? pic.url : '', ahead ?? '', held?.url ?? ''])].filter(Boolean).sort().map(u => {
        const on = pic?.kind === 'web' && pic.url === u, hidden = !on || mode === 'black' || mode === 'clear' || fullLogo
        if (hidden && !videoLink(u)?.remote) return null
        return <WebFrame key={u} url={u} name={pic?.kind === 'web' && on ? pic.name : 'Video'} small={small} still={small && !plays} hidden={hidden} waiting={!on && u !== held?.url} heldAt={u === held?.url ? held.at / 1000 : 0} video={video} controls={videoControls} onTake={onTake} />
      })}

      <div key={textKey} ref={textRef} className={`screen__text ${title ? `is-title tp-${title.preset} lay-${title.layout} has-shadow` : over ? `is-over over--${strip.tone} over--${strip.place} over--${strip.align} font-${theme.font}` : `pos-${theme.position} font-${theme.font} size-${theme.size} ${theme.shadow ? 'has-shadow' : ''} ${theme.outline ? 'has-outline' : ''} ${theme.textSize ? 'has-fs' : ''}`} ${hideText ? 'is-hidden' : ''}`}
        style={title ? titleStyle(title) : over ? { '--ts': strip.size / 100 } as CSSProperties : { textAlign: theme.align, alignItems: theme.align === 'left' ? 'flex-start' : 'center', ...(theme.textSize ? { '--fs': `${theme.textSize}cqw`, '--cs': theme.textSize / 4.6 } : {}) } as CSSProperties}>
        {title && (title.fx ? <AnimatedText text={title.text.trim()} fxId={title.fx} size={(title.layout === 'lower' ? 4.6 : 8) * (title.scale ?? 1)} loop={!!title.loop} /> : <TitleText slide={title} />)}
        {slide?.kind === 'media' && slide.text && <p>{words(slide.text)}</p>}
        {slide?.kind === 'text' && (
          <>
            <p>{words(over ? parts[Math.min(part, parts.length - 1)] : slide.text)}</p>
            {(cite || parts.length > 1) && <cite>{[cite, parts.length > 1 && `${Math.min(part, parts.length - 1) + 1}/${parts.length}`].filter(Boolean).join(' · ')}</cite>}
          </>
        )}
        {slide?.kind === 'countdown' && (
          <>
            <span className="screen__sub">{words(slide.label)}</span>
            <strong className="screen__count">{words(mmss(countdownLeft(slide, startedAt ?? now, now)))}</strong>
          </>
        )}
        {slide?.kind === 'clock' && (
          <>
            {slide.label && <span className="screen__sub">{words(slide.label)}</span>}
            <strong className="screen__count">{words(new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</strong>
          </>
        )}
      </div>

      {slide?.kind === 'text' && slide.footer && !over && !hideText && !isScriptureLabel(slide.label) && /* Bible licence notices hidden by request; song credits still show */ <div className="screen__footer">{slide.footer}</div>}

      {mode === 'black' && <div className="screen__black" />}
      {mode === 'logo' && (
        <div className={`screen__logo logo--${logoPosition}`} style={{ '--ls': logoSize / 100 } as CSSProperties}>{logoUrl ? <img src={logoUrl} alt={churchName} /> : <><Mark /> {churchName}</>}</div>
      )}
      {corner && mode === 'normal' && <CornerTimer corner={corner} />}
      {alert && mode !== 'black' && (
        <div className={`screen__alert alert--${alertStyle} alert--${place} alert--${alertSize}`}>{alertStyle === 'scroll' ? <span>{alert}</span> : alert}</div>
      )}
    </div>
  )
}

function CornerTimer({ corner }: { corner: Corner }) {
  const now = useNow()
  const s = corner.slide
  // A finished countdown leaves the screen at 0:00 instead of sitting there.
  if (s.kind === 'countdown' && countdownLeft(s, corner.startedAt, now) <= 0) return null
  return (
    <div className={`screen__corner corner--${corner.place} corner--${corner.size}`} role="timer">
      {s.kind === 'countdown' ? <>{s.label && <span>{s.label}</span>}<strong>{mmss(countdownLeft(s, corner.startedAt, now))}</strong></> : <>{s.label && <span>{s.label}</span>}<strong>{new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</strong></>}
    </div>
  )
}

/** A title's own colour, size and (full screen) position. */
function titleStyle(t: Extract<Slide, { kind: 'title' }>): CSSProperties {
  const [row, col] = (t.layout === 'full' && t.place ? t.place : 'middle-center').split('-')
  const end = (v: string) => (v === 'top' || v === 'left' ? 'flex-start' : v === 'middle' || v === 'center' ? 'center' : 'flex-end')
  return { '--tc': t.color ?? '#fff', '--ts': t.scale ?? 1, ...(t.layout === 'full' ? { justifyContent: end(row), alignItems: end(col), textAlign: col as CSSProperties['textAlign'] } : {}) } as CSSProperties
}

/** The words of a title; the look comes from the tp- class on the element around it. Celebration brings its words in one by one. */
export function TitleText({ slide }: { slide: Extract<Slide, { kind: 'title' }> }) {
  const text = slide.text.trim()
  if (!text) return null
  return <p>{slide.preset === 'celebrate' ? text.split(/\s+/).map((w, i) => <Fragment key={i}>{i > 0 && ' '}<span className="w" style={{ '--i': Math.min(i, 5) } as CSSProperties}>{w}</span></Fragment>) : text}</p>
}

export function countdownLeft(slide: Extract<Slide, { kind: 'countdown' }>, startedAt: number, now: number) {
  if (slide.until) {
    const [h, m] = slide.until.split(':').map(Number)
    // Counts to the next time the clock shows h:mm after the timer started, so a time already past today means tomorrow.
    const target = new Date(startedAt)
    target.setHours(h, m, 0, 0)
    if (target.getTime() <= startedAt) target.setDate(target.getDate() + 1)
    return target.getTime() - now
  }
  return (slide.seconds ?? (slide.minutes ?? 5) * 60) * 1000 - (now - startedAt)
}

export function BgLayer({ bg, dim = 0, blur = 0, small, since }: { bg: Background; dim?: number; blur?: number; small?: boolean; since?: number }) {
  const url = useMediaUrl(bg.type === 'media' ? bg.mediaId : undefined)
  const late = useMemo(() => joins(since && Date.now() - since), [url]) // eslint-disable-line react-hooks/exhaustive-deps
  const filter = blur ? `blur(${blur * 0.08}cqw)` : undefined
  return (
    <div className="bg" aria-hidden="true">
      {bg.type === 'css' && <div className="bg__fill" style={{ background: bg.value, filter }} />}
      {bg.type === 'motion' && <Motion id={bg.id} paused={small} />}
      {bg.type === 'fx' && <div className={`bg__fill ${small ? 'is-paused' : ''}`}><MotionBg bgId={bg.id} /></div>}
      {bg.type === 'media' && url && (bg.mediaType.startsWith('video')
        ? <video className="bg__fill bg__fit" src={url} autoPlay={!small} muted loop playsInline style={{ filter }} onLoadedMetadata={small || !since || !late ? undefined : e => seekTo(e.currentTarget, () => Date.now() - since)} />
        : <>
          {/* The whole picture shows; a soft blurred copy fills any space around it instead of cropping. */}
          <img className="bg__fill bg__backdrop" src={url} alt="" />
          <img className="bg__fill bg__fit" src={url} alt="" style={{ filter }} />
        </>)}
      {bg.type === 'camera' && (small ? <div className="bg__fill bg__cam">Camera</div> : <CameraVideo deviceId={bg.deviceId} style={{ filter }} />)}
      {Math.max(dim, bg.type === 'media' ? bg.dim ?? 0 : 0) > 0 && <div className="bg__fill" style={{ background: `rgb(0 0 0 / ${Math.max(dim, bg.type === 'media' ? bg.dim ?? 0 : 0)})` }} />}
    </div>
  )
}

export function Motion({ id, paused }: { id: string; paused?: boolean }) {
  return (
    <div className={`motion motion--${id} ${paused ? 'is-paused' : ''}`}>
      <span /><span /><span />
    </div>
  )
}

/** Put a video where the live one is. Finding the place takes a moment while the live one plays on, so it looks again and aims that much further ahead. */
const seekTo = (v: HTMLVideoElement | null, ms: () => number | undefined, slack = 0.3, lead = 0, tries = 4) => {
  const at = ms()
  if (!v?.isConnected || at === undefined || at < 0 || v.readyState < 1) return
  const len = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Infinity, off = (at / 1000) % len - v.currentTime
  if (Math.abs(off) <= slack || !tries) return
  const ahead = tries < 4 ? lead + off : 0
  v.addEventListener('seeked', () => setTimeout(seekTo, 400, v, ms, slack, ahead, tries - 1), { once: true })
  v.currentTime = Math.max(0, (at / 1000 + ahead) % len)
}
/** Already playing elsewhere when this copy appeared (a projector opened late, the expanded view)? A video just taken live plays from its start instead, however long it needs to load. */
const joins = (ms?: number) => (ms ?? 0) > 1000
const videoMs = (v?: Live['video']) => (v?.from === undefined ? undefined : v.playing ? Date.now() - v.from : v.at ?? 0)
/** The place to come back to when this video leaves the screen, or nothing: not a video, or it had ended. */
export function hold(slide: Slide | null | undefined, video: Live['video']): Held | undefined {
  if (slide?.kind === 'media' && slide.type.startsWith('video')) return { mediaId: slide.mediaId, at: videoMs(video) ?? 0 }
  if (slide?.kind !== 'web' || !videoLink(slide.url)?.remote) return
  let y: { url: string; at: number; of?: number } | null = null
  try { y = JSON.parse(localStorage.getItem(YT) ?? 'null') } catch { /* nothing saved */ }
  if (y?.url !== slide.url) return { url: slide.url, at: 0 } // a stream, which has no place
  return y.of && y.of - y.at < 1.5 ? undefined : { url: slide.url, at: y.at * 1000 }
}
/** Where the live YouTube or Facebook video is. Its player reports it a few times a second; kept in storage so a projector opened late, or a reload, joins there too. */
const YT = 'sc1:youtube'
const LEAD = 'sc-lead' // where the Facebook video that carries the sound is
const youtubeAt = (url: string) => {
  try { const y = JSON.parse(localStorage.getItem(YT) ?? 'null'); if (y?.url === url && Date.now() - y.when < 5000) return Math.floor(y.at + (Date.now() - y.when) / 1000) } catch { /* nothing saved */ }
  return 0
}

function SlideMedia({ slide, small, video, hidden, at }: { /** A small picture of a waiting video shows this place (ms), not its first picture. */ at?: number; slide: Slide; small?: boolean; video?: Live['video']; hidden?: boolean }) {
  const url = useMediaUrl(slide.kind === 'media' ? slide.mediaId : undefined)
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v || small || !video) return
    v.muted = video.muted
    if (!video.playing) return v.pause()
    const sound = () => { v.muted = video.muted }
    // Browsers refuse sound in a window nobody has clicked yet (a reloaded projector). Keep the picture going, silently, until someone does.
    v.play().catch(e => { if (e.name !== 'NotAllowedError') return; v.muted = true; v.play().catch(() => {}); addEventListener('pointerdown', sound, { once: true }) })
    return () => removeEventListener('pointerdown', sound)
  }, [video?.playing, video?.muted, small, !video, url]) // not `video` itself: a resend every 4 s would replay it
  useEffect(() => { const v = ref.current; if (small && v && (at || v.currentTime)) v.currentTime = (at ?? 0) / 1000 % (v.duration || Infinity) }, [small, at, url])
  const now = useRef(video)
  now.current = video
  const late = useMemo(() => joins(videoMs(video)), [url]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!small) seekTo(ref.current, () => videoMs(now.current), video?.playing ? 0.4 : 0.05) }, [video?.token, video?.from, video?.at, video?.playing, small]) // Restart, Pause, Play

  if (slide.kind === 'media' && url)
    return slide.type.startsWith('video')
      ? <video ref={ref} key={url} className="screen__media" style={hidden ? { visibility: 'hidden' } : undefined} src={url} autoPlay={!small && video?.playing !== false} muted={small || video?.muted} loop playsInline preload={small ? 'metadata' : 'auto'} onLoadedMetadata={small || !late ? undefined : e => seekTo(e.currentTarget, () => videoMs(now.current))} />
      : <img className="screen__media" src={url} alt="" />
  if (slide.kind === 'camera') return <CameraVideo deviceId={slide.deviceId} name={slide.name} className="screen__media" /> // thumbnails show the feed too, so you can check the shot before going live
  return null
}

/** How long a player may stand still before it is started again: 20 s, or longer while YouTube says it hasn't begun, which is also what an advert looks like. */
const STUCK = 20_000, NOT_BEGUN = 45_000, GAVE_UP = 4000
/** YouTube's codes for a video that will never play here: removed, private, or not allowed outside YouTube. */
const REFUSED = [2, 100, 101, 150]
/** YouTube lays its title, a pause button and "More videos" over the video for 3.1 s after every start, resume and jump, whatever it is asked. The video's own picture covers them until they are gone. */
const TITLES = 3400

/** A web page or video link. Videos follow the Live panel's Play / Pause / Restart / Mute, and start again by themselves when the internet drops them. */
function WebFrame({ url, name, small, still, hidden, waiting, heldAt = 0, video, controls, onTake }: { onTake?: () => void; url: string; name: string; small?: boolean; still?: boolean; hidden?: boolean; waiting?: boolean; heldAt?: number; video?: Live['video']; controls?: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const mirror = !!small && !still && !!video // the live slide in the list: plays along, silently
  const wants = (small && !mirror) || !video || video.playing
  const link = useMemo(() => videoLink(url, { controls: controls && !small }), [url, controls, small])
  const site = link?.site, yt = site === 'YouTube'
  const preview = !still && !video // Preview, or a slide opened large before it is live: the only places a video can be clicked
  const [from] = useState(() => (still ? 0 : heldAt || (video ? youtubeAt(url) : 0))) // opened while it was held: load it at that place
  const place = useRef(heldAt)
  if (heldAt) place.current = heldAt // kept after it is back on: a copy that never played yet still has to find it
  const [again, setAgain] = useState(0) // each time it had to be started again
  const [ready, setReady] = useState(!yt && !mirror)
  const needsClick = useNeedsClick(url)
  const quiet = small || hidden || !video || video.muted || needsClick
  const [refused, setRefused] = useState(false)
  const [over, setOver] = useState(false), [noPicture, setNoPicture] = useState(false)
  const s = useRef({ at: 0, state: undefined as number | undefined, live: false, moved: Date.now(), again: 0, clean: 0, dead: false, joined: !from, hush: true, loud: 0, off: 0, jumped: 0, of: 0, fast: false, bigTill: 0, asked: false, told: false, has: false, to: 0, toWhen: 0, ended: false, stop: 0 }).current
  const say = useCallback((what: Parameters<typeof tell>[2], at?: number) => site && tell(ref.current?.contentWindow, site, what, at), [site])
  // Only sites that can't be told to be quiet get it in their address, because a changed address reloads the player.
  const src = useMemo(() => {
    if (!link) return url
    const at = Math.floor(again ? s.at : from)
    if (site === 'Facebook') return link.src + (preview ? '&show=1' : '') // its messages show in Preview only
    return link.remote ? link.src + (yt && at && !s.live ? `&start=${at}` : '') : videoLink(url, { muted: quiet })!.src
  }, [link, url, again, from, yt, s, site, preview, link?.remote ? null : quiet])

  const cover = useCallback(() => { if (yt) { s.fast = false; s.clean = 0; setReady(false) } }, [yt, s])
  // After a pause or a jump nobody should wait behind a cover: YouTube's marks have a fixed size, so for those seconds its player is made larger and shrunk, which leaves them tiny.
  const [big, setBig] = useState(1)
  const shrink = useCallback(() => {
    if (!yt) return
    s.fast = true; s.bigTill = 0
    setBig(b => (b > 1 ? b : Math.max(1, Math.min(4, 1440 / (ref.current?.clientHeight || 1440))))) // shortcut: 1440 lines at most, more would fetch a much heavier video
  }, [yt, s])
  const follow = useCallback(() => {
    const held = waiting && !s.live && s.state === 1 // a video, not a stream: wait at its beginning
    if (held) { say('seek', 0); say('pause') }
    else if (!(waiting && !s.live && s.state === 2)) {
      const play = wants && !s.ended && !(hidden && !waiting && !s.live)
      if (yt && !waiting && (s.state === 2 || (s.state === 1 && !play))) shrink()
      if (s.state !== 0) say(play ? 'play' : 'pause') // finished: playing it again would start it over
    }
    const hush = quiet || (yt && s.live && !ready)
    if (!hush && s.hush) s.loud = Date.now()
    s.hush = hush
    say(hush ? 'mute' : 'unMute') // a stream stays silent until its picture is up; a recording must not lose its first words
  }, [say, wants, quiet, hidden, waiting, s, yt, ready, shrink])
  useEffect(follow, [follow])
  const token = video?.token, first = useRef(token)
  useEffect(() => { if (first.current !== token) { first.current = token; shrink(); const was = s.ended; s.ended = false; say('seek', s.live ? 1e10 : 0); if (was) now.current.follow() } }, [token, say, s, shrink]) // Restart; a live stream jumps to now
  const late = useCallback((at: number) => Date.now() - s.toWhen < 8000 && Math.abs(at - s.to) > 12, [s]) // just after a jump a player can still tell its old place
  const sought = video?.seek, lastSeek = useRef(sought?.n)
  useEffect(() => { if (sought && lastSeek.current !== sought.n) { lastSeek.current = sought.n; shrink(); s.jumped = s.toWhen = Date.now(); s.to = sought.to; const was = s.ended; s.ended = false; say('seek', sought.to); if (was) now.current.follow() } }, [sought, say, s, shrink]) // dragged on the time bar
  const along = useCallback((at: number) => { // the copy in the list keeps near the live one
    const gap = youtubeAt(url) - at
    if (Math.abs(gap) > 2.5 && gap + at > 0 && now.current.wants && Date.now() - s.jumped > 8000) { s.jumped = Date.now(); shrink(); say('seek', at + gap + 1) }
  }, [url, s, shrink, say])

  const waited = useRef(waiting)
  useEffect(() => { if (waited.current && !waiting && !yt) say('seek', 0); waited.current = waiting }, [waiting, yt, say]) // it ran on, unseen, while it waited (YouTube's waits at its beginning; Facebook ignores this for a stream)

  const subtitles = !!video?.subtitles
  const titles = useCallback(() => { // said again at every start: YouTube puts subtitles on a video that starts silent
    if (site === 'Facebook') ref.current?.contentWindow?.postMessage({ sc: 'titles', at: subtitles ? 1 : 0 }, location.origin)
    if (!yt) return
    ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: subtitles ? 'loadModule' : 'unloadModule', args: ['captions'] }), '*')
  }, [yt, site, subtitles])
  useEffect(titles, [titles])

  const joinAt = () => { const at = youtubeAt(url); return now.current.heldAt || (at ? at + 1 : place.current) } // the live copy plays on: a second for the jump
  const now = useRef({ heldAt, follow, wants, waiting, hidden, titles, onTake, quiet, subtitles }); now.current = { heldAt, follow, wants, waiting, hidden, titles, onTake, quiet, subtitles }
  useEffect(() => {
    if (!yt || still) return
    s.moved = Date.now(); s.state = undefined
    const keep = !small && !!video
    const hear = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== 'string') return
      let d: { event?: string; info?: { currentTime?: number; duration?: number; playerState?: number; videoData?: { isLive?: boolean } } | number }
      try { d = JSON.parse(e.data) } catch { return }
      if (d.event === 'onError') { if (REFUSED.includes(Number(d.info))) setRefused(true); return }
      const told = (d.info as { captions?: { track?: { languageCode?: string }; tracklist?: unknown[] } } | undefined)?.captions, tracks = told?.tracklist
      if (tracks) { // having told, it also shows them: put them away again unless they are wanted
        if (keep && !s.has) setSubtitles(url, s.has = tracks.length > 0 || !!told?.track?.languageCode) // automatic subtitles are not in the list, only named as the one in use
        if (!s.told || !now.current.subtitles) now.current.titles()
        s.told = true
      }
      const i = typeof d.info === 'object' && d.info ? d.info : {}
      if (i.duration) s.of = i.duration
      if (i.videoData) s.live = !!i.videoData.isLive
      if (typeof i.currentTime === 'number' && i.currentTime !== s.at) {
        const step = i.currentTime - s.at
        s.at = i.currentTime
        clearTimeout(s.stop)
        const left = s.of - s.at
        if (s.state === 1 && !s.live && s.of && left < 2) s.stop = window.setTimeout(() => { if (s.state === 1) { s.ended = true; say('pause') } }, Math.max(0, left - 0.4) * 1000) // stay on the last picture: past the end YouTube puts up other videos
        if (s.state === 1 && step > 0 && step < 5) { // really playing. It also says so, with one big jump in time, when no picture has arrived
          s.moved = Date.now(); s.again = 0; s.clean ||= s.moved + (s.fast ? 0 : TITLES)
          if (s.fast) { s.bigTill ||= s.moved + 6000; if (s.moved > s.bigTill) { s.fast = false; setBig(1) } }
          if (s.moved >= s.clean) setReady(true)
        }
      }
      if (typeof i.playerState === 'number' && i.playerState !== s.state) {
        if (i.playerState === 2 && now.current.wants && !s.hush && Date.now() - s.loud < 2500) dispatchEvent(new Event('sc-refused')) // sound was refused, which stops the video: go on silently
        s.dead = i.playerState === -1 && s.state === 3 // it stalled, gave up and emptied itself; it never tries again
        s.state = i.playerState
        if (s.state === 0) s.at = s.of || s.at
        if (s.state === 1 && !s.joined) { s.joined = true; const at = s.live ? 0 : joinAt(); if (at) { cover(); say('seek', at) } } // it fell behind while it loaded
        if (s.state === 1) { setOver(false); now.current.follow(); now.current.titles() }
        if (s.state === 1 && keep && !s.asked && !s.told) { s.asked = true; ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'loadModule', args: ['captions'] }), '*') } // only then does it say which subtitles there are
        if (s.state === 0) { setReady(false); setOver(true) } // finished: YouTube puts up other videos
      }
      if (mirror && s.state === 1 && s.joined && !s.live) along(s.at)
      if (keep && s.joined && !now.current.waiting && !s.live && s.at && !late(s.at) && !ref.current?.closest('.lightbox')) localStorage.setItem(YT, JSON.stringify({ url, at: s.at, of: s.of, when: Date.now() }))
    }
    const restart = () => { s.clean = 0; s.dead = false; s.moved = Date.now(); s.again++; setReady(false); setAgain(n => n + 1) }
    const watch = setInterval(() => {
      const w = now.current
      if (!w.wants || s.ended || s.state === 0 || (s.state === 2 && w.waiting) || (w.hidden && !w.waiting && !s.live)) { s.moved = Date.now(); return }
      if (s.state === 2) w.follow() // paused, and not by us
      if (Date.now() - s.moved > 3000) cover() // stalled: its picture, not a frozen or black screen
      const wait = Math.min(120_000, (s.dead ? GAVE_UP : s.state === -1 ? NOT_BEGUN : STUCK) * 2 ** Math.min(s.again, 3))
      if (navigator.onLine && Date.now() - s.moved > wait) restart()
    }, 2000)
    const back = () => setTimeout(() => { if (now.current.wants && !s.ended && s.state !== 0 && s.state !== 2 && Date.now() - s.moved > 3000) restart() }, 3000)
    addEventListener('message', hear); addEventListener('online', back)
    return () => { clearInterval(watch); clearTimeout(s.stop); removeEventListener('message', hear); removeEventListener('online', back) }
  }, [yt, still, url, small, !video, mirror, s, cover, say, along])
  useEffect(() => () => { if (link && !still && !small) localStorage.removeItem(YT) }, [link, still, small])

  useEffect(() => {
    if (yt || !link || still) return // the others don't report how they are doing, so after a real drop they simply start again
    let off = 0
    const gone = () => { off = Date.now() }, back = () => { if (off && Date.now() - off > 8000) setAgain(n => n + 1); off = 0 }
    const hear = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return
      if (e.data?.sc === 'refused') setFbClicked(url, false)
      if (e.data?.sc === 'begun') setReady(true)
      if (e.data?.sc === 'at' && mirror && s.joined) along(e.data.at)
      if (e.data?.sc === 'begun' && !s.joined) { s.joined = true; const at = joinAt(); if (at) say('seek', at) } // opened late: join where the live one is, plus the second it takes to jump
      if (e.data?.sc === 'at' && s.joined && !small && video && !now.current.waiting && !late(e.data.at)) localStorage.setItem(YT, JSON.stringify({ url, at: e.data.at, of: e.data.of, when: Date.now() }))
      if (e.data?.sc === 'at' && s.joined && !small && video && !now.current.waiting) { // the sound can come from another window than the big picture: the silent one keeps to it
        if (!now.current.quiet) return localStorage.setItem(LEAD, JSON.stringify({ url, at: e.data.at, when: Date.now() }))
        const lead = JSON.parse(localStorage.getItem(LEAD) || 'null') as { url: string; at: number; when: number } | null, old = lead ? (Date.now() - lead.when) / 1000 : 9
        const gap = lead?.url === url && old < 2 ? lead.at + old - e.data.at : 0
        s.off = Math.abs(gap) > 0.8 ? s.off + 1 : 0
        if (s.off > 2 && Date.now() - s.jumped > 8000) { s.off = 0; s.jumped = Date.now(); say('seek', e.data.at + gap + 0.4) } // plus the moment a jump takes
      }
      if (e.data?.sc === 'stuck' || e.data?.sc === 'begun') setRefused(e.data.sc === 'stuck')
    }
    addEventListener('message', hear); addEventListener('offline', gone); addEventListener('online', back)
    return () => { removeEventListener('message', hear); removeEventListener('offline', gone); removeEventListener('online', back) }
  }, [yt, link, still, url, small, !video, mirror, s, say, along, late])

  useEffect(() => {
    if (site !== 'Facebook' || still || !needsClick) return
    const clicked = () => { if (document.activeElement === ref.current) { setFbClicked(url, true); now.current.onTake?.() } }
    addEventListener('blur', clicked)
    return () => removeEventListener('blur', clicked)
  }, [site, still, needsClick, url])

  if (still && link) return link.picture && !noPicture ? <img className="screen__media" src={link.picture} alt="" onError={() => setNoPicture(true)} /> : <div className="screen__media web-still">{link.site} video</div>
  const wait = (!small || mirror) && !hidden && !ready
  return (
    <>
      <iframe key={again} ref={ref} className={`screen__media ${still || (link && !preview && !controls) ? 'is-thumb' : ''} ${hidden || wait ? 'is-off' : ''} ${(hidden && !waiting) || (wait && over) ? 'is-gone' : ''}`} style={big > 1 ? { width: `${big * 100}%`, height: `${big * 100}%`, transform: `scale(${1 / big})`, transformOrigin: '0 0' } : undefined} src={src} onLoad={() => { ref.current?.contentWindow?.postMessage('{"event":"listening"}', '*'); setTimeout(() => { now.current.follow(); now.current.titles() }, 800) }} title={name} allow="autoplay; fullscreen; encrypted-media" sandbox="allow-scripts allow-same-origin allow-presentation" tabIndex={small || hidden || (link && !controls) ? -1 : undefined} aria-hidden={hidden || undefined} />
      {wait && !over && link?.picture && <img className="screen__media web-cover" src={link.picture} alt="" />}
      {link && onTake && !needsClick && <button className="web-take" onClick={onTake} aria-label="Put this video live" title="Click to go live" />}
      {link && !hidden && !refused && onTake && <span className="web-play"><i><Icon name="play" size={14} /></i></span>}
      {!yt && refused && !preview && !hidden && <span className="web-note">Facebook isn’t playing this video. It may have ended, or be private or removed.</span>}
      {wait && <span className="web-note">{refused ? 'YouTube says this video can’t play outside YouTube' : over ? 'The video has finished' : again ? 'Reconnecting to the video…' : 'Starting the video…'}</span>}
    </>
  )
}

/** How far the live video is, on its slide; drag or click it to move the live one. Streams have no end, so they get none. */
export function TimeBar({ url, onSeek }: { url: string; onSeek: (to: number) => void }) {
  useNow(true, 500)
  const [drag, setDrag] = useState<number | null>(null)
  let y: { url: string; at: number; of?: number } | null = null
  try { y = JSON.parse(localStorage.getItem(YT) ?? 'null') } catch { /* nothing saved */ }
  if (y?.url !== url || !y.of) return null
  const of = y.of, at = Math.min(of, drag ?? y.at)
  const go = (to: number) => {
    to = Math.max(0, Math.min(of - 1, to))
    localStorage.setItem(YT, JSON.stringify({ url, at: to, of, when: Date.now() })) // the bar stays where it was let go while the players jump
    onSeek(to)
  }
  const spot = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left - 10) / (r.width - 20))) * of }
  return (
    <div className={`time-bar ${drag === null ? '' : 'is-dragged'}`} role="slider" tabIndex={0} aria-label="Place in the live video" aria-valuemin={0} aria-valuemax={Math.round(of)} aria-valuenow={Math.round(at)} aria-valuetext={`${mmss(at * 1000)} of ${mmss(of * 1000)}`}
      onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(spot(e)) }} onPointerMove={e => { if (drag !== null) setDrag(spot(e)) }}
      onPointerUp={e => { if (drag !== null) { go(spot(e)); setDrag(null) } }} onPointerCancel={() => setDrag(null)}
      onKeyDown={e => { const by = { ArrowRight: 5, ArrowLeft: -5 }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); go(at + by) } }}>
      <i><b style={{ width: `${at / of * 100}%` }} /></i><span>{of - at < 1 && drag === null ? 'Ended' : mmss(at * 1000)}</span><span>{mmss(of * 1000)}</span>
    </div>
  )
}

/** Unmute for a Facebook video in a browser. Facebook takes only a click on its own player, so a small copy of it lies under the button and gets the click; that counts for the live one too. */
export function FacebookUnmute({ url }: { url: string }) {
  const ref = useRef<HTMLIFrameElement>(null), [ready, setReady] = useState(false), [early, setEarly] = useState(false)
  useEffect(() => {
    const hear = (e: MessageEvent) => { if (e.source === ref.current?.contentWindow && (e.data?.sc === 'here' || e.data?.sc === 'begun')) setReady(true) }
    const clicked = () => { if (document.activeElement === ref.current) setFbClicked(url, true) } // a click inside the player only shows as this window losing focus
    addEventListener('message', hear); addEventListener('blur', clicked)
    return () => { removeEventListener('message', hear); removeEventListener('blur', clicked) }
  }, [url])
  return <span className={`btn btn--sm btn--alert fb-unmute ${ready ? 'is-ready' : ''}`}><iframe ref={ref} src={videoLink(url)?.src} title="Unmute" allow="autoplay; encrypted-media" sandbox="allow-scripts allow-same-origin allow-presentation" /><b title={ready ? 'Click for sound' : 'Facebook is still loading'} onClick={() => setEarly(true)}>{!early ? 'Muted' : ready ? 'Tap again' : 'Wait…'}</b></span>
}

function CameraVideo({ deviceId, name, className = 'bg__fill', style }: { deviceId: string; name?: string; className?: string; style?: React.CSSProperties }) {
  const { stream } = useCamera(deviceId, name)
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <video ref={ref} className={className} style={style} autoPlay muted playsInline /> // a lost camera is plain black everywhere; CameraLost tells the operator
}

export const Mark = () => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
    <path d="M12 2v5M9.5 4.5h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M4 21V11l8-4 8 4v10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    <path d="M10 21v-4a2 2 0 0 1 4 0v4" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
)

/** Shrinks slide text (down to 40%) until every line fits the screen, so a long verse is never cut off. A size picked on the slider is the user's call and is left alone. */
function useFitText(key: unknown, theme: Theme, isTitle = false) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--fit', '1')
    if (theme.textSize && !isTitle) return // titles ignore the style's size
    const fit = () => {
      const kids = [...el.children] as HTMLElement[]
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0
      const cs = getComputedStyle(el)
      const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
      // Layout heights ignore the entrance transform; a title's box is capped by its fixed height or max-height.
      const room = isTitle ? Math.min(el.clientHeight, parseFloat(cs.maxHeight) || 1e9) - pad + 1 : el.clientHeight
      const over = () => kids.reduce((h, c) => h + c.offsetHeight, 0) + gap * (kids.length - 1) > room
      let f = 1
      el.style.setProperty('--fit', '1')
      while (over() && f > 0.4) { f -= 0.05; el.style.setProperty('--fit', String(f)) }
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [key, theme, isTitle])
  return ref
}
