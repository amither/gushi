<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import poems from '../data/poems.json'
import PinyinLine from '../components/PinyinLine.vue'
import { createSpeaker } from '../lib/speech.js'
import { ttsMessage } from '../lib/deepseek.js'
import { settings, saveSettings, cloudVoice } from '../lib/settings.js'
import { plan, finishRead, readsOf, stars, streakDays } from '../lib/progress.js'
import { recorderSupported, startRecording, releaseMic } from '../lib/recorder.js'
import { saveRecording } from '../lib/recordings.js'
import { enqueueScore, statusOf } from '../lib/scorequeue.js'
import { tokensFor, marksFor } from '../lib/scoring.js'
import { dateKey } from '../lib/streak.js'
import { readerActivity, readerControls, armed } from '../lib/controls.js'

const props = defineProps({ id: String })
const router = useRouter()
const route = useRoute()

const poem = computed(() => poems.find((p) => p.id === props.id))
const who = computed(() => [poem.value.dynasty, poem.value.author].filter(Boolean).join('·'))

const RATES = ['慢', '正常']
const active = ref(-2) // -2 idle, -1 heading, >= 0 line index
const playing = computed(() => active.value !== -2)
const notice = ref('')
const showGloss = ref(false)
const task = computed(() => plan.value.tasks.find((t) => t.id === props.id))
// Reached from today's reading (开始读) rather than picked from the library:
// recording and scoring belong to the daily reading, not to browsing.
const drill = computed(() => !!route.query.drill)

const recording = ref(null) // handle from startRecording
const starting = ref(false) // opening the microphone
const stopping = ref(false) // ending the take and saving it
const finishing = ref(false) // saving 读完这遍
const micDenied = ref(false)
const canRecord = recorderSupported()
const level = ref(0) // microphone loudness while recording, 0..1
let levelTimer = null
let startedAt = 0 // when the running 结束录音 / 停止 began; see armed()
let playStartedAt = 0
// takeRef keeps what a take is for, so a take left unfinished still gets saved
// for the right poem.
let takeRef = null
const piece = computed(() => ({ subject: 'cn', ...poem.value }))
// The latest recording of this poem: scoring continues after leaving the page.
const lastRecId = ref(null)
const scoring = computed(() => statusOf(lastRecId.value))
const marks = computed(() =>
  scoring.value?.status === 'done' && scoring.value.score ? marksFor(tokensFor(piece.value), scoring.value.score) : {})

// One thing at a time: while something runs, only the control that ends it can
// be pressed. See lib/controls.js.
const activity = computed(() => readerActivity({
  finishing: finishing.value,
  starting: starting.value,
  stopping: stopping.value,
  recording: !!recording.value,
  listening: playing.value,
}))
const can = computed(() => readerControls({
  activity: activity.value,
  canListen: speaker.available,
  canRecord: canRecord && !micDenied.value,
  canFinish: !!task.value && readsOf(props.id) < task.value.times,
  line: !!poem.value,
  gloss: !!poem.value,
}))
const recordLabel = computed(() => ({
  starting: '🎙 准备录音…',
  recording: '⏺ 结束录音',
  stopping: '⏺ 正在保存…',
})[activity.value] ?? '🎙 录一遍')

// The recording just made, kept so a failed score can be tried again in place.
let lastRec = null
const canRescore = computed(() => !!lastRec && lastRecId.value === lastRec.id)
function rescore() {
  if (lastRec) runScore(lastRec)
}

function runScore(rec) {
  lastRec = rec
  lastRecId.value = rec.id
  const key = settings.dsKey.trim()
  if (!key) {
    notice.value = '还没有填 DeepSeek 密钥，这次只录音不打分'
    return
  }
  if (!settings.autoScore) return
  enqueueScore(rec, piece.value, key)
}

// Stopping saves the recording and scores it. A second tap waits for the
// first instead of saving the same reading twice.
let stopPromise = null
function stopRecording() {
  if (stopPromise) return stopPromise
  const handle = recording.value
  if (!handle) return Promise.resolve()
  stopping.value = true
  stopPromise = (async () => {
    try {
      const { blob, durationSec, silent } = await handle.stop()
      recording.value = null
      level.value = 0
      clearInterval(levelTimer)
      if (silent) {
        // Nothing was picked up: don't pretend we recorded something.
        lastRecId.value = null
        notice.value = '这次没有录到声音，请再录一遍'
        return
      }
      notice.value = ''
      const rec = { ...takeRef, blob, durationSec, at: Date.now() }
      rec.id = await saveRecording(rec)
      runScore(rec)
    } catch {
      recording.value = null
      notice.value = '录音保存失败，请再试一次'
    } finally {
      stopPromise = null
      stopping.value = false
    }
  })()
  return stopPromise
}

async function toggleRecord() {
  if (recording.value) {
    // A stop right after starting is the second tap of a double tap: ignore it.
    if (armed(startedAt)) stopRecording()
    return
  }
  if (activity.value !== 'idle' || !can.value.record) return
  stopAll() // the microphone would hear the model reading
  lastRecId.value = null
  notice.value = ''
  level.value = 0
  starting.value = true
  try {
    const handle = await startRecording({ onLevel: (v) => { level.value = v } })
    takeRef = { date: dateKey(), poemId: poem.value.id, title: poem.value.title }
    recording.value = handle
    micDenied.value = false
    startedAt = Date.now()
    // The level only moves while blocks arrive; fade it out if they stop.
    clearInterval(levelTimer)
    levelTimer = setInterval(() => { level.value = level.value * 0.6 }, 120)
  } catch (e) {
    if (e?.name === 'NotAllowedError') micDenied.value = true
    else notice.value = '录音启动失败，请再试一次'
  } finally {
    starting.value = false
  }
}

const reward = ref(false) // today's last poem was just read

// One finished read. When this poem has its reads, move on to the next poem
// of the day; when that was the last task, the day is done: show the stars.
// Straight on to the next study day (a child who knows the poems may do several).
function again() {
  reward.value = false
  router.replace({ path: `/read/${plan.value.tasks[0].id}`, query: route.query })
}

async function finish() {
  if (!can.value.finish) return
  stopAll()
  const id = props.id
  const times = task.value.times
  finishing.value = true
  try {
    if (await finishRead(id)) {
      reward.value = true
      return
    }
    if (readsOf(id) >= times) {
      const next = plan.value.tasks.find((t) => t.id !== id && readsOf(t.id) < t.times)
      if (next) router.replace({ path: `/read/${next.id}`, query: route.query })
    }
  } finally {
    finishing.value = false
  }
}

const speaker = createSpeaker({
  engine: () => settings.engine,
  cloud: () => cloudVoice(),
  rate: () => settings.rate,
  onError: (e) => (notice.value = ttsMessage(e)),
})

function listen() {
  if (playing.value) {
    if (armed(playStartedAt)) stopAll() // quick second tap of a double tap: ignore
    return
  }
  if (!can.value.listen) return
  releaseMic() // switching the audio session can leave the mic stream silent
  notice.value = ''
  playStartedAt = Date.now()
  speaker.play(poem.value, (i) => (active.value = i))
}
function stopAll() {
  speaker.stop()
  active.value = -2
}
function hearLine(i) {
  if (!can.value.line) return
  releaseMic()
  playStartedAt = Date.now()
  active.value = i
  speaker.playLine(poem.value.lines[i], i, (i2) => (active.value = i2))
}

onMounted(() => speaker.warm(poem.value))
watch(() => props.id, () => {
  if (recording.value) keepUnfinishedTake()
  stopAll()
  notice.value = ''
  showGloss.value = false
  lastRecId.value = null
  if (poem.value) speaker.warm(poem.value)
})
// Leaving the poem mid-recording keeps what was already read, saved without
// scoring (it can be scored later from Settings → 录音). A finished recording
// or a score already started keeps going on its own.
function keepUnfinishedTake() {
  const handle = recording.value
  const meta = takeRef
  recording.value = null
  stopping.value = false
  clearInterval(levelTimer)
  level.value = 0
  if (!handle) return Promise.resolve()
  return handle.stop()
    .then(({ blob, durationSec, silent }) => {
      if (meta && !silent) return saveRecording({ ...meta, blob, durationSec, at: Date.now() })
    })
    .catch(() => {})
}
onBeforeUnmount(() => {
  stopAll()
  keepUnfinishedTake().finally(releaseMic)
})
</script>

<template>
  <main v-if="poem" class="page reader">
    <div class="topbar">
      <button :disabled="!can.back" @click="stopAll(); router.push('/')">← 首页</button>
      <h1 class="muted">{{ poem.grade }} · 第 {{ poem.no }} 首</h1>
      <button @click="saveSettings({ pinyin: !settings.pinyin })">{{ settings.pinyin ? '拼音：开' : '拼音：关' }}</button>
      <button :disabled="!can.rate" @click="saveSettings({ rate: 1 - settings.rate })">语速：{{ RATES[settings.rate] }}</button>
    </div>

    <div class="layout">
      <div class="card poem" :style="{ '--n': poem.lines.length }">
        <h2 class="title" :class="{ active: active === -1 }">{{ poem.title }}</h2>
        <p class="who">{{ who }}</p>
        <div class="lines" :class="{ locked: !can.line }">
          <PinyinLine v-for="(l, i) in poem.lines" :key="i" :text="l" :show-pinyin="settings.pinyin"
                      :active="active === i" :marks="marks[i]" @click="hearLine(i)" />
        </div>
      </div>

      <div class="side">
        <!-- Reading tools sit together; 读完这遍 is kept apart so a thumb aiming
             for it can't land on the microphone. -->
        <div class="tools" :class="{ single: !drill }">
          <button class="primary listen" :disabled="!can.listen" @click="listen">
            {{ playing ? '⏹ 停止' : '🔊 听一遍' }}
          </button>
          <button v-if="drill" class="rec-btn" :class="{ live: ['starting', 'recording', 'stopping'].includes(activity) }"
                  :disabled="!can.record" @click="toggleRecord">
            {{ recordLabel }}
          </button>
        </div>

        <div v-if="recording || stopping" class="rec-live">
          <span class="rec-dot">●</span> {{ stopping ? '正在保存…' : '正在录音…' }}
          <span class="meter"><i :style="{ width: Math.round(level * 100) + '%' }" /></span>
          <span v-if="recording?.metered === false" class="muted">（录完才知道有没有声音）</span>
        </div>

        <div v-if="scoring" class="score" :class="scoring.status">
          <template v-if="scoring.status === 'scoring'">打分中…</template>
          <template v-else-if="scoring.status === 'error'">
            {{ scoring.message }}
            <small class="detail">（{{ scoring.kind || 'error' }}：{{ scoring.detail }}）</small>
            <button v-if="canRescore && can.rescore" class="retry" @click="rescore">🔄 重新打分</button>
          </template>
          <template v-else>
            <div class="stars">{{ scoring.score.stars ? '⭐'.repeat(scoring.score.stars) : '再试一次也很棒' }}</div>
            <div class="num">{{ scoring.score.score }} 分</div>
            <div class="muted">读对 {{ scoring.score.n - scoring.score.wrong.length - scoring.score.missed.length }}/{{ scoring.score.n }} 字</div>
            <div v-if="scoring.score.comment" class="comment">{{ scoring.score.comment }}</div>
          </template>
        </div>

        <div class="finish-zone">
          <button v-if="task" class="finish" :disabled="!can.finish" @click="finish">
            {{ finishing ? '正在保存…' : `✓ 读完这遍（${Math.min(readsOf(id), task.times)}/${task.times}）` }}
          </button>
          <template v-if="drill">
            <p v-if="micDenied" class="notice">没有麦克风权限，请家长在 iPad 设置里允许。</p>
            <p v-else-if="!canRecord" class="muted">这个浏览器不能录音。</p>
          </template>
          <p v-if="notice" class="notice">{{ notice }}</p>
          <p v-if="!speaker.available" class="muted">这个浏览器不支持朗读。</p>
          <button class="gloss-btn" :disabled="!can.gloss" @click="showGloss = true">释义</button>
        </div>
      </div>
    </div>

    <div v-if="showGloss" class="gloss-pop" @click="showGloss = false">
      <p class="gloss">{{ poem.gloss }}<span class="muted close">点任意处关闭</span></p>
    </div>
  </main>
  <main v-else class="page"><p>找不到这首诗。</p><button @click="router.push('/library')">← 目录</button></main>
  <div v-if="reward" class="reward" @click="router.push('/')">
    <div class="burst">
      <div class="big">⭐</div>
      <h2>第 {{ stars }} 天读完啦！</h2>
      <p>获得 1 颗星 · 一共 {{ stars }} 颗</p>
      <p v-if="streakDays > 1">🔥 连续 {{ streakDays }} 天</p>
      <div class="row">
        <button @click.stop="router.push('/')">回首页</button>
        <button v-if="plan.tasks.length" class="primary" @click.stop="again">接着读下一天</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.reader { padding-top: 12px; padding-bottom: 12px; }
.topbar { margin-bottom: 8px; }
.topbar h1 { font-size: 22px; font-weight: 500; }
.layout { display: grid; gap: 14px; grid-template-columns: 1fr; }
/* The font shrinks with the number of lines so the poem fits without scrolling. */
.poem { --reserve: 560px; --fs: min(48px, calc((100dvh - var(--reserve)) / (var(--n) * 1.9))); padding: 16px 20px; }
.title { margin: 0; text-align: center; font-size: 36px; padding: 2px 16px; border-radius: 16px; transition: background .2s; }
.title.active { background: var(--accent-soft); }
.who { text-align: center; color: var(--muted); font-size: 22px; margin: 2px 0 8px; min-height: 1em; }

.side { display: flex; flex-direction: column; gap: 16px; }
.side button { width: 100%; touch-action: manipulation; }
.tools { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.tools.single { grid-template-columns: 1fr; }
.listen { min-height: 84px; font-size: 28px; }
/* Recording is outlined until it runs, so the idle state can't be misread as
   读完这遍 and a running recording is unmistakable. */
.rec-live { display: flex; align-items: center; gap: 10px; font-size: 20px; color: #c62f26; }
.rec-dot { animation: pulse 1.2s ease-in-out infinite; }
.meter { flex: 1; height: 14px; border-radius: 7px; background: #f6e2df; overflow: hidden; }
.meter i { display: block; height: 100%; background: #d93025; border-radius: 7px; transition: width .12s; }
.rec-btn { min-height: 84px; font-size: 26px; background: var(--card); color: #c62f26; border: 2px solid #efb4ae; box-shadow: none; }
.rec-btn.live { background: #d93025; color: #fff; border-color: #d93025; animation: pulse 1.2s ease-in-out infinite; }
.rec-btn.live:disabled { opacity: 1; } /* the only control that works: don't grey it out */
.lines.locked { pointer-events: none; }
@keyframes pulse { 50% { opacity: .75; } }

.finish-zone { display: flex; flex-direction: column; gap: 10px; margin-top: 8px; padding-top: 18px; border-top: 1px dashed #e6d8c4; }
.finish-zone:empty { display: none; }
.finish { min-height: 88px; font-size: 28px; background: var(--ok); color: #fff; }
.finish:disabled { background: var(--ok); }
.side p { margin: 0; text-align: center; }

@media (orientation: landscape) {
  .layout { grid-template-columns: 1fr 300px; align-items: start; }
  .poem { --reserve: 250px; }
  .tools { grid-template-columns: 1fr; }
  /* 读完这遍 stays at the bottom of the column, far from the tools. */
  .finish-zone { margin-top: auto; }
}

.gloss-pop { position: fixed; inset: 0; background: rgba(43,33,24,.5); display: flex; align-items: center; justify-content: center; z-index: 5; padding: 32px; }
.gloss { font-size: 28px; line-height: 1.7; margin: 0; padding: 28px 32px; background: var(--card); border-radius: 28px; max-width: 760px; }
.close { display: block; font-size: 16px; margin-top: 12px; text-align: right; }
.gloss-btn { min-height: 0; padding: 4px 8px; background: none; box-shadow: none; font-size: 16px; color: var(--muted); align-self: flex-end; }
.notice { color: #d93025; font-size: 20px; }
.score { background: var(--card); border-radius: 20px; padding: 12px; text-align: center; font-size: 22px; box-shadow: 0 2px 6px rgba(0,0,0,.08); }
.retry { min-height: 56px; font-size: 22px; margin-top: 10px; background: var(--accent); color: #fff; }
.detail { display: block; font-size: 14px; color: var(--muted); word-break: break-all; margin-top: 4px; }
.score.scoring { color: var(--muted); }
.score .stars { font-size: 30px; }
.score .num { font-size: 28px; font-weight: 700; color: var(--accent); }
.score .comment { font-size: 20px; margin-top: 6px; }

.reward { position: fixed; inset: 0; background: rgba(43,33,24,.6); display: flex; align-items: center; justify-content: center; z-index: 10; }
.burst { background: var(--card); border-radius: 36px; padding: 40px 56px; text-align: center; animation: pop .5s ease-out; }
.burst h2 { margin: 8px 0; font-size: 34px; }
.burst p { font-size: 24px; margin: 6px 0; }
.burst .row { display: flex; gap: 16px; justify-content: center; margin-top: 16px; }
.big { font-size: 120px; line-height: 1; animation: spin 1s ease-out; }
@keyframes pop { from { transform: scale(.5); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes spin { from { transform: rotate(-200deg) scale(.3); } to { transform: rotate(0) scale(1); } }
</style>
