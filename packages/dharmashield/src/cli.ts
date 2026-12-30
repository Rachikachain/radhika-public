#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import {
  KARMA_ENDPOINT_PATH,
  KARMA_VERIFY_PATH,
  KARMA_PUBLIC_BASE,
  PEER_SPEC,
  BASE_PUBLIC_URL,
  RADH_CHECKPOINT,
  EXPLORER_PUBLIC_URL,
} from './constants.js'
import { verifyBlockHeader, buildPokReceipt, type KarmaCommitment } from './pok.js'
import { runSecurityBenchmark, formatBenchmarkReport } from './benchmark.js'
import {
  defaultPeerConfig,
  runPeer,
  generateKeyEntry,
  writeKeyEntry,
  publicCerts,
} from './peer.js'

const VERSION = '0.2.0'

type Flags = Record<string, string | boolean>

interface ParsedArgs {
  command: string
  positionals: string[]
  flags: Flags
}

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = []
  const flags: Flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) { positionals.push(arg); continue }
    const eq = arg.indexOf('=')
    if (eq > 0) { flags[arg.slice(2, eq)] = arg.slice(eq + 1); continue }
    const key = arg.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) { flags[key] = next; i += 1 } else { flags[key] = true }
  }
  return { command: positionals[0] || 'help', positionals: positionals.slice(1), flags }
}

function usage(): string {
  return [
    'dharmashield — Proof-of-Karma verification and authenticated peer attestations for RADH',
    '',
    'Commands:',
    '  dharmashield status [--base-url <origin>] [--json]',
    '  dharmashield karma [--base-url <origin>] [--json]',
    '  dharmashield verify --header <hex> [--karma-score N] [--prana-burned N] [--validator-age-blocks N] [--json]',
    '  dharmashield submit --header <hex> [--karma-score N] [--prana-burned N] [--validator-age-blocks N] [--base-url <origin>] [--json]',
    '  dharmashield skill [--json]',
    '  dharmashield benchmark [--base-url <origin>] [--timeout-ms <ms>] [--json]',
    '  dharmashield peer [--peer-id <id>] [--source rpc|peer|gateway] [--rpc-url <url>] [--source-url <url>] [--listen <host:port>] [--keys-file <path>] [--poll-ms <ms>] [--hub-url <url>] [--hub-api-path <path>] [--fallback-hub-url <url>] [--gate-hmac-key <secret>] [--max-headers <n>] [--no-hub]',
    '  dharmashield explorer tip [--explorer-url <url>] [--json]',
    '  dharmashield explorer blocks [--limit N] [--before H] [--explorer-url <url>] [--json]',
    '  dharmashield explorer block <height|hash> [--explorer-url <url>] [--json]',
    '  dharmashield explorer tx <txid> [--hex] [--explorer-url <url>] [--json]',
    '  dharmashield keygen --key-file <path> --peer-id <id>',
    '  dharmashield keygen --list-public --key-file <path>',
    '  dharmashield version',
    '',
    'Defaults come from DS_PEER_ID / DS_KEYS_FILE / DS_SOURCE / DS_RPC_URL / DS_RPC_USER /',
    'DS_RPC_PASS / DS_SOURCE_URL / DS_HUB_URL / DS_LISTEN_HOST / DS_LISTEN_PORT /',
    'DS_POLL_MS / DS_CHECKPOINT_HEIGHT / DS_CHECKPOINT_HASH / DS_EXPLORER_URL.',
    `Checkpoint default: height ${RADH_CHECKPOINT.height} (${RADH_CHECKPOINT.hash.slice(0, 16)}…).`,
  ].join('\n')
}

function flagStr(flags: Flags, name: string, fallback = ''): string {
  const v = flags[name]
  return typeof v === 'string' && v.length > 0 ? v : fallback
}
function flagNum(flags: Flags, name: string, fallback?: number): number | undefined {
  const value = flags[name]
  if (value === undefined) return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) throw new Error(`--${name} must be numeric`)
  return n
}
function flagBool(flags: Flags, name: string): boolean {
  return flags[name] === true || flags[name] === 'true' || flags[name] === '1'
}
function flagBase(flags: Flags, fallback = BASE_PUBLIC_URL): string {
  return (flagStr(flags, 'base-url', fallback) || fallback).replace(/\/+$/, '')
}

function readSkill(): string {
  const candidates = [
    new URL('../skill/SKILL.md', import.meta.url),
    new URL('../../skill/SKILL.md', import.meta.url),
  ]
  for (const u of candidates) {
    try {
      const text = readFileSync(u, 'utf8')
      if (text.trim()) return text
    } catch {}
  }
  return 'skill file missing from package installation'
}

function karmaEndpoint(baseUrl: string, suffix = ''): string {
  const base = baseUrl.replace(/\/+$/, '')
  const root = base.endsWith('/karma') ? base : `${base}${KARMA_ENDPOINT_PATH}`
  return `${root}${suffix}`
}

async function getKarma(baseUrl: string): Promise<{ status: number; json: unknown }> {
  const res = await fetch(karmaEndpoint(baseUrl), { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30000) })
  const text = await res.text()
  let json: unknown
  try { json = JSON.parse(text) } catch { json = { ok: false, error: `non-JSON response (HTTP ${res.status})` } }
  return { status: res.status, json }
}

async function postVerify(baseUrl: string, requestBody: unknown): Promise<{ status: number; json: unknown }> {
  const res = await fetch(karmaEndpoint(baseUrl, '/verify'), {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(30000),
  })
  const text = await res.text()
  let json: unknown
  try { json = JSON.parse(text) } catch { json = { ok: false, error: `non-JSON response (HTTP ${res.status})` } }
  return { status: res.status, json }
}

function commitmentFromFlags(flags: Flags): Partial<KarmaCommitment> {
  const out: Partial<KarmaCommitment> = {}
  const karmaScore = flags['karma-score']
  if (karmaScore !== undefined) out.karmaScore = Number(karmaScore)
  const prana = flags['prana-burned']
  if (prana !== undefined) out.pranaBurned = String(prana)
  const age = flags['validator-age-blocks']
  if (age !== undefined) out.validatorAgeBlocks = Number(age)
  return out
}

function parsePeerListen(value: string, fallbackHost: string, fallbackPort: number): { listenHost: string; listenPort: number } {
  if (!value) return { listenHost: fallbackHost, listenPort: fallbackPort }
  const at = value.lastIndexOf(':')
  if (at > 0) return { listenHost: value.slice(0, at) || '127.0.0.1', listenPort: Number(value.slice(at + 1)) }
  return { listenHost: '127.0.0.1', listenPort: Number(value) }
}

async function runPeerCommand(flags: Flags): Promise<void> {
  const fallback = defaultPeerConfig({})
  const listen = parsePeerListen(flagStr(flags, 'listen'), fallback.listenHost, fallback.listenPort)
  const config = defaultPeerConfig({
    peerId: flagStr(flags, 'peer-id', fallback.peerId),
    keysFile: flagStr(flags, 'keys-file', fallback.keysFile),
    listenHost: listen.listenHost,
    listenPort: listen.listenPort,
    pollMs: flagNum(flags, 'poll-ms', fallback.pollMs)!,
    checkpointHeight: flagNum(flags, 'checkpoint-height', fallback.checkpointHeight)!,
    checkpointHash: flagStr(flags, 'checkpoint-hash', fallback.checkpointHash),
    source: flagStr(flags, 'source', fallback.source) as 'rpc' | 'peer' | 'gateway',
    sourceUrl: flagStr(flags, 'source-url', fallback.sourceUrl),
    rpcUrl: flagStr(flags, 'rpc-url', fallback.rpcUrl),
    rpcUser: flagStr(flags, 'rpc-user', fallback.rpcUser),
    rpcPass: flagStr(flags, 'rpc-pass', fallback.rpcPass),
    hubUrl: flagBool(flags, 'no-hub') ? '' : flagStr(flags, 'hub-url', fallback.hubUrl),
    hubApiPath: flagStr(flags, 'hub-api-path', fallback.hubApiPath),
    fallbackHubUrl: flagStr(flags, 'fallback-hub-url', fallback.fallbackHubUrl),
    gateHmacKey: flagStr(flags, 'gate-hmac-key', fallback.gateHmacKey),
    maxHeaders: flagNum(flags, 'max-headers', fallback.maxHeaders)!,
  })
  process.stderr.write(`dharmashield peer starting: peerId=${config.peerId} source=${config.source} listener=${config.listenHost}:${config.listenPort} checkpoint=${config.checkpointHeight}\n`)
  await runPeer(config, {
    stopOnSignal: true,
    onEvent: (event: string, payload?: unknown) => {
      const data = payload as { message?: string } | undefined
      if (event === 'sync-error' || event === 'heartbeat-error') {
        process.stderr.write(`${event}: ${data?.message ?? String(payload)}\n`)
      } else {
        process.stdout.write(`${event}${payload && typeof payload === 'object' ? ' ' + JSON.stringify(payload) : ''}\n`)
      }
    },
  })
  await new Promise<void>(() => {}) // keep alive until signal
}

async function keygenCommand(flags: Flags): Promise<void> {
  const keyFile = flagStr(flags, 'key-file')
  if (!keyFile) throw new Error('--key-file is required')
  if (flagBool(flags, 'list-public')) {
    const certs = publicCerts(keyFile)
    process.stdout.write(JSON.stringify(certs.map((c) => ({ peerId: c.peerId, fingerprint: c.fingerprint, publicJwk: c.publicJwk })), null, 2) + '\n')
    return
  }
  const peerId = flagStr(flags, 'peer-id')
  if (!peerId) throw new Error('--peer-id is required for keygen')
  const entry = await generateKeyEntry()
  const cert = await writeKeyEntry(keyFile, peerId, entry)
  process.stdout.write(JSON.stringify({ peerId: cert.peerId, fingerprint: cert.fingerprint }, null, 2) + '\n')
}

function explorerBase(flags: Flags): string {
  return (flagStr(flags, 'explorer-url', process.env.DS_EXPLORER_URL || EXPLORER_PUBLIC_URL) || EXPLORER_PUBLIC_URL).replace(/\/+$/, '')
}

async function runExplorerCommand(positionals: string[], flags: Flags): Promise<void> {
  const base = explorerBase(flags)
  const sub = positionals[0] || 'tip'
  let path: string
  if (sub === 'tip') {
    path = '/explorer/tip'
  } else if (sub === 'blocks') {
    const params = new URLSearchParams()
    const limit = flagNum(flags, 'limit')
    const before = flagNum(flags, 'before')
    if (limit !== undefined) params.set('limit', String(limit))
    if (before !== undefined) params.set('before', String(before))
    path = `/explorer/blocks${params.size ? `?${params}` : ''}`
  } else if (sub === 'block') {
    const id = positionals[1]
    if (!id) throw new Error('explorer block requires <height|hash>')
    path = `/explorer/block/${encodeURIComponent(id)}`
  } else if (sub === 'tx') {
    const txid = positionals[1]
    if (!txid) throw new Error('explorer tx requires <txid>')
    path = `/explorer/tx/${encodeURIComponent(txid)}${flagBool(flags, 'hex') ? '?hex=1' : ''}`
  } else {
    throw new Error(`unknown explorer subcommand: ${sub}`)
  }
  const res = await fetch(`${base}${path}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30000) })
  const text = await res.text()
  let json: unknown
  try { json = JSON.parse(text) } catch { json = { ok: false, error: `non-JSON response (HTTP ${res.status})` } }
  const out = flagBool(flags, 'json') ? { status: res.status, response: json } : json
  process.stdout.write(JSON.stringify(out, null, 2) + '\n')
  if (!res.ok || (json && typeof json === 'object' && (json as Record<string, unknown>).ok === false)) process.exitCode = 1
}

async function run(): Promise<void> {
  const { command, positionals, flags } = parseArgs(process.argv.slice(2))
  if (command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(usage() + '\n')
    return
  }
  if (command === 'version' || command === '--version') {
    process.stdout.write(`@radhikachain/dharmashield ${VERSION} (${PEER_SPEC})\n`)
    return
  }
  if (command === 'skill') {
    const text = readSkill()
    if (flagBool(flags, 'json')) process.stdout.write(JSON.stringify({ skill: 'radhikachain-proof-of-karma', spec: PEER_SPEC, text }, null, 2))
    else process.stdout.write(text)
    return
  }
  if (command === 'benchmark') {
    const report = await runSecurityBenchmark({
      baseUrl: flagBase(flags),
      timeoutMs: flagNum(flags, 'timeout-ms', 20_000),
    })
    process.stdout.write((flagBool(flags, 'json') ? JSON.stringify(report, null, 2) : formatBenchmarkReport(report)) + '\n')
    process.exitCode = report.summary.fail === 0 ? 0 : 1
    return
  }

  if (command === 'status' || command === 'karma') {
    const result = await getKarma(flagBase(flags, KARMA_PUBLIC_BASE))
    const out = flagBool(flags, 'json') ? { status: result.status, response: result.json } : result.json
    process.stdout.write(JSON.stringify(out, null, 2) + '\n')
    return
  }
  if (command === 'verify') {
    const header = flagStr(flags, 'header')
    if (!header) throw new Error('--header is required')
    const ver = verifyBlockHeader(header, {
      commitment: commitmentFromFlags(flags) as KarmaCommitment,
      activationTime: flagNum(flags, 'activation-time'),
    })
    const receipt = buildPokReceipt(ver)
    process.stdout.write(JSON.stringify({ verification: ver, receipt }, null, 2) + '\n')
    process.exitCode = ver.ok ? 0 : 1
    return
  }
  if (command === 'submit') {
    const header = flagStr(flags, 'header')
    if (!header) throw new Error('--header is required')
    const result = await postVerify(flagBase(flags, KARMA_PUBLIC_BASE), { headerHex: header, commitment: commitmentFromFlags(flags) })
    const out = flagBool(flags, 'json') ? { status: result.status, response: result.json } : result.json
    process.stdout.write(JSON.stringify(out, null, 2) + '\n')
    return
  }
  if (command === 'peer') return runPeerCommand(flags)
  if (command === 'keygen') return keygenCommand(flags)
  if (command === 'explorer') return runExplorerCommand(positionals, flags)
  throw new Error(`unknown command: ${command}`)
}

run().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err)
  const cause = err instanceof Error && err.cause ? ` (${String((err.cause as Error)?.message ?? err.cause)})` : ''
  process.stderr.write(`error: ${message}${cause}\n`)
  process.exit(2)
})
