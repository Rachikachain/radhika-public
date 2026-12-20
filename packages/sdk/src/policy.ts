import { apexJson, type ApexRequestOptions } from './http.js'

export interface PolicyRule {
  action: 'accept' | 'reject'
  operation: string
  criteria?: Record<string, unknown>
  summary: string
}

export interface PolicySpec {
  ok: boolean
  scope: string
  description: string
  expectedRules: PolicyRule[]
  template?: Record<string, unknown>
}

export type AgentOperation =
  | 'signEvmMessage'
  | 'signEvmHash'
  | 'signEvmTypedData'
  | 'signEvmTransaction'
  | 'sendEvmTransaction'
  | 'approve'
  | 'revokeApproval'

export interface PolicyEvaluationInput {
  accountName?: string
  environment?: 'testnet' | 'mainnet'
  operation?: AgentOperation | string
  message?: string
  allowSend?: boolean
  humanConfirmed?: boolean
  mainnetEnvFlag?: string
  policy?: Record<string, unknown>
  requiredPolicyId?: string
}

export interface PolicyDecision {
  allowed: boolean
  code: string
  layer: string
  reason: string
}

export interface PolicyEvaluation {
  ok: boolean
  evaluatedAt?: string
  decision: PolicyDecision
  policyAudit?: unknown
}

export async function getPolicySpec(options?: ApexRequestOptions): Promise<PolicySpec> {
  return apexJson<PolicySpec>('/api/policy/spec', options)
}

export async function evaluatePolicy(
  input: PolicyEvaluationInput,
  options?: ApexRequestOptions,
): Promise<PolicyEvaluation> {
  return apexJson<PolicyEvaluation>('/api/policy/evaluate', {
    ...options,
    method: 'POST',
    body: input,
  })
}
