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

test('peer-source paginates /explorer/headers when /chain/tip is trimmed, then syncs incrementally', async () => {
  const window = await buildWindow({ baseHeight: 500, count: 6 })
  const headers = window.headers.map((h) => ({ ...h }))
  let tip = window.tip
  const requested = []
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (url.pathname === '/chain/tip') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        checkpoint: window.checkpoint,
        tip,
        headers: [headers[headers.length - 1]],
        headersSinceCheckpoint: headers.length - 1,
        source: 'rpc',
        verified: true,
        errors: [],
      }))
      return
    }
    if (url.pathname === '/explorer/headers') {
      const start = Number(url.searchParams.get('start'))
      const count = Number(url.searchParams.get('count'))
      requested.push([start, count])
      const slice = headers
        .filter((h) => h.height >= start && h.height < start + count)
        .map((h) => ({ height: h.height, hash: h.hash, headerHex: h.headerHex }))
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, checkpoint: window.checkpoint, headers: slice }))
      return
    }
    res.writeHead(404)
    res.end('{}')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    const { fetchChainWindow } = await import('../dist/peer.js')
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
      maxHeaders: 2,
    }
    const synced = await fetchChainWindow(config, null)
    assert.equal(synced.errors.length, 0)
    assert.equal(synced.tip.verified, true)
    assert.equal(synced.headers.length, 6)
    assert.equal(synced.headers[0].height, 500)
    assert.deepEqual(requested, [[500, 2], [502, 2], [504, 2]])

    // Extend the chain by two blocks; incremental sync must only fetch new heights.
    let prev = tip.hash
    for (let i = 0; i < 2; i += 1) {
      const h = makeHeader({ prevDisplay: prev, time: RADH_KARMA_ACTIVATION_TIME + (7 + i) * 600 })
      const entry = { height: 506 + i, headerHex: h.hex, hash: h.hash }
      headers.push(entry)
      prev = h.hash
      tip = {
        height: entry.height,
        hash: entry.hash,
        headerHex: entry.hex,
        time: entry.time,
        bits: entry.bits,
        nonce: entry.nonce,
        path: 'proof-of-karma',
        pokRequired: true,
        verified: true,
      }
    }
    requested.length = 0
    const extended = await fetchChainWindow(config, synced)
    assert.equal(extended.errors.length, 0)
    assert.equal(extended.tip.height, 507)
    assert.equal(extended.tip.verified, true)
    assert.deepEqual(extended.headers.map((h) => h.height), [506, 507])
    assert.deepEqual(requested, [[506, 2]])
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

async function withRpcChain(chain, fn) {
  const byHeight = new Map(chain.map((h) => [h.height, h]))
  const byHash = new Map(chain.map((h) => [h.hash, h]))
  const requestedHeights = []
  let tipHeight = chain[chain.length - 1].height
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      const request = JSON.parse(body)
      const respond = (result) => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '1.0', id: request.id, result }))
      }
      const fail = (code, message) => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '1.0', id: request.id, error: { code, message } }))
      }
      if (request.method === 'getblockchaininfo') {
        return respond({ chain: 'main', blocks: tipHeight, headers: tipHeight, bestblockhash: byHeight.get(tipHeight).hash })
      }
      const height = Number(request.params?.[0])
      if (request.method === 'getblockhash') {
        const entry = byHeight.get(height)
        if (!entry) return fail(-8, 'Block height out of range')
        return respond(entry.hash)
      }
      if (request.method === 'getblockheader') {
        const entry = byHash.get(String(request.params?.[0]))
        if (!entry) return fail(-5, 'Block not found')
        requestedHeights.push(entry.height)
        return respond(entry.hex)
      }
      return fail(-32601, 'Method not found')
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    return await fn({
      url: `http://127.0.0.1:${port}`,
      requestedHeights,
      setTip: (height) => { tipHeight = height },
      addBlock: (entry) => {
        chain.push(entry)
        byHeight.set(entry.height, entry)
        byHash.set(entry.hash, entry)
      },
    })
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

async function buildRpcChain({ baseHeight = 500, count = 6 } = {}) {
  const headers = []
  let prev = '11'.repeat(32)
  for (let i = 0; i < count; i += 1) {
    const h = makeHeader({ prevDisplay: prev, time: RADH_KARMA_ACTIVATION_TIME + i * 600 })
    headers.push({ height: baseHeight + i, ...h })
    prev = h.hash
  }
  return headers
}

test('RPC sync catches up in bounded chunks past maxHeaders', async () => {
  const chain = await buildRpcChain({ baseHeight: 500, count: 5 })
  await withRpcChain(chain, async ({ url }) => {
    const { fetchRpcWindow } = (await import('../dist/peer.js')).__peerInternals
    const config = {
      peerId: 'test',
      keysFile: '/dev/null',
      listenHost: '127.0.0.1',
      listenPort: 0,
      pollMs: 1000,
      checkpointHeight: 500,
      checkpointHash: chain[0].hash,
      activationTime: RADH_KARMA_ACTIVATION_TIME,
      source: 'rpc',
      rpcUrl: url,
      rpcUser: '',
      rpcPass: '',
      maxHeaders: 2,
    }
    // 5 blocks since checkpoint > maxHeaders=2 would have failed under the old cap.
    const synced = await fetchRpcWindow(config)
    assert.equal(synced.errors.length, 0)
    assert.equal(synced.tip.height, 504)
    assert.equal(synced.tip.hash, chain[4].hash)
    assert.equal(synced.headersSinceCheckpoint, 4)
    assert.equal(synced.tip.verified, true)
  })
})

test('RPC incremental sync extends only new headers and rejects a bad parent', async () => {
  const chain = await buildRpcChain({ baseHeight: 600, count: 7 })
  await withRpcChain(chain, async ({ url, requestedHeights, setTip, addBlock }) => {
    const { fetchRpcWindow } = (await import('../dist/peer.js')).__peerInternals
    const config = {
      peerId: 'test',
      keysFile: '/dev/null',
      listenHost: '127.0.0.1',
      listenPort: 0,
      pollMs: 1000,
      checkpointHeight: 600,
      checkpointHash: chain[0].hash,
      activationTime: RADH_KARMA_ACTIVATION_TIME,
      source: 'rpc',
      rpcUrl: url,
      rpcUser: '',
      rpcPass: '',
      maxHeaders: 16,
    }
    setTip(602)
    const first = await fetchRpcWindow(config)
    assert.equal(first.tip.height, 602)
    assert.deepEqual(first.headers.map((h) => h.height), [600, 601, 602])
    requestedHeights.length = 0

    // Same tip: cached window is returned without fetching headers.
    const unchanged = await fetchRpcWindow(config, first)
    assert.equal(unchanged, first)
    assert.equal(requestedHeights.length, 0)

    // Tip advances by 4: only 603..606 are fetched and linked to the previous tip.
    setTip(606)
    const extended = await fetchRpcWindow(config, first)
    assert.equal(extended.errors.length, 0)
    assert.equal(extended.tip.height, 606)
    assert.equal(extended.tip.verified, true)
    assert.deepEqual(extended.headers.map((h) => h.height), [603, 604, 605, 606])
    assert.equal(extended.headersSinceCheckpoint, 6)
    assert.deepEqual(requestedHeights, [603, 604, 605, 606])

    // A PoK-valid header whose parent does not match the previous tip fails closed.
    const bad = makeHeader({ prevDisplay: '22'.repeat(32), time: RADH_KARMA_ACTIVATION_TIME + 7 * 600 })
    addBlock({ height: 607, ...bad })
    setTip(607)
    const broken = await fetchRpcWindow(config, extended)
    assert.equal(broken.tip.verified, false)
    assert.ok(broken.errors.some((err) => err.includes('parent hash mismatch')))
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
