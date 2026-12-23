// Plans: who can use what, the limits and the prices. One place to change any of it.
// shortcut: counted and checked in the app only, which anyone can get around; the server must check too before ACTIVE is turned on.
import { useSyncExternalStore } from 'react'

/** The switch. While it's off nothing is locked, counted or shown. Turn it on only with final prices, sign-in and payments in place. */
export const ACTIVE = false
const host = typeof location === 'undefined' ? '' : location.hostname
/** On the website the plans can be seen too, but without the prices, which aren't final. */
export const PUBLIC = !ACTIVE && host.endsWith('.github.io')
/** How it will look, with buttons that only pretend to pay: in a browser, never in the installed app (also localhost). */
export const PREVIEW = PUBLIC || (!ACTIVE && ['localhost', '127.0.0.1'].includes(host) && !navigator.userAgent.includes('Electron'))
export const ON = ACTIVE || PREVIEW
/** For now everyone can use everything: the plans, tags and prices still show in the preview, but nothing is locked or counted. Goes when ACTIVE is turned on. */
const OPEN = !ACTIVE

export type Plan = 'guest' | 'free' | 'trial' | 'premium' | 'pro'
const GB = 1e9
// ---- Placeholder prices and limits, until the final ones ----
export const PLANS: Record<Plan, { name: string; price: number; hours: number; cleanups: number; room: number; places: number }> = {
  guest: { name: 'No account', price: 0, hours: 0, cleanups: 0, room: 0.5 * GB, places: 1 },
  free: { name: 'Free', price: 0, hours: 0, cleanups: 0, room: GB, places: 1 },
  trial: { name: 'Free trial', price: 0, hours: 2, cleanups: 5, room: 10 * GB, places: 2 }, // hours are per day
  premium: { name: 'Premium', price: 15_000, hours: 10, cleanups: 5, room: 10 * GB, places: 2 },
  pro: { name: 'Pro', price: 35_000, hours: 25, cleanups: 15, room: 50 * GB, places: 3 },
}
export const EXTRA = { hours: 5, price: 7_500 }
export const TRIAL_DAYS = 3
const GRACE = 60 // minutes a paid church can go over, so the AI never stops in the middle of a service

export const FEATURES = {
  ai: { plan: 'premium', name: 'AI listening', text: 'It listens to the preacher and finds the verses, songs and slides for you, and writes the sermon down.' },
  record: { plan: 'premium', name: 'Sermon recording', text: 'Record the sermon, play it back and download it to share.' },
  cleanup: { plan: 'premium', name: 'AI cleanup', text: 'Turns the sermon into neat paragraphs with the mistakes taken out, and shows you what changed.' },
  bibles: { plan: 'premium', name: 'More Bible translations', text: 'More than 1,500 translations in many languages. Save the ones you use to have them offline.' },
  importBible: { plan: 'premium', name: 'Your own Bible file', text: 'Add a translation your church already has as a file.' },
  online: { plan: 'premium', name: 'Online backgrounds', text: 'Search calm photos for behind the words, and save them for offline.' },
  music: { plan: 'premium', name: 'Music search', text: 'Search royalty-free music online, listen first, then save it for offline. Adding your own music is always free.' },
  stage: { plan: 'premium', name: 'Stage display', text: 'A screen facing the preacher or choir, with the words now, what comes next, the time and your private messages.' },
  lower: { plan: 'premium', name: 'Words for streaming', text: 'Puts the verse or lyrics in a strip at the bottom of the video, so people at home see the preacher and the words together.' },
  obs: { plan: 'premium', name: 'Streaming control', text: 'Change scenes, go live on YouTube or Facebook and record, all from here. It works with OBS, the free streaming app.' },
  looks: { plan: 'premium', name: 'Premium animations and backgrounds', text: 'Eight more moving backgrounds, like Sunrise and Northern lights, and eight more text animations, like Gold and Read along.' },
  camera: { plan: 'premium', name: 'Live cameras', text: 'Show a camera on the screen, on its own or behind the words.' },
  looksPro: { plan: 'pro', name: 'Pro animations and backgrounds', text: 'Eight scenes, like Chapel window and Evening sea, and eight text animations, like Tongues of fire and Written in light.' },
  deck: { plan: 'pro', name: 'Control buttons', text: 'Change slides from a desk of real buttons (Stream Deck) or from a music keyboard (MIDI).' },
  report: { plan: 'pro', name: 'Song report', text: 'Export the songs you sang and how often, ready for your CCLI report.' },
} as const satisfies Record<string, { plan: 'premium' | 'pro'; name: string; text: string }>
export type Feature = keyof typeof FEATURES

/** `ai`: minutes used since `from`; `extra`: minutes bought; `cleaned`: the sermons cleaned up, so doing one again is free. */
export type Use = { plan: Plan; since: number; from: number; ai: number; extra: number; cleaned: string[]; trial?: number; email?: string; church?: string }
const RANK: Record<Plan, number> = { guest: 0, free: 0, premium: 1, trial: 2, pro: 2 }
const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0)

/** The month being paid for: it runs from the payment day (the last day of a shorter month for the 31st). */
export function month(since: number, at: number): [start: number, next: number] {
  const s = new Date(since)
  const on = (k: number) => { const d = new Date(s.getFullYear(), s.getMonth() + k, 1), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return d.setDate(Math.min(s.getDate(), last)) }
  const a = new Date(at)
  let k = (a.getFullYear() - s.getFullYear()) * 12 + a.getMonth() - s.getMonth()
  if (on(k) > at) k--
  return [on(k), on(k + 1)]
}
/** Brought up to date: a new month or trial day starts from zero, and a trial that is over becomes Free. */
export function upToDate(u: Use, at: number): Use {
  if (u.plan === 'trial') {
    const day = Math.round((midnight(at) - midnight(u.trial!)) / 864e5)
    if (day >= TRIAL_DAYS) return { ...u, plan: 'free', since: at, from: at, ai: 0, cleaned: [] }
    return midnight(u.from) < midnight(at) ? { ...u, from: at, ai: 0 } : u
  }
  return u.from < month(u.since, at)[0] ? { ...u, from: at, ai: 0, cleaned: [] } : u
}
export const can = (plan: Plan, f: Feature) => RANK[plan] >= RANK[FEATURES[f].plan]
export const minutesLeft = (u: Use) => (can(u.plan, 'ai') ? Math.max(0, PLANS[u.plan].hours * 60 - u.ai) + u.extra : 0)
/** The month's hours go first, then the ones bought. Past both, `ai` keeps counting the minutes over. */
export function spend(u: Use, minutes: number): Use {
  const room = Math.max(0, PLANS[u.plan].hours * 60 - u.ai), bought = Math.min(u.extra, Math.max(0, minutes - room))
  return { ...u, ai: u.ai + minutes - bought, extra: u.extra - bought }
}
/** Whether listening has to stop now: at once in the trial, after an hour's grace on a paid plan. */
export const mustStop = (u: Use) => minutesLeft(u) === 0 && u.ai >= PLANS[u.plan].hours * 60 + (u.plan === 'trial' ? 0 : GRACE)

export const naira = (n: number) => `₦${n.toLocaleString('en-US')}`
export const size = (b: number) => (b >= 999.5e6 ? `${+(b / 1e9).toFixed(1)} GB` : `${b > 0 ? Math.max(1, Math.round(b / 1e6)) : 0} MB`)
export const time = (min: number) => { const m = Math.round(min), h = Math.floor(m / 60); return !h ? `${m} min` : m % 60 ? `${h} h ${m % 60} min` : `${h} h` }

// ---- What this church has ----
export type Ask = Feature | 'plans' | 'hours' | 'cleanups' | { needs: number; left: number } | { account: 'in' | 'up' | 'forgot'; then?: Ask }
const KEY = 'smat-plan', subs = new Set<() => void>()
const fresh = (plan: Plan = 'guest'): Use => ({ plan, since: Date.now(), from: Date.now(), ai: 0, extra: 0, cleaned: [] })
const read = (): Use => { try { return { ...fresh(PREVIEW && !PUBLIC ? 'pro' : 'guest'), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return fresh() } }
let state: { use: Use; ask?: Ask } = { use: ON ? upToDate(read(), Date.now()) : fresh() }
const put = (p: Partial<typeof state>) => {
  state = { ...state, ...p }
  if (ON && p.use) localStorage.setItem(KEY, JSON.stringify(p.use))
  subs.forEach(f => f())
}
export const usePlan = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => state)
export const change = (p: Partial<Use>) => put({ use: { ...upToDate(state.use, Date.now()), ...p } })
export const open = (ask?: Ask) => put({ ask })
const use = () => { const u = upToDate(state.use, Date.now()); if (u !== state.use) put({ use: u }); return u }

/** The feature a paid background or text animation belongs to. */
export const lookOf = (x: { plan?: 'premium' | 'pro' }) => (x.plan === 'pro' ? 'looksPro' : x.plan && 'looks')
/** Is it in this church's plan? Always, while plans are off. */
export const allowed = (f: Feature) => OPEN || can(use().plan, f)
/** Whether to show a plan's name beside a feature: shown even while everything is open. */
export const tagged = (f: Feature) => ON && !can(use().plan, f)
export const canListen = () => OPEN || minutesLeft(use()) > 0
/** For buttons: true when it can go ahead, otherwise it explains what is needed. */
export function ask(f: Feature, sermon?: string) {
  if (!allowed(f)) return open(f), false
  if (OPEN) return true
  const u = use()
  if (f === 'ai' && !canListen()) return open('hours'), false
  if (f === 'cleanup' && u.cleaned.length >= PLANS[u.plan].cleanups && !u.cleaned.includes(sermon!)) return open('cleanups'), false
  return true
}
/** Is there room for a file this big? `used` is what is stored already. */
export function fits(bytes: number, used: number) {
  const left = Math.max(0, PLANS[use().plan].room - used)
  if (OPEN || bytes <= left) return true
  open({ needs: bytes, left })
  return false
}

// Choosing a plan. shortcut: only changes the preview; sign-in and the payment page go here before ACTIVE.
export const signIn = (email: string, church?: string) => change({ plan: 'free', since: Date.now(), from: Date.now(), email, church })
export const signOut = () => put({ use: fresh() })
export const startTrial = () => change({ plan: 'trial', trial: Date.now(), from: Date.now(), ai: 0, cleaned: [] })
export const choose = (plan: 'free' | 'premium' | 'pro') => change({ plan, since: Date.now(), from: Date.now(), ai: 0, cleaned: [] })
export const buyHours = () => change({ extra: state.use.extra + EXTRA.hours * 60 })
export const counted = (sermon: string) => { if (!OPEN && !state.use.cleaned.includes(sermon)) change({ cleaned: [...use().cleaned, sermon] }) }
/** Another minute of listening. Says when 80% is used and when it has to stop. */
export function listened(minutes: number): 'low' | 'stop' | undefined {
  if (OPEN) return
  const was = use(), all = PLANS[was.plan].hours * 60 + was.extra, now = spend(was, minutes)
  change(now)
  if (mustStop(now)) return 'stop'
  if (minutesLeft(was) > all * 0.2 && minutesLeft(now) <= all * 0.2) return 'low'
}
