import type { FilePayload } from '../types.ts'

/**
 * Mock source — emits a small, deterministic fixture so users can exercise
 * the full pipeline without any external credentials.
 */
export function pullFromMock(): FilePayload[] {
  return [
    {
      path: 'mock://strings.json',
      content: {
        greeting: 'Hello',
        farewell: 'Goodbye',
        title: 'Welcome to Gabagool',
        description: 'A localization workflow orchestrator.',
      },
    },
  ]
}

/**
 * Mock target — simply returns the payloads it received so the entry handler
 * can surface them via `executions.output_data`. Useful for screenshots.
 */
export function pushToMock(payloads: FilePayload[]): {
  files: FilePayload[]
} {
  return { files: payloads }
}
