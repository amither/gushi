<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { settings, saveSettings, cloudVoice } from '../lib/settings.js'
import { VOICES, ttsMessage } from '../lib/deepseek.js'
import { createSpeaker } from '../lib/speech.js'
import { ttsCacheStats, clearTtsCache } from '../lib/ttscache.js'
import { needRefresh, APP_VERSION, checkForUpdate, applyUpdate } from '../lib/sw.js'
import { updateStatus } from '../lib/version.js'
import { exportBackup, importBackup } from '../lib/backup.js'

const router = useRouter()
const key = ref(settings.dsKey)
const status = ref('')
const stats = ref({ count: 0, bytes: 0 })
const busy = ref(false)

const speaker = createSpeaker({
  engine: () => settings.engine,
  cloud: () => cloudVoice(),
  rate: () => settings.rate,
  onError: (e) => (status.value = ttsMessage(e)),
})

async function refresh() {
  stats.value = await ttsCacheStats()
}
onMounted(refresh)

const mb = (n) => (n / 1024 / 1024).toFixed(1)

async function saveKey() {
  await saveSettings({ dsKey: key.value.trim() })
  status.value = key.value.trim() ? '密钥已保存' : '密钥已清除'
}

let trialStopped = false
async function trial() {
  if (busy.value) { // a second tap stops the trial
    trialStopped = true
    speaker.stop()
    return
  }
  status.value = ''
  trialStopped = false
  busy.value = true
  await saveKey()
  const before = status.value
  try {
    await speaker.playLine('床前明月光，疑是地上霜。', 0, () => {})
  } finally {
    busy.value = false
  }
  if (status.value !== before) return // an error message was set
  status.value = trialStopped ? '已停止试听' : settings.engine === 'system' ? '试听完成（系统语音）' : '试听完成'
}

const checking = ref(false)
const updateText = ref('')
async function check() {
  checking.value = true
  updateText.value = ''
  const latest = await checkForUpdate()
  updateText.value = updateStatus({ current: APP_VERSION, latest, needRefresh: needRefresh.value }).text
  checking.value = false
}

const backupMsg = ref('')
async function doExport() {
  const blob = new Blob([JSON.stringify(await exportBackup(), null, 1)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `古诗晨读备份-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  backupMsg.value = '已导出，请把文件保存好（API 密钥和录音不在备份里）'
}
async function doImport(e) {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file || !confirm('用这个备份覆盖现在的进度和设置？')) return
  try {
    await importBackup(await file.text())
    key.value = settings.dsKey
    backupMsg.value = '已恢复'
  } catch (err) {
    backupMsg.value = err.message
  }
}

async function clearCache() {
  await clearTtsCache()
  await refresh()
}
</script>

<template>
  <main class="page">
    <div class="topbar">
      <button @click="speaker.stop(); router.push('/')">← 首页</button>
      <h1>设置</h1>
    </div>

    <div class="card block">
      <h2>录音</h2>
      <button @click="speaker.stop(); router.push('/recordings')">🎙 查看录音</button>
    </div>

    <div class="card block">
      <h2>每天的量</h2>
      <div class="stepper">
        <span>新诗</span>
        <button :disabled="settings.newPerDay <= 1" @click="saveSettings({ newPerDay: settings.newPerDay - 1 })">−</button>
        <b>{{ settings.newPerDay }} 首</b>
        <button :disabled="settings.newPerDay >= 3" @click="saveSettings({ newPerDay: settings.newPerDay + 1 })">＋</button>
      </div>
      <div class="stepper">
        <span>新诗读</span>
        <button :disabled="settings.newTimes <= 1" @click="saveSettings({ newTimes: settings.newTimes - 1 })">−</button>
        <b>{{ settings.newTimes }} 遍</b>
        <button :disabled="settings.newTimes >= 5" @click="saveSettings({ newTimes: settings.newTimes + 1 })">＋</button>
      </div>
      <div class="stepper">
        <span>最多复习</span>
        <button :disabled="settings.reviewCap <= 1" @click="saveSettings({ reviewCap: settings.reviewCap - 1 })">−</button>
        <b>{{ settings.reviewCap }} 首</b>
        <button :disabled="settings.reviewCap >= 8" @click="saveSettings({ reviewCap: settings.reviewCap + 1 })">＋</button>
      </div>
      <p class="muted">只影响之后的任务，已读的进度不变。</p>
    </div>

    <div class="card block">
      <h2>朗读声音</h2>
      <div class="row">
        <button :class="{ primary: settings.engine === 'deepseek' }" @click="saveSettings({ engine: 'deepseek' })">DeepSeek 语音</button>
        <button :class="{ primary: settings.engine === 'system' }" @click="saveSettings({ engine: 'system' })">系统语音</button>
      </div>

      <template v-if="settings.engine === 'deepseek'">
        <label>DeepSeek API 密钥
          <input v-model="key" type="password" autocomplete="off" placeholder="sk-..." @change="saveKey" />
        </label>
        <div class="row">
          <button v-for="v in VOICES" :key="v.id" :class="{ primary: settings.dsVoice === v.id }"
                  @click="saveSettings({ dsVoice: v.id })">{{ v.label }}</button>
        </div>
        <label class="check"><input type="checkbox" :checked="settings.autoScore" @change="saveSettings({ autoScore: $event.target.checked })" />
          录音后自动打分（用同一个密钥）</label>
        <p class="muted">读过的诗会存在本机，再读不用联网，也不再花钱。需要密钥；没有密钥或失败时不会改用系统语音。</p>
      </template>

      <button class="primary" @click="trial">{{ busy ? '⏹ 停止' : '🔊 试听' }}</button>
      <p v-if="status" class="status">{{ status }}</p>
    </div>

    <div v-if="settings.engine === 'deepseek'" class="card block">
      <h2>已缓存的朗读</h2>
      <p>{{ stats.count }} 句 · {{ mb(stats.bytes) }} MB</p>
      <button :disabled="!stats.count" @click="clearCache">清除缓存</button>
    </div>

    <div class="card block">
      <h2>备份</h2>
      <p class="muted">备份学习进度、打卡和设置。换 iPad 或清理浏览器数据前先导出。</p>
      <div class="row">
        <button @click="doExport">导出备份</button>
        <label class="filebtn">导入备份<input type="file" accept=".json,application/json" hidden @change="doImport" /></label>
      </div>
      <p v-if="backupMsg" class="status">{{ backupMsg }}</p>
    </div>

    <div class="card block">
      <h2>应用更新</h2>
      <p class="muted">当前版本 {{ APP_VERSION }}</p>
      <div class="row">
        <button :disabled="checking" @click="check">{{ checking ? '检查中…' : '检查更新' }}</button>
        <button v-if="needRefresh" class="primary" @click="applyUpdate">立即更新</button>
      </div>
      <p v-if="updateText" class="status">{{ updateText }}</p>
    </div>
  </main>
</template>

<style scoped>
.block { display: flex; flex-direction: column; gap: 16px; margin-bottom: 20px; align-items: flex-start; }
.block h2 { margin: 0; font-size: 26px; }
.row { display: flex; gap: 12px; flex-wrap: wrap; }
label { display: flex; flex-direction: column; gap: 8px; width: 100%; font-size: 20px; }
input { font: inherit; font-size: 22px; padding: 14px 16px; border: 2px solid var(--accent-soft); border-radius: 16px; width: 100%; user-select: text; -webkit-user-select: text; }
.stepper { display: flex; align-items: center; gap: 16px; font-size: 24px; }
.stepper span { width: 120px; }
.stepper b { min-width: 70px; text-align: center; }
.check { flex-direction: row; align-items: center; gap: 12px; }
.check input { width: 28px; height: 28px; }
.filebtn { display: inline-flex; align-items: center; min-height: 64px; padding: 16px 24px; border-radius: 20px; background: var(--card); font-size: 24px; flex-direction: row; width: auto; box-shadow: 0 2px 6px rgba(0,0,0,.08); }
.status { margin: 0; font-size: 20px; }
</style>
