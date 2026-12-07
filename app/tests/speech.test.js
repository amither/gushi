import { describe, it, expect } from 'vitest'
import { readingPlan } from '../src/lib/speech.js'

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
