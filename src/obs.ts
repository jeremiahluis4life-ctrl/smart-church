import OBSWebSocket, { EventSubscription, OBSWebSocketError } from 'obs-websocket-js'
import { useCallback, useEffect, useRef, useState } from 'react'

// Talks to OBS Studio 28+ over obs-websocket v5 on the local machine/LAN, so it needs no internet.
/** One sound in OBS's mixer: the church's mixer or microphone, or the computer's own sound. */
export type ObsSound = { name: string; /** percent */ volume: number; muted: boolean; /** ms */ delay: number }
export type ObsState = {
  status: 'off' | 'connecting' | 'on' | 'error'
  error?: string
  /** The connection was lost and it keeps trying. */
  lost?: boolean
  scenes: string[]
  scene?: string
  sounds: ObsSound[]
  streaming: boolean
  /** What OBS is busy with between off and on. */
  phase?: 'starting' | 'stopping' | 'reconnecting'
  /** Pictures are being left out: the internet can't keep up. */
  slow?: boolean
  /** Nothing heard for a while during the stream. */
  quiet?: boolean
  recording: boolean
  streamSince?: number
}

const initial: ObsState = { status: 'off', scenes: [], sounds: [], streaming: false, recording: false }
const say = (text: string) => dispatchEvent(new CustomEvent('sc-stream', { detail: text }))

// Not under the app's usual "sc1:" name, so the password stays out of the backup file, like the stream keys.
const SAVED = 'smat-obs'
type Saved = { url: string; password: string; /** connects by itself */ auto: boolean }
export const savedObs = (): Saved => { try { return { url: 'ws://localhost:4455', password: '', auto: false, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') } } catch { return { url: 'ws://localhost:4455', password: '', auto: false } } }
const save = (s: Saved) => localStorage.setItem(SAVED, JSON.stringify(s))
export const isHere = (url: string) => /^wss?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url.trim())

/** How loud each sound is right now, 0 to 1. It changes 20 times a second, so it stays out of React's state. */
export const obsLevels = new Map<string, number>()

const PICTURE = 'SMΛT Church', LYRICS = 'SMΛT Church lyrics'
/** The window OBS films (src/views.tsx gives it this title). */
export const OBS_TITLE = 'SMΛT Church for OBS'

export function useObs() {
  const obs = useRef(new OBSWebSocket())
  const [state, setState] = useState<ObsState>(initial)
  const now = useRef(state), retry = useRef(0), heard = useRef(0), frames = useRef([0, 0])
  now.current = state
  const patch = (p: Partial<ObsState>) => setState(s => ({ ...s, ...p }))

  /** The sounds OBS is mixing now: the ones it sends a level for. */
  const readSounds = useCallback(async () => {
    const o = obs.current, sounds: ObsSound[] = []
    for (const inputName of [...obsLevels.keys()]) { // a copy: the levels are refilled meanwhile
      try {
        const [v, m, d] = await Promise.all([o.call('GetInputVolume', { inputName }), o.call('GetInputMute', { inputName }), o.call('GetInputAudioSyncOffset', { inputName })])
        sounds.push({ name: inputName, volume: Math.round(v.inputVolumeMul * 100), muted: m.inputMuted, delay: d.inputAudioSyncOffset })
      } catch { /* just removed */ }
    }
    patch({ sounds })
  }, [])

  const connect = useCallback(async (url: string, password = '', /** by itself: no error on the screen while OBS is simply closed */ again = false) => {
    const o = obs.current
    clearTimeout(retry.current)
    if (!again) patch({ status: 'connecting', error: undefined, lost: false })
    try {
      await o.connect(url, password || undefined, { eventSubscriptions: EventSubscription.All | EventSubscription.InputVolumeMeters })
      const [list, stream, record] = await Promise.all([o.call('GetSceneList'), o.call('GetStreamStatus'), o.call('GetRecordStatus')])
      frames.current = [stream.outputSkippedFrames, stream.outputTotalFrames]
      heard.current = 0
      setState({
        ...initial,
        status: 'on',
        scenes: list.scenes.map(s => String(s.sceneName)).reverse(), // OBS lists bottom-up
        scene: list.currentProgramSceneName,
        streaming: stream.outputActive,
        phase: stream.outputReconnecting ? 'reconnecting' : undefined,
        recording: record.outputActive,
        streamSince: stream.outputActive ? Date.now() - stream.outputDuration : undefined,
      })
      save({ url, password, auto: true })
      if (!stream.outputActive) o.call('PressInputPropertiesButton', { inputName: LYRICS, propertyName: 'refreshnocache' }).catch(() => {}) // blank if OBS was opened before this app
      return true
    } catch (e) {
      const code = e instanceof OBSWebSocketError ? e.code : 0, refused = code === 4009 // the wrong password: asking again won't help
      if ((again && !refused) || code === 207) // 207: OBS is still opening
        retry.current = window.setTimeout(() => void connect(url, password, true), 3000)
      else patch({ status: 'error', lost: false, error: refused ? 'password' : e instanceof Error && e.message ? e.message : 'Could not reach OBS' })
      return false
    }
  }, [])

  useEffect(() => {
    const o = obs.current
    const sound = (name: string, p: Partial<ObsSound>) => setState(s => ({ ...s, sounds: s.sounds.map(x => (x.name === name ? { ...x, ...p } : x)) }))
    o.on('CurrentProgramSceneChanged', e => patch({ scene: e.sceneName }))
    o.on('SceneListChanged', e => patch({ scenes: e.scenes.map(s => String(s.sceneName)).reverse() }))
    o.on('InputVolumeChanged', e => sound(e.inputName, { volume: Math.round(e.inputVolumeMul * 100) }))
    o.on('InputMuteStateChanged', e => sound(e.inputName, { muted: e.inputMuted }))
    o.on('InputAudioSyncOffsetChanged', e => sound(e.inputName, { delay: e.inputAudioSyncOffset }))
    o.on('InputVolumeMeters', e => {
      const was = [...obsLevels.keys()].join('\n')
      obsLevels.clear()
      for (const i of e.inputs as { inputName: string; inputLevelsMul: number[][] }[]) if (i.inputName !== PICTURE && i.inputName !== LYRICS) obsLevels.set(i.inputName, Math.min(1, Math.max(0, ...i.inputLevelsMul.map(c => c[1])))) // a new sound's first level can be a nonsense number
      if ([...obsLevels.values()].some(v => v > 0.004)) heard.current = Date.now()
      if ([...obsLevels.keys()].join('\n') !== was) void readSounds()
    })
    o.on('StreamStateChanged', e => {
      const to = e.outputState.replace('OBS_WEBSOCKET_OUTPUT_', ''), was = now.current.phase
      if (to === 'STOPPED' && was === 'starting') say('OBS could not start the stream. Check the stream key in OBS, under Settings, Stream.')
      if (to === 'STOPPED' && was === 'reconnecting') say('The stream stopped. Check the internet, then start it again.')
      if (to === 'STARTED') { heard.current = Date.now(); frames.current = [0, 0] }
      setState(s => ({ ...s, streaming: e.outputActive, phase: to === 'STARTING' ? 'starting' : to === 'STOPPING' ? 'stopping' : to === 'RECONNECTING' ? 'reconnecting' : undefined, streamSince: to === 'STARTED' ? Date.now() : e.outputActive ? s.streamSince : undefined, slow: false, quiet: false }))
    })
    o.on('RecordStateChanged', e => {
      patch({ recording: e.outputActive })
      if (e.outputState === 'OBS_WEBSOCKET_OUTPUT_STOPPED' && e.outputPath) say(`Recording saved: ${e.outputPath}`)
    })
    o.on('ConnectionClosed', () => {
      if (now.current.status !== 'on') return
      obsLevels.clear()
      setState({ ...initial, status: 'error', lost: true })
      const s = savedObs()
      retry.current = window.setTimeout(() => void connect(s.url, s.password, true), 2000)
    })
    const s = savedObs()
    if (s.auto) void connect(s.url, s.password, true)
    const watch = setInterval(async () => {
      if (now.current.status !== 'on' || !now.current.streaming) return
      try {
        const x = await o.call('GetStreamStatus'), [skipped, total] = frames.current
        frames.current = [x.outputSkippedFrames, x.outputTotalFrames]
        const slow = x.outputSkippedFrames - skipped > Math.max(1, x.outputTotalFrames - total) * 0.05
        const quiet = Date.now() - heard.current > 15_000 && !(now.current.sounds.length > 0 && now.current.sounds.every(i => i.muted))
        if (slow && !now.current.slow) say('Your internet is too slow for the stream. Viewers may see it stop.')
        if (quiet && !now.current.quiet) say('No sound on the stream. Check the mixer or microphone.')
        patch({ slow, quiet })
      } catch { /* closing */ }
    }, 2000)
    return () => {
      clearInterval(watch)
      clearTimeout(retry.current)
      o.removeAllListeners()
      void o.disconnect()
    }
  }, [connect, readSounds])

  const disconnect = useCallback(() => {
    clearTimeout(retry.current)
    save({ ...savedObs(), auto: false })
    now.current = initial // closed on purpose
    setState(initial)
    obsLevels.clear()
    void obs.current.disconnect()
  }, [])

  const o = obs.current
  const setSound = (inputName: string, p: Partial<ObsSound>) => {
    setState(s => ({ ...s, sounds: s.sounds.map(x => (x.name === inputName ? { ...x, ...p } : x)) }))
    return Promise.all([
      p.volume !== undefined && o.call('SetInputVolume', { inputName, inputVolumeMul: p.volume / 100 }),
      p.muted !== undefined && o.call('SetInputMute', { inputName, inputMuted: p.muted }),
      p.delay !== undefined && o.call('SetInputAudioSyncOffset', { inputName, inputAudioSyncOffset: p.delay }),
    ])
  }

  /** Puts something in the scene that is showing, once, filling the picture. */
  const place = async (inputName: string, inputKind: string, inputSettings: Record<string, string | number | boolean>, cropTop = 0) => {
    const { currentProgramSceneName: sceneName } = await o.call('GetCurrentProgramScene')
    const { inputs } = await o.call('GetInputList')
    let id: number
    if (!inputs.some(i => i.inputName === inputName)) id = (await o.call('CreateInput', { sceneName, inputName, inputKind, inputSettings, sceneItemEnabled: true })).sceneItemId
    else {
      await o.call('SetInputSettings', { inputName, inputSettings })
      id = await o.call('GetSceneItemId', { sceneName, sourceName: inputName }).then(x => x.sceneItemId, async () => (await o.call('CreateSceneItem', { sceneName, sourceName: inputName })).sceneItemId)
      await o.call('SetSceneItemEnabled', { sceneName, sceneItemId: id, sceneItemEnabled: true })
    }
    const v = await o.call('GetVideoSettings')
    await o.call('SetSceneItemTransform', { sceneName, sceneItemId: id, sceneItemTransform: { positionX: 0, positionY: 0, alignment: 5, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0, boundsWidth: v.baseWidth, boundsHeight: v.baseHeight, cropTop } })
    return sceneName
  }
  /** Opens a window with the main screen and has OBS film it. A web address inside OBS can't show cameras or uploaded pictures: those live in this app's own windows. */
  const addPicture = async () => {
    const w = window.open(`${location.pathname}?view=output&for=obs`, 'sc-obs', 'popup,width=1280,height=720')
    if (!w) throw new Error('Allow pop-ups for SMΛT Church, then press it again')
    const first = { method: 2, client_area: true, cursor: false, priority: 1 }
    const sceneName = await place(PICTURE, 'window_capture', first)
    for (let i = 0; i < 24; i++) {
      const { propertyItems } = await o.call('GetInputPropertiesListPropertyItems', { inputName: PICTURE, propertyName: 'window' })
      const mine = propertyItems.find(p => String(p.itemName).includes(OBS_TITLE))
      if (mine) {
        // A browser draws its address strip inside the window; the desktop app has none.
        const strip = navigator.userAgent.includes('Electron') ? 0 : Math.max(0, Math.round((w.outerHeight - w.innerHeight) * w.devicePixelRatio))
        await place(PICTURE, 'window_capture', { ...first, window: String(mine.itemValue) }, strip)
        return sceneName
      }
      await new Promise(r => setTimeout(r, 250))
    }
    throw new Error('OBS can’t see the SMΛT Church window. OBS must run on this computer.')
  }
  const addLyrics = () => place(LYRICS, 'browser_source', { url: `${/^(localhost|127\.)/.test(location.hostname) ? location.origin : 'http://localhost:5174'}/?view=lower`, width: 1920, height: 1080 })

  return {
    ...state,
    connect,
    disconnect,
    setSound,
    addPicture,
    addLyrics,
    setScene: (sceneName: string) => o.call('SetCurrentProgramScene', { sceneName }),
    startStream: async () => {
      await o.call('StartStream')
      setTimeout(() => { if (now.current.status === 'on' && !now.current.streaming && !now.current.phase) say('OBS did not start. Look at OBS: it may be asking you something, or its stream key is missing.') }, 6000)
    },
    stopStream: () => o.call('StopStream'),
    toggleRecord: () => o.call('ToggleRecord'),
  }
}
