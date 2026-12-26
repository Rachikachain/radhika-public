# @radhikachain/mcp

Local stdio MCP server (`radhika-mcp`) for RadhikaChain discovery, dual-rail 402 inspection, free telemetry previews, BTC WSS node status, fail-closed budget-enforced calls, and free control-plane features.

- **Published:** `0.2.0` (15 tools) on npm (verified 2026-12-26)
- **Repository:** `0.2.0` — same release (15 tools)

## Client configuration (Claude Desktop, Cursor, OpenCode)

Published npm `0.2.0` (15 tools):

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

Repository build `0.2.0`:

```json
{
  "mcpServers": {
    "radhikachain-local": {
      "command": "node",
      "args": ["/absolute/path/to/radhika-public/packages/mcp/dist/server.js"]
    }
  }
}
```

## Tools

Discovery / payments / telemetry (introduced in `0.1.1`; included in `0.2.0`):

- `list_resources` — list free and paid resources across `radhikachain.xyz` and `pay.radhikachain.xyz`
- `inspect_402` — decode live HTTP 402 offers (`x402 v2` + `Tempo MPP`) without spending
- `fetch_free_sample` — read free previews (`/recursos/muestra/*`, `/api/telemetry/*/preview`)
- `get_btc_node_status` — query live Bitcoin mainnet node telemetry via `wss://btc.radhikachain.xyz/ws`
- `check_stack_health` — verify health across `radhikachain.xyz`, `pay.radhikachain.xyz`, and `btc.radhikachain.xyz`
- `paid_call` — fail-closed paid or dry-run request guarded by `maxSpendUsd` (defaults to `RADHIKA_MAX_SPEND_USD` or `0`) and `payTo` allowlists

Free control-plane features (`0.2.0`):

- `get_policy_spec` / `evaluate_policy` — 5-rule local policy firewall
- `get_dharma_shield_status` / `evaluate_dharma_shield` — DharmaGate + DharmaShield preflight
- `get_router_models` / `get_router_status` / `plan_router` — Jayah economic router planning
- `get_agent_card` / `invoke_a2a_skill` — A2A discovery and free JSON-RPC skills

Environment: `RADHIKA_MAX_SPEND_USD` (default `0`), `RADHIKA_TEMPO_BIN` (optional Tempo CLI for real MPP payments).

The remote MCP endpoint `https://radhikachain.xyz/mcp` is a separate operator-managed Streamable HTTP server requiring a bearer token. See [`docs/mcp.md`](https://github.com/Rachikachain/radhika-public/blob/main/docs/mcp.md).
