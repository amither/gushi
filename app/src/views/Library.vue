<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import poems from '../data/poems.json'

const router = useRouter()
const groups = computed(() => {
  const map = new Map()
  for (const p of poems) {
    if (!map.has(p.grade)) map.set(p.grade, [])
    map.get(p.grade).push(p)
  }
  return [...map].map(([grade, list]) => ({ grade, list }))
})
</script>

<template>
  <main class="page">
    <div class="topbar">
      <button @click="router.push('/')">← 首页</button>
      <h1>古诗 {{ poems.length }} 首</h1>
    </div>
    <section v-for="g in groups" :key="g.grade" class="group">
      <h2>{{ g.grade }} <span class="muted">{{ g.list.length }} 首</span></h2>
      <div class="grid">
        <button v-for="p in g.list" :key="p.id" class="item" @click="router.push(`/read/${p.id}`)">
          <span class="n muted">{{ p.no }}</span>
          <span class="t">{{ p.title }}</span>
          <span class="a muted">{{ p.author }}</span>
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.group h2 { font-size: 28px; margin: 28px 0 12px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 14px 18px; min-height: 84px; }
.t { font-size: 24px; }
.n, .a { font-size: 16px; }
</style>
