import { openDB } from 'idb'

let dbPromise

export function getDB() {
  if (dbPromise) return dbPromise
  const opening = openDB('gushi', 2, {
    upgrade(db) {
      // Runs for every version step on databases that already exist, so only
      // add what is missing; re-creating a store aborts the upgrade.
      const store = (name, opts) => (db.objectStoreNames.contains(name) ? null : db.createObjectStore(name, opts))
      store('audio') // synthesized lines, key tts/<voice>/<sha1(text)>
      store('settings')
      store('recordings', { keyPath: 'id', autoIncrement: true })?.createIndex('date', 'date') // v2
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
