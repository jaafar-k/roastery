import { enqueueMutation, isQueueableMutation } from '@/lib/offline-queue'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly retryAfterMs?: number

  constructor(status: number, code: string, message: string, retryAfterMs?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.retryAfterMs = retryAfterMs
  }
}

let csrfToken: string | null = null

export async function ensureCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken
  const res = await fetch('/api/auth/csrf', { credentials: 'include' })
  if (!res.ok) throw new ApiError(res.status, 'csrf_failed', 'Unable to fetch CSRF token.')
  const data = (await res.json()) as { token: string }
  csrfToken = data.token
  return csrfToken
}

export function clearCsrfToken() {
  csrfToken = null
}

type ApiOptions = Omit<RequestInit, 'body'> & {
  body?: unknown
  skipCsrf?: boolean
  /** Set false to disable automatic retries (default: on for safe requests). */
  retry?: boolean
  /** Skip offline queue even for queueable mutations. */
  skipOfflineQueue?: boolean
}

const RETRYABLE_STATUS = new Set([408, 429, 502, 503, 504])
const MAX_ATTEMPTS = 4
const BASE_DELAY_MS = 300

function isSafeMethod(method: string) {
  return method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
}

function hasIdempotencyKey(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false
  const key = (body as { idempotencyKey?: unknown }).idempotencyKey
  return typeof key === 'string' && key.trim().length > 0
}

function canRetryRequest(method: string, body: unknown, retryOpt?: boolean): boolean {
  if (retryOpt === false) return false
  return isSafeMethod(method) || hasIdempotencyKey(body)
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function parseRetryAfterMs(header: string | null): number | undefined {
  if (!header) return undefined
  const asInt = Number(header)
  if (Number.isFinite(asInt) && asInt >= 0) return Math.min(asInt * 1000, 30_000)
  const when = Date.parse(header)
  if (!Number.isNaN(when)) return Math.min(Math.max(0, when - Date.now()), 30_000)
  return undefined
}

function backoffMs(attempt: number, retryAfterMs?: number): number {
  if (retryAfterMs != null) return retryAfterMs
  const exp = BASE_DELAY_MS * 2 ** attempt
  const jitter = Math.floor(Math.random() * BASE_DELAY_MS)
  return Math.min(exp + jitter, 8_000)
}

async function queueIfPossible(
  path: string,
  method: string,
  body: unknown,
  skipOfflineQueue?: boolean,
): Promise<never> {
  if (!skipOfflineQueue && isQueueableMutation(method, path, body)) {
    await enqueueMutation(path, method, body)
    throw new ApiError(0, 'offline_queued', 'Saved offline. Will sync when back online.')
  }
  throw new ApiError(0, 'network_error', 'Network error. Check the connection and try again.')
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const unsafe = !isSafeMethod(method)
  const retryable = canRetryRequest(method, options.body, options.retry)
  const maxAttempts = retryable ? MAX_ATTEMPTS : 1
  let csrfRetried = false

  let lastError: unknown

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await once<T>(path, options, method, unsafe)
    } catch (err) {
      lastError = err

      if (
        err instanceof ApiError &&
        err.status === 400 &&
        err.code === 'csrf_invalid' &&
        !csrfRetried
      ) {
        csrfRetried = true
        clearCsrfToken()
        try {
          return await once<T>(path, options, method, unsafe)
        } catch (csrfErr) {
          lastError = csrfErr
          err = csrfErr
        }
      }

      const networkFail = err instanceof ApiError && err.code === 'network_error'
      const statusRetry = err instanceof ApiError && RETRYABLE_STATUS.has(err.status)
      const canContinue = retryable && attempt < maxAttempts - 1 && (networkFail || statusRetry)

      if (canContinue) {
        await sleep(backoffMs(attempt, err instanceof ApiError ? err.retryAfterMs : undefined))
        continue
      }

      if (networkFail) {
        await queueIfPossible(path, method, options.body, options.skipOfflineQueue)
      }

      throw err
    }
  }

  throw lastError
}

async function once<T>(
  path: string,
  options: ApiOptions,
  method: string,
  unsafe: boolean,
): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')

  if (unsafe && !options.skipCsrf) {
    const token = await ensureCsrfToken()
    headers.set('X-CSRF-TOKEN', token)
  }

  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }

  let res: Response
  try {
    res = await fetch(path, {
      ...options,
      method,
      headers,
      credentials: 'include',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, 'network_error', 'Network error. Check the connection and try again.')
  }

  if (res.status === 204) {
    return undefined as T
  }

  const contentType = res.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json') ? await res.json() : null

  if (!res.ok) {
    const code = (payload as { code?: string } | null)?.code ?? 'request_failed'
    const message = (payload as { message?: string } | null)?.message ?? res.statusText
    if (res.status === 400 && code === 'csrf_invalid') {
      clearCsrfToken()
    }
    const retryAfterMs = res.status === 429 ? parseRetryAfterMs(res.headers.get('Retry-After')) : undefined
    throw new ApiError(res.status, code, message, retryAfterMs)
  }

  return payload as T
}
