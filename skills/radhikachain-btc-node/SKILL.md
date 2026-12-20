---
name: radhikachain-btc-node
description: Query live Bitcoin mainnet node telemetry from RadhikaChain — WSS JSON-RPC status at wss://btc.radhikachain.xyz/ws, HTTP /health, free /api/telemetry/btc/preview, and SDK/CLI/MCP helpers. Use when a task asks about Bitcoin node sync, block height, pruned node status, peers, mempool, or BTC telemetry.
---

# Bitcoin mainnet node telemetry

RadhikaChain publishes read-only telemetry for a **pruned Bitcoin mainnet node** through a restricted gateway. No wallet RPCs are exposed on bitcoind, and the gateway never signs or broadcasts transactions.

## Interfaces

| Surface | Use |
|---|---|
| `wss://btc.radhikachain.xyz/ws` | JSON-RPC `status` over WebSocket |
| `https://btc.radhikachain.xyz/health` | `{"ok":true,"service":"chain-gateway","version":"0.2.0","chains":["btc","radh"]}` |
| `GET https://radhikachain.xyz/api/telemetry/btc/preview` | Free sanitized sync + oracle preview |
| `GET https://radhikachain.xyz/api/telemetry/btc` | Paid live feed (0.01 USD, HTTP 402) |
| `pay.radhikachain.xyz/recursos/muestra/btc/live` | Free one-item preview |
| `pay.radhikachain.xyz/recursos/btc/live` | Paid feed (0.01 USD) |

## WSS JSON-RPC

Send one request and close cleanly:

```json
{"jsonrpc":"2.0","id":1,"method":"status","params":[]}
```

Result fields (`BtcNodeStatus` in the SDK): `network`, `chain`, `ready`, `read_only`, `initialblockdownload`, `blocks`, `headers`, `verificationprogress`, `bestblockhash`, `peers`, `pruned`, `pruneheight`, `size_on_disk`, `tip_time`, `state_age_seconds`, `mempool{size,bytes,usage,maxmempool,mempoolminfee}`, `zmq{hashblock,rawblock,rawtx}`.

Errors come back as JSON-RPC `error` or an abnormal close. Verified 2026-12-20: Bitcoin mainnet, pruned, `IBD=false`, blocks ≈ headers (980,884+), 10 peers, `read_only:true`.

## SDK

```ts
import { getBtcNodeStatus, checkStackHealth } from '@radhikachain/sdk'

const btc = await getBtcNodeStatus() // defaults to wss://btc.radhikachain.xyz/ws
console.log({
  ready: btc.ready,
  blocks: btc.blocks,
  headers: btc.headers,
  peers: btc.peers,
  pruned: btc.pruned,
  read_only: btc.read_only,
})

const health = await checkStackHealth() // apex + pay + btc http + wss
```

Options: `getBtcNodeStatus(wsUrl?, timeoutMs = 8000)`, `checkStackHealth({ apexUrl?, payUrl?, btcHttpUrl?, btcWsUrl? })`.

## CLI / MCP

```bash
node packages/cli/dist/cli.js btc-status
node packages/cli/dist/cli.js btc-status --ws wss://btc.radhikachain.xyz/ws
node packages/cli/dist/cli.js health
```

MCP stdio tools: `get_btc_node_status { wsUrl? }`, `check_stack_health {}`.

## Rules

- Read-only: do not request wallet methods (`getnewaddress`, `dumpprivkey`, etc.); they are not exposed.
- For live paid feeds use `dryRun`/`inspect402` first (`radhikachain-payments`).
- The BTC **payment rail** is not publicly advertised; no BTC recipient address is published. Never fabricate one.
- The RADH node is a separate chain (seed-stage at height 218,078); `chains:["btc","radh"]` in `/health` does not mean RADH is re-enabled or validating.
