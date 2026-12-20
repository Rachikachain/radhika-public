---
name: radhikachain-jayah-router
description: Use the Jayah economic multi-provider LLM router's free control-plane endpoints — model aliases, sanitized router status/BudgetGuard telemetry, and zero-spend deterministic routing plans (POST /api/router/plan). Use when a task asks about jayah-auto/jayah-free/jayah-spot/jayah-heavy, model selection, budget guard, or router planning without paying.
---

# Jayah economic router (free control-plane)

Free, read-only/deterministic endpoints on `https://radhikachain.xyz`:

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/router/models` | OpenAI-compatible alias list + domains |
| GET | `/api/router/status` | Sanitized topology, tiers, BudgetGuard state |
| POST | `/api/router/plan` | Zero-spend deterministic provider selection |
| POST | `/api/router/chat` | **Paid** runtime inference (`$0.01` x402/MPP, or SIWE/API key) — not a free helper |

## Models (verified 2026-12-20)

Aliases: `jayah-auto`, `jayah-free`, `jayah-spot`, `jayah-heavy`. Domains: `radhika`, `jyotish`, `axiom`, `shiva`.

## Status

Key fields: `ok`, `service:"jayah-economic-router"`, `upstreamBridgeConfigured`, `allowPaid:false`, `fallbackToFree:true`, `budget:{maxUsdPerCall:0.1, dailyCapUsd:2, dayKey, dailySpendUsd}`, `domains[]`, `aliases[]`, `backends[]`.

Each backend: `id`, `tier`, `model`, `endpointHost`, `configured`, `available`, `estCostPer1kUsd`, `ewmaMs`, `dedicatedHealthy`, `cooldownRemainingSec`, `notes`. Hosts and keys are sanitized; never expect API keys.

## Plan

Request: `{ prompt?, messages?, model?, domain?, max_tokens?, tools?, maxUsd?, allowPaid?, fallbackToFree?, strictPaid?, simulateAllConfigured?, simulateDedicatedHealthy?, simulateBreakerIds? }`.

Response: `{ ok, alias, complexity, estimatedTokens, reason, domainPromptApplied?, budget, candidates[] }` where each candidate has `{ id, tier, model, estimatedCostUsd, ewmaMs, budgetCheckReason }`.

```bash
node packages/cli/dist/cli.js router-models
node packages/cli/dist/cli.js router-status
node packages/cli/dist/cli.js router-plan --body '{"prompt":"Summarize Arc intent policy"}'
```

```ts
import { getRouterModels, getRouterStatus, planRouter } from '@radhikachain/sdk'
const plan = await planRouter({ prompt: 'Summarize Arc intent policy' })
// alias: 'jayah-auto', complexity: 'light', candidates: free-tier backends
```

MCP stdio: `get_router_models {}`, `get_router_status {}`, `plan_router { prompt?, model?, domain?, maxUsd?, allowPaid?, simulateAllConfigured? }`.
A2A free skill: `jayah.router_plan`.

## Honest state / rules

- Production currently reports `allowPaid:false`, `upstreamBridgeConfigured:false`, `fallbackToFree:true`; the runtime LLM bridge is not configured. `plan` still returns deterministic selection/simulation.
- Do not call `/api/router/chat` as if it were free: unpaid requests return HTTP 402. If a user wants real inference, follow `radhikachain-payments` with explicit budget/approval.
- Never claim a plan executed inference; it is a simulation only.
