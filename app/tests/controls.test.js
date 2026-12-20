import { test, expect } from 'vitest'
import { readerActivity, readerControls, armed, ARM_MS } from '../src/lib/controls.js'

const all = { canListen: true, canRecord: true, canFinish: true, line: true, gloss: true }
const controlsFor = (state, opts = all) => readerControls({ activity: readerActivity(state), ...opts })
const idle = { finishing: false, starting: false, stopping: false, recording: null, listening: false }

test('idle: everything that applies can be pressed', () => {
  expect(controlsFor(idle)).toEqual({ back: true, rate: true, gloss: true, listen: true, record: true, finish: true, line: true, rescore: true })
})

test('while recording only 结束录音 (and pinyin, which is not a button here) works', () => {
  const c = controlsFor({ ...idle, recording: {} })
  expect(c).toMatchObject({ record: true, back: false, rate: false, gloss: false, listen: false, finish: false, line: false, rescore: false })
})

test('while the microphone opens or the take is saved, no button works', () => {
  for (const s of [{ ...idle, starting: true }, { ...idle, stopping: true }]) {
    const c = controlsFor(s)
    expect(Object.entries(c).filter(([, v]) => v)).toEqual([])
  }
})

test('while 听一遍 plays, only 听一遍 (stop) and tapping a line work', () => {
  const c = controlsFor({ ...idle, listening: true })
  expect(c).toMatchObject({ listen: true, line: true, record: false, finish: false, back: false, rate: false, gloss: false })
})

test('while 读完这遍 is saving, nothing can be pressed', () => {
  const c = controlsFor({ ...idle, finishing: true })
  expect(Object.entries(c).filter(([, v]) => v)).toEqual([])
})

test('missing capabilities keep their controls off even when idle', () => {
  const c = controlsFor(idle, { ...all, canListen: false, canRecord: false, canFinish: false, line: false })
  expect(c).toMatchObject({ listen: false, record: false, finish: false, line: false, back: true, rate: true })
})

test('a stop right after the start is the second tap of a double tap', () => {
  const t0 = 1000
  expect(armed(t0, t0 + 300)).toBe(false)
  expect(armed(t0, t0 + ARM_MS)).toBe(true)
})
