import { getDB } from './db.js'
import { settings, loadSettings } from './settings.js'
import { loadProgress } from './progress.js'

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x)

// What goes into a backup file: progress, check-ins and settings. The API key
// stays out so a shared file never leaks it; recordings are too big to carry.
export function buildBackup(plan, checkins, s, now = new Date()) {
  return { app: 'gushi', version: 1, exportedAt: now.toISOString(), plan, checkins, settings: { ...s, dsKey: '' } }
}

// Throws when the text is not a usable backup.
export function parseBackup(text) {
  let b
  try {
    b = JSON.parse(text)
  } catch {
    throw new Error('这不是备份文件')
  }
  if (!isObj(b) || b.app !== 'gushi' || !isObj(b.plan) || !isObj(b.checkins) || !isObj(b.settings)) {
    throw new Error('这不是古诗晨读的备份文件')
  }
  if (typeof b.plan.day !== 'number' || !isObj(b.plan.cards)) throw new Error('备份里的进度不完整')
  return b
}

export async function exportBackup() {
  const db = await getDB()
  const plan = (await db.get('settings', 'plan')) ?? null
  const checkins = (await db.get('settings', 'checkins')) ?? {}
  return buildBackup(plan ?? { day: 1, nextNew: 0, skipped: 0, cards: {}, intro: {}, reads: {} }, checkins, settings)
}

export async function importBackup(text) {
  const b = parseBackup(text)
  const db = await getDB()
  const tx = db.transaction('settings', 'readwrite')
  tx.store.put(b.plan, 'plan')
  tx.store.put(b.checkins, 'checkins')
  // The key on this device stays.
  tx.store.put({ ...b.settings, dsKey: settings.dsKey }, 'app')
  await tx.done
  await Promise.all([loadSettings(), loadProgress()])
}
