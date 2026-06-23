import { AuthProvider } from '@/components/auth/AuthProvider'
import { AppShell } from '@/components/layout/AppShell'

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  )
}
