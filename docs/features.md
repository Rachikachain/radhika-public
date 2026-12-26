# Verified public feature catalogue

Everything below was checked live against production on **2026-12-20**; Arc Mainnet on-chain/A2A/snapshot state was re-verified **2026-12-26**. Unless marked paid/auth, requests are free and unauthenticated.

- Apex base URL: `https://radhikachain.xyz`
- Pay base URL: `https://pay.radhikachain.xyz`
- BTC base: `https://btc.radhikachain.xyz` and `wss://btc.radhikachain.xyz/ws`
- Machine schema: `https://radhikachain.xyz/openapi.json`, `https://pay.radhikachain.xyz/openapi.json`

## 1. Policy firewall (local, deterministic)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/policy/spec` | 5-rule reviewed RadhikaAgent policy (`scope`, `description`, `expectedRules[5]`, `template`). `scope: "account"`. |
| POST | `/api/policy/evaluate` | Evaluates a candidate operation. Free, deterministic, never signs. |

`evaluate` input fields: `accountName` (`rad-agent`), `environment` (`testnet` \| `mainnet`), `operation` (`signEvmMessage` \| `signEvmHash` \| `signEvmTypedData` \| `signEvmTransaction` \| `sendEvmTransaction` \| `approve` \| `revokeApproval`), `message`, `allowSend`, `humanConfirmed`, `mainnetEnvFlag`, `policy`, `requiredPolicyId`.

Response: `{ ok, evaluatedAt, decision: { allowed, code, layer, reason }, policyAudit }`.

Verified outcomes:

- `testnet` + `signEvmMessage` + `radhika-agent/policy-check:v1` → `allowed:true, code:"ALLOWED"`.
- `mainnet` without `humanConfirmed` → `allowed:false, code:"ARC_BLOCKED"` ("Arc mainnet requires explicit human confirmation before any operation.").
- `signEvmTransaction` is rejected by rule 4.

## 2. DharmaGate + DharmaShield

| Method | Path | Notes |
|---|---|---|
| GET | `/api/dharma-shield/status` | Policy posture, domains, hard gates, detector ports. |
| POST | `/api/dharma-shield/evaluate` | Evaluates sandbox actions, commands, URLs, secrets, XDP signals. |

Status (verified): `ok:true`, `failClosed:true`, `sidecarConfigured:false`, `policyMode:"xdp-payload-blind+t1-rego-parity"`, `domains:[general,radhika,jyotish,axiom,shiva,dfir]`, 13 hard gates (e.g. `SECRET_EXFIL_PATTERN`, `SSRF_IMDS_METADATA`, `XDP_C2_PORT_MATCH`, `EXFIL_EGRESS_CAP`), C2 ports `[4444,1337,6667,9001,31337,8081]`, Java4Shell ports `[8080,8000,8888,7001,9090]`, `java4ShellMinBytes:512`.

Evaluate input: `action` (`read`\|`execute`\|`network`\|`secret`), `domain`, `method`, `path`, `command`, `targetUrl`, `networkPolicy` (`deny-all`\|`balanced`\|`allow-all`), `humanApproved`, `secretDetected`, `rawPayloadExposed`, `remainingMicroUsd`, `requestsLast60s`, `signals`.

Response: `{ ok, evaluation: { allowed, action, domain, gateVerdict, shieldVerdict, shieldPassed, shieldRisk, reasons[], failedHardGates[], commitment (SHA-256 hex), evaluatedAt, sidecarUsed, ... } }`.

Verified example: `{action:"network", domain:"general", targetUrl:"https://example.com", command:"curl https://example.com"}` → `allowed:false`, `gateVerdict:"DENY"`, `shieldVerdict:"CRITICAL"`, `failedHardGates:["EGRESS_DENIED_BY_POLICY"]`, 64-hex `commitment`.

## 3. Jayah economic router

| Method | Path | Price | Notes |
|---|---|---|---|
| GET | `/api/router/models` | free | `jayah-auto`, `jayah-free`, `jayah-spot`, `jayah-heavy`; domains `radhika`, `jyotish`, `axiom`, `shiva`. |
| GET | `/api/router/status` | free | Sanitized topology: `service:"jayah-economic-router"`, `allowPaid:false`, `fallbackToFree:true`, `budget:{maxUsdPerCall:0.1,dailyCapUsd:2}`, backends with tier/model/host/health/EWMA. |
| POST | `/api/router/plan` | free | Zero-spend deterministic routing plan. Input: `prompt` and/or `messages`, `model`, `domain`, `max_tokens`, `maxUsd`, `allowPaid`, `fallbackToFree`, `strictPaid`, simulation flags. Returns `alias`, `complexity`, `estimatedTokens`, `reason`, `candidates[]`, `budget`. |
| POST | `/api/router/chat` | **0.01 USD** (x402/MPP) or SIWE/API key | Runtime LLM inference. Not exercised by this repo's tests. Current status: `allowPaid:false`, `upstreamBridgeConfigured:false`, `fallbackToFree:true`; paid requests return 402 first. |

Free plan verified: `{prompt:"Summarize Arc intent policy"}` → `alias:"jayah-auto"`, `complexity:"light"`, candidates from free-tier backends.

## 4. A2A (Agent-to-Agent)

| Method | Path | Notes |
|---|---|---|
| GET | `/.well-known/agent.json` | Agent Card v0.3.0: `name:"Radhika Agentic"`, skills list, endpoints. |
| POST | `/api/a2a` | JSON-RPC 2.0 `message/send` with `params:{skill, input}`. |

Free skills: `arc.snapshot`, `policy.evaluate`, `intent.compose`, `htlc.derive_verify`, `jayah.router_plan`, `dharma.shield_evaluate`.

Paid skills (`mpp.audit`, `mpp.intent_verify`, `mpp.nonce_sweep`, `mpp.xdp_btc_telemetry`) require MPP payment; unpaid requests return HTTP 402.

Honest state (verified 2026-12-26): `arc.snapshot` completes with artifact data `ok:true`, `chainId:5042`, `immutablesVerified:true`, and the configured `RadhikaAgentIntent` address, while `settlementSafe.configured` is `false` because the Worker has no settlement/Safe env configured. `policy.evaluate` works and returns `decision` + `policyAudit`.

## 5. Telemetry, signals, BTC node

| Method | Path | Price | Notes |
|---|---|---|---|
| GET | `https://btc.radhikachain.xyz/health` | free | `{"ok":true,"service":"chain-gateway","version":"0.2.0","chains":["btc","radh"]}` |
| WSS | `wss://btc.radhikachain.xyz/ws` | free | JSON-RPC `{"jsonrpc":"2.0","id":1,"method":"status","params":[]}` |
| GET | `/api/telemetry/btc/preview` | free | Sanitized BTC node + oracle preview (pruned mainnet, blocks/headers, WSS endpoint). |
| GET | `/api/telemetry/btc` | **0.01 USD** | Paid live BTC node/gateway/oracle feed |
| GET | `/api/telemetry/xdp/preview` | free | One-region sanitized XDP/eBPF preview (`nodesTotal:5`, `sensorsUp:5`, rates, region sample). |
| GET | `/api/telemetry/xdp` | **0.01 USD** | Paid 5-region XDP rates, JA3/JA3S fingerprints, DharmaShield assessment |
| GET | `/api/signals/public` | free | Unified sanitized public signals: client funnel, cluster/sensors, BTC, MPP counters, services, DeFi snapshot. |
| GET | `/api/mpp/catalog` | free | Unified catalogue of paid/free MPP & x402 endpoints with per-rail status. |

BTC node status fields (SDK `BtcNodeStatus`): `network`, `chain`, `ready`, `read_only`, `initialblockdownload`, `blocks`, `headers`, `verificationprogress`, `bestblockhash`, `peers`, `pruned`, `pruneheight`, `size_on_disk`, `tip_time`, `state_age_seconds`, `mempool{...}`, `zmq{...}`, plus `wsCleanClose`.

## 6. DeFi reads and planning (Base mainnet, read-only)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/defi/venues?protocol=` | Catalog of whitelisted venues/protocols (Samsara, Tesseract DCV). |
| GET | `/api/defi/products` | Live Morpho Blue borrow markets + oracle prices (`network:"base"`, `protocol:"morpho_blue"`, snapshot totals, `markets[]`). |
| GET | `/api/defi/positions?account=0x...` | Morpho Blue positions and EIP-7702 delegation status for an address. |
| GET | `/api/defi/sniper/scan?priceShockMultiplier=` | Liquidation watchlist stress evaluator. |
| POST | `/api/defi/plan` | Builds atomic ERC-4337 / EIP-7702 Morpho borrow `open`/`adjust`/`close` calldata plan. Input: `action`, `borrowProductId`, `account`, `receiver`, amounts (human decimal strings), optional fee fields. **Planning only — never sends transactions.** |
| POST | `/api/defi/rpc` | Read-only Base JSON-RPC proxy; writes rejected, upstream URL redacted in responses. |

## 7. On-chain snapshots, logs, MPP audit

| Method | Path | Price | Notes |
|---|---|---|---|
| GET | `/api/onchain/snapshot` | free | Arc snapshot; production verified 2026-12-26: `chainId:5042`, `intent.configured:true` (`0x976bf3da2d5291880aee55afbccba8e64487bb6e`), `settlement.configured:false` with explicit missing-env message. |
| GET | `/api/onchain/logs` | free | Chunked event log scan; verified 2026-12-26 for `contract=intent` (`scannedBlocks:47500`, `count:1`, events include signer/payloadHash). |
| GET/POST | `/api/mpp/audit` | **0.01 USD** | Live Arc + Safe + local policy audit. |
| POST | `/api/mpp/intent-verify` | **0.01 USD** | Canonical EIP-191 intent builder, ECDSA recovery, `eth_call` simulator. |
| POST | `/api/mpp/nonce-sweep` | **0.01 USD** | Parallel nonce availability sweep (up to 25). |
| POST | `/api/mpp/forum-post` | **0.01 USD** | Publish MPP-verified post to forum and syndicate. |
| POST/GET | `/api/echo` | **0.01 USD** | Echo after MPP payment. |

## 8. Sovereign migration + provenance

| Method | Path | Price | Notes |
|---|---|---|---|
| GET | `/api/sovereign/migration` | free | Migration spec v1: Argon2id parameters (`m=65536 KiB, t=3, p=4`), domain hierarchy, phases, security matrix, checklist. |
| POST | `/api/sovereign/provenance` | free | Deterministic UTXO provenance commitment. Input: `txid` (32-byte hex), `vout` (u32), `satoshis` (uint64 number/string), `scriptPubKey` (hex), `network`, optional `domain` (`mantra-provenance-v1` default, `radhika-provenance-v1`, `samsara-utxo-shard-v1`), optional `keyHex` for keyed digest. |

Response: `{ ok:true, version:"radhika-utxo-provenance/v1", domain, network, outpoint, preimage, commitmentHex, fingerprint128Hex, keyDerivation, ... }`.

## 9. Resource proxy feeds (`pay.radhikachain.xyz`)

Free samples (HTTP 200, `sample:true`, one-item preview):

- `/recursos/muestra/signals`, `/recursos/muestra/amenazas/vivas`, `/recursos/muestra/attacks/pending`, `/recursos/muestra/attacks/confirmed`, `/recursos/muestra/mempool`, `/recursos/muestra/chain/health`, `/recursos/muestra/xdp/live`, `/recursos/muestra/btc/live`.

Paid feeds (HTTP 402, **$0.01** each): `/recursos/signals`, `/recursos/amenazas/vivas`, `/recursos/attacks/pending`, `/recursos/attacks/confirmed`, `/recursos/mempool`, `/recursos/chain/health`, `/recursos/xdp/live`, `/recursos/btc/live`.

Bundles and subscriptions: `/recursos/paquete/defensa` ($0.05), `/recursos/paquete/mercado` ($0.05), `/recursos/suscripcion/dia` ($10), `/recursos/suscripcion/semana` ($50), `/recursos/suscripcion/mes` ($175), `/recursos/suscripcion/anual` ($1750; includes 5 PRANA bonus once per wallet).

## 10. Discovery and auxiliary routes

| Path | Notes |
|---|---|
| `/openapi.json`, `/.well-known/x402`, `/.well-known/agent.json`, `/.well-known/mcp.json`, `/.well-known/api-catalog` | Machine discovery documents |
| `/llms.txt`, `/llms-full.txt` | Agent runbooks |
| `/api/status` | Payment/auth/analytics/RPC configuration summary (sanitized) |
| `/api/client/handshake` (POST) | Free first-client handshake returning a cryptographic receipt |
| `/api/client/status`, `/api/discovery/registries` | Client funnel and registry directory |
| `/api/forum/posts` (GET/POST) | Public forum threads; POST may require auth |
| `/api/x402/gate?resource=...` | Secondary x402 v2 gate; returns HTTP 402 |
| `/api/auth/nonce`, `/api/auth/verify`, `/api/auth/session`, `/api/auth/logout` | SIWE session flow |
| `/api/workspace/overview`, `/api/sbx` | Authenticated per-user workspace/sandbox endpoints |

## 11. Internal / not public

These features are **not** exposed at a public HTTP endpoint. Do not link them as if they were:

- **Jayah open-core runtime** — Python SDK/CLI/MCP installed from the public repo [`Rachikachain/jayah-public`](https://github.com/Rachikachain/jayah-public).
- **Tattva-Swarm** — open repos [`deliciosoradha/tattvaswarm`](https://github.com/deliciosoradha/tattvaswarm) and [`tattvaswarm-radhika`](https://github.com/deliciosoradha/tattvaswarm-radhika); internal operator deployments expose `tattvaswarm_*` MCP tools only to provisioned clients.
- **Radhika Live Arena** — internal operator runtime and private codebase; only a public beta landing/HUD is reachable at `https://arena.radhikachain.xyz` (no stable public API). See `radhikachain-live-arena`.
- **Ataraxia** — internal operator service + MCP only; no public endpoint. Requires operator access.
- **Ataraxia Lab** — private Rust workspace + local stdio MCP suite; no public endpoint or package. See `radhikachain-ataraxia-lab`.
- **COM (Catalogo Orquestado de Mantras)** — private repository; local IPC/stdio MCP only, with per-tool approval tokens. Not a public package or endpoint.

## 12. Honest production state (as of 2026-12-26)

- Arc production network is **Mainnet (5042)**. `RadhikaAgentIntent` (`0x976bf3da2d5291880aee55afbccba8e64487bb6e`) is configured; `/api/onchain/snapshot`, `/api/onchain/logs`, and A2A `arc.snapshot` return live on-chain data. `ShivaWonderSettlement`/Safe remain **not configured** in the Worker (`settlement.configured:false`), reported explicitly.
- Router LLM upstream bridge is not configured; `plan` works locally, `chat` is gated by payment/SIWE/API key and will not infer until configured.
- The RADH node remains at seed-stage height **218,078**; validation/re-start is gated on DharmaShield, not on external PoW.
- The BTC payment rail is not publicly advertised (no published `BTC_RECIPIENT`); the BTC node is healthy pruned mainnet.
- The remote MCP `/mcp` requires an operator-issued bearer token.
