import { memo, useCallback } from 'react'
import {
  Handle,
  Position,
  useReactFlow,
  type NodeProps,
} from '@xyflow/react'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

import { KIND_STYLES } from '../kindStyles'
import type { BuilderFlowNode } from '@/types/workflow'
import { PROVIDER_OPTIONS } from '@/types/workflow'

/**
 * A single React Flow node that renders the same shell for every kind
 * (Source / Processor / Target). The only kind-specific bits are the icon,
 * the accent color, and the set of options inside the in-body provider
 * Select. Provider-specific configuration (Repo URL, languages, etc.) is
 * edited from the `ConfigSidebar` on the right.
 *
 * Handles:
 *   - source  →  one outgoing handle on the right
 *   - target  →  one incoming handle on the left
 *   - processor → both (passes data through)
 */
function GenericNodeComponent({
  id,
  data,
  selected,
}: NodeProps<BuilderFlowNode>) {
  const style = KIND_STYLES[data.kind]
  const Icon = style.Icon
  const options = PROVIDER_OPTIONS[data.kind]

  const { updateNodeData } = useReactFlow()

  const handleProviderChange = useCallback(
    (provider: string) => {
      // Changing provider resets `config` because the config schema is
      // provider-specific (Repo URL doesn't make sense for a Translator).
      updateNodeData(id, { provider, config: {} })
    },
    [id, updateNodeData],
  )

  const hasIncoming = data.kind !== 'source'
  const hasOutgoing = data.kind !== 'target'

  return (
    <div
      data-kind={data.kind}
      className={cn(
        'min-w-[220px] rounded-xl bg-card text-sm shadow-sm ring-1 ring-foreground/10 transition',
        selected && cn('ring-2', style.ringClass),
      )}
    >
      {hasIncoming && (
        <Handle
          type="target"
          position={Position.Left}
          className={cn(
            '!size-3 !rounded-full !border-2 !border-background !bg-muted-foreground/70 transition hover:!size-3.5 hover:!bg-foreground',
          )}
        />
      )}

      <header className="flex items-center gap-2.5 border-b px-3 py-2">
        <div
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-md',
            style.iconClass,
          )}
        >
          <Icon className="size-3.5" />
        </div>
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Block
          </span>
          <span className="truncate font-medium">{style.label}</span>
        </div>
      </header>

      {/* Body: provider Select. `nodrag`/`nopan` keep React Flow's drag/pan
          gestures off this element so the dropdown is usable. */}
      <div className="nodrag nopan px-3 py-2.5">
        <Select
          value={data.provider ?? undefined}
          onValueChange={handleProviderChange}
        >
          <SelectTrigger className="w-full" aria-label={`${style.label} provider`}>
            <SelectValue placeholder="Choose provider" />
          </SelectTrigger>
          <SelectContent>
            {options.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {hasOutgoing && (
        <Handle
          type="source"
          position={Position.Right}
          className={cn(
            '!size-3 !rounded-full !border-2 !border-background transition hover:!size-3.5',
            style.handleClass,
          )}
        />
      )}
    </div>
  )
}

export const GenericNode = memo(GenericNodeComponent)
