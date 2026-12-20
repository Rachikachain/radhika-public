---
name: radhikachain-jayah
description: Install and use Jayah (open-core deterministic runtime security for AI agents) locally — Python SDK, CLI (jayah doctor/route/memory/swarm run/code run), and stdio MCP server (jayah_status, jayah_route, jayah_memory_add, jayah_memory_search, jayah_swarm_run, jayah_code_run) with the DharmaGate deterministic brake. Use for local agent guardrails, tiered routing, persistent local memory, or running a swarm without a public endpoint.
---

# Jayah open-core (local tooling, not a public HTTP endpoint)

Repository (public): `https://github.com/Rachikachain/jayah-public`

Jayah is the open-core SDK, CLI, and MCP server for deterministic runtime security ("the brake pedal for AI agents"): tiered LLM routing, local persistent memory, swarm orchestration, sandboxed code execution, and the DharmaGate deterministic guardrail spec (`agent-guardrails/`).

There is **no Jayah HTTP route on radhikachain.xyz**. Run it locally or in your own environment.

## Install

```bash
pip install git+https://github.com/Rachikachain/jayah-public.git
```

Configure your model backend as described in the repository README before routing real prompts.

## CLI

```bash
jayah doctor                       # env + backend health (never fakes OK)
jayah route "summarize this repo"  # route one prompt through the tiered router
jayah memory add "deploy freeze on Fridays" --tags policy
jayah memory search "deploy freeze"
jayah swarm run tasks.json         # parallel workers -> verify -> synthesize
jayah code run "python3 -m pytest -q"   # run code in hardened sandbox
jayah mcp                          # serve MCP tools over stdio
```

## MCP tools (stdio)

`jayah_status`, `jayah_route`, `jayah_memory_add`, `jayah_memory_search`, `jayah_swarm_run`, `jayah_code_run`.

```json
{
  "mcpServers": {
    "jayah": {
      "command": "jayah",
      "args": ["mcp"]
    }
  }
}
```

## DharmaGate brake

Before an approved action runs, DharmaGate enforces a deterministic policy (see `agent-guardrails/` in the repo). Treat a denied action as final; do not rephrase commands to bypass it.

## Rules

- Read the repository's "What is verified, what is not" section before quoting performance numbers.
- Local memory stays on the machine; do not export it into shared contexts without user consent.
- `jayah code run` executes real code in a sandbox — only run commands the user approved.
- Never paste API keys or secrets into prompts, memory entries, or issue reports.
