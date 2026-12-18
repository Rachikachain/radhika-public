# @radhikachain/mcp

Stdio MCP server (`radhika-mcp`) exposing live RadhikaChain discovery, dual-rail 402 inspection, free telemetry samples, BTC WSS node status, and fail-closed budget-enforced calls.

## Client configuration (Claude Desktop, Cursor, OpenCode)

```json
{
  "mcpServers": {
    "radhikachain": {
      "command": "npx",
      "args": ["-y", "@radhikachain/mcp"]
    }
  }
}
```

## Tools

- `list_resources` — list free and paid resources across `radhikachain.xyz` and `pay.radhikachain.xyz`
- `inspect_402` — decode live HTTP 402 offers (`x402 v2` + `Tempo MPP`) without spending
- `fetch_free_sample` — read free previews (`/recursos/muestra/*`)
- `get_btc_node_status` — query live Bitcoin mainnet node telemetry via `wss://btc.radhikachain.xyz/ws`
- `check_stack_health` — verify live health across `radhikachain.xyz`, `pay.radhikachain.xyz`, and `btc.radhikachain.xyz`
- `paid_call` — fail-closed paid or dry-run request guarded by `maxSpendUsd` (`RADHIKA_MAX_SPEND_USD` defaults to `0`) and `payTo` allowlists
