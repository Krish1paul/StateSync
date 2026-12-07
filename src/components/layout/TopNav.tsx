import {
  Menu,
  CloudOff,
  Cloud,
  CheckCircle2,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Save,
  WifiOff,
  Clock,
  LogIn,
  LogOut,
  Laptop,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useAuthStore } from '@/store/useAuthStore'
import {
  deriveSyncStateBadge,
  useCloudSyncStore,
} from '@/store/useCloudSyncStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import type { AppSection, LocalDeviceIdentity } from '@/types/state'

const SECTION_META: Record<AppSection, { title: string; subtitle: string }> = {
  workspace: {
    title: 'Workspace',
    subtitle: 'Operational dashboard with automatic local persistence',
  },
  sync: {
    title: 'Sync Center',
    subtitle: 'Local persistence & cross-device cloud status',
  },
  recovery: {
    title: 'Recovery Center',
    subtitle: 'Snapshot timeline, comparison & point-in-time restoration',
  },
  conflicts: {
    title: 'Conflict Manager',
    subtitle: 'Three-way automatic merge & manual decision review',
  },
  devices: {
    title: 'Device Manager',
    subtitle: 'Active endpoint & previously registered account devices',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Local storage, Supabase environment & walkthroughs',
  },
}

interface TopNavProps {
  device: LocalDeviceIdentity
  onOpenMobileMenu: () => void
  onSaveNow: () => Promise<void>
}

export function TopNav({
  device,
  onOpenMobileMenu,
  onSaveNow,
}: TopNavProps) {
  const currentPage = useWorkspaceStore((s) => s.currentPage)
  const saveStatus = useWorkspaceStore((s) => s.saveStatus)
  const lastSavedAt = useWorkspaceStore((s) => s.lastSavedAt)
  const lastSavedRevision = useWorkspaceStore((s) => s.lastSavedRevision)
  const pendingQueueCount = useWorkspaceStore((s) => s.pendingQueueCount)
  const isOnline = useWorkspaceStore((s) => s.isOnline)
  const persistenceError = useWorkspaceStore((s) => s.persistenceError)
  const setCurrentPage = useWorkspaceStore((s) => s.setCurrentPage)

  const authStatus = useAuthStore((s) => s.status)
  const user = useAuthStore((s) => s.user)
  const openAuthModal = useAuthStore((s) => s.openAuthModal)
  const signOut = useAuthStore((s) => s.signOut)

  const cloudSyncing = useCloudSyncStore((s) => s.syncing)
  const failedUploadCount = useCloudSyncStore((s) => s.failedUploadCount)
  const conflict = useCloudSyncStore((s) => s.conflict)
  const activeMerge = useCloudSyncStore((s) => s.activeMerge)
  const lastCloudSyncAt = useCloudSyncStore((s) => s.lastCloudSyncAt)
  const syncedServerRevision = useCloudSyncStore((s) => s.syncedServerRevision)

  const syncBadge = deriveSyncStateBadge({
    isAuthenticated: authStatus === 'authenticated',
    hasConflict: Boolean(conflict || activeMerge?.hasUnresolvedConflicts),
    failedUploadCount,
    pendingUploadCount: pendingQueueCount,
    lastCloudSyncAt,
  })

  const meta = SECTION_META[currentPage]
  const formattedSavedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null

  const renderSavePill = () => {
    if (saveStatus === 'error') {
      return (
        <div
          title={persistenceError ?? 'Local persistence error'}
          className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>Save Error</span>
        </div>
      )
    }

    if (saveStatus === 'saving') {
      return (
        <div className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700">
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>Saving…</span>
        </div>
      )
    }

    if (saveStatus === 'dirty') {
      return (
        <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Unsaved changes…</span>
          <span className="sm:hidden">Editing</span>
        </div>
      )
    }

    return (
      <div className="hidden xl:flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
        <span>
          {formattedSavedTime ? 'Saved on this device' : 'Ready locally'}
        </span>
        {lastSavedRevision > 0 && (
          <span className="font-mono text-[11px] text-slate-500">
            #{lastSavedRevision}
          </span>
        )}
      </div>
    )
  }

  const renderCloudBadge = () => {
    if (syncBadge === 'CONFLICT_DETECTED') {
      return (
        <Badge variant="destructive" className="py-1 px-2.5">
          <AlertTriangle className="h-3 w-3" />
          <span>Conflicts Detected</span>
        </Badge>
      )
    }

    if (!isSupabaseConfigured) {
      return (
        <Badge variant="secondary" className="py-1 px-2.5">
          <CloudOff className="h-3 w-3 text-slate-500" />
          <span className="hidden sm:inline">Local Only</span>
          <span className="sm:hidden">Local</span>
        </Badge>
      )
    }

    if (cloudSyncing) {
      return (
        <Badge variant="default" className="py-1 px-2.5">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>Synchronizing…</span>
        </Badge>
      )
    }

    if (syncBadge === 'SYNC_FAILED') {
      return (
        <Badge variant="destructive" className="py-1 px-2.5">
          <AlertCircle className="h-3 w-3" />
          <span>Sync Failed ({failedUploadCount})</span>
        </Badge>
      )
    }

    if (syncBadge === 'CLOUD_SYNCED') {
      return (
        <Badge variant="success" className="py-1 px-2.5">
          <Cloud className="h-3 w-3" />
          <span className="hidden sm:inline">
            Synced to Cloud · #{syncedServerRevision}
          </span>
          <span className="sm:hidden">Synced</span>
        </Badge>
      )
    }

    if (syncBadge === 'SYNC_PENDING') {
      return (
        <Badge variant="warning" className="py-1 px-2.5">
          <Cloud className="h-3 w-3" />
          <span className="hidden sm:inline">
            Waiting to Sync ({pendingQueueCount})
          </span>
          <span className="sm:hidden">{pendingQueueCount} queued</span>
        </Badge>
      )
    }

    return (
      <Badge variant="secondary" className="py-1 px-2.5">
        <CloudOff className="h-3 w-3" />
        <span className="hidden sm:inline">Saved Locally</span>
        <span className="sm:hidden">Local</span>
      </Badge>
    )
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/90 bg-white/95 px-4 sm:px-6 backdrop-blur-xs">
      <div className="flex items-center gap-3 min-w-0">
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden shrink-0"
        >
          <Menu className="h-5 w-5" />
        </Button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-base font-semibold tracking-tight text-slate-900">
              {meta.title}
            </h1>
            <span className="hidden md:inline-block text-slate-300">/</span>
            <span className="hidden md:inline-block truncate text-xs text-slate-500">
              {meta.subtitle}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {!isOnline && (
          <Badge variant="warning" className="py-1 px-2">
            <WifiOff className="h-3 w-3" />
            Offline
          </Badge>
        )}

        {renderSavePill()}

        <Button
          size="sm"
          variant="secondary"
          onClick={() => void onSaveNow()}
          disabled={saveStatus === 'saving'}
          title="Save snapshot immediately to this device"
          className="h-8 px-2.5 text-xs"
        >
          <Save className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Save</span>
        </Button>

        <button
          type="button"
          onClick={() =>
            setCurrentPage(
              syncBadge === 'CONFLICT_DETECTED' ? 'conflicts' : 'sync',
            )
          }
          className="cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
          title="View synchronization status"
        >
          {renderCloudBadge()}
        </button>

        <button
          type="button"
          onClick={() => setCurrentPage('devices')}
          title={`Current device: ${device.deviceName} (${device.deviceId})`}
          className="hidden 2xl:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <Laptop className="h-3.5 w-3.5 text-slate-400" />
          <span className="font-mono text-[11px]">{device.deviceId}</span>
        </button>

        {isSupabaseConfigured &&
          (authStatus === 'authenticated' && user ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void signOut()}
              title={`Signed in as ${user.email} — Click to sign out`}
              className="h-8 px-2.5 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline max-w-[120px] truncate">
                {user.email}
              </span>
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={openAuthModal}
              className="h-8 px-3 text-xs"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </Button>
          ))}
      </div>
    </header>
  )
}
