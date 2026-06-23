-- Rename Ukrainian-named RLS policies introduced in
-- 20260511222839_init_schema.sql to English-named equivalents.
--
-- Faithful 1:1 renames — the access semantics for every table are unchanged.
-- The opportunity is also taken to add explicit WITH CHECK (...) clauses so
-- writes are validated against the same predicate as reads (the original
-- FOR ALL ... USING (...) policies had no WITH CHECK, which allowed an
-- attacker to UPDATE a row to belong to another user).
--
-- NOTE: the `workflows` table's Ukrainian policy was already dropped and
-- replaced with four explicit per-action policies in
-- 20260512000000_workflows_dashboard.sql, so it is not touched here.
--
-- This migration is idempotent: it drops both legacy and new policy names
-- before recreating, so it can be re-run safely.

-- connections -----------------------------------------------------------------
DROP POLICY IF EXISTS "Користувачі можуть керувати власними підключеннями"
  ON public.connections;
DROP POLICY IF EXISTS "Users manage own connections" ON public.connections;

CREATE POLICY "Users manage own connections"
ON public.connections
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- workflow_steps --------------------------------------------------------------
DROP POLICY IF EXISTS "Кроки доступні через воркфлоу" ON public.workflow_steps;
DROP POLICY IF EXISTS "Users access steps via parent workflow"
  ON public.workflow_steps;

CREATE POLICY "Users access steps via parent workflow"
ON public.workflow_steps
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.workflows w
    WHERE w.id = workflow_steps.workflow_id
      AND w.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.workflows w
    WHERE w.id = workflow_steps.workflow_id
      AND w.user_id = auth.uid()
  )
);

-- executions ------------------------------------------------------------------
DROP POLICY IF EXISTS "Користувачі бачать власні запуски" ON public.executions;
DROP POLICY IF EXISTS "Users manage own executions" ON public.executions;

CREATE POLICY "Users manage own executions"
ON public.executions
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- execution_logs --------------------------------------------------------------
DROP POLICY IF EXISTS "Логи доступні через запуск" ON public.execution_logs;
DROP POLICY IF EXISTS "Users access logs via parent execution"
  ON public.execution_logs;

CREATE POLICY "Users access logs via parent execution"
ON public.execution_logs
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.executions e
    WHERE e.id = execution_logs.execution_id
      AND e.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.executions e
    WHERE e.id = execution_logs.execution_id
      AND e.user_id = auth.uid()
  )
);
