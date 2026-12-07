import { create } from 'zustand'
import {
  computeCalculationResults,
  type AppSection,
  type IncompleteAction,
  type OperationalStateSnapshot,
  type PersistedWorkspaceState,
  type PersistenceSaveStatus,
  type RecoveryCandidate,
  type SnapshotRecord,
  type TemporaryCalculations,
  type WidgetProperties,
  type WorkflowStage,
  type WorkspaceTab,
  type WorkspaceWidget,
} from '@/types/state'

const INITIAL_WIDGETS: WorkspaceWidget[] = [
  {
    id: 'w-revenue-model',
    type: 'revenue-model',
    title: 'Q4 ARR Scenario Calculator',
    subtitle: 'Interactive unit-economics scratchpad (temporary calculations)',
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
  {
    id: 'w-draft-memo',
    type: 'draft-memo',
    title: 'Incident & Architecture Memo',
    subtitle: 'Unsaved working draft captured at every keystroke',
    position: { order: 2, colSpan: 2 },
    properties: { accent: 'emerald', compact: false, pinned: false },
  },
  {
    id: 'w-deployment-metrics',
    type: 'deployment-metrics',
    title: 'Edge Telemetry & Session Health',
    subtitle: 'Active operational metrics across regions',
    position: { order: 3, colSpan: 2 },
    properties: {
      accent: 'amber',
      compact: false,
      pinned: false,
      refreshIntervalSec: 30,
    },
  },
]

const INITIAL_ACTIONS: IncompleteAction[] = [
  {
    id: 'act-1',
    label: 'Verify eu-central failover latency thresholds',
    category: 'ops',
    completed: true,
    assignee: 'Maya R.',
  },
  {
    id: 'act-2',
    label: 'Approve updated enterprise seat pricing tier',
    category: 'finance',
    completed: false,
    assignee: 'Jordan K.',
  },
  {
    id: 'act-3',
    label: 'Sign off schema migration for snapshot revisions',
    category: 'review',
    completed: false,
    assignee: 'Alex T.',
  },
  {
    id: 'act-4',
    label: 'Promote canary build #482 to production edge',
    category: 'deploy',
    completed: false,
    assignee: 'Samira P.',
  },
]

const INITIAL_DRAFT = `Q4 Migration Checkpoint — Working Notes (Unsaved)

1. Customers switching between desktop and iPad lose unsaved pricing scenarios during live calls.
2. Target recovery latency after reload: < 150ms from IndexedDB snapshot.
3. Pending decision: keep widget layout span synced per-workspace or per-breakpoint.`

const INITIAL_CALCULATIONS: TemporaryCalculations = {
  monthlyActiveUsers: 48500,
  conversionRatePct: 4.2,
  avgContractValueUsd: 149,
  churnRatePct: 2.1,
}

export function extractPersistedState(
  state: PersistedWorkspaceState,
): PersistedWorkspaceState {
  return {
    workspaceId: state.workspaceId,
    workspaceName: state.workspaceName,
    currentPage: state.currentPage,
    activeTab: state.activeTab,
    selectedWidgetId: state.selectedWidgetId,
    widgets: state.widgets,
    unsavedText: state.unsavedText,
    workflowStage: state.workflowStage,
    scrollPosition: state.scrollPosition,
    temporaryCalculations: state.temporaryCalculations,
    calculationResults: state.calculationResults,
    incompleteActions: state.incompleteActions,
    uiPreferences: state.uiPreferences,
  }
}

interface PersistenceRuntimeState {
  // Hydration & save lifecycle (transient, never persisted)
  isHydrated: boolean
  mutationVersion: number
  saveStatus: PersistenceSaveStatus
  lastSavedAt: string | null
  lastSavedRevision: number
  pendingQueueCount: number
  persistenceError: string | null
  isOnline: boolean

  // Recovery state (transient, never persisted)
  recoveryCandidate: RecoveryCandidate | null
  showRecoveryBanner: boolean
  savedSnapshots: SnapshotRecord[]
  corruptedSnapshotCount: number
  pendingScrollRestore: number | null
  statusNotice: string | null
}

interface WorkspaceStore
  extends OperationalStateSnapshot,
    PersistenceRuntimeState {
  // Navigation & layout
  setCurrentPage: (page: AppSection) => void
  setActiveTab: (tab: WorkspaceTab) => void
  setWorkspaceName: (name: string) => void
  setScrollPosition: (scrollTop: number) => void
  setTelemetryRegionFilter: (region: string) => void

  // Widget selection, layout & properties
  selectWidget: (widgetId: string | null) => void
  moveWidget: (widgetId: string, direction: 'up' | 'down') => void
  toggleWidgetSpan: (widgetId: string) => void
  updateWidgetProperties: (
    widgetId: string,
    patch: Partial<WidgetProperties>,
  ) => void
  updateWidgetTitle: (widgetId: string, title: string) => void

  // Operational state mutations
  setUnsavedText: (text: string) => void
  setWorkflowStage: (stage: WorkflowStage) => void
  updateCalculation: <K extends keyof TemporaryCalculations>(
    key: K,
    value: TemporaryCalculations[K],
  ) => void
  toggleAction: (actionId: string) => void
  addAction: (label: string, category: IncompleteAction['category']) => void
  removeAction: (actionId: string) => void
  resetWorkspaceState: () => void

  // Persistence & recovery runtime actions
  completeHydration: (payload: {
    candidate: RecoveryCandidate | null
    snapshots: SnapshotRecord[]
    corruptedCount: number
    pendingQueueCount: number
    error?: string | null
  }) => void
  setPersistenceStatus: (patch: {
    saveStatus?: PersistenceSaveStatus
    lastSavedAt?: string | null
    lastSavedRevision?: number
    pendingQueueCount?: number
    persistenceError?: string | null
    savedSnapshots?: SnapshotRecord[]
  }) => void
  setOnlineStatus: (isOnline: boolean) => void
  applyRestoredSnapshot: (snapshot: SnapshotRecord) => void
  dismissRecoveryBanner: () => void
  clearPendingScrollRestore: () => void
  setStatusNotice: (message: string | null) => void
}

function touch(state: WorkspaceStore) {
  return {
    revision: state.revision + 1,
    lastModifiedAt: new Date().toISOString(),
    mutationVersion: state.mutationVersion + 1,
    saveStatus: state.isHydrated ? ('dirty' as const) : state.saveStatus,
  }
}

export const useWorkspaceStore = create<WorkspaceStore>((set) => ({
  // Operational state
  workspaceId: 'ws_q4_launch',
  workspaceName: 'Q4 Launch Command',
  currentPage: 'workspace',
  activeTab: 'overview',
  selectedWidgetId: 'w-revenue-model',
  widgets: INITIAL_WIDGETS,
  unsavedText: INITIAL_DRAFT,
  workflowStage: 'modeling',
  scrollPosition: 0,
  temporaryCalculations: INITIAL_CALCULATIONS,
  calculationResults: computeCalculationResults(INITIAL_CALCULATIONS),
  incompleteActions: INITIAL_ACTIONS,
  uiPreferences: {
    telemetryRegionFilter: 'all',
  },
  revision: 0,
  lastModifiedAt: new Date().toISOString(),

  // Transient persistence & recovery runtime state
  isHydrated: false,
  mutationVersion: 0,
  saveStatus: 'initializing',
  lastSavedAt: null,
  lastSavedRevision: 0,
  pendingQueueCount: 0,
  persistenceError: null,
  isOnline:
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true,
  recoveryCandidate: null,
  showRecoveryBanner: false,
  savedSnapshots: [],
  corruptedSnapshotCount: 0,
  pendingScrollRestore: null,
  statusNotice: null,

  setCurrentPage: (currentPage) =>
    set((state) => {
      if (state.currentPage === currentPage) return state
      return {
        currentPage,
        ...touch(state),
      }
    }),

  setActiveTab: (activeTab) =>
    set((state) => {
      if (state.activeTab === activeTab) return state
      return {
        activeTab,
        ...touch(state),
      }
    }),

  setWorkspaceName: (workspaceName) =>
    set((state) => ({
      workspaceName,
      ...touch(state),
    })),

  setScrollPosition: (scrollPosition) =>
    set((state) => {
      const normalized = Math.max(0, Math.round(scrollPosition))
      if (state.scrollPosition === normalized) return state
      return {
        scrollPosition: normalized,
        mutationVersion: state.isHydrated
          ? state.mutationVersion + 1
          : state.mutationVersion,
        saveStatus: state.isHydrated ? ('dirty' as const) : state.saveStatus,
      }
    }),

  setTelemetryRegionFilter: (telemetryRegionFilter) =>
    set((state) => {
      if (state.uiPreferences.telemetryRegionFilter === telemetryRegionFilter) {
        return state
      }
      return {
        uiPreferences: {
          ...state.uiPreferences,
          telemetryRegionFilter,
        },
        ...touch(state),
      }
    }),

  selectWidget: (selectedWidgetId) =>
    set((state) => {
      if (state.selectedWidgetId === selectedWidgetId) return state
      return {
        selectedWidgetId,
        ...touch(state),
      }
    }),

  moveWidget: (widgetId, direction) =>
    set((state) => {
      const sorted = [...state.widgets].sort(
        (a, b) => a.position.order - b.position.order,
      )
      const index = sorted.findIndex((w) => w.id === widgetId)
      if (index === -1) return state
      const targetIndex = direction === 'up' ? index - 1 : index + 1
      if (targetIndex < 0 || targetIndex >= sorted.length) return state

      const swapped = [...sorted]
      const temp = swapped[index]
      swapped[index] = swapped[targetIndex]
      swapped[targetIndex] = temp

      const reindexed = swapped.map((w, idx) => ({
        ...w,
        position: { ...w.position, order: idx },
      }))

      return {
        widgets: reindexed,
        ...touch(state),
      }
    }),

  toggleWidgetSpan: (widgetId) =>
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.id === widgetId
          ? {
              ...w,
              position: {
                ...w.position,
                colSpan: w.position.colSpan === 1 ? 2 : 1,
              },
            }
          : w,
      ),
      ...touch(state),
    })),

  updateWidgetProperties: (widgetId, patch) =>
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.id === widgetId
          ? { ...w, properties: { ...w.properties, ...patch } }
          : w,
      ),
      ...touch(state),
    })),

  updateWidgetTitle: (widgetId, title) =>
    set((state) => ({
      widgets: state.widgets.map((w) =>
        w.id === widgetId ? { ...w, title } : w,
      ),
      ...touch(state),
    })),

  setUnsavedText: (unsavedText) =>
    set((state) => ({
      unsavedText,
      ...touch(state),
    })),

  setWorkflowStage: (workflowStage) =>
    set((state) => {
      if (state.workflowStage === workflowStage) return state
      return {
        workflowStage,
        ...touch(state),
      }
    }),

  updateCalculation: (key, value) =>
    set((state) => {
      const nextCalc: TemporaryCalculations = {
        ...state.temporaryCalculations,
        [key]: Number.isFinite(value) ? value : 0,
      }
      return {
        temporaryCalculations: nextCalc,
        calculationResults: computeCalculationResults(nextCalc),
        ...touch(state),
      }
    }),

  toggleAction: (actionId) =>
    set((state) => ({
      incompleteActions: state.incompleteActions.map((a) =>
        a.id === actionId ? { ...a, completed: !a.completed } : a,
      ),
      ...touch(state),
    })),

  addAction: (label, category) =>
    set((state) => {
      const trimmed = label.trim()
      if (!trimmed) return state
      const newAction: IncompleteAction = {
        id: `act-${Date.now()}`,
        label: trimmed,
        category,
        completed: false,
        assignee: 'You',
      }
      return {
        incompleteActions: [...state.incompleteActions, newAction],
        ...touch(state),
      }
    }),

  removeAction: (actionId) =>
    set((state) => ({
      incompleteActions: state.incompleteActions.filter(
        (a) => a.id !== actionId,
      ),
      ...touch(state),
    })),

  resetWorkspaceState: () =>
    set((state) => ({
      workspaceName: 'Q4 Launch Command',
      activeTab: 'overview',
      selectedWidgetId: 'w-revenue-model',
      widgets: INITIAL_WIDGETS,
      unsavedText: INITIAL_DRAFT,
      workflowStage: 'modeling',
      scrollPosition: 0,
      temporaryCalculations: INITIAL_CALCULATIONS,
      calculationResults: computeCalculationResults(INITIAL_CALCULATIONS),
      incompleteActions: INITIAL_ACTIONS,
      uiPreferences: { telemetryRegionFilter: 'all' },
      ...touch(state),
    })),

  completeHydration: ({
    candidate,
    snapshots,
    corruptedCount,
    pendingQueueCount,
    error,
  }) =>
    set({
      isHydrated: true,
      saveStatus: error ? 'error' : candidate ? 'saved' : 'idle',
      recoveryCandidate: candidate,
      showRecoveryBanner: Boolean(candidate),
      savedSnapshots: snapshots,
      corruptedSnapshotCount: corruptedCount,
      pendingQueueCount,
      lastSavedAt: candidate?.snapshot.updatedAt ?? null,
      lastSavedRevision: candidate?.snapshot.revision ?? 0,
      persistenceError: error ?? null,
    }),

  setPersistenceStatus: (patch) =>
    set((state) => ({
      saveStatus: patch.saveStatus ?? state.saveStatus,
      lastSavedAt:
        patch.lastSavedAt !== undefined ? patch.lastSavedAt : state.lastSavedAt,
      lastSavedRevision:
        patch.lastSavedRevision !== undefined
          ? patch.lastSavedRevision
          : state.lastSavedRevision,
      pendingQueueCount:
        patch.pendingQueueCount !== undefined
          ? patch.pendingQueueCount
          : state.pendingQueueCount,
      persistenceError:
        patch.persistenceError !== undefined
          ? patch.persistenceError
          : state.persistenceError,
      savedSnapshots: patch.savedSnapshots ?? state.savedSnapshots,
      revision:
        patch.lastSavedRevision !== undefined
          ? Math.max(state.revision, patch.lastSavedRevision)
          : state.revision,
    })),

  setOnlineStatus: (isOnline) => set({ isOnline }),

  applyRestoredSnapshot: (snapshot) =>
    set({
      ...snapshot.state,
      revision: snapshot.revision,
      lastModifiedAt: snapshot.updatedAt,
      lastSavedAt: snapshot.updatedAt,
      lastSavedRevision: snapshot.revision,
      saveStatus: 'saved',
      showRecoveryBanner: false,
      persistenceError: null,
      pendingScrollRestore: snapshot.state.scrollPosition,
    }),

  dismissRecoveryBanner: () =>
    set({
      showRecoveryBanner: false,
    }),

  clearPendingScrollRestore: () =>
    set({
      pendingScrollRestore: null,
    }),

  setStatusNotice: (statusNotice) => set({ statusNotice }),
}))
