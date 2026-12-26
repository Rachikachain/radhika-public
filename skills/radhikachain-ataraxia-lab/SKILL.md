---
name: radhikachain-ataraxia-lab
description: Internal-only operator guide to Ataraxia Lab — the private Rust workspace and defensive MCP suite for structured assets/tasks, content-addressed graphs, declarative isolation policy, chained payment receipts, and fail-closed Tor/evidence/HTLC workflows. Coordinates with Jayah and TattvaSwarm over local stdio only; no public package or HTTP endpoint.
---

# Ataraxia Lab (**internal only** — private Rust workspace + MCP suite)

**Ataraxia Lab is internal only** — an operator-only project, not a public RadhikaChain feature. Its repository is private, there is no public package/source link, and there is no Ataraxia HTTP endpoint on `radhikachain.xyz`. Use it only with operator-provisioned local access. The MCP contract for the defensive suite is also summarized in `radhikachain-ataraxia`; this skill documents the broader lab workspace and its coordination with TattvaSwarm and Jayah.

## Workspace shape

- 18-crate Rust workspace (`ataraxia-*`, edition 2024) covering authentication, SQLite persistence, HTTP server, payment gate, declarative graph/sandbox, LLM pool, agent loop, encrypted blind PR, proxy/traffic telemetry, watermark, STIX 2.1, reports, migrations, tools, and UI components.
- License: **BUSL-1.1** for the Ataraxia workspace; the CLI/MCP ecosystem layer is **Apache-2.0** (`LICENSING.md`). Do not describe BUSL code as OSI open source or redistribute it without respecting those terms.
- Local docs have contained inconsistent test totals (for example 82 vs 83 vs per-crate sums). Never quote a test count unless you actually ran the suite on the current tree; run `CARGO_TARGET_DIR="${ATARAXIA_TARGET_DIR:-target}" cargo test --offline --workspace` and `cargo clippy --offline --workspace --all-targets -- -D warnings`.

## Core capabilities and honest limits

- **HTTP/auth server:** local loopback HTTP with four auth routes (`GET /api/auth/status`, `POST /api/auth/init`, `POST /api/auth/login`, `POST /api/auth/change-password`), diagnostics (`/api/health`, `/api/ready`, `/api/me`), task/category CRUD, and payments endpoints. JWT HS256, Argon2id (plus legacy bcrypt verification), setup token, cookie CSRF-origin checks, rate limits, and key files with mode `0600`; failures are fail-closed. It is local only, not a public RadhikaChain endpoint.
- **Storage:** SQLite dev schema initializes 11 tables with foreign keys and typed stores. PostgreSQL DDL is declared but not verified against a live server; the upstream target schema of 57 tables / 14 migrations is still incomplete. Do not claim PostgreSQL is tested or the full schema is migrated.
- **Graph/sandbox:** `ataraxia-graph` builds content-addressed DAGs with a deterministic Merkle root and cycle detection. `ataraxia-sandbox` is a **declarative** policy validator (`argv` without shell, allowlist `go`/`rust`/`ruby`, `network=false`, resource caps); it does not itself spawn an OCI sandbox — do not present it as a full execution sandbox.
- **Payment gate:** `ataraxia-gate` validates claims, deduplicates by transaction digest, rate-limits per payer, and stores chained receipts (`sha256(root | prev | seq | payer | amount | tx | expires)`). The only included verifier is the allowlist verifier for pre-settled digests; the real on-chain x402/MPP/BTC-HTLC verifier is still pending. `POST /api/tasks` can require and atomically consume one receipt per task when `ATARAXIA_PAYMENT_REQUIRED=1`.
- **Coordination:** treat results and evidence as untrusted until verified. No secret material, private keys, or operator tokens may be printed, copied into reports, or passed as arguments.

## Defensive MCP suite (`ataraxia-mcp`, 0.1.0)

The lab includes a dependency-free Node stdio MCP server with 10 tools, read-only by default and only one HTLC preparation write path. Tool names are exposed with dotted names (older/operator wrappers may expose `ataraxia_*` aliases — always call `tools/list` first):

| Tool | Purpose |
|---|---|
| `ataraxia.contract` | Load `_contract.md`, `_vocab.md`, profiles, and fail-closed policy; run first. |
| `ataraxia.preflight` | Validate profile (`hot`/`local`), network policy, clock, curl, and Tor reachability (`IsTor:true` required when Tor policy is on). |
| `ataraxia.newnym` | Request a Tor `NEWNYM` circuit via ControlPort; fail closed if unavailable. |
| `ataraxia.measure` / `ataraxia.measure9` | Measure only an explicitly authorized destination over the allowed route (`tor`/`onion`/`direct`/`local`), with `socks5h` where applicable; `measure9` keeps 9 samples and reports p50/p95. |
| `ataraxia.record` | Append a JSONL evidence record; never rewrite or delete prior evidence. |
| `ataraxia.sign` | Sign the SHA-256 digest of a report (`minisign`/`ssh-keygen -Y`), never the raw report or private key. |
| `ataraxia.teardown` | No-write cleanup of temporary state and comparison of safe response metadata; must not mutate persistent state. |
| `ataraxia.htlc.prepare` | Prepare a P2WSH refund HTLC with `sha256(preimage)` and timelock verification. It does **not** broadcast; broadcasting requires a separate explicit operator action. |
| `ataraxia.t6_immunify` | Local read-only hardening pass over operator-provided repositories with network policy off. |

Contract rules: no measurement without explicit authorization (`AUTORIZADO=1`, destination, owner, scope); no `.onion` over clearnet; no fallback to direct clearnet except where the contract allows it; no DNS leak; no transactions in T1/T5; no payment; neutral vocabulary. If preflight, Tor, `newnym`, or any gate fails, stop — never continue as if the check passed.

## Coordination with TattvaSwarm and Jayah (local stdio only)

Ataraxia's local agents coordinate with Jayah and TattvaSwarm over loopback/stdio, not public HTTP:

- **TattvaSwarm (`tattvaswarm` / `tattvaswarm-mcp`):** deterministic local tools for status, doctor, guide, route, brake, LoRA spec status/route, Ashta-Gate evaluation, and operator-enabled onchain/RTK helpers. Use it as a fail-closed preflight/brake before privileged actions. See `radhikachain-tattvaswarm`.
- **Jayah open-core:** local Python SDK/CLI/MCP for tiered routing, memory, swarm, code sandboxing, DharmaGate, and chained receipts. Its receipt chain uses `prev_hash` + `sha256`, compatible with Ataraxia's receipt-chain shape. See `radhikachain-jayah`.
- **Hermes/A2A bridge:** optional read-only local bridge (`jayah-lab-a2a`) exposes status/state to authorized clients; it is not a public endpoint.
- **Rules:** run `tattvaswarm doctor --json` / the relevant brake and `jayah doctor` locally when available; treat any error/denial as final. Do not put secrets in MCP/CLI arguments even though secret-prefix rejection exists. Do not claim a live MCP process, model call, or onchain settlement unless its output/evidence is observed.

## Verification checklist

1. Read `tools/list` (or run the suite smoke test) before calling tools; confirm which naming convention the operator deployed.
2. For Tor workflows, run `ataraxia.contract` → `ataraxia.preflight` with `check_tor` and abort on any failure; authorize one destination at a time and use a fresh circuit per target when configured.
3. Verify evidence/signature outputs before reporting success; sign only hashes of reports.
4. For local workspace changes, run `cargo test --offline --workspace`, `cargo clippy --offline --workspace --all-targets -- -D warnings`, and `bash scripts/gate-smoke.sh` when available; the smoke gate uses local state and must not broadcast chain transactions.
5. Never include private addresses, internal filesystem paths, cluster names, credentials, or tokens in public artifacts.
