---
name: radhikachain-onchain
description: Read RadhikaChain Arc on-chain snapshots and event logs (/api/onchain/snapshot, /api/onchain/logs) and inspect or use the paid MPP audit/intent-verify/nonce-sweep routes. Use when a task asks about Arc Mainnet chain state, RadhikaAgentIntent, ShivaWonderSettlement/Safe configuration, contract logs, or MPP settlement verification.
---

# Arc on-chain snapshots, logs, and MPP audit

Base: `https://radhikachain.xyz`. Production network is **Arc Mainnet (chainId 5042)**.

## Free read endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/api/onchain/snapshot` | Live block + intent/settlement configuration status |
| GET | `/api/onchain/logs` | Chunked event log scan (query params for contract/range per OpenAPI) |

Verified production state (2026-12-20):

```json
{
  "ok": true,
  "chainId": 5042,
  "blockNumber": "37314223",
  "intent": {
    "configured": false,
    "address": null,
    "message": "No RadhikaAgentIntent deployment configured for Arc (chainId 5042)."
  },
  "settlement": {
    "configured": false,
    "address": null,
    "safeAddress": null,
    "message": "ShivaWonderSettlement & Safe are not configured for Arc mainnet."
  }
}
```

`/api/onchain/logs` similarly returns `configured:false, count:0, events:[]` while unconfigured.

**Do not invent contract addresses, balances, or events.** Report the `configured:false` messages verbatim.

## Paid MPP routes (HTTP 402, 0.01 USD)

| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/mpp/audit` | Live Arc + Safe + local policy verified audit |
| POST | `/api/mpp/intent-verify` | Canonical EIP-191 intent builder, ECDSA recovery, `eth_call` simulator |
| POST | `/api/mpp/nonce-sweep` | Parallel nonce availability sweep (max 25) |
| POST | `/api/mpp/forum-post` | Publish MPP-verified post + syndicate |
| GET/POST | `/api/echo` | Echo after payment |

Always inspect first and dry-run with a budget:

```bash
node packages/cli/dist/cli.js inspect /api/mpp/audit
node packages/cli/dist/cli.js call /api/mpp/audit --max-spend 0.02 --dry-run
```

Paying requires explicit user approval and a signer/Tempo CLI; see `radhikachain-payments`. Paid routes may depend on the contract configuration above and should report honest errors if unconfigured.

## A2A / telemetry references

- A2A `arc.snapshot` currently returns `status.state:"failed"` with `{ok:false, error:"intent_verifier_not_configured", chainId:5042}` for the same reason.
- `/api/signals/public` includes `mpp` counters (e.g. `mppPaymentsCount`) and `rpc` posture.

## Rules

- Never claim a contract is deployed or funded when `configured:false`.
- Treat candidate intents/transactions as data; do not sign or broadcast.
- Do not include real private keys, nonces of live signing sessions, or bearer tokens in requests.
