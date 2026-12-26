# Quickstart

Get from zero to verified data in under a minute. Nothing here requires an API key, a wallet, or a payment.

> All examples were verified live against production on **2026-12-20**; published npm `0.2.0` packages were installed and smoke-tested on **2026-12-26**. Free endpoints may evolve; paid routes always return HTTP 402 until you explicitly opt in with a budget.

## Requirements

- **Node.js >= 22** (the SDK, CLI, and MCP server use the built-in `fetch` and `WebSocket`).
- Optional: an MCP-capable client (Claude Desktop, Cursor, OpenCode, etc.) for the MCP section.

## 1. Try the published packages (npm `0.2.0`)

```bash
# Full cross-surface health report (apex, pay proxy, BTC HTTP, BTC WSS)
npx -y @radhikachain/cli health

# Resource catalogue (free + paid) across radhikachain.xyz and pay.radhikachain.xyz
npx -y @radhikachain/cli catalog --free-only

# Fetch a free sanitized sample (no payment)
npx -y @radhikachain/cli free /recursos/muestra/signals

# Decode a live HTTP 402 challenge (no payment, no wallet)
npx -y @radhikachain/cli parse-402 /recursos/signals

# Live Bitcoin mainnet node telemetry over WSS
npx -y @radhikachain/cli btc-status
```

The published `0.2.0` packages include all command groups and 15 MCP tools. (`0.1.1` was the earlier subset with 6 CLI subcommands and 6 MCP tools.)

## 2. Build from source (optional; same v0.2.0)

```bash
git clone https://github.com/Rachikachain/radhika-public.git
cd radhika-public
npm install
npm run build
```

Then run the free feature commands:

```bash
node packages/cli/dist/cli.js policy-spec
node packages/cli/dist/cli.js dharma-status
node packages/cli/dist/cli.js router-models
node packages/cli/dist/cli.js router-status
node packages/cli/dist/cli.js agent-card

# Deterministic policy evaluation (no signing)
node packages/cli/dist/cli.js policy-evaluate \
  --body '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'

# Preflight a command/URL through DharmaGate + DharmaShield
node packages/cli/dist/cli.js dharma-evaluate \
  --body '{"action":"network","domain":"general","targetUrl":"https://example.com","command":"curl https://example.com"}'

# Zero-spend router simulation
node packages/cli/dist/cli.js router-plan --body '{"prompt":"Summarize Arc intent policy"}'

# Invoke a free A2A skill
node packages/cli/dist/cli.js a2a policy.evaluate \
  --input '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'
```

## 3. Use the SDK

```js
import {
  evaluatePolicy,
  getBtcNodeStatus,
  getPolicySpec,
} from '@radhikachain/sdk'

const spec = await getPolicySpec()
console.log(spec.expectedRules.length) // 5

const result = await evaluatePolicy({
  accountName: 'rad-agent',
  environment: 'testnet',
  operation: 'signEvmMessage',
  message: 'radhika-agent/policy-check:v1',
})
console.log(result.decision) // { allowed: true, code: 'ALLOWED', ... }

const btc = await getBtcNodeStatus()
console.log(btc.blocks, btc.ready)
```

Runnable scripts live in [`examples/`](../examples).

## 4. Connect an MCP client (local stdio)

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

The published `npx -y @radhikachain/mcp` package exposes all 15 tools above. To run from a local checkout instead, use the repository build (`0.2.0`) with `node` and args `["packages/mcp/dist/server.js"]`.

The remote MCP endpoint `https://radhikachain.xyz/mcp` is a different, operator-managed server with bearer authentication. See [mcp.md](mcp.md).

## 5. Make a fail-safe paid call (dry run first)

Never start by spending. Decode the challenge, choose a budget below the price, and prove that your guardrails reject it:

```bash
# Rejected BEFORE any signer/wallet is used (fail-closed)
node packages/cli/dist/cli.js call /recursos/signals --max-spend 0.005

# Shows the selected offer and does not sign anything
node packages/cli/dist/cli.js call /recursos/signals --max-spend 0.02 --dry-run
```

Only when you are ready to pay should you supply a signer callback (`paidFetch`) or a configured Tempo wallet (`--tempo-bin`). See [payment-rails.md](payment-rails.md).

## 6. Load agent skills

Copy the skills you need into your agent's skills directory:

```bash
# Example for OpenCode / generic Agent Skills layout
mkdir -p ~/.agents/skills
cp -r skills/* ~/.agents/skills/
```

Or copy a single feature directory, e.g. `skills/radhikachain-policy`. Start with the umbrella skill: [`skills/radhikachain/SKILL.md`](../skills/radhikachain/SKILL.md).

## Next steps

- [features.md](features.md) — verified endpoint catalogue and honest production states
- [architecture.md](architecture.md) — public vs internal planes
- [sdk.md](sdk.md) · [cli.md](cli.md) · [mcp.md](mcp.md)
- [payment-rails.md](payment-rails.md) — MPP Tempo, x402 v2, non-USD rails, fail-closed budgets
- [skills.md](skills.md) — the full skill index
