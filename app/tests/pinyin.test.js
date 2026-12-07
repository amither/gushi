import { describe, it, expect } from 'vitest'
import { lineChars } from '../src/lib/pinyin.js'
import poems from '../src/data/poems.json'

const py = (text, ch) => lineChars(text).find((x) => x.c === ch).p

describe('lineChars', () => {
  it('gives pinyin per char and none for punctuation', () => {
    const r = lineChars('春眠不觉晓，')
    expect(r.map((x) => x.c).join('')).toBe('春眠不觉晓，')
    expect(r.at(-1).p).toBe('')
    expect(r[0].p).toBe('chūn')
  })

  it('reads polyphonic chars the way the textbook does', () => {
    expect(py('千里江陵一日还。', '还')).toBe('huán')
    expect(py('朝辞白帝彩云间，', '朝')).toBe('zhāo')
    expect(py('少小离家老大回，', '少')).toBe('shào')
    expect(py('乡音无改鬓毛衰。', '衰')).toBe('cuī')
    expect(py('一行白鹭上青天。', '行')).toBe('háng')
    expect(py('草长莺飞二月天，', '长')).toBe('zhǎng')
  })

  it('covers every char of every poem', () => {
    for (const p of poems) {
      for (const l of p.lines) {
        const r = lineChars(l)
        expect(r.map((x) => x.c).join(''), p.title).toBe(l)
        for (const x of r) if (/[一-鿿]/.test(x.c)) expect(x.p, `${p.title} ${x.c}`).toBeTruthy()
      }
    }
  })
})
