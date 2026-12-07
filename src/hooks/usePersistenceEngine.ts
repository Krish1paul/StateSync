import { useCallback, useEffect, useRef } from 'react'
import { validateSnapshotRecord } from '@/lib/snapshotValidation'
import {
  AutosaveController,
  persistenceService,
} from '@/services/persistenceService'
import { useAuthStore } from '@/store/useAuthStore'
import { useCloudSyncStore } from '@/store/useCloudSyncStore'
import {
  extractPersistedState,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore'
import type { SnapshotRecord } from '@/types/state'

/**
 * Connects Zustand operational state to the Dexie local-first persistence engine:
 * 1. Runs startup recovery detection behind the hydration gate (prevents default demo state overwriting saved data).
 * 2. Subscribes to real user mutations and runs debounced autosave (650ms).
 * 3. Flushes pending local writes on visibilitychange, pagehide, and offline transitions.
 * 4. Exposes imperative actions for manual save, restore, and dismiss.
 */
export function usePersistenceEngine() {
  const controllerRef = useRef<AutosaveController | null>(null)

  const refreshHistory = useCallback(async (workspaceId: string) => {
    const [listResult, pendingCount] = await Promise.all([
      persistenceService.listValidSnapshots(workspaceId),
      persistenceService.getPendingCount(workspaceId),
    ])
    useWorkspaceStore.getState().setPersistenceStatus({
      savedSnapshots: listResult.snapshots,
      pendingQueueCount: pendingCount,
    })
  }, [])

  // Lazily create a single AutosaveController instance
  if (!controllerRef.current) {
    controllerRef.current = new AutosaveController({
      debounceMs: 650,
      service: persistenceService,
      getState: () => extractPersistedState(useWorkspaceStore.getState()),
      isHydrated: () => useWorkspaceStore.getState().isHydrated,
      getUserId: () => useAuthStore.getState().user?.id ?? null,
      // CRITICAL: baseRevision must be syncedServerRevision (never an unmerged Realtime revision)
      getBaseRevision: () => useCloudSyncStore.getState().syncedServerRevision,
      onStatusChange: (status) => {
        const store = useWorkspaceStore.getState()
        if (status.saving) {
          store.setPersistenceStatus({
            saveStatus: 'saving',
            persistenceError: null,
          })
          return
        }

        if (status.error) {
          store.setPersistenceStatus({
            saveStatus: 'error',
            pendingQueueCount: status.pendingQueueCount,
            persistenceError: status.error,
          })
          return
        }

        store.setPersistenceStatus({
          saveStatus: 'saved',
          lastSavedAt: status.savedAt,
          lastSavedRevision: status.revision,
          pendingQueueCount: status.pendingQueueCount,
          persistenceError: null,
        })

        if (status.revision !== undefined) {
          void refreshHistory(store.workspaceId)
        }
      },
    })
  }

  // Startup hydration & recovery detection
  useEffect(() => {
    let cancelled = false
    const workspaceId = useWorkspaceStore.getState().workspaceId

    async function bootstrap() {
      const detection = await persistenceService.detectRecovery(workspaceId)
      if (cancelled) return

      const pendingCount = await persistenceService.getPendingCount(workspaceId)
      if (cancelled) return

      useWorkspaceStore.getState().completeHydration({
        candidate: detection.candidate,
        snapshots: detection.allValidSnapshots,
        corruptedCount: detection.corruptedCount,
        pendingQueueCount: pendingCount,
        error: detection.error ?? null,
      })
    }

    void bootstrap()

    return () => {
      cancelled = true
    }
  }, [])

  // Subscribe to user mutations (only after hydration gate opens)
  useEffect(() => {
    const controller = controllerRef.current!
    let prevMutationVersion = useWorkspaceStore.getState().mutationVersion

    const unsubscribe = useWorkspaceStore.subscribe((state) => {
      if (!state.isHydrated) return
      if (state.mutationVersion !== prevMutationVersion) {
        prevMutationVersion = state.mutationVersion
        controller.schedule()
      }
    })

    return () => {
      unsubscribe()
      controller.cancelPending()
    }
  }, [])

  // Browser lifecycle & connectivity listeners for best-effort flush
  useEffect(() => {
    const controller = controllerRef.current!

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void controller.flush('visibilitychange')
      }
    }

    const handlePageHide = () => {
      void controller.flush('pagehide')
    }

    const handleOffline = () => {
      useWorkspaceStore.getState().setOnlineStatus(false)
      void controller.flush('offline')
    }

    const handleOnline = () => {
      useWorkspaceStore.getState().setOnlineStatus(true)
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handlePageHide)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  const saveNow = useCallback(async () => {
    const controller = controllerRef.current
    if (!controller) return
    await controller.flush('manual', true)
  }, [])

  const restoreSnapshot = useCallback(
    async (
      snapshot: SnapshotRecord,
      options?: { recordNewRevision?: boolean },
    ) => {
      const controller = controllerRef.current
      controller?.cancelPending()

      // Re-validate from IndexedDB by id if available, or validate provided record strictly
      const verified = await persistenceService.getValidSnapshotById(
        snapshot.id,
      )
      let target = verified.snapshot
      if (!target) {
        const directCheck = validateSnapshotRecord(snapshot)
        if (!directCheck.valid || !directCheck.data) {
          useWorkspaceStore.getState().setPersistenceStatus({
            saveStatus: 'error',
            persistenceError: `Cannot restore snapshot: ${directCheck.error ?? verified.error ?? 'corrupted or unsupported schema'}`,
          })
          return
        }
        target = directCheck.data
      }

      if (options?.recordNewRevision) {
        // Restoring an older snapshot creates a new monotonic revision rather than deleting history
        const saved = await persistenceService.saveSnapshot(target.state, {
          reason: 'recovery-restore',
          force: true,
          userId: useAuthStore.getState().user?.id ?? null,
          baseRevision: useCloudSyncStore.getState().syncedServerRevision,
        })
        const applied = saved.snapshot ?? target
        persistenceService.primeLastSavedState(applied.state)
        useWorkspaceStore.getState().applyRestoredSnapshot(applied)
      } else {
        persistenceService.primeLastSavedState(target.state)
        useWorkspaceStore.getState().applyRestoredSnapshot(target)
      }

      useWorkspaceStore
        .getState()
        .setStatusNotice(
          `Your previous session (rev #${target.revision}) was recovered.`,
        )

      await persistenceService.updateSessionStatus(
        target.workspaceId,
        'recovered',
      )
      await refreshHistory(target.workspaceId)
    },
    [refreshHistory],
  )

  const dismissRecovery = useCallback(async () => {
    const workspaceId = useWorkspaceStore.getState().workspaceId
    // Never delete saved snapshots on dismiss; simply close banner & mark session active
    persistenceService.clearLastSavedCache(workspaceId)
    useWorkspaceStore.getState().dismissRecoveryBanner()
    await persistenceService.updateSessionStatus(workspaceId, 'active')
  }, [])

  return {
    saveNow,
    restoreSnapshot,
    dismissRecovery,
    refreshHistory,
  }
}
