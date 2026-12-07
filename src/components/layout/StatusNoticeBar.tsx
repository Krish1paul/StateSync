import { CheckCircle2, AlertCircle, X, LogIn } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/store/useAuthStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

export function StatusNoticeBar() {
  const statusNotice = useWorkspaceStore((s) => s.statusNotice)
  const setStatusNotice = useWorkspaceStore((s) => s.setStatusNotice)
  const persistenceError = useWorkspaceStore((s) => s.persistenceError)
  const authStatus = useAuthStore((s) => s.status)
  const openAuthModal = useAuthStore((s) => s.openAuthModal)

  if (!statusNotice && !persistenceError && authStatus !== 'expired') {
    return null
  }

  return (
    <div className="mb-4 space-y-2">
      {authStatus === 'expired' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Authentication required — your cloud session expired. Local edits
              remain safely saved on this device.
            </span>
          </div>
          <Button size="sm" onClick={openAuthModal} className="h-7 text-xs">
            <LogIn className="h-3 w-3" />
            Sign In Again
          </Button>
        </div>
      )}

      {persistenceError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{persistenceError}</span>
          </div>
        </div>
      )}

      {statusNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss status message"
            className="rounded p-0.5 text-emerald-700/70 hover:bg-emerald-100 hover:text-emerald-900 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
