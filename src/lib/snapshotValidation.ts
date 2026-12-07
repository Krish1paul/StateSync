import {
  CURRENT_SCHEMA_VERSION,
  computeCalculationResults,
  type AppSection,
  type IncompleteAction,
  type PersistedWorkspaceState,
  type SnapshotRecord,
  type TemporaryCalculations,
  type WidgetProperties,
  type WidgetType,
  type WorkflowStage,
  type WorkspaceTab,
  type WorkspaceWidget,
} from '@/types/state'

const VALID_SECTIONS = new Set<AppSection>([
  'workspace',
  'sync',
  'recovery',
  'conflicts',
  'devices',
  'settings',
])

const VALID_TABS = new Set<WorkspaceTab>([
  'overview',
  'calculations',
  'notes',
  'activity',
])

const VALID_STAGES = new Set<WorkflowStage>([
  'scoping',
  'modeling',
  'review',
  'ready-to-ship',
])

const VALID_WIDGET_TYPES = new Set<WidgetType>([
  'revenue-model',
  'release-workflow',
  'draft-memo',
  'deployment-metrics',
])

const VALID_ACCENTS = new Set<WidgetProperties['accent']>([
  'indigo',
  'sky',
  'emerald',
  'amber',
])

const VALID_ACTION_CATEGORIES = new Set<IncompleteAction['category']>([
  'review',
  'deploy',
  'finance',
  'ops',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isValidWidget(value: unknown): value is WorkspaceWidget {
  if (!isRecord(value)) return false
  if (!isNonEmptyString(value.id)) return false
  if (!VALID_WIDGET_TYPES.has(value.type as WidgetType)) return false
  if (typeof value.title !== 'string') return false
  if (typeof value.subtitle !== 'string') return false

  if (!isRecord(value.position)) return false
  if (!isFiniteNumber(value.position.order)) return false
  if (value.position.colSpan !== 1 && value.position.colSpan !== 2) return false

  if (!isRecord(value.properties)) return false
  if (!VALID_ACCENTS.has(value.properties.accent as WidgetProperties['accent'])) {
    return false
  }
  if (typeof value.properties.compact !== 'boolean') return false
  if (typeof value.properties.pinned !== 'boolean') return false

  return true
}

function isValidAction(value: unknown): value is IncompleteAction {
  if (!isRecord(value)) return false
  if (!isNonEmptyString(value.id)) return false
  if (typeof value.label !== 'string') return false
  if (
    !VALID_ACTION_CATEGORIES.has(
      value.category as IncompleteAction['category'],
    )
  ) {
    return false
  }
  if (typeof value.completed !== 'boolean') return false
  if (typeof value.assignee !== 'string') return false
  return true
}

function isValidCalculations(value: unknown): value is TemporaryCalculations {
  if (!isRecord(value)) return false
  return (
    isFiniteNumber(value.monthlyActiveUsers) &&
    isFiniteNumber(value.conversionRatePct) &&
    isFiniteNumber(value.avgContractValueUsd) &&
    isFiniteNumber(value.churnRatePct)
  )
}

export interface ValidationResult<T> {
  valid: boolean
  data?: T
  error?: string
}

export function validatePersistedState(
  raw: unknown,
): ValidationResult<PersistedWorkspaceState> {
  if (!isRecord(raw)) {
    return { valid: false, error: 'Snapshot state is not an object' }
  }

  if (!isNonEmptyString(raw.workspaceId)) {
    return { valid: false, error: 'Missing or invalid workspaceId' }
  }

  if (typeof raw.workspaceName !== 'string') {
    return { valid: false, error: 'Invalid workspaceName' }
  }

  if (!VALID_SECTIONS.has(raw.currentPage as AppSection)) {
    return { valid: false, error: 'Invalid currentPage' }
  }

  if (!VALID_TABS.has(raw.activeTab as WorkspaceTab)) {
    return { valid: false, error: 'Invalid activeTab' }
  }

  if (raw.selectedWidgetId !== null && typeof raw.selectedWidgetId !== 'string') {
    return { valid: false, error: 'Invalid selectedWidgetId' }
  }

  if (!Array.isArray(raw.widgets) || raw.widgets.length === 0) {
    return { valid: false, error: 'Snapshot widgets must be a non-empty array' }
  }

  if (!raw.widgets.every(isValidWidget)) {
    return { valid: false, error: 'One or more widgets failed schema validation' }
  }

  if (typeof raw.unsavedText !== 'string') {
    return { valid: false, error: 'Invalid unsavedText' }
  }

  if (!VALID_STAGES.has(raw.workflowStage as WorkflowStage)) {
    return { valid: false, error: 'Invalid workflowStage' }
  }

  if (!isFiniteNumber(raw.scrollPosition) || raw.scrollPosition < 0) {
    return { valid: false, error: 'Invalid scrollPosition' }
  }

  if (!isValidCalculations(raw.temporaryCalculations)) {
    return { valid: false, error: 'Invalid temporaryCalculations' }
  }

  if (!Array.isArray(raw.incompleteActions) || !raw.incompleteActions.every(isValidAction)) {
    return { valid: false, error: 'Invalid incompleteActions' }
  }

  const uiPreferences = isRecord(raw.uiPreferences) &&
    typeof raw.uiPreferences.telemetryRegionFilter === 'string'
    ? { telemetryRegionFilter: raw.uiPreferences.telemetryRegionFilter }
    : { telemetryRegionFilter: 'all' }

  const calculationResults = computeCalculationResults(raw.temporaryCalculations)

  return {
    valid: true,
    data: {
      workspaceId: raw.workspaceId,
      workspaceName: raw.workspaceName,
      currentPage: raw.currentPage as AppSection,
      activeTab: raw.activeTab as WorkspaceTab,
      selectedWidgetId: raw.selectedWidgetId as string | null,
      widgets: raw.widgets,
      unsavedText: raw.unsavedText,
      workflowStage: raw.workflowStage as WorkflowStage,
      scrollPosition: raw.scrollPosition,
      temporaryCalculations: raw.temporaryCalculations,
      calculationResults,
      incompleteActions: raw.incompleteActions,
      uiPreferences,
    },
  }
}

export function validateSnapshotRecord(
  raw: unknown,
): ValidationResult<SnapshotRecord> {
  if (!isRecord(raw)) {
    return { valid: false, error: 'Snapshot record is not an object' }
  }

  if (!isNonEmptyString(raw.id)) {
    return { valid: false, error: 'Snapshot record missing id' }
  }

  if (!isNonEmptyString(raw.workspaceId)) {
    return { valid: false, error: 'Snapshot record missing workspaceId' }
  }

  if (!isNonEmptyString(raw.deviceId)) {
    return { valid: false, error: 'Snapshot record missing deviceId' }
  }

  if (!isFiniteNumber(raw.revision) || raw.revision < 1) {
    return { valid: false, error: 'Snapshot record has invalid revision' }
  }

  if (raw.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    return {
      valid: false,
      error: `Unsupported schemaVersion: ${String(raw.schemaVersion)} (expected ${CURRENT_SCHEMA_VERSION})`,
    }
  }

  if (!isNonEmptyString(raw.createdAt) || !isNonEmptyString(raw.updatedAt)) {
    return { valid: false, error: 'Snapshot record missing timestamps' }
  }

  const stateResult = validatePersistedState(raw.state)
  if (!stateResult.valid || !stateResult.data) {
    return { valid: false, error: stateResult.error }
  }

  return {
    valid: true,
    data: {
      id: raw.id,
      workspaceId: raw.workspaceId,
      deviceId: raw.deviceId,
      revision: raw.revision,
      schemaVersion: raw.schemaVersion,
      state: stateResult.data,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
      reason: (raw.reason as SnapshotRecord['reason']) ?? 'autosave',
      userId: typeof raw.userId === 'string' ? raw.userId : null,
      baseRevision: isFiniteNumber(raw.baseRevision) ? raw.baseRevision : 0,
      serverRevision: isFiniteNumber(raw.serverRevision)
        ? raw.serverRevision
        : null,
      stateHash: typeof raw.stateHash === 'string' ? raw.stateHash : undefined,
      source: raw.source === 'remote' ? 'remote' : 'local',
    },
  }
}
