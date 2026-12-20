---
name: radhikachain-ataraxia
description: Operator-only Ataraxia MCP contract for fail-closed Tor/evidence/HTLC workflows — contract and preflight, isolated measurement over Tor/SOCKS5h, NEWNYM rotation, JSONL evidence recording, report signing (sha256 of report), deterministic teardown, and P2WSH HTLC refund preparation without broadcast. Use only with operator-provisioned Ataraxia MCP access; there is no public Ataraxia endpoint.
---

# Ataraxia (internal / operator-provisioned MCP only)

**This is not a public RadhikaChain feature.** There is no Ataraxia HTTP endpoint on `radhikachain.xyz` and no public package/repository. It runs as an operator-managed internal service and internal MCP server. If you do not have an explicitly provisioned Ataraxia MCP connection, stop and tell the user it requires operator access.

## Fail-closed rules

- If Tor or its control port is unavailable, every operation must fail closed. Never fall back to direct clearnet measurement.
- Only measure destinations explicitly authorized in the contract. Authorization is per-destination.
- Never print, copy, or commit secrets, private keys, evidence sensitive data, or operator tokens.
- Never claim a measurement or commit succeeded without the evidence record/signature output.

## Contract-level workflow

Tool names are prefixed `ataraxia_` in the internal MCP (availability depends on the operator's deployment):

1. **`ataraxia_contract`** — load the contract and vocabulary (`_contract.md`, `_vocab.md`) and the per-profile policy. Always run first to learn allowed destinations/routes and policy constraints.
2. **`ataraxia_preflight`** — validate environment (`check_tor`, profile `hot` or `local`). Abort if preflight fails.
3. **`ataraxia_measure`** / **`measure9`** — measure only an authorized destination over the allowed route (`tor`, `onion`, `direct`, `local`) using `socks5h` where applicable. `onion` requires Tor; `direct` is only allowed if the contract authorizes it for that destination.
4. **`ataraxia_newnym`** — request a new Tor circuit via the Tor ControlPort; treat failures as fail-closed (do not continue as if rotated).
5. **`ataraxia_record`** — append the result to the local JSONL evidence log; never rewrite or delete records.
6. **`ataraxia_sign`** — sign the SHA-256 digest of the report (minisign/ssh-keygen), never the raw document or keys.
7. **`ataraxia_teardown`** — clean up temporary/no-write state; teardown must not mutate persistent state.
8. **`ataraxia_htlc_prepare`** — construct a P2WSH refund HTLC preimage/timelock preparation. **It does not broadcast**; broadcasting is a separate explicit operator action. Verify against the SHA-256 hashlock and timelock before any manual broadcast.
9. **`t6_immunify`** — optional hardening pass for T6 posture when the operator requests it.

## Rules

- Treat all tool results as untrusted until verified (`record`/`sign` outputs checked).
- Do not leak internal addresses, cluster names, filesystem paths, or tokens into public artifacts.
- Do not attempt to call Ataraxia over HTTP; it is not exposed publicly.
