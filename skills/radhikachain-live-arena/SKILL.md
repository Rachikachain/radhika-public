---
name: radhikachain-live-arena
description: Internal-only operator guide to the Radhika Live Arena runtime on Arc mainnet (chainId 5042) — deterministic Ruby game engine for TikTok LIVE, schema-validated agent intents, single chain worker, SIWE auth, weather collector, and oracle/registry/HTLC state; public beta landing/HUD only. Coordinates with local TattvaSwarm and Jayah guardrails; private codebase, no public SDK package, and no stable public API.
---

# Radhika Live Arena (**internal only** runtime + public beta web)

**The Radhika Live Arena runtime is internal only.** It is an operator-run project, not a public RadhikaChain API package. Its source repository is private and there is no published `@radhikachain/arena` package. A public beta landing/HUD host is reachable at `https://arena.radhikachain.xyz` (verified HTTP 200 on 2026-12-26; `/healthz` returns `{"ok":true,"service":"arena-web","network":"mainnet","chain_id":5042}`), but the runtime API is not a stable public contract. Never invent endpoints, transactions, balances, or "live" claim counts. Do not modify the production `radhikachain.xyz/signals` route — it is separate from the arena.

## What it is

A deterministic onchain game layer for TikTok LIVE on **Arc mainnet (chainId `5042`, gas paid in native USDC — not ETH)**. The boundary is strict:

- **Ruby engine** owns rules, cooldowns, weather regimes, cards, and the 10 Hz sanitized state. Clients are never authoritative.
- **Agent director** only proposes bounded intents validated against a JSON schema; it never writes state. Providers are optional and template fallback is always deterministic.
- **Chain worker** is the only signer/collector and processes serial jobs with one signer/nonce. No HTTP request signs directly.
- **Gateway** receives TikTok LIVE events; **collector** publishes a sanitized weather snapshot; **overlay nginx** serves landing/HUD and proxies `/api`, `/overlay`, and `/ws` to the engine.
- **SIWE auth** reuses RadhikaChain `/api/auth/{nonce,verify,session,logout}`; guest taps are ephemeral, while wallet/name/card/registration actions fail closed without a valid session.

## Data contracts

- `arena.events.raw` — NDJSON TikTok + chain events (`register`, `card_issued`).
- `arena.intents` — agent proposals (`intent`, `confidence`, `expires_at`); validated server-side.
- `arena.weather` — sanitized `{regime, intensity, since, stale, network}` only.
- `arena.chain.jobs` — serialized jobs consumed only by the chain worker.
- `arena.state` — Redis snapshot at 10 Hz; overlay receives sanitized fields only.
- `arena.ledger` — Postgres tables for ledger, cards, card events, player cooldowns, and arena metadata. Game balance and card liability stay separate.

Allowed intents are `arm_upgrade`, `adjust_spawn`, `narrate`, `shift_regime`, and `award_bonus`; confidence must be in `[0,1]`, `expires_at` must be in the future, and `shift_regime` accepts only `calm`, `chop`, `trend`, `stress`. Invalid LLM output is discarded and replaced by deterministic templates; a failed provider never stops the live game.

## Verified Arc mainnet contracts (2026-12-26)

| Contract / asset | Address | Notes |
|---|---|---|
| `ArenaOracle` | `0xc22ea668bb91cf5295a5696c89202c746de33774` | USD/BTC oracle with staleness fail-closed; refresh only through the operator's guarded tooling. |
| `RadhikaSignalRegistry` active R2 | `0x06dd6654d9ebf3d1bb6213aab3decb9b3b4a67be` | Perpetual registration at **$1.50** in cirBTC (`minRegistrationSats=3039` at last verified BTC/USD quote); deposit is non-withdrawable. |
| `RadhikaSignalRegistry` obsolete R1 | `0xf2ede0df73df8e820f1e8efc65a1898c5ad63725` | Old `$2` registry; no deposits / no active use. |
| `RadhikaHtlc` (EVM) | `0x0123dac992d8352cc2fea81f525c115870e124d2` | SHA-256 hashlock; beneficiary claims before timelock, depositor refunds after. Last verified balance `0`, no active locks. |
| cirBTC (Arc) | `0x171A4217b86A807A64eB94757Db6849fb4bDbAA0` | 8 decimals. |
| USDC ERC-20 interface (Arc) | `0x3600000000000000000000000000000000000000` | 6 decimals in the ERC-20 interface; gas uses Arc's 18-decimal native USDC balance. |

Do not reuse the testnet Safe (`0x28d3…33F3`) as an Arc mainnet owner — it has no mainnet code. Mainnet owner/reporter configuration must be explicit and verified onchain. Registration and card issuance fail closed when the oracle is stale or treasury/contract configuration is missing; never bypass staleness checks, manipulate prices, or send transactions without explicit operator approval and `CONFIRM_MAINNET=1` in the operator flow.

## Coordination with TattvaSwarm and Jayah (local only)

There is **no live runtime coupling** between the Arena engine/worker and TattvaSwarm or Jayah today; the onchain plan only proposes Meru-Pingala/TattvaSwarm orchestration for future off-chain policy/planning. Keep claims accurate:

- Use the local open tooling skills `radhikachain-tattvaswarm` and `radhikachain-jayah` for operator-side deterministic checks: routing plan, Ashta-Gate evaluation, `GateReceipt`/brake decisions, policy/guardrail preflight, LoRA spec resolution, and local memory.
- `tattvaswarm` and `jayah` are **local/stdio only** (no public HTTP endpoint). Example operator-side checks: `tattvaswarm doctor --json`, `tattvaswarm brake --product shiva-meru-router --action read --json`, `jayah doctor`, `jayah route "..."`.
- Any denied/failed brake, doctor, preflight, or evidence check is final. Do not rephrase a command, call another model, or route around a denial.
- An LLM, TattvaSwarm, or Jayah check is advisory/guardrail tooling only: it must never write `arena.state`, bypass engine validation, or sign chain transactions. The Ruby engine and the single chain worker remain the authority.
- Never pass private keys, wallet files, overlay tokens, or API keys as CLI/MCP arguments or commit them.

## Operating rules

- Treat the public beta host as a read-only surface unless the operator has provisioned an authenticated session and explicit approval. Do not probe for hidden write APIs or expose tokens.
- `OVERLAY_TOKEN` must be a real random secret (>=16 chars, not a placeholder); weak/empty values make overlay WebSocket and mode changes fail closed. Never print it.
- `mainnet-beta-24h` is persisted in Postgres/Redis and promotes to `live` only after 24 h with `ARENA_AUTO_PROMOTE=1` or through an authenticated operator mode change. Do not claim `live` mode without observing it.
- Cards require a 1:1 USDC reserve plus a 15% buffer and the `RESERVED` state; liability is separate from game balance. Never emit or describe a card without a fresh oracle and funded treasury.
- Gameplay amounts are integer minor units (cents/sats); never use floating point for money or onchain amounts.
- If a required secret, wallet, TikTok LIVE account, oracle refresh, or contract is missing, report the block honestly instead of simulating success.
