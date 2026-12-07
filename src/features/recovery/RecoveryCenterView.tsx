import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import {
  History,
  FileJson,
  RotateCcw,
  Save,
  AlertTriangle,
  Clock,
  Laptop,
  CheckCircle2,
  GitCompareArrows,
  Cloud,
  HardDrive,
} from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { compareTwoSnapshots } from '@/services/mergeEngine'
import {
  extractPersistedState,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore'
import type { SnapshotRecord } from '@/types/state'

interface RecoveryCenterViewProps {
  onRestoreSnapshot: (
    snapshot: SnapshotRecord,
    options?: { recordNewRevision?: boolean },
  ) => Promise<void>
  onSaveNow: () => Promise<void>
}

function formatDiffVal(v: unknown): string {
  if (v === null) return '(deleted)'
  if (
    typeof v === 'string' ||
    typeof v === 'number' ||
    typeof v === 'boolean'
  ) {
    return String(v)
  }
  return JSON.stringify(v)
}

export function RecoveryCenterView({
  onRestoreSnapshot,
  onSaveNow,
}: RecoveryCenterViewProps) {
  const savedSnapshots = useWorkspaceStore((s) => s.savedSnapshots)
  const corruptedCount = useWorkspaceStore((s) => s.corruptedSnapshotCount)
  const lastSavedRevision = useWorkspaceStore((s) => s.lastSavedRevision)
  const saveStatus = useWorkspaceStore((s) => s.saveStatus)
  const currentState = useWorkspaceStore(useShallow(extractPersistedState))

  const [previewSnapshotId, setPreviewSnapshotId] = useState<string | null>(
    null,
  )
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [compareLeftId, setCompareLeftId] = useState<string>('')
  const [compareRightId, setCompareRightId] = useState<string>('')

  const latestRecoverable = savedSnapshots[0] ?? null
  const selectedPreview =
    savedSnapshots.find((s) => s.id === previewSnapshotId) ?? null

  const effectiveRightId = compareRightId || savedSnapshots[0]?.id || ''
  const effectiveLeftId =
    compareLeftId || savedSnapshots[1]?.id || savedSnapshots[0]?.id || ''

  const diffEntries = useMemo(() => {
    const left = savedSnapshots.find((s) => s.id === effectiveLeftId)
    const right = savedSnapshots.find((s) => s.id === effectiveRightId)
    if (!left || !right || left.id === right.id) return []
    return compareTwoSnapshots(left.state, right.state)
  }, [savedSnapshots, effectiveLeftId, effectiveRightId])

  const handleConfirmRestore = async (snapshot: SnapshotRecord) => {
    setRestoringId(snapshot.id)
    try {
      await onRestoreSnapshot(snapshot, { recordNewRevision: true })
      setConfirmRestoreId(null)
    } finally {
      setRestoringId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Most Recent Recoverable Snapshot Highlight */}
      {latestRecoverable && (
        <Card className="border-indigo-200 bg-indigo-50/35">
          <CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default">Most Recent Recoverable</Badge>
                <Badge
                  variant={
                    latestRecoverable.source === 'remote'
                      ? 'success'
                      : 'secondary'
                  }
                >
                  {latestRecoverable.source === 'remote' ? (
                    <>
                      <Cloud className="h-3 w-3" />
                      Cloud Origin
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-3 w-3" />
                      Local Origin
                    </>
                  )}
                </Badge>
                <span className="font-mono text-xs font-semibold text-slate-700">
                  local #{latestRecoverable.revision}
                  {latestRecoverable.serverRevision
                    ? ` · server #${latestRecoverable.serverRevision}`
                    : ''}
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-900">
                {latestRecoverable.state.workspaceName}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {new Date(latestRecoverable.updatedAt).toLocaleString()}
                </span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <Laptop className="h-3.5 w-3.5 text-slate-400" />
                  {latestRecoverable.deviceId}
                </span>
              </div>
            </div>

            <div className="text-xs text-slate-600 max-w-xs">
              Restoring any snapshot below creates a{' '}
              <strong className="font-semibold text-slate-900">
                new revision
              </strong>{' '}
              and never deletes your historical snapshots.
            </div>
          </CardContent>
        </Card>
      )}

      {/* Snapshot Timeline Card */}
      <Card>
        <CardHeader className="border-b border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 text-indigo-600">
                <History className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">
                  Snapshot Timeline &amp; Non-Destructive Recovery
                </CardTitle>
                <CardDescription>
                  Every saved snapshot is preserved in IndexedDB. Restoring an
                  earlier revision appends a new monotonic revision.
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {corruptedCount > 0 && (
                <Badge variant="destructive">
                  <AlertTriangle className="h-3 w-3" />
                  {corruptedCount} invalid skipped
                </Badge>
              )}
              <Badge variant="secondary" className="font-mono">
                {savedSnapshots.length}{' '}
                {savedSnapshots.length === 1 ? 'snapshot' : 'snapshots'}
              </Badge>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void onSaveNow()}
                disabled={saveStatus === 'saving'}
              >
                <Save className="h-3.5 w-3.5" />
                {saveStatus === 'saving' ? 'Saving…' : 'Save Snapshot Now'}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-3">
          {savedSnapshots.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
              <p className="text-sm font-medium text-slate-800">
                No snapshots recorded yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Edit any widget on the Workspace or click “Save Snapshot Now” to
                create your first recovery point.
              </p>
            </div>
          ) : (
            <div className="relative space-y-3 pl-4 before:absolute before:left-1.5 before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
              {savedSnapshots.map((snap, idx) => {
                const openActions = snap.state.incompleteActions.filter(
                  (a) => !a.completed,
                ).length
                const isLatest = idx === 0
                const isActiveRevision = snap.revision === lastSavedRevision
                const isPreviewing = previewSnapshotId === snap.id
                const isConfirming = confirmRestoreId === snap.id

                return (
                  <div
                    key={snap.id}
                    className="relative rounded-lg border border-slate-200/90 bg-white p-4 transition-colors hover:border-slate-300"
                  >
                    <span
                      className={`absolute -left-[14px] top-5 h-2.5 w-2.5 rounded-full border-2 border-white ${
                        isLatest ? 'bg-indigo-600' : 'bg-slate-300'
                      }`}
                    />

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-indigo-700">
                            local #{snap.revision}
                          </span>
                          {snap.serverRevision ? (
                            <Badge
                              variant="success"
                              className="font-mono text-[10px]"
                            >
                              <Cloud className="h-3 w-3" />
                              server #{snap.serverRevision}
                            </Badge>
                          ) : (
                            <Badge
                              variant="secondary"
                              className="font-mono text-[10px]"
                            >
                              <HardDrive className="h-3 w-3" />
                              local
                            </Badge>
                          )}
                          <span className="truncate text-sm font-medium text-slate-900">
                            {snap.state.workspaceName}
                          </span>
                          {isLatest && (
                            <Badge variant="default" className="text-[10px]">
                              <CheckCircle2 className="h-3 w-3" />
                              Latest
                            </Badge>
                          )}
                          {isActiveRevision && !isLatest && (
                            <Badge variant="default" className="text-[10px]">
                              Active
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-[10px]">
                            {snap.reason}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400" />
                            {new Date(snap.updatedAt).toLocaleString()}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Laptop className="h-3 w-3 text-slate-400" />
                            {snap.deviceId}
                          </span>
                          <span>Stage: {snap.state.workflowStage}</span>
                          <span>Tab: {snap.state.activeTab}</span>
                          <span>{openActions} open actions</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setPreviewSnapshotId(isPreviewing ? null : snap.id)
                          }
                        >
                          <FileJson className="h-3.5 w-3.5" />
                          {isPreviewing ? 'Hide JSON' : 'Inspect'}
                        </Button>
                        <Button
                          size="sm"
                          variant={isConfirming ? 'secondary' : 'default'}
                          onClick={() =>
                            setConfirmRestoreId(isConfirming ? null : snap.id)
                          }
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </Button>
                      </div>
                    </div>

                    {/* Confirmation strip before restoring */}
                    {isConfirming && (
                      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        <span>
                          Restore{' '}
                          <strong className="font-semibold">
                            local #{snap.revision}
                          </strong>{' '}
                          as a new revision? Your current workspace will be
                          replaced, while all historical snapshots remain
                          intact.
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setConfirmRestoreId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => void handleConfirmRestore(snap)}
                            disabled={restoringId === snap.id}
                          >
                            {restoringId === snap.id
                              ? 'Restoring…'
                              : 'Confirm Restore as New Rev'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {isPreviewing && (
                      <pre className="mt-3 max-h-80 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-mono text-[11px] leading-relaxed text-slate-700">
                        {JSON.stringify(snap, null, 2)}
                      </pre>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Compare Two Snapshots */}
      {savedSnapshots.length >= 2 && (
        <Card>
          <CardHeader className="border-b border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <GitCompareArrows className="h-4 w-4 text-indigo-600" />
                <CardTitle>Compare Snapshots</CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Baseline snapshot"
                  value={effectiveLeftId}
                  onChange={(e) => setCompareLeftId(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                >
                  {savedSnapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      local #{s.revision}
                      {s.serverRevision ? ` (srv #${s.serverRevision})` : ''} —{' '}
                      {s.state.workspaceName}
                    </option>
                  ))}
                </select>
                <span className="text-slate-400">vs</span>
                <select
                  aria-label="Target snapshot"
                  value={effectiveRightId}
                  onChange={(e) => setCompareRightId(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                >
                  {savedSnapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      local #{s.revision}
                      {s.serverRevision ? ` (srv #${s.serverRevision})` : ''} —{' '}
                      {s.state.workspaceName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-4">
            {diffEntries.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-4">
                No field-level differences between the selected snapshots.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2 pr-4">Field</th>
                      <th className="py-2 pr-4">Baseline Snapshot</th>
                      <th className="py-2">Compared Snapshot</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {diffEntries.map((diff) => (
                      <tr key={diff.fieldPath}>
                        <td className="py-2.5 pr-4 font-medium text-slate-800">
                          <div>{diff.label}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {diff.fieldPath}
                          </div>
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-500 max-w-xs truncate">
                          {formatDiffVal(diff.leftValue)}
                        </td>
                        <td className="py-2.5 font-mono text-[11px] text-indigo-700 max-w-xs truncate">
                          {formatDiffVal(diff.rightValue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Current Live In-Memory State Preview */}
      <Card>
        <CardHeader className="border-b border-slate-100">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileJson className="h-4 w-4 text-slate-500" />
              <CardTitle>
                {selectedPreview
                  ? `Selected Snapshot Payload (${selectedPreview.id})`
                  : 'Current Live Operational State'}
              </CardTitle>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <pre className="max-h-96 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-700">
            {JSON.stringify(selectedPreview ?? currentState, null, 2)}
          </pre>
        </CardContent>
      </Card>
    </div>
  )
}
