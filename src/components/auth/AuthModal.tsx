import { useEffect, useState } from 'react'
import {
  Lock,
  Mail,
  LogIn,
  UserPlus,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Layers,
  X,
} from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuthStore } from '@/store/useAuthStore'

interface AuthCardProps {
  onClose?: () => void
  title?: string
  description?: string
}

export function AuthCard({
  onClose,
  title = 'Sign in to StateSync Cloud',
  description = 'Authenticate to synchronize workspaces, revisions, and devices across endpoints.',
}: AuthCardProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const status = useAuthStore((s) => s.status)
  const submitting = useAuthStore((s) => s.submitting)
  const error = useAuthStore((s) => s.error)
  const infoMessage = useAuthStore((s) => s.infoMessage)
  const signIn = useAuthStore((s) => s.signIn)
  const signUp = useAuthStore((s) => s.signUp)
  const clearMessages = useAuthStore((s) => s.clearMessages)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (mode === 'login') {
      await signIn(email, password)
    } else {
      await signUp(email, password)
    }
  }

  return (
    <Card className="w-full max-w-md border-slate-200 bg-white shadow-lg">
      <CardHeader className="border-b border-slate-100">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base">{title}</CardTitle>
              <CardDescription className="mt-0.5">{description}</CardDescription>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close authentication modal"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-5 space-y-4">
        {status === 'expired' && !error && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Your session expired. Sign in again to resume cloud sync. All
              local edits remain preserved on this device.
            </span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{infoMessage}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">
              Email Address
            </span>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="pl-9"
              />
            </div>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">Password</span>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="password"
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="pl-9"
              />
            </div>
          </label>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {mode === 'login' ? 'Signing in…' : 'Creating account…'}
              </>
            ) : mode === 'login' ? (
              <>
                <LogIn className="h-4 w-4" />
                Sign In
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                Create Account
              </>
            )}
          </Button>
        </form>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs text-slate-500">
          <span>
            {mode === 'login'
              ? 'New to StateSync?'
              : 'Already have an account?'}
          </span>
          <button
            type="button"
            onClick={() => {
              clearMessages()
              setMode(mode === 'login' ? 'register' : 'login')
            }}
            className="font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
          >
            {mode === 'login' ? 'Create an account' : 'Sign in instead'}
          </button>
        </div>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          Local-first guarantee: signing in or out never deletes your local
          IndexedDB snapshots, and another account’s local edits are never
          uploaded automatically.
        </p>
      </CardContent>
    </Card>
  )
}

export function AuthModal() {
  const open = useAuthStore((s) => s.authModalOpen)
  const closeAuthModal = useAuthStore((s) => s.closeAuthModal)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, closeAuthModal])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to StateSync Cloud"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={closeAuthModal}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md">
        <AuthCard onClose={closeAuthModal} />
      </div>
    </div>
  )
}
