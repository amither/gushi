import { fixWavHeader } from './wav.js'

const BASE = 'https://api.deepseek.com'

// kind: auth | balance | server | network | timeout
export class TtsError extends Error {
  constructor(kind, message) {
    super(message)
    this.kind = kind
  }
}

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
    auth: '密钥不对',
    balance: '账户余额不足',
    timeout: '网络太慢',
    network: '网络连不上',
  }[err?.kind] ?? '服务出错'
  const fix = err?.kind === 'auth' ? '请家长在设置里检查密钥。' : err?.kind === 'balance' ? '请家长充值。' : ''
  return `DeepSeek 朗读失败：${why}，这次用系统语音朗读。${fix}`
}
