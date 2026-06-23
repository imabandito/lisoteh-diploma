import type { ComponentProps } from 'react'
import type { ExecutionStatus } from '@/types/database'
import { Badge } from '@/components/ui/badge'

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>['variant']>

const VARIANTS: Record<ExecutionStatus, BadgeVariant> = {
  pending: 'secondary',
  in_progress: 'outline',
  completed: 'default',
  failed: 'destructive',
}

const LABELS: Record<ExecutionStatus, string> = {
  pending: 'Pending',
  in_progress: 'Running',
  completed: 'Completed',
  failed: 'Failed',
}

interface ExecutionStatusBadgeProps {
  status: ExecutionStatus
}

export function ExecutionStatusBadge({ status }: ExecutionStatusBadgeProps) {
  return <Badge variant={VARIANTS[status]}>{LABELS[status]}</Badge>
}
