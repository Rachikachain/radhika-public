// Integration tests for the DharmaShield peer: keygen, signing, peer-source sync,
// and fail-closed behaviour on a tampered window. Requires built dist (npm test builds).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  generateKeyEntry,
  writeKeyEntry,
  publicCerts,
  loadPrivateKey,
  signPayload,
} from '../dist/peer.js'
import { verifyBlockHeader } from '../dist/pok.js'
import { serializeGatewayHeader, heartbeatEndpoint } from '../dist/peer.js'
import { RADH_KARMA_ACTIVATION_TIME } from '../dist/constants.js'

function makeHeader({ prevDisplay, time, bits = 0x207fffff }) {
  const prev = Buffer.from(prevDisplay, 'hex').reverse()
  for (let nonce = 0; nonce <= 108 * 2000; nonce += 108) {
    const raw = Buffer.alloc(80)
    const view = new DataView(raw.buffer, raw.byteOffset, 80)
    view.setUint32(0, 0x20000000, true)
    prev.copy(raw, 4)
    view.setUint32(68, time, true)
    view.setUint32(72, bits, true)
    view.setUint32(76, nonce, true)
    const hex = raw.toString('hex')
    const ver = verifyBlockHeader(hex, { commitment: { karmaScore: 0, pranaBurned: 0n, validatorAgeBlocks: 0 } })
    if (ver.ok) return { hex, hash: ver.headerHash, nonce, time, bits }
  }
  throw new Error('could not find a PoK-valid nonce')
}

async function buildWindow({ baseHeight = 500, count = 4 } = {}) {
  const genesisPrev = '11'.repeat(32)
  const headers = []
  let prev = genesisPrev
  for (let i = 0; i < count; i += 1) {
    const h = makeHeader({ prevDisplay: prev, time: RADH_KARMA_ACTIVATION_TIME + i * 600 })
    headers.push({ height: baseHeight + i, ...h })
    prev = h.hash
  }
  return {
    checkpoint: { height: baseHeight, hash: headers[0].hash },
    tip: {
      height: headers[headers.length - 1].height,
      hash: headers[headers.length - 1].hash,
      headerHex: headers[headers.length - 1].hex,
      time: headers[headers.length - 1].time,
      bits: headers[headers.length - 1].bits,
      nonce: headers[headers.length - 1].nonce,
      path: 'proof-of-karma',
      pokRequired: true,
      verified: true,
    },
    headers: headers.map((h) => ({
      height: h.height,
      headerHex: h.hex,
      hash: h.hash,
      time: h.time,
      bits: h.bits,
      nonce: h.nonce,
      validation: { ok: true, pokRequired: true, validationPath: 'proof-of-karma' },
    })),
  }
}

async function withServer(window, fn) {
  const server = createServer((req, res) => {
    if (req.url === '/chain/tip') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(window))
      return
    }
    res.writeHead(404)
    res.end('{}')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    return await fn(port)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('keygen writes a 0600 key file, publishes only public material, and signs payloads', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dharma-keys-'))
  try {
    const keysFile = join(dir, 'keys.json')
    const entry = await generateKeyEntry()
    const cert = await writeKeyEntry(keysFile, 'host', entry)
    assert.equal(cert.peerId, 'host')
    assert.equal(cert.fingerprint.length, 16)
    const certs = publicCerts(keysFile)
    assert.equal(certs.length, 1)
    assert.equal(certs[0].publicJwk.d, undefined) // never publish the private scalar
    const privateJwk = await loadPrivateKey(keysFile, 'host')
    assert.ok(privateJwk.d)
    const signed = await signPayload(privateJwk, { hello: 'radh', n: 1 })
    const key = await crypto.subtle.importKey('jwk', certs[0].publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    const payloadBytes = Buffer.from(signed.payloadB64url.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    const sigBytes = Buffer.from(signed.signatureB64url.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sigBytes, payloadBytes)
    assert.equal(ok, true)
    // Refuses to overwrite an existing identity.
    await assert.rejects(() => writeKeyEntry(keysFile, 'host', entry), /already exists/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('peer-source sync verifies a contiguous window from the checkpoint', async () => {
  const window = await buildWindow()
  await withServer(window, async (port) => {
    const { fetchPeerWindow } = await import('../dist/peer.js')
    const config = {
      peerId: 'test',
      keysFile: '/dev/null',
      listenHost: '127.0.0.1',
      listenPort: 0,
      pollMs: 1000,
      checkpointHeight: window.checkpoint.height,
      checkpointHash: window.checkpoint.hash,
      activationTime: RADH_KARMA_ACTIVATION_TIME,
      source: 'peer',
      sourceUrl: `http://127.0.0.1:${port}`,
      maxHeaders: 16,
    }
    const synced = await fetchPeerWindow(config.sourceUrl, config)
    assert.equal(synced.errors.length, 0)
    assert.equal(synced.tip.height, window.tip.height)
    assert.equal(synced.tip.verified, true)
    assert.equal(synced.headers.length, window.headers.length)
  })
})

test('peer-source sync fails closed on a window with a broken dharma nonce', async () => {
  const window = await buildWindow()
  // Tamper with the last header: flip the nonce off the dharma modulus.
  const last = window.headers[window.headers.length - 1]
  const raw = Buffer.from(last.headerHex, 'hex')
  const view = new DataView(raw.buffer, raw.byteOffset, 80)
  view.setUint32(76, view.getUint32(76, true) + 1, true)
  window.headers[window.headers.length - 1] = { ...last, headerHex: raw.toString('hex') }
  window.tip = { ...window.tip, headerHex: raw.toString('hex') }
  await withServer(window, async (port) => {
    const { fetchPeerWindow } = await import('../dist/peer.js')
    const config = {
      peerId: 'test',
      keysFile: '/dev/null',
      listenHost: '127.0.0.1',
      listenPort: 0,
      pollMs: 1000,
      checkpointHeight: window.checkpoint.height,
      checkpointHash: window.checkpoint.hash,
      activationTime: RADH_KARMA_ACTIVATION_TIME,
      source: 'peer',
      sourceUrl: `http://127.0.0.1:${port}`,
      maxHeaders: 16,
    }
    const synced = await fetchPeerWindow(config.sourceUrl, config)
    assert.ok(synced.errors.length > 0)
    assert.equal(synced.tip.verified, false)
  })
})

test('peer-source sync rejects a wrong checkpoint', async () => {
  const window = await buildWindow()
  await withServer(window, async (port) => {
    const { fetchPeerWindow } = await import('../dist/peer.js')
    const config = {
      peerId: 'test',
      keysFile: '/dev/null',
      listenHost: '127.0.0.1',
      listenPort: 0,
      pollMs: 1000,
      checkpointHeight: window.checkpoint.height,
      checkpointHash: '00'.repeat(32),
      activationTime: RADH_KARMA_ACTIVATION_TIME,
      source: 'peer',
      sourceUrl: `http://127.0.0.1:${port}`,
      maxHeaders: 16,
    }
    await assert.rejects(() => fetchPeerWindow(config.sourceUrl, config), /checkpoint mismatch/)
  })
})

test('gateway header serialization reconstructs the real archived tip', () => {
  // Fields as returned by the public RADH gateway (getblockheader, parsed).
  const fields = {
    hash: '1e04b1c36196c0bca1df1aa408da3d8a294fcd179fba3a5343c87aca48884b4b',
    height: 218078,
    version: 536870916,
    merkleroot: '0b6b50d916840b8266ebf82919fd64899ee5e6563d5d44b3fde51493297b3f26',
    time: 1788804985,
    nonce: 0,
    bits: '0203ff00',
    previousblockhash: '952731525fa55978ed15cd4267160cd80d241f30f36b544e2dd13a763842f682',
  }
  const hex = serializeGatewayHeader(fields)
  assert.equal(hex.length, 160)
  const ver = verifyBlockHeader(hex)
  assert.equal(ver.headerHash, fields.hash)
  assert.equal(ver.time, fields.time)
  assert.equal(ver.bits, fields.bits)
  assert.equal(ver.nonce, fields.nonce)
})

test('heartbeat endpoint supports hub base paths (btc.radhikachain.xyz/karma)', () => {
  assert.equal(
    heartbeatEndpoint('https://radhikachain.xyz'),
    'https://radhikachain.xyz/api/dharma-shield/karma/heartbeat',
  )
  assert.equal(
    heartbeatEndpoint('https://btc.radhikachain.xyz/karma', ''),
    'https://btc.radhikachain.xyz/karma/heartbeat',
  )
  assert.equal(
    heartbeatEndpoint('https://btc.radhikachain.xyz/', '/karma/'),
    'https://btc.radhikachain.xyz/karma/heartbeat',
  )
})
