import { describe, it, expect } from 'vitest'
import { INTERVALS, newState, todayPlan, recordRead, dayDone, completeDay, summary } from '../src/lib/schedule.js'

const ids = Array.from({ length: 20 }, (_, i) => `p${i + 1}`)
const opts = { newPerDay: 1, reviewCap: 4 }

// Reads every task of the day and closes it.
function doDay(s, o = opts) {
  const plan = todayPlan(s, ids, o)
  for (const t of plan.tasks) for (let i = 0; i < t.times; i++) s = recordRead(s, t.id)
  return completeDay(s, ids, o)
}

describe('todayPlan', () => {
  it('starts with one new poem read three times', () => {
    const p = todayPlan(newState(), ids, opts)
    expect(p.kind).toBe('normal')
    expect(p.tasks).toEqual([{ id: 'p1', type: 'new', times: 3 }])
  })

  it('honours newTimes', () => {
    expect(todayPlan(newState(), ids, { ...opts, newTimes: 5 }).tasks[0].times).toBe(5)
    expect(todayPlan(newState(), ids, { ...opts, newTimes: 1 }).tasks[0].times).toBe(1)
  })

  it('honours newPerDay', () => {
    expect(todayPlan(newState(), ids, { ...opts, newPerDay: 2 }).tasks.map((t) => t.id)).toEqual(['p1', 'p2'])
  })

  it('brings a poem back after each Ebbinghaus gap', () => {
    let s = newState()
    const seen = {}
    for (let day = 1; day <= 40; day++) {
      const plan = todayPlan(s, ids, { newPerDay: 0, reviewCap: 9 })
      if (day === 1) s = completeDay(recordAll(s, todayPlan(s, ids, opts)), ids, opts) // introduce p1
      else {
        if (plan.tasks.some((t) => t.id === 'p1' && t.type === 'review')) seen[day] = true
        s = completeDay(recordAll(s, plan), ids, { newPerDay: 0, reviewCap: 9 })
      }
    }
    // introduced day 1: reviews at 2, 4, 8, 15, 30, 60
    expect(Object.keys(seen).map(Number).slice(0, 5)).toEqual([2, 4, 8, 15, 30])
  })

  it('reads the week through on day 7 with no new poem', () => {
    let s = newState()
    for (let i = 0; i < 6; i++) s = doDay(s)
    const p = todayPlan(s, ids, opts)
    expect(p.kind).toBe('week')
    expect(p.tasks.every((t) => t.type === 'week' && t.times === 1)).toBe(true)
    expect(p.tasks.map((t) => t.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'])
  })

  it('caps reviews and puts the most overdue first', () => {
    const s = { ...newState(), day: 10, nextNew: 6, intro: {}, cards: {
      a: { stage: 0, due: 9 }, b: { stage: 0, due: 3 }, c: { stage: 1, due: 8 }, d: { stage: 1, due: 5 }, e: { stage: 2, due: 10 }, f: { stage: 1, due: 99 },
    } }
    const p = todayPlan(s, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], { newPerDay: 1, reviewCap: 3 })
    expect(p.tasks.filter((t) => t.type === 'review').map((t) => t.id)).toEqual(['b', 'd', 'c'])
    expect(p.tasks[0]).toMatchObject({ id: 'g', type: 'new' })
  })

  it('moves on to pure review once every poem is introduced', () => {
    let s = newState()
    for (let i = 0; i < 40; i++) s = doDay(s)
    const p = todayPlan(s, ids, opts)
    expect(p.tasks.some((t) => t.type === 'new')).toBe(false)
    expect(summary(s, ids.length).introduced).toBe(20)
  })
})

function recordAll(s, plan) {
  for (const t of plan.tasks) for (let i = 0; i < t.times; i++) s = recordRead(s, t.id)
  return s
}

describe('progress', () => {
  it('is done only when every task has its reads', () => {
    let s = newState()
    expect(dayDone(s, todayPlan(s, ids, opts))).toBe(false)
    s = recordRead(recordRead(s, 'p1'), 'p1')
    expect(dayDone(s, todayPlan(s, ids, opts))).toBe(false)
    s = recordRead(s, 'p1')
    expect(dayDone(s, todayPlan(s, ids, opts))).toBe(true)
  })

  it('does not advance when the day is left unfinished, and never piles up', () => {
    const s = newState()
    expect(todayPlan(s, ids, opts)).toEqual(todayPlan(s, ids, opts))
    expect(s.day).toBe(1)
  })

  it('leaves overflow reviews due for the next day', () => {
    let s = newState()
    for (let i = 0; i < 5; i++) s = doDay(s, { newPerDay: 3, reviewCap: 1 })
    const due = Object.values(s.cards).filter((c) => c.due !== null && c.due <= s.day).length
    expect(due).toBeGreaterThan(1)
  })

  it('masters a poem after the last interval', () => {
    let s = newState()
    for (let i = 0; i < 90; i++) s = doDay(s, { newPerDay: 1, reviewCap: 9 })
    expect(s.cards.p1.stage).toBe(INTERVALS.length)
    expect(s.cards.p1.due).toBeNull()
    expect(summary(s, ids.length).mastered).toBeGreaterThan(0)
  })
})

import { setMastered, skipIdle } from '../src/lib/schedule.js'

describe('marking poems as mastered', () => {
  it('skips mastered poems when choosing new ones', () => {
    const s = setMastered(newState(), ['p1', 'p2', 'p4'], true)
    expect(todayPlan(s, ids, { ...opts, newPerDay: 2 }).tasks.map((t) => t.id)).toEqual(['p3', 'p5'])
  })

  it('never reviews a mastered poem and counts it', () => {
    const s = setMastered(newState(), ['p1', 'p2'], true)
    expect(summary(s, 20)).toMatchObject({ introduced: 2, mastered: 2 })
    expect(Object.values(s.cards).every((c) => c.due === null)).toBe(true)
  })

  it('unmarking makes the poem new again, in book order', () => {
    let s = setMastered(newState(), ['p1', 'p2', 'p3'], true)
    s = setMastered(s, ['p2'], false)
    expect(todayPlan(s, ids, opts).tasks[0].id).toBe('p2')
    expect(s.cards.p1.stage).toBe(INTERVALS.length)
  })

  it('a poem already being learned can be marked too', () => {
    let s = doDay(newState()) // p1 introduced
    s = setMastered(s, ['p1'], true)
    expect(s.cards.p1.due).toBeNull()
    expect(todayPlan(s, ids, opts).tasks.map((t) => t.id)).toEqual(['p2'])
  })

  it('an empty day passes by itself and earns no star; the plan never stalls', () => {
    const all = setMastered(newState(), ids.slice(0, 19), true) // only p20 left
    const s = skipIdle(doDay(doDay(all)), ids, opts) // p20 learned day 1, reviewed day 2, next due day 4
    expect(s.day).toBe(4)
    expect(s.skipped).toBe(1)
    expect(todayPlan(s, ids, opts).tasks.map((t) => t.id)).toEqual(['p20'])
  })

  it('stops skipping when nothing could ever come due', () => {
    const s = skipIdle(setMastered(newState(), ids, true), ids, opts)
    expect(s.day).toBe(1)
    expect(s.skipped).toBe(0)
  })
})
