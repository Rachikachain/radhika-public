import { apexJson, type ApexRequestOptions } from './http.js'

export interface AgentCardSkill {
  id: string
  name?: string
  description?: string
  [key: string]: unknown
}

export interface AgentCard {
  name: string
  description?: string
  url?: string
  homepageUrl?: string
  version?: string
  protocolVersion?: string
  skills?: AgentCardSkill[]
  [key: string]: unknown
}

export interface A2ATaskArtifactPart {
  kind?: string
  data?: unknown
  text?: string
}

export interface A2ATaskArtifact {
  artifactId?: string
  name?: string
  parts?: A2ATaskArtifactPart[]
}

export interface A2ATaskResult {
  id?: string
  contextId?: string
  kind?: string
  status?: { state?: string; timestamp?: string; message?: string }
  artifacts?: A2ATaskArtifact[]
}

export interface A2ASkillResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: A2ATaskResult
  error?: { code: number; message: string; data?: unknown }
}

export async function getAgentCard(options?: ApexRequestOptions): Promise<AgentCard> {
  return apexJson<AgentCard>('/.well-known/agent.json', options)
}

export async function invokeA2ASkill(
  skill: string,
  input: Record<string, unknown> = {},
  options?: ApexRequestOptions,
): Promise<A2ASkillResponse> {
  return apexJson<A2ASkillResponse>('/api/a2a', {
    ...options,
    method: 'POST',
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'message/send',
      params: { skill, input },
    },
  })
}
