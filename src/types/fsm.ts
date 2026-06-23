/**
 * Finite State Machine (FSM) definitions for workflow executions.
 *
 * The transition map mirrors the lifecycle implied by the `executions`
 * and `execution_logs` tables in the Supabase schema.
 */

import type { ExecutionStatus } from './database'

export type FSMState = ExecutionStatus

export interface FSMTransition {
  from: FSMState
  to: FSMState
  trigger: string
}

/** Allowed transitions out of each state. Terminal states have no successors. */
export const FSM_TRANSITIONS: Record<FSMState, FSMState[]> = {
  pending: ['in_progress', 'failed'],
  in_progress: ['completed', 'failed'],
  completed: [],
  failed: [],
}

export const TERMINAL_STATES = new Set<FSMState>(['completed', 'failed'])

export function canTransition(from: FSMState, to: FSMState): boolean {
  return FSM_TRANSITIONS[from].includes(to)
}

export function isTerminal(state: FSMState): boolean {
  return TERMINAL_STATES.has(state)
}

/**
 * Throws if a transition is illegal. Useful in service-layer guards
 * before writing a new status to the database.
 */
export function assertTransition(from: FSMState, to: FSMState): void {
  if (!canTransition(from, to)) {
    throw new Error(`Illegal FSM transition: ${from} -> ${to}`)
  }
}
