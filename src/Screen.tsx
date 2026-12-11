import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { isScriptureLabel, youtubeEmbed, type Background, type LogoPosition, type Slide, type Theme, type Transition } from './data'
import { mmss, useCamera, useMediaUrl, useNow, type Live, type Mode } from './store'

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
  transition?: Transition
  video?: Live['video']
  logoId?: string
  logoPosition?: LogoPosition
  logoSize?: number
  videoControls?: boolean
  churchName?: string
  small?: boolean
}

/** One slide as the congregation sees it. Used for the projector, the monitors and every thumbnail. */
export function Screen({ slide, theme, bg, mode = 'normal', alert, alertStyle = 'banner', alertPlace = 'bottom', alertSize = 'm', startedAt, transition = 'fade', video, logoId, logoPosition = 'top-right', logoSize = 100, videoControls = true, churchName = 'SMΛT Church', small }: Props) {
  const clockish = slide?.kind === 'countdown' || slide?.kind === 'clock'
  const now = useNow(clockish && !small)
  // A corner logo is a watermark over the slide; only the large centre logo replaces it.
  const fullLogo = mode === 'logo' && logoPosition === 'center'
  const hideText = mode !== 'normal' && !(mode === 'logo' && !fullLogo)
  const logoUrl = useMediaUrl(mode === 'logo' ? logoId : undefined)
  const textKey = slide?.kind === 'text' || slide?.kind === 'media' ? slide.text ?? slide.kind : slide?.kind

  const textRef = useFitText(textKey, theme)
  return (
    <div className={`screen tr-${transition} ${small ? 'screen--small' : ''}`} style={{ color: theme.color }}>
      {mode !== 'black' && <BgLayer bg={bg ?? theme.bg} dim={theme.dim} blur={theme.blur} small={small} />}
      {mode !== 'black' && !fullLogo && slide && <SlideMedia slide={slide} small={small} video={video} videoControls={videoControls} />}

      <div key={textKey} ref={textRef} className={`screen__text pos-${theme.position} font-${theme.font} size-${theme.size} ${theme.shadow ? 'has-shadow' : ''} ${theme.outline ? 'has-outline' : ''} ${theme.textSize ? 'has-fs' : ''} ${hideText ? 'is-hidden' : ''}`}
        style={{ textAlign: theme.align, alignItems: theme.align === 'left' ? 'flex-start' : 'center', ...(theme.textSize ? { '--fs': `${theme.textSize}cqw` } : {}) } as CSSProperties}>
        {slide?.kind === 'media' && slide.text && <p>{slide.text}</p>}
        {slide?.kind === 'text' && (
          <>
            <p>{slide.text}</p>
            {isScriptureLabel(slide.label) && <cite>{slide.label}</cite>}
          </>
        )}
        {slide?.kind === 'countdown' && (
          <>
            <span className="screen__sub">{slide.label}</span>
            <strong className="screen__count">{mmss(countdownLeft(slide, startedAt ?? now, now))}</strong>
          </>
        )}
        {slide?.kind === 'clock' && <strong className="screen__count">{new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</strong>}
      </div>

      {slide?.kind === 'text' && slide.footer && !hideText && !isScriptureLabel(slide.label) && /* Bible licence notices hidden by request; song credits still show */ <div className="screen__footer">{slide.footer}</div>}

      {mode === 'black' && <div className="screen__black" />}
      {mode === 'logo' && (
        <div className={`screen__logo logo--${logoPosition}`} style={{ '--ls': logoSize / 100 } as CSSProperties}>{logoUrl ? <img src={logoUrl} alt={churchName} /> : <><Mark /> {churchName}</>}</div>
      )}
      {alert && mode !== 'black' && (
        <div className={`screen__alert alert--${alertStyle} alert--${alertPlace} alert--${alertSize}`}>{alertStyle === 'scroll' ? <span>{alert}</span> : alert}</div>
      )}
    </div>
  )
}

export function countdownLeft(slide: Extract<Slide, { kind: 'countdown' }>, startedAt: number, now: number) {
  if (slide.until) {
    const [h, m] = slide.until.split(':').map(Number)
    const target = new Date(now)
    target.setHours(h, m, 0, 0)
    return target.getTime() - now
  }
  return (slide.seconds ?? (slide.minutes ?? 5) * 60) * 1000 - (now - startedAt)
}

export function BgLayer({ bg, dim = 0, blur = 0, small }: { bg: Background; dim?: number; blur?: number; small?: boolean }) {
  const url = useMediaUrl(bg.type === 'media' ? bg.mediaId : undefined)
  const filter = blur ? `blur(${small ? blur / 4 : blur}px)` : undefined
  return (
    <div className="bg" aria-hidden="true">
      {bg.type === 'css' && <div className="bg__fill" style={{ background: bg.value, filter }} />}
      {bg.type === 'motion' && <Motion id={bg.id} paused={small} />}
      {bg.type === 'media' && url && (bg.mediaType.startsWith('video')
        ? <video className="bg__fill bg__fit" src={url} autoPlay={!small} muted loop playsInline style={{ filter }} />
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

function SlideMedia({ slide, small, video, videoControls }: { slide: Slide; small?: boolean; video?: Live['video']; videoControls?: boolean }) {
  const url = useMediaUrl(slide.kind === 'media' ? slide.mediaId : undefined)
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v || small || !video) return
    v.muted = video.muted
    if (video.playing) v.play().catch(() => {})
    else v.pause()
  }, [video?.playing, video?.muted, small, video])
  useEffect(() => {
    if (ref.current && !small) ref.current.currentTime = 0
  }, [video?.token, small])

  if (slide.kind === 'media' && url)
    return slide.type.startsWith('video')
      ? <video ref={ref} key={url} className="screen__media" src={url} autoPlay={!small && video?.playing !== false} muted={small || video?.muted} loop playsInline preload={small ? 'metadata' : 'auto'} />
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
  const src = youtubeEmbed(url, { muted: small || video?.muted, controls: controls && !small })
  const send = useCallback(() => {
    const yt = (func: string, args: unknown[] = []) => ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
    if (small || !video) return
    yt(video.playing ? 'playVideo' : 'pauseVideo')
    yt(video.muted ? 'mute' : 'unMute')
  }, [small, video])
  const token = video?.token
  useEffect(() => { if (token) ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }), '*') }, [token])
  useEffect(send, [send])
  return <iframe ref={ref} className={`screen__media ${small || !controls ? 'is-thumb' : ''}`} src={src} onLoad={() => setTimeout(send, 800)} title={name} allow="autoplay; fullscreen" sandbox="allow-scripts allow-same-origin allow-presentation" tabIndex={small ? -1 : undefined} />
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
function useFitText(key: unknown, theme: Theme) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--fit', '1')
    if (theme.textSize) return
    const fit = () => {
      const kids = [...el.children] as HTMLElement[]
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0
      const over = () => kids.reduce((h, c) => h + c.offsetHeight, 0) + gap * (kids.length - 1) > el.clientHeight
      let f = 1
      el.style.setProperty('--fit', '1')
      while (over() && f > 0.4) { f -= 0.05; el.style.setProperty('--fit', String(f)) }
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [key, theme])
  return ref
}
