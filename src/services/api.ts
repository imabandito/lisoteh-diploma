/**
 * Thin data-access layer over the Supabase client.
 *
 * Keeping queries here (instead of inline in components) makes it easy to
 * swap implementations, mock for tests, or move heavy logic into an Edge
 * Function later without touching the UI.
 */

import { supabase } from '@/services/supabase'
import type {
  Connection,
  Execution,
  InsertDto,
  Json,
  UpdateDto,
  Workflow,
  WorkflowStep,
} from '@/types/database'
import type { WorkflowGraphSnapshot } from '@/types/workflow'

export const connectionsApi = {
  async list(): Promise<Connection[]> {
    const { data, error } = await supabase
      .from('connections')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    return data ?? []
  },
  async create(input: InsertDto<'connections'>): Promise<Connection> {
    const { data, error } = await supabase
      .from('connections')
      .insert(input)
      .select()
      .single()
    if (error) throw error
    return data
  },
  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('connections').delete().eq('id', id)
    if (error) throw error
  },
}

export const workflowsApi = {
  async list(): Promise<Workflow[]> {
    const { data, error } = await supabase
      .from('workflows')
      .select('*')
      .order('updated_at', { ascending: false })
    if (error) throw error
    return data ?? []
  },
  async getWithSteps(id: string) {
    const { data, error } = await supabase
      .from('workflows')
      .select('*, steps:workflow_steps(*)')
      .eq('id', id)
      .single()
    if (error) throw error
    return data
  },
  async create(input: InsertDto<'workflows'>): Promise<Workflow> {
    const { data, error } = await supabase
      .from('workflows')
      .insert(input)
      .select()
      .single()
    if (error) throw error
    return data
  },
  async update(
    id: string,
    patch: UpdateDto<'workflows'>,
  ): Promise<Workflow> {
    const { data, error } = await supabase
      .from('workflows')
      .update(patch)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },
  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('workflows').delete().eq('id', id)
    if (error) throw error
  },
  /**
   * Persist the visual builder snapshot ({ nodes, edges }) into the
   * `workflows.graph` JSONB column. Returns the updated row so callers can
   * refresh their local cache with the new `updated_at`.
   */
  async saveGraph(
    id: string,
    snapshot: WorkflowGraphSnapshot,
  ): Promise<Workflow> {
    const graph = snapshot as unknown as Json
    const { data, error } = await supabase
      .from('workflows')
      .update({ graph })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },
}

export const stepsApi = {
  async upsertMany(steps: InsertDto<'workflow_steps'>[]): Promise<WorkflowStep[]> {
    const { data, error } = await supabase
      .from('workflow_steps')
      .upsert(steps)
      .select()
    if (error) throw error
    return data ?? []
  },
}

export const executionsApi = {
  async listForWorkflow(workflowId: string): Promise<Execution[]> {
    const { data, error } = await supabase
      .from('executions')
      .select('*')
      .eq('workflow_id', workflowId)
      .order('started_at', { ascending: false })
    if (error) throw error
    return data ?? []
  },
  /**
   * Trigger a workflow run. The actual orchestration lives in a
   * Supabase Edge Function (e.g. `functions/run-workflow`).
   */
  async start(workflowId: string): Promise<Execution> {
    const { data, error } = await supabase.functions.invoke<Execution>(
      'run-workflow',
      { body: { workflow_id: workflowId } },
    )
    if (error) throw error
    if (!data) throw new Error('Edge function returned no execution payload')
    return data
  },
}
