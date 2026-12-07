import { openDB } from 'idb'

let dbPromise

export function getDB() {
  if (dbPromise) return dbPromise
  const opening = openDB('gushi', 1, {
    upgrade(db) {
      db.createObjectStore('audio') // synthesized lines, key tts/<voice>/<sha1(text)>
      db.createObjectStore('settings')
    },
    terminated() {
      dbPromise = undefined
    },
  })
  dbPromise = opening
  // A failed open must not stay cached, or every later call would fail too.
  opening.catch(() => {
    if (dbPromise === opening) dbPromise = undefined
  })
  return opening
}

// Tests swap in a fresh fake indexedDB and need a new connection.
export function resetDB() {
  dbPromise = undefined
}
