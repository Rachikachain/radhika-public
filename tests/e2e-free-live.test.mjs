import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test from 'node:test'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import {
  checkStackHealth,
  discoverCatalog,
  fetchFreeSample,
  getBtcNodeStatus,
} from '@radhikachain/sdk'

const execFileAsync = promisify(execFile)

test('E2E free-live: SDK, CLI, and MCP read live free feeds, catalog, health, and BTC WSS status', async () => {
  // 1. SDK live free endpoints
  const catalog = await discoverCatalog()
  assert.ok(catalog.length >= 20, `Expected >=20 catalog entries, got ${catalog.length}`)
  assert.ok(catalog.some((c) => c.origin === 'pay' && c.free))
  assert.ok(catalog.some((c) => c.origin === 'apex' && !c.free))

  const sampleSignals = await fetchFreeSample('/recursos/muestra/signals')
  assert.equal(sampleSignals.status, 200)
  assert.equal(sampleSignals.data.resource, 'signals')

  const xdpPreview = await fetchFreeSample('/api/telemetry/xdp/preview')
  assert.equal(xdpPreview.status, 200)
  assert.equal(xdpPreview.data.ok, true)

  const btcStatus = await getBtcNodeStatus()
  assert.ok(btcStatus.blocks > 800_000, `Unexpected BTC blocks: ${btcStatus.blocks}`)
  assert.equal(btcStatus.wsCleanClose, true)

  const health = await checkStackHealth()
  assert.equal(health.ok, true)
  assert.equal(health.btcHttp.ok, true)
  assert.equal(health.btcWss.cleanClose, true)

  // 2. CLI free + btc-status + health
  const { stdout: cliFree } = await execFileAsync(
    process.execPath,
    ['packages/cli/dist/cli.js', 'free', '/recursos/muestra/signals'],
    { timeout: 15_000 },
  )
  assert.equal(JSON.parse(cliFree).data.sample, true)

  const { stdout: cliBtc } = await execFileAsync(
    process.execPath,
    ['packages/cli/dist/cli.js', 'btc-status'],
    { timeout: 15_000 },
  )
  const parsedBtc = JSON.parse(cliBtc)
  assert.ok(parsedBtc.blocks > 800_000)
  assert.equal(parsedBtc.wsCleanClose, true)

  const { stdout: cliHealth } = await execFileAsync(
    process.execPath,
    ['packages/cli/dist/cli.js', 'health'],
    { timeout: 15_000 },
  )
  assert.equal(JSON.parse(cliHealth).ok, true)

  // 3. MCP tools via stdio
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['packages/mcp/dist/server.js'],
  })
  const client = new Client({ name: 'e2e-free-live', version: '0.1.0' })
  await client.connect(transport)
  try {
    const listRes = await client.callTool({ name: 'list_resources', arguments: { freeOnly: true } })
    assert.notEqual(listRes.isError, true)
    assert.ok(JSON.parse(listRes.content[0].text).count >= 5)

    const sampleRes = await client.callTool({
      name: 'fetch_free_sample',
      arguments: { target: '/recursos/muestra/signals' },
    })
    assert.notEqual(sampleRes.isError, true)
    assert.equal(JSON.parse(sampleRes.content[0].text).data.resource, 'signals')

    const btcRes = await client.callTool({ name: 'get_btc_node_status', arguments: {} })
    assert.notEqual(btcRes.isError, true)
    assert.ok(JSON.parse(btcRes.content[0].text).blocks > 800_000)

    const healthRes = await client.callTool({ name: 'check_stack_health', arguments: {} })
    assert.notEqual(healthRes.isError, true)
    assert.equal(JSON.parse(healthRes.content[0].text).ok, true)
  } finally {
    await client.close()
  }
})
