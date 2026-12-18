import { APEX_URL, PAY_URL } from './constants.js'
import { TransportError } from './errors.js'

export interface CatalogResource {
  id: string
  origin: 'apex' | 'pay'
  method: string
  path: string
  url: string
  free: boolean
  priceUsd: string
  rails: string[]
  summary: string
}

export async function discoverCatalog(options?: {
  apexUrl?: string
  payUrl?: string
  fetchImpl?: typeof fetch
}): Promise<CatalogResource[]> {
  const apexUrl = (options?.apexUrl ?? APEX_URL).replace(/\/+$/, '')
  const payUrl = (options?.payUrl ?? PAY_URL).replace(/\/+$/, '')
  const f = options?.fetchImpl ?? fetch

  const [apexRes, payRes] = await Promise.all([
    f(`${apexUrl}/api/mpp/catalog`),
    f(`${payUrl}/openapi.json`),
  ])

  if (!apexRes.ok) {
    throw new TransportError(`Failed to fetch ${apexUrl}/api/mpp/catalog`, apexRes.status)
  }
  if (!payRes.ok) {
    throw new TransportError(`Failed to fetch ${payUrl}/openapi.json`, payRes.status)
  }

  const apexData = (await apexRes.json()) as {
    catalog?: Array<{
      id?: string
      method?: string
      path?: string
      description?: string
      priceUsd?: string
      rails?: string[]
      upstream?: string
    }>
  }

  const paySpec = (await payRes.json()) as {
    paths?: Record<
      string,
      Record<
        string,
        {
          summary?: string
          'x-payment-info'?: {
            price?: { amount?: string }
            protocols?: Array<Record<string, { method?: string; intent?: string }>>
          }
        }
      >
    >
  }

  const items: CatalogResource[] = []
  const seen = new Set<string>()

  for (const [path, ops] of Object.entries(paySpec.paths ?? {})) {
    for (const [methodLower, op] of Object.entries(ops)) {
      const method = methodLower.toUpperCase()
      const info = op['x-payment-info']
      const priceUsd = info?.price?.amount ?? '0'
      const free = priceUsd === '0' || path.startsWith('/recursos/muestra/')
      const rails: string[] = []
      for (const proto of info?.protocols ?? []) {
        if (proto.mpp?.method) rails.push(proto.mpp.method)
        if (proto.x402) rails.push('x402')
      }
      const key = `${payUrl}${path}:${method}`
      if (seen.has(key)) continue
      seen.add(key)
      items.push({
        id: path.replace(/^\//, '').replace(/\//g, '-'),
        origin: 'pay',
        method,
        path,
        url: `${payUrl}${path}`,
        free,
        priceUsd: free ? '0' : priceUsd,
        rails: free ? ['free'] : rails.length ? rails : ['tempo/charge', 'x402'],
        summary: op.summary ?? path,
      })
    }
  }

  for (const entry of apexData.catalog ?? []) {
    const path = entry.path ?? ''
    if (!path || path.startsWith('/api/mpp/proxy/')) continue
    const method = (entry.method ?? (path.startsWith('/api/mpp/') && path !== '/api/mpp/audit' ? 'POST' : 'GET')).toUpperCase()
    const url = `${apexUrl}${path}`
    const key = `${url}:${method}`
    if (seen.has(key)) continue
    seen.add(key)
    const priceUsd = entry.priceUsd ?? '0'
    const free = priceUsd === '0' || priceUsd === '0.00'
    items.push({
      id: entry.id ?? path,
      origin: 'apex',
      method,
      path,
      url,
      free,
      priceUsd: free ? '0' : priceUsd,
      rails: entry.rails ?? (free ? ['free'] : ['tempo/charge']),
      summary: entry.description ?? path,
    })
  }

  return items
}
