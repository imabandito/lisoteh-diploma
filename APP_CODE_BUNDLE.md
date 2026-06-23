# Gabagool — Main App Code Bundle (compact)

Comments, blank lines and boilerplate stripped. Order: migrations → entry → types → services → hooks → utils → auth → dashboard → builder → edge function.

---

## 1. Migrations

### `20260511222839_init_schema.sql`

```sql
CREATE TYPE connection_type AS ENUM ('github', 'google_drive', 'deepl', 'openai');
CREATE TYPE step_type AS ENUM ('pull', 'process', 'push');
CREATE TYPE execution_status AS ENUM ('pending', 'in_progress', 'completed', 'failed');

CREATE TABLE connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type connection_type NOT NULL,
    credentials JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE workflow_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    connection_id UUID REFERENCES connections(id) ON DELETE SET NULL,
    type step_type NOT NULL,
    position INTEGER NOT NULL,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE(workflow_id, position)
);

CREATE TABLE executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status execution_status NOT NULL DEFAULT 'pending',
    started_at TIMESTAMPTZ DEFAULT now(),
    finished_at TIMESTAMPTZ,
    error_message TEXT
);

CREATE TABLE execution_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    execution_id UUID NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    step_id UUID NOT NULL REFERENCES workflow_steps(id) ON DELETE CASCADE,
    status execution_status NOT NULL DEFAULT 'pending',
    output_data JSONB,
    created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE execution_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Користувачі можуть керувати власними підключеннями" ON connections FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Користувачі можуть керувати власними воркфлоу" ON workflows FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Кроки доступні через воркфлоу" ON workflow_steps FOR ALL USING (
    EXISTS (SELECT 1 FROM workflows WHERE workflows.id = workflow_steps.workflow_id AND workflows.user_id = auth.uid())
);
CREATE POLICY "Користувачі бачать власні запуски" ON executions FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Логи доступні через запуск" ON execution_logs FOR ALL USING (
    EXISTS (SELECT 1 FROM executions WHERE executions.id = execution_logs.execution_id AND executions.user_id = auth.uid())
);
```

### `20260512000000_workflows_dashboard.sql`

```sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'workflow_status') THEN
    CREATE TYPE workflow_status AS ENUM ('draft', 'active', 'archived');
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflows' AND column_name = 'title') THEN
    ALTER TABLE public.workflows RENAME COLUMN title TO name;
  END IF;
END $$;

ALTER TABLE public.workflows ADD COLUMN IF NOT EXISTS status workflow_status NOT NULL DEFAULT 'draft';

CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS workflows_set_updated_at ON public.workflows;
CREATE TRIGGER workflows_set_updated_at BEFORE UPDATE ON public.workflows
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.workflows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Користувачі можуть керувати власними воркфлоу" ON public.workflows;
DROP POLICY IF EXISTS "Users can read own workflows" ON public.workflows;
DROP POLICY IF EXISTS "Users can insert own workflows" ON public.workflows;
DROP POLICY IF EXISTS "Users can update own workflows" ON public.workflows;
DROP POLICY IF EXISTS "Users can delete own workflows" ON public.workflows;

CREATE POLICY "Users can read own workflows" ON public.workflows FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own workflows" ON public.workflows FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own workflows" ON public.workflows FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own workflows" ON public.workflows FOR DELETE TO authenticated USING (auth.uid() = user_id);
```

### `20260512000100_rename_policies_to_english.sql`

```sql
DROP POLICY IF EXISTS "Користувачі можуть керувати власними підключеннями" ON public.connections;
DROP POLICY IF EXISTS "Users manage own connections" ON public.connections;
CREATE POLICY "Users manage own connections" ON public.connections FOR ALL TO authenticated
USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Кроки доступні через воркфлоу" ON public.workflow_steps;
DROP POLICY IF EXISTS "Users access steps via parent workflow" ON public.workflow_steps;
CREATE POLICY "Users access steps via parent workflow" ON public.workflow_steps FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.workflows w WHERE w.id = workflow_steps.workflow_id AND w.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.workflows w WHERE w.id = workflow_steps.workflow_id AND w.user_id = auth.uid()));

DROP POLICY IF EXISTS "Користувачі бачать власні запуски" ON public.executions;
DROP POLICY IF EXISTS "Users manage own executions" ON public.executions;
CREATE POLICY "Users manage own executions" ON public.executions FOR ALL TO authenticated
USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Логи доступні через запуск" ON public.execution_logs;
DROP POLICY IF EXISTS "Users access logs via parent execution" ON public.execution_logs;
CREATE POLICY "Users access logs via parent execution" ON public.execution_logs FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.executions e WHERE e.id = execution_logs.execution_id AND e.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.executions e WHERE e.id = execution_logs.execution_id AND e.user_id = auth.uid()));
```

### `20260512000200_workflows_add_graph.sql`

```sql
ALTER TABLE public.workflows ADD COLUMN IF NOT EXISTS graph JSONB;
```

### `20260512000300_run_engine.sql`

```sql
ALTER TABLE public.executions ADD COLUMN IF NOT EXISTS output_data JSONB;
ALTER TABLE public.executions REPLICA IDENTITY FULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'executions') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.executions;
  END IF;
END $$;
```

---

## 2. Entry & shell

### `src/main.tsx`

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
)
```

### `src/App.tsx`

```tsx
import { AuthProvider } from '@/components/auth/AuthProvider'
import { AppShell } from '@/components/layout/AppShell'

export default function App() {
  return <AuthProvider><AppShell /></AuthProvider>
}
```

### `src/components/layout/AppShell.tsx`

```tsx
import { useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Toaster } from '@/components/ui/sonner'
import { SignInForm } from '@/components/auth/SignInForm'
import { ProjectList } from '@/components/dashboard/ProjectList'
import { BuilderCanvas } from '@/components/workflow-builder/BuilderCanvas'
import type { Workflow } from '@/types/database'

type View = { kind: 'projects' } | { kind: 'builder'; workflow: Workflow }

export function AppShell() {
  const { user, loading, signOut } = useAuth()
  const [view, setView] = useState<View>({ kind: 'projects' })

  if (loading) {
    return <div className="grid min-h-svh place-items-center text-sm text-muted-foreground">Loading…</div>
  }

  if (!user) {
    return (
      <>
        <div className="grid min-h-svh place-items-center px-4"><SignInForm /></div>
        <Toaster />
      </>
    )
  }

  return (
    <>
      <div className="flex h-svh flex-col">
        <header className="flex items-center justify-between border-b px-6 py-3">
          <div className="flex items-center gap-3">
            <span className="text-base font-semibold tracking-tight">Gabagool</span>
            <Separator orientation="vertical" className="h-5" />
            <span className="text-xs text-muted-foreground">Localization orchestrator</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">{user.email}</span>
            <Button variant="outline" size="sm" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-hidden">
          {view.kind === 'projects' ? (
            <main className="mx-auto h-full w-full max-w-6xl overflow-y-auto px-6 py-8">
              <ProjectList onOpen={(workflow) => setView({ kind: 'builder', workflow })} />
            </main>
          ) : (
            <BuilderCanvas
              workflow={view.workflow}
              onBack={() => setView({ kind: 'projects' })}
              onSaved={(workflow) => setView({ kind: 'builder', workflow })}
            />
          )}
        </div>
      </div>
      <Toaster />
    </>
  )
}
```

---

## 3. Types

### `src/types/database.ts`

```ts
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type ConnectionType = 'github' | 'google_drive' | 'deepl' | 'openai'
export type StepType = 'pull' | 'process' | 'push'
export type ExecutionStatus = 'pending' | 'in_progress' | 'completed' | 'failed'
export type WorkflowStatus = 'draft' | 'active' | 'archived'

export interface Database {
  public: {
    Tables: {
      connections: {
        Row: { id: string; user_id: string; name: string; type: ConnectionType; credentials: Json; created_at: string }
        Insert: { id?: string; user_id: string; name: string; type: ConnectionType; credentials?: Json; created_at?: string }
        Update: Partial<Database['public']['Tables']['connections']['Insert']>
        Relationships: []
      }
      workflows: {
        Row: { id: string; user_id: string; name: string; description: string | null; status: WorkflowStatus; graph: Json | null; created_at: string; updated_at: string }
        Insert: { id?: string; user_id: string; name: string; description?: string | null; status?: WorkflowStatus; graph?: Json | null; created_at?: string; updated_at?: string }
        Update: Partial<Database['public']['Tables']['workflows']['Insert']>
        Relationships: []
      }
      workflow_steps: {
        Row: { id: string; workflow_id: string; connection_id: string | null; type: StepType; position: number; config: Json }
        Insert: { id?: string; workflow_id: string; connection_id?: string | null; type: StepType; position: number; config?: Json }
        Update: Partial<Database['public']['Tables']['workflow_steps']['Insert']>
        Relationships: []
      }
      executions: {
        Row: { id: string; workflow_id: string; user_id: string; status: ExecutionStatus; started_at: string; finished_at: string | null; error_message: string | null; output_data: Json | null }
        Insert: { id?: string; workflow_id: string; user_id: string; status?: ExecutionStatus; started_at?: string; finished_at?: string | null; error_message?: string | null; output_data?: Json | null }
        Update: Partial<Database['public']['Tables']['executions']['Insert']>
        Relationships: []
      }
      execution_logs: {
        Row: { id: string; execution_id: string; step_id: string; status: ExecutionStatus; output_data: Json | null; created_at: string }
        Insert: { id?: string; execution_id: string; step_id: string; status?: ExecutionStatus; output_data?: Json | null; created_at?: string }
        Update: Partial<Database['public']['Tables']['execution_logs']['Insert']>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: { connection_type: ConnectionType; step_type: StepType; execution_status: ExecutionStatus; workflow_status: WorkflowStatus }
    CompositeTypes: Record<string, never>
  }
}

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type InsertDto<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Insert']
export type UpdateDto<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Update']

export type Connection = Tables<'connections'>
export type Workflow = Tables<'workflows'>
export type WorkflowStep = Tables<'workflow_steps'>
export type Execution = Tables<'executions'>
export type ExecutionLog = Tables<'execution_logs'>
```

### `src/types/workflow.ts`

```ts
import type { Edge, Node } from '@xyflow/react'
import type { Execution, ExecutionLog, Workflow, WorkflowStep } from './database'

export type NodeKind = 'source' | 'processor' | 'target'

export const PROVIDER_OPTIONS: Record<NodeKind, ReadonlyArray<{ value: string; label: string }>> = {
  source: [{ value: 'github', label: 'GitHub' }, { value: 'mock', label: 'Mock (sample JSON)' }],
  processor: [{ value: 'translator', label: 'Translator' }],
  target: [{ value: 'github', label: 'GitHub' }, { value: 'mock', label: 'Mock (discard)' }],
}

export interface GithubConnectorConfig { repoUrl?: string; branch?: string; accessToken?: string; filePath?: string }
export type TranslatorEngine = 'mock' | 'deepl' | 'openai'
export interface TranslatorConfig { sourceLanguage?: string; targetLanguage?: string; engine?: TranslatorEngine }
export type ProviderConfig = Record<string, unknown>

export interface GenericNodeData extends Record<string, unknown> {
  kind: NodeKind
  provider: string | null
  config: ProviderConfig
}

export type BuilderFlowNode = Node<GenericNodeData, 'generic'>
export type BuilderFlowEdge = Edge

export interface WorkflowGraphSnapshot { nodes: BuilderFlowNode[]; edges: BuilderFlowEdge[] }
export interface WorkflowWithSteps extends Workflow { steps: WorkflowStep[] }
export interface ExecutionWithLogs extends Execution { logs: ExecutionLog[] }
```

### `src/types/fsm.ts`

```ts
import type { ExecutionStatus } from './database'

export type FSMState = ExecutionStatus
export interface FSMTransition { from: FSMState; to: FSMState; trigger: string }

export const FSM_TRANSITIONS: Record<FSMState, FSMState[]> = {
  pending: ['in_progress', 'failed'],
  in_progress: ['completed', 'failed'],
  completed: [],
  failed: [],
}

export const TERMINAL_STATES = new Set<FSMState>(['completed', 'failed'])

export function canTransition(from: FSMState, to: FSMState): boolean {
  return FSM_TRANSITIONS[from].includes(to)
}
export function isTerminal(state: FSMState): boolean {
  return TERMINAL_STATES.has(state)
}
export function assertTransition(from: FSMState, to: FSMState): void {
  if (!canTransition(from, to)) throw new Error(`Illegal FSM transition: ${from} -> ${to}`)
}
```

---

## 4. Services

### `src/services/supabase.ts`

```ts
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase env vars. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local')
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 10 } },
})
```

### `src/services/api.ts`

```ts
import { supabase } from '@/services/supabase'
import type { Connection, Execution, InsertDto, Json, UpdateDto, Workflow, WorkflowStep } from '@/types/database'
import type { WorkflowGraphSnapshot } from '@/types/workflow'

export const connectionsApi = {
  async list(): Promise<Connection[]> {
    const { data, error } = await supabase.from('connections').select('*').order('created_at', { ascending: false })
    if (error) throw error
    return data ?? []
  },
  async create(input: InsertDto<'connections'>): Promise<Connection> {
    const { data, error } = await supabase.from('connections').insert(input).select().single()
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
    const { data, error } = await supabase.from('workflows').select('*').order('updated_at', { ascending: false })
    if (error) throw error
    return data ?? []
  },
  async getWithSteps(id: string) {
    const { data, error } = await supabase.from('workflows').select('*, steps:workflow_steps(*)').eq('id', id).single()
    if (error) throw error
    return data
  },
  async create(input: InsertDto<'workflows'>): Promise<Workflow> {
    const { data, error } = await supabase.from('workflows').insert(input).select().single()
    if (error) throw error
    return data
  },
  async update(id: string, patch: UpdateDto<'workflows'>): Promise<Workflow> {
    const { data, error } = await supabase.from('workflows').update(patch).eq('id', id).select().single()
    if (error) throw error
    return data
  },
  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('workflows').delete().eq('id', id)
    if (error) throw error
  },
  async saveGraph(id: string, snapshot: WorkflowGraphSnapshot): Promise<Workflow> {
    const graph = snapshot as unknown as Json
    const { data, error } = await supabase.from('workflows').update({ graph }).eq('id', id).select().single()
    if (error) throw error
    return data
  },
}

export const stepsApi = {
  async upsertMany(steps: InsertDto<'workflow_steps'>[]): Promise<WorkflowStep[]> {
    const { data, error } = await supabase.from('workflow_steps').upsert(steps).select()
    if (error) throw error
    return data ?? []
  },
}

export const executionsApi = {
  async listForWorkflow(workflowId: string): Promise<Execution[]> {
    const { data, error } = await supabase.from('executions').select('*').eq('workflow_id', workflowId).order('started_at', { ascending: false })
    if (error) throw error
    return data ?? []
  },
  async start(workflowId: string): Promise<Execution> {
    const { data, error } = await supabase.functions.invoke<Execution>('run-workflow', { body: { workflow_id: workflowId } })
    if (error) throw error
    if (!data) throw new Error('Edge function returned no execution payload')
    return data
  },
}
```

---

## 5. Hooks

### `src/hooks/useAuth.ts`

```ts
import { useContext } from 'react'
import { AuthContext, type AuthContextValue } from '@/components/auth/AuthContext'

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside an <AuthProvider>')
  return ctx
}
```

### `src/hooks/useSupabaseRealtime.ts`

```ts
import { useEffect, useRef } from 'react'
import type { RealtimePostgresChangesPayload, RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/services/supabase'
import type { Database } from '@/types/database'

type PublicTable = keyof Database['public']['Tables']
type RowOf<T extends PublicTable> = Database['public']['Tables'][T]['Row']

export interface UseSupabaseRealtimeOptions<T extends PublicTable> {
  table: T
  event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*'
  filter?: string
  channel?: string
  enabled?: boolean
  onChange: (payload: RealtimePostgresChangesPayload<RowOf<T>>) => void
}

export function useSupabaseRealtime<T extends PublicTable>(options: UseSupabaseRealtimeOptions<T>): void {
  const { table, event = '*', filter, channel, enabled = true, onChange } = options

  const handlerRef = useRef(onChange)
  useEffect(() => { handlerRef.current = onChange }, [onChange])

  useEffect(() => {
    if (!enabled) return
    const channelName = channel ?? `realtime:${String(table)}`
    const sub: RealtimeChannel = supabase
      .channel(channelName)
      .on('postgres_changes' as never,
        { event, schema: 'public', table: String(table), ...(filter ? { filter } : {}) },
        (payload: RealtimePostgresChangesPayload<RowOf<T>>) => handlerRef.current(payload),
      )
      .subscribe()
    return () => { void supabase.removeChannel(sub) }
  }, [table, event, filter, channel, enabled])
}
```

---

## 6. Utils

### `src/utils/graph.ts`

```ts
export interface GraphEdge { source: string; target: string }
export interface GraphInput { nodes: string[]; edges: GraphEdge[] }
export interface TopoSortResult { order: string[] | null; cycle: string[] }

export function topologicalSort({ nodes, edges }: GraphInput): TopoSortResult {
  const indegree = new Map<string, number>(nodes.map((n) => [n, 0]))
  const adjacency = new Map<string, string[]>(nodes.map((n) => [n, []]))

  for (const { source, target } of edges) {
    if (!indegree.has(target) || !adjacency.has(source)) continue
    indegree.set(target, (indegree.get(target) ?? 0) + 1)
    adjacency.get(source)!.push(target)
  }

  const queue: string[] = []
  for (const [node, deg] of indegree) if (deg === 0) queue.push(node)

  const order: string[] = []
  while (queue.length > 0) {
    const node = queue.shift()!
    order.push(node)
    for (const next of adjacency.get(node) ?? []) {
      const nextDeg = (indegree.get(next) ?? 0) - 1
      indegree.set(next, nextDeg)
      if (nextDeg === 0) queue.push(next)
    }
  }

  if (order.length !== nodes.length) {
    return { order: null, cycle: nodes.filter((n) => (indegree.get(n) ?? 0) > 0) }
  }
  return { order, cycle: [] }
}

export function hasCycle(graph: GraphInput): boolean {
  return topologicalSort(graph).order === null
}

export function buildAdjacency(graph: GraphInput): Map<string, string[]> {
  const adjacency = new Map<string, string[]>(graph.nodes.map((n) => [n, []]))
  for (const { source, target } of graph.edges) adjacency.get(source)?.push(target)
  return adjacency
}
```

---

## 7. Auth

### `src/components/auth/AuthContext.ts`

```ts
import { createContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'

export interface AuthContextValue {
  session: Session | null
  user: User | null
  loading: boolean
  signInWithPassword: (email: string, password: string) => Promise<void>
  signUpWithPassword: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
```

### `src/components/auth/AuthProvider.tsx`

```tsx
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/services/supabase'
import { AuthContext, type AuthContextValue } from './AuthContext'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setUser(data.session?.user ?? null)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setUser(next?.user ?? null)
    })
    return () => { mounted = false; sub.subscription.unsubscribe() }
  }, [])

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }, [])

  const signUpWithPassword = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signUp({ email, password })
    if (error) throw error
  }, [])

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ session, user, loading, signInWithPassword, signUpWithPassword, signOut }),
    [session, user, loading, signInWithPassword, signUpWithPassword, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
```

### `src/components/auth/SignInForm.tsx`

```tsx
import { useState, type FormEvent } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type Mode = 'signin' | 'signup'

export function SignInForm() {
  const { signInWithPassword, signUpWithPassword } = useAuth()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      if (mode === 'signin') await signInWithPassword(email, password)
      else await signUpWithPassword(email, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{mode === 'signin' ? 'Sign in' : 'Create account'}</CardTitle>
        <CardDescription>
          {mode === 'signin' ? 'Welcome back. Continue with your email and password.' : 'Create an account with an email and password.'}
        </CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </CardContent>
        <CardFooter className="flex flex-col items-stretch gap-2">
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Sign up'}
          </Button>
          <Button type="button" variant="link" size="sm" onClick={() => setMode((m) => (m === 'signin' ? 'signup' : 'signin'))}>
            {mode === 'signin' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
```

---

## 8. Dashboard

### `src/components/dashboard/ProjectList.tsx`

```tsx
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { workflowsApi } from '@/services/api'
import type { Workflow, WorkflowStatus } from '@/types/database'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

const STATUS_OPTIONS: readonly { value: WorkflowStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' }, { value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' },
]
const STATUS_VARIANTS: Record<WorkflowStatus, 'default' | 'secondary' | 'outline'> = {
  draft: 'secondary', active: 'default', archived: 'outline',
}

export function ProjectList({ onOpen }: { onOpen?: (workflow: Workflow) => void } = {}) {
  const { user } = useAuth()
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setWorkflows(await workflowsApi.list())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load workflows')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const handleDelete = useCallback(async (id: string) => {
    setDeletingId(id)
    try {
      await workflowsApi.remove(id)
      setWorkflows((current) => current.filter((w) => w.id !== id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete workflow')
    } finally {
      setDeletingId(null)
    }
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
          <p className="text-sm text-muted-foreground">Localization projects you own. Create one to start orchestrating pulls, transforms and pushes.</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild><Button><Plus />New workflow</Button></DialogTrigger>
          <CreateWorkflowDialog
            userId={user?.id}
            onCreated={(created) => { setWorkflows((c) => [created, ...c]); setDialogOpen(false) }}
            onError={setError}
          />
        </Dialog>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>
      )}

      <ProjectListBody
        loading={loading}
        workflows={workflows}
        deletingId={deletingId}
        onCreateClick={() => setDialogOpen(true)}
        onDelete={handleDelete}
        onOpen={onOpen}
      />
    </div>
  )
}

interface ProjectListBodyProps {
  loading: boolean
  workflows: Workflow[]
  deletingId: string | null
  onCreateClick: () => void
  onDelete: (id: string) => void
  onOpen?: (workflow: Workflow) => void
}

function ProjectListBody({ loading, workflows, deletingId, onCreateClick, onDelete, onOpen }: ProjectListBodyProps) {
  if (loading) {
    return <div className="rounded-xl border p-6 text-sm text-muted-foreground">Loading workflows…</div>
  }
  if (workflows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-12 text-center">
        <p className="text-sm text-muted-foreground">No projects found. Create one.</p>
        <Button onClick={onCreateClick}><Plus />New workflow</Button>
      </div>
    )
  }
  return (
    <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Updated</TableHead>
            <TableHead className="w-[120px] text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {workflows.map((workflow) => (
            <TableRow key={workflow.id}>
              <TableCell className="font-medium">{workflow.name}</TableCell>
              <TableCell className="max-w-[360px] truncate text-muted-foreground">{workflow.description ?? '—'}</TableCell>
              <TableCell><Badge variant={STATUS_VARIANTS[workflow.status]}>{workflow.status}</Badge></TableCell>
              <TableCell className="text-muted-foreground">{new Date(workflow.updated_at).toLocaleString()}</TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  {onOpen && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Open ${workflow.name}`} onClick={() => onOpen(workflow)}><ArrowRight /></Button>
                  )}
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${workflow.name}`} disabled={deletingId === workflow.id} onClick={() => onDelete(workflow.id)}><Trash2 /></Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

interface CreateWorkflowDialogProps {
  userId: string | undefined
  onCreated: (workflow: Workflow) => void
  onError: (message: string) => void
}

function CreateWorkflowDialog({ userId, onCreated, onError }: CreateWorkflowDialogProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<WorkflowStatus>('draft')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userId) { onError('You must be signed in to create a workflow.'); return }
    setSubmitting(true)
    try {
      const created = await workflowsApi.create({ user_id: userId, name: name.trim(), description: description.trim() || null, status })
      setName(''); setDescription(''); setStatus('draft')
      onCreated(created)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to create workflow')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>New workflow</DialogTitle>
        <DialogDescription>A workflow groups the pull → process → push steps for one localization project.</DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workflow-name">Name</Label>
          <Input id="workflow-name" required minLength={1} maxLength={120} placeholder="Marketing site → Ukrainian" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workflow-description">Description</Label>
          <Textarea id="workflow-description" placeholder="Optional. What does this workflow do?" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workflow-status">Status</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as WorkflowStatus)}>
            <SelectTrigger id="workflow-status"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
          <Button type="submit" disabled={submitting || !name.trim()}>{submitting ? 'Creating…' : 'Create workflow'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
```

### `src/components/dashboard/ExecutionDashboard.tsx`

```tsx
import { useCallback, useEffect, useState } from 'react'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { executionsApi } from '@/services/api'
import { useSupabaseRealtime } from '@/hooks/useSupabaseRealtime'
import type { Execution } from '@/types/database'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ExecutionStatusBadge } from './ExecutionStatusBadge'

export function ExecutionDashboard({ workflowId }: { workflowId: string }) {
  const [executions, setExecutions] = useState<Execution[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    executionsApi.listForWorkflow(workflowId)
      .then((rows) => { if (!cancelled) setExecutions(rows) })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load executions') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [workflowId])

  const applyChange = useCallback((payload: RealtimePostgresChangesPayload<Execution>) => {
    setExecutions((current) => {
      switch (payload.eventType) {
        case 'INSERT': return [payload.new, ...current]
        case 'UPDATE': return current.map((e) => e.id === payload.new.id ? { ...e, ...payload.new } : e)
        case 'DELETE': {
          const oldId = (payload.old as Partial<Execution>).id
          return oldId ? current.filter((e) => e.id !== oldId) : current
        }
        default: return current
      }
    })
  }, [])

  useSupabaseRealtime({ table: 'executions', filter: `workflow_id=eq.${workflowId}`, onChange: applyChange })

  let body
  if (loading) body = <p className="text-sm text-muted-foreground">Loading…</p>
  else if (error) body = <p className="text-sm text-destructive">{error}</p>
  else if (executions.length === 0) body = <p className="text-sm text-muted-foreground">No executions yet.</p>
  else body = (
    <ul className="flex flex-col gap-2">
      {executions.map((execution) => (
        <li key={execution.id} className="flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-xs text-muted-foreground">{execution.id.slice(0, 8)}</span>
              <span>{new Date(execution.started_at).toLocaleString()}</span>
            </div>
            <ExecutionStatusBadge status={execution.status} />
          </div>
          {execution.error_message && (
            <p className="rounded border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-xs text-destructive">{execution.error_message}</p>
          )}
          {execution.output_data != null && (
            <details className="group rounded border bg-muted/30">
              <summary className="cursor-pointer select-none px-2 py-1.5 text-xs font-medium text-muted-foreground group-open:text-foreground">Output</summary>
              <pre className="max-h-64 overflow-auto border-t bg-background px-2 py-1.5 text-[11px] leading-tight">{JSON.stringify(execution.output_data, null, 2)}</pre>
            </details>
          )}
        </li>
      ))}
    </ul>
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Executions</CardTitle>
        <CardDescription>Realtime status of recent runs</CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  )
}
```

### `src/components/dashboard/ExecutionStatusBadge.tsx`

```tsx
import type { ComponentProps } from 'react'
import type { ExecutionStatus } from '@/types/database'
import { Badge } from '@/components/ui/badge'

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>['variant']>

const VARIANTS: Record<ExecutionStatus, BadgeVariant> = {
  pending: 'secondary', in_progress: 'outline', completed: 'default', failed: 'destructive',
}
const LABELS: Record<ExecutionStatus, string> = {
  pending: 'Pending', in_progress: 'Running', completed: 'Completed', failed: 'Failed',
}

export function ExecutionStatusBadge({ status }: { status: ExecutionStatus }) {
  return <Badge variant={VARIANTS[status]}>{LABELS[status]}</Badge>
}
```

---

## 9. Workflow builder

### `src/components/workflow-builder/kindStyles.ts`

```ts
import { ArrowDownToLine, ArrowUpFromLine, Wand2, type LucideIcon } from 'lucide-react'
import type { NodeKind } from '@/types/workflow'

export interface KindStyle {
  Icon: LucideIcon
  iconClass: string
  tagClass: string
  ringClass: string
  handleClass: string
  label: string
}

export const KIND_STYLES: Record<NodeKind, KindStyle> = {
  source: { Icon: ArrowDownToLine, iconClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', tagClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300', ringClass: 'ring-emerald-500/40', handleClass: '!bg-emerald-500', label: 'Source' },
  processor: { Icon: Wand2, iconClass: 'bg-violet-500/10 text-violet-600 dark:text-violet-400', tagClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300', ringClass: 'ring-violet-500/40', handleClass: '!bg-violet-500', label: 'Processor' },
  target: { Icon: ArrowUpFromLine, iconClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', tagClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300', ringClass: 'ring-blue-500/40', handleClass: '!bg-blue-500', label: 'Target' },
}
```

### `src/components/workflow-builder/palette/paletteItems.ts`

```ts
import type { GenericNodeData, NodeKind } from '@/types/workflow'

export const PALETTE_MIME_TYPE = 'application/x-gabagool-palette-item'

export interface PaletteItem {
  id: NodeKind
  type: 'generic'
  label: string
  description: string
  data: GenericNodeData
}

export const PALETTE_ITEMS: readonly PaletteItem[] = [
  { id: 'source', type: 'generic', label: 'Source', description: 'Pull files from a remote source.', data: { kind: 'source', provider: null, config: {} } },
  { id: 'processor', type: 'generic', label: 'Processor', description: 'Transform content (translate, validate, …).', data: { kind: 'processor', provider: null, config: {} } },
  { id: 'target', type: 'generic', label: 'Target', description: 'Push processed files to a destination.', data: { kind: 'target', provider: null, config: {} } },
] as const
```

### `src/components/workflow-builder/palette/BuilderSidebar.tsx`

```tsx
import type { DragEvent } from 'react'
import { cn } from '@/lib/utils'
import { KIND_STYLES } from '../kindStyles'
import { PALETTE_ITEMS, PALETTE_MIME_TYPE, type PaletteItem } from './paletteItems'

function handleDragStart(event: DragEvent<HTMLDivElement>, item: PaletteItem) {
  event.dataTransfer.setData(PALETTE_MIME_TYPE, JSON.stringify(item))
  event.dataTransfer.effectAllowed = 'move'
}

export function BuilderSidebar() {
  return (
    <aside className="flex w-64 shrink-0 flex-col gap-4 border-r bg-card/30 p-4">
      <header>
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Node palette</h2>
        <p className="mt-1 text-xs text-muted-foreground">Drag any block onto the canvas.</p>
      </header>
      <ul className="flex flex-col gap-2">
        {PALETTE_ITEMS.map((item) => {
          const style = KIND_STYLES[item.id]
          const Icon = style.Icon
          return (
            <li key={item.id}>
              <div role="button" tabIndex={0} draggable onDragStart={(e) => handleDragStart(e, item)}
                className="group flex cursor-grab items-start gap-3 rounded-lg border border-border/60 bg-background p-3 text-sm shadow-sm transition hover:border-foreground/20 hover:shadow-md active:cursor-grabbing">
                <div className={cn('grid size-9 shrink-0 place-items-center rounded-lg', style.iconClass)}><Icon className="size-4" /></div>
                <div className="flex min-w-0 flex-col leading-snug">
                  <span className="truncate font-medium">{item.label}</span>
                  <span className="truncate text-xs text-muted-foreground">{item.description}</span>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
```

### `src/components/workflow-builder/nodes/GenericNode.tsx`

```tsx
import { memo, useCallback } from 'react'
import { Handle, Position, useReactFlow, type NodeProps } from '@xyflow/react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { KIND_STYLES } from '../kindStyles'
import type { BuilderFlowNode } from '@/types/workflow'
import { PROVIDER_OPTIONS } from '@/types/workflow'

function GenericNodeComponent({ id, data, selected }: NodeProps<BuilderFlowNode>) {
  const style = KIND_STYLES[data.kind]
  const Icon = style.Icon
  const options = PROVIDER_OPTIONS[data.kind]
  const { updateNodeData } = useReactFlow()

  const handleProviderChange = useCallback((provider: string) => {
    updateNodeData(id, { provider, config: {} })
  }, [id, updateNodeData])

  const hasIncoming = data.kind !== 'source'
  const hasOutgoing = data.kind !== 'target'

  return (
    <div data-kind={data.kind} className={cn('min-w-[220px] rounded-xl bg-card text-sm shadow-sm ring-1 ring-foreground/10 transition', selected && cn('ring-2', style.ringClass))}>
      {hasIncoming && (
        <Handle type="target" position={Position.Left}
          className={cn('!size-3 !rounded-full !border-2 !border-background !bg-muted-foreground/70 transition hover:!size-3.5 hover:!bg-foreground')} />
      )}
      <header className="flex items-center gap-2.5 border-b px-3 py-2">
        <div className={cn('grid size-7 shrink-0 place-items-center rounded-md', style.iconClass)}><Icon className="size-3.5" /></div>
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Block</span>
          <span className="truncate font-medium">{style.label}</span>
        </div>
      </header>
      <div className="nodrag nopan px-3 py-2.5">
        <Select value={data.provider ?? undefined} onValueChange={handleProviderChange}>
          <SelectTrigger className="w-full" aria-label={`${style.label} provider`}><SelectValue placeholder="Choose provider" /></SelectTrigger>
          <SelectContent>
            {options.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {hasOutgoing && (
        <Handle type="source" position={Position.Right}
          className={cn('!size-3 !rounded-full !border-2 !border-background transition hover:!size-3.5', style.handleClass)} />
      )}
    </div>
  )
}

export const GenericNode = memo(GenericNodeComponent)
```

### `src/components/workflow-builder/ConfigSidebar.tsx`

```tsx
import { Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { KIND_STYLES } from './kindStyles'
import type { BuilderFlowNode, GenericNodeData, GithubConnectorConfig, ProviderConfig, TranslatorConfig, TranslatorEngine } from '@/types/workflow'

interface ConfigSidebarProps {
  node: BuilderFlowNode | null
  onPatch: (id: string, patch: Partial<GenericNodeData>) => void
  onClose: () => void
  onDelete: (id: string) => void
}

const LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'en', label: 'English (en)' }, { code: 'uk', label: 'Ukrainian (uk)' }, { code: 'de', label: 'German (de)' },
  { code: 'fr', label: 'French (fr)' }, { code: 'es', label: 'Spanish (es)' }, { code: 'it', label: 'Italian (it)' },
  { code: 'pt', label: 'Portuguese (pt)' }, { code: 'pl', label: 'Polish (pl)' }, { code: 'ja', label: 'Japanese (ja)' }, { code: 'zh', label: 'Chinese (zh)' },
]

export function ConfigSidebar({ node, onPatch, onClose, onDelete }: ConfigSidebarProps) {
  if (!node) return null
  const kindStyle = KIND_STYLES[node.data.kind]
  const KindIcon = kindStyle.Icon
  const patchConfig = (next: ProviderConfig) => onPatch(node.id, { config: { ...node.data.config, ...next } })

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l bg-card/30">
      <header className="flex items-start justify-between gap-2 border-b p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className={`grid size-9 shrink-0 place-items-center rounded-lg ${kindStyle.iconClass}`}><KindIcon className="size-4" /></div>
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{kindStyle.label}</span>
            <h3 className="truncate text-sm font-semibold">{node.data.provider ?? 'No provider selected'}</h3>
            <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">{node.id}</p>
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close config panel"><X /></Button>
      </header>
      <div className="flex-1 overflow-y-auto p-4"><ProviderForm node={node} onConfigChange={patchConfig} /></div>
      <footer className="border-t p-4">
        <Button variant="destructive" size="sm" className="w-full" onClick={() => onDelete(node.id)}><Trash2 />Delete node</Button>
      </footer>
    </aside>
  )
}

function ProviderForm({ node, onConfigChange }: { node: BuilderFlowNode; onConfigChange: (patch: ProviderConfig) => void }) {
  if (!node.data.provider) {
    return <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-4 text-center text-sm text-muted-foreground">Pick a provider in the dropdown inside the node, then configure it here.</p>
  }
  if ((node.data.kind === 'source' || node.data.kind === 'target') && node.data.provider === 'github') {
    return <GithubConnectorFields kind={node.data.kind} config={node.data.config as GithubConnectorConfig} onChange={(p) => onConfigChange(p as ProviderConfig)} />
  }
  if ((node.data.kind === 'source' || node.data.kind === 'target') && node.data.provider === 'mock') {
    return <MockConnectorNotice kind={node.data.kind} />
  }
  if (node.data.kind === 'processor' && node.data.provider === 'translator') {
    return <TranslatorFields config={node.data.config as TranslatorConfig} onChange={(p) => onConfigChange(p as ProviderConfig)} />
  }
  return <p className="text-sm text-muted-foreground">No editor available for <code className="font-mono">{node.data.kind}/{node.data.provider}</code> yet.</p>
}

function GithubConnectorFields({ kind, config, onChange }: { kind: 'source' | 'target'; config: GithubConnectorConfig; onChange: (patch: GithubConnectorConfig) => void }) {
  return (
    <section className="flex flex-col gap-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">GitHub {kind === 'source' ? 'source' : 'target'}</h4>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="repo-url">Repository URL</Label>
        <Input id="repo-url" placeholder="https://github.com/owner/repo" autoComplete="off" spellCheck={false} value={config.repoUrl ?? ''} onChange={(e) => onChange({ repoUrl: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="branch">Branch</Label>
        <Input id="branch" placeholder="main" autoComplete="off" spellCheck={false} value={config.branch ?? ''} onChange={(e) => onChange({ branch: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="file-path">File path</Label>
        <Input id="file-path" placeholder={kind === 'source' ? 'locales/en/strings.json' : 'locales/uk/strings.json'} autoComplete="off" spellCheck={false} value={config.filePath ?? ''} onChange={(e) => onChange({ filePath: e.target.value })} />
      </div>
      <Separator className="my-1" />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="access-token">Access Token</Label>
        <Input id="access-token" type="password" placeholder="ghp_…" autoComplete="off" spellCheck={false} value={config.accessToken ?? ''} onChange={(e) => onChange({ accessToken: e.target.value })} />
      </div>
    </section>
  )
}

function MockConnectorNotice({ kind }: { kind: 'source' | 'target' }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mock {kind}</h4>
      <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-3 text-sm text-muted-foreground">
        {kind === 'source' ? 'Emits a small fixture JSON with greeting / farewell / title keys. No credentials required.' : 'Captures the processed JSON into the execution output without writing anywhere.'}
      </p>
    </section>
  )
}

const ENGINE_OPTIONS: ReadonlyArray<{ value: TranslatorEngine; label: string }> = [
  { value: 'mock', label: 'Mock (offline)' }, { value: 'deepl', label: 'DeepL' }, { value: 'openai', label: 'OpenAI' },
]

function TranslatorFields({ config, onChange }: { config: TranslatorConfig; onChange: (patch: TranslatorConfig) => void }) {
  return (
    <section className="flex flex-col gap-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Translation</h4>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="source-language">Source</Label>
          <Select value={config.sourceLanguage ?? ''} onValueChange={(v) => onChange({ sourceLanguage: v })}>
            <SelectTrigger id="source-language"><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{LANGUAGES.map((l) => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="target-language">Target</Label>
          <Select value={config.targetLanguage ?? ''} onValueChange={(v) => onChange({ targetLanguage: v })}>
            <SelectTrigger id="target-language"><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{LANGUAGES.map((l) => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="translator-engine">Engine</Label>
        <Select value={config.engine ?? 'mock'} onValueChange={(v) => onChange({ engine: v as TranslatorEngine })}>
          <SelectTrigger id="translator-engine"><SelectValue placeholder="Select" /></SelectTrigger>
          <SelectContent>{ENGINE_OPTIONS.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </section>
  )
}
```

### `src/components/workflow-builder/BuilderCanvas.tsx`

```tsx
import { useCallback, useEffect, useMemo, useState, type DragEvent as ReactDragEvent } from 'react'
import {
  Background, Controls, MarkerType, MiniMap, ReactFlow, ReactFlowProvider, addEdge,
  useEdgesState, useNodesState, useReactFlow,
  type Connection, type DefaultEdgeOptions, type EdgeChange, type NodeChange, type NodeMouseHandler, type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ArrowLeft, History, Loader2, Play, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { ExecutionDashboard } from '@/components/dashboard/ExecutionDashboard'
import { executionsApi, workflowsApi } from '@/services/api'
import type { Workflow } from '@/types/database'
import type { BuilderFlowEdge, BuilderFlowNode, GenericNodeData, WorkflowGraphSnapshot } from '@/types/workflow'
import { ConfigSidebar } from './ConfigSidebar'
import { GenericNode } from './nodes/GenericNode'
import { BuilderSidebar } from './palette/BuilderSidebar'
import { PALETTE_MIME_TYPE, type PaletteItem } from './palette/paletteItems'

const nodeTypes: NodeTypes = { generic: GenericNode }
const defaultEdgeOptions: DefaultEdgeOptions = {
  type: 'smoothstep', animated: false,
  markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 }, style: { strokeWidth: 1.5 },
}

let nodeSequence = 0
const nextNodeId = () => `n_${Date.now().toString(36)}_${++nodeSequence}`
const nextEdgeId = (source: string, target: string) => `e_${source}__${target}_${Date.now().toString(36)}`

function parseSnapshot(raw: unknown): WorkflowGraphSnapshot {
  if (raw && typeof raw === 'object') {
    const c = raw as Partial<WorkflowGraphSnapshot>
    if (Array.isArray(c.nodes) && Array.isArray(c.edges)) {
      return { nodes: c.nodes as BuilderFlowNode[], edges: c.edges as BuilderFlowEdge[] }
    }
  }
  return { nodes: [], edges: [] }
}

export interface BuilderCanvasProps {
  workflow: Workflow
  onBack?: () => void
  onSaved?: (workflow: Workflow) => void
}

export function BuilderCanvas(props: BuilderCanvasProps) {
  return <ReactFlowProvider><BuilderCanvasInner {...props} /></ReactFlowProvider>
}

function BuilderCanvasInner({ workflow, onBack, onSaved }: BuilderCanvasProps) {
  const initial = useMemo(() => parseSnapshot(workflow.graph), [workflow.graph])
  const [nodes, setNodes, onNodesChange] = useNodesState<BuilderFlowNode>(initial.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<BuilderFlowEdge>(initial.edges)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState(false)
  const [runsOpen, setRunsOpen] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const { screenToFlowPosition } = useReactFlow<BuilderFlowNode, BuilderFlowEdge>()

  const onDragOver = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }, [])

  const onDrop = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const raw = event.dataTransfer.getData(PALETTE_MIME_TYPE)
    if (!raw) return
    let item: PaletteItem
    try { item = JSON.parse(raw) as PaletteItem } catch (e) { console.error('[builder] bad palette item', e); return }
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY })
    const id = nextNodeId()
    setNodes((current) => [...current, { id, type: 'generic', position, data: { ...item.data } }])
    setSelectedNodeId(id)
  }, [screenToFlowPosition, setNodes])

  const onConnect = useCallback((connection: Connection) => {
    setEdges((current) => addEdge({ ...connection, id: nextEdgeId(connection.source, connection.target) }, current))
  }, [setEdges])

  const handleNodeClick: NodeMouseHandler<BuilderFlowNode> = useCallback((_e, node) => setSelectedNodeId(node.id), [])
  const handlePaneClick = useCallback(() => setSelectedNodeId(null), [])
  const selectedNode = useMemo<BuilderFlowNode | null>(() => nodes.find((n) => n.id === selectedNodeId) ?? null, [nodes, selectedNodeId])

  useEffect(() => {
    if (selectedNodeId && !nodes.some((n) => n.id === selectedNodeId)) setSelectedNodeId(null)
  }, [nodes, selectedNodeId])

  const patchNodeData = useCallback((id: string, patch: Partial<GenericNodeData>) => {
    setNodes((current) => current.map((n) => n.id === id ? { ...n, data: { ...n.data, ...patch } } : n))
  }, [setNodes])

  const handleDeleteNode = useCallback((id: string) => {
    setNodes((current) => current.filter((n) => n.id !== id))
    setEdges((current) => current.filter((e) => e.source !== id && e.target !== id))
    setSelectedNodeId(null)
  }, [setNodes, setEdges])

  const handleSave = useCallback(async () => {
    setSaving(true)
    const snapshot: WorkflowGraphSnapshot = { nodes, edges }
    try {
      const updated = await workflowsApi.saveGraph(workflow.id, snapshot)
      setLastSavedAt(new Date(updated.updated_at))
      onSaved?.(updated)
      toast.success('Workflow saved', { description: `${snapshot.nodes.length} nodes · ${snapshot.edges.length} edges` })
    } catch (e) {
      toast.error('Failed to save workflow', { description: e instanceof Error ? e.message : 'Unknown error' })
    } finally {
      setSaving(false)
    }
  }, [nodes, edges, workflow.id, onSaved])

  const canRun = nodes.length > 0

  const handleRun = useCallback(async () => {
    if (!canRun) return
    setRunning(true)
    try {
      const snapshot: WorkflowGraphSnapshot = { nodes, edges }
      const saved = await workflowsApi.saveGraph(workflow.id, snapshot)
      setLastSavedAt(new Date(saved.updated_at))
      onSaved?.(saved)
      const execution = await executionsApi.start(workflow.id)
      toast.success('Run started', { description: `Execution ${execution.id.slice(0, 8)} is now ${execution.status}` })
      setRunsOpen(true)
    } catch (e) {
      toast.error('Failed to start run', { description: e instanceof Error ? e.message : 'Unknown error' })
    } finally {
      setRunning(false)
    }
  }, [canRun, nodes, edges, workflow.id, onSaved])

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex items-center justify-between gap-3 border-b bg-card px-4 py-2">
        <div className="flex min-w-0 items-center gap-3">
          {onBack && <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft />Projects</Button>}
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-sm font-semibold">{workflow.name}</span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Visual builder</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {nodes.length} nodes · {edges.length} edges{lastSavedAt && <> · saved {lastSavedAt.toLocaleTimeString()}</>}
          </span>
          <Sheet open={runsOpen} onOpenChange={setRunsOpen}>
            <SheetTrigger asChild><Button size="sm" variant="ghost"><History />Runs</Button></SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
              <SheetHeader>
                <SheetTitle>Runs · {workflow.name}</SheetTitle>
                <SheetDescription>Live status of executions for this workflow.</SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-6"><ExecutionDashboard workflowId={workflow.id} /></div>
            </SheetContent>
          </Sheet>
          <Button size="sm" variant="outline" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />}{saving ? 'Saving…' : 'Save'}
          </Button>
          <Button size="sm" onClick={() => void handleRun()} disabled={running || !canRun} title={canRun ? 'Run this workflow' : 'Add at least one node first'}>
            {running ? <Loader2 className="animate-spin" /> : <Play />}{running ? 'Starting…' : 'Run'}
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <BuilderSidebar />
        <div className="relative flex-1" onDragOver={onDragOver} onDrop={onDrop}>
          <ReactFlow
            nodes={nodes} edges={edges} nodeTypes={nodeTypes} defaultEdgeOptions={defaultEdgeOptions}
            onNodesChange={onNodesChange as (changes: NodeChange<BuilderFlowNode>[]) => void}
            onEdgesChange={onEdgesChange as (changes: EdgeChange<BuilderFlowEdge>[]) => void}
            onConnect={onConnect} onNodeClick={handleNodeClick} onPaneClick={handlePaneClick}
            fitView fitViewOptions={{ padding: 0.2 }} className="bg-background">
            <Background gap={16} />
            <MiniMap pannable zoomable />
            <Controls />
          </ReactFlow>
          {nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="rounded-xl border border-dashed bg-card/70 px-6 py-4 text-center text-sm text-muted-foreground shadow-sm backdrop-blur">
                <p className="font-medium text-foreground">Empty canvas</p>
                <p className="mt-0.5">Drag a block from the left to start.</p>
              </div>
            </div>
          )}
        </div>
        <ConfigSidebar node={selectedNode} onPatch={patchNodeData} onClose={() => setSelectedNodeId(null)} onDelete={handleDeleteNode} />
      </div>
    </div>
  )
}
```

---

## 10. Edge function (run engine)

### `supabase/functions/_shared/cors.ts`

```ts
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function handlePreflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  return null
}
```

### `supabase/functions/run-workflow/types.ts`

```ts
export type NodeKind = 'source' | 'processor' | 'target'
export interface GithubConnectorConfig { repoUrl?: string; branch?: string; accessToken?: string; filePath?: string }
export type TranslatorEngine = 'mock' | 'deepl' | 'openai'
export interface TranslatorConfig { sourceLanguage?: string; targetLanguage?: string; engine?: TranslatorEngine }
export interface GenericNodeData { kind: NodeKind; provider: string | null; config: Record<string, unknown> }
export interface FlowNode { id: string; type: 'generic'; position: { x: number; y: number }; data: GenericNodeData }
export interface FlowEdge { id?: string; source: string; target: string }
export interface WorkflowGraphSnapshot { nodes: FlowNode[]; edges: FlowEdge[] }
export interface FilePayload { path: string; content: unknown }
```

### `supabase/functions/run-workflow/graph.ts`

```ts
import type { FlowEdge, FlowNode } from './types.ts'

export function topologicalOrder(nodes: FlowNode[], edges: FlowEdge[]): string[] {
  const indegree = new Map<string, number>(nodes.map((n) => [n.id, 0]))
  const adjacency = new Map<string, string[]>(nodes.map((n) => [n.id, []]))
  for (const { source, target } of edges) {
    if (!indegree.has(target) || !adjacency.has(source)) continue
    indegree.set(target, (indegree.get(target) ?? 0) + 1)
    adjacency.get(source)!.push(target)
  }
  const queue: string[] = []
  for (const [id, deg] of indegree) if (deg === 0) queue.push(id)
  const order: string[] = []
  while (queue.length > 0) {
    const id = queue.shift()!
    order.push(id)
    for (const next of adjacency.get(id) ?? []) {
      const nextDeg = (indegree.get(next) ?? 0) - 1
      indegree.set(next, nextDeg)
      if (nextDeg === 0) queue.push(next)
    }
  }
  if (order.length !== nodes.length) throw new Error('Workflow graph contains a cycle or unreachable nodes')
  return order
}
```

### `supabase/functions/run-workflow/providers/mock.ts`

```ts
import type { FilePayload } from '../types.ts'

export function pullFromMock(): FilePayload[] {
  return [{
    path: 'mock://strings.json',
    content: { greeting: 'Hello', farewell: 'Goodbye', title: 'Welcome to Gabagool', description: 'A localization workflow orchestrator.' },
  }]
}

export function pushToMock(payloads: FilePayload[]): { files: FilePayload[] } {
  return { files: payloads }
}
```

### `supabase/functions/run-workflow/providers/translator.ts`

```ts
import type { FilePayload, TranslatorConfig } from '../types.ts'

type TranslateFn = (text: string) => Promise<string>

async function translateTree(value: unknown, translate: TranslateFn): Promise<unknown> {
  if (typeof value === 'string') return translate(value)
  if (Array.isArray(value)) return Promise.all(value.map((v) => translateTree(v, translate)))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = await translateTree(v, translate)
    return out
  }
  return value
}

function makeMockEngine(targetLang: string): TranslateFn {
  return (text) => Promise.resolve(`[${targetLang}] ${text}`)
}

function makeDeeplEngine(sourceLang: string, targetLang: string): TranslateFn {
  const apiKey = Deno.env.get('DEEPL_API_KEY')
  if (!apiKey) throw new Error('translator/deepl: DEEPL_API_KEY is not set')
  const endpoint = apiKey.endsWith(':fx') ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate'
  return async (text) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: [text], source_lang: sourceLang.toUpperCase(), target_lang: targetLang.toUpperCase() }),
    })
    if (!res.ok) throw new Error(`deepl: ${res.status} ${await res.text()}`)
    const json = (await res.json()) as { translations?: { text: string }[] }
    return json.translations?.[0]?.text ?? text
  }
}

function makeOpenAIEngine(sourceLang: string, targetLang: string): TranslateFn {
  const apiKey = Deno.env.get('OPENAI_API_KEY')
  if (!apiKey) throw new Error('translator/openai: OPENAI_API_KEY is not set')
  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4o-mini'
  return async (text) => {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, temperature: 0,
        messages: [
          { role: 'system', content: `Translate from ${sourceLang} to ${targetLang}. Return only the translated string. Preserve placeholders like {name}, %s, %d, %(name)s.` },
          { role: 'user', content: text },
        ],
      }),
    })
    if (!res.ok) throw new Error(`openai: ${res.status} ${await res.text()}`)
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    return json.choices?.[0]?.message?.content?.trim() ?? text
  }
}

export async function translatePayloads(config: TranslatorConfig, payloads: FilePayload[]): Promise<FilePayload[]> {
  const sourceLang = config.sourceLanguage ?? 'en'
  const targetLang = config.targetLanguage ?? 'uk'
  const engineKey = config.engine ?? 'mock'
  const translate: TranslateFn =
    engineKey === 'deepl' ? makeDeeplEngine(sourceLang, targetLang)
    : engineKey === 'openai' ? makeOpenAIEngine(sourceLang, targetLang)
    : makeMockEngine(targetLang)
  const out: FilePayload[] = []
  for (const payload of payloads) out.push({ path: payload.path, content: await translateTree(payload.content, translate) })
  return out
}
```

### `supabase/functions/run-workflow/providers/github.ts`

```ts
import type { FilePayload, GithubConnectorConfig } from '../types.ts'

const GITHUB_API = 'https://api.github.com'

function parseGithubRepo(url: string): { owner: string; repo: string } {
  const match = url.match(/github\.com[/:]([^/]+)\/([^/.]+?)(?:\.git)?(?:\/.*)?$/i)
  if (!match) throw new Error(`Invalid GitHub URL: ${url}`)
  return { owner: match[1], repo: match[2] }
}

function requireConfig(config: GithubConnectorConfig) {
  if (!config.repoUrl) throw new Error('github: repoUrl is required')
  if (!config.accessToken) throw new Error('github: accessToken is required')
  if (!config.filePath) throw new Error('github: filePath is required')
  const { owner, repo } = parseGithubRepo(config.repoUrl)
  return { owner, repo, branch: config.branch ?? 'main', filePath: config.filePath.replace(/^\/+/, ''), accessToken: config.accessToken }
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'gabagool-orchestrator' }
}

function b64encodeUtf8(input: string): string {
  return btoa(Array.from(new TextEncoder().encode(input), (b) => String.fromCharCode(b)).join(''))
}
function b64decodeUtf8(input: string): string {
  const bytes = Uint8Array.from(atob(input.replace(/\s/g, '')), (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export async function pullFromGithub(config: GithubConnectorConfig): Promise<FilePayload[]> {
  const { owner, repo, branch, filePath, accessToken } = requireConfig(config)
  const url = `${GITHUB_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(filePath).replace(/%2F/g, '/')}?ref=${encodeURIComponent(branch)}`
  const res = await fetch(url, { headers: authHeaders(accessToken) })
  if (!res.ok) throw new Error(`github: failed to fetch ${filePath} (${res.status}): ${await res.text()}`)
  const json = (await res.json()) as { content?: string; encoding?: string; type?: string }
  if (json.type && json.type !== 'file') throw new Error(`github: ${filePath} is not a file (got ${json.type})`)
  if (!json.content || json.encoding !== 'base64') throw new Error(`github: ${filePath} has no base64 content`)
  let parsed: unknown
  try { parsed = JSON.parse(b64decodeUtf8(json.content)) } catch { throw new Error(`github: ${filePath} is not valid JSON`) }
  return [{ path: filePath, content: parsed }]
}

export async function pushToGithub(config: GithubConnectorConfig, payloads: FilePayload[]): Promise<{ commits: { path: string; sha: string }[] }> {
  const { owner, repo, branch, filePath, accessToken } = requireConfig(config)
  if (payloads.length === 0) throw new Error('github target: nothing to push')
  const [payload] = payloads
  const serialized = typeof payload.content === 'string' ? payload.content : JSON.stringify(payload.content, null, 2) + '\n'

  const lookupUrl = `${GITHUB_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(filePath).replace(/%2F/g, '/')}?ref=${encodeURIComponent(branch)}`
  let existingSha: string | undefined
  const existingRes = await fetch(lookupUrl, { headers: authHeaders(accessToken) })
  if (existingRes.ok) existingSha = ((await existingRes.json()) as { sha?: string }).sha
  else if (existingRes.status !== 404) throw new Error(`github target: lookup failed (${existingRes.status}): ${await existingRes.text()}`)

  const putUrl = `${GITHUB_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(filePath).replace(/%2F/g, '/')}`
  const putRes = await fetch(putUrl, {
    method: 'PUT',
    headers: { ...authHeaders(accessToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: `chore(i18n): update ${filePath} via Gabagool`, content: b64encodeUtf8(serialized), branch, ...(existingSha ? { sha: existingSha } : {}) }),
  })
  if (!putRes.ok) throw new Error(`github target: write failed (${putRes.status}): ${await putRes.text()}`)
  const j = (await putRes.json()) as { content?: { sha?: string } }
  return { commits: [{ path: filePath, sha: j.content?.sha ?? '' }] }
}
```

### `supabase/functions/run-workflow/index.ts`

```ts
// deno-lint-ignore-file no-explicit-any
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import { corsHeaders, handlePreflight } from '../_shared/cors.ts'
import { topologicalOrder } from './graph.ts'
import { pullFromGithub, pushToGithub } from './providers/github.ts'
import { pullFromMock, pushToMock } from './providers/mock.ts'
import { translatePayloads } from './providers/translator.ts'
import type { FilePayload, FlowNode, GithubConnectorConfig, TranslatorConfig, WorkflowGraphSnapshot } from './types.ts'

Deno.serve(async (req: Request) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let workflowId: string
  try {
    const body = (await req.json()) as { workflow_id?: string }
    if (!body.workflow_id) throw new Error('workflow_id is required')
    workflowId = body.workflow_id
  } catch (e) {
    return json({ error: (e as Error).message }, 400)
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing Authorization header' }, 401)
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supabaseUrl || !anonKey) return json({ error: 'Function is missing SUPABASE_URL/SUPABASE_ANON_KEY' }, 500)
  const supabase = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })

  const { data: userResult, error: userErr } = await supabase.auth.getUser()
  if (userErr || !userResult.user) return json({ error: 'Unauthorized' }, 401)
  const userId = userResult.user.id

  const { data: workflow, error: wfErr } = await supabase.from('workflows').select('id, user_id, name, graph').eq('id', workflowId).single()
  if (wfErr || !workflow) return json({ error: 'Workflow not found or not accessible' }, 404)

  const snapshot = parseSnapshot(workflow.graph)
  if (snapshot.nodes.length === 0) return json({ error: 'Workflow has no nodes; nothing to run' }, 400)

  const { data: execution, error: execErr } = await supabase
    .from('executions').insert({ workflow_id: workflow.id, user_id: userId, status: 'pending' }).select().single()
  if (execErr || !execution) return json({ error: execErr?.message ?? 'Failed to create execution' }, 500)

  const job = runWorkflow(supabase, execution.id, snapshot)
  const er = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime
  if (er?.waitUntil) er.waitUntil(job)
  else job.catch((e) => console.error('[run-workflow] background error', e))

  return json(execution, 202)
})

async function runWorkflow(supabase: SupabaseClient, executionId: string, snapshot: WorkflowGraphSnapshot): Promise<void> {
  try {
    await patchExecution(supabase, executionId, { status: 'in_progress' })
    const order = topologicalOrder(snapshot.nodes, snapshot.edges)
    const nodesById = new Map<string, FlowNode>(snapshot.nodes.map((n) => [n.id, n]))
    const outputs = new Map<string, FilePayload[]>()
    const incoming = new Map<string, string[]>(snapshot.nodes.map((n) => [n.id, []]))
    for (const edge of snapshot.edges) incoming.get(edge.target)?.push(edge.source)

    validateGraphTopology(snapshot.nodes, incoming)
    let finalOutput: unknown = null

    for (const nodeId of order) {
      const node = nodesById.get(nodeId)
      if (!node) continue
      const upstreamPayloads = (incoming.get(nodeId) ?? []).flatMap((id) => outputs.get(id) ?? [])
      const label = describeNode(nodeId, node)

      switch (node.data.kind) {
        case 'source': {
          if (node.data.provider === 'mock') outputs.set(nodeId, pullFromMock())
          else if (node.data.provider === 'github') outputs.set(nodeId, await pullFromGithub(node.data.config as GithubConnectorConfig))
          else throw new Error(`${label}: unsupported source provider "${node.data.provider}"`)
          break
        }
        case 'processor': {
          if (node.data.provider !== 'translator') throw new Error(`${label}: unsupported processor provider "${node.data.provider}"`)
          if (upstreamPayloads.length === 0) throw new Error(`${label}: no upstream files — connect a Source`)
          outputs.set(nodeId, await translatePayloads(node.data.config as TranslatorConfig, upstreamPayloads))
          break
        }
        case 'target': {
          if (upstreamPayloads.length === 0) throw new Error(`${label}: no upstream files — connect a Processor or Source`)
          if (node.data.provider === 'mock') { finalOutput = pushToMock(upstreamPayloads); outputs.set(nodeId, upstreamPayloads) }
          else if (node.data.provider === 'github') { finalOutput = await pushToGithub(node.data.config as GithubConnectorConfig, upstreamPayloads); outputs.set(nodeId, upstreamPayloads) }
          else throw new Error(`${label}: unsupported target provider "${node.data.provider}"`)
          break
        }
      }
    }

    await patchExecution(supabase, executionId, { status: 'completed', finished_at: new Date().toISOString(), output_data: finalOutput as any })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error'
    console.error('[run-workflow] failure:', message)
    await patchExecution(supabase, executionId, { status: 'failed', finished_at: new Date().toISOString(), error_message: message })
  }
}

function validateGraphTopology(nodes: FlowNode[], incoming: Map<string, string[]>): void {
  const problems: string[] = []
  let hasSource = false, hasTarget = false
  for (const node of nodes) {
    const incomingCount = incoming.get(node.id)?.length ?? 0
    const label = describeNode(node.id, node)
    if (node.data.kind === 'source') hasSource = true
    else if (node.data.kind === 'processor') { if (incomingCount === 0) problems.push(`${label} has no incoming edge`) }
    else if (node.data.kind === 'target') { hasTarget = true; if (incomingCount === 0) problems.push(`${label} has no incoming edge`) }
  }
  if (!hasSource) problems.push('Workflow has no Source node')
  if (!hasTarget) problems.push('Workflow has no Target node')
  if (problems.length > 0) throw new Error(`Graph is incomplete: ${problems.join('; ')}`)
}

function describeNode(nodeId: string, node: FlowNode): string {
  const provider = node.data.provider ?? 'unset'
  const kind = node.data.kind.charAt(0).toUpperCase() + node.data.kind.slice(1)
  return `${kind}/${provider} (${nodeId.slice(0, 12)})`
}

function parseSnapshot(raw: unknown): WorkflowGraphSnapshot {
  if (raw && typeof raw === 'object') {
    const c = raw as Partial<WorkflowGraphSnapshot>
    if (Array.isArray(c.nodes) && Array.isArray(c.edges)) return { nodes: c.nodes as FlowNode[], edges: c.edges }
  }
  return { nodes: [], edges: [] }
}

async function patchExecution(supabase: SupabaseClient, id: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.from('executions').update(patch).eq('id', id)
  if (error) console.error('[run-workflow] failed to patch execution', id, error.message)
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}
```
