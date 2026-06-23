import { useEffect, useRef } from 'react'
import type {
  RealtimePostgresChangesPayload,
  RealtimeChannel,
} from '@supabase/supabase-js'
import { supabase } from '@/services/supabase'
import type { Database } from '@/types/database'

type PublicTable = keyof Database['public']['Tables']
type RowOf<T extends PublicTable> = Database['public']['Tables'][T]['Row']

export interface UseSupabaseRealtimeOptions<T extends PublicTable> {
  /** Table to subscribe to (any table in the public schema). */
  table: T
  /** Postgres event(s) to listen for. Defaults to all (`*`). */
  event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*'
  /**
   * Optional server-side filter, e.g. `workflow_id=eq.${id}`. See:
   * https://supabase.com/docs/guides/realtime/postgres-changes#filtering
   */
  filter?: string
  /** Stable channel id. Defaults to `realtime:${table}`. */
  channel?: string
  /** Whether the subscription is active. Useful for conditional usage. */
  enabled?: boolean
  /** Invoked for every matching change event. */
  onChange: (payload: RealtimePostgresChangesPayload<RowOf<T>>) => void
}

/**
 * Subscribe to Postgres changes on a Supabase table via Realtime.
 *
 * The callback is held in a ref so consumers can pass inline lambdas
 * without re-subscribing on every render.
 */
export function useSupabaseRealtime<T extends PublicTable>(
  options: UseSupabaseRealtimeOptions<T>,
): void {
  const { table, event = '*', filter, channel, enabled = true, onChange } =
    options

  const handlerRef = useRef(onChange)
  useEffect(() => {
    handlerRef.current = onChange
  }, [onChange])

  useEffect(() => {
    if (!enabled) return

    const channelName = channel ?? `realtime:${String(table)}`
    const sub: RealtimeChannel = supabase
      .channel(channelName)
      .on(
        // The supabase-js typing requires the literal "postgres_changes" here.
        'postgres_changes' as never,
        {
          event,
          schema: 'public',
          table: String(table),
          ...(filter ? { filter } : {}),
        },
        (payload: RealtimePostgresChangesPayload<RowOf<T>>) => {
          handlerRef.current(payload)
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(sub)
    }
  }, [table, event, filter, channel, enabled])
}
