import { canonicalizeJson } from '@/lib/stateHash'
import { validatePersistedState } from '@/lib/snapshotValidation'
import type {
  AutoMergedField,
  ConflictClassification,
  ConflictResolutionChoice,
  ConflictValueType,
  FieldConflict,
  ThreeWayMergeInput,
  ThreeWayMergeResult,
} from '@/types/conflicts'
import {
  computeCalculationResults,
  type IncompleteAction,
  type PersistedWorkspaceState,
  type WorkspaceWidget,
} from '@/types/state'

export type ScalarMergeOutcome<T> =
  | { kind: 'unchanged'; value: T }
  | { kind: 'auto'; source: 'local' | 'remote' | 'both_identical'; value: T }
  | { kind: 'conflict'; base: T; local: T; remote: T }

export function deepEqual(a: unknown, b: unknown): boolean {
  return canonicalizeJson(a) === canonicalizeJson(b)
}

/**
 * Generic, type-safe three-way scalar/value merge:
 * A. Only local changed -> keep local
 * B. Only remote changed -> keep remote
 * C. Neither changed -> keep base
 * D. Both changed to identical values -> keep that value
 * E. Both changed differently -> flag conflict
 */
export function mergeValueThreeWay<T>(
  base: T,
  local: T,
  remote: T,
): ScalarMergeOutcome<T> {
  const localChanged = !deepEqual(base, local)
  const remoteChanged = !deepEqual(base, remote)

  if (!localChanged && !remoteChanged) {
    return { kind: 'unchanged', value: base }
  }
  if (localChanged && !remoteChanged) {
    return { kind: 'auto', source: 'local', value: local }
  }
  if (!localChanged && remoteChanged) {
    return { kind: 'auto', source: 'remote', value: remote }
  }
  if (deepEqual(local, remote)) {
    return { kind: 'auto', source: 'both_identical', value: local }
  }
  return { kind: 'conflict', base, local, remote }
}

/**
 * Performs a full field-level three-way merge across PersistedWorkspaceState,
 * using stable IDs for widgets and checklist actions rather than array indexes.
 */
export function threeWayMerge(input: ThreeWayMergeInput): ThreeWayMergeResult {
  const {
    workspaceId,
    baseState,
    localState,
    remoteState,
    baseRevision,
    localRevision,
    remoteRevision,
    localDeviceId,
    remoteDeviceId,
  } = input

  const timestamp = new Date().toISOString()
  const autoMergedFields: AutoMergedField[] = []
  const conflicts: FieldConflict[] = []

  function recordField<T>(opts: {
    fieldPath: string
    label: string
    base: T
    local: T
    remote: T
    classification?: Exclude<ConflictClassification, 'auto_merged'>
    valueType: ConflictValueType
    enumOptions?: string[]
  }): T {
    const outcome = mergeValueThreeWay(opts.base, opts.local, opts.remote)
    if (outcome.kind === 'unchanged') {
      return outcome.value
    }
    if (outcome.kind === 'auto') {
      autoMergedFields.push({
        fieldPath: opts.fieldPath,
        label: opts.label,
        classification: 'auto_merged',
        source: outcome.source,
        baseValue: opts.base,
        mergedValue: outcome.value,
      })
      return outcome.value
    }

    conflicts.push({
      id: `conf_${workspaceId}_${opts.fieldPath.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      workspaceId,
      fieldPath: opts.fieldPath,
      label: opts.label,
      classification: opts.classification ?? 'manual_required',
      baseValue: outcome.base,
      localValue: outcome.local,
      remoteValue: outcome.remote,
      localRevision,
      remoteRevision,
      localDeviceId,
      remoteDeviceId,
      timestamp,
      status: 'unresolved',
      valueType: opts.valueType,
      enumOptions: opts.enumOptions,
    })

    // Default placeholder in mergedState is local until user resolves
    return opts.local
  }

  // 1. Top-level workspace fields
  const workspaceName = recordField({
    fieldPath: 'workspaceName',
    label: 'Workspace Title',
    base: baseState.workspaceName,
    local: localState.workspaceName,
    remote: remoteState.workspaceName,
    valueType: 'string',
  })

  const currentPage = recordField({
    fieldPath: 'currentPage',
    label: 'Active Navigation Page',
    base: baseState.currentPage,
    local: localState.currentPage,
    remote: remoteState.currentPage,
    valueType: 'enum',
    enumOptions: [
      'workspace',
      'sync',
      'recovery',
      'conflicts',
      'devices',
      'settings',
    ],
  })

  const activeTab = recordField({
    fieldPath: 'activeTab',
    label: 'Active Workspace Tab',
    base: baseState.activeTab,
    local: localState.activeTab,
    remote: remoteState.activeTab,
    valueType: 'enum',
    enumOptions: ['overview', 'calculations', 'notes', 'activity'],
  })

  const selectedWidgetId = recordField({
    fieldPath: 'selectedWidgetId',
    label: 'Selected Widget',
    base: baseState.selectedWidgetId,
    local: localState.selectedWidgetId,
    remote: remoteState.selectedWidgetId,
    valueType: 'string',
  })

  const workflowStage = recordField({
    fieldPath: 'workflowStage',
    label: 'Workflow Stage',
    base: baseState.workflowStage,
    local: localState.workflowStage,
    remote: remoteState.workflowStage,
    valueType: 'enum',
    enumOptions: ['scoping', 'modeling', 'review', 'ready-to-ship'],
  })

  const unsavedText = recordField({
    fieldPath: 'unsavedText',
    label: 'Draft Memo',
    base: baseState.unsavedText,
    local: localState.unsavedText,
    remote: remoteState.unsavedText,
    valueType: 'string',
  })

  const scrollPosition = recordField({
    fieldPath: 'scrollPosition',
    label: 'Scroll Position',
    base: baseState.scrollPosition,
    local: localState.scrollPosition,
    remote: remoteState.scrollPosition,
    valueType: 'number',
  })

  // 2. Calculator inputs (independent per field)
  const monthlyActiveUsers = recordField({
    fieldPath: 'temporaryCalculations.monthlyActiveUsers',
    label: 'Calculator: Monthly Active Users',
    base: baseState.temporaryCalculations.monthlyActiveUsers,
    local: localState.temporaryCalculations.monthlyActiveUsers,
    remote: remoteState.temporaryCalculations.monthlyActiveUsers,
    valueType: 'number',
  })

  const conversionRatePct = recordField({
    fieldPath: 'temporaryCalculations.conversionRatePct',
    label: 'Calculator: Conversion Rate (%)',
    base: baseState.temporaryCalculations.conversionRatePct,
    local: localState.temporaryCalculations.conversionRatePct,
    remote: remoteState.temporaryCalculations.conversionRatePct,
    valueType: 'number',
  })

  const avgContractValueUsd = recordField({
    fieldPath: 'temporaryCalculations.avgContractValueUsd',
    label: 'Calculator: Avg. Plan Value ($)',
    base: baseState.temporaryCalculations.avgContractValueUsd,
    local: localState.temporaryCalculations.avgContractValueUsd,
    remote: remoteState.temporaryCalculations.avgContractValueUsd,
    valueType: 'number',
  })

  const churnRatePct = recordField({
    fieldPath: 'temporaryCalculations.churnRatePct',
    label: 'Calculator: Monthly Churn (%)',
    base: baseState.temporaryCalculations.churnRatePct,
    local: localState.temporaryCalculations.churnRatePct,
    remote: remoteState.temporaryCalculations.churnRatePct,
    valueType: 'number',
  })

  const temporaryCalculations = {
    monthlyActiveUsers,
    conversionRatePct,
    avgContractValueUsd,
    churnRatePct,
  }

  // 3. UI Preferences
  const telemetryRegionFilter = recordField({
    fieldPath: 'uiPreferences.telemetryRegionFilter',
    label: 'UI Preference: Telemetry Region Filter',
    base: baseState.uiPreferences.telemetryRegionFilter,
    local: localState.uiPreferences.telemetryRegionFilter,
    remote: remoteState.uiPreferences.telemetryRegionFilter,
    valueType: 'enum',
    enumOptions: ['all', 'us-east', 'eu-central', 'ap-south'],
  })

  // 4. Widgets array merged by stable widget.id
  const baseWidgetMap = new Map(baseState.widgets.map((w) => [w.id, w]))
  const localWidgetMap = new Map(localState.widgets.map((w) => [w.id, w]))
  const remoteWidgetMap = new Map(remoteState.widgets.map((w) => [w.id, w]))
  const allWidgetIds = Array.from(
    new Set([
      ...baseWidgetMap.keys(),
      ...localWidgetMap.keys(),
      ...remoteWidgetMap.keys(),
    ]),
  )

  const mergedWidgets: WorkspaceWidget[] = []

  for (const id of allWidgetIds) {
    const bw = baseWidgetMap.get(id)
    const lw = localWidgetMap.get(id)
    const rw = remoteWidgetMap.get(id)

    // Case 1: Widget added on one or both sides
    if (!bw) {
      if (lw && !rw) {
        autoMergedFields.push({
          fieldPath: `widgets[${id}]`,
          label: `Widget Added: ${lw.title}`,
          classification: 'auto_merged',
          source: 'local',
          baseValue: null,
          mergedValue: lw,
        })
        mergedWidgets.push(lw)
      } else if (!lw && rw) {
        autoMergedFields.push({
          fieldPath: `widgets[${id}]`,
          label: `Widget Added: ${rw.title}`,
          classification: 'auto_merged',
          source: 'remote',
          baseValue: null,
          mergedValue: rw,
        })
        mergedWidgets.push(rw)
      } else if (lw && rw) {
        if (deepEqual(lw, rw)) {
          autoMergedFields.push({
            fieldPath: `widgets[${id}]`,
            label: `Widget Added (Identical): ${lw.title}`,
            classification: 'auto_merged',
            source: 'both_identical',
            baseValue: null,
            mergedValue: lw,
          })
          mergedWidgets.push(lw)
        } else {
          conflicts.push({
            id: `conf_${workspaceId}_widget_add_${id}`,
            workspaceId,
            fieldPath: `widgets[${id}]`,
            label: `Concurrent Widget Addition (${id})`,
            classification: 'structural',
            baseValue: null,
            localValue: lw,
            remoteValue: rw,
            localRevision,
            remoteRevision,
            localDeviceId,
            remoteDeviceId,
            timestamp,
            status: 'unresolved',
            valueType: 'json',
          })
          mergedWidgets.push(lw)
        }
      }
      continue
    }

    // Case 2: Deleted on both sides
    if (!lw && !rw) {
      autoMergedFields.push({
        fieldPath: `widgets[${id}]`,
        label: `Widget Removed: ${bw.title}`,
        classification: 'auto_merged',
        source: 'both_identical',
        baseValue: bw,
        mergedValue: null,
      })
      continue
    }

    // Case 3: Deleted locally, present remotely
    if (!lw && rw) {
      if (deepEqual(bw, rw)) {
        autoMergedFields.push({
          fieldPath: `widgets[${id}]`,
          label: `Widget Deleted Locally: ${bw.title}`,
          classification: 'auto_merged',
          source: 'local',
          baseValue: bw,
          mergedValue: null,
        })
      } else {
        conflicts.push({
          id: `conf_${workspaceId}_widget_delmod_${id}`,
          workspaceId,
          fieldPath: `widgets[${id}]`,
          label: `Widget "${bw.title}" (Deleted Locally vs Modified Remotely)`,
          classification: 'delete_modify',
          baseValue: bw,
          localValue: null,
          remoteValue: rw,
          localRevision,
          remoteRevision,
          localDeviceId,
          remoteDeviceId,
          timestamp,
          status: 'unresolved',
          valueType: 'json',
        })
        // Preserve remote modified widget in preview until resolved
        mergedWidgets.push(rw)
      }
      continue
    }

    // Case 4: Deleted remotely, present locally
    if (lw && !rw) {
      if (deepEqual(bw, lw)) {
        autoMergedFields.push({
          fieldPath: `widgets[${id}]`,
          label: `Widget Deleted Remotely: ${bw.title}`,
          classification: 'auto_merged',
          source: 'remote',
          baseValue: bw,
          mergedValue: null,
        })
      } else {
        conflicts.push({
          id: `conf_${workspaceId}_widget_delmod_${id}`,
          workspaceId,
          fieldPath: `widgets[${id}]`,
          label: `Widget "${bw.title}" (Modified Locally vs Deleted Remotely)`,
          classification: 'delete_modify',
          baseValue: bw,
          localValue: lw,
          remoteValue: null,
          localRevision,
          remoteRevision,
          localDeviceId,
          remoteDeviceId,
          timestamp,
          status: 'unresolved',
          valueType: 'json',
        })
        // Preserve local modified widget in preview until resolved
        mergedWidgets.push(lw)
      }
      continue
    }

    // Case 5: Present in base, local, and remote -> merge each property independently
    if (lw && rw) {
      const prefix = `widgets[${id}]`
      const title = recordField({
        fieldPath: `${prefix}.title`,
        label: `Widget "${bw.title}" → Title`,
        base: bw.title,
        local: lw.title,
        remote: rw.title,
        valueType: 'string',
      })
      const subtitle = recordField({
        fieldPath: `${prefix}.subtitle`,
        label: `Widget "${bw.title}" → Subtitle`,
        base: bw.subtitle,
        local: lw.subtitle,
        remote: rw.subtitle,
        valueType: 'string',
      })
      const order = recordField({
        fieldPath: `${prefix}.position.order`,
        label: `Widget "${bw.title}" → Display Order`,
        base: bw.position.order,
        local: lw.position.order,
        remote: rw.position.order,
        classification: 'structural',
        valueType: 'number',
      })
      const colSpan = recordField({
        fieldPath: `${prefix}.position.colSpan`,
        label: `Widget "${bw.title}" → Column Span`,
        base: bw.position.colSpan,
        local: lw.position.colSpan,
        remote: rw.position.colSpan,
        classification: 'structural',
        valueType: 'enum',
        enumOptions: ['1', '2'],
      })
      const accent = recordField({
        fieldPath: `${prefix}.properties.accent`,
        label: `Widget "${bw.title}" → Accent Color`,
        base: bw.properties.accent,
        local: lw.properties.accent,
        remote: rw.properties.accent,
        valueType: 'enum',
        enumOptions: ['indigo', 'sky', 'emerald', 'amber'],
      })
      const compact = recordField({
        fieldPath: `${prefix}.properties.compact`,
        label: `Widget "${bw.title}" → Compact Density`,
        base: bw.properties.compact,
        local: lw.properties.compact,
        remote: rw.properties.compact,
        valueType: 'boolean',
      })
      const pinned = recordField({
        fieldPath: `${prefix}.properties.pinned`,
        label: `Widget "${bw.title}" → Pinned`,
        base: bw.properties.pinned,
        local: lw.properties.pinned,
        remote: rw.properties.pinned,
        valueType: 'boolean',
      })

      mergedWidgets.push({
        ...bw,
        title,
        subtitle,
        position: {
          order,
          colSpan: Number(colSpan) === 2 ? 2 : 1,
        },
        properties: {
          ...bw.properties,
          accent,
          compact,
          pinned,
        },
      })
    }
  }

  // Sort widgets deterministically by merged order
  mergedWidgets.sort((a, b) => a.position.order - b.position.order)

  // 5. Incomplete Actions (Checklist) merged by stable action.id
  const baseActionMap = new Map(baseState.incompleteActions.map((a) => [a.id, a]))
  const localActionMap = new Map(localState.incompleteActions.map((a) => [a.id, a]))
  const remoteActionMap = new Map(
    remoteState.incompleteActions.map((a) => [a.id, a]),
  )
  const allActionIds = Array.from(
    new Set([
      ...baseActionMap.keys(),
      ...localActionMap.keys(),
      ...remoteActionMap.keys(),
    ]),
  )

  const mergedActions: IncompleteAction[] = []

  for (const id of allActionIds) {
    const ba = baseActionMap.get(id)
    const la = localActionMap.get(id)
    const ra = remoteActionMap.get(id)

    if (!ba) {
      if (la && !ra) {
        autoMergedFields.push({
          fieldPath: `incompleteActions[${id}]`,
          label: `Checklist Item Added: "${la.label}"`,
          classification: 'auto_merged',
          source: 'local',
          baseValue: null,
          mergedValue: la,
        })
        mergedActions.push(la)
      } else if (!la && ra) {
        autoMergedFields.push({
          fieldPath: `incompleteActions[${id}]`,
          label: `Checklist Item Added: "${ra.label}"`,
          classification: 'auto_merged',
          source: 'remote',
          baseValue: null,
          mergedValue: ra,
        })
        mergedActions.push(ra)
      } else if (la && ra) {
        if (deepEqual(la, ra)) {
          autoMergedFields.push({
            fieldPath: `incompleteActions[${id}]`,
            label: `Checklist Item Added (Identical): "${la.label}"`,
            classification: 'auto_merged',
            source: 'both_identical',
            baseValue: null,
            mergedValue: la,
          })
          mergedActions.push(la)
        } else {
          conflicts.push({
            id: `conf_${workspaceId}_action_add_${id}`,
            workspaceId,
            fieldPath: `incompleteActions[${id}]`,
            label: `Concurrent Checklist Addition (${id})`,
            classification: 'structural',
            baseValue: null,
            localValue: la,
            remoteValue: ra,
            localRevision,
            remoteRevision,
            localDeviceId,
            remoteDeviceId,
            timestamp,
            status: 'unresolved',
            valueType: 'json',
          })
          mergedActions.push(la)
        }
      }
      continue
    }

    if (!la && !ra) {
      autoMergedFields.push({
        fieldPath: `incompleteActions[${id}]`,
        label: `Checklist Item Removed: "${ba.label}"`,
        classification: 'auto_merged',
        source: 'both_identical',
        baseValue: ba,
        mergedValue: null,
      })
      continue
    }

    if (!la && ra) {
      if (deepEqual(ba, ra)) {
        autoMergedFields.push({
          fieldPath: `incompleteActions[${id}]`,
          label: `Checklist Item Deleted Locally: "${ba.label}"`,
          classification: 'auto_merged',
          source: 'local',
          baseValue: ba,
          mergedValue: null,
        })
      } else {
        conflicts.push({
          id: `conf_${workspaceId}_action_delmod_${id}`,
          workspaceId,
          fieldPath: `incompleteActions[${id}]`,
          label: `Checklist "${ba.label}" (Deleted Locally vs Modified Remotely)`,
          classification: 'delete_modify',
          baseValue: ba,
          localValue: null,
          remoteValue: ra,
          localRevision,
          remoteRevision,
          localDeviceId,
          remoteDeviceId,
          timestamp,
          status: 'unresolved',
          valueType: 'json',
        })
        mergedActions.push(ra)
      }
      continue
    }

    if (la && !ra) {
      if (deepEqual(ba, la)) {
        autoMergedFields.push({
          fieldPath: `incompleteActions[${id}]`,
          label: `Checklist Item Deleted Remotely: "${ba.label}"`,
          classification: 'auto_merged',
          source: 'remote',
          baseValue: ba,
          mergedValue: null,
        })
      } else {
        conflicts.push({
          id: `conf_${workspaceId}_action_delmod_${id}`,
          workspaceId,
          fieldPath: `incompleteActions[${id}]`,
          label: `Checklist "${ba.label}" (Modified Locally vs Deleted Remotely)`,
          classification: 'delete_modify',
          baseValue: ba,
          localValue: la,
          remoteValue: null,
          localRevision,
          remoteRevision,
          localDeviceId,
          remoteDeviceId,
          timestamp,
          status: 'unresolved',
          valueType: 'json',
        })
        mergedActions.push(la)
      }
      continue
    }

    if (la && ra) {
      const prefix = `incompleteActions[${id}]`
      const label = recordField({
        fieldPath: `${prefix}.label`,
        label: `Checklist "${ba.label}" → Label`,
        base: ba.label,
        local: la.label,
        remote: ra.label,
        valueType: 'string',
      })
      const completed = recordField({
        fieldPath: `${prefix}.completed`,
        label: `Checklist "${ba.label}" → Completed`,
        base: ba.completed,
        local: la.completed,
        remote: ra.completed,
        valueType: 'boolean',
      })
      const category = recordField({
        fieldPath: `${prefix}.category`,
        label: `Checklist "${ba.label}" → Category`,
        base: ba.category,
        local: la.category,
        remote: ra.category,
        valueType: 'enum',
        enumOptions: ['review', 'deploy', 'finance', 'ops'],
      })
      const assignee = recordField({
        fieldPath: `${prefix}.assignee`,
        label: `Checklist "${ba.label}" → Assignee`,
        base: ba.assignee,
        local: la.assignee,
        remote: ra.assignee,
        valueType: 'string',
      })

      mergedActions.push({
        id,
        label,
        completed,
        category,
        assignee,
      })
    }
  }

  const mergedState: PersistedWorkspaceState = {
    workspaceId: localState.workspaceId,
    workspaceName,
    currentPage,
    activeTab,
    selectedWidgetId,
    widgets: mergedWidgets,
    unsavedText,
    workflowStage,
    scrollPosition,
    temporaryCalculations,
    calculationResults: computeCalculationResults(temporaryCalculations),
    incompleteActions: mergedActions,
    uiPreferences: {
      telemetryRegionFilter,
    },
  }

  return {
    workspaceId,
    mergedState,
    autoMergedFields,
    conflicts,
    hasUnresolvedConflicts: conflicts.length > 0,
    baseRevision,
    localRevision,
    remoteRevision,
    localDeviceId,
    remoteDeviceId,
    baseState,
    localState,
    remoteState,
    createdAt: timestamp,
  }
}

/**
 * Applies user conflict resolutions onto a ThreeWayMergeResult and validates
 * the resulting PersistedWorkspaceState before commit.
 */
export function buildResolvedMergedState(
  mergeResult: ThreeWayMergeResult,
  resolutions: Record<string, ConflictResolutionChoice>,
): {
  ok: boolean
  state?: PersistedWorkspaceState
  unresolvedCount: number
  error?: string
} {
  let unresolvedCount = 0
  const draft: PersistedWorkspaceState = JSON.parse(
    JSON.stringify(mergeResult.mergedState),
  ) as PersistedWorkspaceState

  for (const conflict of mergeResult.conflicts) {
    const choice = resolutions[conflict.id]
    if (!choice) {
      unresolvedCount += 1
      continue
    }

    const chosenValue =
      choice.status === 'keep_local'
        ? conflict.localValue
        : choice.status === 'keep_remote'
          ? conflict.remoteValue
          : choice.customValue

    applyFieldResolution(draft, conflict.fieldPath, chosenValue)
  }

  if (unresolvedCount > 0) {
    return {
      ok: false,
      unresolvedCount,
      error: `${unresolvedCount} conflict(s) still require manual resolution.`,
    }
  }

  // Recompute derived calculation results and keep widgets ordered cleanly
  draft.calculationResults = computeCalculationResults(
    draft.temporaryCalculations,
  )
  draft.widgets.sort((a, b) => a.position.order - b.position.order)

  const validation = validatePersistedState(draft)
  if (!validation.valid || !validation.data) {
    return {
      ok: false,
      unresolvedCount: 0,
      error: `Merged state failed validation: ${validation.error}`,
    }
  }

  return {
    ok: true,
    state: validation.data,
    unresolvedCount: 0,
  }
}

function applyFieldResolution(
  draft: PersistedWorkspaceState,
  fieldPath: string,
  value: unknown,
): void {
  // Handle widget-level deletion/addition or property paths: widgets[id] or widgets[id].foo.bar
  const widgetMatch = /^widgets\[([^\]]+)\](?:\.(.+))?$/.exec(fieldPath)
  if (widgetMatch) {
    const [, widgetId, subPath] = widgetMatch
    const idx = draft.widgets.findIndex((w) => w.id === widgetId)

    if (!subPath) {
      if (value === null || value === undefined) {
        if (idx !== -1) draft.widgets.splice(idx, 1)
      } else if (idx !== -1) {
        draft.widgets[idx] = value as WorkspaceWidget
      } else {
        draft.widgets.push(value as WorkspaceWidget)
      }
      return
    }

    if (idx === -1) return
    const target = draft.widgets[idx]
    if (subPath === 'title') target.title = String(value)
    else if (subPath === 'subtitle') target.subtitle = String(value)
    else if (subPath === 'position.order') target.position.order = Number(value)
    else if (subPath === 'position.colSpan')
      target.position.colSpan = Number(value) === 2 ? 2 : 1
    else if (subPath === 'properties.accent')
      target.properties.accent = value as WorkspaceWidget['properties']['accent']
    else if (subPath === 'properties.compact')
      target.properties.compact = Boolean(value)
    else if (subPath === 'properties.pinned')
      target.properties.pinned = Boolean(value)
    return
  }

  // Handle checklist action paths: incompleteActions[id] or incompleteActions[id].prop
  const actionMatch = /^incompleteActions\[([^\]]+)\](?:\.(.+))?$/.exec(
    fieldPath,
  )
  if (actionMatch) {
    const [, actionId, subPath] = actionMatch
    const idx = draft.incompleteActions.findIndex((a) => a.id === actionId)

    if (!subPath) {
      if (value === null || value === undefined) {
        if (idx !== -1) draft.incompleteActions.splice(idx, 1)
      } else if (idx !== -1) {
        draft.incompleteActions[idx] = value as IncompleteAction
      } else {
        draft.incompleteActions.push(value as IncompleteAction)
      }
      return
    }

    if (idx === -1) return
    const target = draft.incompleteActions[idx]
    if (subPath === 'label') target.label = String(value)
    else if (subPath === 'completed') target.completed = Boolean(value)
    else if (subPath === 'category')
      target.category = value as IncompleteAction['category']
    else if (subPath === 'assignee') target.assignee = String(value)
    return
  }

  // Handle nested calculator & UI preference fields
  if (fieldPath.startsWith('temporaryCalculations.')) {
    const key = fieldPath.split('.')[1] as keyof PersistedWorkspaceState['temporaryCalculations']
    draft.temporaryCalculations[key] = Number(value)
    return
  }

  if (fieldPath === 'uiPreferences.telemetryRegionFilter') {
    draft.uiPreferences.telemetryRegionFilter = String(value)
    return
  }

  // Top-level scalar fields
  switch (fieldPath) {
    case 'workspaceName':
      draft.workspaceName = String(value)
      break
    case 'currentPage':
      draft.currentPage = value as PersistedWorkspaceState['currentPage']
      break
    case 'activeTab':
      draft.activeTab = value as PersistedWorkspaceState['activeTab']
      break
    case 'selectedWidgetId':
      draft.selectedWidgetId =
        value === null || value === '' ? null : String(value)
      break
    case 'workflowStage':
      draft.workflowStage = value as PersistedWorkspaceState['workflowStage']
      break
    case 'unsavedText':
      draft.unsavedText = String(value)
      break
    case 'scrollPosition':
      draft.scrollPosition = Math.max(0, Number(value))
      break
  }
}

/**
 * Computes field-level differences between two snapshots (used in Recovery Center Compare view).
 */
export interface SnapshotDiffEntry {
  fieldPath: string
  label: string
  leftValue: unknown
  rightValue: unknown
}

export function compareTwoSnapshots(
  left: PersistedWorkspaceState,
  right: PersistedWorkspaceState,
): SnapshotDiffEntry[] {
  const diffs: SnapshotDiffEntry[] = []

  const check = (fieldPath: string, label: string, a: unknown, b: unknown) => {
    if (!deepEqual(a, b)) {
      diffs.push({ fieldPath, label, leftValue: a, rightValue: b })
    }
  }

  check('workspaceName', 'Workspace Title', left.workspaceName, right.workspaceName)
  check('activeTab', 'Active Tab', left.activeTab, right.activeTab)
  check('selectedWidgetId', 'Selected Widget', left.selectedWidgetId, right.selectedWidgetId)
  check('workflowStage', 'Workflow Stage', left.workflowStage, right.workflowStage)
  check('unsavedText', 'Draft Memo', left.unsavedText, right.unsavedText)
  check('scrollPosition', 'Scroll Position', left.scrollPosition, right.scrollPosition)
  check(
    'temporaryCalculations.monthlyActiveUsers',
    'Calculator: MAU',
    left.temporaryCalculations.monthlyActiveUsers,
    right.temporaryCalculations.monthlyActiveUsers,
  )
  check(
    'temporaryCalculations.conversionRatePct',
    'Calculator: Conversion %',
    left.temporaryCalculations.conversionRatePct,
    right.temporaryCalculations.conversionRatePct,
  )
  check(
    'temporaryCalculations.avgContractValueUsd',
    'Calculator: Avg. Plan ($)',
    left.temporaryCalculations.avgContractValueUsd,
    right.temporaryCalculations.avgContractValueUsd,
  )
  check(
    'temporaryCalculations.churnRatePct',
    'Calculator: Churn %',
    left.temporaryCalculations.churnRatePct,
    right.temporaryCalculations.churnRatePct,
  )
  check(
    'uiPreferences.telemetryRegionFilter',
    'Telemetry Region Filter',
    left.uiPreferences.telemetryRegionFilter,
    right.uiPreferences.telemetryRegionFilter,
  )

  const leftWidgets = new Map(left.widgets.map((w) => [w.id, w]))
  const rightWidgets = new Map(right.widgets.map((w) => [w.id, w]))
  for (const id of new Set([...leftWidgets.keys(), ...rightWidgets.keys()])) {
    const lw = leftWidgets.get(id)
    const rw = rightWidgets.get(id)
    if (!deepEqual(lw, rw)) {
      diffs.push({
        fieldPath: `widgets[${id}]`,
        label: `Widget: ${rw?.title ?? lw?.title ?? id}`,
        leftValue: lw ?? null,
        rightValue: rw ?? null,
      })
    }
  }

  const leftActions = new Map(left.incompleteActions.map((a) => [a.id, a]))
  const rightActions = new Map(right.incompleteActions.map((a) => [a.id, a]))
  for (const id of new Set([...leftActions.keys(), ...rightActions.keys()])) {
    const la = leftActions.get(id)
    const ra = rightActions.get(id)
    if (!deepEqual(la, ra)) {
      diffs.push({
        fieldPath: `incompleteActions[${id}]`,
        label: `Checklist: ${ra?.label ?? la?.label ?? id}`,
        leftValue: la ?? null,
        rightValue: ra ?? null,
      })
    }
  }

  return diffs
}
