import type { FlowEdge, FlowNode } from './types.ts'

/**
 * Kahn's algorithm topological sort. Mirrors `src/utils/graph.ts` on the
 * frontend (duplicated here so the Edge Function has no relative-import
 * dependency on `/src`).
 *
 * Returns the node ids in execution order, or throws if the graph has a
 * cycle / disconnected components we can't sequence.
 */
export function topologicalOrder(
  nodes: FlowNode[],
  edges: FlowEdge[],
): string[] {
  const indegree = new Map<string, number>(nodes.map((n) => [n.id, 0]))
  const adjacency = new Map<string, string[]>(nodes.map((n) => [n.id, []]))

  for (const { source, target } of edges) {
    if (!indegree.has(target) || !adjacency.has(source)) continue
    indegree.set(target, (indegree.get(target) ?? 0) + 1)
    adjacency.get(source)!.push(target)
  }

  const queue: string[] = []
  for (const [id, deg] of indegree) {
    if (deg === 0) queue.push(id)
  }

  const order: string[] = []
  while (queue.length > 0) {
    const id = queue.shift()!
    order.push(id)
    for (const next of adjacency.get(id) ?? []) {
      const nextDeg = (indegree.get(next) ?? 0) - 1
      indegree.set(next, nextDeg)
      if (nextDeg === 0) queue.push(next)
    }
  }

  if (order.length !== nodes.length) {
    throw new Error('Workflow graph contains a cycle or unreachable nodes')
  }
  return order
}
