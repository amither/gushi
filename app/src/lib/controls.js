// The reader does one thing at a time (听一遍 / 准备录音 / 录音 / 保存 / 读完这遍).
// While something runs, only the control that ends it can be pressed, so a tap
// can't start a second activity that fights the first: the model reading played
// into the microphone, a take ended by pressing 听一遍, 读完这遍 pressed mid-take.

// 'idle' | 'listen' (听一遍) | 'starting' (opening the mic) | 'recording' |
// 'stopping' (saving the take) | 'finishing' (读完这遍 being saved)
export function readerActivity({ finishing, starting, stopping, recording, listening }) {
  if (finishing) return 'finishing'
  if (starting) return 'starting'
  if (stopping) return 'stopping'
  if (recording) return 'recording'
  return listening ? 'listen' : 'idle'
}

// Which controls can be pressed. Pinyin is not here on purpose: it only changes
// what is shown, and a child stuck on a character mid-take needs it.
export function readerControls({ activity, canListen, canRecord, canFinish, line, gloss }) {
  const idle = activity === 'idle'
  return {
    back: idle,
    rate: idle,
    gloss: idle,
    listen: (idle && canListen) || activity === 'listen',
    record: (idle && canRecord) || activity === 'recording',
    finish: idle && canFinish,
    line: (idle || activity === 'listen') && line,
    rescore: idle,
  }
}

// A stop this soon after starting is the second tap of a double tap: children
// double-tap, and stopping what they just started looks like nothing happened.
export const ARM_MS = 800
export const armed = (startedAt, now = Date.now()) => now - startedAt >= ARM_MS
