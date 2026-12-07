import { describe, expect, it } from 'vitest'
import {
  buildResolvedMergedState,
  compareTwoSnapshots,
  threeWayMerge,
} from '@/services/mergeEngine'
import {
  computeCalculationResults,
  type PersistedWorkspaceState,
  type WorkspaceWidget,
} from '@/types/state'

function createBaseState(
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
        title: 'Q4 ARR Calculator',
        subtitle: 'Unit economics',
        position: { order: 0, colSpan: 1 },
        properties: { accent: 'indigo', compact: false, pinned: true },
      },
      {
        id: 'w-release-workflow',
        type: 'release-workflow',
        title: 'v2.4 Rollout',
        subtitle: 'Pipeline',
        position: { order: 1, colSpan: 1 },
        properties: { accent: 'sky', compact: false, pinned: false },
      },
    ],
    unsavedText: 'Base memo content',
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
        assignee: 'Maya',
      },
      {
        id: 'act-2',
        label: 'Approve pricing',
        category: 'finance',
        completed: false,
        assignee: 'Jordan',
      },
    ],
    uiPreferences: {
      telemetryRegionFilter: 'all',
    },
    ...overrides,
  }
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

describe('Three-Way Field-Level Merge Engine (Phase 3)', () => {
  it('merges local-only, remote-only, and identical concurrent modifications automatically', () => {
    const base = createBaseState()
    const local = clone(base)
    const remote = clone(base)

    // Local-only change
    local.workspaceName = 'Local Title Update'
    // Remote-only change
    remote.activeTab = 'calculations'
    // Identical concurrent change
    local.workflowStage = 'review'
    remote.workflowStage = 'review'

    const result = threeWayMerge({
      workspaceId: base.workspaceId,
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 2,
      localDeviceId: 'dev_a',
      remoteDeviceId: 'dev_b',
    })

    expect(result.conflicts).toHaveLength(0)
    expect(result.hasUnresolvedConflicts).toBe(false)
    expect(result.mergedState.workspaceName).toBe('Local Title Update')
    expect(result.mergedState.activeTab).toBe('calculations')
    expect(result.mergedState.workflowStage).toBe('review')
    expect(result.autoMergedFields).toHaveLength(3)
  })

  it('detects conflicting workspace title and draft memo edits', () => {
    const base = createBaseState()
    const local = clone(base)
    const remote = clone(base)

    local.workspaceName = 'Laptop Title'
    remote.workspaceName = 'Tablet Title'
    local.unsavedText = 'Laptop memo draft'
    remote.unsavedText = 'Tablet memo draft'

    const result = threeWayMerge({
      workspaceId: base.workspaceId,
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 3,
      localDeviceId: 'dev_laptop',
      remoteDeviceId: 'dev_tablet',
    })

    expect(result.conflicts).toHaveLength(2)
    const paths = result.conflicts.map((c) => c.fieldPath)
    expect(paths).toContain('workspaceName')
    expect(paths).toContain('unsavedText')

    // Resolve one with keep_remote and one with custom value
    const titleConf = result.conflicts.find((c) => c.fieldPath === 'workspaceName')!
    const memoConf = result.conflicts.find((c) => c.fieldPath === 'unsavedText')!

    const resolved = buildResolvedMergedState(result, {
      [titleConf.id]: { status: 'keep_remote' },
      [memoConf.id]: {
        status: 'custom',
        customValue: 'Combined Laptop + Tablet memo',
      },
    })

    expect(resolved.ok).toBe(true)
    expect(resolved.state?.workspaceName).toBe('Tablet Title')
    expect(resolved.state?.unsavedText).toBe('Combined Laptop + Tablet memo')
  })

  it('independently merges different properties of the same widget without conflict', () => {
    const base = createBaseState()
    const local = clone(base)
    const remote = clone(base)

    local.widgets[0].title = 'Renamed ARR Model'
    local.widgets[0].properties.compact = true
    remote.widgets[0].properties.accent = 'emerald'
    remote.widgets[0].subtitle = 'Updated subtitle'

    const result = threeWayMerge({
      workspaceId: base.workspaceId,
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 2,
      localDeviceId: 'dev_a',
      remoteDeviceId: 'dev_b',
    })

    expect(result.conflicts).toHaveLength(0)
    const w0 = result.mergedState.widgets.find(
      (w) => w.id === 'w-revenue-model',
    )!
    expect(w0.title).toBe('Renamed ARR Model')
    expect(w0.properties.compact).toBe(true)
    expect(w0.properties.accent).toBe('emerald')
    expect(w0.subtitle).toBe('Updated subtitle')
  })

  it('handles widget addition, clean deletion, and delete-versus-modify conflicts by stable ID', () => {
    const base = createBaseState()
    const local = clone(base)
    const remote = clone(base)

    // Remote adds a new widget
    const addedWidget: WorkspaceWidget = {
      id: 'w-draft-memo',
      type: 'draft-memo',
      title: 'Added Memo Widget',
      subtitle: 'Notes',
      position: { order: 2, colSpan: 2 },
      properties: { accent: 'amber', compact: false, pinned: false },
    }
    remote.widgets.push(addedWidget)

    // Local deletes w-release-workflow while remote modifies its title -> delete_modify conflict!
    local.widgets = local.widgets.filter((w) => w.id !== 'w-release-workflow')
    remote.widgets.find((w) => w.id === 'w-release-workflow')!.title =
      'v2.5 Rollout (Modified Remotely)'

    const result = threeWayMerge({
      workspaceId: base.workspaceId,
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 2,
      localDeviceId: 'dev_a',
      remoteDeviceId: 'dev_b',
    })

    // Added widget is auto-merged
    expect(
      result.mergedState.widgets.some((w) => w.id === 'w-draft-memo'),
    ).toBe(true)

    // Delete-vs-modify is flagged and NOT silently lost
    const delMod = result.conflicts.find(
      (c) => c.fieldPath === 'widgets[w-release-workflow]',
    )
    expect(delMod).toBeDefined()
    expect(delMod?.classification).toBe('delete_modify')
    expect(delMod?.localValue).toBeNull()
    expect((delMod?.remoteValue as WorkspaceWidget).title).toBe(
      'v2.5 Rollout (Modified Remotely)',
    )

    // Clean deletion when unmodified on other side
    const cleanDelLocal = clone(base)
    cleanDelLocal.widgets = cleanDelLocal.widgets.filter(
      (w) => w.id !== 'w-release-workflow',
    )
    const cleanDelResult = threeWayMerge({
      workspaceId: base.workspaceId,
      baseState: base,
      localState: cleanDelLocal,
      remoteState: clone(base),
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 1,
      localDeviceId: 'dev_a',
      remoteDeviceId: 'dev_b',
    })
    expect(cleanDelResult.conflicts).toHaveLength(0)
    expect(
      cleanDelResult.mergedState.widgets.some(
        (w) => w.id === 'w-release-workflow',
      ),
    ).toBe(false)
  })

  it('merges independent checklist changes and flags conflicting simultaneous edits', () => {
    const base = createBaseState()
    const local = clone(base)
    const remote = clone(base)

    // Local completes act-1 & adds act-3
    local.incompleteActions[0].completed = true
    local.incompleteActions.push({
      id: 'act-3',
      label: 'Run canary',
      category: 'deploy',
      completed: false,
      assignee: 'You',
    })

    // Remote edits act-2 label while local also edits act-2 label differently -> conflict
    local.incompleteActions[1].label = 'Approve Q4 enterprise pricing'
    remote.incompleteActions[1].label = 'Approve annual enterprise pricing'
    remote.incompleteActions.push({
      id: 'act-4',
      label: 'Update SLA doc',
      category: 'review',
      completed: false,
      assignee: 'Sam',
    })

    // Simultaneous calculator conflict
    local.temporaryCalculations.monthlyActiveUsers = 60000
    remote.temporaryCalculations.monthlyActiveUsers = 75000

    const result = threeWayMerge({
      workspaceId: base.workspaceId,
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 2,
      localDeviceId: 'dev_a',
      remoteDeviceId: 'dev_b',
    })

    // Both independent additions + act-1 completion merged cleanly
    expect(result.mergedState.incompleteActions.map((a) => a.id)).toEqual(
      expect.arrayContaining(['act-1', 'act-2', 'act-3', 'act-4']),
    )
    expect(
      result.mergedState.incompleteActions.find((a) => a.id === 'act-1')
        ?.completed,
    ).toBe(true)

    // Both simultaneous conflicts captured
    expect(result.conflicts).toHaveLength(2)
    expect(result.conflicts.map((c) => c.fieldPath)).toEqual(
      expect.arrayContaining([
        'incompleteActions[act-2].label',
        'temporaryCalculations.monthlyActiveUsers',
      ]),
    )

    // Validation refuses commit while unresolved
    const incomplete = buildResolvedMergedState(result, {})
    expect(incomplete.ok).toBe(false)
    expect(incomplete.unresolvedCount).toBe(2)
  })

  it('computes accurate field-level diffs when comparing two snapshots', () => {
    const snapA = createBaseState({ workspaceName: 'Alpha' })
    const snapB = createBaseState({
      workspaceName: 'Beta',
      workflowStage: 'ready-to-ship',
    })

    const diffs = compareTwoSnapshots(snapA, snapB)
    expect(diffs.map((d) => d.fieldPath)).toEqual(
      expect.arrayContaining(['workspaceName', 'workflowStage']),
    )
  })
})
