import { useEffect, useMemo, useState } from 'react'
import {
  Cloud,
  CloudOff,
  CloudDownload,
  RefreshCw,
  RotateCcw,
  Wifi,
  WifiOff,
  Clock,
  ListChecks,
  Save,
  AlertTriangle,
  AlertCircle,
  History,
  UserCheck,
  Laptop,
  Radio,
  HardDrive,
} from 'lucide-react'
import { AuthCard } from '@/components/auth/AuthModal'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import { isSupabaseConfigured, supabaseConfigStatus } from '@/lib/supabase'
import { persistenceService } from '@/services/persistenceService'
import { useAuthStore } from '@/store/useAuthStore'
import {
  deriveSyncStateBadge,
  useCloudSyncStore,
} from '@/store/useCloudSyncStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import type { CloudSyncStateBadge } from '@/types/cloud'
import type { PendingSyncQueueItem } from '@/types/state'

interface SyncCenterViewProps {
  onSaveNow: () => Promise<void>
  onSyncNow: () => Promise<void>
  onDownloadLatest: () => Promise<void>
  onRetryFailed: () => Promise<void>
}

const BADGE_CONFIG: Record<
  CloudSyncStateBadge,
  { label: string; variant: 'secondary' | 'success' | 'warning' | 'destructive' }
> = {
  LOCAL_SAVED: { label: 'Saved on This Device', variant: 'secondary' },
  CLOUD_SYNCED: { label: 'Synced to Cloud', variant: 'success' },
  SYNC_PENDING: { label: 'Waiting to Sync', variant: 'warning' },
  SYNC_FAILED: { label: 'Sync Failed', variant: 'destructive' },
  CONFLICT_DETECTED: { label: 'Conflicts Detected', variant: 'destructive' },
}

export function SyncCenterView({
  onSaveNow,
  onSyncNow,
  onDownloadLatest,
  onRetryFailed,
}: SyncCenterViewProps) {
  const device = useMemo(() => getOrCreateDeviceIdentity(), [])

  const workspaceId = useWorkspaceStore((s) => s.workspaceId)
  const workspaceName = useWorkspaceStore((s) => s.workspaceName)
  const saveStatus = useWorkspaceStore((s) => s.saveStatus)
  const lastSavedAt = useWorkspaceStore((s) => s.lastSavedAt)
  const lastSavedRevision = useWorkspaceStore((s) => s.lastSavedRevision)
  const pendingQueueCount = useWorkspaceStore((s) => s.pendingQueueCount)
  const isOnline = useWorkspaceStore((s) => s.isOnline)

  const authStatus = useAuthStore((s) => s.status)
  const user = useAuthStore((s) => s.user)

  const cloudWorkspace = useCloudSyncStore((s) => s.cloudWorkspace)
  const registeredDevices = useCloudSyncStore((s) => s.registeredDevices)
  const latestServerRevision = useCloudSyncStore((s) => s.latestServerRevision)
  const syncedServerRevision = useCloudSyncStore((s) => s.syncedServerRevision)
  const lastCloudSyncAt = useCloudSyncStore((s) => s.lastCloudSyncAt)
  const syncing = useCloudSyncStore((s) => s.syncing)
  const downloading = useCloudSyncStore((s) => s.downloading)
  const failedUploadCount = useCloudSyncStore((s) => s.failedUploadCount)
  const lastSyncError = useCloudSyncStore((s) => s.lastSyncError)
  const conflict = useCloudSyncStore((s) => s.conflict)
  const realtimeConnected = useCloudSyncStore((s) => s.realtimeConnected)
  const syncHistory = useCloudSyncStore((s) => s.syncHistory)

  const [queueItems, setQueueItems] = useState<PendingSyncQueueItem[]>([])
  const [showHistory, setShowHistory] = useState(true)

  const isAuthenticated = authStatus === 'authenticated' && Boolean(user)

  const syncStateBadge = deriveSyncStateBadge({
    isAuthenticated,
    hasConflict: Boolean(conflict),
    failedUploadCount,
    pendingUploadCount: pendingQueueCount,
    lastCloudSyncAt,
  })
  const badgeMeta = BADGE_CONFIG[syncStateBadge]

  useEffect(() => {
    let active = true
    async function loadQueue() {
      const items = await persistenceService.getPendingSyncQueue(workspaceId)
      if (active) {
        setQueueItems(items)
      }
    }
    void loadQueue()
    return () => {
      active = false
    }
  }, [
    workspaceId,
    pendingQueueCount,
    lastSavedRevision,
    lastCloudSyncAt,
    syncing,
  ])

  const failedItemsCount = queueItems.filter((i) => i.status === 'failed').length
  const effectiveFailedCount = Math.max(failedUploadCount, failedItemsCount)

  return (
    <div className="space-y-6">
      {/* Main Cloud & Local Status Card */}
      <Card>
        <CardHeader className="border-b border-slate-100">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 text-indigo-600">
                {isSupabaseConfigured && isAuthenticated ? (
                  <Cloud className="h-5 w-5" />
                ) : (
                  <CloudOff className="h-5 w-5 text-slate-500" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">
                    Synchronization Overview
                  </CardTitle>
                  <Badge variant={badgeMeta.variant}>{badgeMeta.label}</Badge>
                </div>
                <CardDescription className="mt-0.5">
                  {!isOnline
                    ? 'Saved locally — waiting for connection to resume cloud sync.'
                    : isSupabaseConfigured
                      ? isAuthenticated
                        ? syncStateBadge === 'CLOUD_SYNCED'
                          ? `Your workspace is synced across ${Math.max(1, registeredDevices.length)} ${Math.max(1, registeredDevices.length) === 1 ? 'device' : 'devices'} · ${user?.email}`
                          : `Connected as ${user?.email} · Workspace: ${cloudWorkspace?.name ?? workspaceName}`
                        : 'Authentication required — sign in to connect this device to cloud sync.'
                      : `Running in local-only mode (${supabaseConfigStatus.reason}).`}
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isOnline ? 'success' : 'warning'}>
                {isOnline ? (
                  <>
                    <Wifi className="h-3 w-3" />
                    Online
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3" />
                    Offline
                  </>
                )}
              </Badge>
              {realtimeConnected && isAuthenticated && (
                <Badge variant="default">
                  <Radio className="h-3 w-3" />
                  Realtime Listening
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-5">
          {/* Plain-English Distinction: Saved on this device vs Synced across your devices */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex items-start gap-3 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5">
              <HardDrive className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <div className="font-semibold text-slate-900">
                  Saved on this device
                </div>
                <p className="mt-0.5 text-slate-600">
                  Your edits are automatically stored in this browser’s
                  IndexedDB. Closing or refreshing the browser will not lose
                  your work, even while offline.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5">
              <Cloud className="h-4 w-4 shrink-0 text-indigo-600 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <div className="font-semibold text-slate-900">
                  Synced across your devices
                </div>
                <p className="mt-0.5 text-slate-600">
                  Only shown after the Supabase server confirms receipt of your
                  snapshot. Sign in on another device to resume the exact same
                  workspace.
                </p>
              </div>
            </div>
          </div>

          {/* Action controls */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => void onSyncNow()}
              disabled={
                !isAuthenticated || !cloudWorkspace || syncing || !isOnline
              }
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`}
              />
              {syncing ? 'Synchronizing…' : 'Sync Now'}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={() => void onDownloadLatest()}
              disabled={
                !isAuthenticated || !cloudWorkspace || downloading || !isOnline
              }
            >
              <CloudDownload className="h-3.5 w-3.5" />
              {downloading ? 'Downloading…' : 'Download Latest'}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={() => void onRetryFailed()}
              disabled={
                !isAuthenticated ||
                !cloudWorkspace ||
                syncing ||
                !isOnline ||
                effectiveFailedCount === 0
              }
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Failed ({effectiveFailedCount})
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => void onSaveNow()}
              disabled={saveStatus === 'saving'}
            >
              <Save className="h-3.5 w-3.5" />
              Save Locally
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowHistory((prev) => !prev)}
            >
              <History className="h-3.5 w-3.5" />
              {showHistory ? 'Hide Activity' : 'View Activity'}
            </Button>
          </div>

          {/* Error / Conflict callout */}
          {(lastSyncError || conflict) && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
              {conflict ? (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
              )}
              <div>
                <div className="font-semibold">
                  {conflict ? 'Revision Conflict Detected' : 'Last Sync Error'}
                </div>
                <div className="mt-0.5 text-red-700">
                  {conflict ? conflict.message : lastSyncError}
                </div>
              </div>
            </div>
          )}

          {/* Telemetry grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Account &amp; Device</span>
                <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
              </div>
              <div className="mt-1.5 text-sm font-semibold text-slate-900 truncate">
                {isAuthenticated
                  ? user?.email
                  : isSupabaseConfigured
                    ? 'Not Signed In'
                    : 'Local-Only Mode'}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500 flex items-center gap-1">
                <Laptop className="h-3 w-3" />
                {device.deviceId}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
              <div className="text-xs text-slate-500">
                Revisions (Local / Server)
              </div>
              <div className="mt-1.5 font-mono text-lg font-semibold text-slate-900">
                <span className="text-indigo-700">#{lastSavedRevision}</span>
                <span className="mx-1.5 text-slate-300">/</span>
                <span className="text-emerald-700">
                  #{Math.max(syncedServerRevision, latestServerRevision)}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {cloudWorkspace
                  ? `${Math.max(1, registeredDevices.length)} registered device(s)`
                  : 'No cloud workspace connected'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
              <div className="text-xs text-slate-500">
                Queue (Pending / Failed)
              </div>
              <div className="mt-1.5 font-mono text-lg font-semibold">
                <span className="text-amber-700">{pendingQueueCount}</span>
                <span className="mx-1.5 text-slate-300">/</span>
                <span
                  className={
                    effectiveFailedCount > 0 ? 'text-red-600' : 'text-slate-400'
                  }
                >
                  {effectiveFailedCount}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {isOnline
                  ? 'Ready for cloud upload'
                  : 'Queued safely offline'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Last Cloud Sync</span>
                <Clock className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <div className="mt-1.5 font-mono text-sm font-semibold text-slate-900">
                {lastCloudSyncAt
                  ? new Date(lastCloudSyncAt).toLocaleTimeString()
                  : 'Not yet synced'}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                Local save:{' '}
                {lastSavedAt
                  ? new Date(lastSavedAt).toLocaleTimeString()
                  : '—'}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Inline Authentication Gate when Supabase is configured but user is signed out */}
      {isSupabaseConfigured && !isAuthenticated && (
        <div className="flex justify-center">
          <AuthCard
            title="Sign in for Cross-Device Sync"
            description="Your local workspace is already saved on this device. Authenticate to synchronize across endpoints."
          />
        </div>
      )}

      {/* Synchronization History Log */}
      {showHistory && (
        <Card>
          <CardHeader className="border-b border-slate-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-slate-500" />
                <CardTitle>Recent Synchronization Activity</CardTitle>
              </div>
              <span className="font-mono text-xs text-slate-400">
                {syncHistory.length} events
              </span>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {syncHistory.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500">
                No cloud synchronization events recorded in this session yet.
              </div>
            ) : (
              <div className="space-y-2">
                {syncHistory.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-slate-50/50 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <Badge
                        variant={
                          evt.direction === 'conflict' ||
                          evt.direction === 'error'
                            ? 'destructive'
                            : evt.direction === 'upload' ||
                                evt.direction === 'download'
                              ? 'success'
                              : 'default'
                        }
                        className="text-[10px] uppercase"
                      >
                        {evt.direction}
                      </Badge>
                      <span className="text-slate-700">{evt.summary}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Real Pending Sync Queue Table */}
      <Card>
        <CardHeader className="border-b border-slate-100">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-indigo-600" />
              <CardTitle>Local Upload Queue (IndexedDB)</CardTitle>
            </div>
            <span className="font-mono text-xs text-slate-400">
              {queueItems.length} entries
            </span>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {queueItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500">
              No queued items yet. Edit any widget in Workspace to record an
              idempotent local snapshot.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-4">Local Rev</th>
                    <th className="py-2.5 pr-4">Server Rev</th>
                    <th className="py-2.5 pr-4">Trigger</th>
                    <th className="py-2.5 pr-4">Queued At</th>
                    <th className="py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {queueItems.map((item) => (
                    <tr key={item.id} className="text-slate-700">
                      <td className="py-2.5 pr-4 font-mono font-medium text-indigo-700">
                        rev #{item.revision}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-emerald-700">
                        {item.serverRevision ? `srv #${item.serverRevision}` : '—'}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant="secondary" className="text-[10px]">
                          {item.payload.reason}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-500">
                        {new Date(item.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5">
                        <Badge
                          variant={
                            item.status === 'processed'
                              ? 'success'
                              : item.status === 'failed' ||
                                  item.status === 'conflict'
                                ? 'destructive'
                                : 'warning'
                          }
                          className="text-[10px]"
                        >
                          {item.status === 'processed'
                            ? 'Synced to Cloud'
                            : item.status === 'conflict'
                              ? 'Conflict'
                              : item.status === 'failed'
                                ? 'Failed'
                                : 'Waiting to Sync'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
