import { APEX_URL } from './constants.js'
import { TransportError } from './errors.js'

export interface ApexRequestOptions {
  apexUrl?: string
  fetchImpl?: typeof fetch
}

export async function apexJson<T>(
  path: string,
  options: ApexRequestOptions & { method?: 'GET' | 'POST'; body?: unknown } = {},
): Promise<T> {
  const base = (options.apexUrl ?? APEX_URL).replace(/\/+$/, '')
  const url = /^https?:\/\//i.test(path)
    ? path
    : `${base}${path.startsWith('/') ? path : `/${path}`}`
  const requestFetch = options.fetchImpl ?? fetch
  const method = options.method ?? 'GET'
  const hasBody = options.body !== undefined

  let res: Response
  try {
    res = await requestFetch(url, {
      method,
      headers: hasBody ? { 'content-type': 'application/json' } : undefined,
      body: hasBody ? JSON.stringify(options.body) : undefined,
    })
  } catch (err) {
    throw new TransportError(
      `Request to ${url} failed: ${err instanceof Error ? err.message : String(err)}`,
    )
  }

  if (!res.ok) {
    throw new TransportError(`Request to ${url} returned HTTP ${res.status}`, res.status)
  }

  const text = await res.text()
  try {
    return (text ? JSON.parse(text) : null) as T
  } catch (err) {
    throw new TransportError(
      `Invalid JSON from ${url}: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
}
