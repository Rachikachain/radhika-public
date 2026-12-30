#!/usr/bin/env bash
set -euo pipefail

# RadhikaChain public installer (fail-closed, no secrets).
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/Rachikachain/radhika-public/main/scripts/install.sh | bash -s -- peer
#   curl -fsSL https://raw.githubusercontent.com/Rachikachain/radhika-public/main/scripts/install.sh | bash -s -- node
#   curl -fsSL https://raw.githubusercontent.com/Rachikachain/radhika-public/main/scripts/install.sh | bash -s -- status
#
# Commands:
#   peer    Run a read-only DharmaShield PoK verifier against the public explorer (no local node).
#   node    Run a RADH mainnet node (docker) + local DharmaShield peer bridge.
#   status  Show public tip/quorum from the explorer + karma hub.

RADH_IMAGE="${RADH_IMAGE:-docker.io/delideli333/radhika-chain:krttika-v4.5-softfork}"
RADH_DATA_DIR="${RADH_DATA_DIR:-$HOME/.radhika-chain}"
RADH_P2P_PORT="${RADH_P2P_PORT:-8108}"
RADH_RPC_PORT="${RADH_RPC_PORT:-8332}"
EXPLORER_URL="${EXPLORER_URL:-http://139.144.213.131:30787}"
HUB_URL="${HUB_URL:-}"  # empty = no heartbeat posting
PEER_ID="${PEER_ID:-$(hostname -s 2>/dev/null || echo radhika-peer)}"
LISTEN="${LISTEN:-127.0.0.1:18787}"
DHARMASHIELD_VERSION="${DHARMASHIELD_VERSION:-0.2.0}"

need() { command -v "$1" >/dev/null 2>&1 || { echo "missing required command: $1" >&2; exit 1; }; }

cmd_status() {
  need curl
  echo "== RADH public explorer tip =="
  curl -fsS --max-time 15 "$EXPLORER_URL/explorer/tip" | python3 -m json.tool | sed -n '1,60p'
  echo
  echo "== DharmaShield quorum (karma hub) =="
  curl -fsS --max-time 15 "https://radhikachain.xyz/api/dharma-shield/karma" | python3 -m json.tool | sed -n '1,80p'
  echo
  echo "== Public P2P WS bridge (RADH v4.5+ wire magic 52414448) =="
  echo "   ws://139.144.213.131:30787/p2p  (WebSocket <-> RADH P2P TCP)"
  echo "   Tip HTTP: $EXPLORER_URL/chain/tip"
}

cmd_peer() {
  need npx
  mkdir -p "$RADH_DATA_DIR/dharmashield"
  KEYS="$RADH_DATA_DIR/dharmashield/keys.json"
  if [ ! -f "$KEYS" ]; then
    echo "== generating local DharmaShield key (local-only, never posted without hub) =="
    npx -y "@radhikachain/dharmashield@${DHARMASHIELD_VERSION}" keygen --peer-id "$PEER_ID" --key-file "$KEYS"
  fi
  echo "== starting read-only DharmaShield peer =="
  echo "   source: $EXPLORER_URL (PoK-verified explorer headers)"
  echo "   listen: http://$LISTEN/status"
  echo "   hub:    ${HUB_URL:-disabled (--no-hub)}"
  HUB_ARGS=()
  if [ -z "$HUB_URL" ]; then
    HUB_ARGS+=(--no-hub)
  else
    HUB_ARGS+=(--hub-url "$HUB_URL")
  fi
  exec npx -y "@radhikachain/dharmashield@${DHARMASHIELD_VERSION}" peer \
    --peer-id "$PEER_ID" \
    --keys-file "$KEYS" \
    --source peer \
    --source-url "$EXPLORER_URL" \
    --listen "$LISTEN" \
    --poll-ms 60000 \
    --max-headers 1024 \
    "${HUB_ARGS[@]}"
}

cmd_node() {
  need docker
  mkdir -p "$RADH_DATA_DIR/data"
  echo "== RADH mainnet node (docker) =="
  echo "   image: $RADH_IMAGE"
  echo "   data:  $RADH_DATA_DIR/data"
  echo "   p2p:   0.0.0.0:$RADH_P2P_PORT  rpc(localhost): 127.0.0.1:$RADH_RPC_PORT"
  echo
  echo "This starts a public RADH node. It does NOT mine, does NOT expose RPC publicly,"
  echo "and does NOT require any private key or token."
  echo
  docker pull "$RADH_IMAGE"
  exec docker run --rm -it \
    --name radhika-node \
    -p "${RADH_P2P_PORT}:8108" \
    -p "127.0.0.1:${RADH_RPC_PORT}:8332" \
    -v "$RADH_DATA_DIR/data:/var/lib/radhika" \
    "$RADH_IMAGE" \
    -datadir=/var/lib/radhika \
    -port=8108 -listen=1 -server=1 -rpcport=8332 \
    -rpcbind=0.0.0.0 -rpcallowip=127.0.0.1 -rpcallowip=172.16.0.0/12 \
    -txindex=1 -printtoconsole
}

usage() {
  cat <<USAGE
RadhikaChain installer (public, no secrets)

Commands:
  status   Show public PoK-verified tip and DharmaShield quorum
  peer     Run a read-only DharmaShield verifier (npx, no local RADH node)
  node     Run a RADH mainnet node container (docker)

Examples:
  curl -fsSL https://raw.githubusercontent.com/Rachikachain/radhika-public/main/scripts/install.sh | bash -s -- status
  curl -fsSL https://raw.githubusercontent.com/Rachikachain/radhika-public/main/scripts/install.sh | bash -s -- peer
  curl -fsSL https://raw.githubusercontent.com/Rachikachain/radhika-public/main/scripts/install.sh | bash -s -- node

Env:
  RADH_IMAGE, RADH_DATA_DIR, RADH_P2P_PORT, RADH_RPC_PORT, EXPLORER_URL, HUB_URL, PEER_ID, LISTEN, DHARMASHIELD_VERSION
USAGE
}

case "${1:-}" in
  status) cmd_status ;;
  peer)   cmd_peer ;;
  node)   cmd_node ;;
  ""|-h|--help|help) usage ;;
  *) echo "unknown command: $1" >&2; usage; exit 2 ;;
esac
