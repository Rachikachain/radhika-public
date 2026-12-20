// Unit tests for DharmaShield PoK. Built dist is required first (npm run build).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  verifyBlockHeader,
  buildPokReceipt,
  decodeCompactTarget,
  effectiveTarget,
  isDharmaNonce,
  karmaHashDisplay,
  parseHeaderHex,
  serializeCommitment,
} from '../dist/pok.js'
import { RADH_KARMA_ACTIVATION_TIME, RADH_GENESIS_NONCE } from '../dist/constants.js'
import { sha3_256 } from '@noble/hashes/sha3.js'

function headerHex({ version = 1, time = 0, bits = 0x1d00ffff, nonce = 0, prev = 0, merkle = 0 } = {}) {
  const raw = new Uint8Array(80)
  const view = new DataView(raw.buffer)
  view.setUint32(0, version >>> 0, true)
  if (merkle === 0) raw.fill(0, 36, 68)
  else { for (let i = 0; i < 32; i += 1) raw[36 + i] = merkle & 0xff }
  if (prev === 0) raw.fill(0, 4, 36)
  else { for (let i = 0; i < 32; i += 1) raw[4 + i] = prev & 0xff }
  view.setUint32(68, time >>> 0, true)
  view.setUint32(72, bits >>> 0, true)
  view.setUint32(76, nonce >>> 0, true)
  return Buffer.from(raw).toString('hex')
}

function compactHex(bits) {
  return (bits >>> 0).toString(16).padStart(8, '0')
}

test('isDharmaNonce accepts multiples of 108 and genesis nonce', () => {
  assert.equal(isDharmaNonce(0), true)
  assert.equal(isDharmaNonce(108), true)
  assert.equal(isDharmaNonce(216), true)
  assert.equal(isDharmaNonce(RADH_GENESIS_NONCE), true)
  assert.equal(isDharmaNonce(107), false)
  assert.equal(isDharmaNonce(109), false)
})

test('decodeCompactTarget decodes bit pattern and flags', () => {
  const dec = decodeCompactTarget(0x1d00ffff)
  assert.equal(dec.negative, false)
  assert.equal(dec.overflow, false)
  const base = dec.target
  assert.ok(base > 0n)
  assert.equal(decodeCompactTarget(0x00200000).target, 0n)
})

test('effectiveTarget follows karma multiplier rules', () => {
  const base = 1n << 200n
  assert.equal(effectiveTarget(base, 0), base)
  assert.equal(effectiveTarget(base, 10000), (base * 15000n) / 10000n)
  assert.equal(effectiveTarget(base, 20000), (base * 15000n) / 10000n)
  const low = effectiveTarget(base, 1000)
  const mid = effectiveTarget(base, 5000)
  const high = effectiveTarget(base, 10000)
  assert.ok(low > base)
  assert.ok(mid > low)
  assert.ok(high > mid)
  const penalized = effectiveTarget(base, 0xffffffff) // signed -1
  assert.equal(penalized, base >> 1n)
})

test('parseHeaderHex decodes all 80-byte header fields', () => {
  const hex = headerHex({ version: 0x20000004, time: 1790812800, bits: 0x1d00ffff, nonce: 216 })
  const parsed = parseHeaderHex(hex)
  assert.equal(parsed.version, 0x20000004)
  assert.equal(parsed.time, 1790812800)
  assert.equal(parsed.bits, 0x1d00ffff)
  assert.equal(parsed.nonce, 216)
})

test('pre-activation header validates through legacy path (not PoK)', () => {
  const hex = headerHex({ time: RADH_KARMA_ACTIVATION_TIME - 1, bits: 0x1d00ffff, nonce: 108 })
  const ver = verifyBlockHeader(hex)
  assert.equal(ver.ok, true)
  assert.equal(ver.pokRequired, false)
  assert.equal(ver.validationPath, 'pre-activation')
  assert.equal(ver.reasons.length, 0)
  assert.equal(ver.headerHash.length, 64)
})

test('post-activation header passes deterministic PoK with zero commitment', () => {
  // Easy (non-powLimit-clamped) target: CheckProofOfKarma only validates SetCompact,
  // so search a dharma nonce whose KarmaHash falls under the effective target.
  let found = null
  for (let nonce = 0; nonce <= 108 * 400; nonce += 108) {
    const hex = headerHex({ time: RADH_KARMA_ACTIVATION_TIME, bits: 0x207fffff, nonce })
    const ver = verifyBlockHeader(hex, { commitment: { karmaScore: 0, pranaBurned: 0n, validatorAgeBlocks: 0 } })
    if (ver.ok) { found = { hex, ver }; break }
  }
  assert.ok(found, 'expected at least one dharma nonce to satisfy PoK at 0x207fffff')
  assert.equal(found.ver.validationPath, 'proof-of-karma')
  assert.equal(found.ver.pokRequired, true)
  assert.equal(found.ver.reasons.length, 0)
  assert.equal(found.ver.karmaHash.length, 64)
  assert.ok(BigInt('0x' + found.ver.karmaHash) <= BigInt(found.ver.effectiveTarget))
})

test('post-activation rejects non-dharma nonce', () => {
  const hex = headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 1, bits: 0x1d00ffff, nonce: 1 })
  const ver = verifyBlockHeader(hex)
  assert.equal(ver.ok, false)
  assert.ok(ver.reasons.some((r) => r.includes('dharma nonce')))
})

test('post-activation rejects invalid bits', () => {
  const hex = headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 1, bits: 0x00000003, nonce: 108 })
  const ver = verifyBlockHeader(hex)
  assert.equal(ver.ok, false)
  assert.equal(ver.validationPath, 'proof-of-karma')
  assert.ok(ver.reasons.some((r) => r.includes('invalid nBits')))
})

test('verification is deterministic: same header, same verdict & receipt', () => {
  const hex = headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 100, bits: 0x1d00ffff, nonce: 108 })
  const a = verifyBlockHeader(hex, { commitment: { karmaScore: 42, pranaBurned: 1n, validatorAgeBlocks: 7 } })
  const b = verifyBlockHeader(hex, { commitment: { karmaScore: 42, pranaBurned: 1n, validatorAgeBlocks: 7 } })
  assert.deepEqual(a.karmaHash, b.karmaHash)
  assert.deepEqual(a.effectiveTarget, b.effectiveTarget)
  const receiptA = buildPokReceipt(a)
  const receiptB = buildPokReceipt(b)
  assert.equal(receiptA.receiptHash, receiptB.receiptHash)
})

test('serializeCommitment encodes 16-byte little-endian layout', () => {
  const buf = serializeCommitment({ karmaScore: 5000, pranaBurned: 0x0102030405060708n, validatorAgeBlocks: 144 })
  assert.equal(buf.length, 16)
  assert.deepEqual([...buf.slice(0, 4)], [0x88, 0x13, 0x00, 0x00])
  assert.deepEqual([...buf.slice(4, 12)], [0x08, 0x07, 0x06, 0x05, 0x04, 0x03, 0x02, 0x01])
  assert.deepEqual([...buf.slice(12, 16)], [0x90, 0x00, 0x00, 0x00])
})

test('receipt exposes algorithm/activation details', () => {
  const hex = headerHex({ time: RADH_KARMA_ACTIVATION_TIME + 10, bits: 0x1d00ffff, nonce: 0 })
  const ver = verifyBlockHeader(hex)
  const receipt = buildPokReceipt(ver)
  assert.equal(receipt.network, 'radh-mainnet')
  assert.equal(receipt.activationTime, RADH_KARMA_ACTIVATION_TIME)
  assert.ok(receipt.receiptHash.length === 64)
})

test('SHA3-256 matches the NIST vector and OpenSSL', () => {
  const digest = Buffer.from(sha3_256(new TextEncoder().encode('abc'))).toString('hex')
  assert.equal(digest, '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532')
  const openssl = createHash('sha3-256').update('abc').digest('hex')
  assert.equal(digest, openssl)
})

test('KarmaHash composition equals SHA3(SHA3(header) || commitment) via OpenSSL', () => {
  const header = new Uint8Array(80).fill(7)
  const commitment = { karmaScore: 1234, pranaBurned: 99n, validatorAgeBlocks: 5 }
  const expected = createHash('sha3-256')
    .update(Buffer.concat([
      createHash('sha3-256').update(header).digest(),
      Buffer.from(serializeCommitment(commitment)),
    ]))
    .digest('hex')
  assert.equal(karmaHashDisplay(header, commitment), Buffer.from(expected, 'hex').reverse().toString('hex'))
})
