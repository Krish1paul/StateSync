import {
  CloudDownload,
  AlertTriangle,
  Laptop,
  X,
  GitCompareArrows,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useCloudSyncStore } from '@/store/useCloudSyncStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

interface RemoteUpdateBannerProps {
  onDownloadLatest: () => Promise<void>
}

export function RemoteUpdateBanner({
  onDownloadLatest,
}: RemoteUpdateBannerProps) {
  const notification = useCloudSyncStore((s) => s.remoteUpdateNotification)
  const conflict = useCloudSyncStore((s) => s.conflict)
  const downloading = useCloudSyncStore((s) => s.downloading)
  const setRemoteUpdateNotification = useCloudSyncStore(
    (s) => s.setRemoteUpdateNotification,
  )
  const setCurrentPage = useWorkspaceStore((s) => s.setCurrentPage)

  if (!notification && !conflict) return null

  if (conflict) {
    return (
      <div
        role="alert"
        className="mb-5 rounded-xl border border-red-200 bg-red-50/70 p-4 shadow-2xs"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-red-900">
                  Concurrent Edits Detected — Merge Required
                </span>
                <Badge variant="destructive" className="font-mono text-[10px]">
                  local #{conflict.localRevision} vs server #
                  {conflict.serverRevision}
                </Badge>
              </div>
              <p className="text-xs text-red-800/90 leading-relaxed">
                {conflict.message} Both versions are safely preserved without
                overwriting either side.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" onClick={() => setCurrentPage('conflicts')}>
              <GitCompareArrows className="h-3.5 w-3.5" />
              Resolve Conflicts
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void onDownloadLatest()}
              disabled={downloading}
            >
              <CloudDownload className="h-3.5 w-3.5" />
              {downloading ? 'Downloading…' : 'Download Server Copy'}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  if (!notification) return null

  return (
    <div
      role="status"
      className="mb-5 rounded-xl border border-sky-200 bg-sky-50/70 p-4 shadow-2xs"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-white text-sky-600">
            <CloudDownload className="h-4 w-4" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                Another device has updated this workspace
              </span>
              <Badge variant="default" className="font-mono text-[10px]">
                server rev #{notification.serverRevision}
              </Badge>
            </div>
            <p className="text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-mono font-medium text-slate-800">
                <Laptop className="h-3 w-3 text-slate-400" />
                {notification.deviceId}
              </span>{' '}
              uploaded a newer snapshot. Your current local edits have not been
              overwritten.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            onClick={() => void onDownloadLatest()}
            disabled={downloading}
          >
            <CloudDownload className="h-3.5 w-3.5" />
            {downloading ? 'Downloading…' : 'Download & Restore'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setRemoteUpdateNotification(null)}
            aria-label="Dismiss remote update notification"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}
