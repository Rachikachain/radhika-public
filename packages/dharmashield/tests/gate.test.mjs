// HMAC binding with the DharmaGate trust domain. Requires built dist.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import { canonicalJson, computeGateHmac, gateHmacBytes, verifyGateHmac } from '../dist/gate.js'

const SECRET = 'test-gate-secret-not-a-real-key'

test('canonicalJson sorts object keys recursively without changing arrays', () => {
  assert.equal(canonicalJson({ b: 1, a: 2 }), '{"a":2,"b":1}')
  assert.equal(canonicalJson({ z: [{ y: 1, x: 2 }], a: true }), '{"a":true,"z":[{"x":2,"y":1}]}')
  assert.equal(canonicalJson(null), 'null')
  assert.equal(canonicalJson([2, 1]), '[2,1]')
})

test('gate HMAC matches an independent node:crypto HMAC over the canonical bytes', async () => {
  for (let i = 0; i < 20; i += 1) {
    const payload = {
      peerId: 'host',
      sentAt: new Date(1700000000000 + i).toISOString(),
      state: i % 2 ? 'synced' : 'degraded',
      n: i,
      tip: i % 3 ? null : { height: 218078 + i, hash: randomBytes(32).toString('hex') },
    }
    const expected = createHmac('sha256', SECRET).update(Buffer.from(gateHmacBytes(payload))).digest('base64url')
    const computed = await computeGateHmac(SECRET, payload)
    assert.equal(computed.alg, 'HMAC-SHA256')
    assert.equal(computed.tag, expected)
  }
})

test('verifyGateHmac accepts a valid tag and rejects tampering, wrong secret and malformed tags', async () => {
  const payload = { peerId: 'host', state: 'synced', tip: { height: 218078 } }
  const hmac = await computeGateHmac(SECRET, payload)
  assert.equal(await verifyGateHmac(SECRET, payload, hmac), true)
  assert.equal(await verifyGateHmac(SECRET, { ...payload, state: 'degraded' }, hmac), false)
  assert.equal(await verifyGateHmac('another-secret', payload, hmac), false)
  assert.equal(await verifyGateHmac(SECRET, payload, { alg: 'HMAC-SHA256', tag: 'not base64!' }), false)
  assert.equal(await verifyGateHmac(SECRET, payload, { alg: 'HMAC-MD5', tag: hmac.tag }), false)
  assert.equal(await verifyGateHmac(SECRET, payload, undefined), false)
})

test('the gateHmac field itself is excluded from the MAC input', async () => {
  const payload = { peerId: 'host', n: 1 }
  const a = await computeGateHmac(SECRET, payload)
  const b = await computeGateHmac(SECRET, { ...payload, gateHmac: a })
  assert.equal(a.tag, b.tag)
  assert.equal(Buffer.from(gateHmacBytes({ ...payload, gateHmac: a })).toString(), Buffer.from(gateHmacBytes(payload)).toString())
})
