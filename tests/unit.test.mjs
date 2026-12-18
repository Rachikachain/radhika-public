import assert from 'node:assert/strict'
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
  paidFetch,
  parse402Headers,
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
].join(', ')

test('parse402Headers decodes dual-rail headers cleanly without BigInt JSON errors', () => {
  const parsed = parse402Headers({
    'payment-required': SAMPLE_X402,
    'www-authenticate': SAMPLE_WWW_AUTH,
  })
  assert.equal(parsed.x402Version, 2)
  assert.equal(parsed.minAmountUsd, '0.01')
  assert.equal(parsed.offers.length, 3)
  assert.ok(parsed.currencies.includes('USDC'))
  assert.ok(parsed.currencies.includes('USDC.e'))
  assert.deepEqual(parsed.payTos, [CANONICAL_PAY_TO])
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

test('MCP stdio server lists all 6 tools', async () => {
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
      'fetch_free_sample',
      'get_btc_node_status',
      'inspect_402',
      'list_resources',
      'paid_call',
    ])
  } finally {
    await client.close()
  }
})
