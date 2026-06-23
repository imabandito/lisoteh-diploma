import { describe, expect, it } from 'vitest'
import {
  assertTransition,
  canTransition,
  FSM_TRANSITIONS,
  isTerminal,
  type FSMState,
} from './fsm'

const ALL_STATES: FSMState[] = ['pending', 'in_progress', 'completed', 'failed']

describe('canTransition', () => {
  it.each([
    ['pending', 'in_progress'],
    ['pending', 'failed'],
    ['in_progress', 'completed'],
    ['in_progress', 'failed'],
  ] as const)('allows %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true)
  })

  it.each([
    ['pending', 'completed'],
    ['in_progress', 'pending'],
    ['completed', 'in_progress'],
    ['failed', 'in_progress'],
    ['completed', 'failed'],
    ['failed', 'completed'],
  ] as const)('rejects %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false)
  })

  it('rejects no-op transitions for every state', () => {
    for (const s of ALL_STATES) {
      expect(canTransition(s, s)).toBe(false)
    }
  })
})

describe('isTerminal', () => {
  it('is true for completed and failed', () => {
    expect(isTerminal('completed')).toBe(true)
    expect(isTerminal('failed')).toBe(true)
  })

  it('is false for pending and in_progress', () => {
    expect(isTerminal('pending')).toBe(false)
    expect(isTerminal('in_progress')).toBe(false)
  })

  it('agrees with FSM_TRANSITIONS: terminal states have no successors', () => {
    for (const s of ALL_STATES) {
      const noSuccessors = FSM_TRANSITIONS[s].length === 0
      expect(isTerminal(s)).toBe(noSuccessors)
    }
  })
})

describe('assertTransition', () => {
  it('does not throw on legal transitions', () => {
    expect(() => assertTransition('pending', 'in_progress')).not.toThrow()
    expect(() => assertTransition('in_progress', 'completed')).not.toThrow()
  })

  it('throws with a helpful message on illegal transitions', () => {
    expect(() => assertTransition('completed', 'in_progress')).toThrow(
      /completed -> in_progress/,
    )
  })
})
