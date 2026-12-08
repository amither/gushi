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

import poems from '../src/data/poems.json'
import { markMastered, masteredIds, stats } from '../src/lib/progress.js'

test('marking poems as known leaves only the new ones, and they come back every 15 days', async () => {
  await markMastered(poems.slice(0, 168).map((p) => p.id), true)
  expect(masteredIds.value.size).toBe(168)
  expect(stats.value).toMatchObject({ introduced: 168, mastered: 168 })
  expect(plan.value.tasks.map((t) => t.id)).toEqual(['p169'])
  await readDay() // day 1: learn the last poem
  expect(stars.value).toBe(1)
  // day 2: some of the known poems are due alongside the review of p169
  expect(plan.value.tasks.some((t) => t.type === 'review')).toBe(true)
  const known = progress.state.cards.p001
  expect(known.stage).toBe(6)
  expect(known.due).toBe(2)
})

test('unmarking returns a poem to the new ones and survives a reload', async () => {
  await markMastered(['p001', 'p002'], true)
  await markMastered(['p001'], false)
  progress.state = newState()
  await loadProgress()
  expect(masteredIds.value.has('p001')).toBe(false)
  expect(masteredIds.value.has('p002')).toBe(true)
  expect(plan.value.tasks[0].id).toBe('p001')
})
