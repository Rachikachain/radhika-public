# radhika-public

Public TypeScript monorepo for building on **RadhikaChain** — a non-custodial control plane for AI-agent intents, dual-rail machine payments, defensive telemetry, and deterministic guardrails.

This repository contains the open client tooling (**SDK, CLI, MCP server**), verified endpoint documentation, runnable examples, and **agent skills** (one per feature) so autonomous agents and developers can discover and use public surfaces safely.

- **Console / API:** <https://radhikachain.xyz>
- **Paid + free resource proxy:** <https://pay.radhikachain.xyz>
- **Bitcoin mainnet node WebSocket:** `wss://btc.radhikachain.xyz/ws`
- **Remote MCP (Streamable HTTP, bearer auth):** <https://radhikachain.xyz/mcp>
- **A2A Agent Card:** <https://radhikachain.xyz/.well-known/agent.json>
- **OpenAPI 3.1 (machine routes):** <https://radhikachain.xyz/openapi.json>
- **Agent runbook:** <https://radhikachain.xyz/llms.txt>

> **Verified status:** endpoint behaviour and examples in these docs were verified live on **2026-12-20** (Arc Mainnet on-chain/A2A state re-verified **2026-12-26**). Published npm versions were verified against `registry.npmjs.org` and installed smoke tests on **2026-12-26**. Nothing in this repository pays automatically, holds private keys, or requires secrets to run the free and discovery paths.

## Packages

| Package | Published | What it provides |
|---|---|---|
| [`@radhikachain/sdk`](packages/sdk) | npm `0.2.0` | `parse402`, fail-closed `enforceBudget` / `paidFetch`, `discoverCatalog`, `fetchFreeSample`, BTC WSS helpers, plus free helpers for policy, Dharma Shield, router plan, agent card, and A2A free skills |
| [`@radhikachain/cli`](packages/cli) | npm `0.2.0` | `radhika` CLI for catalog, 402 inspection, free feeds, BTC status, health, fail-closed paid calls, policy, Dharma Shield, router, A2A |
| [`@radhikachain/mcp`](packages/mcp) | npm `0.2.0` | `radhika-mcp` stdio MCP server (15 tools) for MCP clients such as Claude Desktop, Cursor, and OpenCode |
| [`@radhikachain/dharmashield`](packages/dharmashield) | npm `0.1.1` | Proof-of-Karma verification and signed validator attestations: deterministic RADH header receipts, public quorum status, and the authorized peer runtime |

All four packages are published on npm. The zero-install quickstart below runs directly against the published `0.2.0` packages. Note: the `@radhikachain/dharmashield@0.1.1` tarball's `dharmashield version` banner still prints `0.1.0`; the source constant is corrected in this repository for the next release. See [docs/cli.md](docs/cli.md) for the command matrix.

## Quickstart

### Zero-install (published npm `0.2.0`)

```bash
npx -y @radhikachain/cli health
npx -y @radhikachain/cli catalog --free-only
npx -y @radhikachain/cli free /recursos/muestra/signals
npx -y @radhikachain/cli inspect /recursos/signals
npx -y @radhikachain/cli btc-status
```

### Build from this repository (v0.2.0 source)

```bash
npm install
npm run build

node packages/cli/dist/cli.js health
node packages/cli/dist/cli.js policy-spec
node packages/cli/dist/cli.js policy-evaluate --body \
  '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'
node packages/cli/dist/cli.js dharma-status
node packages/cli/dist/cli.js router-plan --body '{"prompt":"Summarize Arc intent policy"}'
node packages/cli/dist/cli.js agent-card
```

### MCP client configuration (local stdio)

```json
{
  "mcpServers": {
    "radhikachain": {
      "command": "npx",
      "args": ["-y", "@radhikachain/mcp"]
    }
  }
}
```

The remote MCP endpoint `https://radhikachain.xyz/mcp` uses Streamable HTTP with a bearer token issued by the operator. Never commit tokens; see [docs/mcp.md](docs/mcp.md).

### Paid calls without surprises

```bash
# Inspect a 402 challenge and select an offer; nothing is signed or paid
node packages/cli/dist/cli.js call /recursos/signals --max-spend 0.02 --dry-run

# Fail-closed: over-budget calls are rejected before any signer or wallet is used
node packages/cli/dist/cli.js call /recursos/signals --max-spend 0.005 --dry-run
```

Real payments require an explicit budget, a trusted `payTo`, and a signer (or a configured Tempo CLI). This repo's test suite never spends funds. See [docs/payment-rails.md](docs/payment-rails.md).

## Feature map: public, open-source, and internal

| Feature | Public surface | Local / open tooling | Agent skill |
|---|---|---|---|
| Dual-rail payments (MPP Tempo + x402 v2) | `radhikachain.xyz` 402 routes, `pay.radhikachain.xyz` | SDK/CLI/MCP `paid_call` | [radhikachain-payments](skills/radhikachain-payments/SKILL.md) |
| Free defense / market previews and paid feeds | `pay.radhikachain.xyz/recursos/*` | SDK/CLI/MCP | [radhikachain-defense-feeds](skills/radhikachain-defense-feeds/SKILL.md) |
| XDP/eBPF telemetry and public signals | `/api/telemetry/xdp[/preview]`, `/api/signals/public` | SDK/CLI/MCP | [radhikachain-telemetry](skills/radhikachain-telemetry/SKILL.md) |
| Bitcoin mainnet node telemetry | `wss://btc.radhikachain.xyz/ws`, `https://btc.radhikachain.xyz/health`, `/api/telemetry/btc[/preview]` | SDK `getBtcNodeStatus`, CLI `btc-status`, MCP `get_btc_node_status` | [radhikachain-btc-node](skills/radhikachain-btc-node/SKILL.md) |
| Local 5-rule policy firewall | `GET /api/policy/spec`, `POST /api/policy/evaluate` | SDK/CLI/MCP (v0.2) | [radhikachain-policy](skills/radhikachain-policy/SKILL.md) |
| DharmaGate + DharmaShield | `GET /api/dharma-shield/status`, `POST /api/dharma-shield/evaluate` | SDK/CLI/MCP (v0.2) | [radhikachain-dharma-shield](skills/radhikachain-dharma-shield/SKILL.md) |
| Proof of Karma + validator quorum | `GET /api/dharma-shield/karma`, `POST /api/dharma-shield/karma/verify` | `@radhikachain/dharmashield` CLI | [radhikachain-proof-of-karma](packages/dharmashield/skill/SKILL.md) |
| Jayah economic LLM router | `/api/router/models`, `/status`, `/plan` (free), `/chat` (paid) | SDK/CLI/MCP (v0.2) | [radhikachain-jayah-router](skills/radhikachain-jayah-router/SKILL.md) |
| A2A Agent Card + JSON-RPC | `/.well-known/agent.json`, `POST /api/a2a` | SDK `getAgentCard`, `invokeA2ASkill`, CLI `a2a` | [radhikachain-a2a](skills/radhikachain-a2a/SKILL.md) |
| Base DeFi venues and Morpho Blue reads | `/api/defi/*` | HTTP (read-only) | [radhikachain-defi](skills/radhikachain-defi/SKILL.md) |
| Arc on-chain snapshots, logs, MPP audit | `/api/onchain/*`, `/api/mpp/audit`, `/api/mpp/intent-verify`, `/api/mpp/nonce-sweep` | HTTP / SDK paid flow | [radhikachain-onchain](skills/radhikachain-onchain/SKILL.md) |
| Sovereign migration spec and UTXO provenance | `/api/sovereign/migration`, `/api/sovereign/provenance` | HTTP | [radhikachain-sovereign](skills/radhikachain-sovereign/SKILL.md) |
| Jayah open-core runtime (deterministic brake) | Local Python/Rust tooling; not a public HTTP route | `pip install git+https://github.com/Rachikachain/jayah-public.git` | [radhikachain-jayah](skills/radhikachain-jayah/SKILL.md) |
| Tattva-Swarm deterministic swarm runtime | Local/open reference repo; internal operator deployment | `tattvaswarm_*` MCP (operator-provisioned) | [radhikachain-tattvaswarm](skills/radhikachain-tattvaswarm/SKILL.md) |
| Radhika Live Arena | **Internal only** runtime; public beta landing/HUD at `arena.radhikachain.xyz` (no stable public API) | Operator flow with local TattvaSwarm/Jayah guardrails | [radhikachain-live-arena](skills/radhikachain-live-arena/SKILL.md) |
| Ataraxia (Tor / evidence / HTLC MCP) | **Internal only** — no public endpoint | Operator-provisioned `ataraxia_*` MCP | [radhikachain-ataraxia](skills/radhikachain-ataraxia/SKILL.md) |
| Ataraxia Lab (Rust workspace + MCP suite) | **Internal only** — no public endpoint | Private Rust workspace + local stdio MCP suite; Jayah/TattvaSwarm coordination | [radhikachain-ataraxia-lab](skills/radhikachain-ataraxia-lab/SKILL.md) |
| COM (Catalogo Orquestado de Mantras) | **Internal only** — no public endpoint | Local `com` MCP/IPC on authorized lab hosts | [radhikachain-com](skills/radhikachain-com/SKILL.md) |

Public HTTP routes are documented with exact request/response shapes in [docs/features.md](docs/features.md). Internal services are described by contract only; no internal addresses, credentials, or wallet data are published here.

## Agent skills

[`skills/`](skills) contains 18 `SKILL.md` skills in the open Agent Skills format (YAML frontmatter `name`/`description` plus instructions). Copy or symlink a skill directory into your agent's skills path (for example `~/.agents/skills/` or a project `.agents/skills/`) and it will activate on matching tasks.

Start with the umbrella skill [`skills/radhikachain/SKILL.md`](skills/radhikachain/SKILL.md). Details: [docs/skills.md](docs/skills.md).

## Documentation

| Document | Contents |
|---|---|
| [docs/quickstart.md](docs/quickstart.md) | First calls, wallet-free discovery, MCP setup, first fail-safe paid call |
| [docs/architecture.md](docs/architecture.md) | System topology, public vs internal planes, request and trust boundaries |
| [docs/payment-rails.md](docs/payment-rails.md) | MPP Tempo, x402 v2 on Base, non-USD rails (`prana`, `radha`), 402 format, budget policy |
| [docs/features.md](docs/features.md) | Verified public endpoint catalogue and internal-only features |
| [docs/sdk.md](docs/sdk.md) | SDK functions, types, errors, fail-closed semantics |
| [docs/cli.md](docs/cli.md) | Every `radhika` command, flags, env vars, exit codes, version matrix |
| [docs/mcp.md](docs/mcp.md) | Local stdio MCP tools and remote authenticated MCP server |
| [docs/skills.md](docs/skills.md) | Skill layout, installation, when each skill triggers |
| [docs/proof-of-karma.md](docs/proof-of-karma.md) | RADH Proof-of-Karma rules, deterministic receipts, validator quorum, and honest limits |
| [docs/security.md](docs/security.md) | Security model, secret hygiene, payment safety, disclosure |

## Examples

- [`examples/free-features.mjs`](examples/free-features.mjs) — read policy, Dharma Shield, router, and A2A data with the SDK (free)
- [`examples/paid-dry-run.mjs`](examples/paid-dry-run.mjs) — decode live 402 offers and enforce a fail-closed budget without spending

## Development

```bash
npm install
npm test          # build + unit + live free/parse/budget E2E tests (no spending)
npm run pack:check
```

Requirements: Node.js >= 22. Live tests hit free public endpoints only; payment tests use dry-run and failure paths (missing signer, over-budget, untrusted `payTo`).

## License

MIT — see [LICENSE](LICENSE). Related public components: [Jayah open-core](https://github.com/Rachikachain/jayah-public), [TattvaSwarm](https://github.com/deliciosoradha/tattvaswarm), [radhika-mcp-server](https://github.com/Rachikachain/radhika-mcp-server).
