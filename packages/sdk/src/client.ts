import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { enforceBudget, type BudgetPolicy } from './budget.js'
import { resolveEndpointUrl } from './constants.js'
import { InvalidChallengeError, MissingSignerError, TransportError } from './errors.js'
import { decodeBase64Json, parse402, type NormalizedOffer, type Parsed402 } from './parse402.js'

const execFileAsync = promisify(execFile)

export type PaymentHeaderSigner = (
  offer: NormalizedOffer,
  parsed: Parsed402,
  url: string,
) => Promise<Record<string, string>>

export interface PaidFetchOptions extends BudgetPolicy {
  method?: 'GET' | 'POST'
  body?: unknown
  headers?: Record<string, string>
  defaultOrigin?: 'apex' | 'pay'
  signer?: PaymentHeaderSigner
  tempoBin?: string
  fetchImpl?: typeof fetch
  dryRun?: boolean
}

export interface PaidFetchResult<T = unknown> {
  url: string
  status: number
  paid: boolean
  selectedOffer?: NormalizedOffer
  paymentReceipt?: unknown
  data: T
}

export async function inspect402(
  target: string,
  options?: {
    method?: 'GET' | 'POST'
    body?: unknown
    defaultOrigin?: 'apex' | 'pay'
    fetchImpl?: typeof fetch
  },
): Promise<Parsed402> {
  const url = resolveEndpointUrl(target, options?.defaultOrigin ?? 'pay')
  const f = options?.fetchImpl ?? fetch
  const method = options?.method ?? 'GET'
  const res = await f(url, {
    method,
    headers: options?.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  })
  if (res.status !== 402) {
    throw new InvalidChallengeError(`Expected HTTP 402 from ${url}, got HTTP ${res.status}`)
  }
  return parse402(res)
}

export async function fetchFreeSample<T = unknown>(
  target: string,
  options?: { defaultOrigin?: 'apex' | 'pay'; fetchImpl?: typeof fetch },
): Promise<{ url: string; status: number; data: T }> {
  const url = resolveEndpointUrl(target, options?.defaultOrigin ?? 'pay')
  const f = options?.fetchImpl ?? fetch
  const res = await f(url, { method: 'GET' })
  if (res.status === 402) {
    throw new InvalidChallengeError(`Endpoint ${url} requires payment (HTTP 402); use fetchFreeSample only on free routes`)
  }
  if (!res.ok) {
    throw new TransportError(`Free endpoint ${url} returned HTTP ${res.status}`, res.status)
  }
  const text = await res.text()
  const data = (text ? JSON.parse(text) : null) as T
  return { url, status: res.status, data }
}

function decodeReceipt(raw: string | null): unknown {
  if (!raw) return undefined
  try {
    return decodeBase64Json<unknown>(raw, 'payment-receipt')
  } catch {
    return raw
  }
}

export async function paidFetch<T = unknown>(
  target: string,
  options: PaidFetchOptions,
): Promise<PaidFetchResult<T>> {
  const url = resolveEndpointUrl(target, options.defaultOrigin ?? 'pay')
  const f = options.fetchImpl ?? fetch
  const method = options.method ?? 'GET'
  const init: RequestInit = {
    method,
    headers: {
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  }

  const probeRes = await f(url, init)
  if (probeRes.ok) {
    const data = (await probeRes.json()) as T
    return { url, status: probeRes.status, paid: false, data }
  }
  if (probeRes.status !== 402) {
    throw new TransportError(`Unexpected HTTP ${probeRes.status} from ${url}`, probeRes.status)
  }

  const parsed = parse402(probeRes)
  const selectedOffer = enforceBudget(parsed, {
    maxSpendUsd: options.maxSpendUsd,
    allowedPayTos: options.allowedPayTos,
    allowedRails: options.allowedRails,
    preferredRail: options.preferredRail,
    preferredCurrency: options.preferredCurrency,
  })

  if (options.dryRun) {
    return {
      url,
      status: 402,
      paid: false,
      selectedOffer,
      data: { dryRun: true, parsed, selectedOffer } as T,
    }
  }

  if (options.signer) {
    const authHeaders = await options.signer(selectedOffer, parsed, url)
    const paidRes = await f(url, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        ...authHeaders,
      },
    })
    if (!paidRes.ok) {
      throw new TransportError(`Paid request to ${url} failed with HTTP ${paidRes.status}`, paidRes.status)
    }
    const data = (await paidRes.json()) as T
    return {
      url,
      status: paidRes.status,
      paid: true,
      selectedOffer,
      paymentReceipt: decodeReceipt(paidRes.headers.get('payment-receipt')),
      data,
    }
  }

  if (options.tempoBin) {
    const args = ['request', '--max-spend', String(options.maxSpendUsd), '-X', method]
    if (options.body !== undefined) {
      args.push('-H', 'content-type: application/json', '-d', JSON.stringify(options.body))
    }
    args.push(url)
    const { stdout } = await execFileAsync(options.tempoBin, args, { timeout: 30_000 })
    return {
      url,
      status: 200,
      paid: true,
      selectedOffer,
      data: JSON.parse(stdout) as T,
    }
  }

  throw new MissingSignerError(selectedOffer.rail)
}
