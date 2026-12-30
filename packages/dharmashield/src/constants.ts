// Public RADH/Dharma spec constants. These values mirror
// /mnt/radhika-chain/radhika-build-src/src/consensus/params.h (mainnet)
// and src/consensus/karma_set_theory.h. No secrets here.

export const RADH_NETWORK = 'radh-mainnet' as const

/** 2026-10-01T00:00:00Z — PoK activation time (post pre-activation historical chain). */
export const RADH_KARMA_ACTIVATION_TIME = 1790812800

/** Genesis block nonce exception (not a multiple of 108). */
export const RADH_GENESIS_NONCE = 1996090516

export const RADH_DHARMA_NONCE_MODULUS = 108
export const RADH_KARMA_MAX_SCORE = 10000
export const RADH_POW_LIMIT = BigInt('0x00000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff')
/** RADH v4.5+ P2P wire magic ("RADH" = 0x52414448); v4.3 used the legacy 0xfcbdb4d9 block magic. */
export const RADH_MAGIC_HEX = '52414448'
/** Public PoK explorer + WebSocket P2P bridge served by the dharma-peer NodePort. */
export const EXPLORER_PUBLIC_URL = 'http://139.144.213.131:30787'
export const RADH_DEFAULT_PORT = 8108
export const RADH_BECH32_HRP = 'radh'

/** Genesis block hash (display form). */
export const RADH_GENESIS_HASH = '00000000367efa345a130ec8944e80fe3cc3d675543f8500c0f085184a4be5a7'

/** Pinned current RADH checkpoint at time of writing (archived chain tip). */
export const RADH_CHECKPOINT = {
  height: 218078,
  hash: '1e04b1c36196c0bca1df1aa408da3d8a294fcd179fba3a5343c87aca48884b4b',
  time: 1788804985,
  bits: '0203ff00',
  nonce: 0,
} as const

export const PEER_SPEC = 'dharmashield-peer/1' as const

export const PEER_FRESH_SECONDS = 120
export const PEER_HEARTBEAT_TTL_SECONDS = 300
export const PEER_QUORUM_THRESHOLD = 5 // floor(2*6/3)+1 for 6 authorized peers
export const PEER_EXPECTED_IDS = [
  'host',
  'node0',
  'edge-ap-south',
  'edge-br-gru',
  'edge-de-fra-2',
  'edge-us-ord',
] as const

export type PeerId = (typeof PEER_EXPECTED_IDS)[number]

export const PUBLIC_DASHBOARD_URL = 'https://radhikachain.xyz'
export const BASE_PUBLIC_URL = 'https://radhikachain.xyz'
export const KARMA_ENDPOINT_PATH = '/api/dharma-shield/karma'
/** Primary public hub (in-cluster Postgres hub via the BTC gateway). */
export const KARMA_PUBLIC_BASE = 'https://btc.radhikachain.xyz/karma'
export const KARMA_HEARTBEAT_PATH = '/api/dharma-shield/karma/heartbeat'
export const KARMA_VERIFY_PATH = '/api/dharma-shield/karma/verify'
