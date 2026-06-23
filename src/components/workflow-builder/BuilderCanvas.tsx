import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type DragEvent as ReactDragEvent,
} from 'react'
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type DefaultEdgeOptions,
  type EdgeChange,
  type NodeChange,
  type NodeMouseHandler,
  type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import { ArrowLeft, History, Loader2, Play, Save } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { ExecutionDashboard } from '@/components/dashboard/ExecutionDashboard'
import { executionsApi, workflowsApi } from '@/services/api'
import type { Workflow } from '@/types/database'
import type {
  BuilderFlowEdge,
  BuilderFlowNode,
  GenericNodeData,
  WorkflowGraphSnapshot,
} from '@/types/workflow'

import { ConfigSidebar } from './ConfigSidebar'
import { GenericNode } from './nodes/GenericNode'
import { BuilderSidebar } from './palette/BuilderSidebar'
import {
  PALETTE_MIME_TYPE,
  type PaletteItem,
} from './palette/paletteItems'

// -----------------------------------------------------------------------------
// Static configuration (declared at module scope so React Flow doesn't see a
// new object identity on every parent re-render).
// -----------------------------------------------------------------------------

const nodeTypes: NodeTypes = {
  generic: GenericNode,
}

const defaultEdgeOptions: DefaultEdgeOptions = {
  type: 'smoothstep',
  animated: false,
  markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
  style: { strokeWidth: 1.5 },
}

let nodeSequence = 0
const nextNodeId = () => `n_${Date.now().toString(36)}_${++nodeSequence}`
const nextEdgeId = (source: string, target: string) =>
  `e_${source}__${target}_${Date.now().toString(36)}`

// -----------------------------------------------------------------------------
// Snapshot parsing — defensive: `workflows.graph` is `Json | null` server-side.
// -----------------------------------------------------------------------------

function parseSnapshot(raw: unknown): WorkflowGraphSnapshot {
  if (raw && typeof raw === 'object') {
    const candidate = raw as Partial<WorkflowGraphSnapshot>
    if (Array.isArray(candidate.nodes) && Array.isArray(candidate.edges)) {
      return {
        nodes: candidate.nodes as BuilderFlowNode[],
        edges: candidate.edges as BuilderFlowEdge[],
      }
    }
  }
  return { nodes: [], edges: [] }
}

// -----------------------------------------------------------------------------
// Public component
// -----------------------------------------------------------------------------

export interface BuilderCanvasProps {
  workflow: Workflow
  onBack?: () => void
  /** Called with the updated row after a successful save. */
  onSaved?: (workflow: Workflow) => void
}

export function BuilderCanvas(props: BuilderCanvasProps) {
  return (
    <ReactFlowProvider>
      <BuilderCanvasInner {...props} />
    </ReactFlowProvider>
  )
}

// -----------------------------------------------------------------------------
// Inner component (needs to live inside ReactFlowProvider for useReactFlow)
// -----------------------------------------------------------------------------

function BuilderCanvasInner({ workflow, onBack, onSaved }: BuilderCanvasProps) {
  const initial = useMemo(() => parseSnapshot(workflow.graph), [workflow.graph])

  const [nodes, setNodes, onNodesChange] = useNodesState<BuilderFlowNode>(
    initial.nodes,
  )
  const [edges, setEdges, onEdgesChange] = useEdgesState<BuilderFlowEdge>(
    initial.edges,
  )
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState(false)
  const [runsOpen, setRunsOpen] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)

  const { screenToFlowPosition } = useReactFlow<
    BuilderFlowNode,
    BuilderFlowEdge
  >()

  // ---- Drop from sidebar ----------------------------------------------------

  const onDragOver = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }, [])

  const onDrop = useCallback(
    (event: ReactDragEvent<HTMLDivElement>) => {
      event.preventDefault()
      const raw = event.dataTransfer.getData(PALETTE_MIME_TYPE)
      if (!raw) return

      let item: PaletteItem
      try {
        item = JSON.parse(raw) as PaletteItem
      } catch (e) {
        console.error('[builder] Failed to parse dropped palette item', e)
        return
      }

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      })
      const id = nextNodeId()
      const newNode: BuilderFlowNode = {
        id,
        type: 'generic',
        position,
        data: { ...item.data },
      }

      setNodes((current) => [...current, newNode])
      setSelectedNodeId(id)
    },
    [screenToFlowPosition, setNodes],
  )

  // ---- Edge wiring ----------------------------------------------------------

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((current) =>
        addEdge(
          { ...connection, id: nextEdgeId(connection.source, connection.target) },
          current,
        ),
      )
    },
    [setEdges],
  )

  // ---- Selection ------------------------------------------------------------

  const handleNodeClick: NodeMouseHandler<BuilderFlowNode> = useCallback(
    (_event, node) => setSelectedNodeId(node.id),
    [],
  )
  const handlePaneClick = useCallback(() => setSelectedNodeId(null), [])

  const selectedNode = useMemo<BuilderFlowNode | null>(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  )

  // If the selected node gets deleted (e.g. via keyboard), clear the panel.
  useEffect(() => {
    if (selectedNodeId && !nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(null)
    }
  }, [nodes, selectedNodeId])

  // ---- Mutating node data ---------------------------------------------------

  const patchNodeData = useCallback(
    (id: string, patch: Partial<GenericNodeData>) => {
      setNodes((current) =>
        current.map((n) =>
          n.id === id ? { ...n, data: { ...n.data, ...patch } } : n,
        ),
      )
    },
    [setNodes],
  )

  const handleDeleteNode = useCallback(
    (id: string) => {
      setNodes((current) => current.filter((n) => n.id !== id))
      setEdges((current) =>
        current.filter((e) => e.source !== id && e.target !== id),
      )
      setSelectedNodeId(null)
    },
    [setNodes, setEdges],
  )

  // ---- Save ------------------------------------------------------------------

  const handleSave = useCallback(async () => {
    setSaving(true)
    const snapshot: WorkflowGraphSnapshot = { nodes, edges }
    try {
      const updated = await workflowsApi.saveGraph(workflow.id, snapshot)
      setLastSavedAt(new Date(updated.updated_at))
      onSaved?.(updated)
      toast.success('Workflow saved', {
        description: `${snapshot.nodes.length} nodes · ${snapshot.edges.length} edges`,
      })
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error'
      toast.error('Failed to save workflow', { description: message })
    } finally {
      setSaving(false)
    }
  }, [nodes, edges, workflow.id, onSaved])

  // ---- Run -------------------------------------------------------------------

  const canRun = nodes.length > 0

  const handleRun = useCallback(async () => {
    if (!canRun) return
    setRunning(true)
    try {
      // Always save first so the server-side run reads the same graph the
      // user is seeing — avoids "I clicked Run but it executed yesterday's
      // version" confusion.
      const snapshot: WorkflowGraphSnapshot = { nodes, edges }
      const saved = await workflowsApi.saveGraph(workflow.id, snapshot)
      setLastSavedAt(new Date(saved.updated_at))
      onSaved?.(saved)

      const execution = await executionsApi.start(workflow.id)
      toast.success('Run started', {
        description: `Execution ${execution.id.slice(0, 8)} is now ${execution.status}`,
      })
      setRunsOpen(true)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error'
      toast.error('Failed to start run', { description: message })
    } finally {
      setRunning(false)
    }
  }, [canRun, nodes, edges, workflow.id, onSaved])

  // ---- Render ---------------------------------------------------------------

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex items-center justify-between gap-3 border-b bg-card px-4 py-2">
        <div className="flex min-w-0 items-center gap-3">
          {onBack && (
            <Button variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft />
              Projects
            </Button>
          )}
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-sm font-semibold">
              {workflow.name}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Visual builder
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {nodes.length} nodes · {edges.length} edges
            {lastSavedAt && (
              <>
                {' '}· saved {lastSavedAt.toLocaleTimeString()}
              </>
            )}
          </span>
          <Sheet open={runsOpen} onOpenChange={setRunsOpen}>
            <SheetTrigger asChild>
              <Button size="sm" variant="ghost">
                <History />
                Runs
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-full overflow-y-auto sm:max-w-md"
            >
              <SheetHeader>
                <SheetTitle>Runs · {workflow.name}</SheetTitle>
                <SheetDescription>
                  Live status of executions for this workflow. Updates in
                  realtime as the Edge Function progresses.
                </SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-6">
                <ExecutionDashboard workflowId={workflow.id} />
              </div>
            </SheetContent>
          </Sheet>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? <Loader2 className="animate-spin" /> : <Save />}
            {saving ? 'Saving…' : 'Save'}
          </Button>
          <Button
            size="sm"
            onClick={() => void handleRun()}
            disabled={running || !canRun}
            title={canRun ? 'Run this workflow' : 'Add at least one node first'}
          >
            {running ? <Loader2 className="animate-spin" /> : <Play />}
            {running ? 'Starting…' : 'Run'}
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <BuilderSidebar />

        <div
          className="relative flex-1"
          onDragOver={onDragOver}
          onDrop={onDrop}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            defaultEdgeOptions={defaultEdgeOptions}
            onNodesChange={
              onNodesChange as (changes: NodeChange<BuilderFlowNode>[]) => void
            }
            onEdgesChange={
              onEdgesChange as (changes: EdgeChange<BuilderFlowEdge>[]) => void
            }
            onConnect={onConnect}
            onNodeClick={handleNodeClick}
            onPaneClick={handlePaneClick}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            className="bg-background"
          >
            <Background gap={16} />
            <MiniMap pannable zoomable />
            <Controls />
          </ReactFlow>

          {nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="rounded-xl border border-dashed bg-card/70 px-6 py-4 text-center text-sm text-muted-foreground shadow-sm backdrop-blur">
                <p className="font-medium text-foreground">Empty canvas</p>
                <p className="mt-0.5">Drag a block from the left to start.</p>
              </div>
            </div>
          )}

          {nodes.length > 0 && edges.length === 0 && (
            <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2">
              <div className="rounded-full border bg-card/90 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur">
                Drag from the colored dot on a block&apos;s right edge to the
                gray dot on the next block&apos;s left edge to connect them.
              </div>
            </div>
          )}
        </div>

        <ConfigSidebar
          node={selectedNode}
          onPatch={patchNodeData}
          onClose={() => setSelectedNodeId(null)}
          onDelete={handleDeleteNode}
        />
      </div>
    </div>
  )
}
