# radhika-public

Public TypeScript monorepo for consuming RadhikaChain dual-rail (`Tempo MPP` + `Base Mainnet x402 v2`) endpoints, free telemetry previews, and live Bitcoin mainnet WebSocket telemetry without storing secrets.

## Packages

- [`@radhikachain/sdk`](https://www.npmjs.com/package/@radhikachain/sdk) — `parse402`, fail-closed `enforceBudget` / `paidFetch`, `discoverCatalog`, `fetchFreeSample`, `getBtcNodeStatus`, `checkStackHealth`
- [`@radhikachain/cli`](https://www.npmjs.com/package/@radhikachain/cli) — `radhika` CLI (`catalog`, `inspect`, `parse-402`, `free`, `btc-status`, `health`, `call --max-spend ...`)
- [`@radhikachain/mcp`](https://www.npmjs.com/package/@radhikachain/mcp) — `radhika-mcp` stdio MCP server exposing `list_resources`, `inspect_402`, `fetch_free_sample`, `get_btc_node_status`, `check_stack_health`, `paid_call`

## Quickstart (published packages)

```bash
# CLI without install (zero secrets required for discovery/free/402/BTC status)
npx -y @radhikachain/cli health
npx -y @radhikachain/cli catalog --free-only
npx -y @radhikachain/cli free /recursos/muestra/signals
npx -y @radhikachain/cli btc-status
```

### MCP client config (Claude Desktop, Cursor, OpenCode)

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

## Live endpoints

- Console & API catalog: `https://radhikachain.xyz` (`/.well-known/api-catalog`, `/.well-known/x402`, `/openapi.json`)
- Paid & free resource proxy: `https://pay.radhikachain.xyz` (`/recursos/*`, `/recursos/muestra/*`)
- Bitcoin mainnet node WebSocket: `wss://btc.radhikachain.xyz/ws`

## Development

```bash
npm install
npm test
```
