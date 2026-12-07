// 337 + Ebbinghaus. A "day" is a study day, not a calendar day: a day left
// unfinished stays as it is, so nothing piles up after a break.
//
// Each study day: new poems read 3 times (337), poems that are due read once
// (spaced by INTERVALS), at most reviewCap of them, most overdue first. Every
// 7th day is a read-through of the week's new poems and nothing else.
export const INTERVALS = [1, 2, 4, 7, 15, 30] // gaps in study days between reviews
export const NEW_TIMES = 3
export const WEEK_LEN = 7

export function newState() {
  // cards[id] = { stage, due }; stage === INTERVALS.length means mastered (due null)
  // intro[id] = study day a poem was introduced; reads = today's read counts
  return { day: 1, nextNew: 0, cards: {}, intro: {}, reads: {} }
}

export function todayPlan(state, ids, { newPerDay = 1, reviewCap = 4, newTimes = NEW_TIMES } = {}) {
  if (state.day % WEEK_LEN === 0) {
    const from = state.day - (WEEK_LEN - 1)
    const week = Object.entries(state.intro)
      .filter(([, d]) => d >= from && d < state.day)
      .sort((a, b) => a[1] - b[1] || ids.indexOf(a[0]) - ids.indexOf(b[0]))
      .map(([id]) => ({ id, type: 'week', times: 1 }))
    return { kind: 'week', tasks: week }
  }
  const fresh = ids.slice(state.nextNew, state.nextNew + newPerDay).map((id) => ({ id, type: 'new', times: newTimes }))
  const review = Object.entries(state.cards)
    .filter(([, c]) => c.due !== null && c.due <= state.day)
    .sort((a, b) => a[1].due - b[1].due || ids.indexOf(a[0]) - ids.indexOf(b[0]))
    .slice(0, reviewCap)
    .map(([id]) => ({ id, type: 'review', times: 1 }))
  return { kind: 'normal', tasks: [...fresh, ...review] }
}

export function recordRead(state, id) {
  return { ...state, reads: { ...state.reads, [id]: (state.reads[id] ?? 0) + 1 } }
}

export function dayDone(state, plan) {
  return plan.tasks.every((t) => (state.reads[t.id] ?? 0) >= t.times)
}

// Closes the study day. Call once dayDone() is true.
export function completeDay(state, ids, opts) {
  const plan = todayPlan(state, ids, opts)
  const cards = { ...state.cards }
  const intro = { ...state.intro }
  let nextNew = state.nextNew
  for (const t of plan.tasks) {
    if (t.type === 'new') {
      cards[t.id] = { stage: 0, due: state.day + INTERVALS[0] }
      intro[t.id] = state.day
      nextNew++
    } else if (t.type === 'review') {
      const stage = cards[t.id].stage + 1
      cards[t.id] = { stage, due: stage >= INTERVALS.length ? null : state.day + INTERVALS[stage] }
    }
  }
  return { day: state.day + 1, nextNew, cards, intro, reads: {} }
}

export function summary(state, total) {
  const all = Object.values(state.cards)
  return {
    introduced: state.nextNew,
    mastered: all.filter((c) => c.stage >= INTERVALS.length).length,
    total,
  }
}
