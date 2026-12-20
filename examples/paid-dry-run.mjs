#!/usr/bin/env node
// Fail-closed 402 demo — decodes a live challenge and proves budget guards work.
// This script NEVER signs and NEVER spends funds.
// Run: node examples/paid-dry-run.mjs
import {
  BudgetExceededError,
  UntrustedPayToError,
  enforceBudget,
  inspect402,
  paidFetch,
} from '@radhikachain/sdk'

const target = 'https://pay.radhikachain.xyz/recursos/signals'

// 1. Decode the live 402 challenge (no payment)
const parsed = await inspect402(target)
console.log(`offers: ${parsed.offers.length}`)
console.log(`currencies: ${parsed.currencies.join(', ')}`)
console.log(`usd range: $${parsed.minAmountUsd} – $${parsed.maxAmountUsd}`)
console.log(`payTos (USD rails): ${parsed.payTos.join(', ')}`)
for (const offer of parsed.offers) {
  console.log(
    `  rail=${offer.rail} symbol=${offer.symbol} amountAtomic=${offer.amountAtomic} amountUsd=${offer.amountUsd} network=${offer.network}`,
  )
}

// 2. Over-budget request is rejected before any signer exists
try {
  enforceBudget(parsed, { maxSpendUsd: 0.005 })
  console.log('unexpected: over-budget offer was accepted')
  process.exitCode = 1
} catch (err) {
  if (err instanceof BudgetExceededError) {
    console.log(`fail-closed budget: ${err.code} (required $${err.requiredUsd} > max $${err.maxSpendUsd})`)
  } else {
    throw err
  }
}

// 3. Spoofed recipient is rejected
try {
  enforceBudget(parsed, {
    maxSpendUsd: 1,
    allowedPayTos: ['0x000000000000000000000000000000000000dEaD'],
  })
  console.log('unexpected: untrusted payTo was accepted')
  process.exitCode = 1
} catch (err) {
  if (err instanceof UntrustedPayToError) {
    console.log(`fail-closed recipient: ${err.code}`)
  } else {
    throw err
  }
}

// 4. Dry-run selects the cheapest allowed offer without signing
const dry = await paidFetch(target, {
  maxSpendUsd: 0.02,
  preferredRail: 'auto',
  dryRun: true,
})
console.log(
  `dry-run: status=${dry.status} paid=${dry.paid} selectedRail=${dry.selectedOffer?.rail} selectedUsd=${dry.selectedOffer?.amountUsd}`,
)

// 5. Real call without a signer fails closed (no payment attempted)
try {
  await paidFetch(target, { maxSpendUsd: 0.02 })
  console.log('unexpected: paid call without signer succeeded')
  process.exitCode = 1
} catch (err) {
  console.log(`fail-closed signer: ${err.code ?? err.name}`)
}
