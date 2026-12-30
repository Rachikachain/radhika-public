# PRANA Compute Challenge (public, test ledger)

Estado: **en vivo** (fail-closed). **Sin valor monetario. Sin mint on-chain.**

## Endpoints (cluster público)

- `GET http://139.144.213.131:30787/prana/status`
- `GET http://139.144.213.131:30787/prana/challenge?n=64`
- `POST http://139.144.213.131:30787/prana/submit` body: `{"id":"<challengeId>","resultHash":"<sha256>"}`

## Qué verifica el servidor

1. Emite un reto determinista (`matmul-sha256-v1`): matrices `A,B` de `n×n` (int32, rango -1000..1000) derivadas por seed.
2. El cliente calcula `C = A×B` (WebGPU o CPU fallback) y envía `sha256` de los bytes little-endian int32 de `C`.
3. El servidor recomputa y compara. Si coincide, devuelve recibo de **ledger de prueba**:

```json
{"ok":true,"verified":true,"receipt":{"type":"prana-test-compute-receipt-v1","credit":1,"unit":"PRANA_TEST_CREDIT","monetaryValue":null,"onChainMinted":false}}
```

## Demo local

Abre `docs/prana-challenge-demo.html` en un navegador (WebGPU si está disponible; si no, CPU). El endpoint por defecto es el NodePort público.

## Seguridad / alcance

- No promete valor monetario de PRANA.
- No acuña tokens on-chain.
- Reto de un solo uso con TTL.
- El crédito es de prueba.
