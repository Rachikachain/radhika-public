# @radhikachain/dharmashield

Public DharmaShield client for RADH mainnet. It is the only validation surface for RADH per the Dharma consensus model: Proof of Karma (PoK) is the consensus rule set, and there is no alternate hash-power validation path. External contributors may verify headers and obtain karma receipts with this package; the authorized validator peer network (host + 5 k3s nodes) is the only one that posts signed attestations to the public quorum hub.

- **Version (source):** `0.2.0` (adds explorer CLI, gateway/peer incremental sync, `/explorer/headers` pagination, corrected RADH v4.5+ P2P wire magic `52414448`). npm publish pending.

## What it does

- **Deterministic PoK verification** of RADH headers (`src/pok.ts`) with the exact v4.5.1 semantics: `SHA3-256(SHA3-256(header) || commitment16)`, `nonce % 108 == 0` (genesis `1996090516` excepted), `nTime < 1790812800` → legacy path, otherwise `CheckProofOfKarma` via base target, karma multiplier (`10000 + min(max(0,score),10000)/2`, capped at `15000`, halved if score < 0), and comparison `uint256(karmaHash) <= effectiveTarget`.
- **Public karma/quorum status** — `curl https://radhikachain.xyz/api/dharma-shield/karma` and the CLI equivalent. Reports the modal tip and each authorized peer (`reachable`, `status`, `height`, `hash`), and the `operational` verdict when `reachable >= threshold` (threshold is 5 of 6 authorized peers).
- **Hashless karma receipt** — `dharmashield verify --header <hex>` returns `{ verification, receipt }`. The receipt is deterministic SHA-256 over the verdict body (`receiptHash`).
- **Validator peer** — `dharmashield peer` runs a deterministic verifier that fetches the chain from a RADH RPC, another peer (`/chain/tip` + paginated `/explorer/headers`), or the public gateway WSS (`wss://btc.radhikachain.xyz/radh/ws`), re-verifies the checkpoint/window, and posts a signed `dharmashield-peer/1` heartbeat to the public hub. Failures publish `status: degraded` and are excluded from quorum.
- **Public explorer bridge** — the live dharma-peer exposes PoK-verified read endpoints (`/explorer/tip|blocks|block/:id|tx/:txid|headers`) and a WebSocket P2P bridge (`/p2p`) to the RADH node. Default public endpoint: `http://139.144.213.131:30787`.
- **Agent skill** — `dharmashield skill` prints the hosted skill file for agent client installation.

## Quick start

```bash
# public status (curl) - primary in-cluster hub
curl -sS https://btc.radhikachain.xyz/karma
# fallback hub (Cloudflare Worker)
curl -sS https://radhikachain.xyz/api/dharma-shield/karma

# npx
npx -y @radhikachain/dharmashield karma
npx -y @radhikachain/dharmashield status

# verify a header (local)
npx -y @radhikachain/dharmashield verify --header <160-hex-chars>

# verify via public API
npx -y @radhikachain/dharmashield submit --header <160-hex-chars>

# read the public PoK explorer (no RPC needed)
npx -y @radhikachain/dharmashield explorer tip
npx -y @radhikachain/dharmashield explorer blocks --limit 5
npx -y @radhikachain/dharmashield explorer block 219373

# run a read-only peer against the public explorer (no local node, no hub)
npx -y @radhikachain/dharmashield peer --peer-id my-peer --source peer --source-url http://139.144.213.131:30787 --no-hub --listen 127.0.0.1:18787
```

## API surface

| Route | Method | Purpose |
|---|---|---|
| `https://btc.radhikachain.xyz/karma` | GET | primary hub: quorum + tip + peer list (public) |
| `https://btc.radhikachain.xyz/karma/verify` | POST | local deterministic PoK verification + receipt |
| `https://btc.radhikachain.xyz/karma/heartbeat` | POST | authorized peer signed heartbeat |
| `https://radhikachain.xyz/api/dharma-shield/karma*` | GET/POST | Cloudflare Worker fallback hub |
| `/api/dharma-shield/status` | GET | policy posture (existing) |

```bash
curl -sS -X POST https://btc.radhikachain.xyz/karma/verify \
  -H 'content-type: application/json' \
  -d '{"headerHex":"<160-hex>","commitment":{"karmaScore":0,"pranaBurned":0,"validatorAgeBlocks":0}}'
```

## Security & posture

- Heartbeats are authenticated with ECDSA P-256 signatures (`dharmashield-peer/1`). Only the six configured authorized peers (host + node0 + 4 edge nodes) have private keys; public JWKs are committed in the worker source.
- Key material lives in a local `keys.json` file (`mode 0600`). Never print it; never commit it.
- `/karma/verify` is stateless and free; `/karma/heartbeat` writes only `GET-able`, `redacted` attestation data into a small KV with `TTL` and a static allowlist.
- `verify` has no mining, signing, broadcast, or payment capability. It is read-only verification.
- Pre-activation headers are historical; they are **not** PoK-proven and their verification path is legacy.

## API notes / limitations

- Chain is archived at height `218078` (2026-12-19T... time; no retargeting/progression). Historical chain verification is backwards from the pinned checkpoint (`218078`); post-activation PoK is exercised by tests, not by live headers.
- v4.5.1 `CheckProofOfKarmaHeader` always passes a zeroed `KarmaCommitment` even for post-activation headers (the karma fields from the block do not feed the consensus check). Explicit commitments are supported for attestation/comparison, but consensus validation uses the zeroed commitment; see README/linked docs.
- Peer quorum is presented from signed heartbeats aggregated at the hub. Cloudflare KV is eventually consistent, so the dashboard can lag the last second of a peer's update by up to ~60s. Do not claim a quorum counter until it has been observed stable for a few poll cycles.

## DharmaGate HMAC binding

Peer attestations can carry an additional HMAC-SHA256 tag from the DharmaGate
trust domain (on top of the mandatory per-peer ECDSA identity):

- Peer: `DS_GATE_HMAC_KEY` (or `--gate-hmac-key`) adds `gateHmac` to the payload.
- Hub/Worker: `DHARMA_GATE_HMAC_KEY` makes the tag mandatory; missing or invalid
  tags are rejected with `invalid_gate_hmac` (401).

The MAC input is canonical JSON (recursively sorted keys) of the payload without
`gateHmac`, so field order is irrelevant. The shared secret is never logged,
committed, or sent to the hub. HMAC alone is not identity: it proves membership
in the gate trust domain, while ECDSA proves which peer sent the attestation.

## Hub base paths

`DS_HUB_URL` + `DS_HUB_API_PATH` select where heartbeats are posted. The default
is `https://radhikachain.xyz` + `/api/dharma-shield/karma`. For a hub mounted
under a path (for example `https://btc.radhikachain.xyz/karma`), set
`DS_HUB_API_PATH=` (empty) so the endpoint is `/karma/heartbeat`.
`DS_FALLBACK_HUB_URL` is tried only if the primary hub fails.

## Security testing & external benchmark

The package ships a hardened adversarial test suite and a black-box security
benchmark that anyone can run against a deployment:

```bash
npm test                                    # unit + peer + hardened security tests
npx -y @radhikachain/dharmashield benchmark  # black-box benchmark (read-only)
node benchmark/security-benchmark.mjs --base-url https://radhikachain.xyz --json
```

The benchmark is non-destructive: it probes public endpoints, sends malformed
inputs and forged/unsigned heartbeats (never a valid attestation), checks the
quorum arithmetic for fail-closed honesty, scans responses for credential or
private-key disclosure, and differentially compares the deployed verifier
against this package for crafted headers.

Verified on 2026-12-20 against `https://radhikachain.xyz`:

| Check | Result |
|---|---|
| Black-box benchmark, primary hub (`btc.radhikachain.xyz/karma`) | **100/100, grade A** (`hardened: true`, `failClosed: true`, 16/16 checks) |
| Black-box benchmark, Worker fallback | 98/100, grade A (`hardened: true`, 15 pass + 1 warn: no fresh peers in the fallback) |
| Hardened test suite | 26 tests (13 PoK, 4 peer, 9 adversarial/differential) |
| semgrep (`--config auto`) on `src/` | 0 findings |
| `npm audit --workspace @radhikachain/dharmashield` | 0 vulnerabilities |

The differential suite compares a reference SHA3/BigInt implementation against
the package for 300 randomized headers/commitments and the C++ `SetCompact`
semantics, plus boundary cases (activation time, dharma nonce exceptions,
u32/u64 commitment bounds), 400 randomized robustness cases, and receipt
tamper-evidence.

## Authorship

MIT. Documentation reflects the contract with the v4.5.1 source (`/mnt/radhika-chain/radhika-build-src`) and observed production state at 2026-12-20.
