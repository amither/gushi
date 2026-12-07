<script setup>
import { computed } from 'vue'
import { lineChars } from '../lib/pinyin.js'

const props = defineProps({ text: String, showPinyin: Boolean, active: Boolean, marks: Object })
const chars = computed(() => lineChars(props.text))
</script>

<template>
  <p class="verse" :class="{ active }">
    <ruby v-for="(ch, i) in chars" :key="i" :class="marks?.[i]">{{ ch.c }}<rt>{{ showPinyin ? ch.p : '' }}</rt></ruby>
  </p>
</template>

<style scoped>
.verse { font-size: var(--fs, 48px); line-height: 1.5; margin: 2px 0; padding: 0 16px; border-radius: 16px; transition: background .2s; text-align: center; }
.verse.active { background: var(--accent-soft); }
ruby { margin: 0 2px; }
ruby.wrong { color: #d93025; text-decoration: underline wavy #d93025; text-underline-offset: 8px; }
ruby.missed { color: #c4bcb2; }
rt { font-size: calc(var(--fs, 48px) * .4); color: var(--muted); font-family: 'Helvetica Neue', sans-serif; }
</style>
