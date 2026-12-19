import { test, expect, vi, beforeEach, afterEach } from 'vitest'

class FakeRecorder {
  static isTypeSupported(t) { return t === 'audio/mp4' }
  static impl = {} // per-test overrides: { silentStop: true, stopThrows: true, startArgs }
  constructor(stream, opts) {
    this.stream = stream
    this.mimeType = opts?.mimeType ?? ''
    this.state = 'inactive'
    this.startArgs = []
    ;(FakeRecorder.instances ??= []).push(this)
  }
  start(...args) { this.state = 'recording'; this.startArgs = args }
  stop() {
    if (FakeRecorder.impl.stopThrows) throw Object.assign(new Error('bad state'), { name: 'InvalidStateError' })
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['x']) })
    if (!FakeRecorder.impl.silentStop) this.onstop?.()
  }
}

function fakeStream() {
  const tracks = [{ readyState: 'live', stop() { this.readyState = 'ended' } }]
  return { tracks, getTracks: () => tracks }
}

// Fresh module state per test: the recorder keeps the microphone stream at
// module level.
async function setup({ deny = false } = {}) {
  vi.resetModules()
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
  vi.stubGlobal('document', doc)
  const mod = await import('../src/lib/recorder.js')
  const hide = () => { doc.visibilityState = 'hidden'; listeners.visibilitychange() }
  return { ...mod, gum, streams, hide }
}

const live = (s) => s.tracks.every((t) => t.readyState === 'live')

beforeEach(() => { vi.useFakeTimers(); FakeRecorder.impl = {} })
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('the microphone is released as soon as a recording stops (iOS indicator goes off)', async () => {
  const { startRecording, streams } = await setup()
  const rec = await startRecording()
  expect(live(streams[0])).toBe(true)
  await rec.stop()
  expect(live(streams[0])).toBe(false)
})

test('each recording asks for a fresh stream', async () => {
  const { startRecording, gum, streams } = await setup()
  await (await startRecording()).stop()
  await (await startRecording()).stop()
  expect(gum).toHaveBeenCalledTimes(2)
  expect(live(streams[0])).toBe(false)
  expect(live(streams[1])).toBe(false)
})

test('recording starts with a timeslice so audio is kept if stopping never reports back', async () => {
  const { startRecording } = await setup()
  FakeRecorder.instances = []
  await startRecording()
  expect(FakeRecorder.instances.at(-1).startArgs[0]).toBeGreaterThan(0)
})

test('a stream the system ended (call, background) is replaced', async () => {
  const { startRecording, gum, streams } = await setup()
  await (await startRecording()).stop()
  streams[0].tracks[0].readyState = 'ended'
  await (await startRecording()).stop()
  expect(gum).toHaveBeenCalledTimes(2)
  expect(live(streams[1])).toBe(false)
})

test('permission denied rejects and is retried next time', async () => {
  const { startRecording, gum } = await setup({ deny: true })
  await expect(startRecording()).rejects.toMatchObject({ name: 'NotAllowedError' })
  await expect(startRecording()).rejects.toMatchObject({ name: 'NotAllowedError' })
  expect(gum).toHaveBeenCalledTimes(2)
})

test('releaseMic stops the microphone at once', async () => {
  const { startRecording, releaseMic, streams } = await setup()
  await (await startRecording()).stop()
  releaseMic()
  expect(live(streams[0])).toBe(false)
})

test('hiding the page never releases the microphone during a recording', async () => {
  const { startRecording, hide, streams } = await setup()
  const rec = await startRecording()
  hide()
  expect(live(streams[0])).toBe(true)
  await rec.stop()
  expect(live(streams[0])).toBe(false)
})

test('stop() can be called twice and returns the same recording', async () => {
  const { startRecording } = await setup()
  const rec = await startRecording()
  const [a, b] = await Promise.all([rec.stop(), rec.stop()])
  expect(a).toBe(b)
})

test('stop() still resolves with the audio collected so far if the stop event never fires', async () => {
  const { startRecording, streams } = await setup()
  const rec = await startRecording()
  FakeRecorder.impl.silentStop = true // iOS Safari after an audio interruption
  const r = rec.stop()
  let done = false
  r.then(() => { done = true })
  await Promise.resolve()
  expect(done).toBe(false)
  vi.advanceTimersByTime(2000)
  const result = await r
  expect(result.blob.size).toBeGreaterThan(0) // the ondataavailable chunk
  expect(live(streams[0])).toBe(false) // and the microphone is let go
})

test('stop() resolves and releases the microphone even if the recorder throws on stop', async () => {
  const { startRecording, streams } = await setup()
  const rec = await startRecording()
  FakeRecorder.impl.stopThrows = true
  const result = await rec.stop()
  expect(result.blob.type).toBe('audio/mp4')
  expect(live(streams[0])).toBe(false)
})

test('a recorder that stopped by itself resolves without waiting', async () => {
  const { startRecording, streams } = await setup()
  const rec = await startRecording()
  const inst = FakeRecorder.instances.at(-1)
  inst.state = 'inactive' // the system interrupted it
  const result = await rec.stop()
  expect(result.blob).toBeDefined()
  expect(live(streams[0])).toBe(false)
})
