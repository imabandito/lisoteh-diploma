-- Align the `workflows` table with the project-management dashboard:
--   * rename column `title` -> `name`
--   * add a typed `workflow_status` enum and `status` column
--   * add an `updated_at` trigger so the column stays accurate on UPDATE
--   * replace the broad FOR ALL policy with four explicit policies
--     (SELECT / INSERT / UPDATE / DELETE), each scoped to auth.uid() = user_id.
--
-- This migration is idempotent: it can be re-run safely.

-- 1. Workflow lifecycle status enum -------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'workflow_status') THEN
    CREATE TYPE workflow_status AS ENUM ('draft', 'active', 'archived');
  END IF;
END
$$;

-- 2. Rename workflows.title -> workflows.name (only if not yet renamed) -------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'workflows'
      AND column_name = 'title'
  ) THEN
    ALTER TABLE public.workflows RENAME COLUMN title TO name;
  END IF;
END
$$;

-- 3. Add status column ---------------------------------------------------------
ALTER TABLE public.workflows
  ADD COLUMN IF NOT EXISTS status workflow_status NOT NULL DEFAULT 'draft';

-- 4. Keep updated_at fresh on UPDATE ------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS workflows_set_updated_at ON public.workflows;
CREATE TRIGGER workflows_set_updated_at
BEFORE UPDATE ON public.workflows
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Row Level Security --------------------------------------------------------
ALTER TABLE public.workflows ENABLE ROW LEVEL SECURITY;

-- Replace the legacy "FOR ALL" policy created in the initial schema. We want
-- granular policies so we get explicit WITH CHECK on writes (defense in depth).
DROP POLICY IF EXISTS "Користувачі можуть керувати власними воркфлоу" ON public.workflows;
DROP POLICY IF EXISTS "Users can read own workflows" ON public.workflows;
DROP POLICY IF EXISTS "Users can insert own workflows" ON public.workflows;
DROP POLICY IF EXISTS "Users can update own workflows" ON public.workflows;
DROP POLICY IF EXISTS "Users can delete own workflows" ON public.workflows;

CREATE POLICY "Users can read own workflows"
ON public.workflows
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own workflows"
ON public.workflows
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own workflows"
ON public.workflows
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own workflows"
ON public.workflows
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);
