import { encodeWav, resample } from './wav.js'

// Recording taps the microphone's PCM samples through Web Audio and writes our
// own 16 kHz mono WAV.
//
// Why not MediaRecorder: Safari records fragmented MP4 that its own
// decodeAudioData often refuses (the "录音在 iPad 上读不出来" error), and it
// sometimes never reports the stop. Raw samples avoid both, and the peak level
// tells a silent take from a real one. MediaRecorder stays only as the fallback
// for browsers without an AudioContext.
//
// The microphone is released as soon as a take ends: iOS shows the orange
// recording indicator for as long as the stream is open. Nothing may cut the
// stream under a running take — that is the other way a take comes out empty.

const WAV_RATE = 16000
const SILENCE = 0.008 // below this peak the take counts as nothing was heard
// The tap keeps running briefly after the child taps stop: the last word
// arrives in a later audio block and would otherwise be cut off.
export const GRACE_MS = 250
const STOP_TIMEOUT_MS = 1500 // MediaRecorder fallback: iOS can drop onstop
const TIMESLICE_MS = 1000

export function recorderSupported() {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

// ---- shared microphone stream ----

let shared = null // the open microphone stream
let active = 0 // takes in progress
const contexts = new Set() // audio contexts that hold the mic open

const isLive = (stream) => stream.getTracks().every((t) => t.readyState === 'live')

// Never while a take is running: cutting the stream under it is how a take
// ends up empty. A finished take releases the mic itself.
export function releaseMic() {
  if (active) return
  for (const ctx of contexts) {
    try { ctx.close?.() } catch { /* already closed */ }
  }
  contexts.clear()
  shared?.getTracks().forEach((t) => t.stop())
  shared = null
}

async function micStream() {
  if (shared && isLive(shared)) return shared
  shared = null // ended by the system (phone call, backgrounding): ask again
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  shared = stream
  return stream
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !active) releaseMic()
  })
}

// ---- tapping the microphone ----

// An AudioWorklet processor is the modern way to tap the mic; a
// ScriptProcessorNode is the old way that still works on older iPads. Both
// hand over Float32 blocks.
const WORKLET_SOURCE = `
class TapProcessor extends AudioWorkletProcessor {
  process(inputs, outputs) {
    const ch = inputs[0] && inputs[0][0]
    if (ch && ch.length) this.port.postMessage(new Float32Array(ch))
    // Silent output: the tap must stay connected to the destination to keep
    // running, but the child must not hear themselves back.
    for (const out of outputs) for (const c of out) c.fill(0)
    return true
  }
}
registerProcessor('gushi-tap', TapProcessor)
`

// Safari can refuse to load a worklet module from a blob URL, so the caller
// falls back to the old way on any failure.
async function tapWithWorklet(ctx, onBlock) {
  const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'text/javascript' }))
  try {
    await ctx.audioWorklet.addModule(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  const node = new globalThis.AudioWorkletNode(ctx, 'gushi-tap')
  node.port.onmessage = (e) => onBlock(e.data)
  return node
}

// The output buffer is cleared on every block: otherwise the sound would echo.
function tapWithScriptProcessor(ctx, onBlock) {
  const node = ctx.createScriptProcessor(4096, 1, 1)
  node.onaudioprocess = (e) => {
    onBlock(new Float32Array(e.inputBuffer.getChannelData(0)))
    for (let c = 0; c < e.outputBuffer.numberOfChannels; c++) {
      e.outputBuffer.getChannelData(c).fill(0)
    }
  }
  return node
}

async function tapSource(ctx, stream, onBlock) {
  const source = ctx.createMediaStreamSource(stream)
  let node = null
  if (ctx.audioWorklet && typeof globalThis.AudioWorkletNode !== 'undefined') {
    try {
      node = await tapWithWorklet(ctx, onBlock)
    } catch {
      node = null // Safari refused the module: use the old way instead
    }
  }
  if (!node) node = tapWithScriptProcessor(ctx, onBlock)
  source.connect(node)
  // Connected to the destination so it keeps running; it outputs silence.
  node.connect(ctx.destination)
  return { node, source }
}

function blockPeak(block) {
  let peak = 0
  for (let i = 0; i < block.length; i++) {
    const a = Math.abs(block[i])
    if (a > peak) peak = a
  }
  return peak
}

// Blocks collected into one mono track, and the loudest sample heard.
class Samples {
  constructor() {
    this.parts = []
    this.length = 0
    this.peak = 0
  }

  push(block) {
    if (!block || !block.length) return
    for (let i = 0; i < block.length; i++) {
      const a = Math.abs(block[i])
      if (a > this.peak) this.peak = a
    }
    this.parts.push(block)
    this.length += block.length
  }

  toArray() {
    const out = new Float32Array(this.length)
    let at = 0
    for (const p of this.parts) {
      out.set(p, at)
      at += p.length
    }
    return out
  }
}

// ---- recording ----

// Resolves to a handle whose stop() resolves to
// { blob, durationSec, samples, silent }; calling stop() again returns the
// same result. `metered` is false on the MediaRecorder fallback, which never
// calls onLevel. opts.onLevel(0..1) reports how loud the mic is right now.
// Rejects (NotAllowedError) if the microphone permission is denied.
export async function startRecording(opts = {}) {
  if (!recorderSupported()) throw new Error('这个浏览器不支持录音')
  const { onLevel } = opts
  active++

  // The audio context is created *before* the first await: iOS only lets a
  // context start inside the tap that opened it.
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext
  let ctx = null
  let stream = null
  let tap = null
  let fallback = null
  const samples = new Samples()
  let ctxRate = WAV_RATE

  try {
    if (Ctx) {
      ctx = new Ctx()
      contexts.add(ctx)
      if (ctx.state === 'suspended') ctx.resume?.().catch(() => {})
    }
    stream = await micStream()
    if (!ctx) throw new Error('没有音频上下文')
    if (ctx.state === 'suspended') await ctx.resume?.().catch(() => {})
    ctxRate = ctx.sampleRate || WAV_RATE
    let lastLevel = 0
    tap = await tapSource(ctx, stream, (block) => {
      samples.push(block)
      // The worklet delivers ~375 blocks a second; the UI needs far fewer.
      if (onLevel) {
        const now = Date.now()
        if (now - lastLevel > 50) {
          lastLevel = now
          onLevel(Math.min(1, blockPeak(block) * 4))
        }
      }
    })
  } catch (e) {
    if (ctx) { contexts.delete(ctx); try { ctx.close?.() } catch { /* ignore */ } }
    ctx = null
    if (e?.name === 'NotAllowedError') {
      // The microphone was refused: no stream was opened, nothing to undo.
      active = Math.max(0, active - 1)
      throw e
    }
    // Web Audio failed (very old browser?): fall back to MediaRecorder.
    try {
      fallback = await startFallback(stream)
    } catch (e2) {
      active = Math.max(0, active - 1)
      releaseMic()
      throw e2
    }
  }

  const started = Date.now()
  let result = null

  const finish = (resolve) => {
    if (ctx) {
      contexts.delete(ctx)
      try { ctx.close?.() } catch { /* already closed */ }
    }
    active = Math.max(0, active - 1)
    // A recording done: let the microphone go at once so the iOS recording
    // indicator turns off. (A new take asks again; the permission is remembered.)
    if (!active) releaseMic()
    const raw = samples.toArray()
    const wav = encodeWav(resample(raw, ctxRate, WAV_RATE), WAV_RATE)
    resolve({
      blob: fallback ? fallback.blob : new Blob([wav], { type: 'audio/wav' }),
      durationSec: Math.max(1, Math.round((Date.now() - started) / 1000)),
      samples: fallback ? null : raw,
      silent: fallback ? false : samples.peak < SILENCE,
    })
  }

  return {
    metered: !fallback,
    stop: () => {
      result ??= new Promise((resolve) => {
        if (fallback) {
          fallback.stop(({ blob }) => resolve({
            blob,
            durationSec: Math.max(1, Math.round((Date.now() - started) / 1000)),
            samples: null,
            silent: false,
          }))
          return
        }
        setTimeout(() => {
          try { tap?.node?.disconnect() } catch { /* ignore */ }
          try { tap?.source?.disconnect() } catch { /* ignore */ }
          finish(resolve)
        }, GRACE_MS)
      })
      return result
    },
  }
}

// MediaRecorder fallback: an idempotent stop with a watchdog, because iOS can
// leave onstop unsent, and a timeslice so audio is kept if it does.
async function startFallback(stream) {
  if (typeof MediaRecorder === 'undefined' || !stream) throw new Error('这个浏览器不支持录音')
  const mimeType = ['audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported?.(t))
  const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks = []
  rec.ondataavailable = (e) => e.data?.size && chunks.push(e.data)
  rec.start(TIMESLICE_MS)
  let settled = false
  return {
    blob: null,
    stop: (resolve) => {
      if (settled) return
      settled = true
      const done = () => { resolve({ blob: new Blob(chunks, { type: rec.mimeType }) }) }
      if (rec.state === 'inactive') return done()
      rec.onstop = done
      try { rec.requestData?.() } catch { /* not supported */ }
      try { rec.stop() } catch { return done() }
      setTimeout(done, STOP_TIMEOUT_MS)
    },
  }
}
