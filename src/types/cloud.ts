import type { PersistedWorkspaceState, SnapshotSaveReason } from '@/types/state'

export type CloudSyncStateBadge =
  | 'LOCAL_SAVED'
  | 'CLOUD_SYNCED'
  | 'SYNC_PENDING'
  | 'SYNC_FAILED'
  | 'CONFLICT_DETECTED'

export interface CloudWorkspace {
  id: string
  owner_id: string
  name: string
  current_revision: number
  created_at: string
  updated_at: string
}

export interface CloudDeviceSession {
  id: string
  user_id: string
  device_id: string
  device_name: string
  browser_info: string
  last_synced_revision: number
  last_seen_at: string
  created_at: string
}

export interface CloudSnapshotRow {
  id: string
  workspace_id: string
  user_id: string
  device_id: string
  local_revision: number
  server_revision: number
  base_revision: number
  schema_version: number
  state: PersistedWorkspaceState
  state_hash: string
  reason: SnapshotSaveReason | string
  created_at: string
}

export interface UploadSnapshotRpcResult {
  status: 'accepted' | 'duplicate_acknowledged' | 'conflict'
  snapshot_id?: string
  server_revision: number
  base_revision?: number
  current_workspace_revision?: number
  created_at?: string
  message?: string
}

export interface CloudSyncMetadataRecord {
  id: string
  localWorkspaceId: string
  userId: string
  cloudWorkspaceId: string
  cloudWorkspaceName: string
  lastSyncedServerRevision: number
  lastSyncedLocalRevision: number
  lastSyncedAt: string | null
}

export interface RemoteUpdateNotification {
  workspaceId: string
  serverRevision: number
  deviceId: string
  createdAt: string
  reason: string
  snapshot?: CloudSnapshotRow
}

export interface SyncConflictInfo {
  workspaceId: string
  localRevision: number
  baseRevision: number
  serverRevision: number
  detectedAt: string
  message: string
}

export interface SyncHistoryEvent {
  id: string
  timestamp: string
  direction: 'upload' | 'download' | 'realtime' | 'conflict' | 'error'
  summary: string
  serverRevision?: number
  localRevision?: number
}
