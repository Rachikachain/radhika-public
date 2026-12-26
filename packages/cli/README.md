# @radhikachain/cli

Zero-secret CLI (`radhika`) for RadhikaChain paid/free agent resources, free control-plane features, and live BTC node telemetry.

- **Published:** `0.2.0` on npm (verified 2026-12-26)
- **Repository:** `0.2.0` — same release; includes the free feature commands below

```bash
npx -y @radhikachain/cli catalog --free-only
npx -y @radhikachain/cli inspect /recursos/signals     # decode 402, no payment
npx -y @radhikachain/cli free /recursos/muestra/signals
npx -y @radhikachain/cli btc-status
npx -y @radhikachain/cli health
npx -y @radhikachain/cli call /recursos/signals --max-spend 0.02 --dry-run
```

## Free feature commands (`0.2.0`)

```bash
radhika policy-spec
radhika policy-evaluate --body '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'
radhika dharma-status
radhika dharma-evaluate --body '{"action":"network","domain":"general","targetUrl":"https://example.com","command":"curl https://example.com"}'
radhika router-models
radhika router-status
radhika router-plan --body '{"prompt":"Summarize Arc intent policy"}'
radhika agent-card
radhika a2a policy.evaluate --input '{"accountName":"rad-agent","environment":"testnet","operation":"signEvmMessage","message":"radhika-agent/policy-check:v1"}'
```

Fail-closed defaults: `--max-spend` / `RADHIKA_MAX_SPEND_USD` default to `0`, so no paid request can proceed without an explicit budget. Real payments additionally require `--tempo-bin` / `RADHIKA_TEMPO_BIN` or your own SDK signer.

Full command reference: [`docs/cli.md`](https://github.com/Rachikachain/radhika-public/blob/main/docs/cli.md)
