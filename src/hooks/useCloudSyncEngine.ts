import { useCallback, useEffect, useRef } from 'react'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import { cloudSyncService } from '@/services/cloudSyncService'
import { conflictResolutionService } from '@/services/conflictResolutionService'
import { persistenceService } from '@/services/persistenceService'
import { useAuthStore } from '@/store/useAuthStore'
import { useCloudSyncStore } from '@/store/useCloudSyncStore'
import {
  extractPersistedState,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore'
import type { SyncConflictInfo } from '@/types/cloud'
import type { SnapshotRecord } from '@/types/state'

interface UseCloudSyncEngineOptions {
  onRestoreSnapshot: (
    snapshot: SnapshotRecord,
    options?: { recordNewRevision?: boolean },
  ) => Promise<void>
  onRefreshLocalHistory: (workspaceId: string) => Promise<void>
}

export function useCloudSyncEngine({
  onRestoreSnapshot,
  onRefreshLocalHistory,
}: UseCloudSyncEngineOptions) {
  const authStatus = useAuthStore((s) => s.status)
  const user = useAuthStore((s) => s.user)
  const isOnline = useWorkspaceStore((s) => s.isOnline)
  const lastSavedRevision = useWorkspaceStore((s) => s.lastSavedRevision)
  const localWorkspaceId = useWorkspaceStore((s) => s.workspaceId)
  const cloudWorkspace = useCloudSyncStore((s) => s.cloudWorkspace)

  const prevOnlineRef = useRef(isOnline)

  // 1. Initialize Supabase Auth listener on mount
  useEffect(() => {
    let cleanup: (() => void) | undefined
    let active = true

    void useAuthStore
      .getState()
      .initializeAuth()
      .then((unsub) => {
        if (!active) {
          unsub()
        } else {
          cleanup = unsub
        }
      })

    return () => {
      active = false
      cleanup?.()
    }
  }, [])

  const refreshDevices = useCallback(async () => {
    const auth = useAuthStore.getState()
    if (auth.status !== 'authenticated' || !auth.user) return

    const res = await cloudSyncService.fetchRegisteredDevices()
    if (res.authExpired) {
      auth.markSessionExpired()
      return
    }
    if (!res.error) {
      useCloudSyncStore.getState().setRegisteredDevices(res.devices)
    }
  }, [])

  const prepareConflictMerge = useCallback(
    async (conflictInfo: SyncConflictInfo) => {
      const auth = useAuthStore.getState()
      const cloud = useCloudSyncStore.getState()
      const ws = useWorkspaceStore.getState()

      if (!auth.user || !cloud.cloudWorkspace) return

      const remoteRes = await cloudSyncService.downloadLatestRemoteSnapshot({
        userId: auth.user.id,
        localWorkspaceId: ws.workspaceId,
        cloudWorkspaceId: cloud.cloudWorkspace.id,
      })

      if (!remoteRes.ok || !remoteRes.snapshot) return

      const localState = extractPersistedState(ws)
      const baseState = await conflictResolutionService.findBaseSnapshotState(
        ws.workspaceId,
        conflictInfo.baseRevision,
        remoteRes.snapshot.state,
      )

      const mergeResult = conflictResolutionService.computeMerge({
        workspaceId: ws.workspaceId,
        baseState,
        localState,
        remoteState: remoteRes.snapshot.state,
        baseRevision: conflictInfo.baseRevision,
        localRevision: Math.max(ws.lastSavedRevision, conflictInfo.localRevision),
        remoteRevision: remoteRes.serverRevision ?? conflictInfo.serverRevision,
        remoteDeviceId: remoteRes.snapshot.deviceId,
      })

      // If all changes are independent (0 manual conflicts), auto-merge and commit cleanly!
      if (!mergeResult.hasUnresolvedConflicts) {
        const outcome = await conflictResolutionService.commitMergedResolution({
          mergeResult,
          resolutions: {},
          userId: auth.user.id,
          cloudWorkspaceId: cloud.cloudWorkspace.id,
        })

        if (outcome.savedSnapshot) {
          persistenceService.primeLastSavedState(outcome.savedSnapshot.state)
          useWorkspaceStore
            .getState()
            .applyRestoredSnapshot(outcome.savedSnapshot)
        }

        if (outcome.status === 'committed_cloud') {
          const nextRev = outcome.serverRevision ?? cloud.latestServerRevision
          cloud.clearActiveMerge()
          cloud.setSyncStatus({
            latestServerRevision: nextRev,
            syncedServerRevision: nextRev,
            lastCloudSyncAt: new Date().toISOString(),
          })
          cloud.addSyncHistoryEvent({
            direction: 'upload',
            summary: `Auto-merged ${mergeResult.autoMergedFields.length} independent field(s) → server rev #${outcome.serverRevision}`,
            serverRevision: outcome.serverRevision,
          })
          useWorkspaceStore
            .getState()
            .setStatusNotice(
              `${mergeResult.autoMergedFields.length} independent change(s) were merged automatically and synced.`,
            )
          await onRefreshLocalHistory(ws.workspaceId)
          return
        }

        if (outcome.status === 'stale_remote' && outcome.updatedMerge) {
          cloud.setActiveMerge(outcome.updatedMerge)
          cloud.setSyncStatus({ lastSyncError: outcome.error ?? null })
          return
        }
      }

      // Otherwise surface full three-way conflict set in Conflict Manager
      cloud.setActiveMerge(mergeResult)
      useWorkspaceStore
        .getState()
        .setStatusNotice(
          `${mergeResult.autoMergedFields.length} change(s) merged automatically. ${mergeResult.conflicts.length} require your decision in Conflict Manager.`,
        )
      await onRefreshLocalHistory(ws.workspaceId)
    },
    [onRefreshLocalHistory],
  )

  const commitActiveMerge = useCallback(async () => {
    const auth = useAuthStore.getState()
    const cloud = useCloudSyncStore.getState()
    const ws = useWorkspaceStore.getState()

    if (!cloud.activeMerge) return

    cloud.setCommittingMerge(true)
    try {
      const outcome = await conflictResolutionService.commitMergedResolution({
        mergeResult: cloud.activeMerge,
        resolutions: cloud.conflictResolutions,
        userId: auth.user?.id ?? null,
        cloudWorkspaceId: cloud.cloudWorkspace?.id ?? null,
      })

      if (outcome.status === 'validation_error') {
        cloud.setSyncStatus({ lastSyncError: outcome.error ?? 'Validation error' })
        return
      }

      if (outcome.status === 'auth_expired') {
        auth.markSessionExpired(outcome.error)
        return
      }

      if (outcome.status === 'stale_remote') {
        if (outcome.updatedMerge) {
          cloud.setActiveMerge(outcome.updatedMerge)
        }
        cloud.setSyncStatus({
          lastSyncError:
            outcome.error ??
            'Server revision changed while resolving. Please review updated comparison.',
          latestServerRevision:
            outcome.serverRevision ?? cloud.latestServerRevision,
        })
        cloud.addSyncHistoryEvent({
          direction: 'conflict',
          summary: outcome.error ?? 'Stale merge rejected; re-compared against newer remote',
          serverRevision: outcome.serverRevision,
        })
        await onRefreshLocalHistory(ws.workspaceId)
        return
      }

      if (outcome.savedSnapshot) {
        persistenceService.primeLastSavedState(outcome.savedSnapshot.state)
        useWorkspaceStore.getState().applyRestoredSnapshot(outcome.savedSnapshot)
      }

      if (outcome.status === 'committed_cloud') {
        const nextRev = outcome.serverRevision ?? cloud.latestServerRevision
        cloud.clearActiveMerge()
        cloud.setSyncStatus({
          latestServerRevision: nextRev,
          syncedServerRevision: nextRev,
          lastCloudSyncAt: new Date().toISOString(),
          lastSyncError: null,
        })
        cloud.addSyncHistoryEvent({
          direction: 'upload',
          summary: `Committed three-way merge → server rev #${outcome.serverRevision}`,
          serverRevision: outcome.serverRevision,
          localRevision: outcome.savedSnapshot?.revision,
        })
        useWorkspaceStore
          .getState()
          .setStatusNotice(
            `Merged workspace committed and synced to cloud (server rev #${nextRev}).`,
          )
      } else if (outcome.status === 'committed_local_only') {
        cloud.clearActiveMerge()
        cloud.addSyncHistoryEvent({
          direction: 'upload',
          summary: `Committed merged workspace locally (rev #${outcome.savedSnapshot?.revision})`,
          localRevision: outcome.savedSnapshot?.revision,
        })
        useWorkspaceStore
          .getState()
          .setStatusNotice(
            `Merged workspace saved locally (rev #${outcome.savedSnapshot?.revision}).`,
          )
      } else if (outcome.status === 'upload_failed_saved_locally') {
        cloud.clearActiveMerge()
        cloud.setSyncStatus({
          lastSyncError: outcome.error ?? 'Saved merged state locally; cloud upload queued',
        })
      }

      await onRefreshLocalHistory(ws.workspaceId)
      await refreshDevices()
    } finally {
      cloud.setCommittingMerge(false)
    }
  }, [onRefreshLocalHistory, refreshDevices])

  const syncNow = useCallback(async () => {
    const auth = useAuthStore.getState()
    const cloud = useCloudSyncStore.getState()
    const ws = useWorkspaceStore.getState()

    if (auth.status !== 'authenticated' || !auth.user || !cloud.cloudWorkspace) {
      return
    }

    cloud.setSyncStatus({ syncing: true, lastSyncError: null })

    const result = await cloudSyncService.processUploadQueue({
      userId: auth.user.id,
      localWorkspaceId: ws.workspaceId,
      cloudWorkspaceId: cloud.cloudWorkspace.id,
    })

    if (result.authExpired) {
      cloud.setSyncStatus({
        syncing: false,
        lastSyncError: result.error ?? 'Authentication expired',
      })
      auth.markSessionExpired()
      return
    }

    if (result.conflict) {
      cloud.setSyncStatus({
        syncing: false,
        conflict: result.conflict,
        latestServerRevision: Math.max(
          cloud.latestServerRevision,
          result.conflict.serverRevision,
        ),
        lastSyncError: result.conflict.message,
      })
      cloud.addSyncHistoryEvent({
        direction: 'conflict',
        summary: result.conflict.message,
        serverRevision: result.conflict.serverRevision,
        localRevision: result.conflict.localRevision,
      })
      await prepareConflictMerge(result.conflict)
      return
    }

    const now = new Date().toISOString()
    const confirmedRev = Math.max(
      cloud.syncedServerRevision,
      result.latestServerRevision,
    )
    cloud.setSyncStatus({
      syncing: false,
      failedUploadCount: result.failedCount,
      latestServerRevision: Math.max(
        cloud.latestServerRevision,
        result.latestServerRevision,
      ),
      syncedServerRevision:
        result.uploadedCount > 0 ? confirmedRev : cloud.syncedServerRevision,
      lastCloudSyncAt:
        result.uploadedCount > 0 ? now : cloud.lastCloudSyncAt,
      lastSyncError: result.error ?? null,
    })

    if (result.uploadedCount > 0) {
      cloud.addSyncHistoryEvent({
        direction: 'upload',
        summary: `Uploaded ${result.uploadedCount} snapshot${result.uploadedCount === 1 ? '' : 's'} (server rev #${result.latestServerRevision})`,
        serverRevision: result.latestServerRevision,
      })
      await refreshDevices()
    } else if (result.error) {
      cloud.addSyncHistoryEvent({
        direction: 'error',
        summary: result.error,
      })
    }

    await onRefreshLocalHistory(ws.workspaceId)
  }, [onRefreshLocalHistory, refreshDevices])

  const retryFailed = useCallback(async () => {
    const auth = useAuthStore.getState()
    const cloud = useCloudSyncStore.getState()
    const ws = useWorkspaceStore.getState()

    if (auth.status !== 'authenticated' || !auth.user || !cloud.cloudWorkspace) {
      return
    }

    cloud.setSyncStatus({ syncing: true, lastSyncError: null })
    const result = await cloudSyncService.retryFailedUploads({
      userId: auth.user.id,
      localWorkspaceId: ws.workspaceId,
      cloudWorkspaceId: cloud.cloudWorkspace.id,
    })

    if (result.authExpired) {
      cloud.setSyncStatus({ syncing: false })
      auth.markSessionExpired()
      return
    }

    if (result.conflict) {
      cloud.setSyncStatus({
        syncing: false,
        conflict: result.conflict,
        latestServerRevision: Math.max(
          cloud.latestServerRevision,
          result.conflict.serverRevision,
        ),
        lastSyncError: result.conflict.message,
      })
      await prepareConflictMerge(result.conflict)
      return
    }

    cloud.setSyncStatus({
      syncing: false,
      failedUploadCount: result.failedCount,
      latestServerRevision: Math.max(
        cloud.latestServerRevision,
        result.latestServerRevision,
      ),
      syncedServerRevision:
        result.uploadedCount > 0
          ? Math.max(cloud.syncedServerRevision, result.latestServerRevision)
          : cloud.syncedServerRevision,
      lastCloudSyncAt:
        result.uploadedCount > 0
          ? new Date().toISOString()
          : cloud.lastCloudSyncAt,
      lastSyncError: result.error ?? null,
      conflict: result.conflict ?? cloud.conflict,
    })

    if (result.uploadedCount > 0) {
      cloud.addSyncHistoryEvent({
        direction: 'upload',
        summary: `Retried and uploaded ${result.uploadedCount} snapshot${result.uploadedCount === 1 ? '' : 's'}`,
        serverRevision: result.latestServerRevision,
      })
    }

    await onRefreshLocalHistory(ws.workspaceId)
  }, [onRefreshLocalHistory])

  const downloadLatest = useCallback(async () => {
    const auth = useAuthStore.getState()
    const cloud = useCloudSyncStore.getState()
    const ws = useWorkspaceStore.getState()

    if (auth.status !== 'authenticated' || !auth.user || !cloud.cloudWorkspace) {
      return
    }

    cloud.setSyncStatus({ downloading: true, lastSyncError: null })

    const res = await cloudSyncService.downloadLatestRemoteSnapshot({
      userId: auth.user.id,
      localWorkspaceId: ws.workspaceId,
      cloudWorkspaceId: cloud.cloudWorkspace.id,
    })

    if (res.authExpired) {
      cloud.setSyncStatus({ downloading: false })
      auth.markSessionExpired()
      return
    }

    if (!res.ok || !res.snapshot) {
      cloud.setSyncStatus({
        downloading: false,
        lastSyncError: res.error ?? 'Failed to download latest snapshot',
      })
      cloud.addSyncHistoryEvent({
        direction: 'error',
        summary: res.error ?? 'Download failed',
      })
      return
    }

    await onRestoreSnapshot(res.snapshot)
    const downloadedRev = res.serverRevision ?? cloud.latestServerRevision
    cloud.setSyncStatus({
      downloading: false,
      latestServerRevision: Math.max(cloud.latestServerRevision, downloadedRev),
      syncedServerRevision: downloadedRev,
      lastCloudSyncAt: new Date().toISOString(),
      conflict: null,
      lastSyncError: null,
    })
    cloud.setRemoteUpdateNotification(null)
    cloud.addSyncHistoryEvent({
      direction: 'download',
      summary: `Downloaded and restored server rev #${res.serverRevision}`,
      serverRevision: res.serverRevision,
      localRevision: res.snapshot.revision,
    })
    await refreshDevices()
  }, [onRestoreSnapshot, refreshDevices])

  // 2. Initialize cloud workspace & subscribe to Realtime when authenticated
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user) {
      useCloudSyncStore.getState().resetCloudState()
      return
    }

    let cancelled = false
    let unsubRealtime: (() => void) | undefined

    async function bootCloud() {
      const ws = useWorkspaceStore.getState()
      const init = await cloudSyncService.initializeCloudWorkspace({
        userId: user!.id,
        localWorkspaceId: ws.workspaceId,
        defaultWorkspaceName: ws.workspaceName,
      })

      if (cancelled) return

      if (init.authExpired) {
        useAuthStore.getState().markSessionExpired()
        return
      }

      if (!init.ok || !init.workspace) {
        useCloudSyncStore.getState().setSyncStatus({
          lastSyncError: init.error ?? 'Could not initialize cloud workspace',
        })
        return
      }

      const cloud = useCloudSyncStore.getState()
      cloud.setCloudWorkspace(init.workspace)
      cloud.setRegisteredDevices(init.devices ?? [])
      cloud.setSyncStatus({
        latestServerRevision: Math.max(
          init.workspace.current_revision,
          init.localBaseRevision,
        ),
        syncedServerRevision: init.localBaseRevision,
        conflict: init.conflict ?? null,
        lastSyncError: init.conflict ? init.conflict.message : null,
      })

      if (init.conflict) {
        await prepareConflictMerge(init.conflict)
      }

      if (init.needsRemoteRecovery && init.latestRemoteSnapshot) {
        cloud.setRemoteUpdateNotification({
          workspaceId: init.workspace.id,
          serverRevision: init.latestRemoteSnapshot.server_revision,
          deviceId: init.latestRemoteSnapshot.device_id,
          createdAt: init.latestRemoteSnapshot.created_at,
          reason: init.latestRemoteSnapshot.reason,
          snapshot: init.latestRemoteSnapshot,
        })
        cloud.addSyncHistoryEvent({
          direction: 'realtime',
          summary: `Remote server rev #${init.latestRemoteSnapshot.server_revision} available for restoration`,
          serverRevision: init.latestRemoteSnapshot.server_revision,
        })
      }

      // Subscribe to Realtime updates from other devices
      const device = getOrCreateDeviceIdentity()
      unsubRealtime = cloudSyncService.subscribeToWorkspaceUpdates({
        cloudWorkspaceId: init.workspace.id,
        currentDeviceId: device.deviceId,
        onRemoteUpdate: (notification) => {
          const store = useCloudSyncStore.getState()
          // Ignore duplicate or already-processed revisions
          if (
            notification.serverRevision <= store.latestServerRevision &&
            notification.serverRevision <= store.syncedServerRevision
          ) {
            return
          }
          store.setSyncStatus({
            latestServerRevision: Math.max(
              store.latestServerRevision,
              notification.serverRevision,
            ),
          })
          // Never overwrite active unsaved work automatically — notify user instead
          store.setRemoteUpdateNotification(notification)
          store.addSyncHistoryEvent({
            direction: 'realtime',
            summary: `Device ${notification.deviceId} pushed server rev #${notification.serverRevision}`,
            serverRevision: notification.serverRevision,
          })
          void refreshDevices()
        },
      })

      useCloudSyncStore.getState().setSyncStatus({ realtimeConnected: true })

      if (init.needsUpload && useWorkspaceStore.getState().isOnline) {
        await syncNow()
      }
    }

    void bootCloud()

    return () => {
      cancelled = true
      unsubRealtime?.()
    }
  }, [authStatus, user, localWorkspaceId, syncNow, refreshDevices])

  // 3. Auto-upload newly saved local snapshots when authenticated & online
  useEffect(() => {
    if (
      authStatus !== 'authenticated' ||
      !user ||
      !cloudWorkspace ||
      !isOnline ||
      lastSavedRevision === 0
    ) {
      return
    }

    let cancelled = false
    async function maybeUpload() {
      const queue = await persistenceService.getPendingSyncQueue(
        localWorkspaceId,
      )
      const hasUserPending = queue.some(
        (item) => item.status === 'pending' && item.userId === user!.id,
      )
      if (!cancelled && hasUserPending) {
        await syncNow()
      }
    }

    void maybeUpload()
    return () => {
      cancelled = true
    }
  }, [
    authStatus,
    user,
    cloudWorkspace,
    isOnline,
    lastSavedRevision,
    localWorkspaceId,
    syncNow,
  ])

  // 4. Flush pending uploads automatically when transitioning offline -> online
  useEffect(() => {
    const wasOffline = !prevOnlineRef.current
    prevOnlineRef.current = isOnline

    if (
      wasOffline &&
      isOnline &&
      authStatus === 'authenticated' &&
      user &&
      cloudWorkspace
    ) {
      void syncNow()
    }
  }, [isOnline, authStatus, user, cloudWorkspace, syncNow])

  return {
    syncNow,
    downloadLatest,
    retryFailed,
    refreshDevices,
    commitActiveMerge,
  }
}
