/**
 * Edge-Function-side mirror of the relevant `src/types/workflow.ts` types.
 * Kept in sync by hand; both sides serialize/deserialize via JSONB so a
 * missing optional field is non-fatal.
 */

export type NodeKind = 'source' | 'processor' | 'target'

export interface GithubConnectorConfig {
  repoUrl?: string
  branch?: string
  accessToken?: string
  filePath?: string
}

export type TranslatorEngine = 'mock' | 'deepl' | 'openai'

export interface TranslatorConfig {
  sourceLanguage?: string
  targetLanguage?: string
  engine?: TranslatorEngine
}

export interface GenericNodeData {
  kind: NodeKind
  provider: string | null
  config: Record<string, unknown>
}

export interface FlowNode {
  id: string
  type: 'generic'
  position: { x: number; y: number }
  data: GenericNodeData
}

export interface FlowEdge {
  id?: string
  source: string
  target: string
}

export interface WorkflowGraphSnapshot {
  nodes: FlowNode[]
  edges: FlowEdge[]
}

/** Payload that flows along edges between provider handlers. */
export interface FilePayload {
  /** Path inside the source repo (informational; the target may rewrite it). */
  path: string
  /** Parsed JSON content (the only format MVP supports). */
  content: unknown
}
