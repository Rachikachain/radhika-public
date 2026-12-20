// HMAC binding with the DharmaGate trust domain.
//
// This is an *additional* authentication layer for peer attestations: the
// per-peer ECDSA key proves identity, while the gate HMAC proves the sender is
// part of the DharmaGate trust domain that shares DHARMA_HMAC_SECRET. The HMAC
// secret is never logged, never committed, and never sent to the hub.
//
// The MAC input is a canonical JSON (sorted keys) of the payload without the
// `gateHmac` field, so field order does not matter.

export interface GateHmac {
  alg: 'HMAC-SHA256'
  tag: string
}

function b64u(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64uDecode(value: string): Uint8Array {
  const pad = value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4))
  return new Uint8Array(Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64'))
}

/** Deterministic JSON with recursively sorted object keys. */
export function canonicalJson(value: unknown): string {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {}
      for (const key of Object.keys(v as Record<string, unknown>).sort()) {
        out[key] = walk((v as Record<string, unknown>)[key])
      }
      return out
    }
    return v
  }
  return JSON.stringify(walk(value))
}

/** Bytes covered by the gate HMAC: canonical payload without `gateHmac`. */
export function gateHmacBytes(payload: Record<string, unknown>): Uint8Array {
  const { gateHmac: _omit, ...rest } = payload
  return new TextEncoder().encode(canonicalJson(rest))
}

async function importHmacKey(secret: string | Uint8Array): Promise<CryptoKey> {
  const raw = typeof secret === 'string' ? new TextEncoder().encode(secret) : secret
  if (raw.length === 0) throw new Error('empty HMAC secret')
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

export async function computeGateHmac(
  secret: string | Uint8Array,
  payload: Record<string, unknown>,
): Promise<GateHmac> {
  const key = await importHmacKey(secret)
  const tag = await crypto.subtle.sign('HMAC', key, gateHmacBytes(payload) as BufferSource)
  return { alg: 'HMAC-SHA256', tag: b64u(new Uint8Array(tag)) }
}

export async function verifyGateHmac(
  secret: string | Uint8Array,
  payload: Record<string, unknown>,
  gateHmac: unknown,
): Promise<boolean> {
  const candidate = gateHmac as GateHmac | undefined
  if (!candidate || candidate.alg !== 'HMAC-SHA256' || typeof candidate.tag !== 'string') return false
  let tag: Uint8Array
  try {
    tag = b64uDecode(candidate.tag)
  } catch {
    return false
  }
  try {
    const key = await importHmacKey(secret)
    return await crypto.subtle.verify('HMAC', key, tag as BufferSource, gateHmacBytes(payload) as BufferSource)
  } catch {
    return false
  }
}
