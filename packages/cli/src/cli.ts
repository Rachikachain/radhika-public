#!/usr/bin/env node
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  BTC_WS_URL,
  RadhikaError,
  checkStackHealth,
  discoverCatalog,
  fetchFreeSample,
  evaluateDharmaShield,
  evaluatePolicy,
  getAgentCard,
  getBtcNodeStatus,
  getDharmaShieldStatus,
  getPolicySpec,
  getRouterModels,
  getRouterStatus,
  inspect402,
  invokeA2ASkill,
  paidFetch,
  planRouter,
  type DharmaEvaluationInput,
  type PolicyEvaluationInput,
  type RouterPlanInput,
} from '@radhikachain/sdk'

interface ParsedArgs {
  command: string
  positionals: string[]
  flags: Record<string, string | boolean>
}

export function parseCliArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = []
  const flags: Record<string, string | boolean> = {}

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      positionals.push(arg)
      continue
    }
    const eq = arg.indexOf('=')
    if (eq > 0) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1)
      continue
    }
    const key = arg.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next
      i += 1
    } else {
      flags[key] = true
    }
  }

  return {
    command: positionals[0] ?? 'help',
    positionals: positionals.slice(1),
    flags,
  }
}

function usage(): string {
  return [
    'radhika — CLI for RadhikaChain paid/free agent resources & BTC WSS telemetry',
    '',
    'Commands:',
    '  radhika catalog [--origin all|apex|pay] [--free-only] [--paid-only]',
    '  radhika inspect <url-or-path> [--method GET|POST] [--body <json>]',
    '  radhika parse-402 <url-or-path> [--method GET|POST] [--body <json>]',
    '  radhika free <sample-url-or-path>',
    '  radhika btc-status [--ws <wss://...>]',
    '  radhika health',
    '  radhika call <url-or-path> --max-spend <usd> [--rail auto|tempo|x402|evm] [--method GET|POST] [--body <json>] [--dry-run] [--tempo-bin <path>]',
    '  radhika policy-spec',
    '  radhika policy-evaluate --body <json>',
    '  radhika dharma-status',
    '  radhika dharma-evaluate --body <json>',
    '  radhika router-models',
    '  radhika router-status',
    '  radhika router-plan [--body <json>]',
    '  radhika agent-card',
    '  radhika a2a <skill> [--input <json>]',
  ].join('\n')
}

function flagStr(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key]
  return typeof v === 'string' ? v : undefined
}

function parseJsonObjectFlag(
  flags: Record<string, string | boolean>,
  key: string,
  required: boolean,
): Record<string, unknown> | undefined {
  const raw = flagStr(flags, key)
  if (!raw) {
    if (required) throw new Error(`Missing --${key} <json-object>`)
    return undefined
  }
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`--${key} must be a JSON object`)
  }
  return parsed as Record<string, unknown>
}

export async function runCli(argv: string[]): Promise<number> {
  const { command, positionals, flags } = parseCliArgs(argv)

  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(usage())
    return 0
  }

  if (command === 'catalog') {
    let items = await discoverCatalog()
    const origin = flagStr(flags, 'origin')
    if (origin === 'apex' || origin === 'pay') {
      items = items.filter((item) => item.origin === origin)
    }
    if (flags['free-only']) items = items.filter((item) => item.free)
    if (flags['paid-only']) items = items.filter((item) => !item.free)
    console.log(JSON.stringify({ count: items.length, items }, null, 2))
    return 0
  }

  if (command === 'inspect' || command === 'parse-402') {
    const target = positionals[0]
    if (!target) {
      console.error('Missing <url-or-path>')
      return 2
    }
    const method = (flagStr(flags, 'method') ?? 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET'
    const rawBody = flagStr(flags, 'body')
    const parsed = await inspect402(target, {
      method,
      body: rawBody ? JSON.parse(rawBody) : undefined,
    })
    console.log(JSON.stringify(parsed, null, 2))
    return 0
  }

  if (command === 'free') {
    const target = positionals[0] ?? '/recursos/muestra/signals'
    const res = await fetchFreeSample(target)
    console.log(JSON.stringify(res, null, 2))
    return 0
  }

  if (command === 'btc-status') {
    const wsUrl = flagStr(flags, 'ws') ?? BTC_WS_URL
    const status = await getBtcNodeStatus(wsUrl)
    console.log(JSON.stringify(status, null, 2))
    return 0
  }

  if (command === 'health') {
    const report = await checkStackHealth()
    console.log(JSON.stringify(report, null, 2))
    return report.ok ? 0 : 1
  }

  if (command === 'policy-spec') {
    console.log(JSON.stringify(await getPolicySpec(), null, 2))
    return 0
  }

  if (command === 'policy-evaluate') {
    const body = parseJsonObjectFlag(flags, 'body', true) as PolicyEvaluationInput
    console.log(JSON.stringify(await evaluatePolicy(body), null, 2))
    return 0
  }

  if (command === 'dharma-status') {
    console.log(JSON.stringify(await getDharmaShieldStatus(), null, 2))
    return 0
  }

  if (command === 'dharma-evaluate') {
    const body = parseJsonObjectFlag(flags, 'body', true) as DharmaEvaluationInput
    console.log(JSON.stringify(await evaluateDharmaShield(body), null, 2))
    return 0
  }

  if (command === 'router-models') {
    console.log(JSON.stringify(await getRouterModels(), null, 2))
    return 0
  }

  if (command === 'router-status') {
    console.log(JSON.stringify(await getRouterStatus(), null, 2))
    return 0
  }

  if (command === 'router-plan') {
    const body = (parseJsonObjectFlag(flags, 'body', false) ?? {}) as RouterPlanInput
    console.log(JSON.stringify(await planRouter(body), null, 2))
    return 0
  }

  if (command === 'agent-card') {
    console.log(JSON.stringify(await getAgentCard(), null, 2))
    return 0
  }

  if (command === 'a2a') {
    const skill = positionals[0]
    if (!skill) {
      console.error('Missing <skill> (for example: arc.snapshot)')
      return 2
    }
    const input = parseJsonObjectFlag(flags, 'input', false) ?? {}
    console.log(JSON.stringify(await invokeA2ASkill(skill, input), null, 2))
    return 0
  }

  if (command === 'call') {
    const target = positionals[0]
    if (!target) {
      console.error('Missing <url-or-path>')
      return 2
    }
    const maxSpendUsd = flagStr(flags, 'max-spend') ?? process.env.RADHIKA_MAX_SPEND_USD ?? '0'
    const rail = (flagStr(flags, 'rail') ?? 'auto') as 'auto' | 'tempo' | 'x402' | 'evm'
    const method = (flagStr(flags, 'method') ?? 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET'
    const rawBody = flagStr(flags, 'body')
    const allowedPayTo = flagStr(flags, 'allow-pay-to')
    const out = await paidFetch(target, {
      maxSpendUsd,
      preferredRail: rail,
      method,
      body: rawBody ? JSON.parse(rawBody) : undefined,
      dryRun: Boolean(flags['dry-run']),
      tempoBin: flagStr(flags, 'tempo-bin') ?? process.env.RADHIKA_TEMPO_BIN,
      allowedPayTos: allowedPayTo ? [allowedPayTo] : undefined,
    })
    console.log(JSON.stringify(out, null, 2))
    return 0
  }

  console.error(`Unknown command: ${command}\n\n${usage()}`)
  return 2
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))

if (isEntrypoint) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code
    })
    .catch((err) => {
      const code = err instanceof RadhikaError ? err.code : 'CLI_ERROR'
      const msg = err instanceof Error ? err.message : String(err)
      console.error(JSON.stringify({ ok: false, error: code, message: msg }))
      process.exitCode = 1
    })
}
