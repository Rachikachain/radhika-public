---
name: radhikachain-dharma-shield
description: Read DharmaGate/DharmaShield posture and run free deterministic preflight evaluations for sandbox actions, commands, URLs, secret exposure, and XDP telemetry signals — GET /api/dharma-shield/status and POST /api/dharma-shield/evaluate. Use when a task needs to check if a command or URL is allowed, get a gate verdict (ALLOW/REQUIRE_APPROVAL/DENY), or a SHA-256 commitment report.
---

# DharmaGate + DharmaShield preflight

Public, free, deterministic. Evaluates candidate security-sensitive actions against hard gates and shield risk signals. It does not execute commands.

- `GET https://radhikachain.xyz/api/dharma-shield/status`
- `POST https://radhikachain.xyz/api/dharma-shield/evaluate`

## Status (verified 2026-12-20)

```json
{
  "ok": true,
  "service": "dharma-shield",
  "sidecarConfigured": false,
  "failClosed": true,
  "policyMode": "xdp-payload-blind+t1-rego-parity",
  "detectors": {
    "c2Ports": [4444, 1337, 6667, 9001, 31337, 8081],
    "java4ShellPorts": [8080, 8000, 8888, 7001, 9090],
    "java4ShellMinBytes": 512,
    "hardGates": [
      "SECRET_EXFIL_PATTERN", "HOST_DOCKER_SOCKET", "SSRF_IMDS_METADATA",
      "REMOTE_PIPE_EXEC", "DESTRUCTIVE_FS_PATTERN", "INTERNAL_NETWORK_SSRF",
      "XDP_C2_PORT_MATCH", "XDP_SCAN_THRESHOLD", "BURST_RATE_ANOMALY",
      "UNKNOWN_EGRESS_RATIO", "NONCE_REPLAY_DETECTED",
      "UNAPPROVED_PRIVILEGED_ACTION", "EXFIL_EGRESS_CAP"
    ]
  },
  "domains": ["general", "radhika", "jyotish", "axiom", "shiva", "dfir"]
}
```

`sidecarConfigured: false` means the optional sidecar policy engine is not attached; posture remains fail-closed (`failClosed: true`).

## Evaluate

Request fields (all optional except an action worth evaluating):

- `action`: `'read' | 'execute' | 'network' | 'secret'`
- `domain`: `'general' | 'radhika' | 'jyotish' | 'axiom' | 'shiva' | 'dfir'`
- `method`, `path`, `command`, `targetUrl`
- `networkPolicy`: `'deny-all' | 'balanced' | 'allow-all'`
- `humanApproved`, `secretDetected`, `rawPayloadExposed`
- `remainingMicroUsd`, `requestsLast60s`
- `signals`: `{ scanAttempts?, observedRatePerSec?, baselineRatePerSec?, egressBytes?, unknownDstCount?, totalDstCount?, identityMismatchCount?, totalRequests?, replayHits?, totalNonces?, unapprovedActions?, totalActions?, maxCrossAgentJaccard? }`

Response:

```json
{
  "ok": true,
  "evaluation": {
    "allowed": false,
    "action": "network",
    "domain": "general",
    "gateVerdict": "DENY",
    "shieldVerdict": "CRITICAL",
    "shieldPassed": false,
    "shieldRisk": 1,
    "reasons": ["..."],
    "failedHardGates": ["EGRESS_DENIED_BY_POLICY"],
    "commitment": "<64-hex sha256>",
    "evaluatedAt": "...",
    "sidecarUsed": false
  }
}
```

Verified example: `{action:"network", domain:"general", targetUrl:"https://example.com", command:"curl https://example.com"}` → `allowed:false`, `gateVerdict:"DENY"`, `shieldVerdict:"CRITICAL"`, `failedHardGates:["EGRESS_DENIED_BY_POLICY"]`.

## Usage

```bash
node packages/cli/dist/cli.js dharma-status
node packages/cli/dist/cli.js dharma-evaluate \
  --body '{"action":"network","domain":"general","targetUrl":"https://example.com","command":"curl https://example.com"}'
```

```ts
import { getDharmaShieldStatus, evaluateDharmaShield } from '@radhikachain/sdk'
const status = await getDharmaShieldStatus()
const { evaluation } = await evaluateDharmaShield({
  action: 'execute',
  domain: 'radhika',
  command: 'ls -la',
})
if (!evaluation.allowed) console.error(evaluation.failedHardGates, evaluation.commitment)
```

MCP stdio: `get_dharma_shield_status {}`, `evaluate_dharma_shield { input: { ... } }`.
A2A free skill: `dharma.shield_evaluate`.

## Rules

- **Deny by default**: treat `allowed:false` (or `DENY` / `CRITICAL`) as a hard stop; never rephrase a command to dodge gates.
- `commitment` is a deterministic SHA-256 fingerprint for auditability; include it when reporting decisions.
- Never send real secrets to evaluate `SECRET_EXFIL_PATTERN`; describe the pattern or use synthetic placeholders.
