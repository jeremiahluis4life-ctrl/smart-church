import { useEffect, useRef, useState } from 'react'
import { uid, type Settings, type Theme } from './data'
import { blobToDataUrl, download, media, progress, savedKeys, useMediaUrl, type MediaInfo } from './store'
import { Icon, type IconName } from './icons'
import { SoundCheck, SoundGuide } from './SoundCheck'
import type { useListener } from './listening'
import { allowed, ask, type Feature, ON } from './plan'
import { PlanTab, roomFor, Tag } from './Plans'
import { Seg, Select, Toggle } from './ui'

export type Usage = { songId: string; title: string; ccli?: string; date: string }

export function SettingsPanel({ settings, setSettings, usage, setUsage, setMediaList, notify, listener, open, tab, setTab }: {
  tab: string
  setTab: (id: string) => void
  listener: ReturnType<typeof useListener>
  open: boolean
  settings: Settings
  setSettings: (f: (s: Settings) => Settings) => void
  themes: Theme[]
  usage: Usage[]
  setUsage: (u: Usage[]) => void
  setMediaList: (f: (m: MediaInfo[]) => MediaInfo[]) => void
  notify: (m: string) => void
}) {
  const set = (p: Partial<Settings>) => setSettings(s => ({ ...s, ...p }))
  const logoFile = useRef<HTMLInputElement>(null)
  const restoreFile = useRef<HTMLInputElement>(null)
  const [server, setServer] = useState<{ pin: string; urls: string[] } | null>(null)

  useEffect(() => {
    fetch('/api/info').then(r => (r.ok ? r.json() : null)).then(setServer, () => setServer(null))
  }, [])


  const backup = async () => {
    try {
      const data: Record<string, unknown> = { app: 'smart-church', version: 1, saved: Object.fromEntries(savedKeys().map(k => [k, localStorage.getItem(k)])) }
      const rows = await media.all()
      const files = []
      for (const [i, r] of rows.entries()) {
        progress.set({ label: `Packing media ${i + 1} of ${rows.length}`, value: i / Math.max(rows.length, 1) })
        files.push({ ...r, blob: await blobToDataUrl(r.blob) })
      }
      data.media = files
      download(`smart-church-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data))
      progress.set({ label: 'Backup saved', value: 1 })
      progress.done()
    } catch {
      progress.set(null)
      notify('Backup failed. The disk may be full.')
    }
  }

  const restore = async (f?: File) => {
    if (!f) return
    try {
      const data = JSON.parse(await f.text())
      if (data.app !== 'smart-church') throw new Error('not a backup')
      const rows: { id: string; name: string; type: string; tag?: MediaInfo['tag']; blob: string }[] = data.media ?? []
      for (const [i, r] of rows.entries()) {
        progress.set({ label: `Restoring media ${i + 1} of ${rows.length}`, value: i / Math.max(rows.length, 1) })
        await media.put({ ...r, blob: await (await fetch(r.blob)).blob() })
      }
      for (const [k, v] of Object.entries(data.saved as Record<string, string>)) if (k.startsWith('sc1:') && typeof v === 'string') localStorage.setItem(k, v)
      progress.set({ label: 'Restored. Reloading…', value: 1 })
      setTimeout(() => location.reload(), 600)
    } catch {
      progress.set(null)
      notify('That file isn’t a SMΛT Church backup.')
    }
  }

  const csv = () => {
    const rows = [['Date', 'Title', 'CCLI Song #'], ...usage.map(u => [u.date, u.title, u.ccli ?? ''])]
    download('song-usage.csv', rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv')
  }
  const counts = Object.values(usage.reduce<Record<string, { title: string; ccli?: string; n: number; last: string }>>((acc, u) => {
    const a = (acc[u.songId] ??= { title: u.title, ccli: u.ccli, n: 0, last: u.date })
    a.n++
    a.last = u.date > a.last ? u.date : a.last
    return acc
  }, {})).sort((a, b) => b.n - a.n)


  const sections: { id: string; label: string; icon: IconName }[] = [
    ...(ON ? [{ id: 'plan', label: 'Plan', icon: 'card' } as const] : []),
    { id: 'church', label: 'Church', icon: 'bookmark' },
    { id: 'present', label: 'Presenting', icon: 'monitor' },
    { id: 'ai', label: 'AI', icon: 'speak' },
    { id: 'ccli', label: 'Songs & CCLI', icon: 'message' },
    { id: 'bibles', label: 'Bibles', icon: 'bookmark' },
    { id: 'connect', label: 'Remote & OBS', icon: 'send' },
    { id: 'usage', label: 'Usage report', icon: 'copy' },
    { id: 'backup', label: 'Backup', icon: 'download' },
    { id: 'keys', label: 'Keyboard', icon: 'grip' },
  ]
  const transitions = ['fade', 'cut', 'slide', 'zoom', 'blur'] as const

  return (
    <div className="settings">
      <nav className="settings__nav" aria-label="Settings sections">
        {sections.map(s => (
          <button key={s.id} className={tab === s.id ? 'is-on' : ''} aria-current={tab === s.id} onClick={() => setTab(s.id)}>
            <Icon name={s.icon} /> <span>{s.label}</span>
          </button>
        ))}
      </nav>

      <div className="settings__body" key={tab}>
        {tab === 'plan' && <PlanTab church={settings.churchName} />}

        {tab === 'church' && (
          <Group title="Church">
            <Row label="Appearance" hint="System follows this computer’s light or dark mode.">
              <Seg label="Appearance" value={settings.ui} onChange={ui => set({ ui })} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
            </Row>
            <Row label="Church name" hint="Shown on the logo screen when no logo is uploaded." stack>
              <input className="field" value={settings.churchName} onChange={e => set({ churchName: e.target.value })} aria-label="Church name" placeholder="Church name" />
            </Row>
            <Row label="Logo" hint="Shown when you press Logo (L). PNG with a transparent background looks best." stack>
              <LogoPreview id={settings.logoId} name={settings.churchName} />
              <div className="logo-actions">
              <button className="btn btn--ghost btn--sm" onClick={() => logoFile.current?.click()}><Icon name="folder" size={14} /> {settings.logoId ? 'Change logo' : 'Upload logo'}</button>
              {settings.logoId && <button className="btn btn--ghost btn--sm" onClick={() => set({ logoId: undefined })}>Remove</button>}
              </div>
              <input ref={logoFile} type="file" accept="image/*" hidden onChange={async e => {
                const f = e.target.files?.[0]
                if (!f || !(await roomFor(f.size))) return
                const id = uid()
                await media.put({ id, name: f.name, type: f.type, blob: f, tag: 'logo' })
                setMediaList(m => [...m, { id, name: f.name, type: f.type, tag: 'logo' }])
                set({ logoId: id })
                e.target.value = ''
              }} />
            </Row>
            <Row label="Logo position" hint="Where the logo sits on the screen when you press Logo.">
              <Select label="Logo position" value={settings.logoPosition ?? 'top-right'} onChange={logoPosition => set({ logoPosition })} options={[
                { value: 'top-right', label: 'Top right' }, { value: 'top-left', label: 'Top left' }, { value: 'bottom-right', label: 'Bottom right' }, { value: 'bottom-left', label: 'Bottom left' }, { value: 'center', label: 'Center, large' },
              ]} />
            </Row>
            <Row label="Logo size" hint="How big the logo is on the screen.">
              <span className="size-slider">
                <input type="range" min={40} max={200} step={5} value={settings.logoSize ?? 100} onChange={e => set({ logoSize: Number(e.target.value) })} aria-label="Logo size" />
                <output>{settings.logoSize ?? 100}%</output>
              </span>
            </Row>
            <Row label="Hide YouTube controls" hint="Takes YouTube’s buttons and progress bar off the screen. Play and pause from the Live panel instead.">
              <Toggle checked={!settings.videoControls} onChange={hide => set({ videoControls: !hide })} label="Hide YouTube controls" />
            </Row>
          </Group>
        )}

        {tab === 'present' && (
          <Group title="Presenting">
            <Row label="Transition" hint="How one slide changes to the next.">
              <Select label="Transition" value={settings.transition} onChange={transition => set({ transition })} options={transitions.map(v => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))} />
            </Row>
            <Row label="Reduce motion" hint="Announcements and backgrounds stay still and slides cut instead of fading. Turn on if the projector computer ignores the system setting.">
              <Toggle label="Reduce motion" checked={!!settings.reduceMotion} onChange={reduceMotion => set({ reduceMotion })} />
            </Row>
            <Row label="Preview before live" hint="Clicking a slide previews it; press Enter to send it live.">
              <Toggle label="Preview before live" checked={settings.previewFirst} onChange={previewFirst => set({ previewFirst })} />
            </Row>
          </Group>
        )}

        {tab === 'ai' && (
          <>
            <Group title="AI listening" f="ai">
              <SoundCheck listener={listener} open={open} row={Row} />
              <Row label="When the AI hears a verse" hint={settings.listenWrite ? 'You control the Bible, songs and slides yourself. The AI only writes the sermon down, and you can still record it.' : settings.listenLive ? 'It goes on the screen at once.' : 'It waits in Preview until you send it. A verse already on the screen still follows the reader.'}>
                <Seg label="When the AI hears a verse" value={settings.listenWrite ? 'write' : settings.listenLive ? 'live' : 'preview'} onChange={v => set(v === 'write' ? { listenWrite: true } : { listenWrite: false, listenLive: v === 'live' })}
                  options={[{ value: 'live', label: 'Go live' }, { value: 'preview', label: 'Preview first' }, { value: 'write', label: 'Leave it to me' }]} />
              </Row>
              <Row label="Show transcription" hint="The words the AI hears, at the bottom of this window. When off, it still listens and finds scriptures in the background.">
                <Toggle label="Show transcription" checked={!settings.hideHeard} onChange={show => set({ hideHeard: !show })} />
              </Row>
            </Group>
            <Group title="Connect your sound"><SoundGuide /></Group>
          </>
        )}

        {tab === 'ccli' && (
          <Group title="Songs & CCLI">
            <Row label="Song credits" hint="Title, author and copyright on the slides.">
              <Select label="Song credits" value={settings.copyright} onChange={copyright => set({ copyright })} options={[{ value: 'first', label: 'First slide' }, { value: 'all', label: 'Every slide' }, { value: 'none', label: 'Hidden' }]} />
            </Row>
            <Row label="CCLI license #" hint="Applies to songs added from now on.">
              <input className="field field--short" value={settings.ccliLicense} onChange={e => set({ ccliLicense: e.target.value.replace(/\D/g, '') })} placeholder="e.g. 1234567" aria-label="CCLI license number" inputMode="numeric" />
            </Row>
          </Group>
        )}

        {tab === 'bibles' && (
          <Group title="Bibles">
            <Row label="API.Bible key" hint="Unlocks licensed versions your key covers, such as Amplified, NLT and The Message. Stored only on this computer." stack>
              <ApiKeyField value={settings.apiBibleKey ?? ''} onChange={apiBibleKey => set({ apiBibleKey })} />
            </Row>
            <p className="set-note">Built in and offline: KJV and WEB. To use a version your church has licensed (for example NKJV), open the Bible tab, choose the version button, then <b>Import Bible file</b> (OSIS, Zefania or USFX). Licensed text shows its copyright notice on the first slide.</p>
          </Group>
        )}

        {tab === 'connect' && (
          <Group title="Remote & OBS">
            {server && (
              <>
                <Row label="Remote PIN" hint="Phones and Stream Deck need this."><strong className="pin">{server.pin}</strong></Row>
                <Row label="Phone remote" hint="Open on any phone on the church Wi-Fi." stack>{server.urls.map(u => <Copy key={u} text={`${u}/?view=remote`} notify={notify} />)}</Row>
              </>
            )}
            {!server && <p className="set-note">OBS gets slides from the SMΛT Church Windows app, so keep the app open on this computer while you stream. These addresses work in OBS as soon as it is open.</p>}
            {([['OBS full slides', 'output', 'obs'], ['OBS lyrics overlay', 'lower', 'lower'], ['OBS stage display', 'stage', 'stage']] as const).map(([label, view, f]) => (
              // The Windows app always serves on port 5174, so the address is the same with or without it open here.
              <Row key={view} label={label} f={f} hint={view === 'output' ? 'Easier: Show in OBS, under More › Stream, which also carries cameras and uploads. This address shows slides only.' : 'In OBS: Sources › + › Browser, paste this, set 1920 × 1080.'} stack><Copy text={`${server?.urls[0]?.replace(/\/\/[^:]+/, '//localhost') ?? 'http://localhost:5174'}/?view=${view}`} f={f} notify={notify} /></Row>
            ))}
            {server && <Row label="Stream Deck / Companion" f="deck" hint="HTTP GET; also prev, black, clear, logo." stack><Copy text={`/api/cmd/next?pin=${server.pin}`} f="deck" notify={notify} /></Row>}
            <Row label="MIDI control" f="deck" hint="C4 next · B3 back · C♯4 black · D4 clear · D♯4 logo">
              <Toggle label="MIDI control" checked={settings.midi && allowed('deck')} onChange={midi => { if (ask('deck')) set({ midi }) }} />
            </Row>
          </Group>
        )}

        {tab === 'usage' && (
          <Group title="Usage report" f="report">
            {counts.length ? (
              <>
                <div className="report-wrap">
                  <table className="report">
                    <thead><tr><th>Song</th><th>CCLI #</th><th>Times</th><th>Last used</th></tr></thead>
                    <tbody>{counts.map(c => <tr key={c.title + c.ccli}><td>{c.title}</td><td>{c.ccli ?? '—'}</td><td>{c.n}</td><td>{c.last}</td></tr>)}</tbody>
                  </table>
                </div>
                <div className="set-actions">
                  <button className="btn btn--ghost btn--sm" onClick={() => ask('report') && csv()}><Icon name="download" /> Export CSV for CCLI</button>
                  <button className="btn btn--ghost btn--sm" onClick={() => setUsage([])}>Clear</button>
                </div>
              </>
            ) : <p className="set-note">Songs are logged here the first time they go live each day.</p>}
          </Group>
        )}

        {tab === 'backup' && (
          <Group title="Backup">
            <Row label="Save backup" hint="Songs, programs, styles, settings and media in one file."><button className="btn btn--ghost btn--sm" onClick={backup}><Icon name="download" /> Save</button></Row>
            <Row label="Restore" hint="Replaces what’s here with the backup.">
              <button className="btn btn--ghost btn--sm" onClick={() => restoreFile.current?.click()}><Icon name="folder" /> Choose file</button>
              <input ref={restoreFile} type="file" accept=".json,application/json" hidden onChange={e => restore(e.target.files?.[0])} />
            </Row>
          </Group>
        )}

        {tab === 'keys' && (
          <Group title="Keyboard">
            <dl className="keys">
              {[['→ ↓ Space PgDn', 'Next slide'], ['← ↑ PgUp', 'Previous slide'], ['Enter', 'Send preview live'], ['B', 'Black screen'], ['C', 'Clear text'], ['L', 'Logo'], ['P', 'Play / pause video'], ['Esc', 'Close panels']].map(([k, v]) => (
                <div key={k}><dt>{k.split(' ').map(x => <kbd key={x}>{x}</kbd>)}</dt><dd>{v}</dd></div>
              ))}
            </dl>
            <p className="set-note">Presenter clickers work too (they send PgUp/PgDn).</p>
          </Group>
        )}
      </div>
    </div>
  )
}

const Group = ({ title, f, children }: { title: string; f?: Feature; children: React.ReactNode }) => (
  <section className="set-group"><h3>{title}{f && <Tag f={f} />}</h3><div className="set-card">{children}</div></section>
)

function Row({ label, hint, children, stack, f }: { label: string; hint?: string; f?: Feature; children: React.ReactNode; stack?: boolean }) {
  return (
    <div className={`set-row ${stack ? 'set-row--stack' : ''}`}>
      <div className="set-row__text"><span>{label}{f && <Tag f={f} />}</span>{hint && <small>{hint}</small>}</div>
      <div className="set-row__control">{children}</div>
    </div>
  )
}

function Copy({ text, f, notify }: { text: string; f?: Feature; notify: (m: string) => void }) {
  return (
    <button className="copy" onClick={() => (!f || ask(f)) && navigator.clipboard?.writeText(text).then(() => notify('Copied'), () => notify('Select the text to copy it'))}>
      <code>{text}</code><Icon name="copy" size={14} />
    </button>
  )
}

function ApiKeyField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [show, setShow] = useState(false)
  return (
    <div className="key-field">
      <input className="field" type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value.trim())} placeholder="Paste your key from rest.api.bible" aria-label="API.Bible key" autoComplete="off" spellCheck={false} />
      <button className="btn btn--ghost btn--sm" type="button" onClick={() => setShow(v => !v)}>{show ? 'Hide' : 'Show'}</button>
    </div>
  )
}

/** How the logo screen will look: the uploaded logo, or the church name when there's none. */
function LogoPreview({ id, name }: { id?: string; name: string }) {
  const url = useMediaUrl(id)
  return (
    <div className="logo-preview" aria-label="Logo screen preview">
      {id && url ? <img src={url} alt="Church logo" /> : <span>{name || 'SMΛT Church'}</span>}
    </div>
  )
}
