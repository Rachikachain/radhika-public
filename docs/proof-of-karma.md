# Proof of Karma, receipts, and the validator quorum

RADH (RadhikaChain) validates blocks with **Proof of Karma (PoK)**. There is no
hash-power-only validation path: the Dharma consensus model assigns validation
to the DharmaShield/PoK rules. `@radhikachain/dharmashield` is the public client
for verifying headers and obtaining deterministic receipts.

## Consensus rules (as implemented in RADH v4.5.1)

Source of truth: `src/consensus/karma.cpp`, `src/consensus/karma_engine.cpp`,
`src/pow.cpp`, `src/kernel/chainparams.cpp` in the RADH node source.

- **Activation:** `nKarmaActivationTime = 1790812800` (2026-10-01T00:00:00Z).
  Heads with `nTime < activation` take the legacy PoW path; heads after it
  require the PoK check.
- **Dharma nonce:** `nNonce % 108 == 0`, except the genesis nonce `1996090516`.
- **Karma hash:** `KarmaHash = SHA3-256(SHA3-256(header80) || commitment16)`.
  `commitment16` is little-endian `karma_score` (u32) ‖ `prana_burned` (u64) ‖
  `validator_age_blocks` (u32). The v4.5.1 engine currently uses SHA3-256 for
  both layers (BLAKE3 is noted as a future layer in the source comments).
- **Effective target:** `T_eff = T_base × multiplier / 10000`, where
  `multiplier = 10000 + min(max(0, karma_score), 10000) / 2`, capped at `15000`.
  Negative karma halves the target (`T_base >> 1`).
- **Verdict:** accept when `uint256(karma_hash) <= T_eff` (byte order: the hash
  is interpreted as a little-endian integer, matching `UintToArith256`).

### Honest limitations

- The v4.5.1 consensus path constructs a **zeroed** `KarmaCommitment` before
  calling `CheckProofOfKarma` (`src/pow.cpp`), so header acceptance does not
  bind the karma fields from the block. Explicit commitments are supported by
  this package for attestation/comparison, but do not describe them as the
  consensus path unless the header was checked with a zero commitment.
- Pre-activation headers are historical. In the RADH fork, `CheckProofOfWork`
  is documented as bypassed, so a pre-activation header is *accepted by the
  legacy path* but is **not PoK-proven**. The receipt says `validationPath:
  pre-activation` for exactly this reason.
- The chain is archived at height **218078**. Post-activation PoK behaviour is
  covered by deterministic tests, not by live post-activation headers.

## Public API

| Route | Method | Purpose |
|---|---|---|
| `https://btc.radhikachain.xyz/karma` | GET | Primary hub: quorum summary, modal tip, per-peer freshness |
| `https://btc.radhikachain.xyz/karma/verify` | POST | Deterministic header verification + receipt |
| `https://btc.radhikachain.xyz/karma/heartbeat` | POST | Signed attestations from authorized peers |
| `https://radhikachain.xyz/api/dharma-shield/karma*` | GET/POST | Cloudflare Worker fallback hub |

```bash
curl -sS https://btc.radhikachain.xyz/karma
curl -sS -X POST https://btc.radhikachain.xyz/karma/verify \
  -H 'content-type: application/json' \
  -d '{"headerHex":"<160 hex chars>"}'
```

The receipt body is stable JSON and `receiptHash` is `SHA-256(receipt body)`.
Two peers verifying the same header and commitment get the same receipt.

## Validator quorum

Six authorized peers attest the chain independently:

| Peer id | Location |
|---|---|
| `host` | operator workstation (host peer) |
| `node0` | k3s control-plane node |
| `edge-ap-south` | k3s edge node (AP) |
| `edge-br-gru` | k3s edge node (BR) |
| `edge-de-fra-2` | k3s edge node (DE) |
| `edge-us-ord` | k3s edge node (US) |

Each peer:

1. Pins a checkpoint (currently `218078` / `1e04b1c3…`) and fetches headers from
   a read-only RADH RPC or another peer.
2. Re-verifies every header in the window, checks parent linkage and
   contiguity, and refuses to run unbounded syncs.
3. Posts an ECDSA P-256 (`dharmashield-peer/1`) signed heartbeat to the karma
   hub every 15–30 s.

The quorum summary counts a peer only when its attestation is **fresh**
(≤ 300 s), `synced`, verified, and its tip agrees with the modal tip. The
threshold is **5 of 6** (`floor(2×6/3)+1`). Stale, missing, unverified, or
disagreeing peers are reported but never counted. Heartbeats are public
attestations; private keys never leave the operator key file (mode 0600) and
the per-peer k3s Secret.

Cloudflare KV is eventually consistent: the dashboard can lag a heartbeat by up
to ~60 s. Do not claim a quorum change until it has been stable for a few poll
cycles.

## Security testing

- `packages/dharmashield/tests/security.test.mjs` runs differential (independent
  SHA3 + BigInt reference), boundary, fuzz-robustness, and receipt
  tamper-evidence tests.
- `dharmashield benchmark` is a read-only black-box benchmark against a live
  deployment: schema, checkpoint pinning, fail-closed quorum arithmetic,
  authorized peer allowlist, tip agreement, secret-disclosure scan, deployed
  verifier vs package differential, receipt determinism/sensitivity, malformed
  inputs, forged heartbeats, and method guards. It never sends a valid signed
  heartbeat.
- Latest verified run (2026-12-21): primary hub
  `https://btc.radhikachain.xyz/karma` → **100/100, grade A**, `hardened: true`,
  `failClosed: true`, 16/16 checks; Worker fallback → 98/100 (one warn: no fresh
  peers while the hub is healthy).

## DharmaGate HMAC binding

Heartbeats carry the per-peer ECDSA identity signature and, when configured, an
additional HMAC-SHA256 tag from the DharmaGate trust domain:

- peers set `DS_GATE_HMAC_KEY`; the hub sets `DHARMA_GATE_HMAC_KEY`.
- the tag covers canonical JSON (sorted keys) of the payload without `gateHmac`;
- the hub rejects a missing/invalid tag with `401 invalid_gate_hmac` when the key
  is configured.

HMAC is a shared-secret membership proof, not an identity proof: the ECDSA key
still determines which authorized peer attested. The secret is never logged or
published.

## CLI

```bash
npx -y @radhikachain/dharmashield karma
npx -y @radhikachain/dharmashield verify --header <hex>
npx -y @radhikachain/dharmashield submit --header <hex>
npx -y @radhikachain/dharmashield skill
```
