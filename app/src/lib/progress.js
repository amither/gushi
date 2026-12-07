import { reactive, computed } from 'vue'
import { getDB } from './db.js'
import poems from '../data/poems.json'
import { settings } from './settings.js'
import { newState, todayPlan, recordRead, dayDone, completeDay, summary } from './schedule.js'
import { dateKey, markCheckin, streak } from './streak.js'

const ids = poems.map((p) => p.id)
export const progress = reactive({ state: newState(), checkins: {}, loaded: false })

const opts = () => ({ newTimes: settings.newTimes, newPerDay: settings.newPerDay, reviewCap: settings.reviewCap })
export const plan = computed(() => todayPlan(progress.state, ids, opts()))
export const done = computed(() => dayDone(progress.state, plan.value))
export const stats = computed(() => summary(progress.state, ids.length))
export const doneToday = computed(() => !!progress.checkins[dateKey()]?.cn)
export const streakDays = computed(() => streak(progress.checkins, 'cn', dateKey()))
// One star for every study day finished, however many fall on one calendar day.
export const stars = computed(() => progress.state.day - 1)

export async function loadProgress() {
  const db = await getDB()
  progress.state = (await db.get('settings', 'plan')) ?? newState()
  progress.checkins = (await db.get('settings', 'checkins')) ?? {}
  progress.loaded = true
}

async function save() {
  const db = await getDB()
  await db.put('settings', JSON.parse(JSON.stringify(progress.state)), 'plan')
  await db.put('settings', JSON.parse(JSON.stringify(progress.checkins)), 'checkins')
}

// One finished read of a poem in today's plan. Closing the last task closes
// the study day: the schedule moves on and today is checked in. Returns true
// when that happened.
export async function finishRead(id) {
  if (!plan.value.tasks.some((t) => t.id === id)) return false
  progress.state = recordRead(progress.state, id)
  let closed = false
  if (dayDone(progress.state, plan.value)) {
    progress.state = completeDay(progress.state, ids, opts())
    const today = dateKey()
    progress.checkins = { ...progress.checkins, [today]: markCheckin(progress.checkins[today], today, 'cn') }
    closed = true
  }
  await save()
  return closed
}

export const readsOf = (id) => progress.state.reads[id] ?? 0
