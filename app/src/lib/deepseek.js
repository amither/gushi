import { fixWavHeader } from './wav.js'

const BASE = 'https://api.deepseek.com'

// kind: auth | balance | server | network | timeout | bad (unusable model
// output) | short (nothing to score)
export class ScoringError extends Error {
  constructor(kind, message) {
    super(message)
    this.kind = kind
  }
}
const TtsError = ScoringError

export const VOICES = [
  { id: 'stella', label: '海星（女声）' },
  { id: 'tide', label: '暗潮（男声）' },
]

// Speech rate can't be set on the API; the player slows playback instead.
export async function synthesize(key, text, voice = 'stella', { fetchImpl = globalThis.fetch, timeoutMs = 30000 } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    let res
    try {
      res = await fetchImpl(`${BASE}/v1/tools/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ text, voice_id: voice, format: 'wav' }),
        signal: ctrl.signal,
      })
    } catch (e) {
      throw new TtsError(ctrl.signal.aborted ? 'timeout' : 'network', e.message)
    }
    if (res.status === 401 || res.status === 403) throw new TtsError('auth', `HTTP ${res.status}`)
    if (res.status === 402) throw new TtsError('balance', 'HTTP 402')
    if (!res.ok) throw new TtsError('server', `HTTP ${res.status}`)
    let buf
    try {
      buf = await res.arrayBuffer()
    } catch {
      throw new TtsError(ctrl.signal.aborted ? 'timeout' : 'server', '返回内容读取失败')
    }
    return new Blob([fixWavHeader(buf)], { type: 'audio/wav' })
  } finally {
    clearTimeout(timer)
  }
}

export function ttsMessage(err) {
  const why = {
    nokey: '还没有填密钥',
    auth: '密钥不对',
    balance: '账户余额不足',
    timeout: '网络太慢',
    network: '网络连不上',
    blocked: '浏览器不允许播放',
    error: '声音播放失败',
  }[err?.kind] ?? '服务出错'
  const fix = err?.kind === 'nokey' ? '请家长在设置里填密钥，或选择系统语音。'
    : err?.kind === 'auth' ? '请家长在设置里检查密钥。'
    : err?.kind === 'balance' ? '请家长充值。' : ''
  return `DeepSeek 朗读失败：${why}，这次没有改用系统语音。${fix}`
}

async function call(url, init, { fetchImpl = globalThis.fetch, timeoutMs, as = 'json' }) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    let res
    try {
      res = await fetchImpl(url, { ...init, signal: ctrl.signal })
    } catch (e) {
      throw new ScoringError(ctrl.signal.aborted ? 'timeout' : 'network', e.message)
    }
    if (res.status === 401 || res.status === 403) throw new ScoringError('auth', `HTTP ${res.status}`)
    if (res.status === 402) throw new ScoringError('balance', 'HTTP 402')
    if (!res.ok) throw new ScoringError('server', `HTTP ${res.status}`)
    try {
      return await res.json()
    } catch {
      throw new ScoringError(ctrl.signal.aborted ? 'timeout' : 'server', '返回内容不是 JSON')
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function transcribe(key, wav, opts = {}) {
  const form = new FormData()
  form.append('file', wav, 'reading.wav')
  const j = await call(`${BASE}/v1/tools/asr`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  }, { timeoutMs: 30000, ...opts })
  return { text: (j.text ?? '').trim(), durationMs: j.duration_ms ?? 0 }
}

// thinking: true lets the model reason first: slow (10–30 s) but reliable.
// false answers in about a second.
export async function chatJSON(key, messages, { thinking = true, ...opts } = {}) {
  const mode = thinking
    ? { thinking: { type: 'enabled' }, reasoning_effort: 'high' }
    : { thinking: { type: 'disabled' }, temperature: 0 }
  const j = await call(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: 'deepseek-flash', ...mode, response_format: { type: 'json_object' }, messages }),
  }, { timeoutMs: thinking ? 90000 : 20000, ...opts })
  return j.choices?.[0]?.message?.content ?? ''
}

export function messageFor(err) {
  switch (err?.kind) {
    case 'empty': return '这段录音没有声音，请再录一遍'
    case 'decode': return '这段录音在 iPad 上读不出来，请再录一遍'
    case 'auth': return '打分密钥不对，请家长在设置里检查'
    case 'balance': return 'DeepSeek 账户余额不足，请家长充值'
    case 'short': return '没听清，再读一遍试试'
    case 'bad': return '打分结果不完整，可以在录音里重新打分'
    case 'timeout': return '打分等太久了，可以在录音里重新打分'
    case 'network': return '网络连不上，联网后可以在录音里重新打分'
    case 'server': return 'DeepSeek 现在忙，可以稍后在录音里重新打分'
    default: return '这次没打成分，可以在录音里重新打分'
  }
}
