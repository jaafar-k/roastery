/** IndexedDB queue for idempotent POS writes while offline. */

export type QueuedMutation = {
  id: string
  path: string
  method: 'POST'
  body: unknown
  createdAt: number
  attempts: number
  lastError?: string
}

const DB_NAME = 'roastery-offline'
const DB_VERSION = 1
const STORE = 'queue'
const CHANGE_EVENT = 'roastery:offline-queue'

/** Only enqueue mutations that are safe to replay (idempotency key required). */
const QUEUEABLE: ReadonlyArray<{ method: string; pathPrefix: string }> = [
  { method: 'POST', pathPrefix: '/api/sales/checkout' },
]

export function isQueueableMutation(method: string, path: string, body: unknown): boolean {
  const m = method.toUpperCase()
  if (!QUEUEABLE.some((q) => q.method === m && path.startsWith(q.pathPrefix))) return false
  if (!body || typeof body !== 'object') return false
  const key = (body as { idempotencyKey?: unknown }).idempotencyKey
  return typeof key === 'string' && key.trim().length > 0
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
  })
}

function notify() {
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function subscribeOfflineQueue(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener)
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener)
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

export async function enqueueMutation(
  path: string,
  method: string,
  body: unknown,
): Promise<QueuedMutation> {
  const item: QueuedMutation = {
    id: crypto.randomUUID(),
    path,
    method: 'POST',
    body,
    createdAt: Date.now(),
    attempts: 0,
  }
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(item)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Queue write failed'))
  })
  db.close()
  notify()
  return item
}

export async function listQueuedMutations(): Promise<QueuedMutation[]> {
  const db = await openDb()
  const items = await new Promise<QueuedMutation[]>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    req.onsuccess = () => {
      const rows = (req.result as QueuedMutation[]) ?? []
      rows.sort((a, b) => a.createdAt - b.createdAt)
      resolve(rows)
    }
    req.onerror = () => reject(req.error ?? new Error('Queue read failed'))
  })
  db.close()
  return items
}

export async function queuedMutationCount(): Promise<number> {
  const db = await openDb()
  const count = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).count()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Queue count failed'))
  })
  db.close()
  return count
}

async function removeQueued(id: string) {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Queue delete failed'))
  })
  db.close()
  notify()
}

async function bumpAttempt(id: string, lastError: string) {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    const getReq = store.get(id)
    getReq.onsuccess = () => {
      const row = getReq.result as QueuedMutation | undefined
      if (!row) {
        resolve()
        return
      }
      store.put({ ...row, attempts: row.attempts + 1, lastError })
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Queue update failed'))
  })
  db.close()
  notify()
}

let flushing = false

/** Replay queued mutations in order. Safe to call often (single-flight). */
export async function flushOfflineQueue(
  send: (item: QueuedMutation) => Promise<void>,
): Promise<{ flushed: number; failed: number }> {
  if (flushing || !navigator.onLine) return { flushed: 0, failed: 0 }
  flushing = true
  let flushed = 0
  let failed = 0
  try {
    const items = await listQueuedMutations()
    for (const item of items) {
      try {
        await send(item)
        await removeQueued(item.id)
        flushed++
      } catch (err) {
        failed++
        const message = err instanceof Error ? err.message : 'Sync failed'
        await bumpAttempt(item.id, message)
        // Stop on first failure so order stays consistent (sales before later sales).
        break
      }
    }
  } finally {
    flushing = false
  }
  return { flushed, failed }
}
