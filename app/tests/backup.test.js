import { test, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { resetDB } from '../src/lib/db.js'
import { settings, saveSettings, DEFAULTS } from '../src/lib/settings.js'
import { progress, markMastered, stars } from '../src/lib/progress.js'
import { newState } from '../src/lib/schedule.js'
import { exportBackup, importBackup, parseBackup } from '../src/lib/backup.js'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  resetDB()
  Object.assign(settings, DEFAULTS)
  progress.state = newState()
  progress.checkins = {}
})

test('a backup restores progress and settings but never carries the key', async () => {
  await saveSettings({ dsKey: 'sk-secret', newTimes: 2 })
  await markMastered(['p001', 'p002'], true)
  const text = JSON.stringify(await exportBackup())
  expect(text).not.toContain('sk-secret')

  globalThis.indexedDB = new IDBFactory()
  resetDB()
  Object.assign(settings, DEFAULTS, { dsKey: 'sk-local' })
  progress.state = newState()
  await importBackup(text)
  expect(progress.state.cards.p001.stage).toBe(6)
  expect(settings.newTimes).toBe(2)
  expect(settings.dsKey).toBe('sk-local')
  expect(stars.value).toBeGreaterThanOrEqual(0)
})

test('rejects files that are not backups', () => {
  expect(() => parseBackup('hello')).toThrow('不是备份')
  expect(() => parseBackup('{"app":"other"}')).toThrow()
  expect(() => parseBackup(JSON.stringify({ app: 'gushi', plan: { day: 1 }, checkins: {}, settings: {} }))).toThrow('不完整')
})
