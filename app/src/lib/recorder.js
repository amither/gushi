export function recorderSupported() {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

// The microphone stream is released as soon as a recording stops: iOS shows an
// orange indicator in the status bar for as long as the stream is open.
const TIMESLICE_MS = 1000 // collect audio while recording, so a lost stop event loses nothing
const STOP_TIMEOUT_MS = 1500 // iOS Safari sometimes never fires onstop

let shared = null // the open microphone stream
let active = 0 // recordings in progress

const isLive = (stream) => stream.getTracks().every((t) => t.readyState === 'live')

export function releaseMic() {
  shared?.getTracks().forEach((t) => t.stop())
  shared = null
}

async function micStream() {
  if (shared && isLive(shared)) return shared
  shared = null // ended by the system (phone call, backgrounding): ask again
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  shared = stream
  return stream
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !active) releaseMic()
  })
}

// Resolves to a handle whose stop() always resolves to { blob, durationSec }
// within a moment, even if the browser never reports the stop; calling stop()
// again returns the same result. Rejects (NotAllowedError) if the microphone
// permission is denied.
export async function startRecording() {
  active++
  let stream
  let rec
  try {
    stream = await micStream()
    const mimeType = ['audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t))
    rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  } catch (e) {
    active--
    releaseMic()
    throw e
  }
  const chunks = []
  const started = Date.now()
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  let done = false
  let resolveResult
  let timer = null
  const result = new Promise((resolve) => { resolveResult = resolve })
  // Once only, however the recording ends (normal stop, system interruption,
  // error, or the timeout below). Lets the microphone go so iOS stops showing
  // the recording indicator.
  const finish = () => {
    if (done) return
    done = true
    clearTimeout(timer)
    active--
    if (!active) releaseMic()
    resolveResult({
      blob: new Blob(chunks, { type: rec.mimeType }),
      durationSec: Math.max(1, Math.round((Date.now() - started) / 1000)),
    })
  }
  rec.onstop = finish
  rec.onerror = finish
  try {
    rec.start(TIMESLICE_MS)
  } catch (e) {
    active--
    releaseMic()
    throw e
  }
  return {
    stop: () => {
      if (!done) {
        try {
          if (rec.state === 'inactive') finish()
          else rec.stop()
        } catch {
          finish() // e.g. InvalidStateError: the recorder already stopped
        }
        // onstop usually fires right away; if iOS drops it, finish with what
        // was collected rather than leaving the button and mic stuck.
        if (!done) timer = setTimeout(finish, STOP_TIMEOUT_MS)
      }
      return result
    },
  }
}
