# CLI (`@radhikachain/cli`)

Zero-secret command-line client. Binary: `radhika` (ESM, Node.js >= 22).

- npm published version: `0.2.0` (verified 2026-12-26)
- repository version: `0.2.0` — same release; includes the free feature commands listed below

```bash
# published
npx -y @radhikachain/cli <command>

# repository build
node packages/cli/dist/cli.js <command>
```

All JSON output is pretty-printed. Errors are printed as `{"ok":false,"error":"<CODE>","message":"..."}` to stderr with exit code `1`; usage errors exit `2`.

## Commands

### Discovery and free data (introduced in 0.1.1; included in 0.2.0)

| Command | Description |
|---|---|
| `radhika catalog [--origin all\|apex\|pay] [--free-only] [--paid-only]` | List free and paid resources from both origins |
| `radhika inspect <url-or-path> [--method GET\|POST] [--body <json>]` | Decode an HTTP 402 challenge (alias: `parse-402`) |
| `radhika free [<sample-url-or-path>]` | Fetch a free sample/preview (default `/recursos/muestra/signals`) |
| `radhika btc-status [--ws <wss://...>]` | Query Bitcoin node telemetry over WSS (default `wss://btc.radhikachain.xyz/ws`) |
| `radhika health` | Check apex, pay, BTC HTTP, and BTC WSS health; exit 1 if unhealthy |
| `radhika call <url-or-path> --max-spend <usd> [...]` | Fail-closed paid request or dry run |

`call` flags: `--max-spend <usd>` (or `RADHIKA_MAX_SPEND_USD`, default `0`), `--rail auto|tempo|x402|evm`, `--method GET|POST`, `--body <json>`, `--dry-run`, `--allow-pay-to <0x...>`, `--tempo-bin <path>` (or `RADHIKA_TEMPO_BIN`).

### Free feature commands (0.2.0+)

| Command | Description |
|---|---|
| `radhika policy-spec` | `GET /api/policy/spec` |
| `radhika policy-evaluate --body <json>` | `POST /api/policy/evaluate` |
| `radhika dharma-status` | `GET /api/dharma-shield/status` |
| `radhika dharma-evaluate --body <json>` | `POST /api/dharma-shield/evaluate` |
| `radhika router-models` | `GET /api/router/models` |
| `radhika router-status` | `GET /api/router/status` |
| `radhika router-plan [--body <json>]` | `POST /api/router/plan` (defaults to `{}`) |
| `radhika agent-card` | `GET /.well-known/agent.json` |
| `radhika a2a <skill> [--input <json>]` | `POST /api/a2a` free skill |
| `radhika help` | Usage text |

`--body` / `--input` accept a JSON object; if omitted on required commands the CLI exits with an error.

## Examples

```bash
# Policy: allowed on testnet
radhika policy-evaluate \
  --body '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'

# Policy: mainnet requires human confirmation
radhika policy-evaluate \
  --body '{"accountName":"rad-agent","environment":"mainnet","operation":"signEvmHash"}'

# DharmaShield preflight (denied with SHA-256 commitment)
radhika dharma-evaluate \
  --body '{"action":"network","domain":"general","targetUrl":"https://example.com","command":"curl https://example.com"}'

# Router plan (zero spend)
radhika router-plan --body '{"prompt":"Summarize Arc intent policy"}'

# Free A2A skill
radhika a2a policy.evaluate \
  --input '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'

# Fail-closed paid call (rejects before signing)
radhika call /recursos/signals --max-spend 0.005
radhika call /recursos/signals --max-spend 0.02 --dry-run
```

## Environment variables

| Variable | Purpose | Default |
|---|---|---|
| `RADHIKA_MAX_SPEND_USD` | Fallback max spend for `call` | `0` |
| `RADHIKA_TEMPO_BIN` | Path to Tempo CLI for real MPP calls | unset |

No API keys, wallet keys, or secrets are read by the CLI. There are no private endpoints and no automatic payments.

## Version matrix

`npm 0.2.0` and repository `0.2.0` are the same release: all command groups below are available in both. The older npm `0.1.1` release only contained the discovery/free-data group.

| Command group | npm 0.1.1 (legacy) | npm 0.2.0 / repo 0.2.0 |
|---|---|---|
| `catalog`, `inspect`/`parse-402`, `free`, `btc-status`, `health`, `call` | ✅ | ✅ |
| `policy-spec`, `policy-evaluate`, `dharma-status`, `dharma-evaluate` | ❌ | ✅ |
| `router-models`, `router-status`, `router-plan`, `agent-card`, `a2a` | ❌ | ✅ |
