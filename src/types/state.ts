export const CURRENT_SCHEMA_VERSION = 1

export type AppSection =
  | 'workspace'
  | 'sync'
  | 'recovery'
  | 'conflicts'
  | 'devices'
  | 'settings'

export type WorkflowStage =
  | 'scoping'
  | 'modeling'
  | 'review'
  | 'ready-to-ship'

export type WorkspaceTab = 'overview' | 'calculations' | 'notes' | 'activity'

export type WidgetType =
  | 'revenue-model'
  | 'release-workflow'
  | 'draft-memo'
  | 'deployment-metrics'

export interface WidgetPosition {
  order: number
  colSpan: 1 | 2
}

export interface WidgetProperties {
  accent: 'indigo' | 'sky' | 'emerald' | 'amber'
  compact: boolean
  pinned: boolean
  refreshIntervalSec?: number
}

export interface WorkspaceWidget {
  id: string
  type: WidgetType
  title: string
  subtitle: string
  position: WidgetPosition
  properties: WidgetProperties
}

export interface TemporaryCalculations {
  monthlyActiveUsers: number
  conversionRatePct: number
  avgContractValueUsd: number
  churnRatePct: number
}

export interface CalculationResults {
  paidAccounts: number
  grossMrr: number
  netMrr: number
  projectedArr: number
}

export interface IncompleteAction {
  id: string
  label: string
  category: 'review' | 'deploy' | 'finance' | 'ops'
  completed: boolean
  assignee: string
}

export interface UiPreferences {
  telemetryRegionFilter: string
}

/**
 * Complete persisted operational workspace state.
 * Excludes transient animation flags and hydration/persistence runtime state.
 */
export interface PersistedWorkspaceState {
  workspaceId: string
  workspaceName: string
  currentPage: AppSection
  activeTab: WorkspaceTab
  selectedWidgetId: string | null
  widgets: WorkspaceWidget[]
  unsavedText: string
  workflowStage: WorkflowStage
  scrollPosition: number
  temporaryCalculations: TemporaryCalculations
  calculationResults: CalculationResults
  incompleteActions: IncompleteAction[]
  uiPreferences: UiPreferences
}

export interface OperationalStateSnapshot extends PersistedWorkspaceState {
  revision: number
  lastModifiedAt: string
}

export type SnapshotSaveReason =
  | 'autosave'
  | 'manual'
  | 'visibilitychange'
  | 'pagehide'
  | 'offline'
  | 'recovery-restore'
  | 'remote-download'

export type SyncQueueStatus = 'pending' | 'processing' | 'processed' | 'failed' | 'conflict'

export type SessionStatus =
  | 'active'
  | 'clean_exit'
  | 'interrupted'
  | 'recovered'

export interface SnapshotRecord {
  id: string
  workspaceId: string
  deviceId: string
  revision: number
  schemaVersion: number
  state: PersistedWorkspaceState
  createdAt: string
  updatedAt: string
  reason: SnapshotSaveReason
  userId?: string | null
  baseRevision?: number
  serverRevision?: number | null
  stateHash?: string
  source?: 'local' | 'remote'
}

export interface PendingSyncQueueItem {
  id: string
  snapshotId: string
  workspaceId: string
  deviceId: string
  revision: number
  operation: 'upsert_snapshot'
  payload: {
    schemaVersion: number
    state: PersistedWorkspaceState
    updatedAt: string
    reason: SnapshotSaveReason
    stateHash?: string
  }
  createdAt: string
  status: SyncQueueStatus
  userId?: string | null
  baseRevision?: number
  serverRevision?: number | null
  retryCount?: number
  lastError?: string | null
  syncedAt?: string | null
}

export interface SessionMetadataRecord {
  id: string
  workspaceId: string
  deviceId: string
  lastActiveAt: string
  lastSavedAt: string
  sessionStatus: SessionStatus
}

export type PersistenceSaveStatus =
  | 'initializing'
  | 'idle'
  | 'dirty'
  | 'saving'
  | 'saved'
  | 'error'

export interface RecoveryCandidate {
  snapshot: SnapshotRecord
  hasPendingChanges: boolean
  pendingQueueCount: number
  skippedCorruptedCount: number
  sessionMetadata: SessionMetadataRecord | null
}

export interface LocalDeviceIdentity {
  deviceId: string
  deviceName: string
  platform: string
  browser: string
  createdAt: string
}

export function computeCalculationResults(
  calc: TemporaryCalculations,
): CalculationResults {
  const paidAccounts = Math.round(
    Math.max(0, calc.monthlyActiveUsers) *
      (Math.max(0, calc.conversionRatePct) / 100),
  )
  const grossMrr = Math.round(
    paidAccounts * Math.max(0, calc.avgContractValueUsd),
  )
  const netMrr = Math.round(
    grossMrr * (1 - Math.min(100, Math.max(0, calc.churnRatePct)) / 100),
  )
  const projectedArr = netMrr * 12

  return {
    paidAccounts,
    grossMrr,
    netMrr,
    projectedArr,
  }
}
