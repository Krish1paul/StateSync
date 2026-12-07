import { useMemo, useState } from 'react'
import {
  GitCompareArrows,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Laptop,
  Eye,
  Check,
  Pencil,
  FlaskConical,
  Loader2,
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
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import {
  buildResolvedMergedState,
  threeWayMerge,
} from '@/services/mergeEngine'
import { useCloudSyncStore } from '@/store/useCloudSyncStore'
import { useDemoStore } from '@/store/useDemoStore'
import {
  extractPersistedState,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore'
import type {
  ConflictClassification,
  FieldConflict,
} from '@/types/conflicts'
import { computeCalculationResults } from '@/types/state'

interface ConflictManagerViewProps {
  onCommitMerge: () => Promise<void>
}

function formatDisplayValue(val: unknown): string {
  if (val === null) return '(deleted / null)'
  if (val === undefined) return '—'
  if (typeof val === 'boolean') return val ? 'true' : 'false'
  if (typeof val === 'number') return String(val)
  if (typeof val === 'string') return val
  return JSON.stringify(val, null, 2)
}

function classificationBadge(cls: ConflictClassification) {
  switch (cls) {
    case 'delete_modify':
      return { label: 'Delete vs Modify', variant: 'destructive' as const }
    case 'structural':
      return { label: 'Structural Conflict', variant: 'warning' as const }
    case 'auto_merged':
      return { label: 'Auto-Merged', variant: 'success' as const }
    default:
      return { label: 'Needs Your Decision', variant: 'default' as const }
  }
}

export function ConflictManagerView({
  onCommitMerge,
}: ConflictManagerViewProps) {
  const localRevision = useWorkspaceStore((s) => s.lastSavedRevision)

  const activeMerge = useCloudSyncStore((s) => s.activeMerge)
  const resolutions = useCloudSyncStore((s) => s.conflictResolutions)
  const committingMerge = useCloudSyncStore((s) => s.committingMerge)
  const lastSyncError = useCloudSyncStore((s) => s.lastSyncError)
  const setActiveMerge = useCloudSyncStore((s) => s.setActiveMerge)
  const setConflictResolution = useCloudSyncStore(
    (s) => s.setConflictResolution,
  )
  const clearActiveMerge = useCloudSyncStore((s) => s.clearActiveMerge)
  const demoMergeActive = useDemoStore((s) => s.demoMergeActive)
  const setDemoMergeActive = useDemoStore((s) => s.setDemoMergeActive)

  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({})
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null)
  const [showPreview, setShowPreview] = useState(false)

  const totalConflicts = activeMerge?.conflicts.length ?? 0
  const autoMergedCount = activeMerge?.autoMergedFields.length ?? 0
  const resolvedCount = activeMerge
    ? activeMerge.conflicts.filter((c) => Boolean(resolutions[c.id])).length
    : 0
  const unresolvedCount = Math.max(0, totalConflicts - resolvedCount)

  const previewResult = useMemo(() => {
    if (!activeMerge || unresolvedCount > 0) return null
    return buildResolvedMergedState(activeMerge, resolutions)
  }, [activeMerge, resolutions, unresolvedCount])

  const handleLoadSandboxConflict = () => {
    const device = getOrCreateDeviceIdentity()
    const currentWorkspaceState = extractPersistedState(
      useWorkspaceStore.getState(),
    )
    const base = JSON.parse(
      JSON.stringify(currentWorkspaceState),
    ) as typeof currentWorkspaceState

    const local = JSON.parse(
      JSON.stringify(base),
    ) as typeof currentWorkspaceState
    local.workspaceName = `${base.workspaceName} — Laptop A`
    local.workflowStage = 'review'
    local.temporaryCalculations.monthlyActiveUsers =
      base.temporaryCalculations.monthlyActiveUsers + 12000
    local.calculationResults = computeCalculationResults(
      local.temporaryCalculations,
    )
    local.unsavedText = `${base.unsavedText}\n\n[Laptop A] Confirmed eu-central pricing rollout.`

    const remote = JSON.parse(
      JSON.stringify(base),
    ) as typeof currentWorkspaceState
    remote.workspaceName = `${base.workspaceName} — Tablet B`
    remote.temporaryCalculations.avgContractValueUsd =
      base.temporaryCalculations.avgContractValueUsd + 30
    remote.calculationResults = computeCalculationResults(
      remote.temporaryCalculations,
    )
    remote.unsavedText = `${base.unsavedText}\n\n[Tablet B] Updated enterprise SLA notes.`
    if (remote.widgets[0]) {
      remote.widgets[0].properties.accent = 'emerald'
    }

    const merge = threeWayMerge({
      workspaceId: base.workspaceId,
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: Math.max(1, localRevision),
      localRevision: Math.max(1, localRevision) + 1,
      remoteRevision: Math.max(1, localRevision) + 1,
      localDeviceId: device.deviceId,
      remoteDeviceId: 'sim_tablet_sandbox',
    })

    setActiveMerge(merge)
    setDemoMergeActive(true)
    setShowPreview(false)
  }

  const handleApplyCustom = (conflict: FieldConflict) => {
    const raw = customDrafts[conflict.id] ?? ''
    let parsed: unknown = raw

    if (conflict.valueType === 'number') {
      const n = Number(raw)
      if (!Number.isFinite(n)) return
      parsed = n
    } else if (conflict.valueType === 'boolean') {
      parsed = raw === 'true'
    } else if (conflict.valueType === 'json') {
      try {
        parsed = raw.trim() === 'null' ? null : JSON.parse(raw)
      } catch {
        return
      }
    }

    setConflictResolution(conflict.id, {
      status: 'custom',
      customValue: parsed,
    })
    setEditingCustomId(null)
  }

  return (
    <div className="space-y-6">
      {/* Summary Header Card */}
      <Card>
        <CardHeader className="border-b border-slate-100">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                  unresolvedCount > 0
                    ? 'border-red-200 bg-red-50 text-red-600'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-600'
                }`}
              >
                <GitCompareArrows className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">
                    Three-Way Conflict Manager
                  </CardTitle>
                  {activeMerge && demoMergeActive && (
                    <Badge variant="warning" className="text-[10px]">
                      SIMULATED SANDBOX
                    </Badge>
                  )}
                </div>
                <CardDescription>
                  Compares Base, Local, and Remote versions at the field level.
                  Independent edits merge automatically; overlapping edits await
                  your decision.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeMerge ? (
                unresolvedCount > 0 ? (
                  <Badge variant="destructive">
                    <AlertTriangle className="h-3 w-3" />
                    {unresolvedCount} Unresolved
                  </Badge>
                ) : (
                  <Badge variant="success">
                    <CheckCircle2 className="h-3 w-3" />
                    All Resolved · Ready to Commit
                  </Badge>
                )
              ) : (
                <Badge variant="success">
                  <ShieldCheck className="h-3 w-3" />0 Active Conflicts
                </Badge>
              )}

              {!activeMerge && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleLoadSandboxConflict}
                >
                  <FlaskConical className="h-3.5 w-3.5 text-indigo-600" />
                  Try Simulated Conflict
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        {activeMerge ? (
          <CardContent className="pt-5 space-y-5">
            {/* Plain-English explanation */}
            <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-xs text-slate-700 leading-relaxed">
              <strong className="font-semibold text-slate-900">
                Why this happened:
              </strong>{' '}
              Devices{' '}
              <span className="font-mono font-medium text-indigo-700">
                {activeMerge.localDeviceId}
              </span>{' '}
              and{' '}
              <span className="font-mono font-medium text-sky-700">
                {activeMerge.remoteDeviceId}
              </span>{' '}
              both edited this workspace from base revision #
              {activeMerge.baseRevision}.{' '}
              <strong className="font-semibold text-emerald-700">
                {autoMergedCount} independent{' '}
                {autoMergedCount === 1 ? 'change was' : 'changes were'} merged
                automatically.
              </strong>{' '}
              Choose which version to keep for the {totalConflicts} overlapping{' '}
              {totalConflicts === 1 ? 'field' : 'fields'} below.
            </div>

            {/* Revision & device metadata */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500">
                  Detected Conflicts
                </div>
                <div className="mt-1 font-mono text-lg font-semibold text-slate-900">
                  {totalConflicts}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500">Auto-Merged</div>
                <div className="mt-1 font-mono text-lg font-semibold text-emerald-700">
                  {autoMergedCount}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500">
                  Resolved / Unresolved
                </div>
                <div className="mt-1 font-mono text-lg font-semibold">
                  <span className="text-indigo-700">{resolvedCount}</span>
                  <span className="mx-1 text-slate-300">/</span>
                  <span
                    className={
                      unresolvedCount > 0 ? 'text-red-600' : 'text-slate-400'
                    }
                  >
                    {unresolvedCount}
                  </span>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500">
                  Revisions (Base / L / R)
                </div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900">
                  #{activeMerge.baseRevision} / #{activeMerge.localRevision} / #
                  {activeMerge.remoteRevision}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500">Devices</div>
                <div className="mt-1 flex flex-col font-mono text-[11px] text-slate-700">
                  <span className="truncate">
                    L: {activeMerge.localDeviceId}
                  </span>
                  <span className="truncate text-sky-700">
                    R: {activeMerge.remoteDeviceId}
                  </span>
                </div>
              </div>
            </div>

            {lastSyncError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {lastSyncError}
              </div>
            )}

            {/* Action bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={unresolvedCount > 0}
                  onClick={() => setShowPreview((p) => !p)}
                >
                  <Eye className="h-3.5 w-3.5" />
                  {showPreview ? 'Hide Merge Preview' : 'Preview Merged Result'}
                </Button>
                <Button
                  size="sm"
                  disabled={unresolvedCount > 0 || committingMerge}
                  onClick={() => {
                    void onCommitMerge().then(() => setDemoMergeActive(false))
                  }}
                >
                  {committingMerge ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Committing…
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Commit Merged Workspace
                    </>
                  )}
                </Button>
              </div>

              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  clearActiveMerge()
                  setDemoMergeActive(false)
                }}
                disabled={committingMerge}
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        ) : (
          <CardContent className="pt-5">
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
              <p className="text-sm font-medium text-slate-800">
                No conflicting revisions detected
              </p>
              <p className="mt-1.5 text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Latest local saved revision is{' '}
                <span className="font-mono font-medium text-indigo-700">
                  rev #{localRevision}
                </span>
                . When two devices modify overlapping fields from the same base
                revision, StateSync automatically merges independent changes and
                surfaces overlapping fields here.
              </p>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Automatically Merged Fields */}
      {activeMerge && activeMerge.autoMergedFields.length > 0 && (
        <Card>
          <CardHeader className="border-b border-slate-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                <CardTitle>
                  Automatically Merged Changes ({autoMergedCount})
                </CardTitle>
              </div>
              <Badge variant="success" className="text-[10px]">
                No Decision Needed
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-2">
            {activeMerge.autoMergedFields.map((field) => (
              <div
                key={field.fieldPath}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-slate-50/50 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-800">
                    {field.label}
                  </div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {field.fieldPath}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <Badge variant="secondary" className="text-[10px]">
                    kept {field.source}
                  </Badge>
                  <span className="font-mono text-[11px] font-medium text-emerald-700 max-w-[220px] truncate">
                    {formatDisplayValue(field.mergedValue)}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Manual Conflicts List */}
      {activeMerge && activeMerge.conflicts.length > 0 && (
        <div className="space-y-4">
          {activeMerge.conflicts.map((conflict) => {
            const choice = resolutions[conflict.id]
            const clsBadge = classificationBadge(conflict.classification)
            const isEditingCustom = editingCustomId === conflict.id

            return (
              <Card
                key={conflict.id}
                className={
                  choice ? 'border-emerald-200' : 'border-red-200'
                }
              >
                <CardHeader className="border-b border-slate-100 pb-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle>{conflict.label}</CardTitle>
                        <Badge variant={clsBadge.variant} className="text-[10px]">
                          {clsBadge.label}
                        </Badge>
                        {choice ? (
                          <Badge variant="success" className="text-[10px]">
                            Resolved: {choice.status.replace('_', ' ')}
                          </Badge>
                        ) : (
                          <Badge variant="destructive" className="text-[10px]">
                            Unresolved
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-400">
                        {conflict.fieldPath}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant={
                          choice?.status === 'keep_local'
                            ? 'default'
                            : 'secondary'
                        }
                        onClick={() => {
                          setConflictResolution(conflict.id, {
                            status: 'keep_local',
                          })
                          setEditingCustomId(null)
                        }}
                      >
                        Keep Local
                      </Button>
                      <Button
                        size="sm"
                        variant={
                          choice?.status === 'keep_remote'
                            ? 'default'
                            : 'secondary'
                        }
                        onClick={() => {
                          setConflictResolution(conflict.id, {
                            status: 'keep_remote',
                          })
                          setEditingCustomId(null)
                        }}
                      >
                        Keep Remote
                      </Button>
                      <Button
                        size="sm"
                        variant={
                          choice?.status === 'custom' || isEditingCustom
                            ? 'default'
                            : 'outline'
                        }
                        onClick={() => {
                          setCustomDrafts((prev) => ({
                            ...prev,
                            [conflict.id]:
                              prev[conflict.id] ??
                              formatDisplayValue(conflict.localValue),
                          }))
                          setEditingCustomId(
                            isEditingCustom ? null : conflict.id,
                          )
                        }}
                      >
                        <Pencil className="h-3 w-3" />
                        Custom Value
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="pt-4 space-y-3">
                  {/* Three-way comparison grid: Base / Local / Remote */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Base (rev #{activeMerge.baseRevision})
                      </div>
                      <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-xs text-slate-600">
                        {formatDisplayValue(conflict.baseValue)}
                      </pre>
                    </div>

                    <div
                      className={`rounded-lg border p-3 ${
                        choice?.status === 'keep_local'
                          ? 'border-indigo-400 bg-indigo-50/60'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-indigo-700">
                        <span className="inline-flex items-center gap-1">
                          <Laptop className="h-3 w-3" />
                          Local ({conflict.localDeviceId})
                        </span>
                        <span>rev #{conflict.localRevision}</span>
                      </div>
                      <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-xs text-slate-900">
                        {formatDisplayValue(conflict.localValue)}
                      </pre>
                    </div>

                    <div
                      className={`rounded-lg border p-3 ${
                        choice?.status === 'keep_remote'
                          ? 'border-sky-400 bg-sky-50/60'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-sky-700">
                        <span className="inline-flex items-center gap-1">
                          <Laptop className="h-3 w-3" />
                          Remote ({conflict.remoteDeviceId})
                        </span>
                        <span>rev #{conflict.remoteRevision}</span>
                      </div>
                      <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-xs text-slate-900">
                        {formatDisplayValue(conflict.remoteValue)}
                      </pre>
                    </div>
                  </div>

                  {/* Custom value inline editor */}
                  {isEditingCustom && (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2.5">
                      <div className="text-xs font-medium text-slate-800">
                        Enter Custom Value ({conflict.valueType})
                      </div>
                      {conflict.valueType === 'enum' && conflict.enumOptions ? (
                        <select
                          value={customDrafts[conflict.id] ?? ''}
                          onChange={(e) =>
                            setCustomDrafts((prev) => ({
                              ...prev,
                              [conflict.id]: e.target.value,
                            }))
                          }
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900"
                        >
                          {conflict.enumOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : conflict.valueType === 'boolean' ? (
                        <select
                          value={customDrafts[conflict.id] ?? 'false'}
                          onChange={(e) =>
                            setCustomDrafts((prev) => ({
                              ...prev,
                              [conflict.id]: e.target.value,
                            }))
                          }
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900"
                        >
                          <option value="true">true</option>
                          <option value="false">false</option>
                        </select>
                      ) : conflict.fieldPath === 'unsavedText' ||
                        conflict.valueType === 'json' ? (
                        <Textarea
                          value={customDrafts[conflict.id] ?? ''}
                          onChange={(e) =>
                            setCustomDrafts((prev) => ({
                              ...prev,
                              [conflict.id]: e.target.value,
                            }))
                          }
                          rows={4}
                          className="font-mono text-xs"
                        />
                      ) : (
                        <Input
                          type={
                            conflict.valueType === 'number' ? 'number' : 'text'
                          }
                          value={customDrafts[conflict.id] ?? ''}
                          onChange={(e) =>
                            setCustomDrafts((prev) => ({
                              ...prev,
                              [conflict.id]: e.target.value,
                            }))
                          }
                          className="font-mono text-xs"
                        />
                      )}
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingCustomId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleApplyCustom(conflict)}
                        >
                          Apply Custom Value
                        </Button>
                      </div>
                    </div>
                  )}

                  {choice?.status === 'custom' && !isEditingCustom && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 font-mono">
                      Custom value selected:{' '}
                      {formatDisplayValue(choice.customValue)}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Full Merge Result Preview before Commit */}
      {showPreview && previewResult?.ok && previewResult.state && (
        <Card className="border-indigo-200">
          <CardHeader className="border-b border-slate-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-indigo-600" />
                <CardTitle>Complete Merge Result Preview</CardTitle>
              </div>
              <Badge variant="success">Schema Validated</Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <pre className="max-h-96 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-700">
              {JSON.stringify(previewResult.state, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
