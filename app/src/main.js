import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router.js'
import './style.css'
import './lib/sw.js'
import { loadSettings } from './lib/settings.js'
import { loadProgress } from './lib/progress.js'

Promise.all([loadSettings(), loadProgress()]).catch(() => {}).finally(() => createApp(App).use(createPinia()).use(router).mount('#app'))
