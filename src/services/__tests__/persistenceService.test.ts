import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StateSyncDatabase } from '@/lib/db'
import {
  AutosaveController,
  PersistenceService,
} from '@/services/persistenceService'
import {
  CURRENT_SCHEMA_VERSION,
  computeCalculationResults,
  type PersistedWorkspaceState,
} from '@/types/state'

function createSampleState(
  overrides: Partial<PersistedWorkspaceState> = {},
): PersistedWorkspaceState {
  const temporaryCalculations = overrides.temporaryCalculations ?? {
    monthlyActiveUsers: 48500,
    conversionRatePct: 4.2,
    avgContractValueUsd: 149,
    churnRatePct: 2.1,
  }

  return {
    workspaceId: 'ws_q4_launch',
    workspaceName: 'Q4 Launch Command',
    currentPage: 'workspace',
    activeTab: 'overview',
    selectedWidgetId: 'w-revenue-model',
    widgets: [
      {
        id: 'w-revenue-model',
        type: 'revenue-model',
        title: 'Q4 ARR Scenario Calculator',
        subtitle: 'Interactive unit-economics scratchpad',
        position: { order: 0, colSpan: 1 },
        properties: { accent: 'indigo', compact: false, pinned: true },
      },
      {
        id: 'w-release-workflow',
        type: 'release-workflow',
        title: 'v2.4 Rollout Pipeline',
        subtitle: 'Workflow stage & incomplete operational actions',
        position: { order: 1, colSpan: 1 },
        properties: { accent: 'sky', compact: false, pinned: true },
      },
    ],
    unsavedText: 'Initial draft memo',
    workflowStage: 'modeling',
    scrollPosition: 0,
    temporaryCalculations,
    calculationResults: computeCalculationResults(temporaryCalculations),
    incompleteActions: [
      {
        id: 'act-1',
        label: 'Verify failover',
        category: 'ops',
        completed: false,
        assignee: 'Maya R.',
      },
    ],
    uiPreferences: {
      telemetryRegionFilter: 'all',
    },
    ...overrides,
  }
}

describe('StateSync Local Persistence & Recovery Engine', () => {
  let testDb: StateSyncDatabase
  let service: PersistenceService

  beforeEach(async () => {
    testDb = new StateSyncDatabase(`StateSyncTest_${crypto.randomUUID()}`)
    await testDb.open()
    service = new PersistenceService(testDb)
  })

  afterEach(async () => {
    vi.useRealTimers()
    testDb.close()
    await testDb.delete()
  })

  it('persists and recovers complete workspace state across simulated browser reload', async () => {
    const editedCalc = {
      monthlyActiveUsers: 92000,
      conversionRatePct: 5.5,
      avgContractValueUsd: 199,
      churnRatePct: 1.4,
    }

    const editedState = createSampleState({
      workspaceName: 'Enterprise Migration Q1',
      activeTab: 'calculations',
      selectedWidgetId: 'w-release-workflow',
      workflowStage: 'review',
      unsavedText: 'Critical unsaved incident notes before refresh',
      scrollPosition: 420,
      temporaryCalculations: editedCalc,
      calculationResults: computeCalculationResults(editedCalc),
      uiPreferences: { telemetryRegionFilter: 'eu-central' },
      widgets: [
        {
          id: 'w-release-workflow',
          type: 'release-workflow',
          title: 'v2.4 Rollout Pipeline',
          subtitle: 'Workflow stage',
          position: { order: 0, colSpan: 2 },
          properties: { accent: 'emerald', compact: true, pinned: true },
        },
        {
          id: 'w-revenue-model',
          type: 'revenue-model',
          title: 'Q4 ARR Scenario Calculator',
          subtitle: 'Calculator',
          position: { order: 1, colSpan: 1 },
          properties: { accent: 'indigo', compact: false, pinned: false },
        },
      ],
    })

    const saveResult = await service.saveSnapshot(editedState, {
      reason: 'autosave',
      deviceId: 'dev_test01',
    })

    expect(saveResult.saved).toBe(true)
    expect(saveResult.snapshot?.revision).toBe(1)
    expect(saveResult.pendingQueueCount).toBe(1)

    // Simulate reload by instantiating a fresh service against the same IndexedDB
    const reloadedService = new PersistenceService(testDb)
    const recovery = await reloadedService.detectRecovery('ws_q4_launch')

    expect(recovery.candidate).not.toBeNull()
    const restored = recovery.candidate!.snapshot.state
    expect(restored.workspaceName).toBe('Enterprise Migration Q1')
    expect(restored.activeTab).toBe('calculations')
    expect(restored.selectedWidgetId).toBe('w-release-workflow')
    expect(restored.workflowStage).toBe('review')
    expect(restored.unsavedText).toBe(
      'Critical unsaved incident notes before refresh',
    )
    expect(restored.scrollPosition).toBe(420)
    expect(restored.temporaryCalculations.monthlyActiveUsers).toBe(92000)
    expect(restored.calculationResults.projectedArr).toBe(
      computeCalculationResults(editedCalc).projectedArr,
    )
    expect(restored.widgets[0].id).toBe('w-release-workflow')
    expect(restored.widgets[0].position.colSpan).toBe(2)
    expect(restored.uiPreferences.telemetryRegionFilter).toBe('eu-central')
  })

  it('prevents duplicate writes and increments revisions monotonically', async () => {
    const state1 = createSampleState({ workspaceName: 'Alpha' })
    const r1 = await service.saveSnapshot(state1, { reason: 'autosave' })
    expect(r1.saved).toBe(true)
    expect(r1.snapshot?.revision).toBe(1)

    // Exact duplicate state should be skipped
    const dup = await service.saveSnapshot(state1, { reason: 'autosave' })
    expect(dup.saved).toBe(false)
    expect(dup.skippedDuplicate).toBe(true)

    // Mutated state should increment revision to 2
    const state2 = createSampleState({ workspaceName: 'Alpha v2' })
    const r2 = await service.saveSnapshot(state2, { reason: 'autosave' })
    expect(r2.saved).toBe(true)
    expect(r2.snapshot?.revision).toBe(2)
    expect(r2.pendingQueueCount).toBe(2)
  })

  it('respects hydration gate and debounces autosave with explicit flush support', async () => {
    const wait = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms))

    let hydrated = false
    let currentState = createSampleState({ workspaceName: 'Default Demo' })

    const controller = new AutosaveController({
      debounceMs: 60,
      service,
      getState: () => currentState,
      isHydrated: () => hydrated,
    })

    // While hydration gate is closed, scheduling or flushing must NOT write
    controller.schedule()
    await wait(90)
    expect(
      (await service.listValidSnapshots('ws_q4_launch')).snapshots,
    ).toHaveLength(0)

    // Open hydration gate and edit rapidly within the debounce window
    hydrated = true
    currentState = createSampleState({ workspaceName: 'Edit 1' })
    controller.schedule()
    await wait(25)

    currentState = createSampleState({ workspaceName: 'Edit 2 (Final)' })
    controller.schedule()
    await wait(120)

    const afterDebounce = await service.listValidSnapshots('ws_q4_launch')
    expect(afterDebounce.snapshots).toHaveLength(1)
    expect(afterDebounce.snapshots[0].state.workspaceName).toBe('Edit 2 (Final)')

    // Explicit flush on offline / pagehide writes immediately without waiting for debounce
    currentState = createSampleState({ workspaceName: 'Offline Edit' })
    controller.schedule()
    const flushed = await controller.flush('offline')
    expect(flushed?.saved).toBe(true)
    expect(flushed?.snapshot?.reason).toBe('offline')
    expect(flushed?.snapshot?.revision).toBe(2)
  })

  it('supports restoring an older valid snapshot and dismissing without deleting data', async () => {
    const rev1 = await service.saveSnapshot(
      createSampleState({ workspaceName: 'Snapshot One' }),
      { reason: 'autosave' },
    )
    const rev2 = await service.saveSnapshot(
      createSampleState({ workspaceName: 'Snapshot Two' }),
      { reason: 'autosave' },
    )

    expect(rev1.snapshot?.revision).toBe(1)
    expect(rev2.snapshot?.revision).toBe(2)

    // Dismissing recovery updates session status without deleting snapshots
    await service.updateSessionStatus('ws_q4_launch', 'active')
    const listAfterDismiss = await service.listValidSnapshots('ws_q4_launch')
    expect(listAfterDismiss.snapshots).toHaveLength(2)

    // Restoring older valid snapshot #1
    const older = await service.getValidSnapshotById(rev1.snapshot!.id)
    expect(older.snapshot?.state.workspaceName).toBe('Snapshot One')
    expect(older.snapshot?.revision).toBe(1)
  })

  it('falls back to last known valid snapshot when newer snapshots are corrupted or unsupported', async () => {
    const validSave = await service.saveSnapshot(
      createSampleState({ workspaceName: 'Known Good State' }),
      { reason: 'autosave', deviceId: 'dev_good' },
    )
    expect(validSave.saved).toBe(true)

    // Inject a corrupted newer snapshot (missing widgets)
    await testDb.snapshots.put({
      id: 'snap_ws_q4_launch_r2',
      workspaceId: 'ws_q4_launch',
      deviceId: 'dev_good',
      revision: 2,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      state: { workspaceId: 'ws_q4_launch', widgets: [] } as unknown as PersistedWorkspaceState,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      reason: 'autosave',
    })

    // Inject an unsupported future schemaVersion snapshot
    await testDb.snapshots.put({
      id: 'snap_ws_q4_launch_r3',
      workspaceId: 'ws_q4_launch',
      deviceId: 'dev_good',
      revision: 3,
      schemaVersion: 999,
      state: createSampleState({ workspaceName: 'Future Schema' }),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      reason: 'autosave',
    })

    const recovery = await service.detectRecovery('ws_q4_launch')
    expect(recovery.candidate).not.toBeNull()
    expect(recovery.candidate!.snapshot.revision).toBe(1)
    expect(recovery.candidate!.snapshot.state.workspaceName).toBe(
      'Known Good State',
    )
    expect(recovery.candidate!.skippedCorruptedCount).toBe(2)
  })

  it('refuses to persist invalid state so valid saved snapshots are never overwritten', async () => {
    const invalidState = {
      workspaceId: '',
      widgets: [],
    } as unknown as PersistedWorkspaceState

    const result = await service.saveSnapshot(invalidState, {
      reason: 'autosave',
    })

    expect(result.saved).toBe(false)
    expect(result.error).toContain('Refused to save invalid state')
  })

  it('maintains idempotent pendingSyncQueue entries with revision tracking', async () => {
    await service.saveSnapshot(
      createSampleState({ unsavedText: 'Queued change 1' }),
      { reason: 'autosave' },
    )
    await service.saveSnapshot(
      createSampleState({ unsavedText: 'Queued change 2' }),
      { reason: 'offline' },
    )

    const queue = await service.getPendingSyncQueue('ws_q4_launch')
    expect(queue).toHaveLength(2)
    expect(queue[0].revision).toBe(2)
    expect(queue[0].status).toBe('pending')
    expect(queue[0].operation).toBe('upsert_snapshot')
    expect(queue[0].payload.reason).toBe('offline')
    expect(queue[1].revision).toBe(1)
  })
})
