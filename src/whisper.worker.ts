// Offline speech-to-text: Whisper runs on this computer (WebGPU when the graphics card allows, else the CPU).
// The model downloads once on first use and is cached by the browser, so later services work without internet.
import { pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

const MODEL = 'onnx-community/whisper-base.en'
let asr: Promise<AutomaticSpeechRecognitionPipeline> | undefined

async function load() {
  // Some graphics drivers never answer this check, so give it 3 seconds, then use the processor.
  const gpuApi = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
  const gpu = !!gpuApi && !!(await Promise.race([gpuApi.requestAdapter().catch(() => null), new Promise(r => setTimeout(() => r(null), 3000))]))
  return pipeline('automatic-speech-recognition', MODEL, {
    device: gpu ? 'webgpu' : 'wasm',
    dtype: gpu ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
    progress_callback: (p: { status: string; progress?: number }) => { if (p.status === 'progress') postMessage({ type: 'loading', progress: p.progress ?? 0 }) },
  }) as Promise<AutomaticSpeechRecognitionPipeline>
}

onmessage = async (e: MessageEvent<{ type: 'load' } | { type: 'audio'; id: number; audio: Float32Array }>) => {
  try {
    asr ??= load()
    const run = await asr
    if (e.data.type === 'load') return postMessage({ type: 'ready' })
    const out = await run(e.data.audio)
    postMessage({ type: 'text', id: e.data.id, text: (Array.isArray(out) ? out[0] : out).text.trim() })
  } catch (err) {
    asr = undefined
    postMessage({ type: 'error', message: String((err as Error)?.message ?? err) })
  }
}
