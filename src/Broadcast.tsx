import { useEffect, useRef, useState } from 'react'
import { Screen } from './Screen'
import { onAir, QUALITY, relayLine, SAVED, type Setup, setup, streamApi, streamWay } from './stream'
import { type Live, useLive } from './store'
import { asLook, myLook } from './over'
import { mainScreen } from './views'

declare const MediaStreamTrackProcessor: new (o: { track: MediaStreamTrack }) => { readable: ReadableStream }

const say = (text: string) => opener?.dispatchEvent(new CustomEvent('sc-stream', { detail: text }))

/** The church sound (one input, whichever camera is showing) and the videos' own sound, mixed. Every control works while live. */
function mixer(film: MediaStream) {
  const ctx = new AudioContext({ sampleRate: 48000 }), out = ctx.createMediaStreamDestination(), still = ctx.createConstantSource()
  const church = ctx.createGain(), wait = ctx.createDelay(1), videos = ctx.createGain(), cap = ctx.createDynamicsCompressor()
  out.channelCount = 2
  still.offset.value = 0; still.connect(out); still.start() // the sites need sound all the time, even silent
  cap.threshold.value = -3; cap.knee.value = 0; cap.ratio.value = 20; cap.attack.value = 0.002; cap.release.value = 0.2 // turned up too far, it still doesn't break up
  church.connect(wait).connect(cap).connect(out); videos.connect(cap)
  if (film.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(film.getAudioTracks())).connect(videos)
  let mic: MediaStream | undefined, from: MediaStreamAudioSourceNode | undefined, turn = 0
  const close = () => { from?.disconnect(); mic?.getTracks().forEach(t => t.stop()); mic = from = undefined }
  const open = async (input: string) => {
    const mine = ++turn
    if (input === 'none') return close()
    const got = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: input ? { exact: input } : undefined, channelCount: { ideal: 2 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      .catch(e => { throw new Error(e.name === 'NotAllowedError' ? 'The microphone was not allowed' : 'The sound input is not plugged in. Choose another one') })
    if (mine !== turn) return got.getTracks().forEach(t => t.stop())
    close()
    mic = got; from = ctx.createMediaStreamSource(got); from.connect(church)
    got.getAudioTracks()[0].onended = () => { say('The stream lost its sound input. Check the cable. It comes back by itself.'); again(input) }
  }
  /** Unplugged: tries until the input is back or another one is chosen. */
  const again = (input: string) => { const mine = turn; setTimeout(() => { if (mine === turn) open(input).catch(() => again(input)) }, 2000) }
  const set = (s: Setup) => {
    const to = (p: AudioParam, v: number) => p.setTargetAtTime(v, ctx.currentTime, 0.03)
    to(church.gain, s.muted ? 0 : s.volume / 100); to(videos.gain, s.videoSound ? s.videoVolume / 100 : 0); to(wait.delayTime, s.delay / 1000)
    church.channelCountMode = s.mono ? 'explicit' : 'max'; church.channelCount = s.mono ? 1 : 2
  }
  return { ctx, out, open, again, set, close }
}

/** Waits until what is live really shows in this new window, or viewers would first see black while the camera or video loads. Not for ever: a camera may be unplugged. */
export async function showing(live: () => Live | null) {
  for (const end = Date.now() + 5000; Date.now() < end; await new Promise(r => setTimeout(r, 100))) {
    const on = live(), media = on?.mode === 'normal' && ['media', 'camera', 'web'].includes((on.under ?? on.slide)?.kind ?? '')
    if (media && !document.querySelector('.screen__media:not(.is-off):not(.web-cover)')) continue
    if ([...document.querySelectorAll('.screen video, .screen img')].every(e => e instanceof HTMLVideoElement ? e.readyState > 1 : (e as HTMLImageElement).complete)) break
  }
  // A still screen is not filmed again, so one dot in the corner changes: that picture is the first one viewers get.
  const dot = document.body.appendChild(document.createElement('i'))
  dot.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;z-index:99;background:#111'
  await new Promise(r => setTimeout(r, 250))
  dot.remove()
}

/** The stream's own picture: the main screen again, in a window that films itself. The desktop app keeps it out of sight; a browser shows it, because only a click there may start filming. */
export function Broadcast() {
  const all = useLive(), live = asLook(all, myLook(all)), [s, setS] = useState(setup), mix = useRef<ReturnType<typeof mixer>>(undefined), [going, setGoing] = useState(false), [problem, setProblem] = useState(''), busy = useRef(false), shown = useRef(live)
  shown.current = live
  const desktop = navigator.userAgent.includes('Electron')
  const go = async () => {
    if (busy.current) return
    busy.current = true
    setProblem('')
    const q = QUALITY[s.quality]
    let film: MediaStream | undefined
    const w = new Worker(new URL('./stream.worker.ts', import.meta.url), { type: 'module' }), size = { width: q.width, height: q.height, fps: 30, bitrate: q.bitrate }
    const chip = new Promise<boolean>(ok => { w.onmessage = ({ data }) => ok(data.chip) })
    w.postMessage({ test: size })
    const quit = () => { film?.getTracks().forEach(t => t.stop()); mix.current?.close(); mix.current = undefined }
    const stop = (text = '') => {
      quit()
      if (text) say(text)
      close()
    }
    try {
      film = await navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: q.width }, height: { ideal: q.height }, frameRate: 30 }, audio: { suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false } as MediaTrackConstraints, ...{ preferCurrentTab: true } })
      const video = new MediaStreamTrackProcessor({ track: film.getVideoTracks()[0] }).readable // at once: it keeps the newest picture
      const { ctx, out, open, set } = mix.current = mixer(film)
      set(s)
      await open(s.input)
      await ctx.resume()
      const good = (await Promise.all([chip, showing(() => shown.current)]))[0]
      const id = crypto.randomUUID(), sites = Object.fromEntries(onAir(s).map(n => [n, s[n].key.trim()])), web = await streamWay() === 'web', started = web ? { on: true } : await streamApi('/start', { id, format: size, sites })
      if (!started?.on) throw new Error('Check the stream key')
      addEventListener('pagehide', () => void streamApi('/stop'))
      const audio = new MediaStreamTrackProcessor({ track: out.stream.getAudioTracks()[0] }).readable
      w.onmessage = ({ data }) => stop(data.problem === 'closed' ? 'The stream window stopped sharing' : data.problem ? `The stream stopped: ${data.problem}` : '')
      w.postMessage({ id, video, audio, ...size, chip: good, relay: web ? { line: relayLine(id), sites } : undefined }, [video, audio] as unknown as Transferable[])
      setGoing(true)
    } catch (e) {
      busy.current = false
      w.terminate()
      quit()
      const text = (e as Error).name === 'NotAllowedError' ? 'Press Share so the stream can see this window' : (e as Error).message
      if (desktop) return stop(text)
      setProblem(text)
    }
  }
  useEffect(() => { // the sound controls in the main window
    const on = (e: StorageEvent) => { if (e.key === SAVED) setS(setup()) }
    addEventListener('storage', on)
    return () => removeEventListener('storage', on)
  }, [])
  useEffect(() => mix.current?.set(s), [s])
  useEffect(() => { mix.current?.open(s.input).catch(e => { say(e.message); mix.current?.again(s.input) }) }, [s.input])
  const run = useRef(go)
  run.current = go
  useEffect(() => { (window as unknown as { scGo: () => void }).scGo = () => void run.current() }, []) // the desktop app starts it (electron/main.mjs)
  return (
    <div className="fullscreen">
      <Screen {...mainScreen(live, !s.videoSound)} />
      {!going && !desktop && <div className="cast-start"><button className="btn btn--live" onClick={go}>Start stream</button><p>{problem || 'Then press Share. Keep this window open while you stream.'}</p></div>}
    </div>
  )
}
