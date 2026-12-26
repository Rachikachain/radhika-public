---
name: radhikachain-a2a
description: Discover and invoke RadhikaChain's A2A agent — read the Agent Card at /.well-known/agent.json and call JSON-RPC message/send skills on POST /api/a2a (free skills like policy.evaluate, arc.snapshot, dharma.shield_evaluate, jayah.router_plan, htlc.derive_verify, intent.compose; paid mpp.* skills return 402). Use for agent-to-agent interoperability, JSON-RPC skill calls, or agent card discovery.
---

# A2A (Agent-to-Agent)

- Agent Card: `GET https://radhikachain.xyz/.well-known/agent.json` (A2A v0.3.0, `name: "Radhika Agentic"`, `version: "0.3.0"`).
- JSON-RPC endpoint: `POST https://radhikachain.xyz/api/a2a`

## Request format

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "message/send",
  "params": { "skill": "<skill-id>", "input": { } }
}
```

Response is a JSON-RPC `result` containing a task:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "id": "task-...",
    "contextId": "ctx-policy-evaluate",
    "kind": "task",
    "status": { "state": "completed", "timestamp": "2026-..." },
    "artifacts": [
      {
        "artifactId": "art-...",
        "name": "policy.evaluate",
        "parts": [{ "kind": "data", "data": { "ok": true, "decision": { ... }, "policyAudit": { ... } } }]
      }
    ]
  }
}
```

Read the payload from `result.artifacts[0].parts[0].data`.

## Skills

Free:

| Skill | Purpose |
|---|---|
| `policy.evaluate` | 5-rule local policy evaluation (same body as `/api/policy/evaluate`) |
| `arc.snapshot` | Live Arc mainnet snapshot — verified 2026-12-26: task completed, artifact `ok:true`, `chainId:5042`, `immutablesVerified:true`, configured intent contract, and `settlementSafe.configured:false` |
| `intent.compose` | Canonical EIP-191 `radhika-agent/policy-check:v1` intent composer |
| `htlc.derive_verify` | SHA-256 HTLC preimage/hashlock verifier |
| `jayah.router_plan` | Zero-spend router planning |
| `dharma.shield_evaluate` | DharmaGate + DharmaShield evaluation |

Paid (MPP, 0.01 OUSD — unpaid returns HTTP 402): `mpp.audit`, `mpp.intent_verify`, `mpp.nonce_sweep`, `mpp.xdp_btc_telemetry`. Use the SDK/CLI payment flow (`radhikachain-payments`); never auto-pay.

## Usage

```bash
node packages/cli/dist/cli.js agent-card
node packages/cli/dist/cli.js a2a policy.evaluate \
  --input '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'
node packages/cli/dist/cli.js a2a arc.snapshot
```

```ts
import { getAgentCard, invokeA2ASkill } from '@radhikachain/sdk'
const card = await getAgentCard()
const res = await invokeA2ASkill('policy.evaluate', {
  accountName: 'rad-agent',
  environment: 'testnet',
  operation: 'signEvmMessage',
  message: 'radhika-agent/policy-check:v1',
})
const data = res.result?.artifacts?.[0]?.parts?.[0]?.data
```

MCP stdio: `get_agent_card {}`, `invoke_a2a_skill { skill, input? }`.

## Rules

- Report task `status.state` and artifact `ok` honestly, including explicit unconfigured/error fields (for example `settlementSafe.configured:false`). Do not mask failures as success or invent success where `ok:false`.
- Check the artifact `data` for skill-level `ok`/`decision` fields; JSON-RPC transport success does not mean the skill succeeded.
- Free skill invocation requires no auth. Do not send bearer tokens or credentials in A2A `input`.
