import { test, expect, beforeEach, vi } from 'vitest'
import { enqueueScore, scoringStatus, statusOf, withRetry } from '../src/lib/scorequeue.js'

const err = (kind) => Object.assign(new Error(kind), { kind })
const rec = { id: 7 }
const piece = { title: '静夜思' }
const ok = { status: 'done', score: { score: 90 } }

beforeEach(() => {
  for (const k of Object.keys(scoringStatus)) delete scoringStatus[k]
})

test('a score lands on the recording even after the view is gone', async () => {
  let release
  const score = () => new Promise((r) => (release = r))
  const p = enqueueScore(rec, piece, 'k', { score, sleep: async () => {} })
  expect(statusOf(7)).toEqual({ status: 'scoring' })
  release({ score: 88, stars: 2 })
  await p
  expect(statusOf(7)).toMatchObject({ status: 'done', score: { score: 88 } })
})

test('a transient failure is retried once', async () => {
  let calls = 0
  const score = async () => {
    if (++calls === 1) throw err('network')
    return { score: 70 }
  }
  await enqueueScore(rec, piece, 'k', { score, sleep: async () => {} })
  expect(calls).toBe(2)
  expect(statusOf(7).status).toBe('done')
})

test('a bad key is not retried and is explained', async () => {
  let calls = 0
  const score = async () => {
    calls++
    throw err('auth')
  }
  await enqueueScore(rec, piece, 'k', { score })
  expect(calls).toBe(1)
  expect(statusOf(7)).toMatchObject({ status: 'error', kind: 'auth' })
  expect(statusOf(7).message).toContain('密钥')
})

test('the same recording is never scored twice at once', async () => {
  let calls = 0
  const score = async () => {
    calls++
    await new Promise((r) => setTimeout(r, 10))
    return ok
  }
  await Promise.all([enqueueScore(rec, piece, 'k', { score }), enqueueScore(rec, piece, 'k', { score })])
  expect(calls).toBe(1)
})

test('withRetry gives up after the second transient failure', async () => {
  const score = vi.fn(async () => {
    throw err('timeout')
  })
  await expect(withRetry(score, { sleep: async () => {} })).rejects.toThrow('timeout')
  expect(score).toHaveBeenCalledTimes(2)
})
