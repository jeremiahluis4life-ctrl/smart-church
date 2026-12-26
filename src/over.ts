// Words over a camera: the words are the live slide as always, and the camera (or video) they went over is kept underneath.
import type { Look, Slide } from './data'
import type { Live } from './store'
import { videoLink } from './video'

/** Can words go over this one? */
export const isPicture = (s?: Slide | null) => !!s && (s.kind === 'camera' || (s.kind === 'web' && !!videoLink(s.url)) || (s.kind === 'media' && s.type.startsWith('video')))
/** Can this one go over a picture? */
export const goesOver = (s?: Slide | null) => !!s && (s.kind === 'text' || (s.kind === 'title' && s.layout === 'lower'))

/** The live screen as one output shows it. With no camera or video up, every screen shows the same, so songs and announcements are never missed. */
export function asLook(l: Live | null, look: Look = 'both'): Live | null {
  if (!l || look === 'both' || look === 'stage') return l
  if (look === 'camera') return l.under ? { ...l, slide: l.under, bg: { type: 'css', value: '#000' }, under: undefined } : l
  return l.under ? { ...l, under: undefined } : l.slide?.kind === 'camera' ? { ...l, slide: null, bg: undefined } : l
}

/** This window's look. Another computer has no name from the presenter, so its address says it: ?view=output&look=words */
export const myLook = (l: Live | null): Look => {
  const asked = new URLSearchParams(location.search).get('look')
  return asked === 'words' || asked === 'camera' ? asked : l?.looks?.[window.name === 'sc-obs' ? 'sc-stream' : window.name || 'sc-output'] ?? 'both'
}
