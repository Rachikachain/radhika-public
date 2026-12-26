---
name: radhikachain
description: Umbrella skill for RadhikaChain public APIs, SDK, CLI, and MCP tooling. Use when a task mentions RadhikaChain, radhikachain.xyz, pay.radhikachain.xyz, btc.radhikachain.xyz, 402 challenges, DharmaShield, DharmaGate, Jayah router, A2A, policy firewall, or choosing which RadhikaChain feature skill to load.
---

# RadhikaChain — umbrella guide

RadhikaChain exposes a public, non-custodial API surface plus open client tooling (TypeScript SDK/CLI/MCP, Python and Rust open-core runtimes). This skill routes you to the right feature skill and states the rules that apply everywhere.

## Global rules

1. **Never spend without an explicit budget.** Paid endpoints return HTTP 402. Always decode first (`inspect_402` / `inspect402`), use `--dry-run` or `dryRun: true`, and only pay with an explicit `maxSpendUsd` supplied by the user. `maxSpendUsd` defaults to `0` in CLI/MCP.
2. **Recipient allowlist is mandatory.** The SDK defaults to the pinned canonical recipient `0xE98Ce1C4d35C801550F36EeDAcd87217A9aa583E`. Do not bypass `allowedPayTos`.
3. **Never handle secrets.** Do not request, echo, store, or commit private keys, wallet files, bearer tokens, or RPC credentials. MCP local stdio needs no token; the remote `/mcp` uses an operator-issued token the user manages.
4. **Only DharmaShield validates RADH blocks.** Never attempt to validate, mine, or restart RADH nodes. The public RADH node state is seed-stage at height 218,078; re-enablement is an operator decision.
5. **Respect honest states.** Arc Mainnet `RadhikaAgentIntent` is configured and A2A `arc.snapshot` works (verified 2026-12-26), but `ShivaWonderSettlement`/Safe remain unconfigured in the production Worker (`/api/onchain/snapshot` returns `settlement.configured:false`). Router `chat` upstream is not configured (`allowPaid:false`). Report these accurately instead of fabricating data.
6. **Public vs internal.** Public HTTPS/WSS origins: `radhikachain.xyz`, `pay.radhikachain.xyz`, `btc.radhikachain.xyz`; `arena.radhikachain.xyz` serves only a public beta landing/HUD (no stable public API). Jayah open-core, Tattva-Swarm, Ataraxia, Ataraxia Lab, COM, and the Live Arena runtime are local/operator-provisioned only — no public runtime endpoint.

## Pick a skill

| Task | Load skill |
|---|---|
| Inspect/pay a 402, decode MPP/x402 offers, budgets, `paidFetch` | `radhikachain-payments` |
| Free previews / paid feeds at `pay.radhikachain.xyz/recursos/*` | `radhikachain-defense-feeds` |
| XDP/eBPF preview, public signals, MPP catalogue | `radhikachain-telemetry` |
| Bitcoin mainnet node status (WSS/health/preview) | `radhikachain-btc-node` |
| 5-rule agent policy spec/evaluate | `radhikachain-policy` |
| Command/URL preflight, DharmaGate/DharmaShield verdict | `radhikachain-dharma-shield` |
| Router aliases, status, zero-spend plan | `radhikachain-jayah-router` |
| Agent Card and A2A JSON-RPC skills | `radhikachain-a2a` |
| Base DeFi venues, Morpho Blue markets/positions/plan | `radhikachain-defi` |
| Arc snapshots/logs and paid MPP audit/intent/nonce tools | `radhikachain-onchain` |
| Migration spec and UTXO provenance commitment | `radhikachain-sovereign` |
| Local Python SDK/CLI/MCP runtime (Jayah open-core) | `radhikachain-jayah` |
| Tattva-Swarm CLI + MCP tools (open repos) | `radhikachain-tattvaswarm` |
| Live Arena operator runbook (**internal only** runtime; public beta landing/HUD) | `radhikachain-live-arena` |
| Ataraxia Tor/evidence/HTLC MCP (**internal only**) | `radhikachain-ataraxia` |
| Ataraxia Lab workspace + MCP suite (**internal only**) | `radhikachain-ataraxia-lab` |
| COM defensive tool catalog (**internal only**) | `radhikachain-com` |

## Quick discovery

```bash
# Machine schema and runbooks
curl -s https://radhikachain.xyz/openapi.json | head -c 400
curl -s https://radhikachain.xyz/llms.txt

# Free CLI commands (repo build v0.2.0)
node packages/cli/dist/cli.js health
node packages/cli/dist/cli.js policy-spec
node packages/cli/dist/cli.js dharma-status
node packages/cli/dist/cli.js agent-card
```

Public tooling lives in `Rachikachain/radhika-public`. Docs: `docs/quickstart.md`, `docs/features.md`, `docs/payment-rails.md`, `docs/sdk.md`, `docs/cli.md`, `docs/mcp.md`, `docs/skills.md`, `docs/security.md`.
