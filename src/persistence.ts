const DB_NAME = 'daytask-local-data'
const DB_VERSION = 1
const STORE_NAME = 'records'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB desteklenmiyor.'))
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Yerel veri deposu açılamadı.'))
    request.onblocked = () => reject(new Error('Yerel veri deposu başka bir sekmede kilitli.'))
  })
}

export async function readPersistent<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).get(key)
    request.onsuccess = () => resolve(request.result as T | undefined)
    request.onerror = () => reject(request.error ?? new Error('Yerel kayıt okunamadı.'))
    transaction.oncomplete = () => db.close()
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error('Yerel kayıt okunamadı.')) }
  })
}

export async function writePersistentBatch(records: Record<string, unknown>, deleteKeys: string[] = []): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    let transaction: IDBTransaction
    try {
      transaction = db.transaction(STORE_NAME, 'readwrite')
      const store = transaction.objectStore(STORE_NAME)
      for (const [key, value] of Object.entries(records)) store.put(value, key)
      for (const key of deleteKeys) store.delete(key)
    } catch (error) {
      try { transaction!.abort() } catch { /* transaction already finished or aborted */ }
      db.close()
      reject(error)
      return
    }
    transaction.oncomplete = () => { db.close(); resolve() }
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error('Toplu yerel kayıt yazılamadı.')) }
    transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('Toplu yerel kayıt yazılamadı.')) }
  })
}

export async function writePersistent(key: string, value: unknown): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(value, key)
    transaction.oncomplete = () => { db.close(); resolve() }
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error('Yerel kayıt yazılamadı.')) }
    transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('Yerel kayıt yazılamadı.')) }
  })
}

export async function saveCoreRecord(key: string, value: unknown): Promise<boolean> {
  try {
    await writePersistent(key, value)
    try { localStorage.removeItem(key) } catch { /* the IDB copy is already durable */ }
    return true
  } catch {
    try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* caller surfaces the storage warning */ }
    return false
  }
}
