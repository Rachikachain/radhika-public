# Agent skills

`skills/` contains **18 Agent Skills** in the open `SKILL.md` format: one umbrella skill plus one skill per feature area. Each has YAML frontmatter with a unique lowercase `name` and a trigger-oriented `description`, followed by concrete, verified instructions.

```
skills/
├── radhikachain/SKILL.md                     # umbrella index + safety rules
├── radhikachain-payments/SKILL.md
├── radhikachain-defense-feeds/SKILL.md
├── radhikachain-telemetry/SKILL.md
├── radhikachain-btc-node/SKILL.md
├── radhikachain-policy/SKILL.md
├── radhikachain-dharma-shield/SKILL.md
├── radhikachain-jayah-router/SKILL.md
├── radhikachain-a2a/SKILL.md
├── radhikachain-defi/SKILL.md
├── radhikachain-onchain/SKILL.md
├── radhikachain-sovereign/SKILL.md
├── radhikachain-jayah/SKILL.md
├── radhikachain-tattvaswarm/SKILL.md
├── radhikachain-live-arena/SKILL.md
├── radhikachain-ataraxia/SKILL.md
├── radhikachain-ataraxia-lab/SKILL.md
└── radhikachain-com/SKILL.md
```

## Installation

Agent Skills are discovered from a skills directory. Copy the whole set or individual skills:

```bash
# Generic / OpenCode style
mkdir -p ~/.agents/skills
cp -r skills/* ~/.agents/skills/

# Project-scoped
mkdir -p .agents/skills
cp -r skills/radhikachain* .agents/skills/
```

Verify each `SKILL.md` starts with:

```yaml
---
name: radhikachain-policy
description: ...
---
```

The `name` must match the directory name.

## Skill index

| Skill | Public API? | Triggers |
|---|---|---|
| [`radhikachain`](../skills/radhikachain/SKILL.md) | — | Overview, choosing the right skill, safety boundaries |
| [`radhikachain-payments`](../skills/radhikachain-payments/SKILL.md) | Yes (402) | Paying for a resource, decoding 402, MPP Tempo, x402 USDC, budget, `paidFetch`, dry-run |
| [`radhikachain-defense-feeds`](../skills/radhikachain-defense-feeds/SKILL.md) | Yes (`pay.*`) | Free `/recursos/muestra/*` previews, paid feeds, bundles, subscriptions |
| [`radhikachain-telemetry`](../skills/radhikachain-telemetry/SKILL.md) | Yes | XDP/eBPF previews, `/api/signals/public`, `/api/telemetry/*`, `/api/mpp/catalog` |
| [`radhikachain-btc-node`](../skills/radhikachain-btc-node/SKILL.md) | Yes | Bitcoin mainnet node status via WSS/health, `getBtcNodeStatus`, `btc-status` |
| [`radhikachain-policy`](../skills/radhikachain-policy/SKILL.md) | Yes (free) | 5-rule agent policy spec/evaluation, mainnet human confirmation |
| [`radhikachain-dharma-shield`](../skills/radhikachain-dharma-shield/SKILL.md) | Yes (free) | Command/URL/network preflight, DharmaGate verdict, DharmaShield signals |
| [`radhikachain-jayah-router`](../skills/radhikachain-jayah-router/SKILL.md) | Yes (free plan) | Model aliases, router status, zero-spend plan, domains |
| [`radhikachain-a2a`](../skills/radhikachain-a2a/SKILL.md) | Yes | Agent Card, JSON-RPC `message/send`, free skills, honest configured-state reporting |
| [`radhikachain-defi`](../skills/radhikachain-defi/SKILL.md) | Yes (free) | Base Morpho Blue markets/positions, venue catalog, borrow calldata planning |
| [`radhikachain-onchain`](../skills/radhikachain-onchain/SKILL.md) | Yes | Arc snapshot/logs, paid MPP audit/intent-verify/nonce-sweep |
| [`radhikachain-sovereign`](../skills/radhikachain-sovereign/SKILL.md) | Yes (free) | Migration spec (Argon2id/domain hierarchy), UTXO provenance commitment |
| [`radhikachain-jayah`](../skills/radhikachain-jayah/SKILL.md) | Local open tooling | Jayah Python SDK/CLI/MCP, deterministic routing/memory/brake/swarm |
| [`radhikachain-tattvaswarm`](../skills/radhikachain-tattvaswarm/SKILL.md) | Open repos / operator | Tattva-Swarm CLI + MCP tools (`status`, `doctor`, `route`, `brake`, `ashta_evaluate`, ...) |
| [`radhikachain-live-arena`](../skills/radhikachain-live-arena/SKILL.md) | **Internal only** runtime; public beta landing/HUD at `arena.radhikachain.xyz` | Radhika Live Arena operator flow, Arc oracle/registry/HTLC state, TattvaSwarm/Jayah guardrails |
| [`radhikachain-ataraxia`](../skills/radhikachain-ataraxia/SKILL.md) | **Internal only** | Tor/evidence/HTLC fail-closed MCP; requires operator access |
| [`radhikachain-ataraxia-lab`](../skills/radhikachain-ataraxia-lab/SKILL.md) | **Internal only** | Ataraxia Lab Rust workspace + defensive stdio MCP suite, limits, Jayah/TattvaSwarm coordination |
| [`radhikachain-com`](../skills/radhikachain-com/SKILL.md) | **Internal only** | Catalogo Orquestado de Mantras; local IPC/stdio MCP, per-tool approvals |
| [`radhikachain-proof-of-karma`](../packages/dharmashield/skill/SKILL.md) | Yes (free) | RADH PoK header verification, receipts, quorum status, authorized peer runtime — ships inside `@radhikachain/dharmashield` |

## Authoring rules used here

- Only APIs verified against production are presented as callable.
- Internal services are labelled **internal only** and never include private addresses, credentials, or repository links that are private. `radhikachain-live-arena` and `radhikachain-ataraxia-lab` cover private operator runtimes (`radhikachain-live-arena` notes the separate public beta landing/HUD host); `radhikachain-ataraxia` is the concise Tor/evidence/HTLC MCP contract summary.
- Payment skills default to dry-run/fail-closed and never instruct an agent to spend without an explicit budget.
- Each skill lists exact inputs, expected outputs, and common failure codes.
