import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import {
  ASSETS,
  BudgetExceededError,
  CANONICAL_PAY_TO,
  MissingSignerError,
  UntrustedPayToError,
  enforceBudget,
  evaluatePolicy,
  getPolicySpec,
  paidFetch,
  parse402Headers,
  planRouter,
} from '@radhikachain/sdk'
import { parseCliArgs } from '../packages/cli/dist/cli.js'

const SAMPLE_X402 = Buffer.from(
  JSON.stringify({
    x402Version: 2,
    resource: { url: 'https://pay.radhikachain.xyz/recursos/signals', description: 'Signals' },
    accepts: [
      {
        scheme: 'exact',
        network: 'eip155:8453',
        amount: '10000',
        asset: ASSETS.BASE_USDC,
        payTo: CANONICAL_PAY_TO,
        extra: { decimals: 6 },
      },
    ],
  }),
).toString('base64')

function b64urlJson(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url')
}

const SAMPLE_WWW_AUTH = [
  `Payment id="id1", realm="radhikachain.xyz", method="tempo", intent="charge", request="${b64urlJson({
    amount: '10000',
    currency: ASSETS.TEMPO_USDCE,
    methodDetails: { chainId: 4217 },
    recipient: CANONICAL_PAY_TO,
  })}"`,
  `Payment id="id2", realm="radhikachain.xyz", method="prana", intent="charge", request="${b64urlJson({
    amount: '30',
    currency: 'PRANA',
    recipient: 'htlctest',
  })}"`,
  `Payment id="id3", realm="radhikachain.xyz", method="radha", intent="charge", request="${b64urlJson({
    amount: '21',
    currency: 'RADH',
    recipient: 'radh1qqqgzeandw8v9m2n2pdq3xw30vga6efyr78qzy8',
  })}"`,
].join(', ')

test('parse402Headers decodes dual-rail headers cleanly without BigInt JSON errors', () => {
  const parsed = parse402Headers({
    'payment-required': SAMPLE_X402,
    'www-authenticate': SAMPLE_WWW_AUTH,
  })
  assert.equal(parsed.x402Version, 2)
  assert.equal(parsed.minAmountUsd, '0.01')
  assert.equal(parsed.offers.length, 4)
  assert.ok(parsed.currencies.includes('USDC'))
  assert.ok(parsed.currencies.includes('USDC.e'))
  assert.deepEqual(parsed.payTos, [CANONICAL_PAY_TO])
  const radhaOffer = parsed.offers.find((o) => o.rail === 'radha')
  assert.equal(radhaOffer?.symbol, 'RADH')
  assert.equal(radhaOffer?.amountAtomic, '21')
  assert.equal(radhaOffer?.decimals, 8)
  assert.notEqual(radhaOffer?.payTo, CANONICAL_PAY_TO)
  assert.doesNotThrow(() => JSON.stringify(parsed))
})

test('enforceBudget fails closed on zero, negative, exceeded budget, or untrusted recipient', () => {
  const parsed = parse402Headers({
    'payment-required': SAMPLE_X402,
    'www-authenticate': SAMPLE_WWW_AUTH,
  })

  assert.throws(() => enforceBudget(parsed, { maxSpendUsd: 0 }), BudgetExceededError)
  assert.throws(() => enforceBudget(parsed, { maxSpendUsd: -1 }), BudgetExceededError)
  assert.throws(() => enforceBudget(parsed, { maxSpendUsd: 'invalid' }), BudgetExceededError)
  assert.throws(() => enforceBudget(parsed, { maxSpendUsd: '0.005' }), BudgetExceededError)

  const selectedTempo = enforceBudget(parsed, { maxSpendUsd: '0.01', preferredRail: 'tempo' })
  assert.equal(selectedTempo.rail, 'tempo')
  assert.equal(selectedTempo.symbol, 'USDC.e')

  const spoofedHeader = Buffer.from(
    JSON.stringify({
      x402Version: 2,
      accepts: [
        {
          scheme: 'exact',
          network: 'eip155:8453',
          amount: '10000',
          asset: ASSETS.BASE_USDC,
          payTo: '0x000000000000000000000000000000000000dEaD',
        },
      ],
    }),
  ).toString('base64')
  const spoofedParsed = parse402Headers({ 'payment-required': spoofedHeader })
  assert.throws(() => enforceBudget(spoofedParsed, { maxSpendUsd: '0.05' }), UntrustedPayToError)
})

test('paidFetch rejects before second call when signer is missing', async () => {
  let calls = 0
  const mockFetch = async () => {
    calls += 1
    return new Response(null, {
      status: 402,
      headers: { 'payment-required': SAMPLE_X402 },
    })
  }
  await assert.rejects(
    () => paidFetch('https://pay.radhikachain.xyz/recursos/signals', { maxSpendUsd: 0.02, fetchImpl: mockFetch }),
    MissingSignerError,
  )
  assert.equal(calls, 1)
})

test('parseCliArgs parses commands, flags, and equals syntax', () => {
  const parsed = parseCliArgs(['call', '/recursos/signals', '--max-spend=0.02', '--dry-run'])
  assert.equal(parsed.command, 'call')
  assert.deepEqual(parsed.positionals, ['/recursos/signals'])
  assert.equal(parsed.flags['max-spend'], '0.02')
  assert.equal(parsed.flags['dry-run'], true)
})

test('policy helpers call apex endpoints with JSON bodies and propagate transport errors', async () => {
  const calls = []
  const mockFetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', body: init.body })
    if (String(url).endsWith('/api/policy/spec')) {
      return new Response(JSON.stringify({ ok: true, expectedRules: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(
      JSON.stringify({ ok: true, decision: { allowed: true, code: 'ALLOWED', layer: 'Both Layers', reason: 'ok' } }),
      { status: 200 },
    )
  }

  await getPolicySpec({ fetchImpl: mockFetch })
  await evaluatePolicy({ accountName: 'rad-agent', operation: 'signEvmMessage' }, { fetchImpl: mockFetch })

  assert.equal(calls[0].url, 'https://radhikachain.xyz/api/policy/spec')
  assert.equal(calls[0].method, 'GET')
  assert.equal(calls[1].url, 'https://radhikachain.xyz/api/policy/evaluate')
  assert.equal(calls[1].method, 'POST')
  assert.deepEqual(JSON.parse(calls[1].body), { accountName: 'rad-agent', operation: 'signEvmMessage' })

  await assert.rejects(
    () => getPolicySpec({ fetchImpl: async () => new Response('nope', { status: 503 }) }),
    (err) => err.code === 'TRANSPORT_ERROR' && err.status === 503,
  )
})

test('planRouter defaults to an empty JSON object body', async () => {
  let body
  const plan = await planRouter(undefined, {
    fetchImpl: async (_url, init) => {
      body = JSON.parse(init.body)
      return new Response(JSON.stringify({ ok: true, candidates: [] }), { status: 200 })
    },
  })
  assert.equal(plan.ok, true)
  assert.deepEqual(body, {})
})

test('MCP stdio server lists all 15 tools', async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['packages/mcp/dist/server.js'],
  })
  const client = new Client({ name: 'unit-client', version: '0.1.0' })
  await client.connect(transport)
  try {
    const res = await client.listTools()
    const names = res.tools.map((t) => t.name).sort()
    assert.deepEqual(names, [
      'check_stack_health',
      'evaluate_dharma_shield',
      'evaluate_policy',
      'fetch_free_sample',
      'get_agent_card',
      'get_btc_node_status',
      'get_dharma_shield_status',
      'get_policy_spec',
      'get_router_models',
      'get_router_status',
      'inspect_402',
      'invoke_a2a_skill',
      'list_resources',
      'paid_call',
      'plan_router',
    ])
  } finally {
    await client.close()
  }
})

test('repository docs, examples, and 16 skills are present and well-formed', () => {
  for (const doc of [
    'README.md',
    'docs/quickstart.md',
    'docs/architecture.md',
    'docs/payment-rails.md',
    'docs/features.md',
    'docs/sdk.md',
    'docs/cli.md',
    'docs/mcp.md',
    'docs/skills.md',
    'docs/security.md',
    'examples/free-features.mjs',
    'examples/paid-dry-run.mjs',
  ]) {
    assert.equal(existsSync(doc), true, `missing ${doc}`)
  }

  const skillDirs = readdirSync('skills', { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
  assert.equal(skillDirs.length, 16)
  assert.ok(skillDirs.includes('radhikachain'))

  for (const dir of skillDirs) {
    const raw = readFileSync(join('skills', dir, 'SKILL.md'), 'utf8')
    const match = raw.match(/^---\n([\s\S]*?)\n---\n/)
    assert.ok(match, `${dir} missing frontmatter`)
    const front = match[1]
    assert.match(front, new RegExp(`^name: ${dir}$`, 'm'), `${dir} name mismatch`)
    assert.match(front, /^description: .{40,}$/m, `${dir} missing description`)
    assert.ok(raw.length > 400, `${dir} body too short`)
  }
})
