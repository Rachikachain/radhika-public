import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test from 'node:test'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CANONICAL_PAY_TO, inspect402 } from '@radhikachain/sdk'

const execFileAsync = promisify(execFile)

test('E2E parse-402: SDK, CLI, and MCP decode live dual-rail 402 challenges', async () => {
  // 1. SDK checks across pay. and apex
  const paySignals = await inspect402('https://pay.radhikachain.xyz/recursos/signals')
  assert.equal(paySignals.x402Version, 2)
  assert.equal(paySignals.minAmountUsd, '0.01')
  assert.ok(paySignals.currencies.includes('USDC.e'))
  assert.ok(paySignals.currencies.includes('USDC'))
  assert.deepEqual(paySignals.payTos, [CANONICAL_PAY_TO])

  const xdp = await inspect402('https://radhikachain.xyz/api/telemetry/xdp')
  assert.equal(xdp.minAmountUsd, '0.01')
  assert.ok(xdp.currencies.includes('USDC.e'))
  assert.deepEqual(xdp.payTos, [CANONICAL_PAY_TO])

  const x402Gate = await inspect402('https://radhikachain.xyz/api/x402/gate')
  assert.equal(x402Gate.x402Version, 2)
  assert.deepEqual(x402Gate.payTos, [CANONICAL_PAY_TO])

  // 2. CLI parse-402
  const { stdout: cliOut } = await execFileAsync(
    process.execPath,
    ['packages/cli/dist/cli.js', 'parse-402', '/recursos/signals'],
    { timeout: 15_000 },
  )
  const cliParsed = JSON.parse(cliOut)
  assert.equal(cliParsed.minAmountUsd, '0.01')
  assert.ok(cliParsed.offers.some((o) => o.rail === 'tempo' && o.symbol === 'USDC.e'))
  assert.ok(cliParsed.offers.some((o) => o.rail === 'x402' && o.symbol === 'USDC'))

  // 3. MCP inspect_402 via stdio
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['packages/mcp/dist/server.js'],
  })
  const client = new Client({ name: 'e2e-parse-402', version: '0.1.0' })
  await client.connect(transport)
  try {
    const toolRes = await client.callTool({
      name: 'inspect_402',
      arguments: { target: 'https://pay.radhikachain.xyz/recursos/signals' },
    })
    assert.notEqual(toolRes.isError, true)
    const mcpParsed = JSON.parse(toolRes.content[0].text)
    assert.equal(mcpParsed.minAmountUsd, '0.01')
    assert.deepEqual(mcpParsed.payTos, [CANONICAL_PAY_TO])
  } finally {
    await client.close()
  }
})
