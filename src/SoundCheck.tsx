// Settings → AI: pick the input, see how strong the sound is, test what the AI hears, and how to plug a church's sound in.
import { ask } from './plan'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { useListener } from './listening'
import { useSaved } from './store'
import { Alert, Seg, Select, Liquid } from './ui'

type Listener = ReturnType<typeof useListener>

export function SoundCheck({ listener, open, row: Row }: { listener: Listener; /** Settings is on screen */ open: boolean; row: (p: { label: string; hint?: string; children: ReactNode; stack?: boolean }) => ReactNode }) {
  const [input, setInput] = useSaved('listenInput', '')
  // The same listening as in a service, but what it finds goes nowhere near the screen.
  const test = useListener({ onVerse: () => {}, test: true })
  const running = listener.status === 'listening', testing = test.status === 'listening'
  const on = open && (running || testing)
  const { stop } = test
  useEffect(() => { if (!open || running) stop() }, [open, running]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!testing) return; const t = setTimeout(stop, 180_000); return () => clearTimeout(t) }, [testing]) // eslint-disable-line react-hooks/exhaustive-deps
  const [since, setSince] = useState(0) // finds from before this test don't count

  const heard = running ? listener : test
  const last = heard.lines.at(-1), found = heard.lines.findLast(l => l.found && l.id >= since)
  const words = heard.interim || (last && last.id >= since ? last.text : '')
  const problem = heard.status === 'error' || on ? heard.error : ''

  const pick = (id: string) => {
    setInput(id)
    if (running) listener.start(id || undefined)
    else if (testing) { setSince(Date.now()); test.start(id || undefined) }
  }

  return (
    <>
      <Row label="AI input" hint="Where the AI hears the preacher from. A new cable or microphone shows up here as soon as it’s plugged in.">
        <InputPicker value={input} onChange={pick} fresh={on} />
      </Row>
      <Row label="Sound test" hint={running ? 'AI listening is on. This is what it hears right now.' : 'Say “John 3 verse 16” into the preacher’s microphone. Nothing goes on the screen.'} stack>
        <div className="sound">
          {!running && (
            <button className="btn btn--ghost btn--sm" onClick={() => { if (testing) return stop(); if (!ask('ai')) return; setSince(Date.now()); test.start(input || undefined) }}>
              <Icon name="mic" size={14} /> {testing ? 'Stop test' : 'Test the sound'}
            </button>
          )}
          {on && !problem && <Meter input={input} />}
          <div aria-live="polite">
            {problem ? <Alert key={problem} icon="mic" text={problem} />
              : on && (
                <>
                  <p className="sound__words">{!heard.ready ? 'Getting ready…' : words ? `“${words}”` : 'Waiting for words…'}</p>
                  {found && <p className="sound__found"><Icon name="check" size={14} /> Found {found.found}</p>}
                </>
              )}
          </div>
        </div>
      </Row>
    </>
  )
}

export function InputPicker({ value, onChange, fresh, label = 'AI input', none }: { label?: string; /** Can also be nothing at all. */ none?: boolean; value: string; onChange: (id: string) => void; /** names appear once the microphone is allowed */ fresh: boolean }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    const md = navigator.mediaDevices
    const load = () => { md?.enumerateDevices().then(d => setDevices(d.filter(x => x.kind === 'audioinput' && x.deviceId && x.deviceId !== 'default' && x.deviceId !== 'communications'))).catch(() => {}) }
    load()
    md?.addEventListener('devicechange', load)
    return () => md?.removeEventListener('devicechange', load)
  }, [fresh])
  const gone = value && value !== 'none' && devices.length && !devices.some(d => d.deviceId === value)
  return <Select label={label} value={value} onChange={onChange} options={[{ value: '', label: 'Default input' }, ...(none ? [{ value: 'none', label: 'No microphone' }] : []), ...devices.map((d, i) => ({ value: d.deviceId, label: d.label || `Sound input ${i + 1}` })), ...(gone ? [{ value, label: 'Not plugged in' }] : [])]} />
}

const SAYS = {
  none: ['No sound', 'Nothing is coming in. Ask someone to speak, then check the cable and the AI input above.'],
  low: ['Too quiet', 'Turn up the output that feeds this computer, or bring the microphone closer.'],
  good: ['Good', 'The AI can hear this well.'],
  high: ['Too loud', 'The sound is breaking up. Turn down the output that feeds this computer.'],
} as const

/** The sound as it arrives, before the app levels it: that's what the church can fix. */
export function Meter({ input, gain = 1, tips }: { input: string; /** the volume set in the app */ gain?: number; /** said in place of the words about the AI */ tips?: Record<keyof typeof SAYS, string> }) {
  const [now, setNow] = useState<{ bar: number; is: keyof typeof SAYS }>({ bar: 0, is: 'none' }), [plugs, setPlugs] = useState(0), by = useRef(gain)
  by.current = gain
  useEffect(() => { // plugged back in
    const md = navigator.mediaDevices, on = () => setPlugs(n => n + 1)
    md.addEventListener('devicechange', on)
    return () => md.removeEventListener('devicechange', on)
  }, [])
  useEffect(() => {
    let done = () => {}, off = false
    navigator.mediaDevices.getUserMedia({ audio: { deviceId: input ? { exact: input } : undefined, channelCount: { ideal: 2 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(stream => {
      const ctx = new AudioContext(), split = ctx.createChannelSplitter(2)
      ctx.createMediaStreamSource(stream).connect(split)
      const sides = [0, 1].map(i => { const a = ctx.createAnalyser(); split.connect(a, i); return a }), d = new Float32Array(2048)
      let voice = 0, clipped = 0, heard = 0
      const t = setInterval(() => {
        let rms = 0, peak = 0
        for (const a of sides) {
          a.getFloatTimeDomainData(d)
          let s = 0
          for (const x of d) { s += x * x; peak = Math.max(peak, Math.abs(x)) }
          rms = Math.max(rms, Math.sqrt(s / d.length))
        }
        if (rms >= 0.002) { voice = Math.max(rms, voice * 0.6); heard = Date.now() } else if (Date.now() - heard > 500) voice = 0 // the gaps between words don't count as no sound
        if (peak > 0.985) clipped = Date.now()
        const loud = voice * by.current
        rms *= by.current
        setNow({ bar: Math.max(0, Math.min(1, 1 + Math.log10(rms || 1e-6) / 3)), is: Date.now() - clipped < 400 ? 'high' : voice < 0.002 ? 'none' : loud < 0.012 ? 'low' : 'good' })
      }, 50)
      done = () => { clearInterval(t); ctx.close().catch(() => {}); stream.getTracks().forEach(x => x.stop()) }
      if (off) done()
    }).catch(() => {}) // the test itself says when the input can't be opened
    return () => { off = true; done() }
  }, [input, plugs])
  const [title, tip] = SAYS[now.is]
  return (
    <div className={`sound__meter is-${now.is}`}>
      <Liquid p={now.bar} />
      <p role="status"><b>{title}</b> {tips?.[now.is] ?? tip}</p>
    </div>
  )
}

const SETUPS = {
  desk: {
    label: 'Sound desk', path: ['Preacher’s microphone', 'Sound desk', 'USB cable or box', 'This computer'],
    steps: [
      <><b>Send voices only.</b> On the desk, send just the microphones people speak into, not the whole church sound. Instruments and the choir cover the words.</>,
      'If the desk has a USB socket, run a USB cable from it to this computer.',
      'If it doesn’t, get a USB audio interface (a small box with sound sockets). Run a cable from the desk’s AUX, REC or LINE OUT into the box, and plug the box into this computer.',
      'Pick the desk or box in AI input above. Its name often includes “USB”.',
      'Run the sound test. Turn the output on the desk up or down until it says Good.',
    ],
    note: 'Don’t plug the desk into the laptop’s headphone socket. It’s often the wrong kind, and the sound can break up.',
  },
  speaker: {
    label: 'Loudspeakers', path: ['Preacher’s microphone', 'Loudspeaker', 'USB box', 'This computer'],
    steps: [
      'Look on the back of the loudspeaker for a socket marked LINK, THRU or LINE OUT.',
      'Run a cable from it into a USB audio interface (a small box with sound sockets), and plug the box into this computer.',
      'No such socket? Stand a USB microphone 1 to 2 metres in front of the loudspeaker instead.',
      'Pick the box or microphone in AI input above, then run the sound test.',
    ],
    note: 'A loudspeaker carries the music too, so a cable from the sound desk is better if there is one. Never use a socket that powers another loudspeaker (often marked SPEAKER OUT). It can damage the box.',
  },
  none: {
    label: 'Neither', path: ['Preacher', 'Small wireless microphone', 'USB receiver', 'This computer'],
    steps: [
      'Get a small wireless clip-on microphone with a USB receiver.',
      'Clip it to the preacher’s collar and plug the receiver into this computer. It works alongside any other microphone they use.',
      'Pick it in AI input above, then run the sound test from where the preacher stands.',
    ],
    note: 'Using the laptop’s own microphone? Put the laptop close to the preacher. From across a hall, the AI hears mostly echo.',
  },
} as const

export function SoundGuide() {
  const [kind, setKind] = useSaved<keyof typeof SETUPS>('soundSetup', 'desk')
  const s = SETUPS[kind]
  return (
    <div className="guide">
      <Seg label="What the church has" full value={kind} onChange={setKind} options={(Object.keys(SETUPS) as (keyof typeof SETUPS)[]).map(value => ({ value, label: SETUPS[value].label }))} />
      <ol className="guide__path" aria-label="How the sound travels">{s.path.map(p => <li key={p}>{p}</li>)}</ol>
      <ol className="guide__steps">{s.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
      <p className="guide__note">{s.note}</p>
    </div>
  )
}
