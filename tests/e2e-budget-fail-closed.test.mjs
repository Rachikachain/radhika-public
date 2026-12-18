import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test from 'node:test'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import {
  BudgetExceededError,
  MissingSignerError,
  UntrustedPayToError,
  paidFetch,
} from '@radhikachain/sdk'

const execFileAsync = promisify(execFile)

test('E2E budget-fail-closed: live 402 endpoints enforce budget, payTo allowlist, and signer requirement without spending', async () => {
  // 1. SDK fail-closed against live $0.01 endpoint
  await assert.rejects(
    () => paidFetch('https://pay.radhikachain.xyz/recursos/signals', { maxSpendUsd: 0 }),
    BudgetExceededError,
  )
  await assert.rejects(
    () => paidFetch('https://pay.radhikachain.xyz/recursos/signals', { maxSpendUsd: 0.005 }),
    BudgetExceededError,
  )
  await assert.rejects(
    () =>
      paidFetch('https://pay.radhikachain.xyz/recursos/signals', {
        maxSpendUsd: 0.02,
        allowedPayTos: ['0x000000000000000000000000000000000000dEaD'],
      }),
    UntrustedPayToError,
  )
  await assert.rejects(
    () => paidFetch('https://pay.radhikachain.xyz/recursos/signals', { maxSpendUsd: 0.02 }),
    MissingSignerError,
  )

  const dry = await paidFetch('https://pay.radhikachain.xyz/recursos/signals', {
    maxSpendUsd: 0.02,
    preferredRail: 'tempo',
    dryRun: true,
  })
  assert.equal(dry.status, 402)
  assert.equal(dry.paid, false)
  assert.equal(dry.selectedOffer?.rail, 'tempo')
  assert.equal(dry.selectedOffer?.amountUsd, '0.01')

  // 2. CLI fail-closed + dry-run
  await assert.rejects(
    () =>
      execFileAsync(process.execPath, [
        'packages/cli/dist/cli.js',
        'call',
        '/recursos/signals',
        '--max-spend',
        '0.005',
      ]),
    (err) => err?.code === 1 && err?.stderr?.includes('BUDGET_EXCEEDED'),
  )

  const { stdout: cliDry } = await execFileAsync(process.execPath, [
    'packages/cli/dist/cli.js',
    'call',
    '/recursos/signals',
    '--max-spend',
    '0.02',
    '--dry-run',
  ])
  const dryJson = JSON.parse(cliDry)
  assert.equal(dryJson.paid, false)
  assert.equal(dryJson.status, 402)

  // 3. MCP paid_call fail-closed via stdio
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['packages/mcp/dist/server.js'],
    env: { ...process.env, RADHIKA_MAX_SPEND_USD: '0', RADHIKA_TEMPO_BIN: '' },
  })
  const client = new Client({ name: 'e2e-budget-fail-closed', version: '0.1.0' })
  await client.connect(transport)
  try {
    const overBudget = await client.callTool({
      name: 'paid_call',
      arguments: { target: '/recursos/signals', maxSpendUsd: 0.005 },
    })
    assert.equal(overBudget.isError, true)
    assert.equal(JSON.parse(overBudget.content[0].text).error, 'BUDGET_EXCEEDED')

    const noSigner = await client.callTool({
      name: 'paid_call',
      arguments: { target: '/recursos/signals', maxSpendUsd: 0.02 },
    })
    assert.equal(noSigner.isError, true)
    assert.equal(JSON.parse(noSigner.content[0].text).error, 'MISSING_SIGNER')
  } finally {
    await client.close()
  }
})
