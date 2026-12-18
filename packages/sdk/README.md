# @radhikachain/sdk

TypeScript SDK for RadhikaChain dual-rail (`Tempo MPP` + `x402 v2`) paid endpoints, free previews, and live Bitcoin mainnet WebSocket telemetry.

- `parse402(response)` / `inspect402(target)`
- `enforceBudget(parsed402, { maxSpendUsd, allowedPayTos })` (fail-closed)
- `paidFetch(target, options)`
- `discoverCatalog()` / `fetchFreeSample(target)`
- `getBtcNodeStatus()` / `checkStackHealth()`
