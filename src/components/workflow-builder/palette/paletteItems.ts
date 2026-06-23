import type { GenericNodeData, NodeKind } from '@/types/workflow'

/**
 * MIME type used to ferry palette items from the sidebar to the canvas via
 * the HTML5 drag-and-drop API. A custom MIME stays invisible to the browser's
 * default handlers (drag-to-tab, drag-to-OS), which is what we want.
 */
export const PALETTE_MIME_TYPE = 'application/x-gabagool-palette-item'

export interface PaletteItem {
  id: NodeKind
  /** React Flow node `type` — matches a key in the `nodeTypes` registry. */
  type: 'generic'
  label: string
  description: string
  data: GenericNodeData
}

export const PALETTE_ITEMS: readonly PaletteItem[] = [
  {
    id: 'source',
    type: 'generic',
    label: 'Source',
    description: 'Pull files from a remote source.',
    data: { kind: 'source', provider: null, config: {} },
  },
  {
    id: 'processor',
    type: 'generic',
    label: 'Processor',
    description: 'Transform content (translate, validate, …).',
    data: { kind: 'processor', provider: null, config: {} },
  },
  {
    id: 'target',
    type: 'generic',
    label: 'Target',
    description: 'Push processed files to a destination.',
    data: { kind: 'target', provider: null, config: {} },
  },
] as const
