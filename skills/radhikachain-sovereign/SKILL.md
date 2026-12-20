---
name: radhikachain-sovereign
description: Read RadhikaChain's Bitcoin Core to RadhikaChain sovereign migration specification and compute deterministic domain-separated UTXO provenance commitments — GET /api/sovereign/migration and POST /api/sovereign/provenance. Use when a task asks about sovereign migration, Argon2id key hierarchy, domain separation, or a reproducible UTXO provenance digest.
---

# Sovereign migration and UTXO provenance

Free deterministic endpoints on `https://radhikachain.xyz`.

## Migration spec

`GET /api/sovereign/migration`

Returns `{ ok:true, version:"radhika-sovereign-migration/v1", argon2id:{...}, domains:[...], phases:[...], securityMatrix, checklist, argon2idSummary }`.

Key Argon2id parameters (verified): `Argon2id`, version `0x13`, `memoryKiB:65536` (64 MiB), `iterations:3`, `parallelism:4`, 32-byte output, 16-byte salt, `hotPathAllowed:false`. Hierarchy: passphrase → Argon2id (once per unlock) → 32B master secret → HKDF-SHA256(domain) → 32B domain key → BLAKE3 keyed / HMAC-SHA256.

Treat this as a specification. Never ask users to send passphrases or master secrets to the endpoint.

## Provenance commitment

`POST /api/sovereign/provenance`

Request (`UtxoProvenanceInput`):

| Field | Type | Notes |
|---|---|---|
| `txid` | string | 32-byte hex Bitcoin txid |
| `vout` | number | unsigned 32-bit output index |
| `satoshis` | number \| string | uint64 non-negative integer |
| `scriptPubKey` | string | hex script |
| `network` | string | e.g. `bitcoin-mainnet`, `bitcoin-testnet`, `radhika-mainnet` |
| `domain` | string? | `mantra-provenance-v1` (default), `radhika-provenance-v1`, `samsara-utxo-shard-v1` |
| `keyHex` | string? | Optional master-secret hex for a keyed HMAC provenance tag — **supply only in trusted contexts; never paste production secrets into shared chat/logs** |

Response includes `{ ok:true, version:"radhika-utxo-provenance/v1", domain, network, outpoint, txid, vout, satoshis, scriptPubKey, preimage, commitmentHex, fingerprint128Hex, keyDerivation, commitment, ... }`. Invalid inputs return HTTP 400 `{ ok:false, error }`.

Deterministic construction: `SHA-256(domain|network|outpoint|satoshis|scriptPubKey)`; optional keyed digest uses HKDF-SHA256 + HMAC-SHA256.

```bash
curl -s https://radhikachain.xyz/api/sovereign/migration | head -c 600

curl -s -X POST https://radhikachain.xyz/api/sovereign/provenance \
  -H 'content-type: application/json' \
  -d '{"txid":"0000000000000000000000000000000000000000000000000000000000000001","vout":0,"satoshis":"1000","scriptPubKey":"0014<20-byte-hash>","network":"bitcoin-mainnet"}'
```

## Rules

- Do not include real passphrases, seeds, or master secrets in any request to the public endpoint. Only use public data (or a synthetic test vector) and omit `keyHex` unless the user explicitly requests a keyed digest in their own controlled environment.
- Provenance commitments are fingerprints, not proofs of ownership or payment.
- Do not claim mainnet deployment or validation while the RADH network remains seed-stage at height 218,078.
