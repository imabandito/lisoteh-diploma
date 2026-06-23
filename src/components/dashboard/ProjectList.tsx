import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Plus, Trash2 } from 'lucide-react'

import { useAuth } from '@/hooks/useAuth'
import { workflowsApi } from '@/services/api'
import type { Workflow, WorkflowStatus } from '@/types/database'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

const STATUS_OPTIONS: readonly { value: WorkflowStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
]

const STATUS_VARIANTS: Record<
  WorkflowStatus,
  'default' | 'secondary' | 'outline'
> = {
  draft: 'secondary',
  active: 'default',
  archived: 'outline',
}

interface ProjectListProps {
  onOpen?: (workflow: Workflow) => void
}

export function ProjectList({ onOpen }: ProjectListProps = {}) {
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
      const rows = await workflowsApi.list()
      setWorkflows(rows)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load workflows')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleDelete = useCallback(
    async (id: string) => {
      setDeletingId(id)
      try {
        await workflowsApi.remove(id)
        setWorkflows((current) => current.filter((w) => w.id !== id))
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to delete workflow')
      } finally {
        setDeletingId(null)
      }
    },
    [],
  )

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
          <p className="text-sm text-muted-foreground">
            Localization projects you own. Create one to start orchestrating
            pulls, transforms and pushes.
          </p>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus />
              New workflow
            </Button>
          </DialogTrigger>
          <CreateWorkflowDialog
            userId={user?.id}
            onCreated={(created) => {
              setWorkflows((current) => [created, ...current])
              setDialogOpen(false)
            }}
            onError={setError}
          />
        </Dialog>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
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

function ProjectListBody({
  loading,
  workflows,
  deletingId,
  onCreateClick,
  onDelete,
  onOpen,
}: ProjectListBodyProps) {
  if (loading) {
    return (
      <div className="rounded-xl border p-6 text-sm text-muted-foreground">
        Loading workflows…
      </div>
    )
  }

  if (workflows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-12 text-center">
        <p className="text-sm text-muted-foreground">
          No projects found. Create one.
        </p>
        <Button onClick={onCreateClick}>
          <Plus />
          New workflow
        </Button>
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
              <TableCell className="max-w-[360px] truncate text-muted-foreground">
                {workflow.description ?? '—'}
              </TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANTS[workflow.status]}>
                  {workflow.status}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {new Date(workflow.updated_at).toLocaleString()}
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  {onOpen && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Open ${workflow.name}`}
                      onClick={() => onOpen(workflow)}
                    >
                      <ArrowRight />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${workflow.name}`}
                    disabled={deletingId === workflow.id}
                    onClick={() => onDelete(workflow.id)}
                  >
                    <Trash2 />
                  </Button>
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

function CreateWorkflowDialog({
  userId,
  onCreated,
  onError,
}: CreateWorkflowDialogProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<WorkflowStatus>('draft')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userId) {
      onError('You must be signed in to create a workflow.')
      return
    }
    setSubmitting(true)
    try {
      const created = await workflowsApi.create({
        user_id: userId,
        name: name.trim(),
        description: description.trim() || null,
        status,
      })
      setName('')
      setDescription('')
      setStatus('draft')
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
        <DialogDescription>
          A workflow groups the pull → process → push steps for one
          localization project.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workflow-name">Name</Label>
          <Input
            id="workflow-name"
            required
            minLength={1}
            maxLength={120}
            placeholder="Marketing site → Ukrainian"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workflow-description">Description</Label>
          <Textarea
            id="workflow-description"
            placeholder="Optional. What does this workflow do?"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="workflow-status">Status</Label>
          <Select
            value={status}
            onValueChange={(v) => setStatus(v as WorkflowStatus)}
          >
            <SelectTrigger id="workflow-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </DialogClose>
          <Button type="submit" disabled={submitting || !name.trim()}>
            {submitting ? 'Creating…' : 'Create workflow'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
