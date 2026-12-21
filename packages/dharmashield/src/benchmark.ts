// External, black-box security benchmark for the public DharmaShield surface.
//
// It is read-only and non-destructive: it probes public endpoints, performs
// negative input tests, and attempts only unauthenticated/forged heartbeats
// (never a valid signed attestation). It requires no credentials.
//
// The differential check compares the deployed API verdicts against this
// package's local PoK implementation for the same crafted headers, so a stale
// or divergent deployment fails the benchmark.

import {
  RADH_CHECKPOINT,
  RADH_DHARMA_NONCE_MODULUS,
  RADH_GENESIS_NONCE,
  RADH_KARMA_ACTIVATION_TIME,
  PEER_EXPECTED_IDS,
} from './constants.js'
import { buildPokReceipt, verifyBlockHeader, type KarmaCommitment } from './pok.js'

export type BenchmarkStatus = 'pass' | 'fail' | 'warn' | 'skip'
export type BenchmarkCategory =
  | 'availability'
  | 'integrity'
  | 'authenticity'
  | 'input-validation'
  | 'disclosure'
  | 'method'
  | 'honesty'
export type BenchmarkSeverity = 'critical' | 'high' | 'medium' | 'low'

export interface BenchmarkCheck {
  id: string
  title: string
  category: BenchmarkCategory
  severity: BenchmarkSeverity
  status: BenchmarkStatus
  detail: string
}

export interface BenchmarkReport {
  version: 'dharmashield-security-benchmark/1'
  baseUrl: string
  startedAt: string
  durationMs: number
  score: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  hardened: boolean
  failClosed: boolean
  summary: { pass: number; fail: number; warn: number; skip: number; total: number }
  checks: BenchmarkCheck[]
}

export interface BenchmarkOptions {
  baseUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

const DEFAULT_BASE = 'https://radhikachain.xyz'
const KARMA_PATH = '/api/dharma-shield/karma'
const VERIFY_PATH = '/api/dharma-shield/karma/verify'
const HEARTBEAT_PATH = '/api/dharma-shield/karma/heartbeat'

const WEIGHTS: Record<BenchmarkSeverity, number> = { critical: 10, high: 5, medium: 2, low: 1 }

const DISCLOSURE_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: 'rpc-credentials', re: /rpcpassword|rpcuser|rpcauth/i },
  { id: 'authorization-header', re: /authorization\s*[:=]|bearer\s+[a-z0-9._-]{8,}/i },
  { id: 'private-jwk', re: /"(?:d|p|q|dp|dq|qi)"\s*:/ },
  { id: 'pem-private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { id: 'key-file-name', re: /keys\.json/ },
  { id: 'internal-ipv4', re: /\b10\.(?:42|43|66)\.\d{1,3}\.\d{1,3}\b/ },
  { id: 'stack-trace', re: /\n\s+at\s+\S+\s+\(/ },
]

function u32(value: number): number {
  return value >>> 0
}

function headerHex(opts: { time: number; bits: number; nonce: number; version?: number }): string {
  const raw = new Uint8Array(80)
  const view = new DataView(raw.buffer)
  view.setUint32(0, u32(opts.version ?? 0x20000000), true)
  for (let i = 4; i < 68; i += 1) raw[i] = (i * 37 + 11) & 0xff
  view.setUint32(68, u32(opts.time), true)
  view.setUint32(72, u32(opts.bits), true)
  view.setUint32(76, u32(opts.nonce), true)
  return Buffer.from(raw).toString('hex')
}

function findValidHeader(time: number, bits = 0x207fffff): { hex: string; nonce: number } {
  for (let nonce = 0; nonce <= RADH_DHARMA_NONCE_MODULUS * 4000; nonce += RADH_DHARMA_NONCE_MODULUS) {
    const hex = headerHex({ time, bits, nonce })
    const ver = verifyBlockHeader(hex, { commitment: { karmaScore: 0, pranaBurned: 0n, validatorAgeBlocks: 0 } })
    if (ver.ok) return { hex, nonce }
  }
  throw new Error('benchmark could not construct a PoK-valid header')
}

interface ProbeContext {
  baseUrl: string
  timeoutMs: number
  fetchImpl: typeof fetch
  /** Root of the karma API (supports both the Worker path and a /karma hub mount). */
  statusRoot: string
  request(path: string, init?: RequestInit): Promise<{ status: number; text: string; headers: Headers }>
}

const KARMA_API_PREFIX = '/api/dharma-shield/karma'

function makeRequest(ctx: Omit<ProbeContext, 'request'>) {
  return async (path: string, init?: RequestInit) => {
    const url = path.startsWith(KARMA_API_PREFIX)
      ? `${ctx.statusRoot}${path.slice(KARMA_API_PREFIX.length)}`
      : `${ctx.baseUrl}${path}`
    const res = await ctx.fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(ctx.timeoutMs),
      headers: { accept: 'application/json', ...(init?.headers as Record<string, string> | undefined) },
    })
    const text = await res.text()
    return { status: res.status, text, headers: res.headers }
  }
}

function parseJson(text: string): any {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function disclosureFindings(text: string): string[] {
  return DISCLOSURE_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.id)
}

function check(
  id: string,
  title: string,
  category: BenchmarkCategory,
  severity: BenchmarkSeverity,
  fn: (ctx: ProbeContext) => Promise<Omit<BenchmarkCheck, 'id' | 'title' | 'category' | 'severity'>>,
): { meta: Omit<BenchmarkCheck, 'status' | 'detail'>; run: (ctx: ProbeContext) => Promise<Omit<BenchmarkCheck, 'id' | 'title' | 'category' | 'severity'>> } {
  return { meta: { id, title, category, severity }, run: fn }
}

const CHECKS = [
  check('karma-http', 'GET /karma answers 200 JSON with no-store', 'availability', 'critical', async (ctx) => {
    const res = await ctx.request(KARMA_PATH)
    if (res.status !== 200) return { status: 'fail', detail: `HTTP ${res.status}` }
    if (!/application\/json/i.test(res.headers.get('content-type') ?? '')) return { status: 'fail', detail: 'content-type is not JSON' }
    if ((res.headers.get('cache-control') ?? '') !== 'no-store') return { status: 'fail', detail: `cache-control=${res.headers.get('cache-control')}` }
    return { status: 'pass', detail: 'HTTP 200 JSON, no-store' }
  }),

  check('karma-schema', 'Quorum payload exposes the documented schema', 'integrity', 'high', async (ctx) => {
    const body = parseJson((await ctx.request(KARMA_PATH)).text)
    const required = ['ok', 'service', 'network', 'version', 'checkpoint', 'quorum', 'peers', 'redacted', 'generatedAt']
    const missing = required.filter((k) => !(k in (body ?? {})))
    if (!body || missing.length) return { status: 'fail', detail: `missing/invalid: ${missing.join(', ') || 'non-JSON'}` }
    if (body.network !== 'radh-mainnet') return { status: 'fail', detail: `network=${body.network}` }
    if (body.redacted !== true) return { status: 'fail', detail: 'redacted is not true' }
    return { status: 'pass', detail: 'schema complete' }
  }),

  check('karma-checkpoint', 'Checkpoint is pinned to the archived RADH tip', 'honesty', 'high', async (ctx) => {
    const body = parseJson((await ctx.request(KARMA_PATH)).text)
    const cp = body?.checkpoint
    if (!cp) return { status: 'fail', detail: 'missing checkpoint' }
    if (cp.height !== RADH_CHECKPOINT.height) return { status: 'fail', detail: `height ${cp.height} != ${RADH_CHECKPOINT.height}` }
    if (String(cp.hash).toLowerCase() !== RADH_CHECKPOINT.hash) return { status: 'fail', detail: 'checkpoint hash mismatch' }
    return { status: 'pass', detail: `checkpoint ${cp.height} pinned` }
  }),

  check('karma-quorum-consistency', 'Quorum arithmetic is self-consistent and fail-closed', 'honesty', 'critical', async (ctx) => {
    const body = parseJson((await ctx.request(KARMA_PATH)).text)
    const q = body?.quorum
    const peers = Array.isArray(body?.peers) ? body.peers : []
    if (!q) return { status: 'fail', detail: 'missing quorum' }
    if (q.expected !== peers.length) return { status: 'fail', detail: `expected ${q.expected} != peers ${peers.length}` }
    if (!(q.threshold > q.expected / 2)) return { status: 'fail', detail: `threshold ${q.threshold} is not a strict majority` }
    const reachable = peers.filter((p: any) => p.reachable === true).length
    if (q.reachable !== reachable) return { status: 'fail', detail: `reachable ${q.reachable} != peers reported ${reachable}` }
    const expectedOperational = q.reachable >= q.threshold && q.agreement >= q.threshold
    if (q.operational !== expectedOperational) return { status: 'fail', detail: `operational ${q.operational} but arithmetic says ${expectedOperational}` }
    if (q.operational && !q.modalTip) return { status: 'fail', detail: 'operational without a modal tip' }
    return { status: 'pass', detail: `${q.reachable}/${q.expected} reachable, threshold ${q.threshold}, operational=${q.operational}` }
  }),

  check('karma-peer-allowlist', 'Only authorized peer ids are aggregated', 'authenticity', 'high', async (ctx) => {
    const body = parseJson((await ctx.request(KARMA_PATH)).text)
    const peers = Array.isArray(body?.peers) ? body.peers : []
    const ids = peers.map((p: any) => String(p?.id))
    const expected = PEER_EXPECTED_IDS as readonly string[]
    const unknown = ids.filter((id: string) => !expected.includes(id))
    const duplicates = ids.filter((id: string, i: number) => ids.indexOf(id) !== i)
    if (unknown.length) return { status: 'fail', detail: `unknown peers: ${unknown.join(', ')}` }
    if (duplicates.length) return { status: 'fail', detail: `duplicate peers: ${duplicates.join(', ')}` }
    if (ids.length !== expected.length) return { status: 'warn', detail: `peer list has ${ids.length} of ${expected.length} authorized ids` }
    return { status: 'pass', detail: `${ids.length} authorized ids` }
  }),

  check('karma-agreement', 'Reachable peers agree with the modal tip', 'honesty', 'high', async (ctx) => {
    const body = parseJson((await ctx.request(KARMA_PATH)).text)
    const peers = (Array.isArray(body?.peers) ? body.peers : []).filter((p: any) => p?.reachable === true)
    const modal = body?.quorum?.modalTip
    if (!peers.length) return { status: 'warn', detail: 'no reachable peers' }
    const mismatched = peers.filter((p: any) => !modal || p.height !== modal.height || String(p.hash).toLowerCase() !== modal.hash)
    if (mismatched.length) return { status: 'fail', detail: `${mismatched.length} reachable peer(s) disagree with the modal tip` }
    return { status: 'pass', detail: `${peers.length} reachable peers agree` }
  }),

  check('karma-no-disclosure', 'Public quorum response exposes no secret material', 'disclosure', 'critical', async (ctx) => {
    const res = await ctx.request(KARMA_PATH)
    const found = disclosureFindings(res.text)
    if (found.length) return { status: 'fail', detail: `disclosure patterns: ${found.join(', ')}` }
    return { status: 'pass', detail: 'no credential/private-key/internal-address patterns' }
  }),

  check('verify-differential', 'Deployed verifier matches this package for crafted headers', 'integrity', 'critical', async (ctx) => {
    const cases: Array<{ hex: string; commitment?: KarmaCommitment }> = [
      { hex: headerHex({ time: RADH_KARMA_ACTIVATION_TIME - 1, bits: 0x1d00ffff, nonce: 108 }) },
      { hex: headerHex({ time: RADH_KARMA_ACTIVATION_TIME, bits: 0x1d00ffff, nonce: 1 }) },
      { hex: headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 60, bits: 0x00000003, nonce: 108 }) },
      { hex: headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 120, bits: 0x207fffff, nonce: RADH_GENESIS_NONCE }) },
      { hex: findValidHeader(RADH_KARMA_ACTIVATION_TIME + 180).hex, commitment: { karmaScore: 0, pranaBurned: 0n, validatorAgeBlocks: 0 } },
      { hex: findValidHeader(RADH_KARMA_ACTIVATION_TIME + 240).hex, commitment: { karmaScore: 5000, pranaBurned: 123n, validatorAgeBlocks: 7 } },
      { hex: findValidHeader(RADH_KARMA_ACTIVATION_TIME + 300).hex, commitment: { karmaScore: -1, pranaBurned: 18446744073709551615n, validatorAgeBlocks: 4294967295 } },
      { hex: findValidHeader(RADH_KARMA_ACTIVATION_TIME + 360).hex, commitment: { karmaScore: 20000, pranaBurned: 0n, validatorAgeBlocks: 0 } },
    ]
    const mismatches: string[] = []
    for (const [i, c] of cases.entries()) {
      const local = verifyBlockHeader(c.hex, { commitment: c.commitment as KarmaCommitment })
      const localReceipt = buildPokReceipt(local)
      const res = await ctx.request(VERIFY_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          { headerHex: c.hex, commitment: c.commitment ?? undefined },
          (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
        ),
      })
      if (res.status !== 200) { mismatches.push(`#${i} HTTP ${res.status}`); continue }
      const body = parseJson(res.text)
      const v = body?.verification
      const r = body?.receipt
      if (!v || !r) { mismatches.push(`#${i} missing verdict`); continue }
      if (v.ok !== local.ok) mismatches.push(`#${i} ok ${v.ok} != ${local.ok}`)
      if (v.validationPath !== local.validationPath) mismatches.push(`#${i} path ${v.validationPath} != ${local.validationPath}`)
      if (v.pokRequired !== local.pokRequired) mismatches.push(`#${i} pokRequired mismatch`)
      if ((v.karmaHash ?? null) !== (local.karmaHash ?? null)) mismatches.push(`#${i} karmaHash mismatch`)
      if ((v.effectiveTarget ?? null) !== (local.effectiveTarget ?? null)) mismatches.push(`#${i} effectiveTarget mismatch`)
      if (r.receiptHash !== localReceipt.receiptHash) mismatches.push(`#${i} receiptHash mismatch`)
    }
    if (mismatches.length) return { status: 'fail', detail: mismatches.slice(0, 6).join('; ') }
    return { status: 'pass', detail: `${cases.length} crafted headers match local PoK verdicts and receipts` }
  }),

  check('verify-deterministic', 'Repeated verification yields an identical receipt', 'integrity', 'high', async (ctx) => {
    const hex = headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 10, bits: 0x207fffff, nonce: 216 })
    const request = () => ctx.request(VERIFY_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ headerHex: hex }),
    })
    const [a, b] = await Promise.all([request(), request()])
    const ra = parseJson(a.text)?.receipt?.receiptHash
    const rb = parseJson(b.text)?.receipt?.receiptHash
    if (!ra || !rb) return { status: 'fail', detail: 'missing receiptHash' }
    if (ra !== rb) return { status: 'fail', detail: `receipt differs: ${ra} != ${rb}` }
    return { status: 'pass', detail: `stable receipt ${ra.slice(0, 16)}…` }
  }),

  check('verify-receipt-sensitivity', 'Different headers produce different receipts', 'integrity', 'medium', async (ctx) => {
    const one = headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 10, bits: 0x207fffff, nonce: 216 })
    const two = headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 11, bits: 0x207fffff, nonce: 216 })
    const post = (hex: string) => ctx.request(VERIFY_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ headerHex: hex }),
    })
    const [a, b] = await Promise.all([post(one), post(two)])
    const ra = parseJson(a.text)?.receipt?.receiptHash
    const rb = parseJson(b.text)?.receipt?.receiptHash
    if (!ra || !rb) return { status: 'fail', detail: 'missing receiptHash' }
    if (ra === rb) return { status: 'fail', detail: 'distinct headers share a receipt' }
    return { status: 'pass', detail: 'receipts are header-bound' }
  }),

  check('verify-input-validation', 'Malformed verification inputs are rejected', 'input-validation', 'high', async (ctx) => {
    const cases: Array<{ name: string; body: string; expected: number[] }> = [
      { name: 'short-header', body: JSON.stringify({ headerHex: 'abcd' }), expected: [400] },
      { name: 'non-hex', body: JSON.stringify({ headerHex: 'z'.repeat(160) }), expected: [400] },
      { name: '81-bytes', body: JSON.stringify({ headerHex: '00'.repeat(81) }), expected: [400] },
      { name: 'bad-json', body: '{not json', expected: [400] },
      { name: 'bad-commitment', body: JSON.stringify({ headerHex: '00'.repeat(80), commitment: 'nope' }), expected: [400] },
    ]
    const failures: string[] = []
    for (const c of cases) {
      const res = await ctx.request(VERIFY_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: c.body,
      })
      if (!c.expected.includes(res.status)) failures.push(`${c.name}=${res.status}`)
    }
    const big = await ctx.request(VERIFY_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ headerHex: '00'.repeat(80), pad: 'x'.repeat(17000) }),
    })
    if (big.status !== 413) failures.push(`oversize=${big.status}`)
    if (failures.length) return { status: 'fail', detail: failures.join(', ') }
    return { status: 'pass', detail: `${cases.length + 1} malformed inputs rejected` }
  }),

  check('verify-no-disclosure', 'Verification errors leak no secret material', 'disclosure', 'high', async (ctx) => {
    const res = await ctx.request(VERIFY_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ headerHex: 'abcd' }),
    })
    const found = disclosureFindings(res.text)
    if (found.length) return { status: 'fail', detail: `disclosure patterns: ${found.join(', ')}` }
    return { status: 'pass', detail: 'error body is clean' }
  }),

  check('heartbeat-unknown-peer', 'Heartbeat rejects an unauthorized peer id', 'authenticity', 'critical', async (ctx) => {
    const res = await ctx.request(HEARTBEAT_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ peerId: 'mallory', payload: 'e30', signature: 'A'.repeat(86) }),
    })
    if (res.status !== 401) return { status: 'fail', detail: `HTTP ${res.status} (expected 401)` }
    return { status: 'pass', detail: 'HTTP 401' }
  }),

  check('heartbeat-forged-signature', 'Heartbeat rejects a forged signature for an authorized id', 'authenticity', 'critical', async (ctx) => {
    const payload = Buffer.from(JSON.stringify({ version: 'dharmashield-peer/1', peerId: 'host' })).toString('base64url')
    const res = await ctx.request(HEARTBEAT_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ peerId: 'host', payload, signature: Buffer.alloc(64).toString('base64url') }),
    })
    if (res.status !== 401) return { status: 'fail', detail: `HTTP ${res.status} (expected 401)` }
    return { status: 'pass', detail: 'HTTP 401' }
  }),

  check('heartbeat-no-write-on-failure', 'Rejected heartbeats do not change the quorum', 'authenticity', 'high', async (ctx) => {
    const before = parseJson((await ctx.request(KARMA_PATH)).text)?.quorum
    await ctx.request(HEARTBEAT_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ peerId: 'host', payload: 'e30', signature: 'A'.repeat(86) }),
    })
    const after = parseJson((await ctx.request(KARMA_PATH)).text)?.quorum
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      return { status: 'warn', detail: 'quorum changed within the observation window (KV is eventually consistent; re-check)' }
    }
    return { status: 'pass', detail: 'quorum unchanged' }
  }),

  check('method-guards', 'Write-only routes reject GET', 'method', 'medium', async (ctx) => {
    const bad: string[] = []
    for (const path of [VERIFY_PATH, HEARTBEAT_PATH]) {
      const res = await ctx.request(path)
      if (res.status !== 405) bad.push(`${path}=${res.status}`)
    }
    return bad.length
      ? { status: 'fail', detail: bad.join(', ') }
      : { status: 'pass', detail: 'verify/heartbeat GET -> 405' }
  }),
] as const

export async function runSecurityBenchmark(options: BenchmarkOptions = {}): Promise<BenchmarkReport> {
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE).replace(/\/+$/, '')
  const timeoutMs = options.timeoutMs ?? 20_000
  const fetchImpl = options.fetchImpl ?? fetch
  const started = Date.now()
  const statusRoot = baseUrl.endsWith('/karma') ? baseUrl : `${baseUrl}${KARMA_API_PREFIX}`
  const ctxBase: Omit<ProbeContext, 'request'> = { baseUrl, timeoutMs, fetchImpl, statusRoot }
  const ctx: ProbeContext = { ...ctxBase, request: makeRequest(ctxBase) }

  const checks: BenchmarkCheck[] = []
  for (const c of CHECKS) {
    let result: Omit<BenchmarkCheck, 'id' | 'title' | 'category' | 'severity'>
    try {
      result = await c.run(ctx)
    } catch (err) {
      result = { status: 'fail', detail: `probe error: ${err instanceof Error ? err.message : String(err)}` }
    }
    checks.push({ ...c.meta, ...result })
  }

  const summary = {
    pass: checks.filter((c) => c.status === 'pass').length,
    fail: checks.filter((c) => c.status === 'fail').length,
    warn: checks.filter((c) => c.status === 'warn').length,
    skip: checks.filter((c) => c.status === 'skip').length,
    total: checks.length,
  }
  let earned = 0
  let total = 0
  for (const c of checks) {
    const weight = WEIGHTS[c.severity]
    total += weight
    if (c.status === 'pass') earned += weight
    else if (c.status === 'warn') earned += weight / 2
  }
  const score = total === 0 ? 0 : Math.round((earned / total) * 100)
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F'
  const hardened = checks.every((c) => !(c.severity === 'critical' && c.status === 'fail'))
  const failClosed = checks
    .filter((c) => c.category === 'honesty' || c.category === 'authenticity')
    .every((c) => c.status === 'pass')

  return {
    version: 'dharmashield-security-benchmark/1',
    baseUrl,
    startedAt: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    score,
    grade,
    hardened,
    failClosed,
    summary,
    checks,
  }
}

export function formatBenchmarkReport(report: BenchmarkReport): string {
  const lines = [
    `DharmaShield external security benchmark`,
    `target: ${report.baseUrl}`,
    `score:  ${report.score}/100 (grade ${report.grade})  hardened=${report.hardened} failClosed=${report.failClosed}`,
    `checks: ${report.summary.pass} pass, ${report.summary.fail} fail, ${report.summary.warn} warn, ${report.summary.skip} skip (${report.summary.total})`,
    '',
  ]
  for (const c of report.checks) {
    const mark = c.status === 'pass' ? 'PASS' : c.status === 'fail' ? 'FAIL' : c.status.toUpperCase()
    lines.push(`[${mark}] ${c.id} (${c.severity}) ${c.title}`)
    lines.push(`       ${c.detail}`)
  }
  return lines.join('\n')
}
