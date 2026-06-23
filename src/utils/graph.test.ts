import { describe, expect, it } from 'vitest'
import {
  buildAdjacency,
  hasCycle,
  topologicalSort,
  type GraphInput,
} from './graph'

describe('topologicalSort', () => {
  it('returns a valid order for a simple linear graph', () => {
    const graph: GraphInput = {
      nodes: ['a', 'b', 'c'],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
      ],
    }

    const { order, cycle } = topologicalSort(graph)

    expect(order).toEqual(['a', 'b', 'c'])
    expect(cycle).toEqual([])
  })

  it('respects dependencies in a diamond graph', () => {
    // a -> b, a -> c, b -> d, c -> d
    const graph: GraphInput = {
      nodes: ['a', 'b', 'c', 'd'],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'a', target: 'c' },
        { source: 'b', target: 'd' },
        { source: 'c', target: 'd' },
      ],
    }

    const { order } = topologicalSort(graph)

    expect(order).not.toBeNull()
    const pos = (n: string) => order!.indexOf(n)
    expect(pos('a')).toBeLessThan(pos('b'))
    expect(pos('a')).toBeLessThan(pos('c'))
    expect(pos('b')).toBeLessThan(pos('d'))
    expect(pos('c')).toBeLessThan(pos('d'))
  })

  it('handles disconnected components without cycles', () => {
    const graph: GraphInput = {
      nodes: ['a', 'b', 'x', 'y'],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'x', target: 'y' },
      ],
    }

    const { order } = topologicalSort(graph)

    expect(order).not.toBeNull()
    expect(order).toHaveLength(4)
    expect(order!.indexOf('a')).toBeLessThan(order!.indexOf('b'))
    expect(order!.indexOf('x')).toBeLessThan(order!.indexOf('y'))
  })

  it('returns an empty order for an empty graph', () => {
    expect(topologicalSort({ nodes: [], edges: [] })).toEqual({
      order: [],
      cycle: [],
    })
  })

  it('detects cycles and lists the offending nodes', () => {
    // a -> b -> c -> a, plus an unrelated z
    const graph: GraphInput = {
      nodes: ['a', 'b', 'c', 'z'],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
        { source: 'c', target: 'a' },
      ],
    }

    const { order, cycle } = topologicalSort(graph)

    expect(order).toBeNull()
    expect(cycle.sort()).toEqual(['a', 'b', 'c'])
    expect(cycle).not.toContain('z')
  })

  it('ignores edges pointing at nodes that are not declared', () => {
    // edge target "ghost" is not in nodes — should be ignored, not break.
    const graph: GraphInput = {
      nodes: ['a', 'b'],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'a', target: 'ghost' },
        { source: 'ghost', target: 'b' },
      ],
    }

    const { order } = topologicalSort(graph)

    expect(order).toEqual(['a', 'b'])
  })
})

describe('hasCycle', () => {
  it('is false for a DAG', () => {
    expect(
      hasCycle({
        nodes: ['a', 'b'],
        edges: [{ source: 'a', target: 'b' }],
      }),
    ).toBe(false)
  })

  it('is true when a back-edge exists', () => {
    expect(
      hasCycle({
        nodes: ['a', 'b'],
        edges: [
          { source: 'a', target: 'b' },
          { source: 'b', target: 'a' },
        ],
      }),
    ).toBe(true)
  })
})

describe('buildAdjacency', () => {
  it('produces a map keyed by every node, with edge targets per source', () => {
    const adjacency = buildAdjacency({
      nodes: ['a', 'b', 'c'],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'a', target: 'c' },
      ],
    })

    expect(adjacency.get('a')).toEqual(['b', 'c'])
    expect(adjacency.get('b')).toEqual([])
    expect(adjacency.get('c')).toEqual([])
  })

  it('skips edges whose source is not in the node list', () => {
    const adjacency = buildAdjacency({
      nodes: ['a'],
      edges: [{ source: 'ghost', target: 'a' }],
    })

    expect(adjacency.get('a')).toEqual([])
    expect(adjacency.has('ghost')).toBe(false)
  })
})
