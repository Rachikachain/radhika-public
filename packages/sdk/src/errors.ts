export class RadhikaError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = new.target.name
    this.code = code
  }
}

export class InvalidChallengeError extends RadhikaError {
  constructor(message: string) {
    super('INVALID_402_CHALLENGE', message)
  }
}

export class BudgetExceededError extends RadhikaError {
  readonly requiredUsd: string
  readonly maxSpendUsd: string

  constructor(requiredUsd: string, maxSpendUsd: string, detail?: string) {
    super(
      'BUDGET_EXCEEDED',
      detail ?? `Required payment $${requiredUsd} USD exceeds configured maxSpendUsd $${maxSpendUsd} (fail-closed)`,
    )
    this.requiredUsd = requiredUsd
    this.maxSpendUsd = maxSpendUsd
  }
}

export class UntrustedPayToError extends RadhikaError {
  readonly recipient: string

  constructor(recipient: string, allowed: string[]) {
    super(
      'UNTRUSTED_PAY_TO',
      `Recipient "${recipient}" is not in allowedPayTos [${allowed.join(', ')}] (fail-closed)`,
    )
    this.recipient = recipient
  }
}

export class MissingSignerError extends RadhikaError {
  constructor(rail: string) {
    super(
      'MISSING_SIGNER',
      `Payment of rail "${rail}" requires an explicit signer or configured Tempo CLI wallet (fail-closed; no payment attempted)`,
    )
  }
}

export class TransportError extends RadhikaError {
  readonly status?: number

  constructor(message: string, status?: number) {
    super('TRANSPORT_ERROR', message)
    this.status = status
  }
}
