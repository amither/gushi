import { describe, it, expect, afterEach, vi } from 'vitest'
import { readingPlan, fetchLines, createSpeaker } from '../src/lib/speech.js'

let speechImpl = async () => { throw new Error('unexpected cloud call') }
vi.mock('../src/lib/ttscache.js', () => ({
  cachedSpeech: (...args) => speechImpl(...args),
}))

describe('readingPlan', () => {
  it('announces title and author before the lines', () => {
    const plan = readingPlan({ title: '静夜思', dynasty: '唐', author: '李白', lines: ['床前明月光，', '疑是地上霜。'] })
    expect(plan).toEqual([
      { text: '静夜思，唐，李白', line: -1 },
      { text: '床前明月光，', line: 0 },
      { text: '疑是地上霜。', line: 1 },
    ])
  })

  it('skips the missing author or dynasty', () => {
    expect(readingPlan({ title: '江南', dynasty: '', author: '汉乐府', lines: [] })[0].text).toBe('江南，汉乐府')
    expect(readingPlan({ title: '画', dynasty: '', author: '', lines: [] })[0].text).toBe('画')
  })
})

describe('fetchLines', () => {
  const items = [{ text: 'a', line: -1 }, { text: 'b', line: 0 }, { text: 'c', line: 1 }]

  it('resolves one blob per item in order', async () => {
    const speech = async (key, voice, text) => `${key}/${voice}/${text}`
    const out = await Promise.all(fetchLines(items, { key: 'k', voice: 'v' }, { speech }))
    expect(out).toEqual(['k/v/a', 'k/v/b', 'k/v/c'])
  })

  it('gives null for a failed line and reports the error once', async () => {
    const errors = []
    const speech = async (_k, _v, text) => {
      if (text !== 'a') throw new Error(text)
      return 'ok'
    }
    const out = await Promise.all(fetchLines(items, { key: 'k', voice: 'v' }, { speech, onError: (e) => errors.push(e.message) }))
    expect(out).toEqual(['ok', null, null])
    expect(errors).toHaveLength(1)
  })

  it('stops requesting once the reading is no longer alive', async () => {
    const asked = []
    const speech = async (_k, _v, text) => { asked.push(text); return text }
    const out = await Promise.all(fetchLines(items, { key: 'k', voice: 'v' }, { speech, alive: () => false }))
    expect(out).toEqual([null, null, null])
    expect(asked).toEqual([])
  })
})

describe('createSpeaker', () => {
  afterEach(() => {
    delete globalThis.speechSynthesis
    delete globalThis.SpeechSynthesisUtterance
  })

  function installSystemVoice() {
    const spoken = []
    globalThis.speechSynthesis = {
      speaking: false,
      pending: false,
      getVoices: () => [],
      cancel: () => {},
      speak: (u) => {
        spoken.push(u.text)
        queueMicrotask(() => u.onend?.())
      },
    }
    globalThis.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text }
    }
    return spoken
  }

  it('reports a missing key instead of using the system voice', async () => {
    const spoken = installSystemVoice()
    const errors = []
    const lines = []
    const speaker = createSpeaker({
      engine: () => 'deepseek',
      cloud: () => null,
      onError: (e) => errors.push(e.kind),
    })
    await speaker.play({ title: '静夜思', lines: ['床前明月光，'] }, (i) => lines.push(i))
    expect(errors).toEqual(['nokey'])
    expect(spoken).toEqual([])
    expect(lines).toEqual([-2])
  })

  it('ends the reading on a failed DeepSeek line instead of using the system voice', async () => {
    const spoken = installSystemVoice()
    const errors = []
    speechImpl = async () => { throw Object.assign(new Error('offline'), { kind: 'network' }) }
    const speaker = createSpeaker({
      engine: () => 'deepseek',
      cloud: () => ({ key: 'k', voice: 'stella' }),
      onError: (e) => errors.push(e.kind),
    })
    await speaker.play({ title: '静夜思', lines: ['床前明月光，', '疑是地上霜。'] }, () => {})
    expect(errors).toEqual(['network'])
    expect(spoken).toEqual([])
  })

  it('uses the system voice when the system engine is chosen', async () => {
    const spoken = installSystemVoice()
    const speaker = createSpeaker({
      engine: () => 'system',
      cloud: () => ({ key: 'k', voice: 'stella' }),
    })
    await speaker.playLine('床前明月光，', 0, () => {})
    expect(spoken).toContain('床前明月光，')
  })
})
