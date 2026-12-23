import { AnimatedText, Background as MotionBg, FxText } from './motion'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { isScriptureLabel, TITLE_BG, youtubeEmbed, type Background, type LogoPosition, type Slide, type Theme, type Transition } from './data'
import { mmss, useCamera, useMediaUrl, useNow, type Corner, type Live, type Mode } from './store'

type Props = {
  slide: Slide | null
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
  churchName?: string
  small?: boolean
  corner?: Corner | null
}

/** One slide as the congregation sees it. Used for the projector, the monitors and every thumbnail. */
export function Screen({ slide, theme, bg, mode = 'normal', alert, alertStyle = 'banner', alertPlace = 'bottom', alertSize = 'm', startedAt, bgSince, transition = 'fade', video, logoId, logoPosition = 'top-right', logoSize = 100, videoControls = true, churchName = 'SMΛT Church', small, corner }: Props) {
  const clockish = slide?.kind === 'countdown' || slide?.kind === 'clock'
  const now = useNow(clockish, 250) // thumbnails too, or Preview shows the time the slide appeared; often, so every screen changes digit together
  // A corner logo is a watermark over the slide; only the large centre logo replaces it.
  const fullLogo = mode === 'logo' && logoPosition === 'center'
  const hideText = mode !== 'normal' && !(mode === 'logo' && !fullLogo)
  const logoUrl = useMediaUrl(mode === 'logo' ? logoId : undefined)
  const title = slide?.kind === 'title' ? slide : null
  // A title keeps one element while its words are edited (no replay per keystroke) and gets a new one on every take.
  const textKey = title ? 't' + startedAt : slide?.kind === 'text' || slide?.kind === 'media' ? (slide.text ?? slide.kind) + (theme.fx ?? '') + (theme.fxLoop ? 'l' : '') : slide && slide.kind + (theme.fx ?? '')
  const titleBg = title && (bg ?? TITLE_BG[title.preset])
  // A lower-third title sits at the bottom, so a message banner moves up out of its way.
  const place = title?.layout === 'lower' ? 'top' : alertPlace

  const words = (text: string) => (theme.fx && text ? <FxText text={text} fxId={theme.fx} loop={!!theme.fxLoop} /> : text) // the style's text effect, on whatever the slide says
  const textRef = useFitText(title ? `${textKey}|${title.text}` : textKey, theme, !!title)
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
      {mode !== 'black' && title?.bgfx && !bg ? <MotionBg key={title.bgfx} bgId={title.bgfx} /> : mode !== 'black' && <BgLayer key={title?.preset} bg={titleBg || (bg ?? theme.bg)} dim={title && bg ? Math.max(theme.dim, 0.45) : theme.dim} blur={theme.blur} small={small} since={bgSince} />}
      {mode !== 'black' && !fullLogo && slide && <SlideMedia slide={slide} small={small} video={video} videoControls={videoControls} />}

      <div key={textKey} ref={textRef} className={`screen__text ${title ? `is-title tp-${title.preset} lay-${title.layout} has-shadow` : `pos-${theme.position} font-${theme.font} size-${theme.size} ${theme.shadow ? 'has-shadow' : ''} ${theme.outline ? 'has-outline' : ''} ${theme.textSize ? 'has-fs' : ''}`} ${hideText ? 'is-hidden' : ''}`}
        style={title ? titleStyle(title) : { textAlign: theme.align, alignItems: theme.align === 'left' ? 'flex-start' : 'center', ...(theme.textSize ? { '--fs': `${theme.textSize}cqw`, '--cs': theme.textSize / 4.6 } : {}) } as CSSProperties}>
        {title && (title.fx ? <AnimatedText text={title.text.trim()} fxId={title.fx} size={(title.layout === 'lower' ? 4.6 : 8) * (title.scale ?? 1)} loop={!!title.loop} /> : <TitleText slide={title} />)}
        {slide?.kind === 'media' && slide.text && <p>{words(slide.text)}</p>}
        {slide?.kind === 'text' && (
          <>
            <p>{words(slide.text)}</p>
            {slide.cite ? <cite>{slide.cite}</cite> : isScriptureLabel(slide.label) && <cite>{slide.label}</cite>}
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

      {slide?.kind === 'text' && slide.footer && !hideText && !isScriptureLabel(slide.label) && /* Bible licence notices hidden by request; song credits still show */ <div className="screen__footer">{slide.footer}</div>}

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
/** Where the live YouTube video is. YouTube reports it a few times a second; kept in storage so a projector opened late, or a reload, joins there too. */
const YT = 'sc1:youtube'
const youtubeAt = (url: string) => {
  try { const y = JSON.parse(localStorage.getItem(YT) ?? 'null'); if (y?.url === url && Date.now() - y.when < 5000) return Math.floor(y.at + (Date.now() - y.when) / 1000) } catch { /* nothing saved */ }
  return 0
}

function SlideMedia({ slide, small, video, videoControls }: { slide: Slide; small?: boolean; video?: Live['video']; videoControls?: boolean }) {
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
  const now = useRef(video)
  now.current = video
  const late = useMemo(() => joins(videoMs(video)), [url]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!small) seekTo(ref.current, () => videoMs(now.current), video?.playing ? 0.4 : 0.05) }, [video?.token, video?.from, video?.at, video?.playing, small]) // Restart, Pause, Play

  if (slide.kind === 'media' && url)
    return slide.type.startsWith('video')
      ? <video ref={ref} key={url} className="screen__media" src={url} autoPlay={!small && video?.playing !== false} muted={small || video?.muted} loop playsInline preload={small ? 'metadata' : 'auto'} onLoadedMetadata={small || !late ? undefined : e => seekTo(e.currentTarget, () => videoMs(now.current))} />
      : <img className="screen__media" src={url} alt="" />
  if (slide.kind === 'camera') return <CameraVideo deviceId={slide.deviceId} className="screen__media" /> // thumbnails show the feed too, so you can check the shot before going live
  if (slide.kind === 'web')
    // Thumbnails play it silently too, so you can see a video or live stream before it goes live.
    return <WebFrame url={slide.url} name={slide.name} small={small} video={video} controls={videoControls} />
  return null
}

/** A web page or YouTube video. YouTube follows the Live panel's Play / Pause / Restart / Mute. */
function WebFrame({ url, name, small, video, controls }: { url: string; name: string; small?: boolean; video?: Live['video']; controls?: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [from] = useState(() => (!small && video ? youtubeAt(url) : 0))
  const embed = youtubeEmbed(url, { muted: small || video?.muted, controls: controls && !small }), src = from && embed !== url ? `${embed}&start=${from}` : embed
  useEffect(() => {
    if (small || !video) return
    const hear = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || ref.current?.closest('.lightbox') || typeof e.data !== 'string') return
      try { const at = JSON.parse(e.data).info?.currentTime; if (typeof at === 'number') localStorage.setItem(YT, JSON.stringify({ url, at, when: Date.now() })) } catch { /* not from YouTube */ }
    }
    const frame = ref.current
    addEventListener('message', hear)
    return () => { removeEventListener('message', hear); if (!frame?.closest('.lightbox')) localStorage.removeItem(YT) }
  }, [url, small, !video])
  const send = useCallback(() => {
    const yt = (func: string, args: unknown[] = []) => ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
    if (small || !video) return
    yt(video.playing ? 'playVideo' : 'pauseVideo')
    yt(video.muted ? 'mute' : 'unMute')
  }, [small, video])
  const token = video?.token
  useEffect(() => { if (token) ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }), '*') }, [token])
  useEffect(send, [send])
  return <iframe ref={ref} className={`screen__media ${small || !controls ? 'is-thumb' : ''}`} src={src} onLoad={() => { ref.current?.contentWindow?.postMessage('{"event":"listening"}', '*'); setTimeout(send, 800) }} title={name} allow="autoplay; fullscreen" sandbox="allow-scripts allow-same-origin allow-presentation" tabIndex={small ? -1 : undefined} />
}

function CameraVideo({ deviceId, className = 'bg__fill', style }: { deviceId: string; className?: string; style?: React.CSSProperties }) {
  const stream = useCamera(deviceId)
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <video ref={ref} className={className} style={style} autoPlay muted playsInline />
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
