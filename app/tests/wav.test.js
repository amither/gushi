import { test, expect } from 'vitest'
import { encodeWav, wavSeconds } from '../src/lib/wav.js'

test('wavSeconds reads the duration of our own WAV', async () => {
  const samples = new Float32Array(16000 * 3).fill(0.1) // 3 s at 16 kHz
  const blob = new Blob([encodeWav(samples, 16000)], { type: 'audio/wav' })
  expect(await wavSeconds(blob)).toBeCloseTo(3, 3)
})

test('wavSeconds gives null for something that is not a WAV', async () => {
  expect(await wavSeconds(new Blob(['not a wav at all, just some bytes for the test']))).toBeNull()
})
