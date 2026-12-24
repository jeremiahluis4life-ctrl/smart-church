/** Video and live-stream links: which player shows each site, and how the app talks to it. */
export interface VideoLink {
  site: 'YouTube' | 'Facebook' | 'Twitch'
  src: string
  /** Play, pause and sound can be changed without reloading the player (a reload means another advert). */
  remote: boolean
  picture?: string
}

export function videoLink(link: string, { muted = true, controls = false } = {}): VideoLink | null {
  let u: URL
  try { u = new URL(link) } catch { return null }
  const host = u.hostname.replace(/^(www|m|web|music)\./, '')
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    // controls=0 alone still leaves captions, the keyboard and the full-screen button. Always starts silent: a browser never refuses that, and sound is turned on once it plays.
    // youtube.com, not youtube-nocookie.com: only there does a signed-in YouTube Premium account count, which is what takes the adverts away.
    const opts = `autoplay=1&mute=1&rel=0&enablejsapi=1&playsinline=1&iv_load_policy=3${controls ? '' : '&controls=0&disablekb=1&fs=0'}`
    const id = (host === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v') ?? u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/)?.[1])?.match(/^[\w-]{11}/)?.[0]
    if (id && id !== 'live_stream') return { site: 'YouTube', remote: true, src: `https://www.youtube.com/embed/${id}?${opts}`, picture: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }
    // A channel link plays whatever that channel is streaming live right now.
    const channel = u.pathname.match(/^\/channel\/(UC[\w-]{22})/)?.[1]
    return channel ? { site: 'YouTube', remote: true, src: `https://www.youtube.com/embed/live_stream?channel=${channel}&${opts}` } : null
  }
  if (host === 'facebook.com' && /\/videos\/|\/reel\/|\/watch\/?$|\/watch\/live|\/video\.php/.test(u.pathname))
    return { site: 'Facebook', remote: true, picture: `/api/picture?v=${encodeURIComponent(u.href)}`, src: `${import.meta.env?.BASE_URL ?? '/'}facebook.html?v=${encodeURIComponent(u.href)}` } // see public/facebook.html
  if (host === 'twitch.tv') {
    const [, a, b] = u.pathname.split('/')
    return a ? { site: 'Twitch', remote: false, src: `https://player.twitch.tv/?${a === 'videos' ? 'video' : 'channel'}=${encodeURIComponent(a === 'videos' ? b : a)}&parent=${globalThis.location?.hostname || 'localhost'}&autoplay=true&muted=${muted}&controls=${controls}` } : null
  }
  return null
}

/** Why a link can't be shown, in words that say what to do instead. */
export function cantShow(link: string): string | null {
  const u = new URL(link), h = u.hostname
  if (videoLink(link)) return null
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return 'No live video found on that link. Open the live stream on YouTube, press Share, and paste that link.'
  if (/(^|\.)(facebook\.com|fb\.watch)$/.test(h)) return u.pathname.startsWith('/share/') || h.endsWith('fb.watch') ? 'Couldn’t find the video behind that Share link. Open the video and copy the address at the top of the browser.' : 'That isn’t a link to one Facebook video. Open the video, press Share, and copy its link.'
  if (/(^|\.)(instagram\.com|tiktok\.com|x\.com|twitter\.com)$/.test(h)) return 'Instagram, TikTok and X videos can’t play here. Use a YouTube or Facebook link.'
  return null
}

/** A message for the player, in the form its site understands. */
export function tell(w: Window | null | undefined, site: VideoLink['site'], what: 'play' | 'pause' | 'mute' | 'unMute' | 'seek', at = 0) {
  if (site === 'YouTube') w?.postMessage(JSON.stringify({ event: 'command', func: { play: 'playVideo', pause: 'pauseVideo', mute: 'mute', unMute: 'unMute', seek: 'seekTo' }[what], args: what === 'seek' ? [at, true] : [] }), '*')
  if (site === 'Facebook') w?.postMessage({ sc: what, at }, location.origin)
}

/** The video behind a link, and its title. Short links, YouTube @names and everything about a Facebook video are looked up by the church computer; the web version can't. `no` says why it can't be shown. */
export async function findVideo(link: string): Promise<{ url: string; title?: string; no?: string | null }> {
  const get = (u: string) => fetch(u, { signal: AbortSignal.timeout(20_000) }).then(r => (r.ok ? r.json() : null)).catch(() => null)
  const site = videoLink(link)?.site
  const found = site === 'Facebook' || /^https:\/\/([\w-]+\.)?(facebook\.com\/share|youtube\.com\/(@|c\/|user\/))/.test(link) ? await get(`/api/link?url=${encodeURIComponent(link)}`) : null
  const url: string = found?.url ?? link
  const no = found?.blocked ? 'Facebook won’t let this video play in other apps. It may be private, removed, or blocked by its owner.' : cantShow(url)
  const title = found?.title ?? (videoLink(url)?.site === 'YouTube' ? (await get('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url)))?.title : undefined)
  return { url, no, title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : undefined }
}
