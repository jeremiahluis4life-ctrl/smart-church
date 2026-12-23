// What people see of the plans: the plan tab in Settings, the comparison, the upgrade message, the usage bars and the small tags.
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './icons'
import { type Ask, ask, buyHours, change, choose, EXTRA, type Feature, FEATURES, fits, listened, minutesLeft, month, naira, ON, open, type Plan, PLANS, PREVIEW, PUBLIC, signIn, signOut, tagged, size, startTrial, time, TRIAL_DAYS, usePlan } from './plan'
import { Background } from './motion'
import { media } from './store'
import { Dropdown, Liquid, Seg } from './ui'

const date = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
const ICONS: Record<Feature, IconName> = { ai: 'speak', record: 'mic', cleanup: 'text', bibles: 'book', importBible: 'folder', online: 'image', music: 'music', stage: 'monitor', lower: 'message', obs: 'send', camera: 'camera', looks: 'image', looksPro: 'image', deck: 'grip', report: 'copy' }

/** "Premium" or "Pro" beside something the church's plan doesn't have. */
export function Tag({ f }: { f: Feature }) {
  usePlan()
  // The tag itself opens what the plan offers; the button it sits on does its own job.
  return !tagged(f) ? null : <span className="plan-tag" title={`See ${PLANS[FEATURES[f].plan].name}`} onClick={e => { e.stopPropagation(); e.preventDefault(); open(f) }}>{PLANS[FEATURES[f].plan].name}</span>
}

// ---- Storage: pictures, videos, audio and logos ----
const kinds = async () => {
  const n = { video: 0, image: 0, audio: 0 }
  for (const r of await media.all()) n[(['video', 'audio'] as const).find(k => r.type.startsWith(k)) ?? 'image'] += r.blob.size
  return n
}
const sum = (n: Awaited<ReturnType<typeof kinds>>) => n.video + n.image + n.audio
/** Before saving a file: true when it fits, otherwise it says what to do. */
export const roomFor = async (bytes: number) => !ON || fits(bytes, sum(await kinds()))
function useStored(count: unknown) {
  const [n, set] = useState<Awaited<ReturnType<typeof kinds>>>()
  useEffect(() => { if (ON) kinds().then(set, () => {}) }, [count])
  return n
}

function Meter({ label, used, of, say, note }: { label: string; used: number; of: number; say: string; note?: ReactNode }) {
  const part = Math.min(1, used / of)
  return (
    <div className="meter">
      <div className="meter__top"><span>{label}</span><b>{say}</b></div>
      <div className={`meter__bar ${part >= 1 ? 'is-full' : part >= 0.8 ? 'is-low' : ''}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} aria-valuetext={say}><Liquid p={part} /></div>
      {note && <p className="meter__note">{note}</p>}
    </div>
  )
}
function Locked({ f, label, children }: { f: Feature; label: string; children: string }) {
  return (
    <button className="meter meter--off" onClick={() => open(f)}>
      <span className="meter__top"><span>{label}</span><Tag f={f} /></span>
      <span className="meter__note">{children}</span>
    </button>
  )
}

/** The slim line in the Media tab. `count` changes when a file is added or removed. */
export function MediaRoom({ count }: { count: number }) {
  const { use } = usePlan(), n = useStored(count)
  if (!ON || !n) return null
  const of = PLANS[use.plan].room
  return <Meter label="Storage" used={sum(n)} of={of} say={`${size(sum(n))} of ${size(of)}`} note={use.plan === 'guest' && <button className="plan-link" onClick={() => open({ account: 'up' })}>Create an account to get {size(PLANS.free.room)} free</button>} />
}

/** The church's own button, top right: its plan, the comparison and the account. */
export function Profile({ church, onPlan }: { church: string; onPlan: () => void }) {
  const { use: u } = usePlan()
  if (!ON) return null
  return (
    <div className="profile">
      <Dropdown align="right" wide label={<span className="profile__face" role="img" aria-label="Your church’s profile">{[...(u.church ?? church).trim()][0]?.toUpperCase() ?? 'C'}</span>} items={[
        { label: <span className="profile__who"><b>{u.church ?? church}</b><small>{PLANS[u.plan].name}{u.email && ` · ${u.email}`}</small></span>, onSelect: onPlan },
        'divider',
        { label: <><Icon name="card" /> Your plan and usage</>, onSelect: onPlan },
        { label: <><Icon name="copy" /> See all plans</>, onSelect: () => open('plans') },
        'divider',
        ...(u.plan === 'guest' ? [
          { label: <><Icon name="plus" /> Create account</>, onSelect: () => open({ account: 'up' }) },
          { label: <><Icon name="arrowRight" /> Sign in</>, onSelect: () => open({ account: 'in' }) },
        ] : [{ label: <><Icon name="arrowLeft" /> Sign out</>, onSelect: signOut }]),
      ]} />
    </div>
  )
}

/** Settings › Plan. */
export function PlanTab({ church }: { church: string }) {
  const { use: u } = usePlan(), n = useStored(0), p = PLANS[u.plan], next = month(u.since, Date.now())[1]
  const paid = u.plan === 'premium' || u.plan === 'pro', hours = p.hours * 60, left = minutesLeft(u)
  const ends = (u.trial ?? 0) + TRIAL_DAYS * 864e5
  return (
    <div className="plan">
      {PREVIEW && !PUBLIC && (
        <div className="plan__try">
          <p>Preview. Only you see this, on this computer, and nothing is charged.</p>
          <Seg label="See it as" full value={u.plan} onChange={plan => change({ plan, since: Date.now(), from: Date.now(), trial: plan === 'trial' ? Date.now() : undefined, ai: 0, extra: 0, cleaned: [] })} options={(Object.keys(PLANS) as Plan[]).map(value => ({ value, label: PLANS[value].name }))} />
          {p.hours > 0 && <Seg label="Hours used" full value={u.ai >= hours ? 1 : u.ai >= hours * 0.8 ? 0.85 : u.ai > 0 ? 0.42 : 0} onChange={x => change({ ai: hours * x, cleaned: Array.from({ length: Math.round(p.cleanups * x) }, (_, i) => `example ${i}`) })} options={[{ value: 0, label: 'Nothing used' }, { value: 0.42, label: 'Some used' }, { value: 0.85, label: 'Almost all' }, { value: 1, label: 'All used' }]} />}
        </div>
      )}
      <section className={`plan-card plan-card--${u.plan}`} aria-label="Your plan">
        <span className="plan-card__church">{u.church ?? church}</span>
        <h3>{p.name}</h3>
        <p>{paid ? (PUBLIC ? 'Price coming soon' : `${naira(p.price)} a month, renews ${date(next)}`) : u.plan === 'trial' ? `Everything is open until the end of ${date(ends - 864e5)}` : u.plan === 'free' ? 'Everything for a Sunday service, with no time limit' : `Create one for ${size(PLANS.free.room)} of storage and a free trial of everything`}</p>
        <div className="plan-card__acts">
          {u.plan === 'guest' && <><button className="btn btn--solid" onClick={() => open({ account: 'up' })}>Create account</button><button className="btn btn--clear" onClick={() => open({ account: 'in' })}>Sign in</button></>}
          {u.plan === 'free' && !u.trial && <button className="btn btn--solid" onClick={startTrial}>Start free trial</button>}
          <button className={`btn ${u.plan === 'guest' || (u.plan === 'free' && !u.trial) ? 'btn--clear' : 'btn--solid'}`} onClick={() => open('plans')}>{paid ? 'Change plan' : 'See plans'}</button>
        </div>
      </section>
      {u.plan !== 'guest' && <p className="plan__who">Signed in{u.email && <> as <b>{u.email}</b></>} <button className="plan-link" onClick={signOut}>Sign out</button></p>}

      <section className="plan__use" aria-label="What you have used">
        {p.hours > 0 ? (
          <Meter label={u.plan === 'trial' ? 'AI listening today' : 'AI listening'} used={Math.min(u.ai, hours)} of={hours + u.extra} say={`${time(Math.min(u.ai, hours))} of ${time(hours + u.extra)}`}
            note={<>{left === 0 ? 'All used. ' : u.extra > 0 ? `Includes ${time(u.extra)} you bought. ` : ''}{u.plan === 'trial' ? 'Starts again tomorrow.' : `Starts again ${date(next)}.`}{paid && <> <button className="plan-link" onClick={() => open('hours')}>Buy {EXTRA.hours} more hours</button></>}</>} />
        ) : <Locked f="ai" label="AI listening">It finds the verses and writes the sermon down.</Locked>}
        {p.cleanups > 0
          ? <Meter label="AI cleanup" used={u.cleaned.length} of={p.cleanups} say={`${u.cleaned.length} of ${p.cleanups} sermons`} note="Cleaning the same sermon again doesn’t count." />
          : <Locked f="cleanup" label="AI cleanup">Turns the sermon into neat paragraphs.</Locked>}
        {n && <Meter label="Storage" used={sum(n)} of={p.room} say={`${size(sum(n))} of ${size(p.room)}`} note={sum(n) ? ([['Videos', n.video], ['Pictures', n.image], ['Audio', n.audio]] as const).filter(x => x[1]).map(([k, v]) => `${k} ${size(v)}`).join(' · ') : 'Pictures, videos and audio you add are counted here.'} />}
      </section>
      <p className="plan__calm">If a plan or trial ends, nothing is deleted. You can still open and download every sermon.</p>
    </div>
  )
}

type Cell = string | boolean
const TABLE: [string, Cell, Cell, Cell][] = [
  ['Lineup, songs, Bible, media and live screen', true, true, true],
  ['20 animations, 20 moving backgrounds', true, true, true],
  ['Your own music, played with the slides', true, true, true],
  ['Phone remote, backup and working offline', true, true, true],
  ['AI that finds the verses as you preach', false, `${PLANS.premium.hours} hours a month`, `${PLANS.pro.hours} hours a month`],
  ['Sermon text and recording', false, true, true],
  ['AI cleanup of sermons', false, `${PLANS.premium.cleanups} a month`, `${PLANS.pro.cleanups} a month`],
  ['More than 1,500 Bible translations', false, true, true],
  ['Online search for music and backgrounds', false, true, true],
  ['Stage display for the preacher', false, true, true],
  ['Streaming, cameras and words on video', false, true, true],
  ['16 Premium animations and backgrounds', false, true, true],
  ['16 Pro animations and backgrounds', false, false, true],
  ['Control buttons and song report', false, false, true],
  ['Users on your account', `${PLANS.free.places} user`, `${PLANS.premium.places} users`, `${PLANS.pro.places} users`],
  ['Storage', size(PLANS.free.room), size(PLANS.premium.room), size(PLANS.pro.room)],
]
const COLS = ['free', 'premium', 'pro'] as const
const FOR = { free: 'For every church', premium: 'For churches that want the AI', pro: 'For bigger churches' }

function Compare({ notify, close }: { notify: (m: string) => void; close: () => void }) {
  const { use: u } = usePlan(), [yearly, setYearly] = useState<'month' | 'year'>('month'), [col, setCol] = useState<(typeof COLS)[number]>('premium')
  const take = (p: (typeof COLS)[number]) => { if (u.plan === 'guest') return open({ account: 'up', then: 'plans' }); choose(p); close(); notify(`You’re on ${PLANS[p].name}`) }
  return (
    <div className="plans" data-col={col}>
      <header className="plans__head">
        <h2>Choose your church’s plan</h2>
        <Seg label="Pay" value={yearly} onChange={setYearly} options={[{ value: 'month', label: 'Monthly' }, { value: 'year', label: 'Yearly' }]} />
      </header>
      <div className="plans__pick"><Seg label="Plan" full value={col} onChange={setCol} options={COLS.map(value => ({ value, label: PLANS[value].name }))} /></div>
      <div className="plans__scroll">
        <table>
          <thead><tr><td />{COLS.map(c => {
            const p = PLANS[c]
            return (
              <th key={c} scope="col" className={`is-${c}`}>
                <span className="plans__name">{p.name}</span>
                <span className="plans__price" key={yearly}>{!p.price ? '₦0' : PUBLIC ? 'Coming soon' : naira(p.price * (yearly === 'year' ? 12 : 1))}</span>
                <span className="plans__per">{!p.price ? FOR.free : PUBLIC ? FOR[c] : yearly === 'year' ? 'a year' : 'a month'}</span>
                {u.plan === c ? <span className="plans__yours"><Icon name="check" size={16} /> Your plan</span>
                  : c === 'free' && u.plan === 'guest' ? <button className="btn btn--ghost" onClick={() => open({ account: 'up' })}>Create account</button>
                  : <button className={`btn ${c === 'premium' ? 'btn--solid' : 'btn--ghost'}`} onClick={() => take(c)}>{c === 'free' ? 'Go to Free' : `Get ${p.name}`}</button>}
              </th>
            )
          })}</tr></thead>
          <tbody>{TABLE.map(([what, ...has]) => (
            <tr key={what}><th scope="row">{what}</th>{has.map((x, i) => <td key={i} className={`is-${COLS[i]}`}>{x === true ? <span role="img" aria-label="Included"><Icon name="check" size={18} /></span> : x || <span className="plans__no" role="img" aria-label="Not included" />}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
      <footer className="plans__foot">
        {u.trial || u.plan === 'premium' || u.plan === 'pro' ? <p>Change or stop at any time. Nothing you’ve made is deleted.</p> : <>
          <p><b>Try everything free for {TRIAL_DAYS} days.</b> The AI listens for {PLANS.trial.hours} hours each day.</p>
          <button className="btn btn--ghost" onClick={() => { if (u.plan === 'guest') return open({ account: 'up', then: 'plans' }); startTrial(); close(); notify('Your free trial has started. Everything is open') }}>Start free trial</button>
        </>}
      </footer>
    </div>
  )
}

// Letters as people see them (an accent stays with its letter); joined-up scripts are kept in whole words.
const letters = (t: string) => Array.from(new Intl.Segmenter(undefined, { granularity: /[\u0600-\u07bf]/.test(t) ? 'word' : 'grapheme' }).segment(t), x => x.segment)
function Letter({ children, wait }: { children: string; wait: number }) {
  const [delay] = useState(wait) // from when it arrived
  return <span className="hall__letter" style={{ animationDelay: `${delay * 38}ms` }}><span style={{ animationDelay: `${delay * 38}ms` }}>{children}</span></span>
}
/** Each letter gathers out of light as it is typed, and the others slide over to make room. */
function Name({ text }: { text: string }) {
  const before = useRef(0)
  useEffect(() => { before.current = text.length }, [text])
  let i = 0
  return (
    <p className="hall__name" style={{ '--fs': text.length > 36 ? '5.6cqw' : text.length > 16 ? '7.6cqw' : '10.5cqw' } as React.CSSProperties}>
      {text.split(' ').map((w, k) => { const from = i; i += w.length + 1; return <Fragment key={k}>{k > 0 && ' '}<span className="hall__word">{letters(w).map((c, j) => <Letter key={j + c} wait={Math.min(16, Math.max(0, from + j - before.current))}>{c}</Letter>)}</span></Fragment> })}
    </p>
  )
}

/** A dark hall with the church's screen standing in it: their name as they type it, or a picture of what they asked for. */
function Hall({ text = '', icon, hint }: { text?: string; icon?: IconName; /** The words are only an example, until they type. */ hint?: boolean }) {
  const screen = <div className="screen"><Background bgId="rays" />{icon ? <span className="hall__icon"><Icon name={icon} size={24} /></span> : <div className={hint ? 'is-hint' : ''} key={hint ? 'hint' : text.startsWith('Welcome') ? 'hello' : 'name'}><Name text={text} /></div>}</div>
  return (
    <div className="hall" aria-hidden="true">
      <div className="hall__set">
        {screen}
        <div className="hall__floor"><div className="hall__mirror">{screen}</div></div>
      </div>
    </div>
  )
}

/** One short message, whatever is missing: what it is, what it needs, and the way to get it. */
function Upgrade({ what, notify, close }: { what: Exclude<Ask, 'plans' | { account: string }>; notify: (m: string) => void; close: () => void }) {
  const { use: u } = usePlan()
  const f = typeof what === 'string' && what in FEATURES ? (what as Feature) : undefined
  const p = PLANS[u.plan], next = month(u.since, Date.now())[1], guest = u.plan === 'guest'
  const get = (plan: 'premium' | 'pro') => { choose(plan); close(); notify(`You’re on ${PLANS[plan].name}`) }
  const better = f ? FEATURES[f].plan : u.plan === 'premium' ? 'pro' : u.plan === 'pro' ? undefined : 'premium'
  const [icon, title, text]: [IconName, string, string] = f ? [ICONS[f], FEATURES[f].name, FEATURES[f].text]
    : what === 'hours' ? ['speak', minutesLeft(u) ? 'Buy more AI hours' : u.plan === 'trial' ? 'Today’s 2 hours are used' : 'This month’s AI hours are used', minutesLeft(u) ? 'They’re added to your plan and stay until you use them.' : u.plan === 'trial' ? 'The AI is back tomorrow. Everything else still works.' : `They start again ${date(next)}. Everything else still works.`]
    : what === 'cleanups' ? ['text', `All ${p.cleanups} AI cleanups are used`, `${u.plan === 'trial' ? 'That’s all for the trial.' : `They start again ${date(next)}.`} You can still edit the sermon yourself.`]
    : ['folder', 'Not enough storage', `This file needs ${size((what as { needs: number }).needs)} and ${size((what as { left: number }).left)} is left. Remove files you don’t use from Media${guest ? `, or create an account to get ${size(PLANS.free.room)} free` : ''}.`]
  const hours = what === 'hours' && u.plan !== 'trial'
  // What the plan adds to the one before it, straight from the comparison: the amounts as figures, the rest as a list.
  const has = better && PLANS[better], before = COLS.indexOf(better!) - 1
  const figures = has ? [[`${has.hours} hours`, 'AI listening a month'], [`${has.cleanups} sermons`, 'AI cleanup a month'], [size(has.room), 'Storage'], [`${has.places} people`, 'On your account']] : []
  const adds = better ? TABLE.filter(([, ...c]) => c[before + 1] === true && c[before] === false).map(([name]) => name) : []
  return (
    <div className="entry">
      <Hall icon={icon} />
      <div className="entry__side" key={title}>
        <h2>{title}</h2>
        <p>{text}</p>
        {!PUBLIC && better && has && <h3 className="entry__price">{has.name} <span><b>{naira(has.price)}</b> a month</span></h3>}
        <div className="entry__acts">
          {guest ? <><button className="btn btn--solid" onClick={() => open({ account: 'up', then: f })}>Create account</button><button className="btn btn--ghost" onClick={() => open({ account: 'in', then: f })}>Sign in</button></> : <>
            {hours && <button className="btn btn--solid" onClick={() => { buyHours(); close(); notify(`${EXTRA.hours} hours added`) }}>Buy {EXTRA.hours} hours for {naira(EXTRA.price)}</button>}
            {better && <button className={`btn ${hours ? 'btn--ghost' : 'btn--solid'}`} onClick={() => get(better)}>Get {PLANS[better].name}</button>}
            {f && u.plan === 'free' && !u.trial && <button className="btn btn--ghost" onClick={() => { startTrial(); close(); notify('Your free trial has started. Everything is open') }}>Try free for {TRIAL_DAYS} days</button>}
          </>}
        </div>
        {better && <section className="entry__plan">
          <dl>{figures.map(([n, what]) => <div key={what}><dt>{what}</dt><dd>{n}</dd></div>)}</dl>
          <ul>{adds.map(name => <li key={name}><Icon name="check" size={16} /> {name}</li>)}</ul>
          <button className="plan-link" onClick={() => open('plans')}>Compare plans</button>
        </section>}
      </div>
    </div>
  )
}

/** Sign up, sign in and a forgotten password. Afterwards it carries on with what they came for, or offers the trial. */
function Account({ mode, then, church, notify, close }: { mode: 'in' | 'up' | 'forgot'; then?: Ask; church: string; notify: (m: string) => void; close: () => void }) {
  const [email, setEmail] = useState(''), [name, setName] = useState(church === 'SMΛT Church' ? '' : church), [pass, setPass] = useState('')
  const [show, setShow] = useState(false), [tried, setTried] = useState(false), [done, setDone] = useState(0)
  useEffect(() => { setTried(false); setDone(0); setPass('') }, [mode])
  const wrong = {
    name: mode === 'up' && !name.trim() && 'Type your church’s name',
    email: !/^\S+@\S+\.\S+$/.test(email.trim()) && 'Type an email like name@church.org',
    pass: mode === 'up' ? pass.length < 8 && 'Use 8 characters or more' : mode === 'in' && !pass && 'Type your password',
  }
  const go = (to: typeof mode) => open({ account: to, then })
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setTried(true)
    const bad = (['name', 'email', 'pass'] as const).find(k => wrong[k])
    if (bad) return e.currentTarget.querySelector<HTMLInputElement>(`[name=${bad}]`)?.focus()
    if (mode === 'forgot') return setDone(Date.now())
    // shortcut: the password goes nowhere and is never kept; the account server is called here before ACTIVE
    signIn(email.trim(), name.trim() || undefined)
    setPass('')
    if (mode === 'up') return setDone(Date.now())
    if (then) return open(then)
    close(); notify('You’re signed in')
  }
  const field = (k: 'name' | 'email' | 'pass', label: string, value: string, set: (v: string) => void, extra: React.InputHTMLAttributes<HTMLInputElement>, more?: ReactNode) => (
    <div className="entry__row">
      <label><span>{label}</span><input name={k} value={value} onChange={e => set(e.target.value)} aria-invalid={tried && !!wrong[k]} aria-describedby={tried && wrong[k] ? `account-${k}` : undefined} {...extra} /></label>
      {more}
      {tried && wrong[k] && <small id={`account-${k}`}>{wrong[k]}</small>}
    </div>
  )
  const trial = () => { startTrial(); close(); notify('Your free trial has started. Everything is open') }
  return (
    <div className="entry">
      <Hall text={mode === 'up' ? (done ? `Welcome, ${name.trim()}` : name.trim() || 'Your church') : 'Welcome back'} hint={mode === 'up' && !done && !name.trim()} />
      {done && mode === 'up' ? (
        <div className="entry__side" key="ready" role="status">
          <h2>Your account is ready</h2>
          <p>You’re on Free, with {size(PLANS.free.room)} of storage. Try everything for {TRIAL_DAYS} days before you choose a plan. There’s nothing to pay.</p>
          <div className="entry__acts"><button className="btn btn--solid" onClick={trial}>Start free trial</button><button className="btn btn--ghost" onClick={() => open('plans')}>See plans</button></div>
          <button className="plan-link" onClick={close}>Stay on Free</button>
        </div>
      ) : done ? (
        <div className="entry__side" key="sent" role="status">
          <h2>Check your email</h2>
          <p>If {email.trim()} has an account, a link to set a new password is on its way.</p>
          <div className="entry__acts"><button className="btn btn--solid" onClick={() => go('in')}>Back to sign in</button></div>
        </div>
      ) : (
        <form className="entry__side" onSubmit={submit} noValidate>
          {mode === 'forgot' ? <button type="button" className="entry__back" onClick={() => go('in')}><Icon name="chevronLeft" size={16} /> Sign in</button>
            : <Seg label="Account" value={mode} onChange={go} options={[{ value: 'up', label: 'Create account' }, { value: 'in', label: 'Sign in' }]} />}
          <h2>{{ up: 'Set up your church', in: 'Sign in to your church', forgot: 'Set a new password' }[mode]}</h2>
          <p>{{ up: `Free, with ${size(PLANS.free.room)} of storage and ${TRIAL_DAYS} days to try everything.`, in: 'Your plan and storage come with you.', forgot: 'We’ll email you a link to set a new one.' }[mode]}</p>
          <div className="entry__rows">
            {mode === 'up' && field('name', 'Church', name, setName, { autoComplete: 'organization', placeholder: 'Your church’s name', maxLength: 60 })}
            {field('email', 'Email', email, setEmail, { type: 'email', autoComplete: 'email', inputMode: 'email', placeholder: 'name@church.org' })}
            {mode !== 'forgot' && field('pass', 'Password', pass, setPass, { type: show ? 'text' : 'password', autoComplete: PREVIEW ? 'off' : mode === 'up' ? 'new-password' : 'current-password', placeholder: mode === 'up' ? '8 characters or more' : '' },
              pass ? <button type="button" className="plan-link" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button>
                : mode === 'in' && <button type="button" className="plan-link" onClick={() => go('forgot')}>Forgot it?</button>)}
          </div>
          <button className="btn btn--solid entry__go">{{ up: 'Create account', in: 'Sign in', forgot: 'Send the link' }[mode]}</button>
          {PREVIEW && <p className="entry__try">Preview: no account is made. Don’t type a real password.</p>}
        </form>
      )}
    </div>
  )
}

/** The comparison, the upgrade message and the account, in one panel that slides in over whatever is open. */
export function Plans({ notify, church }: { notify: (m: string) => void; church: string }) {
  const { ask: now } = usePlan(), box = useRef<HTMLDialogElement>(null), last = useRef(now), close = () => box.current?.close()
  useEffect(() => {
    if (!now || box.current?.open) return
    box.current?.showModal()
    if (matchMedia('(hover: hover)').matches) box.current?.querySelector('input')?.focus() // on a phone the keyboard would cover it
  }, [now])
  if (!ON) return null
  const what = now ?? last.current // still there while the panel slides away
  last.current = what
  const account = typeof what === 'object' && 'account' in what ? what : undefined
  return (
    <dialog ref={box} className="side" aria-label={what === 'plans' ? 'Plans' : account ? 'Account' : 'Upgrade'} onClose={() => open()} onKeyDown={e => e.stopPropagation()} onClick={e => { if (e.target === e.currentTarget) close() }}>
      {what && <div className="side__in">
        <button className="sheet__close" onClick={close} aria-label="Close"><Icon name="x" size={18} /></button>
        {what === 'plans' ? <Compare notify={notify} close={close} /> : account ? <Account mode={account.account} then={account.then} church={church} notify={notify} close={close} /> : <Upgrade what={what as Feature} notify={notify} close={close} />}
      </div>}
    </dialog>
  )
}

/** Counts the minutes the AI listens, warns once when little is left, and turns it off at the limit. */
export function usePlanClock(listening: boolean, stop: () => void, notify: (m: string) => void) {
  const now = useRef({ stop, notify })
  now.current = { stop, notify }
  useEffect(() => {
    if (!ON || !listening) return
    let at = Date.now()
    const count = () => {
      const minutes = (Date.now() - at) / 60_000, u = listened(minutes)
      at = Date.now()
      if (u === 'low') now.current.notify('Most of your AI hours are used. See Settings › Plan')
      if (u === 'stop') { now.current.stop(); ask('ai') }
    }
    const t = setInterval(count, 15_000)
    return () => { clearInterval(t); count() }
  }, [listening])
}
