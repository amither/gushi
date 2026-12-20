<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import poems from '../data/poems.json'
import { masteredIds, markMastered, stats } from '../lib/progress.js'

const router = useRouter()
const groups = computed(() => {
  const map = new Map()
  for (const p of poems) {
    if (!map.has(p.grade)) map.set(p.grade, [])
    map.get(p.grade).push(p)
  }
  return [...map].map(([grade, list]) => ({ grade, list }))
})

const editing = ref(false) // parent mode: tap a poem to mark it known
const upTo = ref(13)

function open(p) {
  if (editing.value) markMastered([p.id], !masteredIds.value.has(p.id))
  else router.push(`/read/${p.id}`)
}
function markFirst() {
  const n = Math.max(0, Math.min(poems.length, Math.floor(Number(upTo.value) || 0)))
  const ids = poems.slice(0, n).map((p) => p.id)
  if (!n || !confirm(`把前 ${n} 首都标为「已掌握」？之后不再当作新诗学，每 15 天复习一次。`)) return
  markMastered(ids, true)
}
function markGrade(g) {
  const on = !g.list.every((p) => masteredIds.value.has(p.id))
  if (confirm(`把${g.grade}的 ${g.list.length} 首${on ? '都标为「已掌握」' : '都改回「没学过」'}？`)) markMastered(g.list.map((p) => p.id), on)
}
</script>

<template>
  <main class="page">
    <div class="topbar">
      <button @click="router.push('/')">← 首页</button>
      <h1>古诗 {{ poems.length }} 首 <span class="muted">已掌握 {{ stats.mastered }}</span></h1>
      <button :class="{ primary: editing }" @click="editing = !editing">{{ editing ? '完成' : '家长标记' }}</button>
    </div>

    <div v-if="editing" class="card tip">
      <p>点一首诗，标记孩子已经会背（再点取消）。已掌握的诗不再当作新诗学，每 15 天复习一次。</p>
      <div class="bulk">
        <span>前</span>
        <input v-model.number="upTo" type="number" min="1" :max="poems.length" inputmode="numeric" />
        <span>首</span>
        <button @click="markFirst">都标为已掌握</button>
      </div>
    </div>

    <section v-for="g in groups" :key="g.grade" class="group">
      <h2>
        {{ g.grade }} <span class="muted">{{ g.list.length }} 首</span>
        <button v-if="editing" class="small" @click="markGrade(g)">
          {{ g.list.every((p) => masteredIds.has(p.id)) ? '全部取消' : '整册标为已掌握' }}
        </button>
      </h2>
      <div class="grid">
        <button v-for="p in g.list" :key="p.id" class="item" :class="{ known: masteredIds.has(p.id) }" @click="open(p)">
          <span class="n muted">{{ p.no }}</span>
          <span class="t">{{ p.title }}</span>
          <span class="a muted">{{ p.author }}</span>
          <span v-if="masteredIds.has(p.id)" class="mark">✓ 已掌握</span>
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.topbar h1 { font-size: 26px; }
.tip { margin-bottom: 8px; }
.tip p { margin: 0 0 12px; font-size: 20px; }
.bulk { display: flex; align-items: center; gap: 12px; font-size: 22px; }
.bulk input { width: 100px; font: inherit; font-size: 22px; padding: 10px; border: 2px solid var(--accent-soft); border-radius: 12px; user-select: text; -webkit-user-select: text; }
.group h2 { font-size: 28px; margin: 28px 0 12px; display: flex; align-items: center; gap: 12px; }
.small { min-height: 44px; font-size: 18px; padding: 6px 16px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 14px 18px; min-height: 84px; }
.item.known { background: #e6f6e8; }
.mark { font-size: 16px; color: var(--ok); }
.t { font-size: 24px; }
.n, .a { font-size: 16px; }
</style>
