// DharmaShield validator peer: deterministic chain verification + signed attestations.
//
// This module is used by the `dharmashield peer` CLI command. It never mines,
// signs transactions, or gates access to consensus. It verifies RADH headers
// according to the v4.5.1 PoK rules and publishes signed heartbeats to a
// public hub endpoint. Failures are surfaced as status, never silently synced.

import { createServer, type Server } from 'node:http'
import { readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import {
  RADH_CHECKPOINT,
  RADH_KARMA_ACTIVATION_TIME,
  PEER_HEARTBEAT_TTL_SECONDS,
  PEER_SPEC,
  type PeerId,
} from './constants.js'
import { computeGateHmac } from './gate.js'
import {
  decodeCompactTarget,
  headerHashDisplay,
  parseHeaderHex,
  verifyBlockHeader,
  bytesToHex,
  type ParsedHeader,
} from './pok.js'

export interface KeyEntry {
  publicJwk: JsonWebKey
  privateJwk: JsonWebKey
}

export interface PrivateKeyFile {
  [peerId: string]: KeyEntry
}

export interface ChainCheckpoint {
  height: number
  hash: string
}

export interface VerifiedHeader {
  height: number
  headerHex: string
  hash: string
  time: number
  bits: number
  nonce: number
  validation: {
    ok: boolean
    pokRequired: boolean
    validationPath: 'pre-activation' | 'proof-of-karma'
    karmaHash?: string
    effectiveTarget?: string
    reason?: string
  }
}

export interface ChainTip {
  height: number
  hash: string
  headerHex: string
  time: number
  bits: number
  nonce: number
  prevHashDisplay: string
  path: 'pre-activation' | 'proof-of-karma'
  pokRequired: boolean
  verified: boolean
  reason?: string
}

export interface ChainWindow {
  checkpoint: ChainCheckpoint
  tip: ChainTip
  headers: VerifiedHeader[]
  headersSinceCheckpoint: number
  source: 'rpc' | 'peer' | 'gateway'
  errors: string[]
}

export interface PeerConfig {
  peerId: string
  keysFile: string
  listenHost: string
  listenPort: number
  pollMs: number
  checkpointHeight: number
  checkpointHash: string
  activationTime: number
  source: 'rpc' | 'peer' | 'gateway'
  sourceUrl?: string
  rpcUrl?: string
  rpcUser?: string
  rpcPass?: string
  hubUrl?: string
  hubApiPath?: string
  fallbackHubUrl?: string
  gateHmacKey?: string
  maxHeaders?: number
}

export interface PeerState {
  peerId: string
  startedAt: string
  status: 'boot' | 'syncing' | 'synced' | 'degraded'
  lastSyncAt?: string
  lastError?: string
  window?: ChainWindow
  quorum?: unknown
  syncCount: number
}

export interface PubKeyCert {
  peerId: string
  publicJwk: JsonWebKey
  fingerprint: string
}

function b64u(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64uDecode(b64: string): Uint8Array {
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
  return new Uint8Array(Buffer.from(b64.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64'))
}

function fingerprintOfPublicJwk(publicJwk: JsonWebKey): string {
  const canonical = JSON.stringify({ kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x, y: publicJwk.y })
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16)
}

export async function generateKeyEntry(): Promise<KeyEntry> {
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const privateJwk = await crypto.subtle.exportKey('jwk', key.privateKey)
  const publicJwk = await crypto.subtle.exportKey('jwk', key.publicKey)
  return { publicJwk, privateJwk }
}

export async function writeKeyEntry(keysFile: string, peerId: string, entry: KeyEntry): Promise<PubKeyCert> {
  let existing: PrivateKeyFile = {}
  try {
    existing = JSON.parse(await readFile(keysFile, 'utf8')) as PrivateKeyFile
  } catch {
    existing = {}
  }
  if (existing[peerId]?.privateJwk && existing[peerId]?.publicJwk) {
    throw new Error(`peer identity already exists for ${peerId} in ${keysFile}; refusing to overwrite`)
  }
  existing[peerId] = entry
  writeFileSync(keysFile, JSON.stringify(existing, null, 2), { mode: 0o600 })
  try { chmodSync(keysFile, 0o600) } catch {}
  return { peerId, publicJwk: entry.publicJwk, fingerprint: fingerprintOfPublicJwk(entry.publicJwk) }
}

export function publicCerts(keysFile: string): PubKeyCert[] {
  const file = JSON.parse(readFileSync(keysFile, 'utf8')) as PrivateKeyFile
  return Object.entries(file).map(([peerId, entry]) => ({
    peerId,
    publicJwk: entry.publicJwk,
    fingerprint: fingerprintOfPublicJwk(entry.publicJwk),
  }))
}

export async function loadPrivateKey(keysFile: string, peerId: string): Promise<JsonWebKey> {
  const file = JSON.parse(await readFile(keysFile, 'utf8')) as PrivateKeyFile
  const entry = file[peerId]
  if (!entry?.privateJwk) throw new Error(`no private key found for peer ${peerId}`)
  return entry.privateJwk
}

export async function signPayload(privateJwk: JsonWebKey, payload: object): Promise<{ payloadB64url: string; signatureB64url: string }> {
  const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload))
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, payloadBytes)
  return { payloadB64url: b64u(payloadBytes), signatureB64url: b64u(new Uint8Array(signature)) }
}

export function b64uEncodeBytes(bytes: Uint8Array): string { return b64u(bytes) }
export function b64uDecodeBytes(value: string): Uint8Array { return b64uDecode(value) }

export function defaultPeerConfig(overrides: Partial<PeerConfig> = {}): PeerConfig {
  return {
    peerId: overrides.peerId || process.env.DS_PEER_ID || 'host',
    keysFile: overrides.keysFile || process.env.DS_KEYS_FILE || './keys.json',
    listenHost: overrides.listenHost || process.env.DS_LISTEN_HOST || '127.0.0.1',
    listenPort: overrides.listenPort ?? Number(process.env.DS_LISTEN_PORT || 8787),
    pollMs: overrides.pollMs ?? Number(process.env.DS_POLL_MS || 15000),
    checkpointHeight: overrides.checkpointHeight ?? Number(process.env.DS_CHECKPOINT_HEIGHT || RADH_CHECKPOINT.height),
    checkpointHash: overrides.checkpointHash || process.env.DS_CHECKPOINT_HASH || RADH_CHECKPOINT.hash,
    activationTime: overrides.activationTime ?? RADH_KARMA_ACTIVATION_TIME,
    source: overrides.source || (process.env.DS_SOURCE as any) || 'rpc',
    sourceUrl: overrides.sourceUrl || process.env.DS_SOURCE_URL || undefined,
    rpcUrl: overrides.rpcUrl || process.env.DS_RPC_URL || process.env.BTC_RPC_URL || 'http://127.0.0.1:8332',
    rpcUser: overrides.rpcUser || process.env.DS_RPC_USER || process.env.BTC_RPC_USER || '',
    rpcPass: overrides.rpcPass || process.env.DS_RPC_PASS || process.env.BTC_RPC_PASS || '',
    hubUrl: overrides.hubUrl !== undefined ? overrides.hubUrl : (process.env.DS_HUB_URL || 'https://radhikachain.xyz'),
    hubApiPath: overrides.hubApiPath ?? process.env.DS_HUB_API_PATH ?? '/api/dharma-shield/karma',
    fallbackHubUrl: overrides.fallbackHubUrl || process.env.DS_FALLBACK_HUB_URL || undefined,
    gateHmacKey: overrides.gateHmacKey || process.env.DS_GATE_HMAC_KEY || undefined,
    maxHeaders: overrides.maxHeaders ?? 1024,
  }
}

async function rpcCall(rpcUrl: string, rpcUser: string, rpcPass: string, method: string, params: unknown[]): Promise<unknown> {
  const url = rpcUrl.replace(/\/+$/, '') + '/'
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' }
  if (rpcUser || rpcPass) {
    headers.authorization = 'Basic ' + Buffer.from(`${rpcUser}:${rpcPass}`, 'utf8').toString('base64')
  }
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '1.0', id: 'dharmashield', method, params }),
    signal: AbortSignal.timeout(30000),
  })
  const text = await res.text()
  let parsed: any
  try { parsed = JSON.parse(text) } catch { throw new Error(`RPC ${method}: non-JSON response (HTTP ${res.status})`) }
  if (parsed?.error) throw new Error(`RPC ${method}: ${parsed.error.message || JSON.stringify(parsed.error)}`)
  return parsed?.result
}

async function fetchRpcHeaders(config: PeerConfig, rangeStart: number, rangeEnd: number): Promise<VerifiedHeader[]> {
  const headers: VerifiedHeader[] = []
  for (let height = rangeStart; height <= rangeEnd; height += 1) {
    const hash = (await rpcCall(config.rpcUrl!, config.rpcUser!, config.rpcPass!, 'getblockhash', [height])) as string
    if (!hash || hash.length !== 64) throw new Error(`getblockhash(${height}): bad hash`)
    const headerHex = (await rpcCall(config.rpcUrl!, config.rpcUser!, config.rpcPass!, 'getblockheader', [hash, false])) as string
    if (!/^[0-9a-f]{160}$/.test(headerHex)) throw new Error(`getblockheader(${height}): bad hex`)
    const verification = verifyBlockHeader(headerHex, { activationTime: config.activationTime })
    const parsed = parseHeaderHex(headerHex)
    headers.push({
      height,
      headerHex,
      hash,
      time: verification.time ?? parsed.time,
      bits: parsed.bits,
      nonce: parsed.nonce,
      validation: {
        ok: verification.ok,
        pokRequired: verification.pokRequired,
        validationPath: verification.validationPath,
        karmaHash: verification.karmaHash,
        effectiveTarget: verification.effectiveTarget,
        reason: verification.reasons[0],
      },
    })
  }
  return headers
}

async function fetchRpcWindow(config: PeerConfig, previousWindow: ChainWindow | null = null): Promise<ChainWindow> {
  const info = await rpcCall(config.rpcUrl!, config.rpcUser!, config.rpcPass!, 'getblockchaininfo', []) as any
  const tipHeight = Number(info?.blocks)
  if (!Number.isFinite(tipHeight)) throw new Error('getblockchaininfo: missing blocks')
  if (tipHeight < config.checkpointHeight) {
    throw new Error(`tip height ${tipHeight} is below checkpoint ${config.checkpointHeight}`)
  }
  const maxHeaders = Math.max(1, config.maxHeaders ?? 1024)

  // Fast path: extend from the last locally verified tip without re-fetching
  // the whole chain. A tampered extension still fails closed via parent-hash
  // and PoK validation in assembleIncrementalWindow.
  const previousTip = previousWindow && windowIsVerified(previousWindow) ? previousWindow.tip : null
  if (previousTip) {
    const currentTipHash = String(info?.bestblockhash ?? '').toLowerCase()
    if (previousTip.height === tipHeight && currentTipHash && currentTipHash === String(previousTip.hash).toLowerCase()) {
      return previousWindow!
    }
    if (tipHeight > previousTip.height && tipHeight - previousTip.height <= maxHeaders) {
      const headers = await fetchRpcHeaders(config, previousTip.height + 1, tipHeight)
      return assembleIncrementalWindow(config, previousTip, headers, 'rpc')
    }
  }

  // Initial/backfill sync: verify in bounded chunks of at most maxHeaders so a
  // node that is many blocks ahead (e.g. the live RADH chain past the pinned
  // checkpoint) can be caught up without unbounded single-shot RPC windows.
  let window: ChainWindow | null = null
  let nextStart = config.checkpointHeight
  while (nextStart <= tipHeight) {
    const chunkEnd = Math.min(tipHeight, nextStart + maxHeaders)
    const chunk = await fetchRpcHeaders(config, nextStart, chunkEnd)
    if (chunk.length === 0) throw new Error('empty chain window')
    window = window
      ? assembleIncrementalWindow(config, window.tip, chunk, 'rpc')
      : assembleWindow(config, chunk, 'rpc')
    if (!windowIsVerified(window)) return window
    nextStart = chunkEnd + 1
  }
  if (!window) throw new Error('empty chain window')
  return window
}

const EXPLORER_HEADER_PAGE_MAX = 128

function verifiedHeaderFromHex(
  height: number,
  headerHex: string,
  claimedHash: string,
  config: PeerConfig,
): VerifiedHeader {
  const normalizedHex = headerHex.toLowerCase()
  if (!/^[0-9a-f]{160}$/.test(normalizedHex)) throw new Error('invalid headerHex in window')
  const verification = verifyBlockHeader(normalizedHex, { activationTime: config.activationTime })
  const computedHash = verification.headerHash.toLowerCase()
  // Never trust a remote-claimed hash: derive the hash from the 80 header
  // bytes; checkpoint/parent verification below binds it to the pinned chain.
  void claimedHash
  const parsed = parseHeaderHex(normalizedHex)
  return {
    height,
    headerHex: normalizedHex,
    hash: computedHash,
    time: parsed.time,
    bits: parsed.bits,
    nonce: parsed.nonce,
    validation: {
      ok: verification.ok,
      pokRequired: verification.pokRequired,
      validationPath: verification.validationPath,
      karmaHash: verification.karmaHash,
      effectiveTarget: verification.effectiveTarget,
      reason: verification.reasons[0],
    },
  }
}

async function fetchExplorerHeaderPage(
  sourceUrl: string,
  config: PeerConfig,
  start: number,
  count: number,
): Promise<VerifiedHeader[]> {
  const base = sourceUrl.replace(/\/+$/, '')
  const res = await fetch(`${base}/explorer/headers?start=${start}&count=${count}`, { signal: AbortSignal.timeout(30000) })
  if (!res.ok) throw new Error(`peer explorer headers ${res.status}`)
  const data = await res.json() as any
  if (!data || typeof data !== 'object' || data.ok !== true) throw new Error('peer explorer headers: bad response')
  if (data.checkpoint) {
    const peerCheckpointHeight = Number(data.checkpoint.height)
    const peerCheckpointHash = String(data.checkpoint.hash ?? '').toLowerCase()
    if (peerCheckpointHeight !== config.checkpointHeight || peerCheckpointHash !== config.checkpointHash.toLowerCase()) {
      throw new Error('peer checkpoint mismatch')
    }
  }
  const rows: any[] = Array.isArray(data.headers) ? data.headers : []
  if (rows.length === 0) throw new Error('peer explorer headers: empty page')
  const headers: VerifiedHeader[] = []
  for (let i = 0; i < rows.length; i += 1) {
    const entry = rows[i]
    const height = Number(entry?.height)
    if (height !== start + i) throw new Error('peer explorer headers: non-contiguous page')
    headers.push(verifiedHeaderFromHex(height, String(entry?.headerHex ?? ''), String(entry?.hash ?? ''), config))
  }
  return headers
}

async function fetchExplorerHeaderRange(
  sourceUrl: string,
  config: PeerConfig,
  rangeStart: number,
  rangeEnd: number,
): Promise<VerifiedHeader[]> {
  const maxHeaders = Math.max(1, config.maxHeaders ?? 1024)
  const pageSize = Math.min(EXPLORER_HEADER_PAGE_MAX, maxHeaders)
  const headers: VerifiedHeader[] = []
  for (let next = rangeStart; next <= rangeEnd; next += pageSize) {
    const want = Math.min(pageSize, rangeEnd - next + 1)
    const page = await fetchExplorerHeaderPage(sourceUrl, config, next, want)
    headers.push(...page)
  }
  if (headers.length !== rangeEnd - rangeStart + 1) throw new Error('peer explorer headers: short window')
  return headers
}

export async function fetchPeerWindow(
  sourceUrl: string,
  config: PeerConfig,
  previousWindow: ChainWindow | null = null,
): Promise<ChainWindow> {
  const base = sourceUrl.replace(/\/+$/, '')
  const res = await fetch(base + '/chain/tip', { signal: AbortSignal.timeout(30000) })
  if (!res.ok) throw new Error(`peer source ${res.status}`)
  const data = await res.json() as any
  if (!data || typeof data !== 'object') throw new Error('peer source returned non-object')
  const checkpointHeight = Number(data.checkpoint?.height)
  const checkpointHash = String(data.checkpoint?.hash ?? '')
  const tipHeight = Number(data.tip?.height)
  const tip = data.tip
  if (checkpointHeight !== config.checkpointHeight || checkpointHash.toLowerCase() !== config.checkpointHash.toLowerCase()) {
    throw new Error('peer checkpoint mismatch')
  }
  if (tipHeight < config.checkpointHeight) throw new Error('peer tip below checkpoint')

  const maxHeaders = Math.max(1, config.maxHeaders ?? 1024)
  const previousTip = previousWindow && windowIsVerified(previousWindow) ? previousWindow.tip : null
  if (previousTip) {
    if (tipHeight < previousTip.height) throw new Error(`peer tip regressed (${tipHeight} < ${previousTip.height})`)
    if (tipHeight === previousTip.height) {
      let tipHeaderHex = typeof tip?.headerHex === 'string' ? tip.headerHex : ''
      if (!/^[0-9a-f]{160}$/i.test(tipHeaderHex)) {
        const page = await fetchExplorerHeaderRange(sourceUrl, config, tipHeight, tipHeight)
        tipHeaderHex = page[0].headerHex
      }
      const verification = verifyBlockHeader(tipHeaderHex, { activationTime: config.activationTime })
      if (verification.headerHash.toLowerCase() !== String(previousTip.hash).toLowerCase()) {
        throw new Error('peer tip hash mismatch')
      }
      return previousWindow!
    }
    const headers = await fetchExplorerHeaderRange(sourceUrl, config, previousTip.height + 1, tipHeight)
    return assembleIncrementalWindow(config, previousTip, headers, 'peer')
  }

  const range = Number(tipHeight) - Number(config.checkpointHeight)
  if (!tip || typeof tip.headerHex !== 'string') throw new Error('peer source missing tip')
  // We trust the peer-reported window as untrusted input; re-verify from the start.
  const windowHeaders: any[] = Array.isArray(data.headers) ? data.headers : []
  if (checkpointHeight === tipHeight) {
    const header = verifiedHeaderFromHex(tipHeight, tip.headerHex, tip.hash, config)
    return assembleWindow(config, [header], 'peer')
  }
  if (windowHeaders.length >= range + 1 && range <= maxHeaders) {
    const headers: VerifiedHeader[] = []
    for (let i = 0; i < range + 1; i += 1) {
      const entry = windowHeaders[i]
      const height = Number(entry?.height)
      if (height !== checkpointHeight + i) throw new Error('header height skipped')
      headers.push(verifiedHeaderFromHex(height, String(entry?.headerHex ?? ''), String(entry?.hash ?? ''), config))
    }
    return assembleWindow(config, headers, 'peer')
  }
  // The public peer trims /chain/tip to the latest incremental window; fall
  // back to paginated PoK-verified headers from /explorer/headers.
  const headers = await fetchExplorerHeaderRange(sourceUrl, config, checkpointHeight, tipHeight)
  return assembleWindow(config, headers, 'peer')
}

export function assembleWindow(config: PeerConfig, headers: VerifiedHeader[], source: 'rpc' | 'peer' | 'gateway'): ChainWindow {
  const errors: string[] = []
  const checkpointHash = config.checkpointHash.toLowerCase()
  const first = headers[0]
  if (first?.height !== config.checkpointHeight) errors.push(`first header height ${first?.height} expected ${config.checkpointHeight}`)
  if (first && (first.hash.toLowerCase() !== checkpointHash)) errors.push('checkpoint hash mismatch')
  for (let i = 1; i < headers.length; i += 1) {
    const parent = headers[i - 1]
    const child = headers[i]
    if (parent.height + 1 !== child.height) errors.push(`non-contiguous heights at ${child.height}`)
    const childParsed = parseHeaderHex(child.headerHex)
    if (childParsed.previousBlockHashDisplay !== parent.hash.toLowerCase()) {
      errors.push(`header ${child.height} parent hash mismatch`)
      break
    }
  }
  for (const h of headers) {
    if (!h.validation.ok) errors.push(`header ${h.height} rejected: ${h.validation.reason ?? 'invalid'}`)
  }
  const tipHeader = headers[headers.length - 1]
  const tipParsed = parseHeaderHex(tipHeader.headerHex)
  const tip: ChainTip = {
    height: tipHeader.height,
    hash: tipHeader.hash,
    headerHex: tipHeader.headerHex,
    time: tipHeader.time,
    bits: tipHeader.bits,
    nonce: tipHeader.nonce,
    prevHashDisplay: tipParsed.previousBlockHashDisplay,
    path: tipHeader.validation.validationPath,
    pokRequired: tipHeader.validation.pokRequired,
    verified: errors.length === 0,
    reason: errors[0],
  }
  return {
    checkpoint: { height: config.checkpointHeight, hash: config.checkpointHash },
    tip,
    headers,
    headersSinceCheckpoint: Math.max(0, headers.length - 1),
    source,
    errors,
  }
}

export function assembleIncrementalWindow(
  config: PeerConfig,
  previousTip: ChainTip,
  headers: VerifiedHeader[],
  source: 'rpc' | 'peer' | 'gateway',
): ChainWindow {
  const errors: string[] = []
  let parentHeight = Number(previousTip?.height)
  let parentHash = String(previousTip?.hash ?? '').toLowerCase()
  if (!Number.isInteger(parentHeight) || !/^[0-9a-f]{64}$/.test(parentHash)) {
    throw new Error('incremental verification requires a previous verified tip')
  }
  if (headers.length === 0) throw new Error('empty incremental header range')
  for (const child of headers) {
    if (child.height !== parentHeight + 1) errors.push(`non-contiguous heights at ${child.height}`)
    const childParsed = parseHeaderHex(child.headerHex)
    if (childParsed.previousBlockHashDisplay !== parentHash) {
      errors.push(`header ${child.height} parent hash mismatch`)
      break
    }
    if (!child.validation.ok) errors.push(`header ${child.height} rejected: ${child.validation.reason ?? 'invalid'}`)
    parentHeight = child.height
    parentHash = String(child.hash).toLowerCase()
  }
  const tipHeader = headers[headers.length - 1]
  const tipParsed = parseHeaderHex(tipHeader.headerHex)
  const tip: ChainTip = {
    height: tipHeader.height,
    hash: tipHeader.hash,
    headerHex: tipHeader.headerHex,
    time: tipHeader.time,
    bits: tipHeader.bits,
    nonce: tipHeader.nonce,
    prevHashDisplay: tipParsed.previousBlockHashDisplay,
    path: tipHeader.validation.validationPath,
    pokRequired: tipHeader.validation.pokRequired,
    verified: errors.length === 0,
    reason: errors[0],
  }
  return {
    checkpoint: { height: config.checkpointHeight, hash: config.checkpointHash },
    tip,
    headers,
    headersSinceCheckpoint: Math.max(0, tipHeader.height - config.checkpointHeight),
    source,
    errors,
  }
}

export function windowIsVerified(window: ChainWindow): boolean {
  return window.errors.length === 0 && window.tip.verified && window.headers.every((h) => h.validation.ok)
}

interface WsPending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

class WsRpc {
  private pending = new Map<number, WsPending>()
  private nextId = 1
  private closed = false

  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (event: MessageEvent) => {
      let msg: any
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data))
      } catch {
        return
      }
      if (msg?.id === undefined || !this.pending.has(Number(msg.id))) return
      const entry = this.pending.get(Number(msg.id))!
      this.pending.delete(Number(msg.id))
      if (msg.error) entry.reject(new Error(String(msg.error.message ?? 'gateway error')))
      else entry.resolve(msg.result)
    })
    const fail = () => {
      this.closed = true
      for (const [, entry] of this.pending) entry.reject(new Error('gateway websocket closed'))
      this.pending.clear()
    }
    ws.addEventListener('close', fail)
    ws.addEventListener('error', fail)
  }

  static async connect(url: string, timeoutMs = 15000): Promise<WsRpc> {
    const ws = new WebSocket(url)
    const rpc = new WsRpc(ws)
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`gateway connect timeout: ${url}`)), timeoutMs)
      ws.addEventListener('open', () => { clearTimeout(timer); resolve() }, { once: true })
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error(`gateway connect failed: ${url}`)) }, { once: true })
    })
    return rpc
  }

  private nextSlot = 0
  private static readonly MIN_SEND_INTERVAL_MS = 260 // gateway allows 5 msg/s, burst 10

  async call(method: string, params?: unknown): Promise<unknown> {
    if (this.closed) throw new Error('gateway websocket closed')
    const id = this.nextId++
    // The RADH gateway treats an array `params` as invalid and never answers;
    // omit params entirely for zero-argument methods like `status`.
    const payload = JSON.stringify(params === undefined
      ? { jsonrpc: '2.0', id, method }
      : { jsonrpc: '2.0', id, method, params })
    const now = Date.now()
    const slot = Math.max(now, this.nextSlot)
    this.nextSlot = slot + WsRpc.MIN_SEND_INTERVAL_MS
    if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now))
    if (this.closed) throw new Error('gateway websocket closed')
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`gateway timeout: ${method}`))
      }, 30000)
      this.pending.set(id, {
        resolve: (value: unknown) => { clearTimeout(timer); resolve(value) },
        reject: (error: Error) => { clearTimeout(timer); reject(error) },
      })
      try {
        this.ws.send(payload)
      } catch (err) {
        this.pending.delete(id)
        clearTimeout(timer)
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }

  close(): void {
    this.closed = true
    try { this.ws.close() } catch {}
  }
}

/** Rebuild the 80-byte header hex from the gateway's parsed getblockheader fields. */
export function serializeGatewayHeader(header: Record<string, unknown>): string {
  const raw = Buffer.alloc(80)
  raw.writeUInt32LE(Number(header.version) >>> 0, 0)
  const prev = typeof header.previousblockhash === 'string' ? header.previousblockhash : ''
  if (prev) Buffer.from(prev, 'hex').reverse().copy(raw, 4)
  const merkle = typeof header.merkleroot === 'string' ? header.merkleroot : ''
  if (!merkle) throw new Error('gateway header missing merkleroot')
  Buffer.from(merkle, 'hex').reverse().copy(raw, 36)
  raw.writeUInt32LE(Number(header.time) >>> 0, 68)
  raw.writeUInt32LE(Number.parseInt(String(header.bits), 16) >>> 0, 72)
  raw.writeUInt32LE(Number(header.nonce) >>> 0, 76)
  return raw.toString('hex')
}

const GATEWAY_HEADER_CONCURRENCY = 8

async function fetchGatewayHeader(
  ws: WsRpc,
  config: PeerConfig,
  height: number,
): Promise<VerifiedHeader> {
  const fields = (await ws.call('header', { height })) as any
  if (!fields || typeof fields !== 'object') throw new Error(`gateway header(${height}): bad result`)
  const headerHex = serializeGatewayHeader(fields)
  const verification = verifyBlockHeader(headerHex, { activationTime: config.activationTime })
  const claimedHash = String(fields.hash ?? '').toLowerCase()
  // The gateway's parsed header is untrusted input: its claimed hash must
  // match the hash computed over the reconstructed 80-byte header.
  if (claimedHash && claimedHash !== verification.headerHash.toLowerCase()) {
    throw new Error(`gateway header(${height}): claimed hash does not match header bytes`)
  }
  const parsed = parseHeaderHex(headerHex)
  return {
    height,
    headerHex,
    hash: verification.headerHash.toLowerCase(),
    time: parsed.time,
    bits: parsed.bits,
    nonce: parsed.nonce,
    validation: {
      ok: verification.ok,
      pokRequired: verification.pokRequired,
      validationPath: verification.validationPath,
      karmaHash: verification.karmaHash,
      effectiveTarget: verification.effectiveTarget,
      reason: verification.reasons[0],
    },
  }
}

async function fetchGatewayHeaders(
  ws: WsRpc,
  config: PeerConfig,
  rangeStart: number,
  rangeEnd: number,
): Promise<VerifiedHeader[]> {
  const heights: number[] = []
  for (let height = rangeStart; height <= rangeEnd; height += 1) heights.push(height)
  const headers: VerifiedHeader[] = new Array(heights.length)
  let next = 0
  const worker = async () => {
    while (next < heights.length) {
      const index = next++
      headers[index] = await fetchGatewayHeader(ws, config, heights[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(GATEWAY_HEADER_CONCURRENCY, heights.length) }, worker))
  return headers
}

async function fetchGatewayWindow(config: PeerConfig, previousWindow: ChainWindow | null = null): Promise<ChainWindow> {
  if (!config.sourceUrl) throw new Error('DS_SOURCE_URL required for gateway source')
  const ws = await WsRpc.connect(config.sourceUrl)
  try {
    const status = (await ws.call('status')) as any
    const tipHeight = Number(status?.blocks)
    if (!Number.isFinite(tipHeight)) throw new Error('gateway status: missing blocks')
    if (tipHeight < config.checkpointHeight) {
      throw new Error(`gateway tip height ${tipHeight} is below checkpoint ${config.checkpointHeight}`)
    }
    const maxHeaders = Math.max(1, config.maxHeaders ?? 1024)
    const previousTip = previousWindow && windowIsVerified(previousWindow) ? previousWindow.tip : null
    if (previousTip && previousTip.height === tipHeight) {
      const tipBlock = (await ws.call('blockhash', { height: tipHeight })) as any
      const tipHash = String(tipBlock?.hash ?? '').toLowerCase()
      if (tipHash && tipHash === String(previousTip.hash).toLowerCase()) return previousWindow!
    }
    if (previousTip && tipHeight > previousTip.height && tipHeight - previousTip.height <= maxHeaders) {
      const headers = await fetchGatewayHeaders(ws, config, previousTip.height + 1, tipHeight)
      return assembleIncrementalWindow(config, previousTip, headers, 'gateway')
    }
    let window: ChainWindow | null = null
    let nextStart = config.checkpointHeight
    while (nextStart <= tipHeight) {
      const chunkEnd = Math.min(tipHeight, nextStart + maxHeaders)
      const chunk = await fetchGatewayHeaders(ws, config, nextStart, chunkEnd)
      if (chunk.length === 0) throw new Error('empty chain window')
      window = window
        ? assembleIncrementalWindow(config, window.tip, chunk, 'gateway')
        : assembleWindow(config, chunk, 'gateway')
      if (!windowIsVerified(window)) return window
      nextStart = chunkEnd + 1
    }
    if (!window) throw new Error('empty chain window')
    return window
  } finally {
    ws.close()
  }
}

export async function fetchChainWindow(config: PeerConfig, previousWindow: ChainWindow | null = null): Promise<ChainWindow> {
  if (config.source === 'gateway') return fetchGatewayWindow(config, previousWindow)
  if (config.source === 'peer') {
    if (!config.sourceUrl) throw new Error('DS_SOURCE_URL required for peer source')
    return fetchPeerWindow(config.sourceUrl, config, previousWindow)
  }
  return fetchRpcWindow(config, previousWindow)
}

export function heartbeatEndpoint(hubUrl: string, hubApiPath = '/api/dharma-shield/karma'): string {
  const base = hubUrl.replace(/\/+$/, '')
  const prefix = !hubApiPath || hubApiPath === '/' ? '' : hubApiPath.startsWith('/') ? hubApiPath.replace(/\/+$/, '') : `/${hubApiPath.replace(/\/+$/, '')}`
  return `${base}${prefix}/heartbeat`
}

async function postHeartbeat(hubUrl: string, hubApiPath: string | undefined, peerId: string, payloadB64url: string, signatureB64url: string): Promise<any> {
  const endpoint = heartbeatEndpoint(hubUrl, hubApiPath)
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ peerId, payload: payloadB64url, signature: signatureB64url }),
    signal: AbortSignal.timeout(30000),
  })
  try {
    return { ...(await res.json()), httpStatus: res.status }
  } catch {
    return { ok: false, httpStatus: res.status, error: `hub returned HTTP ${res.status}` }
  }
}

async function publishHeartbeat(config: PeerConfig, state: PeerState, privateJwk: JsonWebKey): Promise<any> {
  if (!config.hubUrl) return null
  const payload = {
    version: PEER_SPEC,
    peerId: config.peerId,
    sentAt: new Date().toISOString(),
    checkpoint: { height: config.checkpointHeight, hash: config.checkpointHash.toLowerCase() },
    tip: state.window ? {
      height: state.window.tip.height,
      hash: state.window.tip.hash.toLowerCase(),
      headerHex: state.window.tip.headerHex,
      time: state.window.tip.time,
      bits: state.window.tip.bits,
      nonce: state.window.tip.nonce,
      path: state.window.tip.path,
      pokRequired: state.window.tip.pokRequired,
      verified: windowIsVerified(state.window),
      reason: state.window.tip.reason,
      headersVerified: state.window.headers.length,
      source: state.window.source,
    } : null,
    state: state.status,
    lastError: state.lastError,
  }
  if (config.gateHmacKey) {
    ;(payload as Record<string, unknown>).gateHmac = await computeGateHmac(config.gateHmacKey, payload as Record<string, unknown>)
  }
  const { payloadB64url, signatureB64url } = await signPayload(privateJwk, payload)
  let primary: any
  try {
    primary = await postHeartbeat(config.hubUrl, config.hubApiPath, config.peerId, payloadB64url, signatureB64url)
  } catch (err: any) {
    primary = { ok: false, error: err?.message ?? String(err) }
  }
  if (primary?.ok !== false) return { ...primary, hub: config.hubUrl }
  if (!config.fallbackHubUrl) return { ...primary, hub: config.hubUrl }
  try {
    const fallback = await postHeartbeat(config.fallbackHubUrl, config.hubApiPath, config.peerId, payloadB64url, signatureB64url)
    return { ...fallback, hub: config.fallbackHubUrl, primaryError: primary?.error ?? primary?.httpStatus ?? 'primary hub failed' }
  } catch (err: any) {
    return { ...primary, hub: config.hubUrl, fallbackError: err?.message ?? String(err) }
  }
}

export async function createPeer(): Promise<PeerState> {
  return {
    peerId: process.env.DS_PEER_ID || 'host',
    startedAt: new Date().toISOString(),
    status: 'boot',
    syncCount: 0,
  }
}

export function serializeChainWindowForApi(window: ChainWindow): any {
  return {
    checkpoint: window.checkpoint,
    tip: window.tip,
    headersSinceCheckpoint: window.headersSinceCheckpoint,
    source: window.source,
    verified: windowIsVerified(window),
    errors: window.errors,
    headers: window.headers.map((h) => ({
      height: h.height,
      hash: h.hash,
      time: h.time,
      bits: h.bits,
      nonce: h.nonce,
      validation: h.validation,
      headerHex: h.headerHex,
      prevHashDisplay: parseHeaderHex(h.headerHex).previousBlockHashDisplay,
    })),
  }
}

export async function syncOnce(config: PeerConfig, state: PeerState): Promise<ChainWindow> {
  state.status = 'syncing'
  try {
    const previousWindow = state.window && windowIsVerified(state.window) ? state.window : null
    const window = await fetchChainWindow(config, previousWindow)
    state.status = windowIsVerified(window) ? 'synced' : 'degraded'
    state.lastSyncAt = new Date().toISOString()
    state.lastError = window.errors[0]
    state.window = window
    state.syncCount += 1
    return window
  } catch (err: any) {
    state.status = 'degraded'
    state.lastSyncAt = new Date().toISOString()
    state.lastError = err?.message ?? String(err)
    state.syncCount += 1
    throw err
  }
}

export async function runPeer(
  config: PeerConfig,
  opts?: { onEvent?: (event: string, payload?: unknown) => void; stopOnSignal?: boolean },
): Promise<() => Promise<void>> {
  const privateJwk = await loadPrivateKey(config.keysFile, config.peerId)
  const state: PeerState = await createPeer()
  state.peerId = config.peerId
  const port = config.listenPort

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', `http://${config.listenHost}:${config.listenPort}`)
      if (req.method !== 'GET') {
        res.writeHead(405, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }))
        return
      }
      if (url.pathname === '/healthz') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, service: 'dharmashield-peer', peerId: config.peerId, version: PEER_SPEC }))
        return
      }
      if (url.pathname === '/status') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({
          ok: true,
          service: 'dharmashield-peer',
          peerId: config.peerId,
          status: state.status,
          startedAt: state.startedAt,
          lastSyncAt: state.lastSyncAt,
          lastError: state.lastError,
          syncCount: state.syncCount,
          checkpoint: { height: config.checkpointHeight, hash: config.checkpointHash },
          tip: state.window?.tip ?? null,
          quorum: state.quorum ?? null,
          source: config.source,
        }))
        return
      }
      if (url.pathname === '/chain/tip') {
        if (state.window) {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify(serializeChainWindowForApi(state.window)))
        } else {
          res.writeHead(404, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'not-synced' }))
        }
        return
      }
      res.writeHead(404, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: 'not_found' }))
    })().catch((err) => {
      try {
        res.writeHead(500, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: 'internal', message: String(err?.message ?? err) }))
      } catch {}
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(config.listenPort, config.listenHost, () => resolve())
  })

  let stopped = false
  const heartbeatPromise = (async () => {
    while (!stopped) {
      try {
        await syncOnce(config, state)
      } catch (err: any) {
        opts?.onEvent?.('sync-error', { message: err?.message ?? String(err) })
      }
      try {
        const result = await publishHeartbeat(config, state, privateJwk)
        state.quorum = result?.quorum ?? result
        opts?.onEvent?.('heartbeat', result)
      } catch (err: any) {
        opts?.onEvent?.('heartbeat-error', { message: err?.message ?? String(err) })
      }
      if (stopped) break
      await new Promise((resolve) => setTimeout(resolve, config.pollMs))
    }
  })()

  const stop = async () => {
    stopped = true
    try { await server.close() } catch {}
    try { await heartbeatPromise.catch(() => {}) } catch {}
  }

  if (opts?.stopOnSignal !== false) {
    const shutdown = () => {
      opts?.onEvent?.('shutdown')
      void stop().then(() => process.exit(0))
    }
    process.once('SIGINT', shutdown)
    process.once('SIGTERM', shutdown)
  }

  return stop
}

export const __peerInternals = { rpcCall, fetchRpcWindow, fetchPeerWindow, fetchGatewayWindow, assembleWindow, assembleIncrementalWindow, windowIsVerified, publishHeartbeat, serializeChainWindowForApi }
