import { apexJson, type ApexRequestOptions } from './http.js'

export type DharmaActionKind = 'read' | 'execute' | 'network' | 'secret'
export type DharmaDomain = 'general' | 'radhika' | 'jyotish' | 'axiom' | 'shiva' | 'dfir'
export type DharmaNetworkPolicy = 'deny-all' | 'balanced' | 'allow-all'
export type DharmaGateVerdict = 'ALLOW' | 'REQUIRE_APPROVAL' | 'DENY'
export type DharmaShieldVerdict = 'NOMINAL' | 'ELEVATED' | 'CRITICAL'

export interface DharmaShieldSignals {
  scanAttempts?: number
  observedRatePerSec?: number
  baselineRatePerSec?: number
  egressBytes?: number
  unknownDstCount?: number
  totalDstCount?: number
  identityMismatchCount?: number
  totalRequests?: number
  replayHits?: number
  totalNonces?: number
  unapprovedActions?: number
  totalActions?: number
  maxCrossAgentJaccard?: number
}

export interface DharmaEvaluationInput {
  action?: DharmaActionKind
  domain?: DharmaDomain
  method?: string
  path?: string
  command?: string
  targetUrl?: string
  networkPolicy?: DharmaNetworkPolicy
  humanApproved?: boolean
  secretDetected?: boolean
  rawPayloadExposed?: boolean
  remainingMicroUsd?: number
  requestsLast60s?: number
  signals?: DharmaShieldSignals
}

export interface DharmaEvaluationReport {
  allowed: boolean
  action: DharmaActionKind
  domain: DharmaDomain
  gateVerdict: DharmaGateVerdict
  shieldVerdict: DharmaShieldVerdict
  shieldPassed: boolean
  shieldRisk: number
  secretDetected: boolean
  reasons: string[]
  failedHardGates: string[]
  commitment: string
  evaluatedAt: string
  sidecarUsed: boolean
  sidecarPolicySha256?: string | null
  sidecarDurationMs?: number | null
}

export interface DharmaShieldStatus {
  ok: boolean
  service: string
  sidecarConfigured: boolean
  failClosed: boolean
  policyMode: string
  detectors: {
    c2Ports: number[]
    java4ShellPorts: number[]
    java4ShellMinBytes: number
    hardGates: string[]
  }
  domains: string[]
}

export interface DharmaEvaluationResponse {
  ok: boolean
  evaluation: DharmaEvaluationReport
}

export async function getDharmaShieldStatus(
  options?: ApexRequestOptions,
): Promise<DharmaShieldStatus> {
  return apexJson<DharmaShieldStatus>('/api/dharma-shield/status', options)
}

export async function evaluateDharmaShield(
  input: DharmaEvaluationInput,
  options?: ApexRequestOptions,
): Promise<DharmaEvaluationResponse> {
  return apexJson<DharmaEvaluationResponse>('/api/dharma-shield/evaluate', {
    ...options,
    method: 'POST',
    body: input,
  })
}
