import { test, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { resetDB } from '../src/lib/db.js'
import { progress, plan, stars, finishRead, loadProgress } from '../src/lib/progress.js'
import { newState } from '../src/lib/schedule.js'

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  resetDB()
  progress.state = newState()
  progress.checkins = {}
})

// Reads everything the day asks for; returns whether the day closed.
async function readDay() {
  let closed = false
  for (const t of [...plan.value.tasks]) for (let i = 0; i < t.times; i++) closed = await finishRead(t.id)
  return closed
}

test('every study day finished earns a star, even several in one calendar day', async () => {
  expect(stars.value).toBe(0)
  expect(await readDay()).toBe(true)
  expect(stars.value).toBe(1)
  expect(await readDay()).toBe(true)
  expect(await readDay()).toBe(true)
  expect(stars.value).toBe(3)
  expect(Object.keys(progress.checkins)).toHaveLength(1) // one calendar day, three stars
})

test('a day that is not finished earns nothing', async () => {
  const [t] = plan.value.tasks
  expect(await finishRead(t.id)).toBe(false)
  expect(stars.value).toBe(0)
})

test('stars survive a reload', async () => {
  await readDay()
  await readDay()
  progress.state = newState()
  await loadProgress()
  expect(stars.value).toBe(2)
})
