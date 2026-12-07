import { create } from 'zustand'
import type {
  CloudDeviceSession,
  CloudSyncStateBadge,
  CloudWorkspace,
  RemoteUpdateNotification,
  SyncConflictInfo,
  SyncHistoryEvent,
} from '@/types/cloud'
import type {
  ConflictResolutionChoice,
  ThreeWayMergeResult,
} from '@/types/conflicts'

interface CloudSyncStoreState {
  cloudWorkspace: CloudWorkspace | null
  registeredDevices: CloudDeviceSession[]
  /** Highest server revision known via sync or Realtime notification */
  latestServerRevision: number
  /** Server revision this device has ACTUALLY synced (uploaded or downloaded). Used as baseRevision! */
  syncedServerRevision: number
  lastCloudSyncAt: string | null
  syncing: boolean
  downloading: boolean
  failedUploadCount: number
  lastSyncError: string | null
  conflict: SyncConflictInfo | null
  activeMerge: ThreeWayMergeResult | null
  conflictResolutions: Record<string, ConflictResolutionChoice>
  committingMerge: boolean
  remoteUpdateNotification: RemoteUpdateNotification | null
  realtimeConnected: boolean
  syncHistory: SyncHistoryEvent[]

  setCloudWorkspace: (workspace: CloudWorkspace | null) => void
  setRegisteredDevices: (devices: CloudDeviceSession[]) => void
  setSyncStatus: (patch: {
    latestServerRevision?: number
    syncedServerRevision?: number
    lastCloudSyncAt?: string | null
    syncing?: boolean
    downloading?: boolean
    failedUploadCount?: number
    lastSyncError?: string | null
    conflict?: SyncConflictInfo | null
    realtimeConnected?: boolean
  }) => void
  setActiveMerge: (merge: ThreeWayMergeResult | null) => void
  setConflictResolution: (
    conflictId: string,
    choice: ConflictResolutionChoice,
  ) => void
  setCommittingMerge: (committing: boolean) => void
  clearActiveMerge: () => void
  setRemoteUpdateNotification: (
    notification: RemoteUpdateNotification | null,
  ) => void
  addSyncHistoryEvent: (event: Omit<SyncHistoryEvent, 'id' | 'timestamp'>) => void
  resetCloudState: () => void
}

export const useCloudSyncStore = create<CloudSyncStoreState>((set) => ({
  cloudWorkspace: null,
  registeredDevices: [],
  latestServerRevision: 0,
  syncedServerRevision: 0,
  lastCloudSyncAt: null,
  syncing: false,
  downloading: false,
  failedUploadCount: 0,
  lastSyncError: null,
  conflict: null,
  activeMerge: null,
  conflictResolutions: {},
  committingMerge: false,
  remoteUpdateNotification: null,
  realtimeConnected: false,
  syncHistory: [],

  setCloudWorkspace: (cloudWorkspace) => set({ cloudWorkspace }),
  setRegisteredDevices: (registeredDevices) => set({ registeredDevices }),

  setSyncStatus: (patch) =>
    set((state) => ({
      latestServerRevision:
        patch.latestServerRevision !== undefined
          ? patch.latestServerRevision
          : state.latestServerRevision,
      syncedServerRevision:
        patch.syncedServerRevision !== undefined
          ? patch.syncedServerRevision
          : state.syncedServerRevision,
      lastCloudSyncAt:
        patch.lastCloudSyncAt !== undefined
          ? patch.lastCloudSyncAt
          : state.lastCloudSyncAt,
      syncing: patch.syncing !== undefined ? patch.syncing : state.syncing,
      downloading:
        patch.downloading !== undefined ? patch.downloading : state.downloading,
      failedUploadCount:
        patch.failedUploadCount !== undefined
          ? patch.failedUploadCount
          : state.failedUploadCount,
      lastSyncError:
        patch.lastSyncError !== undefined
          ? patch.lastSyncError
          : state.lastSyncError,
      conflict: patch.conflict !== undefined ? patch.conflict : state.conflict,
      realtimeConnected:
        patch.realtimeConnected !== undefined
          ? patch.realtimeConnected
          : state.realtimeConnected,
    })),

  setActiveMerge: (activeMerge) =>
    set({ activeMerge, conflictResolutions: {} }),

  setConflictResolution: (conflictId, choice) =>
    set((state) => ({
      conflictResolutions: {
        ...state.conflictResolutions,
        [conflictId]: choice,
      },
    })),

  setCommittingMerge: (committingMerge) => set({ committingMerge }),

  clearActiveMerge: () =>
    set({
      activeMerge: null,
      conflictResolutions: {},
      conflict: null,
      lastSyncError: null,
    }),

  setRemoteUpdateNotification: (remoteUpdateNotification) =>
    set({ remoteUpdateNotification }),

  addSyncHistoryEvent: (event) =>
    set((state) => ({
      syncHistory: [
        {
          id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          ...event,
        },
        ...state.syncHistory,
      ].slice(0, 30),
    })),

  resetCloudState: () =>
    set({
      cloudWorkspace: null,
      registeredDevices: [],
      latestServerRevision: 0,
      syncedServerRevision: 0,
      lastCloudSyncAt: null,
      syncing: false,
      downloading: false,
      failedUploadCount: 0,
      lastSyncError: null,
      conflict: null,
      activeMerge: null,
      conflictResolutions: {},
      committingMerge: false,
      remoteUpdateNotification: null,
      realtimeConnected: false,
    }),
}))

export function deriveSyncStateBadge(params: {
  isAuthenticated: boolean
  hasConflict: boolean
  failedUploadCount: number
  pendingUploadCount: number
  lastCloudSyncAt: string | null
}): CloudSyncStateBadge {
  if (params.hasConflict) return 'CONFLICT_DETECTED'
  if (params.failedUploadCount > 0) return 'SYNC_FAILED'
  if (!params.isAuthenticated) return 'LOCAL_SAVED'
  if (params.pendingUploadCount > 0) return 'SYNC_PENDING'
  if (params.lastCloudSyncAt) return 'CLOUD_SYNCED'
  return 'LOCAL_SAVED'
}
