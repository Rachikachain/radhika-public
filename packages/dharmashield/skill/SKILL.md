---
name: radhikachain-proof-of-karma
description: Verify RADH block headers and Proof-of-Karma receipts, read the public DharmaShield karma/quorum status, and run an authorized DharmaShield validator peer. Use when a task needs PoK/karma verification, a DharmaShield attestation, validator peer status, or public karma receipts for RADH.
---

# Proof of Karma & DharmaShield validator attestation (PUBLIC)

Evidence-only skill. It does not mine, spend, broadcast, or sign anything on your behalf.

- **Network:** RADH mainnet v4.5+ (P2P wire magic `52414448` = "RADH", port `8108`, bech32 `radh`; v4.3 disk magic `fcbdb4d9`)
- **Activation:** PoK activation time `1790812800` (2026-10-01T00:00:00Z)
- **PoK rules:** `CheckProofOfKarma` via SHA3-256(SHA3-256(header) || commitment16). Nonce must be a multiple of 108 (genesis `1996090516` excepted).
- **Public API (curl, primary hub):** <https://btc.radhikachain.xyz/karma>
- **Fallback (Cloudflare Worker):** <https://radhikachain.xyz/api/dharma-shield/karma>
- **CLI (npx):** <https://www.npmjs.com/package/@radhikachain/dharmashield>

## Curl — public status

```bash
curl -sS https://btc.radhikachain.xyz/karma
```

Returns the quorum summary (`expected`/`reachable`/`threshold`), the modal tip (`height`, `hash`), and each configured peer (`id`, `reachable`, `status`, `height`, `hash`). Listen for `operational: true` / `reachable >= threshold` before claiming a valid quorum.

## Curl — verify a header

```bash
curl -sS -X POST https://btc.radhikachain.xyz/karma/verify \
  -H 'content-type: application/json' \
  -d '{"headerHex":"<160-hex-chars>","commitment":{"karmaScore":0,"pranaBurned":0,"validatorAgeBlocks":0}}'
```

Returns `{ verification, receipt }`. `verification.path` is `pre-activation` for historical blocks (v4.5.1 validates them through the PoW path, which is bypassed) and `proof-of-karma` for post-activation headers (hard check). `verification.valid` is `true` only when the deterministic PoK rules pass. The `receiptHash` is a stable SHA-256 fingerprint of the verdict body.

Do NOT treat `pre-activation` as PoK proof. It means the historical v4.5.1 legacy path was used, not a karma proof.

## CLI

```bash
npx -y @radhikachain/dharmashield karma
npx -y @radhikachain/dharmashield status
npx -y @radhikachain/dharmashield verify --header <hex> [--karma-score N --prana-burned N --validator-age-blocks N]
npx -y @radhikachain/dharmashield submit --header <hex> [...]
npx -y @radhikachain/dharmashield skill
```

## Validator peer (authorized operators only)

A peer runs `dharmashield peer`, verifies the checkpoint, and posts signed heartbeats to the karma hub. Only the configured authorized peers (host + 5 k3s nodes) count toward the quorum. Do not run this command without a per-peer private key in the keys file.

```bash
# keygen writes a private key file locally (mode 0600) and prints only public data
npx -y @radhikachain/dharmashield keygen --key-file /path/to/keys.json --peer-id <id>

# run an authorized validator peer
DS_PEER_ID=host DS_KEYS_FILE=/path/to/keys.json \
  npx -y @radhikachain/dharmashield peer \
  --source gateway --source-url wss://btc.radhikachain.xyz/radh/ws --poll-ms 15000
```

Peers that cannot verify their checkpoint (or whose source is unhealthy) report `degraded` and are excluded from quorum. Failures are surfaced in status, never hidden. Heartbeats carry the per-peer ECDSA identity signature and, when configured, an additional DharmaGate HMAC (`DS_GATE_HMAC_KEY` on peers, `DHARMA_GATE_HMAC_KEY` on the hub).

## Honesty rules

- The chain is **halted at height 218078** (archived tip, 2026-12-19T... time; no peers/PoW resumption in flight). Do not claim new blocks are being produced or verified live beyond what the hub reports.
- Pre-activation headers are historical; they are not PoK-proven and their verification path is legacy.
- The v4.5.1 consensus path uses a zeroed `KarmaCommitment` even for post-activation header checks. Explicit `commitment` values are available for attestation/comparison, but consensus validation uses the zeroed commitment; see README.
- Never copy/print the private keys file or RPC credentials into logs or public repos.
