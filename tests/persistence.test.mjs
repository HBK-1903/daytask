import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { readPersistent, saveCoreRecord, writePersistent, writePersistentBatch } from '../.test-dist/persistence.js'

test('IndexedDB persistence round-trips independent records', async () => {
  const key = `test-${Date.now()}-${Math.random()}`
  const value = [{ id: 9, title: 'iPhone local draft', done: false }]
  await writePersistent(key, value)
  assert.deepEqual(await readPersistent(key), value)
})

test('batch replacement is all-or-nothing when one value cannot be cloned', async () => {
  const key = `atomic-${Date.now()}-${Math.random()}`
  const untouched = `${key}-untouched`
  await writePersistent(key, { version: 'old' })
  await assert.rejects(writePersistentBatch({ [key]: { version: 'new' }, [untouched]: () => 'not cloneable' }))
  assert.deepEqual(await readPersistent(key), { version: 'old' })
  assert.equal(await readPersistent(untouched), undefined)
})

test('core record save reports durable IndexedDB success', async () => {
  const key = `core-${Date.now()}-${Math.random()}`
  const value = { saved: true, nested: [1, 2, 3] }
  assert.equal(await saveCoreRecord(key, value), true)
  assert.deepEqual(await readPersistent(key), value)
})

test('core record save falls back to localStorage and reports degraded durability', async () => {
  const originalIndexedDB = globalThis.indexedDB
  const originalLocalStorage = globalThis.localStorage
  const entries = new Map()
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem: (key, value) => entries.set(key, value),
    getItem: (key) => entries.get(key) ?? null,
    removeItem: (key) => entries.delete(key),
  } })
  try {
    assert.equal(await saveCoreRecord('fallback-record', { safe: 'backup' }), false)
    assert.deepEqual(JSON.parse(entries.get('fallback-record')), { safe: 'backup' })
  } finally {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: originalIndexedDB })
    if (originalLocalStorage === undefined) delete globalThis.localStorage
    else Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalLocalStorage })
  }
})
