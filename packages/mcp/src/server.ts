#!/usr/bin/env node
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  BTC_WS_URL,
  RadhikaError,
  checkStackHealth,
  discoverCatalog,
  evaluateDharmaShield,
  evaluatePolicy,
  fetchFreeSample,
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
import { z } from 'zod'

function textResult(data: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  }
}

function errorResult(err: unknown) {
  const code = err instanceof RadhikaError ? err.code : 'MCP_TOOL_ERROR'
  const message = err instanceof Error ? err.message : String(err)
  return textResult({ ok: false, error: code, message }, true)
}

export function createRadhikaMcpServer(): McpServer {
  const server = new McpServer({
    name: 'radhikachain-mcp',
    version: '0.2.0',
  })

  server.tool(
    'list_resources',
    'List live free and paid RadhikaChain resources across radhikachain.xyz and pay.radhikachain.xyz',
    {
      origin: z.enum(['all', 'apex', 'pay']).optional().describe('Filter by origin (all, apex, pay)'),
      freeOnly: z.boolean().optional().describe('Only return free preview/sample endpoints'),
    },
    async ({ origin = 'all', freeOnly = false }) => {
      try {
        let items = await discoverCatalog()
        if (origin !== 'all') items = items.filter((item) => item.origin === origin)
        if (freeOnly) items = items.filter((item) => item.free)
        return textResult({ count: items.length, items })
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'inspect_402',
    'Inspect an endpoint HTTP 402 challenge (x402 v2 + Tempo MPP) without spending anything',
    {
      target: z.string().describe('Full HTTPS URL or path such as /recursos/signals or /api/telemetry/xdp'),
      method: z.enum(['GET', 'POST']).optional().default('GET'),
      body: z.record(z.string(), z.unknown()).optional().describe('Optional JSON body for POST endpoints'),
    },
    async ({ target, method, body }) => {
      try {
        const parsed = await inspect402(target, { method, body })
        return textResult(parsed)
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'fetch_free_sample',
    'Fetch a free sanitized sample or telemetry preview (/recursos/muestra/* or /api/telemetry/*/preview)',
    {
      target: z.string().optional().default('/recursos/muestra/signals'),
    },
    async ({ target }) => {
      try {
        const sample = await fetchFreeSample(target)
        return textResult(sample)
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'get_btc_node_status',
    'Query live pruned Bitcoin mainnet node telemetry via wss://btc.radhikachain.xyz/ws JSON-RPC status',
    {
      wsUrl: z.string().optional().default(BTC_WS_URL),
    },
    async ({ wsUrl }) => {
      try {
        const status = await getBtcNodeStatus(wsUrl)
        return textResult(status)
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'check_stack_health',
    'Verify live health across radhikachain.xyz, pay.radhikachain.xyz, btc.radhikachain.xyz/health, and /ws',
    {},
    async () => {
      try {
        const report = await checkStackHealth()
        return textResult(report)
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'paid_call',
    'Execute a fail-closed paid or dry-run call with explicit maxSpendUsd and recipient allowlist',
    {
      target: z.string().describe('Full HTTPS URL or endpoint path'),
      maxSpendUsd: z.union([z.number(), z.string()]).optional().describe('Explicit spend cap in USD; defaults to RADHIKA_MAX_SPEND_USD or 0 (fail-closed)'),
      preferredRail: z.enum(['auto', 'tempo', 'x402', 'evm']).optional().default('auto'),
      method: z.enum(['GET', 'POST']).optional().default('GET'),
      body: z.record(z.string(), z.unknown()).optional(),
      dryRun: z.boolean().optional().default(false),
    },
    async ({ target, maxSpendUsd, preferredRail, method, body, dryRun }) => {
      try {
        const cap = maxSpendUsd ?? process.env.RADHIKA_MAX_SPEND_USD ?? '0'
        const res = await paidFetch(target, {
          maxSpendUsd: cap,
          preferredRail,
          method,
          body,
          dryRun,
          tempoBin: process.env.RADHIKA_TEMPO_BIN,
        })
        return textResult(res)
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'get_policy_spec',
    'Read the reviewed 5-rule RadhikaAgent local policy specification (free, read-only)',
    {},
    async () => {
      try {
        return textResult(await getPolicySpec())
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'evaluate_policy',
    'Evaluate a candidate agent operation against the local 5-rule policy (free, deterministic, no signing)',
    {
      accountName: z.string().describe('Dedicated Arc account name; only "rad-agent" is allowed'),
      environment: z.enum(['testnet', 'mainnet']).optional().default('testnet'),
      operation: z
        .enum([
          'signEvmMessage',
          'signEvmHash',
          'signEvmTypedData',
          'signEvmTransaction',
          'sendEvmTransaction',
          'approve',
          'revokeApproval',
        ])
        .optional()
        .default('signEvmMessage'),
      message: z.string().optional().describe('Message payload for signEvmMessage checks'),
      allowSend: z.boolean().optional(),
      humanConfirmed: z.boolean().optional(),
      mainnetEnvFlag: z.string().optional(),
      policy: z.record(z.string(), z.unknown()).optional().describe('Optional policy JSON to audit'),
      requiredPolicyId: z.string().optional(),
    },
    async ({ accountName, ...rest }) => {
      try {
        const input: PolicyEvaluationInput = { accountName, ...rest }
        return textResult(await evaluatePolicy(input))
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'get_dharma_shield_status',
    'Read DharmaGate + DharmaShield detector configuration and fail-closed posture (free, read-only)',
    {},
    async () => {
      try {
        return textResult(await getDharmaShieldStatus())
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'evaluate_dharma_shield',
    'Evaluate a sandbox command, URL, secret-exfil or XDP signal input against DharmaGate + DharmaShield (free; returns deterministic verdict and SHA-256 commitment)',
    {
      input: z
        .record(z.string(), z.unknown())
        .describe(
          'Evaluation body: action (read|execute|network|secret), domain (general|radhika|jyotish|axiom|shiva|dfir), method, path, command, targetUrl, networkPolicy, humanApproved, secretDetected, rawPayloadExposed, signals',
        ),
    },
    async ({ input }) => {
      try {
        return textResult(await evaluateDharmaShield(input as DharmaEvaluationInput))
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'get_router_models',
    'List Jayah multi-provider router model aliases and domains (free, read-only)',
    {},
    async () => {
      try {
        return textResult(await getRouterModels())
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'get_router_status',
    'Read sanitized Jayah router topology, tiers, and BudgetGuard telemetry (free, read-only)',
    {},
    async () => {
      try {
        return textResult(await getRouterStatus())
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'plan_router',
    'Simulate zero-spend Jayah router provider selection with tier, cost estimate, and BudgetGuard reasons (free, deterministic)',
    {
      prompt: z.string().optional(),
      model: z.string().optional(),
      domain: z.string().optional(),
      maxUsd: z.number().optional(),
      allowPaid: z.boolean().optional(),
      simulateAllConfigured: z.boolean().optional(),
    },
    async (input) => {
      try {
        return textResult(await planRouter(input as RouterPlanInput))
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'get_agent_card',
    'Read the A2A v0.3 Agent Card from radhikachain.xyz/.well-known/agent.json (free, read-only)',
    {},
    async () => {
      try {
        return textResult(await getAgentCard())
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  server.tool(
    'invoke_a2a_skill',
    'Invoke an A2A JSON-RPC skill on radhikachain.xyz/api/a2a. Free skills return immediately; paid skills return an error (HTTP 402) and require the SDK/CLI paid flow',
    {
      skill: z.string().describe('Skill id, e.g. arc.snapshot, or a paid mpp.* skill (paid skills return HTTP 402)'),
      input: z.record(z.string(), z.unknown()).optional().describe('Skill input object'),
    },
    async ({ skill, input = {} }) => {
      try {
        return textResult(await invokeA2ASkill(skill, input))
      } catch (err) {
        return errorResult(err)
      }
    },
  )

  return server
}

export async function startStdioServer(): Promise<void> {
  const server = createRadhikaMcpServer()
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))

if (isEntrypoint) {
  startStdioServer().catch((err) => {
    console.error('radhika-mcp fatal:', err)
    process.exit(1)
  })
}
