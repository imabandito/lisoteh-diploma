import { useState } from 'react'

import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Toaster } from '@/components/ui/sonner'
import { SignInForm } from '@/components/auth/SignInForm'
import { ProjectList } from '@/components/dashboard/ProjectList'
import { BuilderCanvas } from '@/components/workflow-builder/BuilderCanvas'
import type { Workflow } from '@/types/database'

type View =
  | { kind: 'projects' }
  | { kind: 'builder'; workflow: Workflow }

export function AppShell() {
  const { user, loading, signOut } = useAuth()
  const [view, setView] = useState<View>({ kind: 'projects' })

  if (loading) {
    return (
      <div className="grid min-h-svh place-items-center text-sm text-muted-foreground">
        Loading…
      </div>
    )
  }

  if (!user) {
    return (
      <>
        <div className="grid min-h-svh place-items-center px-4">
          <SignInForm />
        </div>
        <Toaster />
      </>
    )
  }

  return (
    <>
      <div className="flex h-svh flex-col">
        <header className="flex items-center justify-between border-b px-6 py-3">
          <div className="flex items-center gap-3">
            <span className="text-base font-semibold tracking-tight">
              Gabagool
            </span>
            <Separator orientation="vertical" className="h-5" />
            <span className="text-xs text-muted-foreground">
              Localization orchestrator
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">{user.email}</span>
            <Button variant="outline" size="sm" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-hidden">
          {view.kind === 'projects' ? (
            <main className="mx-auto h-full w-full max-w-6xl overflow-y-auto px-6 py-8">
              <ProjectList
                onOpen={(workflow) => setView({ kind: 'builder', workflow })}
              />
            </main>
          ) : (
            <BuilderCanvas
              workflow={view.workflow}
              onBack={() => setView({ kind: 'projects' })}
              onSaved={(workflow) => setView({ kind: 'builder', workflow })}
            />
          )}
        </div>
      </div>
      <Toaster />
    </>
  )
}
