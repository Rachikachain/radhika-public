# Payment rails and fail-closed budgets

RadhikaChain paid endpoints answer unpaid requests with **HTTP 402** carrying one or both standard challenges:

- **MPP (Machine Payments Protocol)** — `WWW-Authenticate: Payment ...` segments (`method="tempo"` on Tempo chain `4217`, usually `0.01 OUSD` or `0.01 USDC.e`).
- **x402 v2** — `Payment-Required` base64 JSON header listing `accepts[]` (Base mainnet `eip155:8453`, Circle USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`).

The SDK decodes both into a single normalized list of offers. **This repository never spends funds in tests or examples.**

## Decoded offer shape

`inspect402(target)` and `parse402(response)` return a `Parsed402`:

```ts
{
  url?: string,
  x402Version?: number,              // 2 when x402 v2 is present
  realm?: string,                    // e.g. "radhikachain.xyz"
  offers: NormalizedOffer[],         // every rail, normalized
  x402Accepts: Record<string, unknown>[],
  mppChallenges: Record<string, unknown>[],
  bazaar?: unknown,                  // x402 extensions.bazaar schema, if any
  minAmountUsd?: string,             // smallest USD-denominated offer
  maxAmountUsd?: string,
  currencies: string[],              // unique symbols, e.g. ["USDC","USDC.e","OUSD","PRANA","RADH"]
  networks: string[],
  payTos: string[]                   // USD-rail recipients only
}
```

Each offer has:

```ts
{
  rail: 'tempo' | 'x402' | 'evm' | 'prana' | 'radha',
  method, intent, currency, symbol,
  decimals, amountAtomic,
  amountMicroUsd, amountUsd,          // "0" for non-USD rails
  payTo, network, chainId?,
  challengeId?, realm?, expires?, description?
}
```

### Rails

| Rail | Source | Denomination | Budget eligible |
|---|---|---|---|
| `tempo` | MPP `WWW-Authenticate` with `method=tempo` | USDC.e / OUSD (6 decimals) | Yes |
| `evm` | MPP `WWW-Authenticate` with `method=evm` | USDC on Base | Yes |
| `x402` | `Payment-Required` `accepts[]` | USDC on Base (`eip155:8453`) | Yes |
| `prana` | MPP with `method=prana` | PRANA (integer units, HTLC test rail) | **No** — no USD oracle in the challenge; fail-closed |
| `radha` | MPP with `method=radha` (or `currency=RADH`) | RADH (8 decimals, 1:1 BTC) | **No** — no USD oracle in the challenge; fail-closed |

Non-USD rails are decoded and preserved in `offers`, but `enforceBudget` only selects among USD rails (`isUsdRail`). This prevents an unpriced token offer from being mistaken for a dollar amount.

## Budget enforcement (`enforceBudget`)

```ts
import { enforceBudget, inspect402 } from '@radhikachain/sdk'

const parsed = await inspect402('https://pay.radhikachain.xyz/recursos/signals')
const offer = enforceBudget(parsed, {
  maxSpendUsd: 0.02,             // required; 0 rejects every paid call
  allowedPayTos: undefined,      // defaults to [CANONICAL_PAY_TO]
  allowedRails: undefined,       // defaults to ['tempo','x402','evm']
  preferredRail: 'auto',         // or 'tempo' | 'x402' | 'evm'
  preferredCurrency: undefined,  // e.g. 'OUSD'
})
```

Rules, in order:

1. `maxSpendUsd` must be a positive decimal (`> 0`) — otherwise `BudgetExceededError`.
2. Filter to USD rails you allow; if none exist → `InvalidChallengeError`.
3. **Every** USD candidate's `payTo` must be in the allowlist (`allowedPayTos`, default `0xE98Ce1C4d35C801550F36EeDAcd87217A9aa583E`). A spoofed rail rejects the entire challenge → `UntrustedPayToError`.
4. Prefer `preferredRail` when it has candidates.
5. Pick the cheapest offer (or `preferredCurrency` if given).
6. If the chosen offer exceeds `maxSpendUsd` → `BudgetExceededError`.

Amounts are handled as integers (micro-USD / atomic units), avoiding float rounding.

## Making a request (`paidFetch`)

```ts
import { paidFetch } from '@radhikachain/sdk'

const result = await paidFetch('/recursos/signals', {
  maxSpendUsd: 0.02,
  preferredRail: 'tempo',
  // dryRun: true,                      // decode + guard, never sign
  // signer: async (offer, parsed, url) => ({
  //   Authorization: `Payment ${...}`, // build from your own wallet/tooling
  // }),
  // tempoBin: 'tempo',                 // or RADHIKA_TEMPO_BIN; invokes tempo CLI
})
```

Behavior:

- If the endpoint returns 200 without payment, returns `{ status, paid: false, data }`.
- If it returns 402, probes and enforces the budget **before** looking for a signer.
- `dryRun: true` returns `{ status: 402, paid: false, selectedOffer, data: { dryRun: true, parsed, selectedOffer } }`.
- With `signer`, calls `signer(offer, parsed, url)` and retries the request with the returned headers; `paymentReceipt` is decoded from the `Payment-Receipt` header when present.
- With `tempoBin`, shells out to `tempo request --max-spend <maxSpendUsd> -X <method> [-H content-type: application/json -d <body>] <url>` and parses stdout JSON.
- With neither signer nor Tempo CLI → `MissingSignerError` (no payment attempted).
- Non-402 error status → `TransportError`.

The CLI mirrors this: `radhika call <target> --max-spend <usd> [--rail auto|tempo|x402|evm] [--dry-run] [--method GET|POST] [--body <json>] [--allow-pay-to <0x...>] [--tempo-bin <path>]`. If `--max-spend` is omitted it falls back to `RADHIKA_MAX_SPEND_USD`, defaulting to `0` (rejects all paid calls).

## Errors (fail-closed)

| Error class | `code` | When |
|---|---|---|
| `BudgetExceededError` | `BUDGET_EXCEEDED` | `maxSpendUsd <= 0`, invalid decimal, or selected offer exceeds budget |
| `UntrustedPayToError` | `UNTRUSTED_PAY_TO` | A USD candidate's `payTo` is not allowlisted |
| `MissingSignerError` | `MISSING_SIGNER` | Real payment requested without `signer` or `tempoBin` |
| `InvalidChallengeError` | `INVALID_402_CHALLENGE` | Not HTTP 402, missing headers, bad base64/JSON, zero offers, no eligible rail |
| `TransportError` | `TRANSPORT_ERROR` | Network failure, non-OK HTTP on free/feature endpoints, invalid JSON |

All extend `RadhikaError` with a `.code` string.

## Live verification snapshot (2026-12-20)

`GET https://pay.radhikachain.xyz/recursos/signals` returns HTTP 402 with MPP challenges (Tempo `0.01`), x402 Base USDC `10000` atomic (`$0.01`), and non-USD `prana`/`radha` offers. The general 402 handling was exercised live with `maxSpendUsd: 0`, `0.005`, untrusted `payTo`, and missing signer — all fail closed before any signing. `dryRun` with `maxSpendUsd: 0.02` selected the Tempo `$0.01` offer.

### Notes on specific paid routes

- The **RADH rail** is advertised by the pay proxy when configured; the RADH node itself is a seed/archived chain at height 218,078 while the operator decides on DharmaShield validation and peering. Treat RADH payments as unavailable until the operator announces otherwise.
- The **BTC rail** is not advertised publicly; the operator has not published a BTC treasury recipient. Do not invent one.
- `POST /api/router/chat` is a paid inference route (`$0.01` x402/MPP, or SIWE/API key). Current router status reports `allowPaid:false` and `upstreamBridgeConfigured:false`, with `fallbackToFree:true`. Use the free `POST /api/router/plan` to simulate provider selection.
