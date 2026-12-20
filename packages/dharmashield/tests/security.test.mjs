// Hardened / adversarial tests for the PoK verifier.
//
// These are differential and property-based: an independent reference
// implementation (node:crypto SHA3 + BigInt only) is compared against the
// package for randomized inputs, plus boundary and tamper-evidence cases.
// Requires built dist (npm test builds first).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  buildPokReceipt,
  commitmentFromInput,
  decodeCompactTarget,
  effectiveTarget,
  isDharmaNonce,
  karmaHash,
  parseHeaderHex,
  serializeCommitment,
  verifyBlockHeader,
} from '../dist/pok.js'
import {
  RADH_CHECKPOINT,
  RADH_DHARMA_NONCE_MODULUS,
  RADH_GENESIS_NONCE,
  RADH_KARMA_ACTIVATION_TIME,
  RADH_KARMA_MAX_SCORE,
} from '../dist/constants.js'

// ── independent reference implementation ─────────────────────────────────────
function refSerializeCommitment({ karmaScore = 0, pranaBurned = 0n, validatorAgeBlocks = 0 }) {
  const b = Buffer.alloc(16)
  b.writeUInt32LE(karmaScore >>> 0, 0)
  b.writeBigUInt64LE(BigInt(pranaBurned), 4)
  b.writeUInt32LE(validatorAgeBlocks >>> 0, 12)
  return b
}
function refKarmaHash(header, commitment) {
  const l1 = createHash('sha3-256').update(header).digest()
  return createHash('sha3-256').update(Buffer.concat([l1, refSerializeCommitment(commitment)])).digest()
}
function refSetCompact(bits) {
  const nCompact = bits >>> 0
  const size = nCompact >>> 24
  let word = BigInt(nCompact & 0x007fffff)
  const target = size <= 3 ? word >> BigInt(8 * (3 - size)) : word << BigInt(8 * (size - 3))
  const negative = word !== 0n && (nCompact & 0x00800000) !== 0
  const overflow = word !== 0n && (size > 34 || (word > 0xffn && size > 33) || (word > 0xffffn && size > 32))
  return { target, negative, overflow }
}
function refEffectiveTarget(base, karmaScore) {
  const raw = BigInt(karmaScore >>> 0)
  const signed = raw >= 2n ** 31n ? raw - 2n ** 32n : raw
  if (signed < 0n) return base >> 1n
  const positive = signed > 10000n ? 10000n : signed
  let mult = 10000n + positive / 2n
  if (mult > 15000n) mult = 15000n
  return (base * mult) / 10000n
}

// deterministic PRNG (xorshift32)
function prng(seed) {
  let state = seed >>> 0 || 0x9e3779b9
  return () => {
    state ^= state << 13
    state >>>= 0
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state
  }
}

const TIP_HEADER =
  '0400002082f64238763ad12d4e546bf3301f240dd80c166742cd15ed7859a55f52312795263f7b299314e5fdb3445d3d56e6e59e8964fd1929f8eb66820b8416d9506b0b79ff9e6a00ff030200000000'

function randomHeader(rand, { time, bits, nonce } = {}) {
  const raw = Buffer.alloc(80)
  for (let i = 0; i < 80; i += 1) raw[i] = rand() & 0xff
  const view = new DataView(raw.buffer, raw.byteOffset, 80)
  if (time !== undefined) view.setUint32(68, time >>> 0, true)
  if (bits !== undefined) view.setUint32(72, bits >>> 0, true)
  if (nonce !== undefined) view.setUint32(76, nonce >>> 0, true)
  return raw
}

const BITS_POOL = [0x1d00ffff, 0x207fffff, 0x1b0404cb, 0x03000001, 0x00000000, 0x01003456, 0x04923456, 0x05009234, 0x02008000]

test('differential: KarmaHash matches an independent SHA3 implementation (300 random cases)', () => {
  const rand = prng(0x5eed1234)
  for (let i = 0; i < 300; i += 1) {
    const header = randomHeader(rand)
    const commitment = {
      karmaScore: rand(),
      pranaBurned: (BigInt(rand()) << 32n) | BigInt(rand()),
      validatorAgeBlocks: rand(),
    }
    const expected = refKarmaHash(header, commitment)
    assert.deepEqual(Buffer.from(karmaHash(header, commitment)), expected, `case ${i}`)
    assert.deepEqual(Buffer.from(serializeCommitment(commitment)), refSerializeCommitment(commitment), `commitment ${i}`)
  }
})

test('differential: compact target decoding matches the C++ SetCompact semantics', () => {
  for (const bits of BITS_POOL) {
    const ref = refSetCompact(bits)
    const got = decodeTargetSafe(bits)
    assert.equal(got.target, ref.target, `target ${bits.toString(16)}`)
    assert.equal(got.negative, ref.negative, `negative ${bits.toString(16)}`)
    assert.equal(got.overflow, ref.overflow, `overflow ${bits.toString(16)}`)
  }
})

function decodeTargetSafe(bits) {
  return decodeCompactTarget(bits)
}

test('differential: effective target matches the karma multiplier (all boundary scores)', () => {
  const base = 1n << 224n
  const scores = [0, 1, 2, 9999, 10000, 10001, 20000, RADH_KARMA_MAX_SCORE, 0x7fffffff, 0x80000000, 0xffffffff]
  for (const score of scores) {
    assert.equal(effectiveTarget(base, score), refEffectiveTarget(base, score), `score ${score}`)
  }
  // cap at 1.5x and floor at half target for negative karma
  assert.equal(effectiveTarget(base, 10000), (base * 15000n) / 10000n)
  assert.equal(effectiveTarget(base, 20000), effectiveTarget(base, 10000))
  assert.equal(effectiveTarget(base, 0xffffffff), base >> 1n)
})

test('boundary: activation switches the validation path exactly at nKarmaActivationTime', () => {
  const before = verifyBlockHeader(randomHeader(prng(1), { time: RADH_KARMA_ACTIVATION_TIME - 1, bits: 0x1d00ffff, nonce: 108 }).toString('hex'))
  const at = verifyBlockHeader(randomHeader(prng(1), { time: RADH_KARMA_ACTIVATION_TIME, bits: 0x1d00ffff, nonce: 108 }).toString('hex'))
  assert.equal(before.validationPath, 'pre-activation')
  assert.equal(before.pokRequired, false)
  assert.equal(at.validationPath, 'proof-of-karma')
  assert.equal(at.pokRequired, true)
})

test('boundary: dharma nonce accepts multiples of 108 and only the exact genesis exception', () => {
  assert.equal(isDharmaNonce(0), true)
  assert.equal(isDharmaNonce(RADH_DHARMA_NONCE_MODULUS), true)
  assert.equal(isDharmaNonce(0xffffffff - (0xffffffff % RADH_DHARMA_NONCE_MODULUS)), true)
  assert.equal(isDharmaNonce(RADH_GENESIS_NONCE), true)
  assert.notEqual(RADH_GENESIS_NONCE % RADH_DHARMA_NONCE_MODULUS, 0)
  for (const delta of [-1, 1]) {
    assert.equal(isDharmaNonce(RADH_GENESIS_NONCE + delta), false)
    assert.equal(isDharmaNonce(RADH_DHARMA_NONCE_MODULUS + delta), false)
  }
})

test('boundary: commitment inputs are range-checked and karma score wraps like the C++ cast', () => {
  assert.throws(() => commitmentFromInput({ karmaScore: 0, pranaBurned: 1n << 64n, validatorAgeBlocks: 0 }), /pranaBurned/)
  assert.throws(() => commitmentFromInput({ karmaScore: 0, pranaBurned: -1n, validatorAgeBlocks: 0 }), /pranaBurned/)
  assert.throws(() => commitmentFromInput({ karmaScore: 0, pranaBurned: 0n, validatorAgeBlocks: 2 ** 32 }), /validatorAgeBlocks/)
  assert.throws(() => commitmentFromInput({ karmaScore: 0, pranaBurned: 0n, validatorAgeBlocks: 1.5 }), /validatorAgeBlocks/)
  assert.equal(commitmentFromInput({ karmaScore: -1, pranaBurned: 0n, validatorAgeBlocks: 0 }).karmaScore, 0xffffffff)
  assert.equal(commitmentFromInput({ karmaScore: 0x1_0000_0001, pranaBurned: 0n, validatorAgeBlocks: 0 }).karmaScore, 1)
})

test('robustness: verifyBlockHeader never throws and is deterministic on random headers', () => {
  const rand = prng(0xdeadbeef)
  for (let i = 0; i < 400; i += 1) {
    const header = randomHeader(rand, {
      time: RADH_KARMA_ACTIVATION_TIME + ((rand() % 2_000_000) - 1_000_000),
      bits: BITS_POOL[rand() % BITS_POOL.length],
      nonce: rand(),
    }).toString('hex')
    const commitment = { karmaScore: rand() >>> 0, pranaBurned: BigInt(rand()), validatorAgeBlocks: rand() >>> 0 }
    const a = verifyBlockHeader(header, { commitment })
    const b = verifyBlockHeader(header, { commitment })
    assert.equal(typeof a.ok, 'boolean')
    assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), `case ${i}`)
    if (a.validationPath === 'proof-of-karma' && a.reasons.length === 0) {
      assert.equal(a.ok, true)
      assert.ok(BigInt('0x' + a.karmaHash) <= BigInt(a.effectiveTarget))
    }
  }
  assert.throws(() => verifyBlockHeader('zz'.repeat(80)), /non-hex/)
  const short = verifyBlockHeader('00'.repeat(79))
  assert.equal(short.ok, false)
  assert.ok(short.reasons.length > 0)
})

test('tamper evidence: every receipt field is bound to its verdict', () => {
  const hex = randomHeader(prng(7), { time: RADH_KARMA_ACTIVATION_TIME + 30, bits: 0x207fffff, nonce: 108 }).toString('hex')
  const variants = [
    verifyBlockHeader(hex),
    verifyBlockHeader(hex, { commitment: { karmaScore: 1, pranaBurned: 0n, validatorAgeBlocks: 0 } }),
    verifyBlockHeader(hex, { commitment: { karmaScore: 0, pranaBurned: 1n, validatorAgeBlocks: 0 } }),
    verifyBlockHeader(hex, { commitment: { karmaScore: 0, pranaBurned: 0n, validatorAgeBlocks: 1 } }),
    verifyBlockHeader(randomHeader(prng(7), { time: RADH_KARMA_ACTIVATION_TIME + 31, bits: 0x207fffff, nonce: 108 }).toString('hex')),
  ]
  const receipts = variants.map(buildPokReceipt)
  const hashes = receipts.map((r) => r.receiptHash)
  assert.equal(new Set(hashes).size, hashes.length, 'receipt collisions across distinct verdicts')
  receipts.forEach((r) => {
    assert.match(r.receiptHash, /^[0-9a-f]{64}$/)
    assert.equal(r.network, 'radh-mainnet')
    assert.equal(r.version, 'dharmashield-pok-receipt/1')
  })
})

test('checkpoint vector: the real archived tip header hashes to the pinned checkpoint', () => {
  const ver = verifyBlockHeader(TIP_HEADER)
  assert.equal(ver.headerHash, RADH_CHECKPOINT.hash)
  assert.equal(ver.validationPath, 'pre-activation')
  assert.equal(ver.pokRequired, false)
  assert.equal(ver.time, RADH_CHECKPOINT.time)
  assert.equal(ver.nonce, RADH_CHECKPOINT.nonce)
  assert.equal(ver.bits, RADH_CHECKPOINT.bits)
  const parsed = parseHeaderHex(TIP_HEADER)
  assert.equal(parsed.version, 0x20000004)
  assert.equal(parsed.previousBlockHashDisplay, '952731525fa55978ed15cd4267160cd80d241f30f36b544e2dd13a763842f682')
  assert.equal(parsed.merkleRootDisplay, '0b6b50d916840b8266ebf82919fd64899ee5e6563d5d44b3fde51493297b3f26')
})
