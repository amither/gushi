import { test, expect } from 'vitest'
import { synthesize, ttsMessage } from '../src/lib/deepseek.js'

function streamedWav() {
  const wav = new Uint8Array(46)
  wav.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0)
  new DataView(wav.buffer).setUint32(4, 0xffffffff, true)
  wav.set([...'WAVEfmt '].map((c) => c.charCodeAt(0)), 8)
  new DataView(wav.buffer).setUint32(16, 0, true) // empty fmt chunk keeps the test small
  wav.set([...'data'].map((c) => c.charCodeAt(0)), 20)
  new DataView(wav.buffer).setUint32(24, 0xffffffff, true)
  return wav.slice(0, 30)
}

test('synthesize posts text and voice and returns a fixed WAV blob', async () => {
  let seen
  const fetchImpl = async (url, init) => {
    seen = { url, auth: init.headers.Authorization, json: JSON.parse(init.body) }
    return new Response(streamedWav(), { status: 200, headers: { 'content-type': 'audio/wav' } })
  }
  const blob = await synthesize('sk-x', '床前明月光，', 'tide', { fetchImpl })
  expect(seen).toEqual({
    url: 'https://api.deepseek.com/v1/tools/tts', auth: 'Bearer sk-x',
    json: { text: '床前明月光，', voice_id: 'tide', format: 'wav' },
  })
  expect(blob.type).toBe('audio/wav')
  const v = new DataView(await blob.arrayBuffer())
  expect(v.getUint32(4, true)).toBe(22)
  expect(v.getUint32(24, true)).toBe(2)
})

test.each([[401, 'auth'], [403, 'auth'], [402, 'balance'], [503, 'server'], [429, 'server']])(
  'HTTP %i is reported as %s',
  async (code, kind) => {
    const err = await synthesize('k', 'x', 'stella', { fetchImpl: async () => new Response('{}', { status: code }) }).catch((e) => e)
    expect(err.kind).toBe(kind)
  },
)

test('a request that cannot connect is a network error', async () => {
  const err = await synthesize('k', 'x', 'stella', { fetchImpl: async () => { throw new TypeError('offline') } }).catch((e) => e)
  expect(err.kind).toBe('network')
})

test('ttsMessage tells the parent why the cloud voice failed and that it did not fall back', () => {
  expect(ttsMessage({ kind: 'auth' })).toContain('密钥不对')
  expect(ttsMessage({ kind: 'balance' })).toContain('充值')
  expect(ttsMessage({ kind: 'nokey' })).toContain('密钥')
  expect(ttsMessage(new Error('x'))).toContain('服务出错')
  expect(ttsMessage({ kind: 'network' })).toContain('没有改用系统语音')
})
