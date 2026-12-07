import { pickVoice } from './voices.js'

// What a read-aloud says: the title and author first, then each line.
// `author` is spoken as "<dynasty>，<author>"; items carry the line index to
// highlight (-1 for the heading).
export function readingPlan(poem) {
  const who = [poem.dynasty, poem.author].filter(Boolean).join('，')
  const head = [poem.title, who].filter(Boolean).join('，')
  return [{ text: head, line: -1 }, ...poem.lines.map((text, line) => ({ text, line }))]
}

// Reads poems with the system voice. iOS only lets speech start from a tap and
// stays silent for a line spoken after an await unless something was spoken in
// the tap, so play() primes the engine synchronously first.
export function createSpeaker(opts = {}) {
  const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis
  let token = 0
  let finish = null

  function stop() {
    token++
    if (synth && (synth.speaking || synth.pending)) synth.cancel()
    const f = finish
    finish = null
    f?.()
  }

  function prime() {
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return
    const u = new SpeechSynthesisUtterance(' ')
    u.volume = 0
    synth.speak(u)
  }

  function speak(text) {
    return new Promise((resolve) => {
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return resolve()
      let timer = null
      const done = () => {
        clearTimeout(timer)
        resolve()
      }
      finish = done
      // Some browsers never fire onend; don't hang the reading.
      timer = setTimeout(done, text.length * 600 + 3000)
      const u = new SpeechSynthesisUtterance(text)
      const { voiceURI, rate = 0.7 } = opts.tts?.() ?? {}
      const voice = pickVoice(synth.getVoices?.() ?? [], 'cn', voiceURI)
      if (voice) u.voice = voice
      u.lang = voice?.lang ?? 'zh-CN'
      u.rate = rate
      u.onend = done
      u.onerror = done
      synth.speak(u)
    })
  }

  // Reads the whole poem; onLine(i) is called as each line starts (-1 for the
  // heading, -2 when done). Resolves when finished or stopped.
  async function play(poem, onLine, { heading = true } = {}) {
    stop()
    const my = ++token
    prime()
    const items = readingPlan(poem).filter((it) => heading || it.line >= 0)
    for (const it of items) {
      if (my !== token) return
      onLine(it.line)
      await speak(it.text)
    }
    if (my === token) {
      onLine(-2)
      stop()
    }
  }

  // Reads one line again (tap on a line).
  async function playLine(text, onDone) {
    stop()
    const my = ++token
    prime()
    await speak(text)
    if (my === token) onDone?.()
  }

  return { play, playLine, stop, available: !!synth }
}
