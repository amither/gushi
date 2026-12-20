import { test, expect, vi, beforeEach, afterEach } from 'vitest'
import { GRACE_MS } from '../src/lib/recorder.js'

// A fake Web Audio graph: the context hands out a source and a tap node, and
// a test pushes audio into the tap by hand.
class FakeNode {
  connect() { return this }
  disconnect() { this.disconnected = true }
}

class FakeContext {
  constructor(rate = 48000) {
    this.sampleRate = rate
    this.state = 'running'
    this.closed = false
    this.taps = []
    this.worklet = { addModule: async () => {} }
  }
  createMediaStreamSource() { return new FakeNode() }
  createScriptProcessor() {
    const n = new FakeNode()
    this.taps.push(n)
    return n
  }
  resume() { this.state = 'running'; return Promise.resolve() }
  close() { this.closed = true; this.state = 'closed'; return Promise.resolve() }
  feed(block) {
    const zero = new Float32Array(block.length)
    for (const t of this.taps) {
      t.onaudioprocess?.({
        inputBuffer: { getChannelData: () => block },
        outputBuffer: { numberOfChannels: 1, getChannelData: () => zero },
      })
    }
  }
}

let contexts = []

function fakeStream() {
  const tracks = [{ readyState: 'live', stop() { this.readyState = 'ended' } }]
  return { tracks, getTracks: () => tracks }
}

class FakeRecorder {
  static isTypeSupported(t) { return t === 'audio/mp4' }
  constructor(stream, opts) {
    this.mimeType = opts?.mimeType ?? ''
    this.state = 'inactive'
    this.startArgs = []
  }
  start(...args) { this.state = 'recording'; this.startArgs = args }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['x']) })
    this.onstop?.()
  }
}

// Fresh module state per test: the recorder keeps the microphone stream at
// module level.
async function setup({ deny = false, noAudio = false } = {}) {
  vi.resetModules()
  contexts = []
  const streams = []
  const gum = vi.fn(async () => {
    if (deny) throw Object.assign(new Error('denied'), { name: 'NotAllowedError' })
    const s = fakeStream()
    streams.push(s)
    return s
  })
  const listeners = {}
  const doc = { visibilityState: 'visible', addEventListener: (ev, fn) => { listeners[ev] = fn } }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: gum } })
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  vi.stubGlobal('AudioContext', noAudio ? undefined : class extends FakeContext {
    constructor(rate) { super(rate); contexts.push(this) }
  })
  vi.stubGlobal('webkitAudioContext', undefined)
  vi.stubGlobal('document', doc)
  const mod = await import('../src/lib/recorder.js')
  const hide = () => { doc.visibilityState = 'hidden'; listeners.visibilitychange() }
  return { ...mod, gum, streams, hide, contexts: () => contexts }
}

const live = (s) => s.tracks.every((t) => t.readyState === 'live')
const block = (n, v = 0.5) => new Float32Array(n).fill(v)

// stop() waits a short grace period for the last audio block; with fake
// timers, let that time pass before awaiting the result.
async function stopNow(rec) {
  const p = rec.stop()
  await vi.advanceTimersByTimeAsync(GRACE_MS)
  return p
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('records the microphone samples into a 16 kHz WAV', async () => {
  const { startRecording, contexts } = await setup()
  const rec = await startRecording()
  contexts()[0].feed(block(4800)) // 100 ms at 48 kHz
  const { blob, silent } = await stopNow(rec)
  expect(silent).toBe(false)
  expect(blob.type).toBe('audio/wav')
  expect(blob.size).toBe(44 + 1600 * 2) // 100 ms at 16 kHz, 16-bit
  const header = new DataView(await blob.arrayBuffer())
  expect(header.getUint32(24, true)).toBe(16000)
  expect(header.getUint32(40, true)).toBe(1600 * 2)
})

test('a take that heard nothing is reported as silent', async () => {
  const { startRecording, contexts } = await setup()
  const rec = await startRecording()
  contexts()[0].feed(block(4800, 0))
  expect((await stopNow(rec)).silent).toBe(true)
})

test('a take that heard nothing at all is still silent, not a crash', async () => {
  const { startRecording } = await setup()
  const rec = await startRecording()
  const { blob, silent } = await stopNow(rec)
  expect(silent).toBe(true)
  expect(blob.size).toBe(44) // header only
})

test('the level reports how loud the microphone is', async () => {
  const { startRecording, contexts } = await setup()
  const levels = []
  const rec = await startRecording({ onLevel: (v) => levels.push(v) })
  contexts()[0].feed(block(4096, 0.5))
  await stopNow(rec)
  expect(levels.length).toBe(1)
  expect(levels[0]).toBeGreaterThan(0.5)
})

test('stop() resolves without waiting for any browser event', async () => {
  const { startRecording, contexts } = await setup()
  const rec = await startRecording()
  contexts()[0].feed(block(4800))
  const { blob } = await stopNow(rec)
  expect(blob.size).toBeGreaterThan(44)
})

test('stop() can be called twice and returns the same recording', async () => {
  const { startRecording } = await setup()
  const rec = await startRecording()
  const [a, b] = await Promise.all([stopNow(rec), stopNow(rec)])
  expect(a).toBe(b)
})

test('the microphone is released as soon as a take ends (iOS indicator goes off)', async () => {
  const { startRecording, streams, contexts } = await setup()
  const rec = await startRecording()
  expect(live(streams[0])).toBe(true)
  await stopNow(rec)
  expect(live(streams[0])).toBe(false)
  expect(contexts()[0].closed).toBe(true)
})

test('releaseMic never cuts the microphone under a running take', async () => {
  const { startRecording, releaseMic, streams, contexts } = await setup()
  const rec = await startRecording()
  releaseMic()
  expect(live(streams[0])).toBe(true)
  contexts()[0].feed(block(4800))
  const { silent } = await stopNow(rec)
  expect(silent).toBe(false) // the take kept its audio
  expect(live(streams[0])).toBe(false)
})

test('hiding the page releases the microphone only when nothing is recording', async () => {
  const { startRecording, hide, streams } = await setup()
  const rec = await startRecording()
  hide()
  expect(live(streams[0])).toBe(true)
  await stopNow(rec)
  expect(live(streams[0])).toBe(false)
})

test('permission denied rejects and is retried next time', async () => {
  const { startRecording, gum } = await setup({ deny: true })
  await expect(startRecording()).rejects.toMatchObject({ name: 'NotAllowedError' })
  await expect(startRecording()).rejects.toMatchObject({ name: 'NotAllowedError' })
  expect(gum).toHaveBeenCalledTimes(2)
})

test('each take asks for a fresh stream', async () => {
  const { startRecording, gum } = await setup()
  await stopNow(await startRecording())
  await stopNow(await startRecording())
  expect(gum).toHaveBeenCalledTimes(2)
})

test('without an audio context it falls back to MediaRecorder', async () => {
  const { startRecording } = await setup({ noAudio: true })
  const rec = await startRecording()
  expect(rec.metered).toBe(false)
  const { blob, durationSec, samples, silent } = await stopNow(rec)
  expect(blob.type).toBe('audio/mp4')
  expect(durationSec).toBeGreaterThan(0)
  expect(samples).toBeNull()
  expect(silent).toBe(false)
})

test('a fallback stop iOS never acknowledges still resolves', async () => {
  const { startRecording } = await setup({ noAudio: true })
  const orig = FakeRecorder.prototype.stop
  FakeRecorder.prototype.stop = function () { this.state = 'inactive' } // never fires onstop
  try {
    const rec = await startRecording()
    const p = rec.stop()
    vi.advanceTimersByTime(1500)
    const { blob } = await p
    expect(blob).toBeDefined()
  } finally {
    FakeRecorder.prototype.stop = orig
  }
})
