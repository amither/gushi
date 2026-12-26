import { pickVoice } from './voices.js'
import { cachedSpeech } from './ttscache.js'
import { encodeWav } from './wav.js'

// What a read-aloud says: the title and author first, then each line.
// `author` is spoken as "<dynasty>，<author>"; items carry the line index to
// highlight (-1 for the heading).
export function readingPlan(poem) {
  const who = [poem.dynasty, poem.author].filter(Boolean).join('，')
  const head = [poem.title, who].filter(Boolean).join('，')
  return [{ text: head, line: -1 }, ...poem.lines.map((text, line) => ({ text, line }))]
}

// Synthesizes the lines of a plan three at a time. Returns one promise per
// item, each resolving to a Blob or null when that line failed, so the player
// can start on line 0 while the rest is still on its way. `alive()` lets a
// stopped reading drop the lines it has not requested yet.
export function fetchLines(items, cloud, { alive = () => true, onError, speech = cachedSpeech } = {}) {
  const todo = []
  const promises = items.map((it) => new Promise((resolve) => todo.push({ it, resolve })))
  let reported = false
  const worker = async () => {
    while (todo.length) {
      const { it, resolve } = todo.shift()
      if (!alive()) {
        resolve(null)
        continue
      }
      try {
        resolve(await speech(cloud.key, cloud.voice, it.text))
      } catch (e) {
        resolve(null) // this line failed; playItems ends the reading
        if (!reported) {
          reported = true
          onError?.(e)
        }
      }
    }
  }
  worker(); worker(); worker()
  return promises
}

// Playback speed for the cloud voice (its API has no rate setting).
const CLOUD_SPEED = [0.8, 1]
const SYSTEM_RATE = [0.6, 0.85]

// Reads poems with the DeepSeek voice when the settings engine is deepseek,
// else with the system voice. Once DeepSeek is chosen, a line that fails is
// not read with the system voice: the reading ends and reports why.
//
// iOS only lets a media element or speechSynthesis start from a tap, and stays
// silent for a sound started after an await unless something played in the tap.
// So there is one persistent Audio element, and play() primes the engine it
// will use synchronously before it waits for anything.
// opts.engine(): 'deepseek' | 'system'; without it, a cloud voice implies deepseek.
// opts.cloud(): { key, voice } | null; opts.rate(): 0 slow | 1 normal;
// opts.onError(err): once per reading when synthesis fails.
export function createSpeaker(opts = {}) {
  const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis
  const el = typeof Audio === 'undefined' ? null : new Audio()
  let token = 0
  let finish = null
  let silentUrl = null

  const useCloud = () => (opts.engine ? opts.engine() === 'deepseek' : !!opts.cloud?.())

  function stop() {
    token++
    if (el) {
      el.onended = null
      el.onerror = null
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
    if (synth && (synth.speaking || synth.pending)) synth.cancel()
    const f = finish
    finish = null
    f?.()
  }

  function prime() {
    if (!useCloud() && synth && typeof SpeechSynthesisUtterance !== 'undefined') {
      const u = new SpeechSynthesisUtterance(' ')
      u.volume = 0
      synth.speak(u)
    }
    if (!el) return
    silentUrl ??= URL.createObjectURL(new Blob([encodeWav(new Float32Array(1600), 16000)], { type: 'audio/wav' }))
    el.src = silentUrl
    el.play()?.catch?.(() => {})
  }

  function playBlob(blob) {
    return new Promise((resolve) => {
      if (!el) return resolve('error')
      const url = URL.createObjectURL(blob)
      const done = (r) => {
        URL.revokeObjectURL(url)
        resolve(r)
      }
      finish = () => done('stopped')
      el.onended = () => done('ended')
      el.onerror = () => done('error')
      el.src = url
      el.defaultPlaybackRate = el.playbackRate = CLOUD_SPEED[opts.rate?.() ?? 0]
      const p = el.play()
      if (p?.catch) p.catch((e) => done(e?.name === 'NotAllowedError' ? 'blocked' : 'error'))
    })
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
      const voice = pickVoice(synth.getVoices?.() ?? [], 'cn', opts.voiceURI?.())
      if (voice) u.voice = voice
      u.lang = voice?.lang ?? 'zh-CN'
      u.rate = SYSTEM_RATE[opts.rate?.() ?? 0]
      u.onend = done
      u.onerror = done
      synth.speak(u)
    })
  }

  async function playItems(items, onItem, my) {
    const cloudOn = useCloud()
    const cloud = cloudOn ? opts.cloud?.() : null
    if (cloudOn && !cloud?.key) {
      opts.onError?.({ kind: 'nokey' })
      return true
    }
    const blobs = cloudOn
      ? fetchLines(items, cloud, { alive: () => my === token, onError: opts.onError })
      : []
    for (let i = 0; i < items.length; i++) {
      if (my !== token) return false
      onItem(items[i].line)
      if (!cloudOn) {
        await speak(items[i].text)
        continue
      }
      const blob = await blobs[i]
      if (my !== token) return false
      if (!blob) return true // synthesis failed; fetchLines already reported it
      const r = await playBlob(blob)
      if (my !== token) return false
      if (r === 'ended') continue
      if (r === 'stopped') return false
      opts.onError?.({ kind: r }) // 'blocked' or 'error'
      return true
    }
    return my === token
  }

  // Reads the whole poem; onLine(i) is called as each line starts (-1 for the
  // heading, -2 when done). Resolves when finished or stopped.
  async function play(poem, onLine) {
    stop()
    const my = ++token
    prime()
    if (await playItems(readingPlan(poem), onLine, my)) {
      onLine(-2)
      stop()
    }
  }

  // Reads one line again (tap on a line).
  async function playLine(text, line, onLine) {
    stop()
    const my = ++token
    prime()
    if (await playItems([{ text, line }], () => {}, my)) onLine(-2)
  }

  // Fetches a poem's audio ahead of the tap so the first line starts quickly.
  function warm(poem) {
    if (!useCloud()) return
    const cloud = opts.cloud?.()
    if (cloud) fetchLines(readingPlan(poem), cloud, { onError: opts.onError })
  }

  return { play, playLine, playBlob, warm, stop, available: !!synth || !!el }
}
