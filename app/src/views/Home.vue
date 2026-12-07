<script setup>
import { useRouter } from 'vue-router'
import poems from '../data/poems.json'

const router = useRouter()
const first = poems[0]
</script>

<template>
  <main class="page">
    <div class="topbar">
      <h1>古诗晨读</h1>
      <button @click="router.push('/settings')">⚙️</button>
    </div>
    <div class="card start">
      <p class="muted">今天从这里开始</p>
      <p class="name">《{{ first.title }}》</p>
      <button class="primary" @click="router.push(`/read/${first.id}`)">🔊 去听一听</button>
      <button @click="router.push('/library')">📖 全部 {{ poems.length }} 首</button>
    </div>
  </main>
</template>

<style scoped>
.start { text-align: center; display: flex; flex-direction: column; gap: 16px; align-items: center; }
.name { font-size: 44px; margin: 0; }
.start button { min-width: 280px; }
</style>
