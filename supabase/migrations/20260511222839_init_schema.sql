-- 1. Створення типів ENUM для суворої типізації станів
CREATE TYPE connection_type AS ENUM ('github', 'google_drive', 'deepl', 'openai');
CREATE TYPE step_type AS ENUM ('pull', 'process', 'push');
CREATE TYPE execution_status AS ENUM ('pending', 'in_progress', 'completed', 'failed');

-- 2. Таблиця підключень (Connectors)
CREATE TABLE connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type connection_type NOT NULL,
    credentials JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Таблиця шаблонів воркфлоу (Workflows)
CREATE TABLE workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Таблиця кроків воркфлоу (Workflow Steps)
CREATE TABLE workflow_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    connection_id UUID REFERENCES connections(id) ON DELETE SET NULL,
    type step_type NOT NULL,
    position INTEGER NOT NULL, -- Порядок кроку в ланцюжку
    config JSONB NOT NULL DEFAULT '{}'::jsonb, -- Налаштування (напр. мова, шлях до папки)
    UNIQUE(workflow_id, position)
);

-- 5. Таблиця запусків (Executions) — реалізація State Machine
CREATE TABLE executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status execution_status NOT NULL DEFAULT 'pending',
    started_at TIMESTAMPTZ DEFAULT now(),
    finished_at TIMESTAMPTZ,
    error_message TEXT
);

-- 6. Таблиця детальних логів виконання кроків
CREATE TABLE execution_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    execution_id UUID NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    step_id UUID NOT NULL REFERENCES workflow_steps(id) ON DELETE CASCADE,
    status execution_status NOT NULL DEFAULT 'pending',
    output_data JSONB,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Налаштування Row Level Security (RLS)
-- Це гарантує, що користувач бачить ТІЛЬКИ свої дані
ALTER TABLE connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE execution_logs ENABLE ROW LEVEL SECURITY;

-- Створення політик доступу (Policies)
CREATE POLICY "Користувачі можуть керувати власними підключеннями" 
ON connections FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Користувачі можуть керувати власними воркфлоу" 
ON workflows FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Кроки доступні через воркфлоу" 
ON workflow_steps FOR ALL USING (
    EXISTS (SELECT 1 FROM workflows WHERE workflows.id = workflow_steps.workflow_id AND workflows.user_id = auth.uid())
);

CREATE POLICY "Користувачі бачать власні запуски" 
ON executions FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Логи доступні через запуск" 
ON execution_logs FOR ALL USING (
    EXISTS (SELECT 1 FROM executions WHERE executions.id = execution_logs.execution_id AND executions.user_id = auth.uid())
);