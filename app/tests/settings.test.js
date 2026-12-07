import { test, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { resetDB } from '../src/lib/db.js'
import { settings, loadSettings, saveSettings, cloudVoice, DEFAULTS } from '../src/lib/settings.js'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  resetDB()
  Object.assign(settings, DEFAULTS)
})

test('settings persist across a reload', async () => {
  await saveSettings({ dsKey: 'sk-1', dsVoice: 'tide', rate: 1 })
  Object.assign(settings, DEFAULTS)
  await loadSettings()
  expect(settings).toMatchObject({ dsKey: 'sk-1', dsVoice: 'tide', rate: 1, engine: 'deepseek' })
})

test('cloudVoice needs the DeepSeek engine and a key', async () => {
  expect(cloudVoice()).toBeNull()
  await saveSettings({ dsKey: ' sk-1 ' })
  expect(cloudVoice()).toEqual({ key: 'sk-1', voice: 'stella' })
  await saveSettings({ engine: 'system' })
  expect(cloudVoice()).toBeNull()
})
