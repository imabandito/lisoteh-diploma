/**
 * Pure graph helpers used by the workflow builder + execution planner.
 *
 * The runtime can use these on the client (validating before save) or
 * inside an Edge Function (planning execution order) — no I/O here.
 */

export interface GraphEdge {
  source: string
  target: string
}

export interface GraphInput {
  nodes: string[]
  edges: GraphEdge[]
}

export interface TopoSortResult {
  /** Topologically sorted node ids, or `null` if a cycle was detected. */
  order: string[] | null
  /** When `order === null`, contains the nodes participating in cycles. */
  cycle: string[]
}

/**
 * Kahn's algorithm. Returns the topological order, or `null` if the graph
 * contains a cycle (with the offending nodes in `cycle`).
 */
export function topologicalSort({ nodes, edges }: GraphInput): TopoSortResult {
  const indegree = new Map<string, number>(nodes.map((n) => [n, 0]))
  const adjacency = new Map<string, string[]>(nodes.map((n) => [n, []]))

  for (const { source, target } of edges) {
    if (!indegree.has(target) || !adjacency.has(source)) continue
    indegree.set(target, (indegree.get(target) ?? 0) + 1)
    adjacency.get(source)!.push(target)
  }

  const queue: string[] = []
  for (const [node, deg] of indegree) {
    if (deg === 0) queue.push(node)
  }

  const order: string[] = []
  while (queue.length > 0) {
    const node = queue.shift()!
    order.push(node)
    for (const next of adjacency.get(node) ?? []) {
      const nextDeg = (indegree.get(next) ?? 0) - 1
      indegree.set(next, nextDeg)
      if (nextDeg === 0) queue.push(next)
    }
  }

  if (order.length !== nodes.length) {
    const cycle = nodes.filter((n) => (indegree.get(n) ?? 0) > 0)
    return { order: null, cycle }
  }
  return { order, cycle: [] }
}

export function hasCycle(graph: GraphInput): boolean {
  return topologicalSort(graph).order === null
}

/** Builds an adjacency list keyed by source node. Useful for BFS/DFS. */
export function buildAdjacency(graph: GraphInput): Map<string, string[]> {
  const adjacency = new Map<string, string[]>(graph.nodes.map((n) => [n, []]))
  for (const { source, target } of graph.edges) {
    adjacency.get(source)?.push(target)
  }
  return adjacency
}
