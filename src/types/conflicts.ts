import type { PersistedWorkspaceState } from '@/types/state'

export type ConflictClassification =
  | 'auto_merged'
  | 'manual_required'
  | 'structural'
  | 'delete_modify'

export type ConflictResolutionStatus =
  | 'unresolved'
  | 'keep_local'
  | 'keep_remote'
  | 'custom'

export type ConflictValueType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'json'

export interface FieldConflict<T = unknown> {
  id: string
  workspaceId: string
  fieldPath: string
  label: string
  classification: ConflictClassification
  baseValue: T
  localValue: T
  remoteValue: T
  localRevision: number
  remoteRevision: number
  localDeviceId: string
  remoteDeviceId: string
  timestamp: string
  status: ConflictResolutionStatus
  resolvedValue?: T
  valueType: ConflictValueType
  enumOptions?: string[]
}

export interface AutoMergedField<T = unknown> {
  fieldPath: string
  label: string
  classification: 'auto_merged'
  source: 'local' | 'remote' | 'both_identical'
  baseValue: T
  mergedValue: T
}

export interface ThreeWayMergeInput {
  workspaceId: string
  baseState: PersistedWorkspaceState
  localState: PersistedWorkspaceState
  remoteState: PersistedWorkspaceState
  baseRevision: number
  localRevision: number
  remoteRevision: number
  localDeviceId: string
  remoteDeviceId: string
}

export interface ThreeWayMergeResult {
  workspaceId: string
  mergedState: PersistedWorkspaceState
  autoMergedFields: AutoMergedField[]
  conflicts: FieldConflict[]
  hasUnresolvedConflicts: boolean
  baseRevision: number
  localRevision: number
  remoteRevision: number
  localDeviceId: string
  remoteDeviceId: string
  baseState: PersistedWorkspaceState
  localState: PersistedWorkspaceState
  remoteState: PersistedWorkspaceState
  createdAt: string
}

export interface ConflictResolutionChoice {
  status: Exclude<ConflictResolutionStatus, 'unresolved'>
  customValue?: unknown
}
