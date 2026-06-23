-- Add a JSONB column on workflows to store the React Flow snapshot
-- (`{ nodes, edges }`) produced by the visual builder.
--
-- We keep the column nullable: a workflow can exist with no graph yet
-- (e.g. just created from the dashboard, never opened in the builder).
--
-- Idempotent: safe to re-run.

ALTER TABLE public.workflows
  ADD COLUMN IF NOT EXISTS graph JSONB;

COMMENT ON COLUMN public.workflows.graph IS
  'React Flow snapshot { nodes, edges } for the visual workflow builder.';
