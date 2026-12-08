<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import poems from '../data/poems.json'
import { plan, done, stats, streakDays, stars, doneToday, readsOf, progress } from '../lib/progress.js'

const router = useRouter()
const byId = Object.fromEntries(poems.map((p) => [p.id, p]))
const TYPE = { new: '新诗', review: '复习', week: '连读' }
const tasks = computed(() => plan.value.tasks.map((t) => ({ ...t, poem: byId[t.id], reads: readsOf(t.id) })))
const title = computed(() => (plan.value.kind === 'week' ? '周末连读：把这一周的诗从头读一遍' : '今天要读'))
// The first poem of the day that still needs reads.
const nextTask = computed(() => tasks.value.find((t) => t.reads < t.times))
const started = computed(() => tasks.value.some((t) => t.reads > 0))
const allIntroduced = computed(() => stats.value.introduced >= poems.length)
</script>

<template>
  <main class="page">
    <div class="topbar">
      <h1>⭐ {{ stars }}</h1>
      <span class="muted">🔥 连续 {{ streakDays }} 天</span>
      <button @click="router.push('/library')">📖 全部</button>
      <button @click="router.push('/settings')">⚙️</button>
    </div>

    <div class="card">
      <p class="muted">第 {{ progress.state.day }} 天 · 已学 {{ stats.introduced }}/{{ stats.total }} 首 · 已背熟 {{ stats.mastered }} 首</p>
      <h2>{{ doneToday && !tasks.length ? '今天读完啦 🎉' : title }}</h2>
      <p v-if="!tasks.length" class="muted">{{ allIntroduced ? '没有要复习的诗了，明天再来。' : '今天没有任务。' }}</p>
      <button v-if="nextTask" class="primary start" @click="router.push({ path: `/read/${nextTask.id}`, query: { drill: 1 } })">
        {{ started ? '▶ 继续读' : '▶ 开始读' }}
      </button>
      <button v-for="t in tasks" :key="t.id" class="task" :class="{ ok: t.reads >= t.times }" @click="router.push({ path: `/read/${t.id}`, query: { drill: 1 } })">
        <span class="tag" :class="t.type">{{ TYPE[t.type] }}</span>
        <span class="t">《{{ t.poem.title }}》</span>
        <span class="muted">{{ t.poem.author }}</span>
        <span class="n">{{ t.reads >= t.times ? '✓' : `${Math.min(t.reads, t.times)}/${t.times}` }}</span>
      </button>
    </div>
  </main>
</template>

<style scoped>

.start { min-height: 96px; font-size: 34px; border-radius: 28px; margin-bottom: 4px; }
h2 { margin: 4px 0 16px; font-size: 30px; }
.card { display: flex; flex-direction: column; gap: 12px; }
.task { display: flex; align-items: center; gap: 14px; width: 100%; text-align: left; border: 2px solid var(--accent-soft); box-shadow: none; }
.task.ok { opacity: .55; border-color: var(--ok); }
.t { font-size: 30px; }
.n { margin-left: auto; font-size: 24px; }
.tag { font-size: 18px; padding: 4px 12px; border-radius: 12px; background: var(--accent-soft); }
.tag.review { background: #e1f0ff; }
.tag.week { background: #e6f6e8; }
.topbar { gap: 16px; }
.topbar h1 { flex: 1; }
</style>
