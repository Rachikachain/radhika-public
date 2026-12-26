# Architecture

RadhikaChain is split into an **open public surface**, an **operator-managed internal plane**, and **open tooling** you can run yourself. This document explains what talks to what, so you know which parts you can depend on from the internet and which require the operator.

> Only **DharmaShield** can validate RADH blocks. No external participant can substitute compute for that validation. This repository contains no validator or mining software.

## Public surface (internet-reachable)

| Origin | Role | What it serves |
|---|---|---|
| `https://radhikachain.xyz` | **Agentic Console API** (edge API for machine routes; static/SPA edge proxy) | `/api/*`, `/.well-known/*`, `/openapi.json`, `/llms.txt`, `/llms-full.txt`, `/mcp` (proxy to the remote MCP server) |
| `https://pay.radhikachain.xyz` | **Payment + resource proxy** (`mpp-proxy`) | `/recursos/*` free samples and paid feeds, `/openapi.json`, `/api/mpp/*`, x402/MPP settlement gateways |
| `wss://btc.radhikachain.xyz/ws` and `https://btc.radhikachain.xyz` | **Bitcoin mainnet chain gateway** (`chain-gateway`) | `/health`, WSS JSON-RPC `status` telemetry for the pruned Bitcoin mainnet node |

Key properties:

- Everything is **read-only or deterministic compute** unless a documented payment/auth flow is completed.
- The API never custody-funds user assets. There is no deposit address you are asked to fund.
- No private keys, wallet files, or RPC credentials are exposed through these endpoints.
- Machine routes use explicit schemas (`/openapi.json` for apex, `pay.radhikachain.xyz/openapi.json` for pay resources, `/.well-known/x402` for x402 discovery, `/.well-known/agent.json` for A2A, `/.well-known/mcp.json` for MCP).

## Request flows

### Free control-plane features

```
Agent / SDK / CLI / MCP
        │  HTTPS (JSON)
        ▼
https://radhikachain.xyz/api/*
  ├─ /api/policy/spec, /api/policy/evaluate        → local 5-rule policy firewall
  ├─ /api/dharma-shield/status, /evaluate          → DharmaGate + DharmaShield
  ├─ /api/router/models, /status, /plan            → Jayah economic router (zero-spend planning)
  ├─ /api/telemetry/{btc,xdp}/preview              → sanitized previews
  ├─ /api/onchain/*, /api/defi/*, /api/sovereign/* → read/planning data
  ├─ /.well-known/agent.json, POST /api/a2a        → A2A discovery + JSON-RPC
  └─ /api/signals/public, /api/mpp/catalog         → public telemetry and catalogues
```

### Paid 402 flow (MPP or x402 v2)

```
Client → GET/POST resource ───────────────► 402 + Payment-Required / WWW-Authenticate
         │                                   (decoded by parse402 / inspect402)
         ├─ enforceBudget(parsed, policy)    fail-closed: budget, payTo allowlist, rail
         ├─ dryRun → stop
         └─ signer / Tempo CLI ───────────► retry with Authorization: Payment … or X-PAYMENT
                                            ◄── 200 + Payment-Receipt (base64 JSON)
```

The budget enforcement runs locally in your process before any signer is invoked. The server never chooses the price you accept.

### BTC node telemetry

```
Client ── WSS status ──► btc.radhikachain.xyz/ws
Client ── HTTPS ───────► btc.radhikachain.xyz/health
Client ── HTTPS ───────► radhikachain.xyz/api/telemetry/btc/preview   (sanitized, free)
Client ── 402 ─────────► radhikachain.xyz/api/telemetry/btc           (live feed, 0.01 USD)
```

The node is confirmed **pruned Bitcoin mainnet** (`read_only`, no wallet loaded on `bitcoind`), synced at 100% in latest verification (`blocks == headers`, 980,884+ blocks). The public WS schema never returns wallet data.

### A2A

- Card: `GET https://radhikachain.xyz/.well-known/agent.json` (A2A v0.3 shape, `Radhika Agentic`).
- JSON-RPC: `POST /api/a2a` with `{"jsonrpc":"2.0","id":1,"method":"message/send","params":{"skill":"<id>","input":{...}}}`.
- Free skills: `arc.snapshot`, `policy.evaluate`, `intent.compose`, `htlc.derive_verify`, `jayah.router_plan`, `dharma.shield_evaluate`.
- Paid skills (`mpp.*`) require MPP settlement; unpaid calls receive HTTP 402.

Honest production state (verified 2026-12-26): `RadhikaAgentIntent` is configured on Arc Mainnet `0x976bf3da2d5291880aee55afbccba8e64487bb6e` and `arc.snapshot` returns a completed task with artifact `{ok:true, chainId:5042, immutablesVerified:true, ...}`. `ShivaWonderSettlement`/Safe are still unconfigured in the production Worker (`settlement.configured:false` in `/api/onchain/snapshot` and `settlementSafe.configured:false` in the A2A artifact), with the explicit missing-env message. Report the fields verbatim; do not fabricate settlement state.

## Internal / operator-only plane

These are **not** public endpoints. They are listed so you know the boundary:

| Component | Reachability | Purpose |
|---|---|---|
| `radhika-mcp` remote MCP (`/mcp`) | Internet with operator-issued bearer token | Resource catalogue tools; auth required |
| Jayah open-core runtime | Installed locally (`pip install git+https://github.com/Rachikachain/jayah-public.git`) | Deterministic routing, memory, brake, swarm |
| Tattva-Swarm / tattvaswarm MCP | Operator-provisioned cluster/local tools | Deterministic swarm routing, brake, Ashta evaluation |
| Radhika Live Arena runtime | Operator-provisioned local/cluster runtime; public beta landing/HUD at `arena.radhikachain.xyz` | Deterministic game engine, intents, oracle/registry jobs; no stable public API |
| Ataraxia MCP | Operator-provisioned internal MCP | Tor/evidence/HTLC fail-closed tooling; no public endpoint |
| Ataraxia Lab | Operator-provisioned private Rust workspace + local stdio MCP suite | Assets/tasks, content-addressed graphs, payment-gate receipts, defensive tooling; no public endpoint |
| COM (`Catalogo Orquestado de Mantras`) | Operator-provisioned local IPC/stdio MCP | Defensive tool catalog with explicit approval tokens |

Internal tools require cluster access, local credentials, or operator authorization. Nothing in this repository ships credentials for them, and their internal addresses are intentionally omitted.

## Design principles

1. **Fail-closed** — missing signer, over-budget amount, untrusted `payTo`, unconfigured mainnet contracts, or missing verification inputs produce explicit errors instead of guessing.
2. **No custody** — the SDK/CLI/MCP never store private keys and never auto-pay. A signer is always supplied by the caller.
3. **Honest states** — production responses report configured/unconfigured status instead of fabricating success.
4. **Allowlists over heuristics** — `payTo` defaults to the pinned canonical recipient and rejects spoofed multi-rail challenges.
5. **Open client tooling** — the packages in this repository are independently inspectable TypeScript with a test suite that never spends funds.
