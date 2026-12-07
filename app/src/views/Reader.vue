<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import poems from '../data/poems.json'
import PinyinLine from '../components/PinyinLine.vue'
import { createSpeaker } from '../lib/speech.js'

const props = defineProps({ id: String })
const router = useRouter()

const poem = computed(() => poems.find((p) => p.id === props.id))
const prev = computed(() => poems[poem.value.no - 2])
const next = computed(() => poems[poem.value.no])
const who = computed(() => [poem.value.dynasty, poem.value.author].filter(Boolean).join('·'))

const RATES = [{ label: '慢', rate: 0.6 }, { label: '正常', rate: 0.85 }]
const rateIdx = ref(Number(localStorage.getItem('gushi.rate') ?? 0) === 1 ? 1 : 0)
const showPinyin = ref(localStorage.getItem('gushi.pinyin') !== '0')
const active = ref(-2) // -2 idle, -1 heading, >= 0 line index
const playing = computed(() => active.value !== -2)

const speaker = createSpeaker({ tts: () => ({ rate: RATES[rateIdx.value].rate }) })

function listen() {
  if (playing.value) return stopAll()
  speaker.play(poem.value, (i) => (active.value = i))
}
function stopAll() {
  speaker.stop()
  active.value = -2
}
function hearLine(i) {
  active.value = i
  speaker.playLine(poem.value.lines[i], () => (active.value = -2))
}
function toggleRate() {
  rateIdx.value = 1 - rateIdx.value
  localStorage.setItem('gushi.rate', String(rateIdx.value))
}
function togglePinyin() {
  showPinyin.value = !showPinyin.value
  localStorage.setItem('gushi.pinyin', showPinyin.value ? '1' : '0')
}
function go(p) {
  stopAll()
  router.replace(`/read/${p.id}`)
}

watch(() => props.id, stopAll)
onBeforeUnmount(stopAll)
</script>

<template>
  <main v-if="poem" class="page reader">
    <div class="topbar">
      <button @click="stopAll(); router.push('/library')">← 目录</button>
      <h1 class="muted">{{ poem.grade }} · 第 {{ poem.no }} 首</h1>
      <button @click="togglePinyin">{{ showPinyin ? '拼音：开' : '拼音：关' }}</button>
      <button @click="toggleRate">语速：{{ RATES[rateIdx].label }}</button>
    </div>

    <div class="card poem">
      <h2 class="title" :class="{ active: active === -1 }">{{ poem.title }}</h2>
      <p class="who">{{ who }}</p>
      <div class="lines">
        <PinyinLine v-for="(l, i) in poem.lines" :key="i" :text="l" :show-pinyin="showPinyin"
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
.center { text-align: center; }
</style>
