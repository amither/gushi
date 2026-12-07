import { createRouter, createWebHashHistory } from 'vue-router'
import Home from './views/Home.vue'
import Library from './views/Library.vue'
import Reader from './views/Reader.vue'
import Settings from './views/Settings.vue'
import Recordings from './views/Recordings.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: Home },
    { path: '/library', component: Library },
    { path: '/read/:id', component: Reader, props: true },
    { path: '/settings', component: Settings },
    { path: '/recordings', component: Recordings },
  ],
})
