import { CANONICAL_PAY_TO } from './constants.js'
import { BudgetExceededError, InvalidChallengeError, UntrustedPayToError } from './errors.js'
import { formatMicroUsd, type NormalizedOffer, type Parsed402, type RailKind } from './parse402.js'

export interface BudgetPolicy {
  maxSpendUsd: number | string
  allowedPayTos?: string[]
  allowedRails?: Exclude<RailKind, 'prana'>[]
  preferredRail?: 'auto' | 'tempo' | 'x402' | 'evm'
  preferredCurrency?: string
}

export function usdToMicroUnits(usd: number | string): bigint {
  const raw = typeof usd === 'number' ? (Number.isFinite(usd) ? usd.toString() : '') : usd.trim()
  if (!raw || !/^\d+(?:\.\d{1,6})?$/.test(raw)) {
    throw new BudgetExceededError('0', String(usd), `Invalid maxSpendUsd value "${usd}" (fail-closed)`)
  }
  const [whole, frac = ''] = raw.split('.')
  return BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, '0'))
}

function isAllowedPayTo(payTo: string, allowedLower: Set<string>): boolean {
  return /^0x[0-9a-f]{40}$/i.test(payTo) && allowedLower.has(payTo.toLowerCase())
}

export function enforceBudget(parsed: Parsed402, policy: BudgetPolicy): NormalizedOffer {
  const maxMicroUsd = usdToMicroUnits(policy.maxSpendUsd)
  const maxUsdStr = formatMicroUsd(maxMicroUsd)

  if (maxMicroUsd <= 0n) {
    const req = parsed.minAmountUsd ?? '0.01'
    throw new BudgetExceededError(req, maxUsdStr, `maxSpendUsd=${maxUsdStr} rejects any paid request (fail-closed)`)
  }

  const allowedRails = new Set<string>(policy.allowedRails ?? ['tempo', 'x402', 'evm'])
  const usdCandidates = parsed.offers.filter((o) => o.rail !== 'prana' && allowedRails.has(o.rail))
  if (usdCandidates.length === 0) {
    throw new InvalidChallengeError(
      `No eligible payment offers for allowed rails [${[...allowedRails].join(', ')}]`,
    )
  }

  const allowedPayTos = policy.allowedPayTos?.length ? policy.allowedPayTos : [CANONICAL_PAY_TO]
  const allowedLower = new Set(allowedPayTos.map((a) => a.toLowerCase()))

  // Verify ALL USD offers have valid payTos, rejecting spoofed multi-rail challenges fail-closed
  for (const candidate of usdCandidates) {
    if (!isAllowedPayTo(candidate.payTo, allowedLower)) {
      throw new UntrustedPayToError(candidate.payTo, allowedPayTos)
    }
  }

  const prefRail = policy.preferredRail && policy.preferredRail !== 'auto' ? policy.preferredRail : undefined
  const railFiltered = prefRail ? usdCandidates.filter((c) => c.rail === prefRail) : usdCandidates
  const pool = railFiltered.length > 0 ? railFiltered : usdCandidates

  let selected = pool[0]
  if (policy.preferredCurrency) {
    const match = pool.find((o) => o.symbol.toLowerCase() === policy.preferredCurrency!.toLowerCase())
    if (match) selected = match
  } else {
    for (const candidate of pool) {
      if (BigInt(candidate.amountMicroUsd) < BigInt(selected.amountMicroUsd)) selected = candidate
    }
  }

  if (BigInt(selected.amountMicroUsd) > maxMicroUsd) {
    throw new BudgetExceededError(selected.amountUsd, maxUsdStr)
  }

  return selected
}
