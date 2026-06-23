/**
 * Database schema types — mirror the Supabase migration in
 * `supabase/migrations/20260511222839_init_schema.sql`.
 *
 * Once Supabase CLI is wired up, this file can be replaced with
 * the auto-generated output of:
 *   supabase gen types typescript --local > src/types/database.ts
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type ConnectionType = 'github' | 'google_drive' | 'deepl' | 'openai'
export type StepType = 'pull' | 'process' | 'push'
export type ExecutionStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'failed'
export type WorkflowStatus = 'draft' | 'active' | 'archived'

export interface Database {
  public: {
    Tables: {
      connections: {
        Row: {
          id: string
          user_id: string
          name: string
          type: ConnectionType
          credentials: Json
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          type: ConnectionType
          credentials?: Json
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          type?: ConnectionType
          credentials?: Json
          created_at?: string
        }
        Relationships: []
      }
      workflows: {
        Row: {
          id: string
          user_id: string
          name: string
          description: string | null
          status: WorkflowStatus
          graph: Json | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          description?: string | null
          status?: WorkflowStatus
          graph?: Json | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          description?: string | null
          status?: WorkflowStatus
          graph?: Json | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      workflow_steps: {
        Row: {
          id: string
          workflow_id: string
          connection_id: string | null
          type: StepType
          position: number
          config: Json
        }
        Insert: {
          id?: string
          workflow_id: string
          connection_id?: string | null
          type: StepType
          position: number
          config?: Json
        }
        Update: {
          id?: string
          workflow_id?: string
          connection_id?: string | null
          type?: StepType
          position?: number
          config?: Json
        }
        Relationships: []
      }
      executions: {
        Row: {
          id: string
          workflow_id: string
          user_id: string
          status: ExecutionStatus
          started_at: string
          finished_at: string | null
          error_message: string | null
          output_data: Json | null
        }
        Insert: {
          id?: string
          workflow_id: string
          user_id: string
          status?: ExecutionStatus
          started_at?: string
          finished_at?: string | null
          error_message?: string | null
          output_data?: Json | null
        }
        Update: {
          id?: string
          workflow_id?: string
          user_id?: string
          status?: ExecutionStatus
          started_at?: string
          finished_at?: string | null
          error_message?: string | null
          output_data?: Json | null
        }
        Relationships: []
      }
      execution_logs: {
        Row: {
          id: string
          execution_id: string
          step_id: string
          status: ExecutionStatus
          output_data: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          execution_id: string
          step_id: string
          status?: ExecutionStatus
          output_data?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          execution_id?: string
          step_id?: string
          status?: ExecutionStatus
          output_data?: Json | null
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: {
      connection_type: ConnectionType
      step_type: StepType
      execution_status: ExecutionStatus
      workflow_status: WorkflowStatus
    }
    CompositeTypes: Record<string, never>
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']

export type InsertDto<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert']

export type UpdateDto<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update']

export type Connection = Tables<'connections'>
export type Workflow = Tables<'workflows'>
export type WorkflowStep = Tables<'workflow_steps'>
export type Execution = Tables<'executions'>
export type ExecutionLog = Tables<'execution_logs'>
