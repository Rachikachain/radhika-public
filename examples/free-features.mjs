#!/usr/bin/env node
// Free feature tour — no wallet, no payment, no signing.
// Run: node examples/free-features.mjs
import {
  evaluateDharmaShield,
  evaluatePolicy,
  getAgentCard,
  getDharmaShieldStatus,
  getPolicySpec,
  getRouterModels,
  getRouterStatus,
  invokeA2ASkill,
  planRouter,
} from '@radhikachain/sdk'

const spec = await getPolicySpec()
console.log(
  `policy spec: scope=${spec.scope} rules=${spec.expectedRules.length}`,
)

const allowed = await evaluatePolicy({
  accountName: 'rad-agent',
  environment: 'testnet',
  operation: 'signEvmMessage',
  message: 'radhika-agent/policy-check:v1',
})
console.log(
  `policy testnet signEvmMessage: allowed=${allowed.decision.allowed} code=${allowed.decision.code}`,
)

const blocked = await evaluatePolicy({
  accountName: 'rad-agent',
  environment: 'mainnet',
  operation: 'signEvmHash',
})
console.log(
  `policy mainnet signEvmHash: allowed=${blocked.decision.allowed} code=${blocked.decision.code}`,
)

const dharmaStatus = await getDharmaShieldStatus()
console.log(
  `dharma-shield: failClosed=${dharmaStatus.failClosed} domains=${dharmaStatus.domains.length} hardGates=${dharmaStatus.detectors.hardGates.length}`,
)

const dharma = await evaluateDharmaShield({
  action: 'network',
  domain: 'general',
  targetUrl: 'https://example.com',
  command: 'curl https://example.com',
})
console.log(
  `dharma evaluate: allowed=${dharma.evaluation.allowed} gate=${dharma.evaluation.gateVerdict} shield=${dharma.evaluation.shieldVerdict} commitment=${dharma.evaluation.commitment.slice(0, 12)}…`,
)

const models = await getRouterModels()
console.log(`router models: ${models.data.map((m) => m.id).join(', ')}`)

const routerStatus = await getRouterStatus()
console.log(
  `router status: allowPaid=${routerStatus.allowPaid} fallbackToFree=${routerStatus.fallbackToFree} maxUsdPerCall=${routerStatus.budget.maxUsdPerCall}`,
)

const plan = await planRouter({ prompt: 'Summarize Arc intent policy' })
console.log(
  `router plan: alias=${plan.alias} complexity=${plan.complexity} candidates=${plan.candidates.length}`,
)

const card = await getAgentCard()
console.log(`agent card: name=${card.name} version=${card.version}`)

const a2a = await invokeA2ASkill('policy.evaluate', {
  accountName: 'rad-agent',
  environment: 'testnet',
  operation: 'signEvmMessage',
  message: 'radhika-agent/policy-check:v1',
})
const artifact = a2a.result?.artifacts?.[0]?.parts?.[0]?.data
console.log(
  `a2a policy.evaluate: state=${a2a.result?.status?.state} allowed=${artifact?.decision?.allowed}`,
)

const snapshot = await invokeA2ASkill('arc.snapshot')
const snapData = snapshot.result?.artifacts?.[0]?.parts?.[0]?.data
console.log(
  `a2a arc.snapshot: state=${snapshot.result?.status?.state} ok=${snapData?.ok} error=${snapData?.error ?? 'none'}`,
)
