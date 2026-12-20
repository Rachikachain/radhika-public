// Deterministic Proof-of-Karma verification for RADH (mainnet).
//
// This module mirrors the v4.5.1 consensus code in
// /mnt/radhika-chain/radhika-build-src/src/consensus/karma_engine.cpp and
// src/pow.cpp / src/test/karma_tests.cpp. It is a read-only validator: it does
// not mine, fetch, broadcast, or sign anything.
//
// Coverage / honesty notes (also in README):
// - Post-activation blocks use CheckProofOfKarma with a zeroed commitment
//   (the consensus path in pow.cpp does not decode the karma fields from the
//   header). An explicit commitment can still be passed for attestation /
//   comparison, but do not treat it as the consensus path unless the header
//   is actually checked with a zero commitment.
// - Pre-activation blocks (header.time < nKarmaActivationTime) use the
//   legacy PoW path. In RADH v4.5.1 this path is intentionally bypassed
//   (CheckProofOfWork always returns true), so a pre-activation header is
//   accepted as consensus-valid by the fork and is NOT PoK-proven.

import { createHash } from 'node:crypto'
import { sha3_256 } from '@noble/hashes/sha3.js'
import {
  RADH_DHARMA_NONCE_MODULUS,
  RADH_GENESIS_NONCE,
  RADH_KARMA_ACTIVATION_TIME,
  RADH_KARMA_MAX_SCORE,
  RADH_POW_LIMIT,
} from './constants.js'

export const HEADER_BYTES = 80

export interface KarmaCommitment {
  karmaScore: number | string
  pranaBurned: number | bigint | string
  validatorAgeBlocks: number
}

export interface ParsedHeader {
  raw: Uint8Array
  version: number
  previousBlockHashDisplay: string
  merkleRootDisplay: string
  time: number
  bits: number
  nonce: number
}

export interface SerializedCommitment {
  karmaScore: number
  pranaBurned: string
  validatorAgeBlocks: number
}

export type PublicHeader = Omit<ParsedHeader, 'raw'> & { rawHex: string }

export interface PokVerification {
  ok: boolean
  pokRequired: boolean
  validationPath: 'pre-activation' | 'proof-of-karma'
  activationTime: number
  reasons: string[]
  headerHash: string
  header?: PublicHeader
  karmaHash?: string
  karmaHashRaw?: string
  effectiveTarget?: string
  targetBase?: string
  commitment?: SerializedCommitment
  nonce?: number
  time?: number
  bits?: string
  preActivationNote?: string
  notes?: string[]
}

export interface RequiredCommitment {
  karmaScore: number
  pranaBurned: bigint
  validatorAgeBlocks: number
}

export interface PokReceipt {
  version: 'dharmashield-pok-receipt/1'
  network: typeof import('./constants.js').RADH_NETWORK
  valid: boolean
  pokRequired: boolean
  validationPath: 'pre-activation' | 'proof-of-karma'
  activationTime: number
  headerHash: string
  time: number
  bits: string
  nonce: number
  commitment: { karmaScore: number; pranaBurned: string; validatorAgeBlocks: number }
  karmaHash?: string
  effectiveTarget?: string
  targetBase?: string
  checks?: string[]
  receiptHash: string
  notes: string[]
}

export function reverseBytes(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i += 1) out[i] = bytes[bytes.length - 1 - i]
  return out
}

export function bytesToHex(bytes: Uint8Array | Buffer): string {
  return Buffer.from(bytes).toString('hex')
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase().replace(/^0x/, '')
  if (clean.length % 2 !== 0) throw new Error('hex must have an even number of characters')
  if (!/^[0-9a-f]*$/.test(clean)) throw new Error('hex contains non-hex characters')
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

export function bytesToDisplayHash(bytes: Uint8Array): string {
  return bytesToHex(reverseBytes(bytes))
}

export function serializeCommitment(commitment: RequiredCommitment): Uint8Array {
  const out = new Uint8Array(16)
  const v = bytesOfU32LE(commitment.karmaScore >>> 0)
  out.set(v, 0)
  const ppb = bytesOfBigU64LE(commitment.pranaBurned)
  out.set(ppb, 4)
  const v2 = bytesOfU32LE(commitment.validatorAgeBlocks >>> 0)
  out.set(v2, 12)
  return out
}

function bytesOfU32LE(value: number): Uint8Array {
  const v = value >>> 0
  return new Uint8Array([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff])
}

function bytesOfBigU64LE(value: bigint): Uint8Array {
  if (value < 0n || value > (1n << 64n) - 1n) throw new Error('pranaBurned out of range')
  const out = new Uint8Array(8)
  let rest = value
  for (let i = 0; i < 8; i += 1) {
    out[i] = Number(rest & 0xffn)
    rest >>= 8n
  }
  return out
}

export function commitmentFromInput(input: KarmaCommitment): RequiredCommitment {
  const karmaScore = Number(input.karmaScore ?? 0)
  if (!Number.isFinite(karmaScore)) throw new Error('karmaScore must be a finite number or string')
  const karmaScoreU32 = Math.floor(karmaScore) >>> 0
  const pranaBurnedRaw = input.pranaBurned ?? 0
  const pranaBurned = typeof pranaBurnedRaw === 'bigint' ? pranaBurnedRaw : BigInt(String(pranaBurnedRaw).trim() || '0')
  if (pranaBurned < 0n || pranaBurned > (1n << 64n) - 1n) throw new Error('pranaBurned out of range')
  const validatorAgeBlocks = Number(input.validatorAgeBlocks ?? 0)
  if (!Number.isInteger(validatorAgeBlocks) || validatorAgeBlocks < 0 || validatorAgeBlocks > 0xffffffff) {
    throw new Error('validatorAgeBlocks must be an integer in [0, 2^32-1]')
  }
  return { karmaScore: karmaScoreU32, pranaBurned, validatorAgeBlocks }
}

export function hashHeader(header: Uint8Array): Buffer {
  const d1 = createHash('sha256').update(header).digest()
  return createHash('sha256').update(d1).digest()
}

export function headerHashDisplay(header: Uint8Array): string {
  return bytesToDisplayHash(hashHeader(header))
}

export function karmaHash(header: Uint8Array, commitment: RequiredCommitment): Uint8Array {
  const layer1 = sha3_256(header)
  const comm = serializeCommitment(commitment)
  const combo = new Uint8Array(layer1.length + comm.length)
  combo.set(layer1, 0)
  combo.set(comm, layer1.length)
  return sha3_256(combo)
}

export function karmaHashDisplay(header: Uint8Array, commitment: RequiredCommitment): string {
  return bytesToDisplayHash(karmaHash(header, commitment))
}

export function parseHeaderHex(hex: string): ParsedHeader {
  const raw = hexToBytes(hex)
  if (raw.length !== HEADER_BYTES) throw new Error(`header must be 80 bytes, got ${raw.length}`)
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  const version = view.getUint32(0, true)
  const previousBlockHashDisplay = bytesToDisplayHash(raw.slice(4, 36))
  const merkleRootDisplay = bytesToDisplayHash(raw.slice(36, 68))
  const time = view.getUint32(68, true)
  const bits = view.getUint32(72, true)
  const nonce = view.getUint32(76, true)
  return { raw, version, previousBlockHashDisplay, merkleRootDisplay, time, bits, nonce }
}

/** Mirrors arith_uint256::SetCompact: returns decoded big integer, plus negative/overflow flags. */
export function decodeCompactTarget(bits: number): { target: bigint; negative: boolean; overflow: boolean } {
  const nCompact = bits >>> 0
  const size = (nCompact >>> 24) & 0xff
  const word = nCompact & 0x007fffff
  let target: bigint
  if (size <= 3) {
    target = BigInt(word >>> (8 * (3 - size)))
  } else {
    target = BigInt(word) << BigInt(8 * (size - 3))
  }
  const negative = word !== 0 && (nCompact & 0x00800000) !== 0
  const overflow = word !== 0 && (size > 34 || (word > 0xff && size > 33) || (word > 0xffff && size > 32))
  return { target, negative, overflow }
}

export function effectiveTarget(baseTarget: bigint, karmaScore: number | bigint | string): bigint {
  const scoreRaw = typeof karmaScore === 'bigint' ? karmaScore : BigInt(Math.floor(Number(karmaScore || 0)) >>> 0)
  const score = scoreRaw >= (1n << 31n) ? scoreRaw - (1n << 32n) : scoreRaw
  if (score < 0n) {
    return baseTarget >> 1n
  }
  const positive = score > BigInt(RADH_KARMA_MAX_SCORE) ? BigInt(RADH_KARMA_MAX_SCORE) : score
  const multiplier = 10000n + (positive / 2n)
  const capped = multiplier > 15000n ? 15000n : multiplier
  return (baseTarget * capped) / 10000n
}

export function isDharmaNonce(nonce: number): boolean {
  const n = nonce >>> 0
  if (n === RADH_GENESIS_NONCE) return true
  return n % RADH_DHARMA_NONCE_MODULUS === 0
}

export function karmaScoreFromCommitment(commitment: RequiredCommitment): bigint {
  const u32 = commitment.karmaScore >>> 0
  return u32 >= 0x80000000 ? BigInt(u32) - (1n << 32n) : BigInt(u32)
}

export function verifyBlockHeader(
  hex: string,
  opts?: { commitment?: KarmaCommitment; activationTime?: number; karmaHashBytes?: Uint8Array },
): PokVerification {
  const activationTime = opts?.activationTime ?? RADH_KARMA_ACTIVATION_TIME
  const reasons: string[] = []
  const notes: string[] = []
  const rawCommitment = opts?.commitment ?? { karmaScore: 0, pranaBurned: 0n, validatorAgeBlocks: 0 }
  const commitment = commitmentFromInput(rawCommitment)
  const rawHash = headerHashDisplay(hexToBytes(hex))
  const verification: PokVerification = {
    ok: false,
    pokRequired: false,
    validationPath: 'pre-activation',
    activationTime,
    reasons,
    headerHash: rawHash,
    commitment: {
      karmaScore: commitment.karmaScore,
      pranaBurned: commitment.pranaBurned.toString(),
      validatorAgeBlocks: commitment.validatorAgeBlocks,
    },
    notes,
  }

  let parsed: ParsedHeader
  try {
    parsed = parseHeaderHex(hex)
    const { raw: _raw, ...publicFields } = parsed
    verification.header = { ...publicFields, rawHex: bytesToHex(_raw) }
  } catch (err: any) {
    reasons.push(err?.message ?? 'invalid header')
    return verification
  }
  verification.time = parsed.time
  verification.bits = hexOfU32(parsed.bits)
  verification.nonce = parsed.nonce

  if (parsed.time < activationTime) {
    verification.validationPath = 'pre-activation'
    verification.pokRequired = false
    verification.ok = true
    verification.preActivationNote =
      'Block predates PoK activation: v4.5.1 uses the legacy PoW path for pre-activation blocks (CheckProofOfWork is bypassed in the RADH fork, so the header cannot be PoK-proven here).'
    notes.push(verification.preActivationNote)
    return verification
  }

  verification.validationPath = 'proof-of-karma'
  verification.pokRequired = true

  if (!isDharmaNonce(parsed.nonce)) reasons.push(`dharma nonce violation: ${parsed.nonce}`)

  const decoded = decodeCompactTarget(parsed.bits)
  verification.targetBase = decoded.target.toString()
  if (decoded.negative || decoded.overflow || decoded.target === 0n) {
    reasons.push('invalid nBits')
  }

  if (parsed.time < activationTime - 60 || parsed.time < 0) {
    // unreachable, kept for clarity
  }

  if (reasons.length > 0) return verification

  const effective = effectiveTarget(decoded.target, commitment.karmaScore)
  verification.effectiveTarget = effective.toString()
  if (effective === 0n) {
    reasons.push('effective target zero (HYBRID-like)')
    return verification
  }

  const commBytes = serializeCommitment(commitment)
  const digest = opts?.karmaHashBytes ?? karmaHash(parsed.raw, commitment)
  const karmaHashInt = bytesAsLittleEndianBigInt(digest)
  if (karmaHashInt > effective) {
    reasons.push('insufficient proof of karma')
    return verification
  }

  verification.ok = true
  verification.karmaHash = bytesToDisplayHash(digest)
  verification.karmaHashRaw = bytesToHex(digest)
  return verification
}

export function buildPokReceipt(ver: PokVerification): PokReceipt {
  const headerHash = ver.headerHash
  const time = ver.time ?? 0
  const bits = ver.bits ?? '0'.repeat(8)
  const nonce = ver.nonce ?? 0
  const commitment = ver.commitment ?? { karmaScore: 0, pranaBurned: '0', validatorAgeBlocks: 0 }
  const receiptBody = {
    version: 'dharmashield-pok-receipt/1' as const,
    network: 'radh-mainnet' as const,
    valid: ver.ok === true,
    pokRequired: ver.pokRequired,
    validationPath: ver.validationPath,
    activationTime: ver.activationTime,
    headerHash,
    time,
    bits,
    nonce,
    commitment: {
      karmaScore: commitment.karmaScore,
      pranaBurned: commitment.pranaBurned,
      validatorAgeBlocks: commitment.validatorAgeBlocks,
    },
    karmaHash: ver.karmaHash,
    effectiveTarget: ver.effectiveTarget,
    targetBase: ver.targetBase,
    checks: ver.ok ? ['proof-of-karma'] : ver.validationPath === 'pre-activation' ? ['pre-activation-legacy'] : [],
  }
  const receiptHash = createHash('sha256').update(JSON.stringify(receiptBody)).digest('hex')
  return {
    version: 'dharmashield-pok-receipt/1',
    network: 'radh-mainnet',
    valid: ver.ok === true,
    pokRequired: ver.pokRequired,
    validationPath: ver.validationPath,
    activationTime: ver.activationTime,
    headerHash,
    time,
    bits,
    nonce,
    commitment: {
      karmaScore: commitment.karmaScore,
      pranaBurned: commitment.pranaBurned.toString(),
      validatorAgeBlocks: commitment.validatorAgeBlocks,
    },
    karmaHash: ver.karmaHash,
    effectiveTarget: ver.effectiveTarget,
    targetBase: ver.targetBase,
    checks: ver.ok ? ['proof-of-karma'] : ver.validationPath === 'pre-activation' ? ['pre-activation-legacy'] : [],
    receiptHash,
    notes: ver.notes ?? [],
  }
}

export function bytesAsLittleEndianBigInt(digest: Uint8Array): bigint {
  let result = 0n
  for (let i = digest.length - 1; i >= 0; i -= 1) {
    result = (result << 8n) | BigInt(digest[i])
  }
  return result
}

function hexOfU32(value: number): string {
  return (value >>> 0).toString(16).padStart(8, '0')
}
