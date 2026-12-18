export const APEX_URL = 'https://radhikachain.xyz'
export const PAY_URL = 'https://pay.radhikachain.xyz'
export const BTC_WS_URL = 'wss://btc.radhikachain.xyz/ws'
export const BTC_HTTP_URL = 'https://btc.radhikachain.xyz'

export const CANONICAL_PAY_TO = '0xE98Ce1C4d35C801550F36EeDAcd87217A9aa583E'

export const ASSETS = {
  TEMPO_USDCE: '0x20c000000000000000000000b9537d11c60e8b50',
  TEMPO_OUSD: '0x20c0000000000000000000006a37DA5C996874BE',
  BASE_USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
} as const

export const FREE_SAMPLE_PATHS = [
  '/recursos/muestra/signals',
  '/recursos/muestra/amenazas/vivas',
  '/recursos/muestra/attacks/pending',
  '/recursos/muestra/attacks/confirmed',
  '/recursos/muestra/mempool',
  '/recursos/muestra/chain/health',
  '/recursos/muestra/xdp/live',
  '/recursos/muestra/btc/live',
  '/api/telemetry/xdp/preview',
  '/api/telemetry/btc/preview',
] as const

export function resolveEndpointUrl(target: string, defaultOrigin: 'apex' | 'pay' = 'pay'): string {
  const trimmed = target.trim()
  if (!trimmed) {
    throw new Error('Target endpoint path or URL must not be empty')
  }
  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      throw new Error(`Refusing non-HTTPS remote URL: ${trimmed}`)
    }
    return parsed.toString()
  }
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  if (path.startsWith('/api/') || path.startsWith('/.well-known/') || path === '/openapi.json' || path === '/llms.txt') {
    return `${APEX_URL}${path}`
  }
  const base = defaultOrigin === 'apex' ? APEX_URL : PAY_URL
  return `${base}${path}`
}
