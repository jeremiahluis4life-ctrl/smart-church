import OBSWebSocket from 'obs-websocket-js'
import { useCallback, useEffect, useRef, useState } from 'react'

// Talks to OBS Studio 28+ over obs-websocket v5 on the local machine/LAN, so it needs no internet.
export type ObsState = {
  status: 'off' | 'connecting' | 'on' | 'error'
  error?: string
  scenes: string[]
  scene?: string
  streaming: boolean
  recording: boolean
  streamSince?: number
}

const initial: ObsState = { status: 'off', scenes: [], streaming: false, recording: false }

export function useObs() {
  const obs = useRef(new OBSWebSocket())
  const [state, setState] = useState<ObsState>(initial)
  const patch = (p: Partial<ObsState>) => setState(s => ({ ...s, ...p }))

  useEffect(() => {
    const o = obs.current
    o.on('CurrentProgramSceneChanged', e => patch({ scene: e.sceneName }))
    o.on('SceneListChanged', e => patch({ scenes: e.scenes.map(s => String(s.sceneName)).reverse() }))
    o.on('StreamStateChanged', e => patch({ streaming: e.outputActive, streamSince: e.outputActive ? Date.now() : undefined }))
    o.on('RecordStateChanged', e => patch({ recording: e.outputActive }))
    o.on('ConnectionClosed', () => setState(s => (s.status === 'on' ? { ...initial, status: 'error', error: 'OBS closed the connection' } : s)))
    return () => {
      o.disconnect()
    }
  }, [])

  const connect = useCallback(async (url: string, password?: string) => {
    patch({ status: 'connecting', error: undefined })
    try {
      const o = obs.current
      await o.connect(url, password || undefined)
      const [list, stream, record] = await Promise.all([o.call('GetSceneList'), o.call('GetStreamStatus'), o.call('GetRecordStatus')])
      setState({
        status: 'on',
        scenes: list.scenes.map(s => String(s.sceneName)).reverse(), // OBS lists bottom-up
        scene: list.currentProgramSceneName,
        streaming: stream.outputActive,
        recording: record.outputActive,
        streamSince: stream.outputActive ? Date.now() - stream.outputDuration : undefined,
      })
      return true
    } catch (e) {
      patch({ status: 'error', error: e instanceof Error && e.message ? e.message : 'Could not reach OBS' })
      return false
    }
  }, [])

  const disconnect = useCallback(() => {
    obs.current.disconnect()
    setState(initial)
  }, [])

  const call = obs.current
  return {
    ...state,
    connect,
    disconnect,
    setScene: (sceneName: string) => call.call('SetCurrentProgramScene', { sceneName }),
    toggleStream: () => call.call('ToggleStream'),
    toggleRecord: () => call.call('ToggleRecord'),
  }
}
