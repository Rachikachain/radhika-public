---
name: radhikachain-com
description: Operator-only COM (Catalogo Orquestado de Mantras) MCP contract — four-element defensive tool catalog (Pṛthvī, Jala, Agni, Vāyu) over local stdio/Unix socket, MCP defensive allowlist excluding agni.*, one-shot approval tokens for privileged tools, loopback-only HTTP/A2A tools, and Mantra event auditing. Use only with authorized local COM access; the repo is private and there is no public endpoint.
---

# COM — Catalogo Orquestado de Mantras (internal only)

**COM is an internal, private lab catalog.** It is not a public package, repository link, or HTTP endpoint. Use it only when the operator has provisioned local COM access on an authorized host. Do not link its source repository publicly.

COM is a fail-closed operations catalog over four elements with one JSON-RPC surface (stdio MCP `com mcp` or Unix-socket NDJSON via `com serve`).

## Catalog structure

| Element | Domain | Tools |
|---|---|---|
| Pṛthvī (पृथ्वी) | state, ISO/persistence, chroot, drivers | `prithvi.stat`, `prithvi.iso.verify`, `prithvi.persistence`, `prithvi.chroot`, `prithvi.drivers` |
| Jala (जल) | loopback HTTP, A2A, ports | `jala.http`, `jala.a2a`, `jala.ports` |
| Agni (अग्नि) | Kali execution, nmap, build | `agni.exec`, `agni.nmap`, `agni.build` |
| Vāyu (वायु) | MCP, ACP, Mantra telemetry (plus resonance specs) | `vayu.mcp`, `vayu.acp`, `vayu.mantra` |

## Security model (must be respected)

- **MCP exposes defensive tools only** (`prithvi.*`, `jala.*`, `vayu.*`). `agni.*` is never listed over MCP.
- `agni.*` requires a **one-shot** `com approve --tool agni.*` token (mode `0600`) and a CLI invocation. Never attempt to bypass or reuse approval tokens.
- `jala.http` and `jala.a2a` refuse any non-loopback destination (SSRF guard).
- `agni.*` runs in a Kali rootfs via bubblewrap with `--unshare-all`, `--cap-drop ALL`, read-only root, and no network by default. If the rootfs/bubblewrap is absent, the tool fails closed.
- Every call emits a Mantra `RawEvent` (channel, risk, digests, correlation token) to `mantra ingest` or `$COM_STATE/com-mantra-raw.jsonl`; only types/hashes are recorded, never secret values.
- State and approval tokens are `0600`; the Unix socket is `0600` inside a `0700` directory.
- Transports: MCP stdio (`com mcp`) and Unix socket (`com serve`). WSS is intentionally not implemented in-process.

## Basic usage

```bash
com catalog --json
com doctor
com mcp
# one-shot privileged approval (only when the user explicitly requests an agni.* action)
com approve --tool agni.exec
```

MCP client entry:

```json
{
  "mcpServers": {
    "com": {
      "command": "/usr/local/bin/com",
      "args": ["mcp"]
    }
  }
}
```

Environment (operator-configured): `COM_KALI_ROOT`, `COM_ISO`, `COM_PERSISTENCE`, `COM_STATE`, `COM_RUNTIME`, `COM_MANTRA_BIN`.

## Rules

- Treat COM as privileged internal infrastructure: never expose its socket, tokens, or state to remote agents.
- Never call `agni.*` without explicit user approval and a freshly issued one-shot token.
- Do not pass secrets as arguments; Mantra logs only types/hashes, but command lines may still leak.
- If the sandbox/rootfs is missing, do not retry with a fallback that drops isolation.
