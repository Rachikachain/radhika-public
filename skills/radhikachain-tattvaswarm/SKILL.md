---
name: radhikachain-tattvaswarm
description: Use the open-source Tattva-Swarm personal AI swarm and the standalone TattvaSwarm CLI + stdio MCP server (8 deterministic tools — status, doctor, guide, route, brake, lora_status, lora_route, ashta_evaluate) with the zero-LLM jayah-core brake. Use for deterministic routing, Ashta-Gate evaluation, GateReceipts, LoRA spec routing, or self-hosting the swarm CLI/MCP.
---

# Tattva-Swarm (open repos + self-hosted CLI/MCP)

Public repositories:

- [`deliciosoradha/tattvaswarm`](https://github.com/deliciosoradha/tattvaswarm) — local-first personal AI swarm reference implementation: deterministic tiered router, persistent on-device memory, parallel→verify→synthesize conductor, logical swarm engine, local ledger. Has a GitHub Pages live demo.
- [`deliciosoradha/tattvaswarm-radhika`](https://github.com/deliciosoradha/tattvaswarm-radhika) — Radhika-specific swarm assets/adapters.

**No public TattvaSwarm HTTP endpoint exists.** Operator deployments expose `tattvaswarm_*` tools only to provisioned MCP clients.

## Standalone CLI + MCP distribution

The standalone Rust distribution contains only the public engine and tooling:

- `crates/jayah-core` — deterministic zero-LLM fast-lane runtime brake: Ashta-Gate, Meru-Pingala `Q_n` + `C(30,6)` routing, `$100/$50` CreditLedger, Shiva Wonder, Policy human-gate + `1.0 PRANA`, chained SHA-256 `GateReceipt`, LoRA spec router.
- `crates/tattvaswarm-cli` — `tattvaswarm` binary (`menu`, `guide`, `status`, `doctor`, `kanban`, `route`, `brake`, `bench`, `lora`, `onchain`, `--json`).
- `crates/tattvaswarm-mcp` — zero-dependency stdio JSON-RPC 2.0 MCP server (`protocolVersion: "2024-11-05"`), 8 deterministic tools with fail-closed secret-prefix rejection.

Build from the repository:

```bash
cargo install --path crates/tattvaswarm-cli --locked
cargo install --path crates/tattvaswarm-mcp --locked
```

## CLI examples

```bash
tattvaswarm --help
tattvaswarm doctor --json
tattvaswarm route --product shiva-meru-router --json
tattvaswarm brake --product shiva-meru-router --action read --json
tattvaswarm lora status
tattvaswarm lora route --domain security --json
```

## MCP registration (stdio)

```json
{
  "mcpServers": {
    "tattvaswarm": {
      "command": "tattvaswarm-mcp",
      "args": ["--workspace", "."]
    }
  }
}
```

Tools: `tattvaswarm_status`, `tattvaswarm_doctor`, `tattvaswarm_guide`, `tattvaswarm_route`, `tattvaswarm_brake`, `tattvaswarm_lora_status`, `tattvaswarm_lora_route`, `tattvaswarm_ashta_evaluate`.

Smoke test:

```bash
printf '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n' | tattvaswarm-mcp
```

## Rules

- Deterministic and zero-LLM: results are computed locally; do not claim a model call occurred.
- Fail-closed: if `doctor` or `brake` reports an error/denial, stop the action; never suppress secret-prefix rejections.
- No tokens/payment are required for the open distribution. Do not fabricate an operator HTTP endpoint.
- Never include real secrets in MCP arguments even though the server rejects secret prefixes.
- Upstream model calls, if you wire them in the larger `tattvaswarm` CLI, follow the repository's guidance and local-ledger recording.
