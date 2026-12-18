import { APEX_URL, BTC_HTTP_URL, BTC_WS_URL, PAY_URL } from './constants.js'
import { TransportError } from './errors.js'

export interface BtcNodeStatus {
  network: string
  chain: string
  ready: boolean
  read_only: boolean
  initialblockdownload: boolean
  blocks: number
  headers: number
  verificationprogress: number
  bestblockhash: string
  peers: number
  pruned: boolean
  pruneheight: number
  size_on_disk: number
  tip_time: number
  state_age_seconds: number
  mempool: {
    size: number
    bytes: number
    usage: number
    maxmempool: number
    mempoolminfee: number
  }
  zmq: {
    hashblock: boolean
    rawblock: boolean
    rawtx: boolean
  }
  wsCleanClose?: boolean
}

export interface StackHealthReport {
  ok: boolean
  checkedAt: string
  apex: { ok: boolean; status: number; mppPaymentsCount?: number }
  pay: { ok: boolean; status: number; pathsCount?: number }
  btcHttp: { ok: boolean; status: number; version?: string }
  btcWss: { ok: boolean; blocks?: number; headers?: number; progress?: number; cleanClose?: boolean; error?: string }
}

export async function getBtcNodeStatus(
  wsUrl: string = BTC_WS_URL,
  timeoutMs = 8000,
): Promise<BtcNodeStatus> {
  return new Promise<BtcNodeStatus>((resolve, reject) => {
    let settled = false
    let parsedResult: BtcNodeStatus | undefined
    const ws = new WebSocket(wsUrl)

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        try {
          ws.close()
        } catch {
          // ignore
        }
        reject(new TransportError(`Timed out waiting for BTC WSS response from ${wsUrl} after ${timeoutMs}ms`))
      }
    }, timeoutMs)

    const finish = (clean: boolean) => {
      if (settled || !parsedResult) return
      settled = true
      clearTimeout(timer)
      resolve({ ...parsedResult, wsCleanClose: clean })
    }

    ws.onopen = () => {
      ws.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'status', params: [] }))
    }

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(String(event.data)) as {
          result?: BtcNodeStatus
          error?: { code: number; message: string }
        }
        if (payload.error) {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            ws.close(1000, 'rpc-error')
            reject(new TransportError(`BTC WSS RPC error ${payload.error.code}: ${payload.error.message}`))
          }
          return
        }
        if (!payload.result) {
          throw new Error('Missing result field in BTC status RPC response')
        }
        parsedResult = payload.result
        ws.close(1000, 'done')
        // Safety fallback if a proxy delays TCP close after clean frame exchange
        const fallback = globalThis.setTimeout(() => finish(false), 600)
        if (typeof fallback === 'object' && fallback && 'unref' in fallback) {
          fallback.unref()
        }
      } catch (err) {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(new TransportError(`Invalid BTC WSS payload: ${err instanceof Error ? err.message : String(err)}`))
        }
      }
    }

    ws.onclose = (ev) => {
      if (parsedResult) {
        finish(Boolean(ev.wasClean && ev.code === 1000))
      } else if (!settled) {
        settled = true
        clearTimeout(timer)
        reject(new TransportError(`BTC WSS closed prematurely (${ev.code})`))
      }
    }

    ws.onerror = () => {
      if (!settled && !parsedResult) {
        settled = true
        clearTimeout(timer)
        reject(new TransportError(`Failed connecting to BTC WebSocket at ${wsUrl}`))
      }
    }
  })
}

export async function checkStackHealth(options?: {
  apexUrl?: string
  payUrl?: string
  btcHttpUrl?: string
  btcWsUrl?: string
}): Promise<StackHealthReport> {
  const apexUrl = options?.apexUrl ?? APEX_URL
  const payUrl = options?.payUrl ?? PAY_URL
  const btcHttpUrl = options?.btcHttpUrl ?? BTC_HTTP_URL
  const btcWsUrl = options?.btcWsUrl ?? BTC_WS_URL

  const [apexRes, payRes, btcHttpRes, btcWss] = await Promise.all([
    fetch(`${apexUrl}/api/signals/public`)
      .then(async (r) => {
        const d = r.ok ? ((await r.json()) as { mpp?: { paymentsCount?: number } }) : undefined
        return { ok: r.ok, status: r.status, mppPaymentsCount: d?.mpp?.paymentsCount }
      })
      .catch(() => ({ ok: false, status: 0 })),
    fetch(`${payUrl}/openapi.json`)
      .then(async (r) => {
        const d = r.ok ? ((await r.json()) as { paths?: Record<string, unknown> }) : undefined
        return { ok: r.ok, status: r.status, pathsCount: d?.paths ? Object.keys(d.paths).length : undefined }
      })
      .catch(() => ({ ok: false, status: 0 })),
    fetch(`${btcHttpUrl}/health`)
      .then(async (r) => {
        const d = r.ok ? ((await r.json()) as { ok?: boolean; version?: string }) : undefined
        return { ok: Boolean(r.ok && d?.ok), status: r.status, version: d?.version }
      })
      .catch(() => ({ ok: false, status: 0 })),
    getBtcNodeStatus(btcWsUrl)
      .then((s) => ({
        ok: s.blocks > 0,
        blocks: s.blocks,
        headers: s.headers,
        progress: s.verificationprogress,
        cleanClose: s.wsCleanClose,
      }))
      .catch((err) => ({ ok: false, error: err instanceof Error ? err.message : String(err) })),
  ])

  return {
    ok: apexRes.ok && payRes.ok && btcHttpRes.ok && btcWss.ok,
    checkedAt: new Date().toISOString(),
    apex: apexRes,
    pay: payRes,
    btcHttp: btcHttpRes,
    btcWss,
  }
}
