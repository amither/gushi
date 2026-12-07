<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import poems from '../data/poems.json'
import PinyinLine from '../components/PinyinLine.vue'
import { createSpeaker } from '../lib/speech.js'
import { ttsMessage } from '../lib/deepseek.js'
import { settings, saveSettings, cloudVoice } from '../lib/settings.js'
import { plan, finishRead, readsOf } from '../lib/progress.js'

const props = defineProps({ id: String })
const router = useRouter()

const poem = computed(() => poems.find((p) => p.id === props.id))
const prev = computed(() => poems[poem.value.no - 2])
const next = computed(() => poems[poem.value.no])
const who = computed(() => [poem.value.dynasty, poem.value.author].filter(Boolean).join('·'))

const RATES = ['慢', '正常']
const active = ref(-2) // -2 idle, -1 heading, >= 0 line index
const playing = computed(() => active.value !== -2)
const notice = ref('')
const cheer = ref('')
const task = computed(() => plan.value.tasks.find((t) => t.id === props.id))

async function finish() {
  stopAll()
  const closed = await finishRead(props.id)
  cheer.value = closed ? '🎉 今天的诗都读完啦！' : ''
  if (closed) router.push('/')
}

const speaker = createSpeaker({
  cloud: () => cloudVoice(),
  rate: () => settings.rate,
  onError: (e) => (notice.value = ttsMessage(e)),
})

function listen() {
  if (playing.value) return stopAll()
  notice.value = ''
  speaker.play(poem.value, (i) => (active.value = i))
}
function stopAll() {
  speaker.stop()
  active.value = -2
}
function hearLine(i) {
  active.value = i
  speaker.playLine(poem.value.lines[i], i, (i2) => (active.value = i2))
}
function go(p) {
  stopAll()
  router.replace(`/read/${p.id}`)
}

onMounted(() => speaker.warm(poem.value))
watch(() => props.id, () => {
  stopAll()
  notice.value = ''
  cheer.value = ''
  if (poem.value) speaker.warm(poem.value)
})
onBeforeUnmount(stopAll)
</script>

<template>
  <main v-if="poem" class="page reader">
    <div class="topbar">
      <button @click="stopAll(); router.push('/library')">← 目录</button>
      <h1 class="muted">{{ poem.grade }} · 第 {{ poem.no }} 首</h1>
      <button @click="saveSettings({ pinyin: !settings.pinyin })">{{ settings.pinyin ? '拼音：开' : '拼音：关' }}</button>
      <button @click="saveSettings({ rate: 1 - settings.rate })">语速：{{ RATES[settings.rate] }}</button>
    </div>

    <div class="card poem">
      <h2 class="title" :class="{ active: active === -1 }">{{ poem.title }}</h2>
      <p class="who">{{ who }}</p>
      <div class="lines">
        <PinyinLine v-for="(l, i) in poem.lines" :key="i" :text="l" :show-pinyin="settings.pinyin"
                    :active="active === i" @click="hearLine(i)" />
      </div>
      <p class="hint muted">点一句，可以单独再听一遍</p>
    </div>

    <div class="actions">
      <button :disabled="!prev" @click="go(prev)">← 上一首</button>
      <button class="primary listen" :disabled="!speaker.available" @click="listen">
        {{ playing ? '⏹ 停止' : '🔊 先听一遍' }}
      </button>
      <button :disabled="!next" @click="go(next)">下一首 →</button>
    </div>
    <div v-if="task" class="actions">
      <button class="primary finish" :disabled="readsOf(id) >= task.times" @click="finish">
        ✓ 读完这遍（{{ Math.min(readsOf(id), task.times) }}/{{ task.times }}）
      </button>
    </div>
    <p v-if="notice" class="notice center">{{ notice }}</p>
    <p v-if="!speaker.available" class="muted center">这个浏览器不支持朗读。</p>
  </main>
  <main v-else class="page"><p>找不到这首诗。</p><button @click="router.push('/library')">← 目录</button></main>
</template>

<style scoped>
.topbar h1 { font-size: 22px; font-weight: 500; }
.poem { padding: 32px 24px; }
.title { margin: 0; text-align: center; font-size: 40px; padding: 4px 16px; border-radius: 16px; transition: background .2s; }
.title.active { background: var(--accent-soft); }
.who { text-align: center; color: var(--muted); font-size: 24px; margin: 4px 0 20px; min-height: 1em; }
.hint { text-align: center; margin: 16px 0 0; }
.actions { display: flex; gap: 16px; margin-top: 24px; }
.actions button { flex: 1; }
.actions .listen { flex: 2; min-height: 84px; font-size: 30px; }
.finish { min-height: 84px; font-size: 28px; }
.center { text-align: center; }
.notice { color: #d93025; font-size: 20px; }
</style>
