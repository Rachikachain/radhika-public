---
name: radhikachain-defi
description: Read-only Base Mainnet DeFi data and borrow planning from RadhikaChain — venue catalog, Morpho Blue markets/products, account positions with EIP-7702 delegation status, liquidation stress scan, atomic ERC-4337/EIP-7702 borrow calldata planning, and read-only Base JSON-RPC proxy. Use when a task asks about Morpho Blue markets, Base DeFi venues, borrow plans, or collateral stress without sending transactions.
---

# Base DeFi reads and planning (read-only)

All endpoints are free on `https://radhikachain.xyz` and never send transactions. Base Mainnet is `eip155:8453`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/defi/venues?protocol=` | Protocol/venue catalog (Samsara, Tesseract DCV) |
| GET | `/api/defi/products` | Live Morpho Blue markets + oracle prices |
| GET | `/api/defi/positions?account=0x...` | Morpho Blue positions + EIP-7702 delegation status |
| GET | `/api/defi/sniper/scan?priceShockMultiplier=` | Liquidation watchlist stress evaluator |
| POST | `/api/defi/plan` | Build atomic borrow `open`/`adjust`/`close` calldata plan |
| POST | `/api/defi/rpc` | Read-only Base JSON-RPC proxy (writes rejected) |

## Products response

`{ ok, network:"base", protocol:"morpho_blue", snapshot:{ chainId:8453, caip2:"eip155:8453", morphoAddress:"0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb", blockNumber, observedAt, totalSupplyUsdc, totalBorrowUsdc, markets:[{ product:{ id, name, protocol, ... }, ... }] }, markets[], blockNumber, observedAt }`.

Use product ids (e.g. `bp_cbbtc_usdc_86`) in `POST /api/defi/plan`.

## Plan request

`BorrowPlanInput` fields:

- `action`: `'open' | 'adjust' | 'close'`
- `borrowProductId`: product id from `/api/defi/products`
- `account`, `receiver`, optional `feeRecipient`: `0x` addresses
- `devOriginationFeeBps?`, `usePaymaster?`, `isEip7702Delegated?`
- `collateralPriceUsd?`, `netBorrowApyBps?`
- Amounts as human-readable decimal strings: `collateralAmount`, `loanAmount`; for adjust/close: `addCollateralAmount`, `removeCollateralAmount`, `withdrawCollateralAmount`, `borrowLoanAmount`, `repayLoanAmount`, `repayShares`, `closeCollateralAmount`, `closeDebtAmount`

Response: `{ ok: true, plan: { action, adjustMode, product, chainId, caip2, morphoAddress, account, receiver, originationFee, atomicAmounts, metrics, calls:[...], executionSnippet } }` or HTTP 400 `{ ok:false, code, error }`.

```bash
curl -s 'https://radhikachain.xyz/api/defi/products' | head -c 500
curl -s 'https://radhikachain.xyz/api/defi/positions?account=0x...'
curl -s -X POST 'https://radhikachain.xyz/api/defi/plan' \
  -H 'content-type: application/json' \
  -d '{"action":"open","borrowProductId":"bp_cbbtc_usdc_86","account":"0x...","collateralAmount":"0.01","loanAmount":"100"}'
```

## Rules

- **Read/plan only.** `/api/defi/rpc` rejects writes; `/api/defi/plan` returns calldata for the user's own wallet/smart account to review and execute. Never sign or broadcast from an agent without explicit user instruction.
- Validate `ok:false` responses and surface `code`/`error` verbatim; do not fabricate market numbers if an upstream fails.
- Do not send private keys or funded account secrets to any endpoint.
- Positions require an explicit `account` address; do not guess addresses.
