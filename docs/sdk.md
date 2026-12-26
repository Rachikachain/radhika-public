# SDK (`@radhikachain/sdk`)

Zero-secret TypeScript SDK for RadhikaChain's free features, dual-rail payment challenges, fail-closed budgets, and BTC telemetry. ESM only; requires Node.js >= 22 (uses built-in `fetch`, `WebSocket`).

- npm published version: `0.2.0` (verified 2026-12-26)
- repository version (`main`): `0.2.0` — same release; includes the free feature helpers documented below

```bash
# published
npm install @radhikachain/sdk

# from this repository (v0.2.0)
npm install && npm run build
```

## Free feature helpers (v0.2.0)

All helpers call `https://radhikachain.xyz` by default. Each accepts an optional `{ apexUrl?, fetchImpl? }` object for testing or self-hosted proxies. Failures throw `TransportError` (with `.status` when available).

### Policy firewall

```ts
import { getPolicySpec, evaluatePolicy } from '@radhikachain/sdk'

const spec = await getPolicySpec()
// spec.expectedRules: PolicyRule[] (5 reviewed rules)

const result = await evaluatePolicy({
  accountName: 'rad-agent',
  environment: 'testnet',            // 'testnet' | 'mainnet'
  operation: 'signEvmMessage',       // see AgentOperation
  message: 'radhika-agent/policy-check:v1',
  // allowSend?, humanConfirmed?, mainnetEnvFlag?, policy?, requiredPolicyId?
})
result.decision // { allowed, code, layer, reason }
```

Types: `PolicyRule`, `PolicySpec`, `AgentOperation`, `PolicyEvaluationInput`, `PolicyDecision`, `PolicyEvaluation`.

### DharmaGate + DharmaShield

```ts
import {
  getDharmaShieldStatus,
  evaluateDharmaShield,
} from '@radhikachain/sdk'

const status = await getDharmaShieldStatus()
// { ok, failClosed, sidecarConfigured, policyMode, detectors{...}, domains[] }

const { evaluation } = await evaluateDharmaShield({
  action: 'network',                 // 'read' | 'execute' | 'network' | 'secret'
  domain: 'general',                 // 'general'|'radhika'|'jyotish'|'axiom'|'shiva'|'dfir'
  targetUrl: 'https://example.com',
  command: 'curl https://example.com',
  networkPolicy: 'balanced',         // 'deny-all' | 'balanced' | 'allow-all'
  // humanApproved?, secretDetected?, rawPayloadExposed?,
  // remainingMicroUsd?, requestsLast60s?, signals?
})
evaluation.allowed          // false
evaluation.gateVerdict      // 'ALLOW' | 'REQUIRE_APPROVAL' | 'DENY'
evaluation.shieldVerdict    // 'NOMINAL' | 'ELEVATED' | 'CRITICAL'
evaluation.failedHardGates  // e.g. ['EGRESS_DENIED_BY_POLICY']
evaluation.commitment       // 64-hex SHA-256
```

Types: `DharmaActionKind`, `DharmaDomain`, `DharmaNetworkPolicy`, `DharmaGateVerdict`, `DharmaShieldVerdict`, `DharmaShieldSignals`, `DharmaEvaluationInput`, `DharmaEvaluationReport`, `DharmaShieldStatus`, `DharmaEvaluationResponse`.

### Jayah router (free planning)

```ts
import { getRouterModels, getRouterStatus, planRouter } from '@radhikachain/sdk'

const models = await getRouterModels()
// { object: 'list', data: [{ id: 'jayah-auto', ... }], domains: [...] }

const status = await getRouterStatus()
// { ok, service, upstreamBridgeConfigured, allowPaid, fallbackToFree, budget, backends[] }

const plan = await planRouter({ prompt: 'Summarize Arc intent policy' })
// { ok, alias, complexity, estimatedTokens, reason, budget, candidates[] }
```

Types: `RouterModel`, `RouterModels`, `RouterBudget`, `RouterBackend`, `RouterStatus`, `RouterChatMessage`, `RouterPlanInput`, `RouterPlanCandidate`, `RouterPlan`.

`POST /api/router/chat` is a paid runtime route and is intentionally not wrapped as a free helper.

### A2A

```ts
import { getAgentCard, invokeA2ASkill } from '@radhikachain/sdk'

const card = await getAgentCard()
// { name: 'Radhika Agentic', version: '0.3.0', skills: [...] }

const res = await invokeA2ASkill('policy.evaluate', {
  accountName: 'rad-agent',
  environment: 'testnet',
  operation: 'signEvmMessage',
  message: 'radhika-agent/policy-check:v1',
})
// res.result.status.state === 'completed'
// res.result.artifacts[0].parts[0].data.decision.allowed === true

const snap = await invokeA2ASkill('arc.snapshot')
// Production (verified 2026-12-26): res.result.status.state === 'completed',
// res.result.artifacts[0].parts[0].data.ok === true, chainId 5042,
// immutablesVerified: true, and settlementSafe.configured === false
```

Paid `mpp.*` skills answer HTTP 402 and raise `TransportError` with `status: 402`; use `paidFetch`/`inspect402` for the payment flow.

Types: `AgentCard`, `AgentCardSkill`, `A2ATaskArtifactPart`, `A2ATaskArtifact`, `A2ATaskResult`, `A2ASkillResponse`.

## Payment, discovery, and telemetry helpers (included since `0.1.1`)

### 402 parsing

- `parse402(response: Response): Parsed402` — requires HTTP 402; decodes `Payment-Required` (x402 v2) and `WWW-Authenticate` (MPP).
- `parse402Headers(headers, url?): Parsed402` — same, from headers directly.
- `inspect402(target, { method?, body?, defaultOrigin?, fetchImpl? }): Promise<Parsed402>` — probes a URL and decodes its 402.
- `decodeBase64Json(raw, label?)`, `symbolForCurrency(currency)`, `atomicToMicroUsd(amountAtomic, decimals)`, `formatMicroUsd(microUsd)`, `isUsdRail(rail)`.
- `resolveEndpointUrl(target, defaultOrigin?)` — resolves paths (`/api/*`, `/.well-known/*`, `/openapi.json`, `/llms.txt` → apex; others → pay) and refuses non-HTTPS remote URLs (localhost/127.0.0.1 allowed).

Types: `RailKind` (`tempo` | `x402` | `evm` | `prana` | `radha`), `UsdRailKind`, `NormalizedOffer`, `Parsed402`.

### Budget + payment

- `enforceBudget(parsed, policy): NormalizedOffer` — fail-closed selection; see [payment-rails.md](payment-rails.md).
- `paidFetch(target, options): Promise<PaidFetchResult>` — probe, enforce, optionally sign or use Tempo CLI.
- `usdToMicroUnits(usd)`.

Types: `BudgetPolicy`, `PaidFetchOptions`, `PaymentHeaderSigner`, `PaidFetchResult`.

### Discovery + telemetry

- `discoverCatalog({ apexUrl?, payUrl?, fetchImpl? })` — merges `/api/mpp/catalog` and `pay.radhikachain.xyz/openapi.json` into `CatalogResource[]`.
- `fetchFreeSample(target, { defaultOrigin?, fetchImpl? })` — fetch free sample/preview; throws on 402/errors.
- `getBtcNodeStatus(wsUrl?, timeoutMs?)` — WSS JSON-RPC `status` → `BtcNodeStatus` (with `wsCleanClose`).
- `checkStackHealth({ apexUrl?, payUrl?, btcHttpUrl?, btcWsUrl? })` — parallel health check across all public origins → `StackHealthReport`.

### Constants

`APEX_URL`, `PAY_URL`, `BTC_WS_URL`, `BTC_HTTP_URL`, `CANONICAL_PAY_TO`, `ASSETS` (`TEMPO_USDCE`, `TEMPO_OUSD`, `BASE_USDC`), `FREE_SAMPLE_PATHS`.

## Errors

| Class | `code` | Extra fields |
|---|---|---|
| `RadhikaError` | base | — |
| `InvalidChallengeError` | `INVALID_402_CHALLENGE` | — |
| `BudgetExceededError` | `BUDGET_EXCEEDED` | `requiredUsd`, `maxSpendUsd` |
| `UntrustedPayToError` | `UNTRUSTED_PAY_TO` | `recipient` |
| `MissingSignerError` | `MISSING_SIGNER` | — |
| `TransportError` | `TRANSPORT_ERROR` | `status?` |

```ts
import { RadhikaError } from '@radhikachain/sdk'

try {
  await paidFetch('/recursos/signals', { maxSpendUsd: 0.005 })
} catch (err) {
  if (err instanceof RadhikaError) console.error(err.code, err.message)
}
```

## Full example

```ts
import { getPolicySpec, evaluatePolicy } from '@radhikachain/sdk'

const spec = await getPolicySpec()
console.log(`Evaluating against ${spec.expectedRules.length} rules (scope: ${spec.scope})`)

const decision = await evaluatePolicy({
  accountName: 'rad-agent',
  environment: 'mainnet',
  operation: 'signEvmMessage',
  message: 'radhika-agent/policy-check:v1',
})
console.log(decision.decision) // denied until humanConfirmed: true
```
