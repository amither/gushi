// 337 + Ebbinghaus. A "day" is a study day, not a calendar day: a day left
// unfinished stays as it is, so nothing piles up after a break.
//
// Each study day: new poems read 3 times (337), poems that are due read once
// (spaced by INTERVALS), at most reviewCap of them, most overdue first. Every
// 7th day is a read-through of the week's new poems and nothing else.
export const INTERVALS = [1, 2, 4, 7, 15, 30] // gaps in study days between reviews
export const MASTERED_EVERY = 15 // a poem the parent marked as known comes back this often
export const NEW_TIMES = 3
export const WEEK_LEN = 7

export function newState() {
  // cards[id] = { stage, due }; stage === INTERVALS.length means mastered (due null)
  // intro[id] = study day a poem was introduced; reads = today's read counts
  // skipped = study days passed with nothing to read (they earn no star)
  return { day: 1, nextNew: 0, skipped: 0, cards: {}, intro: {}, reads: {} }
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
  const fresh = ids.filter((id) => !state.cards[id]).slice(0, newPerDay).map((id) => ({ id, type: 'new', times: newTimes }))
  // Poems still being learned go before the ones the parent marked as known,
  // so a backlog of known poems never crowds out the new learning.
  const known = ([, c]) => (c.stage >= INTERVALS.length ? 1 : 0)
  const review = Object.entries(state.cards)
    .filter(([, c]) => c.due !== null && c.due <= state.day)
    .sort((a, b) => known(a) - known(b) || a[1].due - b[1].due || ids.indexOf(a[0]) - ids.indexOf(b[0]))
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
      const { stage } = cards[t.id]
      // A known poem stays known and simply comes round again.
      cards[t.id] = stage >= INTERVALS.length
        ? { stage: INTERVALS.length, due: state.day + MASTERED_EVERY }
        : { stage: stage + 1, due: stage + 1 >= INTERVALS.length ? state.day + MASTERED_EVERY : state.day + INTERVALS[stage + 1] }
    }
  }
  return { ...state, day: state.day + 1, nextNew, cards, intro, reads: {} }
}

// Poems the parent says the child already knows: never read as new, never
// reviewed. Unmarking sends a poem back to the new ones.
export function setMastered(state, idList, on) {
  const cards = { ...state.cards }
  const intro = { ...state.intro }
  // The first reviews are spread over the next days, so marking a whole grade
  // doesn't make a hundred poems due on one morning.
  let k = 0
  for (const id of idList) {
    if (on) {
      if (cards[id]?.stage >= INTERVALS.length) continue // already known: keep its day
      cards[id] = { stage: INTERVALS.length, due: state.day + 1 + (k++ % MASTERED_EVERY) }
    } else {
      delete cards[id]
      delete intro[id]
    }
  }
  return { ...state, cards, intro }
}

// A study day with nothing to read (everything marked as known, or nothing
// due yet) passes on its own, so the plan never stalls on an empty day. It
// earns no star. Stops once nothing is left that could ever come due.
export function skipIdle(state, ids, opts) {
  let s = state
  for (let n = 0; n < 400; n++) {
    const waiting = ids.some((id) => !s.cards[id]) || Object.values(s.cards).some((c) => c.due !== null)
    if (!waiting || todayPlan(s, ids, opts).tasks.length) break
    s = { ...s, day: s.day + 1, skipped: (s.skipped ?? 0) + 1, reads: {} }
  }
  return s
}

export function summary(state, total) {
  const all = Object.values(state.cards)
  return {
    introduced: all.length,
    mastered: all.filter((c) => c.stage >= INTERVALS.length).length,
    total,
  }
}
