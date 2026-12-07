import { db as defaultDb, type StateSyncDatabase } from '@/lib/db'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import { computeStateHash } from '@/lib/stateHash'
import {
  validatePersistedState,
  validateSnapshotRecord,
} from '@/lib/snapshotValidation'
import {
  CURRENT_SCHEMA_VERSION,
  type PendingSyncQueueItem,
  type PersistedWorkspaceState,
  type RecoveryCandidate,
  type SessionMetadataRecord,
  type SessionStatus,
  type SnapshotRecord,
  type SnapshotSaveReason,
} from '@/types/state'

export interface SaveSnapshotOptions {
  reason: SnapshotSaveReason
  deviceId?: string
  force?: boolean
  userId?: string | null
  baseRevision?: number
}

export interface SaveSnapshotResult {
  saved: boolean
  skippedDuplicate?: boolean
  snapshot?: SnapshotRecord
  pendingQueueCount: number
  error?: string
}

export interface SnapshotListResult {
  snapshots: SnapshotRecord[]
  corruptedCount: number
  error?: string
}

export interface RecoveryDetectionResult {
  candidate: RecoveryCandidate | null
  allValidSnapshots: SnapshotRecord[]
  corruptedCount: number
  highestRevision: number
  error?: string
}

function serializeState(state: PersistedWorkspaceState): string {
  return JSON.stringify(state)
}

function makeSnapshotId(workspaceId: string, revision: number): string {
  return `snap_${workspaceId}_r${revision}`
}

function makeQueueId(workspaceId: string, revision: number): string {
  return `sync_${workspaceId}_r${revision}`
}

function makeSessionId(workspaceId: string): string {
  return `session_${workspaceId}`
}

export class PersistenceService {
  private database: StateSyncDatabase
  private lastSavedHashByWorkspace = new Map<string, string>()
  private saveChain: Promise<unknown> = Promise.resolve()

  constructor(database: StateSyncDatabase = defaultDb) {
    this.database = database
  }

  /**
   * Ensures IndexedDB is open and reachable.
   */
  async initialize(): Promise<{ ok: boolean; error?: string }> {
    try {
      if (!this.database.isOpen()) {
        await this.database.open()
      }
      return { ok: true }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to initialize IndexedDB'
      return { ok: false, error: message }
    }
  }

  /**
   * Records the hash of a restored/known snapshot to prevent duplicate immediate writes.
   */
  primeLastSavedState(state: PersistedWorkspaceState): void {
    this.lastSavedHashByWorkspace.set(state.workspaceId, serializeState(state))
  }

  /**
   * Clears the duplicate-detection cache for a workspace (e.g., when dismissing recovery).
   */
  clearLastSavedCache(workspaceId: string): void {
    this.lastSavedHashByWorkspace.delete(workspaceId)
  }

  /**
   * Atomically saves a validated operational state snapshot, upserts an idempotent
   * pendingSyncQueue item, and updates sessionMetadata.
   */
  async saveSnapshot(
    state: PersistedWorkspaceState,
    options: SaveSnapshotOptions,
  ): Promise<SaveSnapshotResult> {
    const run = async (): Promise<SaveSnapshotResult> => {
      const init = await this.initialize()
      if (!init.ok) {
        return { saved: false, pendingQueueCount: 0, error: init.error }
      }

      // Validate state before persisting so invalid/empty data never overwrites valid state
      const validation = validatePersistedState(state)
      if (!validation.valid || !validation.data) {
        return {
          saved: false,
          pendingQueueCount: await this.getPendingCount(state.workspaceId),
          error: `Refused to save invalid state: ${validation.error}`,
        }
      }

      const cleanState = validation.data
      const serialized = serializeState(cleanState)
      const previousHash = this.lastSavedHashByWorkspace.get(
        cleanState.workspaceId,
      )

      if (!options.force && previousHash === serialized) {
        const pendingQueueCount = await this.getPendingCount(
          cleanState.workspaceId,
        )
        return {
          saved: false,
          skippedDuplicate: true,
          pendingQueueCount,
        }
      }

      const deviceId =
        options.deviceId?.trim() || getOrCreateDeviceIdentity().deviceId
      const now = new Date().toISOString()
      const stateHash = await computeStateHash(cleanState)

      try {
        const result = await this.database.transaction(
          'rw',
          this.database.snapshots,
          this.database.pendingSyncQueue,
          this.database.sessionMetadata,
          async () => {
            // Find the highest existing numeric revision for this workspace
            const existing = await this.database.snapshots
              .where('workspaceId')
              .equals(cleanState.workspaceId)
              .toArray()

            let maxRevision = 0
            for (const row of existing) {
              if (
                typeof row.revision === 'number' &&
                Number.isFinite(row.revision) &&
                row.revision > maxRevision
              ) {
                maxRevision = row.revision
              }
            }

            const nextRevision = maxRevision + 1
            const snapshotId = makeSnapshotId(
              cleanState.workspaceId,
              nextRevision,
            )

            const snapshot: SnapshotRecord = {
              id: snapshotId,
              workspaceId: cleanState.workspaceId,
              deviceId,
              revision: nextRevision,
              schemaVersion: CURRENT_SCHEMA_VERSION,
              state: cleanState,
              createdAt: now,
              updatedAt: now,
              reason: options.reason,
              userId: options.userId ?? null,
              baseRevision: options.baseRevision ?? 0,
              serverRevision: null,
              stateHash,
              source: 'local',
            }

            await this.database.snapshots.put(snapshot)

            // Idempotent pending sync queue entry keyed by workspaceId + revision
            const queueItem: PendingSyncQueueItem = {
              id: makeQueueId(cleanState.workspaceId, nextRevision),
              snapshotId,
              workspaceId: cleanState.workspaceId,
              deviceId,
              revision: nextRevision,
              operation: 'upsert_snapshot',
              payload: {
                schemaVersion: CURRENT_SCHEMA_VERSION,
                state: cleanState,
                updatedAt: now,
                reason: options.reason,
                stateHash,
              },
              createdAt: now,
              status: 'pending',
              userId: options.userId ?? null,
              baseRevision: options.baseRevision ?? 0,
              serverRevision: null,
              retryCount: 0,
              lastError: null,
              syncedAt: null,
            }

            await this.database.pendingSyncQueue.put(queueItem)

            // Update session metadata atomically
            const sessionRecord: SessionMetadataRecord = {
              id: makeSessionId(cleanState.workspaceId),
              workspaceId: cleanState.workspaceId,
              deviceId,
              lastActiveAt: now,
              lastSavedAt: now,
              sessionStatus:
                options.reason === 'pagehide' ? 'clean_exit' : 'active',
            }

            await this.database.sessionMetadata.put(sessionRecord)

            const pendingQueueCount = await this.database.pendingSyncQueue
              .where('workspaceId')
              .equals(cleanState.workspaceId)
              .filter((item) => item.status === 'pending')
              .count()

            return { snapshot, pendingQueueCount }
          },
        )

        this.lastSavedHashByWorkspace.set(cleanState.workspaceId, serialized)

        return {
          saved: true,
          snapshot: result.snapshot,
          pendingQueueCount: result.pendingQueueCount,
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'IndexedDB transaction failed while saving snapshot'
        return {
          saved: false,
          pendingQueueCount: await this.getPendingCount(cleanState.workspaceId),
          error: message,
        }
      }
    }

    // Serialize saves so monotonic revisions never race
    const chained = this.saveChain.then(run, run)
    this.saveChain = chained.then(
      () => undefined,
      () => undefined,
    )
    return chained
  }

  /**
   * Saves a validated remote cloud snapshot into local IndexedDB without
   * creating a pending upload queue entry.
   */
  async saveRemoteSnapshot(params: {
    state: PersistedWorkspaceState
    deviceId: string
    userId: string
    serverRevision: number
    baseRevision: number
    stateHash: string
    createdAt: string
  }): Promise<{ saved: boolean; snapshot?: SnapshotRecord; error?: string }> {
    const init = await this.initialize()
    if (!init.ok) return { saved: false, error: init.error }

    const validation = validatePersistedState(params.state)
    if (!validation.valid || !validation.data) {
      return {
        saved: false,
        error: `Refused to store invalid remote snapshot: ${validation.error}`,
      }
    }

    const cleanState = validation.data
    const now = new Date().toISOString()

    try {
      const snapshot = await this.database.transaction(
        'rw',
        this.database.snapshots,
        this.database.sessionMetadata,
        async () => {
          const existing = await this.database.snapshots
            .where('workspaceId')
            .equals(cleanState.workspaceId)
            .toArray()

          let maxRevision = 0
          for (const row of existing) {
            if (typeof row.revision === 'number' && row.revision > maxRevision) {
              maxRevision = row.revision
            }
          }

          const nextLocalRev = maxRevision + 1
          const record: SnapshotRecord = {
            id: makeSnapshotId(cleanState.workspaceId, nextLocalRev),
            workspaceId: cleanState.workspaceId,
            deviceId: params.deviceId,
            revision: nextLocalRev,
            schemaVersion: CURRENT_SCHEMA_VERSION,
            state: cleanState,
            createdAt: params.createdAt || now,
            updatedAt: now,
            reason: 'remote-download',
            userId: params.userId,
            baseRevision: params.baseRevision,
            serverRevision: params.serverRevision,
            stateHash: params.stateHash,
            source: 'remote',
          }

          await this.database.snapshots.put(record)
          await this.database.sessionMetadata.put({
            id: makeSessionId(cleanState.workspaceId),
            workspaceId: cleanState.workspaceId,
            deviceId: getOrCreateDeviceIdentity().deviceId,
            lastActiveAt: now,
            lastSavedAt: now,
            sessionStatus: 'recovered',
          })

          return record
        },
      )

      this.primeLastSavedState(cleanState)
      return { saved: true, snapshot }
    } catch (err) {
      return {
        saved: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to store remote snapshot locally',
      }
    }
  }

  /**
   * Lists all valid snapshots for a workspace ordered newest-first.
   * Skips corrupted records or unsupported schema versions without throwing.
   */
  async listValidSnapshots(workspaceId: string): Promise<SnapshotListResult> {
    const init = await this.initialize()
    if (!init.ok) {
      return { snapshots: [], corruptedCount: 0, error: init.error }
    }

    try {
      const rawRows = await this.database.snapshots
        .where('workspaceId')
        .equals(workspaceId)
        .toArray()

      // Sort descending by revision (fallback to updatedAt)
      rawRows.sort((a, b) => {
        const revA = typeof a.revision === 'number' ? a.revision : -1
        const revB = typeof b.revision === 'number' ? b.revision : -1
        if (revB !== revA) return revB - revA
        return String(b.updatedAt ?? '').localeCompare(
          String(a.updatedAt ?? ''),
        )
      })

      const validSnapshots: SnapshotRecord[] = []
      let corruptedCount = 0

      for (const row of rawRows) {
        const validated = validateSnapshotRecord(row)
        if (validated.valid && validated.data) {
          validSnapshots.push(validated.data)
        } else {
          corruptedCount += 1
        }
      }

      return { snapshots: validSnapshots, corruptedCount }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to read snapshots'
      return { snapshots: [], corruptedCount: 0, error: message }
    }
  }

  /**
   * Startup recovery detection:
   * Inspects IndexedDB for the latest valid snapshot and session metadata.
   * Falls back to the last known valid snapshot if newer records are corrupted.
   */
  async detectRecovery(workspaceId: string): Promise<RecoveryDetectionResult> {
    const init = await this.initialize()
    if (!init.ok) {
      return {
        candidate: null,
        allValidSnapshots: [],
        corruptedCount: 0,
        highestRevision: 0,
        error: init.error,
      }
    }

    try {
      const { snapshots, corruptedCount, error } =
        await this.listValidSnapshots(workspaceId)
      if (error) {
        return {
          candidate: null,
          allValidSnapshots: [],
          corruptedCount,
          highestRevision: 0,
          error,
        }
      }

      const sessionMetadata =
        (await this.database.sessionMetadata.get(makeSessionId(workspaceId))) ??
        null

      const pendingQueueCount = await this.getPendingCount(workspaceId)
      const highestRevision = snapshots.length > 0 ? snapshots[0].revision : 0

      if (snapshots.length === 0) {
        return {
          candidate: null,
          allValidSnapshots: [],
          corruptedCount,
          highestRevision: 0,
        }
      }

      const latestValid = snapshots[0]
      const hasPendingChanges =
        pendingQueueCount > 0 ||
        sessionMetadata?.sessionStatus === 'active' ||
        sessionMetadata?.sessionStatus === 'interrupted'

      return {
        candidate: {
          snapshot: latestValid,
          hasPendingChanges,
          pendingQueueCount,
          skippedCorruptedCount: corruptedCount,
          sessionMetadata,
        },
        allValidSnapshots: snapshots,
        corruptedCount,
        highestRevision,
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Recovery detection failed'
      return {
        candidate: null,
        allValidSnapshots: [],
        corruptedCount: 0,
        highestRevision: 0,
        error: message,
      }
    }
  }

  /**
   * Retrieves a specific validated snapshot by id (for restoring older revisions).
   */
  async getValidSnapshotById(
    snapshotId: string,
  ): Promise<{ snapshot: SnapshotRecord | null; error?: string }> {
    const init = await this.initialize()
    if (!init.ok) {
      return { snapshot: null, error: init.error }
    }

    try {
      const raw = await this.database.snapshots.get(snapshotId)
      if (!raw) {
        return { snapshot: null, error: 'Snapshot not found' }
      }
      const validated = validateSnapshotRecord(raw)
      if (!validated.valid || !validated.data) {
        return {
          snapshot: null,
          error: validated.error ?? 'Snapshot failed validation',
        }
      }
      return { snapshot: validated.data }
    } catch (err) {
      return {
        snapshot: null,
        error:
          err instanceof Error ? err.message : 'Failed to load snapshot by id',
      }
    }
  }

  /**
   * Lists pending sync queue items for a workspace ordered newest-first.
   */
  async getPendingSyncQueue(
    workspaceId: string,
  ): Promise<PendingSyncQueueItem[]> {
    const init = await this.initialize()
    if (!init.ok) return []

    try {
      const items = await this.database.pendingSyncQueue
        .where('workspaceId')
        .equals(workspaceId)
        .toArray()

      return items.sort((a, b) => b.revision - a.revision)
    } catch {
      return []
    }
  }

  async getPendingCount(workspaceId: string): Promise<number> {
    try {
      if (!this.database.isOpen()) {
        await this.database.open()
      }
      return await this.database.pendingSyncQueue
        .where('workspaceId')
        .equals(workspaceId)
        .filter((item) => item.status === 'pending')
        .count()
    } catch {
      return 0
    }
  }

  /**
   * Updates session status without deleting any saved snapshots.
   */
  async updateSessionStatus(
    workspaceId: string,
    status: SessionStatus,
    deviceId?: string,
  ): Promise<void> {
    const init = await this.initialize()
    if (!init.ok) return

    const now = new Date().toISOString()
    const resolvedDeviceId =
      deviceId?.trim() || getOrCreateDeviceIdentity().deviceId

    try {
      const existing = await this.database.sessionMetadata.get(
        makeSessionId(workspaceId),
      )
      await this.database.sessionMetadata.put({
        id: makeSessionId(workspaceId),
        workspaceId,
        deviceId: resolvedDeviceId,
        lastActiveAt: now,
        lastSavedAt: existing?.lastSavedAt ?? now,
        sessionStatus: status,
      })
    } catch {
      // Non-fatal metadata update failure
    }
  }
}

export interface AutosaveControllerOptions {
  debounceMs?: number
  service?: PersistenceService
  getState: () => PersistedWorkspaceState
  isHydrated: () => boolean
  getUserId?: () => string | null
  getBaseRevision?: () => number
  onStatusChange?: (status: {
    saving?: boolean
    savedAt?: string
    revision?: number
    pendingQueueCount?: number
    error?: string | null
  }) => void
}

/**
 * Debounced autosave manager with explicit flush support for lifecycle events
 * (visibilitychange, pagehide, offline, and manual save).
 */
export class AutosaveController {
  private debounceMs: number
  private service: PersistenceService
  private getState: () => PersistedWorkspaceState
  private isHydrated: () => boolean
  private getUserId?: () => string | null
  private getBaseRevision?: () => number
  private onStatusChange?: AutosaveControllerOptions['onStatusChange']
  private timer: ReturnType<typeof setTimeout> | null = null
  private hasPendingEdit = false

  constructor(options: AutosaveControllerOptions) {
    this.debounceMs = options.debounceMs ?? 650
    this.service = options.service ?? persistenceService
    this.getState = options.getState
    this.isHydrated = options.isHydrated
    this.getUserId = options.getUserId
    this.getBaseRevision = options.getBaseRevision
    this.onStatusChange = options.onStatusChange
  }

  /**
   * Schedules a debounced local save. Ignored while hydration gate is closed.
   */
  schedule(): void {
    if (!this.isHydrated()) return

    this.hasPendingEdit = true
    if (this.timer !== null) {
      clearTimeout(this.timer)
    }

    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush('autosave')
    }, this.debounceMs)
  }

  /**
   * Cancels any pending debounced timer (e.g., right after hydration/restore).
   */
  cancelPending(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.hasPendingEdit = false
  }

  /**
   * Immediately flushes pending changes (or forces a manual snapshot save).
   */
  async flush(
    reason: SnapshotSaveReason,
    force = false,
  ): Promise<SaveSnapshotResult | null> {
    if (!this.isHydrated()) return null

    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }

    if (!force && !this.hasPendingEdit) {
      return null
    }

    this.hasPendingEdit = false
    this.onStatusChange?.({ saving: true, error: null })

    const result = await this.service.saveSnapshot(this.getState(), {
      reason,
      force,
      userId: this.getUserId?.() ?? null,
      baseRevision: this.getBaseRevision?.() ?? 0,
    })

    if (result.error) {
      this.onStatusChange?.({
        saving: false,
        pendingQueueCount: result.pendingQueueCount,
        error: result.error,
      })
    } else if (result.saved && result.snapshot) {
      this.onStatusChange?.({
        saving: false,
        savedAt: result.snapshot.updatedAt,
        revision: result.snapshot.revision,
        pendingQueueCount: result.pendingQueueCount,
        error: null,
      })
    } else {
      this.onStatusChange?.({
        saving: false,
        pendingQueueCount: result.pendingQueueCount,
        error: null,
      })
    }

    return result
  }
}

export const persistenceService = new PersistenceService(defaultDb)
