---
name: radhikachain-policy
description: Inspect and evaluate RadhikaChain's reviewed 5-rule RadhikaAgent local policy firewall — GET /api/policy/spec and POST /api/policy/evaluate (free, deterministic, no signing). Use when a task asks whether an agent operation (signEvmMessage, signEvmTransaction, sendEvmTransaction, approve, ...) is allowed on testnet or mainnet, or needs the policy spec.
---

# RadhikaAgent local policy firewall (5 rules)

Public, free, deterministic, **read-only**. It evaluates a candidate operation and returns a decision; it never signs, sends, or has access to wallets.

- `GET https://radhikachain.xyz/api/policy/spec`
- `POST https://radhikachain.xyz/api/policy/evaluate`

## Spec

Returns `{ ok: true, scope: "account", description, expectedRules: [5 rules], template }`. Rules describe accept/reject criteria for agent operations scoped to the dedicated account `rad-agent`.

## Evaluate

Request fields:

| Field | Type | Notes |
|---|---|---|
| `accountName` | string | Only the dedicated policy account (`rad-agent`) is accepted; others reject |
| `environment` | `'testnet' \| 'mainnet'` | Mainnet requires explicit human confirmation |
| `operation` | string | `signEvmMessage`, `signEvmHash`, `signEvmTypedData`, `signEvmTransaction`, `sendEvmTransaction`, `approve`, `revokeApproval` |
| `message` | string | Message payload for `signEvmMessage` checks (must satisfy `radhika-agent/` namespace and char allowlist) |
| `allowSend` | boolean | Must be explicitly allowed for send operations |
| `humanConfirmed` | boolean | Required for mainnet operations |
| `mainnetEnvFlag` | string | Optional environment flag check |
| `policy` | object | Optional policy JSON to audit alongside evaluation |
| `requiredPolicyId` | string | Optional required policy id |

Response:

```json
{
  "ok": true,
  "evaluatedAt": "2026-12-20T...",
  "decision": {
    "allowed": true,
    "code": "ALLOWED",
    "layer": "Both Layers",
    "reason": "Message satisfies the radhika-agent/ namespace and character allowlist."
  },
  "policyAudit": { "valid": true, "reason": "...", "checkedRules": 5 }
}
```

Denied decisions use `allowed:false` with codes such as `ARC_BLOCKED` and a reason string.

## Verified outcomes (2026-12-20)

- `{accountName:"rad-agent", environment:"testnet", operation:"signEvmMessage", message:"radhika-agent/policy-check:v1"}` → `allowed:true, code:"ALLOWED"`.
- `{accountName:"rad-agent", environment:"mainnet", operation:"signEvmHash"}` (no `humanConfirmed`) → `allowed:false, code:"ARC_BLOCKED"` — "Arc mainnet requires explicit human confirmation before any operation."
- `signEvmTransaction` is rejected by rule 4.

## Usage

```bash
node packages/cli/dist/cli.js policy-spec
node packages/cli/dist/cli.js policy-evaluate \
  --body '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'
```

```ts
import { getPolicySpec, evaluatePolicy } from '@radhikachain/sdk'
const spec = await getPolicySpec()
const res = await evaluatePolicy({
  accountName: 'rad-agent',
  environment: 'mainnet',
  operation: 'signEvmMessage',
  message: 'radhika-agent/policy-check:v1',
  humanConfirmed: true,
})
```

MCP stdio: `get_policy_spec {}`, `evaluate_policy { accountName, environment?, operation?, message?, allowSend?, humanConfirmed?, mainnetEnvFlag?, policy?, requiredPolicyId? }`.

A2A free skill: `policy.evaluate` via `POST /api/a2a` (inside a task artifact `parts[0].data` contains `{ok, decision, policyAudit}`).

## Rules

- Policy evaluation is advisory local guardrail logic, not an on-chain transaction or signature.
- Never claim mainnet operations are approved without `humanConfirmed`; report `ARC_BLOCKED` honestly.
- Do not bypass policy by renaming the account or altering policy JSON; only evaluate.
