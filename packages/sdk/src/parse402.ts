import { ASSETS } from './constants.js'
import { InvalidChallengeError } from './errors.js'

export type RailKind = 'tempo' | 'x402' | 'evm' | 'prana' | 'radha'
export type UsdRailKind = 'tempo' | 'x402' | 'evm'

export function isUsdRail(rail: RailKind): rail is UsdRailKind {
  return rail === 'tempo' || rail === 'x402' || rail === 'evm'
}

export interface NormalizedOffer {
  rail: RailKind
  method: string
  intent: string
  currency: string
  symbol: string
  decimals: number
  amountAtomic: string
  amountMicroUsd: string
  amountUsd: string
  payTo: string
  network: string
  chainId?: number
  challengeId?: string
  realm?: string
  expires?: string
  description?: string
}

export interface Parsed402 {
  url?: string
  x402Version?: number
  resource?: { url?: string; description?: string; mimeType?: string }
  realm?: string
  offers: NormalizedOffer[]
  x402Accepts: Record<string, unknown>[]
  mppChallenges: Record<string, unknown>[]
  bazaar?: unknown
  minAmountUsd?: string
  maxAmountUsd?: string
  currencies: string[]
  networks: string[]
  payTos: string[]
}

function getHeader(headers: Headers | Record<string, string | undefined>, name: string): string | null {
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name)
  }
  const lower = name.toLowerCase()
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower && v !== undefined) return v
  }
  return null
}

export function decodeBase64Json<T>(raw: string, label = 'payload'): T {
  const cleaned = raw.trim()
  try {
    const json = Buffer.from(cleaned, 'base64url').toString('utf8')
    return JSON.parse(json) as T
  } catch {
    try {
      const json = Buffer.from(cleaned, 'base64').toString('utf8')
      return JSON.parse(json) as T
    } catch (err) {
      throw new InvalidChallengeError(
        `Failed to decode ${label} base64 JSON: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }
}

export function symbolForCurrency(currency: string): string {
  const lower = currency.toLowerCase()
  if (lower === ASSETS.TEMPO_USDCE.toLowerCase()) return 'USDC.e'
  if (lower === ASSETS.TEMPO_OUSD.toLowerCase()) return 'OUSD'
  if (lower === ASSETS.BASE_USDC.toLowerCase()) return 'USDC'
  return currency
}

export function atomicToMicroUsd(amountAtomic: string, decimals: number): bigint {
  if (!/^\d+$/.test(amountAtomic)) {
    throw new InvalidChallengeError(`Invalid atomic amount "${amountAtomic}"`)
  }
  const raw = BigInt(amountAtomic)
  if (decimals === 6) return raw
  if (decimals < 6) return raw * 10n ** BigInt(6 - decimals)
  return raw / 10n ** BigInt(decimals - 6)
}

export function formatMicroUsd(microUsd: bigint): string {
  const sign = microUsd < 0n ? '-' : ''
  const abs = microUsd < 0n ? -microUsd : microUsd
  const whole = abs / 1_000_000n
  const frac = (abs % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`
}

function splitPaymentChallenges(header: string): string[] {
  const chunks = header.split(/,\s*(?=Payment\s+)/i).map((s) => s.trim()).filter(Boolean)
  return chunks.filter((c) => /^Payment\s+/i.test(c))
}

function parsePaymentParams(segment: string): Record<string, string> {
  const out: Record<string, string> = {}
  const body = segment.replace(/^Payment\s+/i, '')
  const re = /([a-zA-Z0-9_-]+)="((?:[^"\\]|\\.)*)"/g
  let m: RegExpExecArray | null
  while ((m = re.exec(body)) !== null) {
    out[m[1]] = m[2].replace(/\\"/g, '"')
  }
  return out
}

export function parse402Headers(
  headers: Headers | Record<string, string | undefined>,
  url?: string,
): Parsed402 {
  const prHeader = getHeader(headers, 'payment-required')
  const wwwAuth = getHeader(headers, 'www-authenticate')

  if (!prHeader && !wwwAuth) {
    throw new InvalidChallengeError('402 response did not include Payment-Required or WWW-Authenticate header')
  }

  const offers: NormalizedOffer[] = []
  const x402Accepts: Record<string, unknown>[] = []
  const mppChallenges: Record<string, unknown>[] = []
  let x402Version: number | undefined
  let resource: Parsed402['resource']
  let bazaar: unknown
  let realm: string | undefined

  if (prHeader) {
    const decoded = decodeBase64Json<{
      x402Version?: number
      resource?: Parsed402['resource']
      accepts?: Record<string, unknown>[]
      extensions?: { bazaar?: unknown }
    }>(prHeader, 'Payment-Required')
    x402Version = decoded.x402Version
    resource = decoded.resource
    bazaar = decoded.extensions?.bazaar
    for (const acc of decoded.accepts ?? []) {
      x402Accepts.push(acc)
      const amount = String(acc.amount ?? '0')
      const asset = String(acc.asset ?? '')
      const extra = (acc.extra ?? {}) as Record<string, unknown>
      const decimals = typeof extra.decimals === 'number' ? extra.decimals : 6
      const micro = atomicToMicroUsd(amount, decimals)
      const net = String(acc.network ?? '')
      const chainPart = net.startsWith('eip155:') ? Number(net.slice(7)) : undefined
      offers.push({
        rail: 'x402',
        method: `x402/${String(acc.scheme ?? 'exact')}`,
        intent: String(acc.scheme ?? 'exact'),
        currency: asset,
        symbol: symbolForCurrency(asset),
        decimals,
        amountAtomic: amount,
        amountMicroUsd: micro.toString(),
        amountUsd: formatMicroUsd(micro),
        payTo: String(acc.payTo ?? ''),
        network: net,
        chainId: Number.isFinite(chainPart) ? chainPart : undefined,
      })
    }
  }

  if (wwwAuth) {
    for (const seg of splitPaymentChallenges(wwwAuth)) {
      const params = parsePaymentParams(seg)
      if (!params.request) continue
      const req = decodeBase64Json<{
        amount?: string
        currency?: string
        recipient?: string
        methodDetails?: { chainId?: number; decimals?: number }
      }>(params.request, 'WWW-Authenticate request')
      mppChallenges.push({ ...params, decodedRequest: req })
      if (!realm && params.realm) realm = params.realm
      const methodRaw = (params.method ?? '').toLowerCase()
      const reqCurrency = String(req.currency ?? '')
      const rail: RailKind =
        methodRaw === 'tempo'
          ? 'tempo'
          : methodRaw === 'evm'
            ? 'evm'
            : methodRaw === 'prana'
              ? 'prana'
              : methodRaw === 'radha' || reqCurrency.toUpperCase() === 'RADH'
                ? 'radha'
                : 'tempo'
      if (rail === 'prana') {
        offers.push({
          rail: 'prana',
          method: methodRaw || 'prana',
          intent: params.intent ?? 'charge',
          currency: reqCurrency || 'PRANA',
          symbol: 'PRANA',
          decimals: 0,
          amountAtomic: String(req.amount ?? '0'),
          amountMicroUsd: '0',
          amountUsd: '0',
          payTo: String(req.recipient ?? ''),
          network: 'prana',
          challengeId: params.id,
          realm: params.realm,
          expires: params.expires,
          description: params.description,
        })
        continue
      }
      if (rail === 'radha') {
        // RADH is 1:1 with BTC and uses 8 decimals; no USD oracle in the challenge, so
        // it stays out of automatic USD budget selection (fail-closed like PRANA).
        offers.push({
          rail: 'radha',
          method: methodRaw || 'radha',
          intent: params.intent ?? 'charge',
          currency: reqCurrency || 'RADH',
          symbol: 'RADH',
          decimals: 8,
          amountAtomic: String(req.amount ?? '0'),
          amountMicroUsd: '0',
          amountUsd: '0',
          payTo: String(req.recipient ?? ''),
          network: 'radhika',
          challengeId: params.id,
          realm: params.realm,
          expires: params.expires,
          description: params.description,
        })
        continue
      }
      const chainId = req.methodDetails?.chainId
      const decimals = typeof req.methodDetails?.decimals === 'number' ? req.methodDetails.decimals : 6
      const currency = reqCurrency
      const amount = String(req.amount ?? '0')
      const micro = atomicToMicroUsd(amount, decimals)
      const network = chainId ? `${rail === 'tempo' ? 'tempo' : 'eip155'}:${chainId}` : rail
      offers.push({
        rail,
        method: methodRaw || rail,
        intent: params.intent ?? 'charge',
        currency,
        symbol: symbolForCurrency(currency),
        decimals,
        amountAtomic: amount,
        amountMicroUsd: micro.toString(),
        amountUsd: formatMicroUsd(micro),
        payTo: String(req.recipient ?? ''),
        network,
        chainId,
        challengeId: params.id,
        realm: params.realm,
        expires: params.expires,
        description: params.description,
      })
    }
  }

  if (offers.length === 0) {
    throw new InvalidChallengeError('402 response parsed cleanly but contained zero payment offers')
  }

  const usdOffers = offers.filter((o) => isUsdRail(o.rail))
  const sortedMicro = usdOffers
    .map((o) => BigInt(o.amountMicroUsd))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

  return {
    url: url ?? resource?.url,
    x402Version,
    resource,
    realm,
    offers,
    x402Accepts,
    mppChallenges,
    bazaar,
    minAmountUsd: sortedMicro.length ? formatMicroUsd(sortedMicro[0]) : undefined,
    maxAmountUsd: sortedMicro.length ? formatMicroUsd(sortedMicro[sortedMicro.length - 1]) : undefined,
    currencies: [...new Set(offers.map((o) => o.symbol))],
    networks: [...new Set(offers.map((o) => o.network))],
    payTos: [...new Set(usdOffers.map((o) => o.payTo).filter(Boolean))],
  }
}

export function parse402(response: Response): Parsed402 {
  if (response.status !== 402) {
    throw new InvalidChallengeError(`Expected HTTP 402 response, received HTTP ${response.status}`)
  }
  return parse402Headers(response.headers, response.url)
}
