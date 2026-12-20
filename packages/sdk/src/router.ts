import { apexJson, type ApexRequestOptions } from './http.js'

export interface RouterModel {
  id: string
  object: string
  owned_by: string
}

export interface RouterModels {
  object: 'list'
  data: RouterModel[]
  domains: string[]
}

export interface RouterBudget {
  maxUsdPerCall: number
  dailyCapUsd: number
  dayKey: string
  dailySpendUsd: number
}

export interface RouterBackend {
  id: string
  tier: string
  model: string
  endpointHost: string | null
  configured: boolean
  available: boolean
  estCostPer1kUsd: number
  ewmaMs: number
  dedicatedHealthy: boolean
  cooldownRemainingSec: number
  notes: string | null
}

export interface RouterStatus {
  ok: boolean
  service: string
  upstreamBridgeConfigured: boolean
  allowPaid: boolean
  fallbackToFree: boolean
  budget: RouterBudget
  domains: string[]
  aliases: string[]
  backends: RouterBackend[]
}

export interface RouterChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface RouterPlanInput {
  prompt?: string
  messages?: RouterChatMessage[]
  model?: string
  domain?: string
  max_tokens?: number
  tools?: unknown[]
  maxUsd?: number
  allowPaid?: boolean
  fallbackToFree?: boolean
  strictPaid?: boolean
  simulateAllConfigured?: boolean
  simulateDedicatedHealthy?: boolean
  simulateBreakerIds?: string[]
}

export interface RouterPlanCandidate {
  id: string
  tier: string
  model: string
  estimatedCostUsd: number
  ewmaMs: number
  budgetCheckReason: string
}

export interface RouterPlan {
  ok: boolean
  alias: string
  complexity: string
  estimatedTokens: number
  reason: string
  domainPromptApplied?: string | null
  budget: RouterBudget
  candidates: RouterPlanCandidate[]
}

export async function getRouterModels(options?: ApexRequestOptions): Promise<RouterModels> {
  return apexJson<RouterModels>('/api/router/models', options)
}

export async function getRouterStatus(options?: ApexRequestOptions): Promise<RouterStatus> {
  return apexJson<RouterStatus>('/api/router/status', options)
}

export async function planRouter(
  input: RouterPlanInput = {},
  options?: ApexRequestOptions,
): Promise<RouterPlan> {
  return apexJson<RouterPlan>('/api/router/plan', {
    ...options,
    method: 'POST',
    body: input,
  })
}
