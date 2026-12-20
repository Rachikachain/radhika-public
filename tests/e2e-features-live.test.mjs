import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test from 'node:test'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import {
  evaluateDharmaShield,
  evaluatePolicy,
  getAgentCard,
  getDharmaShieldStatus,
  getPolicySpec,
  getRouterModels,
  getRouterStatus,
  invokeA2ASkill,
  planRouter,
} from '@radhikachain/sdk'

const execFileAsync = promisify(execFile)
const CLI = 'packages/cli/dist/cli.js'

test('E2E features-live: free policy, Dharma Shield, Jayah router, A2A card, CLI and MCP tools', async () => {
  // 1. SDK against free deterministic endpoints (no payments)
  const spec = await getPolicySpec()
  assert.equal(spec.ok, true)
  assert.ok(spec.expectedRules.length >= 5)

  const allowed = await evaluatePolicy({
    accountName: 'rad-agent',
    environment: 'testnet',
    operation: 'signEvmMessage',
    message: 'radhika-agent/policy-check:v1',
  })
  assert.equal(allowed.decision.allowed, true)
  assert.equal(allowed.decision.code, 'ALLOWED')

  const blocked = await evaluatePolicy({
    accountName: 'rad-agent',
    environment: 'mainnet',
    operation: 'signEvmHash',
  })
  assert.equal(blocked.decision.allowed, false)
  assert.equal(blocked.decision.code, 'ARC_BLOCKED')

  const dharmaStatus = await getDharmaShieldStatus()
  assert.equal(dharmaStatus.ok, true)
  assert.equal(dharmaStatus.failClosed, true)
  assert.ok(dharmaStatus.domains.includes('general'))

  const dharmaEval = await evaluateDharmaShield({
    action: 'network',
    domain: 'general',
    targetUrl: 'https://example.com',
    command: 'curl https://example.com',
  })
  assert.equal(dharmaEval.ok, true)
  assert.equal(dharmaEval.evaluation.allowed, false)
  assert.match(dharmaEval.evaluation.commitment, /^[0-9a-f]{64}$/)

  const models = await getRouterModels()
  assert.ok(models.data.some((m) => m.id === 'jayah-auto'))

  const routerStatus = await getRouterStatus()
  assert.equal(routerStatus.ok, true)
  assert.ok(routerStatus.backends.length >= 3)
  assert.equal(typeof routerStatus.budget.maxUsdPerCall, 'number')

  const plan = await planRouter({ prompt: 'Summarize Arc intent policy' })
  assert.equal(plan.ok, true)
  assert.ok(plan.candidates.length >= 1)
  assert.equal(typeof plan.estimatedTokens, 'number')

  const card = await getAgentCard()
  assert.equal(card.name, 'Radhika Agentic')
  assert.ok(Array.isArray(card.skills))
  assert.ok(card.skills.some((s) => s.id === 'arc.snapshot'))

  const a2a = await invokeA2ASkill('arc.snapshot')
  assert.equal(a2a.jsonrpc, '2.0')
  assert.equal(a2a.error, undefined)
  assert.equal(a2a.result?.kind, 'task')

  // 2. CLI free feature commands
  const { stdout: specOut } = await execFileAsync(process.execPath, [CLI, 'policy-spec'], { timeout: 20_000 })
  assert.equal(JSON.parse(specOut).ok, true)

  const { stdout: policyOut } = await execFileAsync(
    process.execPath,
    [
      CLI,
      'policy-evaluate',
      '--body',
      JSON.stringify({
        accountName: 'rad-agent',
        environment: 'testnet',
        operation: 'signEvmMessage',
        message: 'radhika-agent/policy-check:v1',
      }),
    ],
    { timeout: 20_000 },
  )
  assert.equal(JSON.parse(policyOut).decision.allowed, true)

  const { stdout: dharmaOut } = await execFileAsync(process.execPath, [CLI, 'dharma-status'], { timeout: 20_000 })
  assert.equal(JSON.parse(dharmaOut).ok, true)

  const { stdout: routerOut } = await execFileAsync(process.execPath, [CLI, 'router-models'], { timeout: 20_000 })
  assert.ok(JSON.parse(routerOut).data.some((m) => m.id === 'jayah-auto'))

  const { stdout: planOut } = await execFileAsync(
    process.execPath,
    [CLI, 'router-plan', '--body', JSON.stringify({ prompt: 'Summarize Arc intent policy' })],
    { timeout: 20_000 },
  )
  assert.equal(JSON.parse(planOut).ok, true)

  const { stdout: cardOut } = await execFileAsync(process.execPath, [CLI, 'agent-card'], { timeout: 20_000 })
  assert.equal(JSON.parse(cardOut).name, 'Radhika Agentic')

  const { stdout: a2aOut } = await execFileAsync(process.execPath, [CLI, 'a2a', 'arc.snapshot'], { timeout: 20_000 })
  assert.equal(JSON.parse(a2aOut).jsonrpc, '2.0')

  // 3. MCP free feature tools via stdio
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['packages/mcp/dist/server.js'],
  })
  const client = new Client({ name: 'e2e-features-live', version: '0.2.0' })
  await client.connect(transport)
  try {
    const specRes = await client.callTool({ name: 'get_policy_spec', arguments: {} })
    assert.notEqual(specRes.isError, true)
    assert.equal(JSON.parse(specRes.content[0].text).ok, true)

    const evalRes = await client.callTool({
      name: 'evaluate_policy',
      arguments: {
        accountName: 'rad-agent',
        environment: 'testnet',
        operation: 'signEvmMessage',
        message: 'radhika-agent/policy-check:v1',
      },
    })
    assert.notEqual(evalRes.isError, true)
    assert.equal(JSON.parse(evalRes.content[0].text).decision.allowed, true)

    const dharmaRes = await client.callTool({ name: 'get_dharma_shield_status', arguments: {} })
    assert.notEqual(dharmaRes.isError, true)
    assert.equal(JSON.parse(dharmaRes.content[0].text).ok, true)

    const modelsRes = await client.callTool({ name: 'get_router_models', arguments: {} })
    assert.notEqual(modelsRes.isError, true)
    assert.ok(JSON.parse(modelsRes.content[0].text).data.length >= 4)

    const planRes = await client.callTool({
      name: 'plan_router',
      arguments: { prompt: 'Summarize Arc intent policy' },
    })
    assert.notEqual(planRes.isError, true)
    assert.equal(JSON.parse(planRes.content[0].text).ok, true)

    const cardRes = await client.callTool({ name: 'get_agent_card', arguments: {} })
    assert.notEqual(cardRes.isError, true)
    assert.equal(JSON.parse(cardRes.content[0].text).name, 'Radhika Agentic')

    const a2aRes = await client.callTool({
      name: 'invoke_a2a_skill',
      arguments: { skill: 'arc.snapshot' },
    })
    assert.notEqual(a2aRes.isError, true)
    assert.equal(JSON.parse(a2aRes.content[0].text).jsonrpc, '2.0')
  } finally {
    await client.close()
  }
})
