---
name: radhikachain-payments
description: Fail-closed HTTP 402 payments for RadhikaChain — decode MPP Tempo and x402 v2 Base USDC challenges, enforce budgets and payTo allowlists, run dry-runs, and call paid endpoints with the SDK, CLI, or MCP. Use when a task involves 402, MPP, x402, Tempo, USDC, paying for /recursos/* or /api/telemetry/*, budget caps, or payment receipts.
---

# RadhikaChain payments (MPP + x402 v2)

Paid endpoints answer unpaid requests with **HTTP 402** containing `WWW-Authenticate: Payment ...` (MPP, usually Tempo `0.01 OUSD`/`USDC.e`) and/or `Payment-Required` base64 JSON (x402 v2, Base mainnet `eip155:8453` USDC). This repository never auto-pays and tests never spend.

## Safe flow

1. **Decode** (free):
   ```bash
   node packages/cli/dist/cli.js inspect /recursos/signals
   # or SDK: const parsed = await inspect402('https://pay.radhikachain.xyz/recursos/signals')
   ```
2. **Enforce budget locally** — `enforceBudget(parsed, { maxSpendUsd, allowedPayTos?, allowedRails?, preferredRail?, preferredCurrency? })`.
3. **Dry-run** before any real call:
   ```bash
   node packages/cli/dist/cli.js call /recursos/signals --max-spend 0.02 --dry-run
   ```
4. **Only with explicit user approval**, supply a signer callback (`paidFetch`) or configured Tempo CLI (`--tempo-bin` / `RADHIKA_TEMPO_BIN`). Never write a signer that loads keys from repository files or env secrets on the user's behalf unless they explicitly provided it.

## Fail-closed guarantees

- `maxSpendUsd <= 0` or invalid → `BudgetExceededError` (`BUDGET_EXCEEDED`) before any signer.
- Any USD offer with a `payTo` outside the allowlist (default `0xE98Ce1C4d35C801550F36EeDAcd87217A9aa583E`) → `UntrustedPayToError` (`UNTRUSTED_PAY_TO`); the whole challenge is rejected.
- No signer and no `tempoBin` → `MissingSignerError` (`MISSING_SIGNER`).
- Not 402 / bad header / zero offers → `InvalidChallengeError` (`INVALID_402_CHALLENGE`).
- Non-USD rails `prana` (PRANA) and `radha` (RADH, 8 decimals) are decoded into `offers` but **excluded** from budget selection because they have no USD price in the challenge (`isUsdRail`).

## CLI

```bash
radhika call <url-or-path> --max-spend <usd> \
  [--rail auto|tempo|x402|evm] [--method GET|POST] [--body '<json>'] \
  [--dry-run] [--allow-pay-to 0x...] [--tempo-bin <path>]
```

`RADHIKA_MAX_SPEND_USD` fallback defaults to `0`. `radhika inspect`/`parse-402` only decode.

## MCP (local stdio)

- `inspect_402 { target, method?, body? }` — decode only.
- `paid_call { target, maxSpendUsd?, preferredRail?, method?, body?, dryRun? }` — `maxSpendUsd` falls back to `RADHIKA_MAX_SPEND_USD` or `0`. Set `dryRun: true` unless the user approved spending.

## SDK

```ts
import {
  BudgetExceededError,
  enforceBudget,
  inspect402,
  paidFetch,
} from '@radhikachain/sdk'

const parsed = await inspect402('https://pay.radhikachain.xyz/recursos/signals')
const offer = enforceBudget(parsed, { maxSpendUsd: 0.02, preferredRail: 'tempo' })

const dry = await paidFetch('https://pay.radhikachain.xyz/recursos/signals', {
  maxSpendUsd: 0.02,
  preferredRail: 'tempo',
  dryRun: true,
})
// dry.paid === false, dry.selectedOffer.amountUsd === '0.01'
```

`paidFetch` checks budget → calls `signer(offer, parsed, url)` if provided → retries with returned headers → returns `paymentReceipt` decoded from the `Payment-Receipt` header. With `tempoBin` it invokes `tempo request --max-spend <usd> ...`.

## Live facts (verified 2026-12-20)

- `pay.radhikachain.xyz/recursos/signals` 402 offers include Tempo `USDC.e`/`OUSD` `$0.01`, x402 Base USDC `$0.01`, plus non-USD `prana` and `radha`.
- **BTC rail is not publicly advertised** (no published `BTC_RECIPIENT`). Do not invent BTC addresses.
- **RADH rail** is advertised when configured, but the RADH network is seed-stage at block 218,078; treat payment as unavailable until the operator confirms.
- `/api/x402/gate?resource=...` returns an x402 v2 challenge; `/api/router/chat` is a paid (`$0.01`) route.

See `docs/payment-rails.md` for the full offer schema and error table.
