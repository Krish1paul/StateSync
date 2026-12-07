import Dexie, { type EntityTable } from 'dexie'
import type { CloudSyncMetadataRecord } from '@/types/cloud'
import type {
  PendingSyncQueueItem,
  SessionMetadataRecord,
  SnapshotRecord,
} from '@/types/state'

/**
 * Dexie IndexedDB database for StateSync local-first persistence & cloud sync queue.
 *
 * Tables:
 * - snapshots: Atomic workspace operational state snapshots with monotonic revisions.
 * - pendingSyncQueue: Idempotent local queue of unsynced snapshots for Supabase sync.
 * - sessionMetadata: Active/interrupted session tracking per workspace and device.
 * - syncMetadata: Per-user, per-workspace cloud sync cursor (last synced server revision).
 */
export class StateSyncDatabase extends Dexie {
  snapshots!: EntityTable<SnapshotRecord, 'id'>
  pendingSyncQueue!: EntityTable<PendingSyncQueueItem, 'id'>
  sessionMetadata!: EntityTable<SessionMetadataRecord, 'id'>
  syncMetadata!: EntityTable<CloudSyncMetadataRecord, 'id'>

  constructor(dbName = 'StateSyncDB') {
    super(dbName)

    // Phase 0 schema
    this.version(1).stores({
      snapshots: '++id, workspaceId, revision, savedAt, synced',
      pendingSyncQueue: '++id, workspaceId, revision, createdAt',
    })

    // Drop Phase 0 placeholder tables before introducing string primary keys
    this.version(2).stores({
      snapshots: null,
      pendingSyncQueue: null,
    })

    // Phase 1 Local Persistence & Recovery schema
    this.version(3).stores({
      snapshots:
        'id, workspaceId, deviceId, revision, [workspaceId+revision], updatedAt, createdAt',
      pendingSyncQueue:
        'id, snapshotId, workspaceId, [workspaceId+revision], status, createdAt',
      sessionMetadata:
        'id, workspaceId, deviceId, sessionStatus, lastActiveAt',
    })

    // Phase 2 Cloud Sync metadata (additive; preserves all Phase 1 tables & data)
    this.version(4).stores({
      snapshots:
        'id, workspaceId, deviceId, revision, [workspaceId+revision], updatedAt, createdAt',
      pendingSyncQueue:
        'id, snapshotId, workspaceId, [workspaceId+revision], status, createdAt',
      sessionMetadata:
        'id, workspaceId, deviceId, sessionStatus, lastActiveAt',
      syncMetadata: 'id, localWorkspaceId, userId, cloudWorkspaceId',
    })
  }
}

export const db = new StateSyncDatabase()
