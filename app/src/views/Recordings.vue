<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { listRecordings, deleteRecording, groupByDate, totalBytes } from '../lib/recordings.js'
import { createSpeaker } from '../lib/speech.js'
import { enqueueScore, statusOf } from '../lib/scorequeue.js'
import { settings } from '../lib/settings.js'
import poems from '../data/poems.json'

const router = useRouter()
const list = ref([])
const playing = ref(null)
const speaker = createSpeaker()
const groups = computed(() => groupByDate(list.value))
const byId = Object.fromEntries(poems.map((p) => [p.id, p]))
const status = (r) => statusOf(r.id) ?? (r.score ? { status: 'done', score: r.score } : null)

// Scores an old recording again, e.g. after a failed attempt or a new key.
function rescore(r) {
  const key = settings.dsKey.trim()
  if (!key) return (msg.value = '请先在设置里填 DeepSeek 密钥')
  const poem = byId[r.poemId]
  if (!poem) return (msg.value = '找不到这首诗，不能打分')
  msg.value = ''
  enqueueScore(r, { subject: 'cn', ...poem }, key)
}
const msg = ref('')
const mb = computed(() => (totalBytes(list.value) / 1024 / 1024).toFixed(1))

onMounted(async () => (list.value = await listRecordings()))

async function play(r) {
  if (playing.value === r.id) return stop()
  stop() // stop the previous one first: playBlob would leave it hanging
  playing.value = r.id
  await speaker.playBlob(r.blob)
  if (playing.value === r.id) playing.value = null
}
function stop() {
  speaker.stop()
  playing.value = null
}
async function remove(r) {
  if (!confirm(`删除《${r.title}》这条录音？`)) return
  if (playing.value === r.id) stop()
  await deleteRecording(r.id)
  list.value = list.value.filter((x) => x.id !== r.id)
}
onBeforeUnmount(stop)
</script>

<template>
  <main class="page">
    <div class="topbar">
      <button @click="router.push('/settings')">← 设置</button>
      <h1>录音</h1>
      <span class="muted">{{ list.length }} 条 · {{ mb }} MB</span>
    </div>
    <p v-if="msg" class="notice">{{ msg }}</p>
    <p v-if="!list.length" class="muted">还没有录音。读诗时点「🎙 录一遍」。</p>
    <section v-for="g in groups" :key="g.date">
      <h2>{{ g.date }}</h2>
      <div v-for="r in g.items" :key="r.id" class="card row">
        <button @click="play(r)">{{ playing === r.id ? '⏹' : '▶️' }}</button>
        <span class="t">《{{ r.title }}》</span>
        <span class="muted">{{ r.durationSec }} 秒</span>
        <span v-if="status(r)?.status === 'scoring'" class="muted">打分中…</span>
        <span v-else-if="status(r)?.status === 'done'" class="score">{{ '⭐'.repeat(status(r).score.stars) }} {{ status(r).score.score }} 分</span>
        <span v-if="status(r)?.status === 'error'" class="muted detail">{{ status(r).kind }}：{{ status(r).detail }}</span>
        <button v-if="!['scoring', 'done'].includes(status(r)?.status)" class="small" @click="rescore(r)">{{ status(r)?.status === 'error' ? '重新打分' : '打分' }}</button>
        <button class="del" @click="remove(r)">🗑</button>
      </div>
    </section>
  </main>
</template>

<style scoped>
h2 { font-size: 24px; margin: 24px 0 8px; }
.row { display: flex; align-items: center; gap: 14px; margin-bottom: 10px; padding: 14px 18px; }
.t { font-size: 26px; flex: 1; }
.score { font-size: 22px; }
.detail { font-size: 14px; max-width: 280px; word-break: break-all; }
.small { min-height: 48px; font-size: 18px; padding: 6px 16px; }
.notice { color: #d93025; }
</style>
