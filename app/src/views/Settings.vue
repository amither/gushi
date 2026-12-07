<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { settings, saveSettings, cloudVoice } from '../lib/settings.js'
import { VOICES, ttsMessage } from '../lib/deepseek.js'
import { createSpeaker } from '../lib/speech.js'
import { ttsCacheStats, clearTtsCache } from '../lib/ttscache.js'

const router = useRouter()
const key = ref(settings.dsKey)
const status = ref('')
const stats = ref({ count: 0, bytes: 0 })
const busy = ref(false)

const speaker = createSpeaker({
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
  status.value = key.value.trim() ? '密钥已保存' : '密钥已清除，将使用系统语音'
}

async function trial() {
  status.value = ''
  busy.value = true
  await saveKey()
  const before = status.value
  await speaker.playLine('床前明月光，疑是地上霜。', 0, () => {})
  busy.value = false
  if (status.value === before) status.value = cloudVoice() ? '试听完成' : '没有密钥，刚才用的是系统语音'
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
        <p class="muted">读过的诗会存在本机，再读不用联网，也不再花钱。没有密钥或失败时，自动用系统语音。</p>
      </template>

      <button class="primary" :disabled="busy" @click="trial">🔊 试听</button>
      <p v-if="status" class="status">{{ status }}</p>
    </div>

    <div v-if="settings.engine === 'deepseek'" class="card block">
      <h2>已缓存的朗读</h2>
      <p>{{ stats.count }} 句 · {{ mb(stats.bytes) }} MB</p>
      <button :disabled="!stats.count" @click="clearCache">清除缓存</button>
    </div>
  </main>
</template>

<style scoped>
.block { display: flex; flex-direction: column; gap: 16px; margin-bottom: 20px; align-items: flex-start; }
.block h2 { margin: 0; font-size: 26px; }
.row { display: flex; gap: 12px; flex-wrap: wrap; }
label { display: flex; flex-direction: column; gap: 8px; width: 100%; font-size: 20px; }
input { font: inherit; font-size: 22px; padding: 14px 16px; border: 2px solid var(--accent-soft); border-radius: 16px; width: 100%; user-select: text; -webkit-user-select: text; }
.status { margin: 0; font-size: 20px; }
</style>
