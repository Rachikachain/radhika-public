# MCP servers

There are **two distinct MCP surfaces**:

| Surface | Transport | Auth | Tool set |
|---|---|---|---|
| `@radhikachain/mcp` (`radhika-mcp`) | Local **stdio** | none (runs on your machine) | 15 tools in published npm `0.2.0` (and repo `0.2.0`); legacy `0.1.1` had 6 |
| `https://radhikachain.xyz/mcp` | **Streamable HTTP** (operator-managed `radhika-mcp-server`) | **Bearer token** issued by the operator | Spanish-named catalogue tools, e.g. `listar_recursos`, `listar_categorias`, `buscar_recursos`, `ver_esquema`, `obtener_muestra`, `comprar_recurso`, `saldo_agente` |

The remote server is documented in the public repo [`Rachikachain/radhika-mcp-server`](https://github.com/Rachikachain/radhika-mcp-server). Tool availability is operator-controlled; the remote server's paid tools require the operator's payment configuration.

## Local stdio MCP (`@radhikachain/mcp`)

### Client configuration (Claude Desktop, Cursor, OpenCode, ...)

Published npm `0.2.0` (15 tools; verified 2026-12-26):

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
      "args": ["/absolute/path/to/radhika-public/packages/mcp/dist/server.js"],
      "env": {
        "RADHIKA_MAX_SPEND_USD": "0",
        "RADHIKA_TEMPO_BIN": ""
      }
    }
  }
}
```

Environment variables:

| Variable | Meaning | Default |
|---|---|---|
| `RADHIKA_MAX_SPEND_USD` | Fallback cap for `paid_call` when the caller omits `maxSpendUsd` | `0` (fail-closed) |
| `RADHIKA_TEMPO_BIN` | Tempo CLI binary used for real MPP payments | unset |

Tool errors are returned as MCP error results with JSON `{"ok":false,"error":"<CODE>","message":"..."}`; success results are pretty-printed JSON in a text content block.

### Tools

All 15 tools below ship in published `0.2.0`. The "Since" column records when each tool was introduced (`0.1.1` for the six base tools, `0.2.0` for the nine free-feature tools).

| Tool | Since | Arguments | Description |
|---|---|---|---|
| `list_resources` | 0.1.1 | `origin?` (`all`\|`apex`\|`pay`), `freeOnly?` | Free + paid resource catalogue |
| `inspect_402` | 0.1.1 | `target`, `method?`, `body?` | Decode a 402 challenge without spending |
| `fetch_free_sample` | 0.1.1 | `target?` (default `/recursos/muestra/signals`) | Fetch free sample/preview |
| `get_btc_node_status` | 0.1.1 | `wsUrl?` | Live BTC mainnet WSS telemetry |
| `check_stack_health` | 0.1.1 | — | Health across apex, pay, BTC HTTP/WSS |
| `paid_call` | 0.1.1 | `target`, `maxSpendUsd?`, `preferredRail?`, `method?`, `body?`, `dryRun?` | Fail-closed paid or dry-run call |
| `get_policy_spec` | 0.2.0 | — | 5-rule policy spec |
| `evaluate_policy` | 0.2.0 | `accountName`, `environment?`, `operation?`, `message?`, `allowSend?`, `humanConfirmed?`, `mainnetEnvFlag?`, `policy?`, `requiredPolicyId?` | Deterministic policy evaluation |
| `get_dharma_shield_status` | 0.2.0 | — | DharmaGate/DharmaShield posture |
| `evaluate_dharma_shield` | 0.2.0 | `input` (object: `action`, `domain`, `command`, `targetUrl`, `networkPolicy`, `humanApproved`, `secretDetected`, `rawPayloadExposed`, `signals`, ...) | Deterministic verdict + SHA-256 commitment |
| `get_router_models` | 0.2.0 | — | Jayah aliases + domains |
| `get_router_status` | 0.2.0 | — | Sanitized router topology + BudgetGuard |
| `plan_router` | 0.2.0 | `prompt?`, `model?`, `domain?`, `maxUsd?`, `allowPaid?`, `simulateAllConfigured?` | Zero-spend routing plan |
| `get_agent_card` | 0.2.0 | — | A2A Agent Card (`Radhika Agentic` v0.3.0) |
| `invoke_a2a_skill` | 0.2.0 | `skill`, `input?` | Invoke a free A2A skill (paid `mpp.*` returns HTTP 402 error) |

Example tool calls (as a client would send):

```json
{ "name": "evaluate_policy", "arguments": {
  "accountName": "rad-agent",
  "environment": "testnet",
  "operation": "signEvmMessage",
  "message": "radhika-agent/policy-check:v1"
}}
```

```json
{ "name": "plan_router", "arguments": { "prompt": "Summarize Arc intent policy" } }
```

```json
{ "name": "invoke_a2a_skill", "arguments": { "skill": "arc.snapshot", "input": {} } }
```

## Remote MCP (`https://radhikachain.xyz/mcp`)

- Discovery card: `https://radhikachain.xyz/.well-known/mcp.json` (`mcpEndpoint`, `mcpTransport: "streamable-http"`, `mcpAuth: "bearer"`).
- Auth: `Authorization: Bearer <operator-issued-token>` (minimum 16 characters, managed by the operator). Tokens are never committed to this repository.
- Client config shape (replace the placeholder with your own token from your own secret store):

```json
{
  "mcpServers": {
    "radhikachain-remote": {
      "type": "http",
      "url": "https://radhikachain.xyz/mcp",
      "headers": {
        "Authorization": "Bearer ${RADHIKA_MCP_TOKEN}"
      }
    }
  }
}
```

- The remote server exposes paid-resource purchasing tools (for example `comprar_recurso`) that operate on the operator's payment configuration. This repository's SDK/CLI tests do not call it and never spend funds.

## Which should I use?

- **Local development, offline, or zero-trust agents:** `@radhikachain/mcp` stdio. It talks directly to public HTTPS/WSS endpoints; no token needed.
- **Catalogue/buying operations managed by the operator:** remote `https://radhikachain.xyz/mcp` with a bearer token.
