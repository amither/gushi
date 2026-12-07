import { describe, it, expect } from 'vitest'
import poems from '../src/data/poems.json'

describe('poems.json', () => {
  it('holds all 169 poems with unique ids', () => {
    expect(poems).toHaveLength(169)
    expect(new Set(poems.map((p) => p.id)).size).toBe(169)
  })

  it('has a title, grade and at least four lines in every poem', () => {
    for (const p of poems) {
      expect(p.title, p.id).toBeTruthy()
      expect(p.grade, p.id).toBeTruthy()
      expect(p.lines.length, p.title).toBeGreaterThanOrEqual(4)
    }
  })

  it('explains every poem in a sentence or two', () => {
    for (const p of poems) expect(p.gloss.length, p.title).toBeGreaterThan(10)
  })

  it('numbers poems 1..169 in book order', () => {
    expect(poems.map((p) => p.no)).toEqual(Array.from({ length: 169 }, (_, i) => i + 1))
    const pages = poems.map((p) => p.page)
    expect(pages).toEqual([...pages].sort((a, b) => a - b))
  })

  it('starts with 咏鹅 and ends with 题秋江独钓图', () => {
    expect(poems[0].title).toBe('咏鹅')
    expect(poems.at(-1).title).toBe('题秋江独钓图')
  })
})
