# Security model

RadhikaChain's public tooling is designed to be safe to give to autonomous agents. This document states the guarantees and the limits.

## No custody, no stored keys

- The SDK, CLI, and MCP server in this repository **never** generate, store, or read private keys or wallet files.
- `paidFetch` only signs through a `signer` callback **you** provide, or shells out to a Tempo CLI **you** configure. Without one it fails with `MISSING_SIGNER`.
- Tests and examples never spend funds. Payment tests assert that over-budget, untrusted-recipient, and missing-signer paths fail closed.
- The operator's own wallets and node credentials are out of scope for this repository.

## Fail-closed payment guards

1. `maxSpendUsd` defaults to `0` unless explicitly supplied (in CLI/MCP via `--max-spend` / `RADHIKA_MAX_SPEND_USD`); `0` rejects every paid call.
2. `enforceBudget` checks **all** USD offers' `payTo` against an allowlist (default: the pinned canonical recipient `0xE98Ce1C4d35C801550F36EeDAcd87217A9aa583E`). A challenge containing a spoofed recipient is rejected in full.
3. Non-USD rails (`prana`, `radha`) are decoded but excluded from budget selection because they carry no USD price in the challenge.
4. `paidFetch` enforces the budget before invoking any signer.
5. Non-HTTPS remote URLs are rejected (loopback `localhost`/`127.0.0.1` allowed for local testing).
6. Errors carry stable codes: `BUDGET_EXCEEDED`, `UNTRUSTED_PAY_TO`, `MISSING_SIGNER`, `INVALID_402_CHALLENGE`, `TRANSPORT_ERROR`.

## Public endpoints expose no secrets

- Public discovery documents (`/openapi.json`, `/.well-known/*`, `/api/mpp/catalog`, `/api/status`) are sanitized: RPC URLs are redacted, secret names/values are never returned, and router backend status exposes only tier/model/host/health/cost telemetry.
- The SDK's `getBtcNodeStatus` uses the public read-only WSS schema; no wallet RPCs are exposed.
- Internal components (Ataraxia, COM, cluster MCP servers, remote `/mcp`) require operator-issued access. Their addresses and tokens are not published here.

## Validation rule (RADH)

Only **DharmaShield** can validate RADH blocks. No external party can validate blocks by supplying PoW or compute. Nothing in this repository mines, validates, or restarts chain nodes.

## Reporting and disclosure

- Do not paste secrets, private keys, wallet files, or bearer tokens into issues, discussions, or pull requests.
- For suspected vulnerabilities in the public endpoints, open a private security advisory on the GitHub repository or contact the operator through the channels listed at <https://radhikachain.xyz>.
- Do not test payment bypasses with real funds. Use `--dry-run`/`dryRun: true` and report the decoded challenge shape instead.

## Verification status

Docs and helpers were verified against production on 2026-12-20:

- Live free endpoints: policy spec/evaluate, DharmaShield status/evaluate, router models/status/plan, agent card, A2A free skills, telemetry previews, signals, on-chain snapshot/logs, DeFi venues/products, sovereign migration, pay samples.
- Live 402 challenge decoding on `pay.radhikachain.xyz` and apex routes; fail-closed budget tests passed.
- Known unconfigured states are documented honestly in [features.md](features.md) §12 rather than hidden.
