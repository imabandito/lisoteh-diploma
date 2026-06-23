import { useCallback, useEffect, useState } from 'react'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { executionsApi } from '@/services/api'
import { useSupabaseRealtime } from '@/hooks/useSupabaseRealtime'
import type { Execution } from '@/types/database'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ExecutionStatusBadge } from './ExecutionStatusBadge'

interface ExecutionDashboardProps {
  workflowId: string
}

export function ExecutionDashboard({ workflowId }: ExecutionDashboardProps) {
  const [executions, setExecutions] = useState<Execution[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    executionsApi
      .listForWorkflow(workflowId)
      .then((rows) => {
        if (!cancelled) setExecutions(rows)
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load executions')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [workflowId])

  const applyChange = useCallback(
    (payload: RealtimePostgresChangesPayload<Execution>) => {
      setExecutions((current) => {
        switch (payload.eventType) {
          case 'INSERT':
            return [payload.new, ...current]
          case 'UPDATE':
            return current.map((e) =>
              e.id === payload.new.id ? { ...e, ...payload.new } : e,
            )
          case 'DELETE': {
            const oldId = (payload.old as Partial<Execution>).id
            return oldId ? current.filter((e) => e.id !== oldId) : current
          }
          default:
            return current
        }
      })
    },
    [],
  )

  useSupabaseRealtime({
    table: 'executions',
    filter: `workflow_id=eq.${workflowId}`,
    onChange: applyChange,
  })

  let body
  if (loading) {
    body = <p className="text-sm text-muted-foreground">Loading…</p>
  } else if (error) {
    body = <p className="text-sm text-destructive">{error}</p>
  } else if (executions.length === 0) {
    body = <p className="text-sm text-muted-foreground">No executions yet.</p>
  } else {
    body = (
      <ul className="flex flex-col gap-2">
        {executions.map((execution) => (
          <li
            key={execution.id}
            className="flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-mono text-xs text-muted-foreground">
                  {execution.id.slice(0, 8)}
                </span>
                <span>{new Date(execution.started_at).toLocaleString()}</span>
              </div>
              <ExecutionStatusBadge status={execution.status} />
            </div>

            {execution.error_message && (
              <p className="rounded border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
                {execution.error_message}
              </p>
            )}

            {execution.output_data != null && (
              <details className="group rounded border bg-muted/30">
                <summary className="cursor-pointer select-none px-2 py-1.5 text-xs font-medium text-muted-foreground group-open:text-foreground">
                  Output
                </summary>
                <pre className="max-h-64 overflow-auto border-t bg-background px-2 py-1.5 text-[11px] leading-tight">
                  {JSON.stringify(execution.output_data, null, 2)}
                </pre>
              </details>
            )}
          </li>
        ))}
      </ul>
    )
  }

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
