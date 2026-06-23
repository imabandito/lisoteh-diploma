/**
 * Domain types for the visual workflow builder.
 *
 * The whole builder is now backed by a single React Flow node type ("generic").
 * A node's `data.kind` discriminates **what role it plays in the pipeline**
 * (source / processor / target), while `data.provider` selects **which
 * concrete connector or processor** is used (currently only "github" or
 * "translator"). `data.config` carries provider-specific settings.
 *
 *   ┌─────────────────────┐         ┌──────────────────────┐        ┌─────────────────────┐
 *   │  kind:    source    │  edge   │  kind:    processor  │  edge  │  kind:    target    │
 *   │  provider:github    │ ──────▶ │  provider:translator │ ─────▶ │  provider:github    │
 *   │  config: GithubCfg  │         │  config: TranslCfg   │        │  config: GithubCfg  │
 *   └─────────────────────┘         └──────────────────────┘        └─────────────────────┘
 */

import type { Edge, Node } from '@xyflow/react'
import type { Execution, ExecutionLog, Workflow, WorkflowStep } from './database'

// -----------------------------------------------------------------------------
// Discriminants
// -----------------------------------------------------------------------------

export type NodeKind = 'source' | 'processor' | 'target'

/** Concrete provider keys per node kind. Extend here as new ones land. */
export const PROVIDER_OPTIONS: Record<
  NodeKind,
  ReadonlyArray<{ value: string; label: string }>
> = {
  source: [
    { value: 'github', label: 'GitHub' },
    { value: 'mock', label: 'Mock (sample JSON)' },
  ],
  processor: [{ value: 'translator', label: 'Translator' }],
  target: [
    { value: 'github', label: 'GitHub' },
    { value: 'mock', label: 'Mock (discard)' },
  ],
}

// -----------------------------------------------------------------------------
// Provider-specific config shapes
// -----------------------------------------------------------------------------

export interface GithubConnectorConfig {
  repoUrl?: string
  branch?: string
  accessToken?: string
  /** Relative path inside the repo. MVP supports a single file (JSON). */
  filePath?: string
}

export type TranslatorEngine = 'mock' | 'deepl' | 'openai'

export interface TranslatorConfig {
  sourceLanguage?: string
  targetLanguage?: string
  /** Which engine to use. Defaults to 'mock' for offline testing. */
  engine?: TranslatorEngine
}

/**
 * Loose runtime shape; the ConfigSidebar narrows on `data.provider` and casts
 * to the matching concrete type. Kept open so we can add providers without
 * touching the GenericNode component.
 */
export type ProviderConfig = Record<string, unknown>

// -----------------------------------------------------------------------------
// Node data + React Flow aliases
// -----------------------------------------------------------------------------

export interface GenericNodeData extends Record<string, unknown> {
  kind: NodeKind
  /** `null` until the user picks a provider from the in-node dropdown. */
  provider: string | null
  config: ProviderConfig
}

export type BuilderFlowNode = Node<GenericNodeData, 'generic'>
export type BuilderFlowEdge = Edge

/** Persisted snapshot — stored in `workflows.graph` as JSONB. */
export interface WorkflowGraphSnapshot {
  nodes: BuilderFlowNode[]
  edges: BuilderFlowEdge[]
}

// -----------------------------------------------------------------------------
// Hydrated DB rows (used by the dashboard, kept here for back-compat)
// -----------------------------------------------------------------------------

export interface WorkflowWithSteps extends Workflow {
  steps: WorkflowStep[]
}

export interface ExecutionWithLogs extends Execution {
  logs: ExecutionLog[]
}
