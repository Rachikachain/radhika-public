# @radhikachain/cli

CLI (`radhika`) for inspecting 402 payment challenges, reading free RadhikaChain samples, querying `wss://btc.radhikachain.xyz/ws`, and executing fail-closed paid requests.

```bash
radhika catalog --free-only
radhika parse-402 /recursos/signals
radhika free /recursos/muestra/signals
radhika btc-status
radhika health
radhika call /recursos/signals --max-spend 0.02 --dry-run
```
