import { reactive } from 'vue'
import { getDB } from './db.js'

export const DEFAULTS = {
  engine: 'deepseek', // 'deepseek' | 'system'
  dsKey: '',
  dsVoice: 'stella',
  rate: 0, // 0 slow, 1 normal
  pinyin: true,
  autoScore: true, // score each recording when there is a key
  newTimes: 3, // times a new poem is read the first day
  newPerDay: 1, // new poems a day
  reviewCap: 4, // most old poems reviewed a day
}

export const settings = reactive({ ...DEFAULTS })

export async function loadSettings() {
  Object.assign(settings, DEFAULTS, (await (await getDB()).get('settings', 'app')) ?? {})
}

export async function saveSettings(patch) {
  Object.assign(settings, patch)
  await (await getDB()).put('settings', { ...settings }, 'app')
}

// The cloud voice to read with, or null for the system voice. Without a key
// there is nothing to call, whatever the engine says.
export function cloudVoice(s = settings) {
  return s.engine === 'deepseek' && s.dsKey.trim() ? { key: s.dsKey.trim(), voice: s.dsVoice } : null
}
