import { useEffect, useRef, useState } from 'react'
import { Screen } from './Screen'
import { onAir, QUALITY, setup, streamApi } from './stream'
import { useLive } from './store'
import { mainScreen } from './views'

declare const MediaStreamTrackProcessor: new (o: { track: MediaStreamTrack }) => { readable: ReadableStream }

/** The stream's own picture: the main screen again, in a window that films itself. The desktop app keeps it out of sight; a browser shows it, because only a click there may start filming. */
export function Broadcast() {
  const live = useLive(), [s] = useState(setup), [going, setGoing] = useState(false), [problem, setProblem] = useState(''), busy = useRef(false)
  const desktop = navigator.userAgent.includes('Electron')
  const go = async () => {
    if (busy.current) return
    busy.current = true
    setProblem('')
    const q = QUALITY[s.quality]
    let film: MediaStream | undefined, mic: MediaStream | undefined
    const stop = (text = '') => {
      for (const t of [...film?.getTracks() ?? [], ...mic?.getTracks() ?? []]) t.stop()
      if (text) opener?.dispatchEvent(new CustomEvent('sc-stream', { detail: text }))
      close()
    }
    try {
      film = await navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: q.width }, height: { ideal: q.height }, frameRate: 30 }, audio: { suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false } as MediaTrackConstraints, ...{ preferCurrentTab: true } })
      if (s.input !== 'none') mic = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: s.input ? { exact: s.input } : undefined, channelCount: { ideal: 2 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        .catch(e => { throw new Error(e.name === 'NotAllowedError' ? 'The microphone was not allowed' : 'The sound input is not plugged in. Choose another one') })
      const ctx = new AudioContext({ sampleRate: 48000 }), out = ctx.createMediaStreamDestination(), still = ctx.createConstantSource()
      out.channelCount = 2
      still.offset.value = 0; still.connect(out); still.start() // the sites need sound all the time, even silent
      if (mic) ctx.createMediaStreamSource(mic).connect(out)
      if (s.videoSound && film.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(film.getAudioTracks())).connect(out)
      await ctx.resume()
      const id = crypto.randomUUID(), started = await streamApi('/start', { id, format: { width: q.width, height: q.height, fps: 30, bitrate: q.bitrate }, sites: Object.fromEntries(onAir(s).map(n => [n, s[n].key.trim()])) })
      if (!started?.on) throw new Error('Check the stream key')
      addEventListener('pagehide', () => void streamApi('/stop'))
      const video = new MediaStreamTrackProcessor({ track: film.getVideoTracks()[0] }).readable, audio = new MediaStreamTrackProcessor({ track: out.stream.getAudioTracks()[0] }).readable
      const w = new Worker(new URL('./stream.worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = ({ data }) => stop(data.problem === 'closed' ? 'The stream window stopped sharing' : data.problem ? `The stream stopped: ${data.problem}` : '')
      w.postMessage({ id, video, audio, width: q.width, height: q.height, fps: 30, bitrate: q.bitrate }, [video, audio] as unknown as Transferable[])
      setGoing(true)
    } catch (e) {
      busy.current = false
      for (const t of [...film?.getTracks() ?? [], ...mic?.getTracks() ?? []]) t.stop()
      const text = (e as Error).name === 'NotAllowedError' ? 'Press Share so the stream can see this window' : (e as Error).message
      if (desktop) return stop(text)
      setProblem(text)
    }
  }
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
