import { db as defaultDb, type StateSyncDatabase } from '@/lib/db'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import {
  CloudSyncService,
  cloudSyncService as defaultCloudSync,
} from '@/services/cloudSyncService'
import {
  buildResolvedMergedState,
  threeWayMerge,
} from '@/services/mergeEngine'
import {
  PersistenceService,
  persistenceService as defaultPersistence,
} from '@/services/persistenceService'
import type {
  ConflictResolutionChoice,
  ThreeWayMergeResult,
} from '@/types/conflicts'
import type { PersistedWorkspaceState, SnapshotRecord } from '@/types/state'

export interface CommitMergeParams {
  mergeResult: ThreeWayMergeResult
  resolutions: Record<string, ConflictResolutionChoice>
  userId: string | null
  cloudWorkspaceId: string | null
}

export interface CommitMergeOutcome {
  status:
    | 'committed_cloud'
    | 'committed_local_only'
    | 'upload_failed_saved_locally'
    | 'stale_remote'
    | 'validation_error'
    | 'auth_expired'
  savedSnapshot?: SnapshotRecord
  serverRevision?: number
  updatedMerge?: ThreeWayMergeResult
  error?: string
}

export class ConflictResolutionService {
  private database: StateSyncDatabase
  private persistence: PersistenceService
  private cloudSync: CloudSyncService

  constructor(options?: {
    database?: StateSyncDatabase
    persistence?: PersistenceService
    cloudSync?: CloudSyncService
  }) {
    this.database = options?.database ?? defaultDb
    this.persistence = options?.persistence ?? defaultPersistence
    this.cloudSync = options?.cloudSync ?? defaultCloudSync
  }

  /**
   * Finds the best available base snapshot in local IndexedDB matching baseRevision.
   * Falls back to the oldest valid local snapshot if exact baseRevision is unavailable.
   */
  async findBaseSnapshotState(
    localWorkspaceId: string,
    baseRevision: number,
    fallbackState: PersistedWorkspaceState,
  ): Promise<PersistedWorkspaceState> {
    const { snapshots } =
      await this.persistence.listValidSnapshots(localWorkspaceId)
    if (snapshots.length === 0) return fallbackState

    const exact = snapshots.find(
      (s) => s.serverRevision === baseRevision || s.revision === baseRevision,
    )
    if (exact) return exact.state

    // Fallback to earliest known valid snapshot for this workspace
    return snapshots[snapshots.length - 1].state
  }

  /**
   * Runs three-way comparison between base, local, and remote states.
   */
  computeMerge(params: {
    workspaceId: string
    baseState: PersistedWorkspaceState
    localState: PersistedWorkspaceState
    remoteState: PersistedWorkspaceState
    baseRevision: number
    localRevision: number
    remoteRevision: number
    localDeviceId?: string
    remoteDeviceId: string
  }): ThreeWayMergeResult {
    return threeWayMerge({
      workspaceId: params.workspaceId,
      baseState: params.baseState,
      localState: params.localState,
      remoteState: params.remoteState,
      baseRevision: params.baseRevision,
      localRevision: params.localRevision,
      remoteRevision: params.remoteRevision,
      localDeviceId:
        params.localDeviceId ?? getOrCreateDeviceIdentity().deviceId,
      remoteDeviceId: params.remoteDeviceId,
    })
  }

  /**
   * Safe Merge Commit (Requirement 5):
   * 1. Construct merged operational state from user choices.
   * 2. Validate via existing snapshot validation.
   * 3. Save a new local revision to IndexedDB (preserving all previous snapshots).
   * 4. Queue in pendingSyncQueue with baseRevision = mergeResult.remoteRevision.
   * 5. Upload via existing atomic RPC if cloud sync is authenticated & configured.
   * 6. If server revision advanced during merge, reject stale commit and re-compare
   *    against the newer remote snapshot without discarding any user changes.
   */
  async commitMergedResolution(
    params: CommitMergeParams,
  ): Promise<CommitMergeOutcome> {
    const { mergeResult, resolutions, userId, cloudWorkspaceId } = params

    // 1 & 2. Build & validate merged state
    const built = buildResolvedMergedState(mergeResult, resolutions)
    if (!built.ok || !built.state) {
      return {
        status: 'validation_error',
        error: built.error ?? 'Failed to construct valid merged state',
      }
    }

    const mergedState = built.state

    // 3 & 4. Save new local revision atomically to IndexedDB + pendingSyncQueue
    // Never deletes previous snapshots!
    const saveRes = await this.persistence.saveSnapshot(mergedState, {
      reason: 'manual',
      force: true,
      userId,
      baseRevision: mergeResult.remoteRevision,
    })

    if (!saveRes.saved || !saveRes.snapshot) {
      return {
        status: 'validation_error',
        error: saveRes.error ?? 'Failed to save merged snapshot locally',
      }
    }

    // If not connected to cloud (local-only mode or signed out), preserve locally
    if (!userId || !cloudWorkspaceId || !this.cloudSync.isConfigured()) {
      return {
        status: 'committed_local_only',
        savedSnapshot: saveRes.snapshot,
      }
    }

    // Ensure any earlier pending/conflict queue items for older revisions don't
    // re-trigger stale uploads before our freshly merged snapshot
    const oldPending = await this.database.pendingSyncQueue
      .where('workspaceId')
      .equals(mergedState.workspaceId)
      .filter(
        (item) =>
          item.userId === userId &&
          item.revision < saveRes.snapshot!.revision &&
          (item.status === 'pending' || item.status === 'conflict'),
      )
      .toArray()

    for (const item of oldPending) {
      await this.database.pendingSyncQueue.update(item.id, {
        status: 'processed',
        lastError: null,
      })
    }

    // 5 & 6. Upload using existing atomic RPC
    const uploadRes = await this.cloudSync.processUploadQueue({
      userId,
      localWorkspaceId: mergedState.workspaceId,
      cloudWorkspaceId,
    })

    if (uploadRes.authExpired) {
      return {
        status: 'auth_expired',
        savedSnapshot: saveRes.snapshot,
        error: uploadRes.error ?? 'Authentication expired during merge upload',
      }
    }

    // 7. Handle stale server revision: server advanced while user was resolving!
    if (uploadRes.conflict) {
      const latestRemote = await this.cloudSync.downloadLatestRemoteSnapshot({
        userId,
        localWorkspaceId: mergedState.workspaceId,
        cloudWorkspaceId,
      })

      if (latestRemote.ok && latestRemote.snapshot) {
        const updatedMerge = this.computeMerge({
          workspaceId: mergedState.workspaceId,
          baseState: mergeResult.remoteState,
          localState: mergedState,
          remoteState: latestRemote.snapshot.state,
          baseRevision: mergeResult.remoteRevision,
          localRevision: saveRes.snapshot.revision,
          remoteRevision:
            latestRemote.serverRevision ?? uploadRes.conflict.serverRevision,
          localDeviceId: mergeResult.localDeviceId,
          remoteDeviceId: latestRemote.snapshot.deviceId,
        })

        return {
          status: 'stale_remote',
          savedSnapshot: saveRes.snapshot,
          serverRevision:
            latestRemote.serverRevision ?? uploadRes.conflict.serverRevision,
          updatedMerge,
          error: `Server advanced to rev #${uploadRes.conflict.serverRevision} during merge. Re-compared against the newer remote snapshot.`,
        }
      }

      return {
        status: 'stale_remote',
        savedSnapshot: saveRes.snapshot,
        serverRevision: uploadRes.conflict.serverRevision,
        error: uploadRes.conflict.message,
      }
    }

    if (uploadRes.uploadedCount > 0) {
      return {
        status: 'committed_cloud',
        savedSnapshot: saveRes.snapshot,
        serverRevision: uploadRes.latestServerRevision,
      }
    }

    // Network error or offline: merged snapshot is safely saved in IndexedDB & queued
    return {
      status: 'upload_failed_saved_locally',
      savedSnapshot: saveRes.snapshot,
      error:
        uploadRes.error ??
        (uploadRes.skippedOffline
          ? 'Device is offline. Merged snapshot saved locally and queued for upload.'
          : 'Upload failed. Merged snapshot saved locally and queued for retry.'),
    }
  }
}

export const conflictResolutionService = new ConflictResolutionService()
