import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Wand2,
  type LucideIcon,
} from 'lucide-react'

import type { NodeKind } from '@/types/workflow'

export interface KindStyle {
  Icon: LucideIcon
  iconClass: string
  tagClass: string
  ringClass: string
  /** Solid accent for the outgoing connection handle. */
  handleClass: string
  label: string
}

/**
 * Single source of truth for kind colors / icons / labels. Used by both the
 * left palette sidebar and the on-canvas `GenericNode`.
 */
export const KIND_STYLES: Record<NodeKind, KindStyle> = {
  source: {
    Icon: ArrowDownToLine,
    iconClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    tagClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    ringClass: 'ring-emerald-500/40',
    handleClass: '!bg-emerald-500',
    label: 'Source',
  },
  processor: {
    Icon: Wand2,
    iconClass: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    tagClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
    ringClass: 'ring-violet-500/40',
    handleClass: '!bg-violet-500',
    label: 'Processor',
  },
  target: {
    Icon: ArrowUpFromLine,
    iconClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    tagClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
    ringClass: 'ring-blue-500/40',
    handleClass: '!bg-blue-500',
    label: 'Target',
  },
}
