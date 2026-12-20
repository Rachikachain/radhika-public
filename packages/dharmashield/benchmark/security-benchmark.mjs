#!/usr/bin/env node
// External black-box security benchmark runner.
// Usage: node benchmark/security-benchmark.mjs [--base-url https://radhikachain.xyz] [--json] [--timeout-ms 20000]
import { runSecurityBenchmark, formatBenchmarkReport } from '../dist/benchmark.js'

const argv = process.argv.slice(2)
const flag = (name) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 ? argv[i + 1] : undefined
}
const baseUrl = flag('base-url') || process.env.DHARMA_BASE_URL || 'https://radhikachain.xyz'
const timeoutMs = Number(flag('timeout-ms') || 20000)
const report = await runSecurityBenchmark({ baseUrl, timeoutMs })
if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2))
else console.log(formatBenchmarkReport(report))
process.exitCode = report.summary.fail === 0 ? 0 : 1
