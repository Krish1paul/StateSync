import { useState } from 'react'
import {
  History,
  RotateCcw,
  FileJson,
  X,
  AlertTriangle,
  Laptop,
  Clock,
  Layers,
  CheckSquare,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import type { SnapshotRecord } from '@/types/state'

interface RecoveryBannerProps {
  onRestore: (snapshot: SnapshotRecord) => Promise<void>
  onDismiss: () => Promise<void>
}

export function RecoveryBanner({ onRestore, onDismiss }: RecoveryBannerProps) {
  const showRecoveryBanner = useWorkspaceStore((s) => s.showRecoveryBanner)
  const candidate = useWorkspaceStore((s) => s.recoveryCandidate)
  const [showJson, setShowJson] = useState(false)
  const [restoring, setRestoring] = useState(false)

  if (!showRecoveryBanner || !candidate) return null

  const {
    snapshot,
    hasPendingChanges,
    pendingQueueCount,
    skippedCorruptedCount,
  } = candidate
  const unfinishedActions = snapshot.state.incompleteActions.filter(
    (a) => !a.completed,
  ).length
  const selectedWidget = snapshot.state.widgets.find(
    (w) => w.id === snapshot.state.selectedWidgetId,
  )

  const handleRestore = async () => {
    setRestoring(true)
    try {
      await onRestore(snapshot)
    } finally {
      setRestoring(false)
    }
  }

  return (
    <div
      role="region"
      aria-label="Session recovery notification"
      className="mb-5 rounded-xl border border-indigo-200 bg-white p-4 sm:p-5 shadow-xs"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 text-indigo-600">
            <History className="h-5 w-5" />
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Previous Session Ready to Resume
              </h2>
              <Badge variant="default" className="font-mono text-[11px]">
                rev #{snapshot.revision}
              </Badge>
              {hasPendingChanges && (
                <Badge variant="warning" className="text-[11px]">
                  {pendingQueueCount} local{' '}
                  {pendingQueueCount === 1 ? 'change' : 'changes'} saved
                </Badge>
              )}
              {skippedCorruptedCount > 0 && (
                <Badge variant="destructive" className="text-[11px]">
                  <AlertTriangle className="h-3 w-3" />
                  Skipped {skippedCorruptedCount} invalid{' '}
                  {skippedCorruptedCount === 1 ? 'snapshot' : 'snapshots'}
                </Badge>
              )}
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Workspace{' '}
              <strong className="font-semibold text-slate-900">
                “{snapshot.state.workspaceName}”
              </strong>{' '}
              was saved on this device. Restore your exact layout, inputs, draft
              memo, and workflow stage — or dismiss to keep saved history intact.
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                Saved {new Date(snapshot.updatedAt).toLocaleString()}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Laptop className="h-3.5 w-3.5 text-slate-400" />
                {snapshot.deviceId}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-slate-400" />
                Stage:{' '}
                <strong className="font-medium text-slate-800">
                  {snapshot.state.workflowStage}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                Selected:{' '}
                <strong className="font-medium text-slate-800">
                  {selectedWidget?.title ??
                    snapshot.state.selectedWidgetId ??
                    'None'}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckSquare className="h-3.5 w-3.5 text-slate-400" />
                {unfinishedActions} open{' '}
                {unfinishedActions === 1 ? 'action' : 'actions'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            size="sm"
            onClick={() => void handleRestore()}
            disabled={restoring}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {restoring ? 'Restoring…' : 'Restore Workspace'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowJson((prev) => !prev)}
          >
            <FileJson className="h-3.5 w-3.5" />
            {showJson ? 'Hide JSON' : 'Inspect'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void onDismiss()}>
            <X className="h-3.5 w-3.5" />
            Dismiss
          </Button>
        </div>
      </div>

      {showJson && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>Saved IndexedDB Snapshot ({snapshot.id})</span>
            <span className="font-mono">schema v{snapshot.schemaVersion}</span>
          </div>
          <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-mono text-[11px] leading-relaxed text-slate-700">
            {JSON.stringify(snapshot, null, 2)}
          </pre>
        </div>
      )}
    </div>
  )
}
