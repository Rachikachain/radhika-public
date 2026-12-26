# @radhikachain/sdk

Zero-secret TypeScript SDK for RadhikaChain's free control-plane features, dual-rail (`Tempo MPP` + `x402 v2`) paid endpoints, fail-closed budgets, and live Bitcoin mainnet WebSocket telemetry.

- **Published:** `0.2.0` on npm (verified 2026-12-26)
- **Repository:** `0.2.0` — same release; includes the free feature helpers below

```bash
npm install @radhikachain/sdk
```

## Features

### Free feature helpers (0.2.0)

- `getPolicySpec()` / `evaluatePolicy(input)` — 5-rule local policy firewall
- `getDharmaShieldStatus()` / `evaluateDharmaShield(input)` — DharmaGate + DharmaShield preflight with SHA-256 commitment
- `getRouterModels()` / `getRouterStatus()` / `planRouter(input)` — Jayah economic router (zero-spend planning)
- `getAgentCard()` / `invokeA2ASkill(skill, input)` — A2A Agent Card and free JSON-RPC skills

### Payment + telemetry (introduced in 0.1.1; included in 0.2.0)

- `parse402(response)` / `parse402Headers(headers)` / `inspect402(target)` — decode MPP and x402 v2 offers
- `enforceBudget(parsed402, { maxSpendUsd, allowedPayTos, allowedRails, preferredRail, preferredCurrency })` — fail-closed (rejects spoofed `payTo`, excludes non-USD rails `prana`/`radha`)
- `paidFetch(target, options)` — probe, enforce budget, optional signer or Tempo CLI, dry-run
- `discoverCatalog()` / `fetchFreeSample(target)`
- `getBtcNodeStatus(wsUrl?)` / `checkStackHealth()`

## Example

```ts
import { evaluatePolicy, paidFetch } from '@radhikachain/sdk'

const res = await evaluatePolicy({
  accountName: 'rad-agent',
  environment: 'testnet',
  operation: 'signEvmMessage',
  message: 'radhika-agent/policy-check:v1',
})
console.log(res.decision) // { allowed: true, code: 'ALLOWED', ... }

const dry = await paidFetch('/recursos/signals', {
  maxSpendUsd: 0.02,
  preferredRail: 'tempo',
  dryRun: true,
})
console.log(dry.selectedOffer) // never signs, never spends
```

Errors: `BudgetExceededError` (`BUDGET_EXCEEDED`), `UntrustedPayToError` (`UNTRUSTED_PAY_TO`), `MissingSignerError` (`MISSING_SIGNER`), `InvalidChallengeError` (`INVALID_402_CHALLENGE`), `TransportError` (`TRANSPORT_ERROR`). All extend `RadhikaError`.

Full docs: [`docs/sdk.md`](https://github.com/Rachikachain/radhika-public/blob/main/docs/sdk.md) · [`docs/payment-rails.md`](https://github.com/Rachikachain/radhika-public/blob/main/docs/payment-rails.md)
