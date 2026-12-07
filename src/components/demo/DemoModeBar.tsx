import {
  FlaskConical,
  GitCompareArrows,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import { threeWayMerge } from '@/services/mergeEngine'
import { useAuthStore } from '@/store/useAuthStore'
import { useCloudSyncStore } from '@/store/useCloudSyncStore'
import { useDemoStore } from '@/store/useDemoStore'
import {
  extractPersistedState,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore'
import { computeCalculationResults } from '@/types/state'

interface DemoModeBarProps {
  onSaveNow: () => Promise<void>
}

export function DemoModeBar({ onSaveNow }: DemoModeBarProps) {
  const demoModeActive = useDemoStore((s) => s.demoModeActive)
  const setDemoModeActive = useDemoStore((s) => s.setDemoModeActive)
  const setDemoMergeActive = useDemoStore((s) => s.setDemoMergeActive)
  const authStatus = useAuthStore((s) => s.status)

  // Never contaminate an authenticated cloud workspace with simulated demo actions
  if (!demoModeActive || authStatus === 'authenticated') return null

  const handleSimulateLocalEdit = async () => {
    const ws = useWorkspaceStore.getState()
    ws.setWorkspaceName('Q4 Launch Command — Offline Draft')
    ws.updateCalculation('monthlyActiveUsers', 62500)
    ws.setWorkflowStage('review')
    ws.setUnsavedText(
      `${ws.unsavedText}\n\n[Demo Edit] Added offline capacity assumptions before browser restart test.`,
    )
    await onSaveNow()
    ws.setStatusNotice(
      'Demo edit saved locally to IndexedDB. Refresh the page to test session recovery.',
    )
  }

  const handleSimulateConflict = () => {
    const ws = useWorkspaceStore.getState()
    const base = JSON.parse(
      JSON.stringify(extractPersistedState(ws)),
    ) as ReturnType<typeof extractPersistedState>
    const device = getOrCreateDeviceIdentity()

    const local = JSON.parse(JSON.stringify(base)) as typeof base
    local.workspaceName = `${base.workspaceName} (Laptop Edit)`
    local.workflowStage = 'review'
    local.temporaryCalculations.monthlyActiveUsers =
      base.temporaryCalculations.monthlyActiveUsers + 15000
    local.calculationResults = computeCalculationResults(
      local.temporaryCalculations,
    )
    local.unsavedText = `${base.unsavedText}\n\n[Laptop] Confirmed Q4 regional pricing rollout.`

    const remote = JSON.parse(JSON.stringify(base)) as typeof base
    remote.workspaceName = `${base.workspaceName} (Simulated Tablet Edit)`
    remote.temporaryCalculations.avgContractValueUsd =
      base.temporaryCalculations.avgContractValueUsd + 25
    remote.calculationResults = computeCalculationResults(
      remote.temporaryCalculations,
    )
    remote.unsavedText = `${base.unsavedText}\n\n[Simulated Tablet] Updated enterprise SLA terms.`
    if (remote.widgets[0]) {
      remote.widgets[0].properties.accent = 'emerald'
    }

    const rev = Math.max(1, ws.lastSavedRevision)
    const merge = threeWayMerge({
      workspaceId: base.workspaceId,
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: rev,
      localRevision: rev + 1,
      remoteRevision: rev + 1,
      localDeviceId: device.deviceId,
      remoteDeviceId: 'sim_tablet_demo',
    })

    useCloudSyncStore.getState().setActiveMerge(merge)
    setDemoMergeActive(true)
    ws.setCurrentPage('conflicts')
    ws.setStatusNotice(
      `Simulated conflict ready: ${merge.autoMergedFields.length} independent changes merged automatically, ${merge.conflicts.length} require your decision.`,
    )
  }

  const handleResetDemoOnly = () => {
    // Clears simulated conflict state and resets live demo inputs without deleting saved IndexedDB snapshot history
    useCloudSyncStore.getState().clearActiveMerge()
    setDemoMergeActive(false)
    useWorkspaceStore.getState().resetWorkspaceState()
    useWorkspaceStore
      .getState()
      .setStatusNotice(
        'Demo workspace values reset. Your historical IndexedDB snapshots were preserved.',
      )
  }

  return (
    <div
      role="region"
      aria-label="Simulated local demonstration mode"
      className="mb-5 flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
        <FlaskConical className="h-4 w-4 shrink-0 text-indigo-600 mt-0.5 sm:mt-0" />
        <div className="text-xs text-slate-700 leading-relaxed">
          <Badge variant="default" className="mr-2 text-[10px] uppercase">
            Simulated Local Demo
          </Badge>
          Uses real IndexedDB persistence &amp; three-way merge logic. Simulated
          remote edits do not represent real cloud sync.
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void handleSimulateLocalEdit()}
        >
          <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
          Simulate Edit &amp; Save
        </Button>
        <Button size="sm" onClick={handleSimulateConflict}>
          <GitCompareArrows className="h-3.5 w-3.5" />
          Simulate Conflict
        </Button>
        <Button size="sm" variant="outline" onClick={handleResetDemoOnly}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Demo
        </Button>
        <button
          type="button"
          onClick={() => setDemoModeActive(false)}
          aria-label="Exit demo mode"
          className="rounded-md p-1 text-slate-500 hover:bg-indigo-100 hover:text-slate-800 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
