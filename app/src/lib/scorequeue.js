import { reactive } from 'vue'
import { scoreRecording } from './scorer.js'
import { messageFor } from './deepseek.js'

// Scoring a recording takes a few seconds; the child meanwhile presses 读完这遍
// and moves to the next poem. So scoring lives here, outside the reader view,
// and the result is kept per recording id until the app restarts.
export const scoringStatus = reactive({}) // rec id -> { status, score?, message? }

// network hiccups and busy servers are worth one more try; a bad key is not
const TRANSIENT = new Set(['network', 'timeout', 'server'])
const SLEEP = (ms) => new Promise((r) => setTimeout(r, ms))

export async function withRetry(fn, { sleep = SLEEP, delay = 1500 } = {}) {
  try {
    return await fn()
  } catch (e) {
    if (!TRANSIENT.has(e?.kind)) throw e
    await sleep(delay)
    return fn()
  }
}

const running = new Set()
const tokens = new Map()
let seq = 0

export async function enqueueScore(rec, piece, key, { score = scoreRecording, ...opts } = {}) {
  const id = rec.id
  if (id == null || running.has(id)) return
  running.add(id)
  const my = ++seq
  tokens.set(id, my)
  scoringStatus[id] = { status: 'scoring' }
  const set = (v) => {
    if (tokens.get(id) === my) scoringStatus[id] = v
  }
  try {
    const result = await withRetry(() => score(rec, piece, key), opts)
    set({ status: 'done', score: result })
  } catch (e) {
    set({ status: 'error', message: messageFor(e), kind: e?.kind, detail: e?.message ?? String(e) })
  } finally {
    running.delete(id)
  }
}

export const statusOf = (id) => (id == null ? null : scoringStatus[id] ?? null)
