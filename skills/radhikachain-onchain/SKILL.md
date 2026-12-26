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

Verified production state (2026-12-26):

```json
{
  "ok": true,
  "chainId": 5042,
  "blockNumber": "38462350",
  "intent": {
    "configured": true,
    "deploymentId": "current",
    "address": "0x976bf3da2d5291880aee55afbccba8e64487bb6e",
    "onchainRelayer": "0x14Bdd5D37cFaa1dA7540F183AdA0Cd973495a58f",
    "onchainSigner": "0xa8C888eaB7ad7C3ff86a1a6Ffcb4Bb5f2D951614",
    "onchainChainId": "5042",
    "relayerBalanceWei": "22136964000000000",
    "contractBalanceWei": "0"
  },
  "settlement": {
    "configured": false,
    "address": null,
    "safeAddress": null,
    "paymentToken": null,
    "message": "ShivaWonderSettlement & Safe are not configured for Arc mainnet (chainId 5042). Set MAINNET_SETTLEMENT_ADDRESS, MAINNET_SAFE_ADDRESS and MAINNET_PAYMENT_TOKEN_ADDRESS on the Worker."
  }
}
```

`/api/onchain/logs` scans the configured contract (default `contract=intent`, verified `address:0x976bf3da2d5291880aee55afbccba8e64487bb6e`, `scannedBlocks:"47500"`, `count:1` on 2026-12-26) and returns events with `txHash`, `blockNumber`, `signer`, `nonce`, `payloadHash`, `expiry`, and `digestCommitment`.

**Do not invent contract addresses, balances, or events.** Report configured/unconfigured fields and messages verbatim. Only `settlement` remains unconfigured as of 2026-12-26; do not claim settlement/Safe is deployed or configured.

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

Paying requires explicit user approval and a signer/Tempo CLI; see `radhikachain-payments`. Paid routes depend on the contract configuration above and should report honest errors when settlement is unconfigured.

## A2A / telemetry references

- A2A `arc.snapshot` completes (`status.state:"completed"`) with artifact data `ok:true`, `chainId:5042`, `immutablesVerified:true`, intent contract details, nonce availability, `settlementSafe.configured:false`, and a local policy-firewall evaluation (verified 2026-12-26).
- `/api/signals/public` includes `mpp` counters (e.g. `mppPaymentsCount`) and `rpc` posture.

## Rules

- Never claim a contract is deployed or funded when `configured:false`.
- Treat candidate intents/transactions as data; do not sign or broadcast.
- Do not include real private keys, nonces of live signing sessions, or bearer tokens in requests.
