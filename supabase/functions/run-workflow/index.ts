// deno-lint-ignore-file no-explicit-any
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

import { corsHeaders, handlePreflight } from '../_shared/cors.ts'
import { topologicalOrder } from './graph.ts'
import { pullFromGithub, pushToGithub } from './providers/github.ts'
import { pullFromMock, pushToMock } from './providers/mock.ts'
import { translatePayloads } from './providers/translator.ts'
import type {
  FilePayload,
  FlowNode,
  GithubConnectorConfig,
  TranslatorConfig,
  WorkflowGraphSnapshot,
} from './types.ts'

// -----------------------------------------------------------------------------
// HTTP entry
// -----------------------------------------------------------------------------

Deno.serve(async (req: Request) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  // ---- Parse body ---------------------------------------------------------
  let workflowId: string
  try {
    const body = (await req.json()) as { workflow_id?: string }
    if (!body.workflow_id) throw new Error('workflow_id is required')
    workflowId = body.workflow_id
  } catch (e) {
    return json({ error: (e as Error).message }, 400)
  }

  // ---- Auth: user-scoped client respects RLS ------------------------------
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing Authorization header' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supabaseUrl || !anonKey) {
    return json({ error: 'Function is missing SUPABASE_URL/SUPABASE_ANON_KEY' }, 500)
  }
  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })

  const { data: userResult, error: userErr } = await supabase.auth.getUser()
  if (userErr || !userResult.user) {
    return json({ error: 'Unauthorized' }, 401)
  }
  const userId = userResult.user.id

  // ---- Load the workflow (RLS will reject if not owned) -------------------
  const { data: workflow, error: wfErr } = await supabase
    .from('workflows')
    .select('id, user_id, name, graph')
    .eq('id', workflowId)
    .single()
  if (wfErr || !workflow) {
    return json({ error: 'Workflow not found or not accessible' }, 404)
  }

  const snapshot = parseSnapshot(workflow.graph)
  if (snapshot.nodes.length === 0) {
    return json({ error: 'Workflow has no nodes; nothing to run' }, 400)
  }

  // ---- Create the execution row (status: pending) -------------------------
  const { data: execution, error: execErr } = await supabase
    .from('executions')
    .insert({
      workflow_id: workflow.id,
      user_id: userId,
      status: 'pending',
    })
    .select()
    .single()
  if (execErr || !execution) {
    return json({ error: execErr?.message ?? 'Failed to create execution' }, 500)
  }

  // ---- Schedule the actual run in the background and respond fast --------
  const job = runWorkflow(supabase, execution.id, snapshot)
  // EdgeRuntime is a Supabase-specific global that keeps the worker alive
  // after the response. In local `supabase functions serve` the global may
  // not be defined, so we fall back to a plain promise (Deno keeps it alive
  // anyway for short jobs).
  const er = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } })
    .EdgeRuntime
  if (er?.waitUntil) {
    er.waitUntil(job)
  } else {
    job.catch((e) => console.error('[run-workflow] background error', e))
  }

  return json(execution, 202)
})

// -----------------------------------------------------------------------------
// Pipeline
// -----------------------------------------------------------------------------

async function runWorkflow(
  supabase: SupabaseClient,
  executionId: string,
  snapshot: WorkflowGraphSnapshot,
): Promise<void> {
  try {
    await patchExecution(supabase, executionId, { status: 'in_progress' })

    const order = topologicalOrder(snapshot.nodes, snapshot.edges)
    const nodesById = new Map<string, FlowNode>(
      snapshot.nodes.map((n) => [n.id, n]),
    )
    // For each node we keep the FilePayload[] it produced; downstream nodes
    // read from their (single) upstream parent. MVP assumes linear graphs.
    const outputs = new Map<string, FilePayload[]>()
    const incoming = new Map<string, string[]>(snapshot.nodes.map((n) => [n.id, []]))
    for (const edge of snapshot.edges) {
      incoming.get(edge.target)?.push(edge.source)
    }

    validateGraphTopology(snapshot.nodes, incoming)

    let finalOutput: unknown = null

    for (const nodeId of order) {
      const node = nodesById.get(nodeId)
      if (!node) continue
      const upstreamIds = incoming.get(nodeId) ?? []
      const upstreamPayloads = upstreamIds.flatMap(
        (id) => outputs.get(id) ?? [],
      )

      const label = describeNode(nodeId, node)

      switch (node.data.kind) {
        case 'source': {
          if (node.data.provider === 'mock') {
            outputs.set(nodeId, pullFromMock())
          } else if (node.data.provider === 'github') {
            outputs.set(
              nodeId,
              await pullFromGithub(node.data.config as GithubConnectorConfig),
            )
          } else {
            throw new Error(
              `${label}: unsupported source provider "${node.data.provider}"`,
            )
          }
          break
        }
        case 'processor': {
          if (node.data.provider !== 'translator') {
            throw new Error(
              `${label}: unsupported processor provider "${node.data.provider}"`,
            )
          }
          if (upstreamPayloads.length === 0) {
            throw new Error(
              `${label}: no upstream files — connect a Source to this Processor`,
            )
          }
          const translated = await translatePayloads(
            node.data.config as TranslatorConfig,
            upstreamPayloads,
          )
          outputs.set(nodeId, translated)
          break
        }
        case 'target': {
          if (upstreamPayloads.length === 0) {
            throw new Error(
              `${label}: no upstream files — connect a Processor (or Source) to this Target`,
            )
          }
          if (node.data.provider === 'mock') {
            const result = pushToMock(upstreamPayloads)
            outputs.set(nodeId, upstreamPayloads)
            finalOutput = result
          } else if (node.data.provider === 'github') {
            const result = await pushToGithub(
              node.data.config as GithubConnectorConfig,
              upstreamPayloads,
            )
            outputs.set(nodeId, upstreamPayloads)
            finalOutput = result
          } else {
            throw new Error(
              `${label}: unsupported target provider "${node.data.provider}"`,
            )
          }
          break
        }
      }
    }

    await patchExecution(supabase, executionId, {
      status: 'completed',
      finished_at: new Date().toISOString(),
      output_data: finalOutput as any,
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error'
    console.error('[run-workflow] failure:', message)
    await patchExecution(supabase, executionId, {
      status: 'failed',
      finished_at: new Date().toISOString(),
      error_message: message,
    })
  }
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

/**
 * Bail out early with a precise message when the graph is structurally
 * invalid — e.g. a Target with no incoming edge. Catching this here keeps
 * us from doing wasted work (fetching from GitHub, calling DeepL, etc.)
 * only to fail at the final stage.
 */
function validateGraphTopology(
  nodes: FlowNode[],
  incoming: Map<string, string[]>,
): void {
  const problems: string[] = []
  let hasSource = false
  let hasTarget = false

  for (const node of nodes) {
    const incomingCount = incoming.get(node.id)?.length ?? 0
    const label = describeNode(node.id, node)

    if (node.data.kind === 'source') {
      hasSource = true
    } else if (node.data.kind === 'processor') {
      if (incomingCount === 0) {
        problems.push(`${label} has no incoming edge`)
      }
    } else if (node.data.kind === 'target') {
      hasTarget = true
      if (incomingCount === 0) {
        problems.push(`${label} has no incoming edge`)
      }
    }
  }

  if (!hasSource) problems.push('Workflow has no Source node')
  if (!hasTarget) problems.push('Workflow has no Target node')

  if (problems.length > 0) {
    throw new Error(`Graph is incomplete: ${problems.join('; ')}`)
  }
}

function describeNode(nodeId: string, node: FlowNode): string {
  const provider = node.data.provider ?? 'unset'
  const kind = node.data.kind.charAt(0).toUpperCase() + node.data.kind.slice(1)
  return `${kind}/${provider} (${nodeId.slice(0, 12)})`
}

function parseSnapshot(raw: unknown): WorkflowGraphSnapshot {
  if (raw && typeof raw === 'object') {
    const candidate = raw as Partial<WorkflowGraphSnapshot>
    if (Array.isArray(candidate.nodes) && Array.isArray(candidate.edges)) {
      return {
        nodes: candidate.nodes as FlowNode[],
        edges: candidate.edges,
      }
    }
  }
  return { nodes: [], edges: [] }
}

async function patchExecution(
  supabase: SupabaseClient,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase
    .from('executions')
    .update(patch)
    .eq('id', id)
  if (error) {
    console.error('[run-workflow] failed to patch execution', id, error.message)
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
