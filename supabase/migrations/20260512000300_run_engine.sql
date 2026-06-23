-- Run engine support:
--   * `executions.output_data` (JSONB) — captures the final translated payload
--     or any other end-of-run artifact the Edge Function wants to surface.
--   * REPLICA IDENTITY FULL on `executions` — without this, Realtime UPDATE
--     payloads only carry the primary key (the rest is the OLD row's PK).
--   * `executions` is added to the `supabase_realtime` publication so the
--     ExecutionDashboard can subscribe to postgres_changes.
--
-- Idempotent: safe to re-run.

-- 1. Output column ------------------------------------------------------------
ALTER TABLE public.executions
  ADD COLUMN IF NOT EXISTS output_data JSONB;

COMMENT ON COLUMN public.executions.output_data IS
  'Final payload captured by the run engine (e.g. translated JSON).';

-- 2. Replica identity so Realtime UPDATE payloads include the full row -------
ALTER TABLE public.executions REPLICA IDENTITY FULL;

-- 3. Add to the realtime publication (only if not already in it) -------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'executions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.executions;
  END IF;
END
$$;
