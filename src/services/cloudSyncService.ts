import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { db as defaultDb, type StateSyncDatabase } from '@/lib/db'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import { validatePersistedState } from '@/lib/snapshotValidation'
import { computeStateHash } from '@/lib/stateHash'
import { supabase as defaultSupabase } from '@/lib/supabase'
import { PersistenceService } from '@/services/persistenceService'
import type {
  CloudDeviceSession,
  CloudSnapshotRow,
  CloudSyncMetadataRecord,
  CloudWorkspace,
  RemoteUpdateNotification,
  SyncConflictInfo,
  UploadSnapshotRpcResult,
} from '@/types/cloud'
import {
  CURRENT_SCHEMA_VERSION,
  type SnapshotRecord,
} from '@/types/state'

export interface CloudSyncServiceOptions {
  supabaseClient?: SupabaseClient | null
  database?: StateSyncDatabase
  persistence?: PersistenceService
  maxRetries?: number
  baseBackoffMs?: number
  isOnlineFn?: () => boolean
}

export interface InitCloudWorkspaceResult {
  ok: boolean
  workspace?: CloudWorkspace
  devices?: CloudDeviceSession[]
  latestRemoteSnapshot?: CloudSnapshotRow | null
  localBaseRevision: number
  needsUpload: boolean
  needsRemoteRecovery: boolean
  conflict?: SyncConflictInfo | null
  authExpired?: boolean
  error?: string
}

export interface ProcessQueueResult {
  uploadedCount: number
  failedCount: number
  pendingCount: number
  latestServerRevision: number
  conflict?: SyncConflictInfo | null
  authExpired?: boolean
  skippedOffline?: boolean
  skippedConcurrent?: boolean
  error?: string
}

export interface DownloadRemoteResult {
  ok: boolean
  snapshot?: SnapshotRecord
  serverRevision?: number
  authExpired?: boolean
  error?: string
}

function makeSyncMetaId(userId: string, localWorkspaceId: string): string {
  return `syncmeta_${userId}_${localWorkspaceId}`
}

function isAuthExpiredError(error: { message?: string; code?: string; status?: number } | null | undefined): boolean {
  if (!error) return false
  if (error.status === 401 || error.code === '28000' || error.code === 'PGRST301') {
    return true
  }
  const msg = (error.message ?? '').toLowerCase()
  return (
    msg.includes('jwt expired') ||
    msg.includes('invalid jwt') ||
    msg.includes('authentication required') ||
    msg.includes('refresh token')
  )
}

function isTransientNetworkError(error: unknown): boolean {
  if (!error) return false
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String((error as { message?: string }).message ?? error).toLowerCase()
  return (
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('failed to fetch') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('429')
  )
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class CloudSyncService {
  private client: SupabaseClient | null
  private database: StateSyncDatabase
  private persistence: PersistenceService
  private maxRetries: number
  private baseBackoffMs: number
  private isOnlineFn: () => boolean
  private activeUploadJobs = new Set<string>()

  constructor(options: CloudSyncServiceOptions = {}) {
    this.client =
      options.supabaseClient !== undefined
        ? options.supabaseClient
        : defaultSupabase
    this.database = options.database ?? defaultDb
    this.persistence =
      options.persistence ?? new PersistenceService(this.database)
    this.maxRetries = options.maxRetries ?? 3
    this.baseBackoffMs = options.baseBackoffMs ?? 400
    this.isOnlineFn =
      options.isOnlineFn ??
      (() =>
        typeof navigator !== 'undefined' &&
        typeof navigator.onLine === 'boolean'
          ? navigator.onLine
          : true)
  }

  isConfigured(): boolean {
    return this.client !== null
  }

  async getSyncMetadata(
    userId: string,
    localWorkspaceId: string,
  ): Promise<CloudSyncMetadataRecord | null> {
    await this.persistence.initialize()
    return (
      (await this.database.syncMetadata.get(
        makeSyncMetaId(userId, localWorkspaceId),
      )) ?? null
    )
  }

  async saveSyncMetadata(record: CloudSyncMetadataRecord): Promise<void> {
    await this.persistence.initialize()
    await this.database.syncMetadata.put(record)
  }

  /**
   * Registers or refreshes the current device session for the authenticated user.
   */
  async registerCurrentDevice(
    userId: string,
    lastSyncedRevision = 0,
  ): Promise<{ ok: boolean; authExpired?: boolean; error?: string }> {
    if (!this.client) {
      return { ok: false, error: 'Supabase is not configured' }
    }

    const device = getOrCreateDeviceIdentity()
    const now = new Date().toISOString()

    try {
      const { error } = await this.client.from('device_sessions').upsert(
        {
          user_id: userId,
          device_id: device.deviceId,
          device_name: device.deviceName,
          browser_info: `${device.browser} on ${device.platform}`,
          last_synced_revision: lastSyncedRevision,
          last_seen_at: now,
        },
        { onConflict: 'user_id,device_id' },
      )

      if (error) {
        if (isAuthExpiredError(error)) {
          return { ok: false, authExpired: true, error: error.message }
        }
        return { ok: false, error: error.message }
      }

      return { ok: true }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Device registration failed',
      }
    }
  }

  /**
   * Lists registered devices belonging strictly to the authenticated user (enforced by RLS).
   */
  async fetchRegisteredDevices(): Promise<{
    devices: CloudDeviceSession[]
    authExpired?: boolean
    error?: string
  }> {
    if (!this.client) {
      return { devices: [], error: 'Supabase is not configured' }
    }

    try {
      const { data, error } = await this.client
        .from('device_sessions')
        .select('*')
        .order('last_seen_at', { ascending: false })

      if (error) {
        if (isAuthExpiredError(error)) {
          return { devices: [], authExpired: true, error: error.message }
        }
        return { devices: [], error: error.message }
      }

      return { devices: (data as CloudDeviceSession[]) ?? [] }
    } catch (err) {
      return {
        devices: [],
        error: err instanceof Error ? err.message : 'Failed to load devices',
      }
    }
  }

  /**
   * Step 5: Workspace initialization on login.
   * Ensures default workspace, registers device, retrieves latest remote snapshot,
   * and compares remote vs local revisions without silently overwriting either side.
   */
  async initializeCloudWorkspace(params: {
    userId: string
    localWorkspaceId: string
    defaultWorkspaceName: string
  }): Promise<InitCloudWorkspaceResult> {
    if (!this.client) {
      return {
        ok: false,
        localBaseRevision: 0,
        needsUpload: false,
        needsRemoteRecovery: false,
        error: 'Supabase is not configured',
      }
    }

    try {
      // 1. Find or create user's authorized default workspace via server-side RPC
      const { data: wsData, error: wsError } = await this.client.rpc(
        'ensure_default_workspace',
        { p_name: params.defaultWorkspaceName },
      )

      if (wsError || !wsData) {
        if (isAuthExpiredError(wsError)) {
          return {
            ok: false,
            localBaseRevision: 0,
            needsUpload: false,
            needsRemoteRecovery: false,
            authExpired: true,
            error: wsError?.message ?? 'Session expired',
          }
        }
        return {
          ok: false,
          localBaseRevision: 0,
          needsUpload: false,
          needsRemoteRecovery: false,
          error: wsError?.message ?? 'Failed to initialize cloud workspace',
        }
      }

      const workspace = wsData as CloudWorkspace

      // 2. Read local sync cursor for this user + workspace
      const existingMeta = await this.getSyncMetadata(
        params.userId,
        params.localWorkspaceId,
      )
      const localBaseRevision = existingMeta?.lastSyncedServerRevision ?? 0

      // 3. Register current device
      await this.registerCurrentDevice(params.userId, localBaseRevision)

      // 4. Fetch registered devices and latest authorized cloud snapshot
      const [devicesRes, snapRes] = await Promise.all([
        this.fetchRegisteredDevices(),
        this.client
          .from('workspace_snapshots')
          .select('*')
          .eq('workspace_id', workspace.id)
          .order('server_revision', { ascending: false })
          .limit(1),
      ])

      if (snapRes.error) {
        if (isAuthExpiredError(snapRes.error)) {
          return {
            ok: false,
            localBaseRevision,
            needsUpload: false,
            needsRemoteRecovery: false,
            authExpired: true,
            error: snapRes.error.message,
          }
        }
        return {
          ok: false,
          localBaseRevision,
          needsUpload: false,
          needsRemoteRecovery: false,
          error: snapRes.error.message,
        }
      }

      const latestRemoteSnapshot =
        ((snapRes.data as CloudSnapshotRow[] | null)?.[0]) ?? null

      // Persist sync metadata mapping (without advancing lastSyncedServerRevision until restored/uploaded)
      await this.saveSyncMetadata({
        id: makeSyncMetaId(params.userId, params.localWorkspaceId),
        localWorkspaceId: params.localWorkspaceId,
        userId: params.userId,
        cloudWorkspaceId: workspace.id,
        cloudWorkspaceName: workspace.name,
        lastSyncedServerRevision: localBaseRevision,
        lastSyncedLocalRevision: existingMeta?.lastSyncedLocalRevision ?? 0,
        lastSyncedAt: existingMeta?.lastSyncedAt ?? null,
      })

      // 5. Recover any interrupted 'processing' queue items from a prior browser refresh/crash
      const queue = await this.persistence.getPendingSyncQueue(
        params.localWorkspaceId,
      )
      for (const item of queue) {
        if (item.status === 'processing' && item.userId === params.userId) {
          await this.database.pendingSyncQueue.update(item.id, {
            status: 'pending',
          })
          item.status = 'pending'
        }
      }

      // Compare local pending queue (strictly belonging to THIS user) vs remote revision
      const userPendingItems = queue.filter(
        (item) => item.status === 'pending' && item.userId === params.userId,
      )

      const remoteRev = latestRemoteSnapshot?.server_revision ?? workspace.current_revision
      const hasLocalPending = userPendingItems.length > 0
      const remoteAdvanced = remoteRev > localBaseRevision

      if (hasLocalPending && remoteAdvanced) {
        return {
          ok: true,
          workspace,
          devices: devicesRes.devices,
          latestRemoteSnapshot,
          localBaseRevision,
          needsUpload: false,
          needsRemoteRecovery: false,
          conflict: {
            workspaceId: workspace.id,
            localRevision: userPendingItems[0].revision,
            baseRevision: localBaseRevision,
            serverRevision: remoteRev,
            detectedAt: new Date().toISOString(),
            message: `Both local (rev #${userPendingItems[0].revision}) and remote (server rev #${remoteRev}) changed since base rev #${localBaseRevision}.`,
          },
        }
      }

      return {
        ok: true,
        workspace,
        devices: devicesRes.devices,
        latestRemoteSnapshot,
        localBaseRevision,
        needsUpload: hasLocalPending && !remoteAdvanced,
        needsRemoteRecovery: !hasLocalPending && remoteAdvanced && Boolean(latestRemoteSnapshot),
        conflict: null,
      }
    } catch (err) {
      return {
        ok: false,
        localBaseRevision: 0,
        needsUpload: false,
        needsRemoteRecovery: false,
        error:
          err instanceof Error
            ? err.message
            : 'Workspace initialization failed',
      }
    }
  }

  /**
   * Step 6: Upload Synchronization Engine.
   * Processes Dexie pendingSyncQueue in ascending revision order for the authenticated user.
   */
  async processUploadQueue(params: {
    userId: string
    localWorkspaceId: string
    cloudWorkspaceId: string
  }): Promise<ProcessQueueResult> {
    const jobKey = `${params.userId}:${params.localWorkspaceId}`

    // Concurrency guard MUST run synchronously before any await
    if (this.activeUploadJobs.has(jobKey)) {
      return {
        uploadedCount: 0,
        failedCount: 0,
        pendingCount: await this.persistence.getPendingCount(
          params.localWorkspaceId,
        ),
        latestServerRevision: 0,
        skippedConcurrent: true,
      }
    }

    if (!this.client) {
      return {
        uploadedCount: 0,
        failedCount: 0,
        pendingCount: await this.persistence.getPendingCount(
          params.localWorkspaceId,
        ),
        latestServerRevision: 0,
        error: 'Supabase is not configured',
      }
    }

    if (!this.isOnlineFn()) {
      return {
        uploadedCount: 0,
        failedCount: 0,
        pendingCount: await this.persistence.getPendingCount(
          params.localWorkspaceId,
        ),
        latestServerRevision: 0,
        skippedOffline: true,
      }
    }

    this.activeUploadJobs.add(jobKey)

    const existingMeta = await this.getSyncMetadata(
      params.userId,
      params.localWorkspaceId,
    )
    let currentServerRev = existingMeta?.lastSyncedServerRevision ?? 0

    let uploadedCount = 0
    let failedCount = 0
    let conflict: SyncConflictInfo | null = null
    let authExpired = false
    let lastError: string | undefined

    try {
      await this.persistence.initialize()
      const allQueueItems = await this.database.pendingSyncQueue
        .where('workspaceId')
        .equals(params.localWorkspaceId)
        .toArray()

      // Recover any stranded 'processing' items (e.g. page refreshed mid-upload) back to 'pending'
      // Safe because upload_workspace_snapshot RPC is idempotent on (workspace, user, device, local_revision).
      for (const item of allQueueItems) {
        if (item.status === 'processing' && item.userId === params.userId) {
          await this.database.pendingSyncQueue.update(item.id, {
            status: 'pending',
          })
          item.status = 'pending'
        }
      }

      // Process ONLY pending items belonging to the authenticated user in ascending revision order.
      // Never auto-upload another user's or anonymous local-only items.
      const pendingItems = allQueueItems
        .filter(
          (item) => item.status === 'pending' && item.userId === params.userId,
        )
        .sort((a, b) => a.revision - b.revision)

      for (const item of pendingItems) {
        if (!this.isOnlineFn()) {
          break
        }

        // Validate operational state before upload
        const validation = validatePersistedState(item.payload.state)
        if (!validation.valid || !validation.data) {
          failedCount += 1
          lastError = `Invalid local snapshot rev #${item.revision}: ${validation.error}`
          await this.database.pendingSyncQueue.update(item.id, {
            status: 'failed',
            lastError,
          })
          continue
        }

        const stateHash =
          item.payload.stateHash || (await computeStateHash(validation.data))
        const baseRevision = Math.max(
          item.baseRevision ?? 0,
          currentServerRev,
        )

        await this.database.pendingSyncQueue.update(item.id, {
          status: 'processing',
        })

        let attempt = 0
        let succeeded = false

        while (attempt <= this.maxRetries) {
          try {
            const { data, error } = await this.client.rpc(
              'upload_workspace_snapshot',
              {
                p_workspace_id: params.cloudWorkspaceId,
                p_device_id: item.deviceId,
                p_local_revision: item.revision,
                p_base_revision: baseRevision,
                p_schema_version:
                  item.payload.schemaVersion ?? CURRENT_SCHEMA_VERSION,
                p_state: validation.data,
                p_state_hash: stateHash,
                p_reason: item.payload.reason ?? 'autosave',
              },
            )

            if (error) {
              if (isAuthExpiredError(error)) {
                authExpired = true
                lastError = error.message
                // Pause sync & restore item to pending so it can upload after re-auth
                await this.database.pendingSyncQueue.update(item.id, {
                  status: 'pending',
                  lastError: error.message,
                })
                break
              }

              if (isTransientNetworkError(error) && attempt < this.maxRetries) {
                attempt += 1
                await sleep(this.baseBackoffMs * 2 ** (attempt - 1))
                continue
              }

              failedCount += 1
              lastError = error.message
              await this.database.pendingSyncQueue.update(item.id, {
                status: 'failed',
                retryCount: (item.retryCount ?? 0) + attempt + 1,
                lastError: error.message,
              })
              break
            }

            const rpcResult = data as UploadSnapshotRpcResult | null
            if (!rpcResult) {
              failedCount += 1
              lastError = 'Server returned empty acknowledgement'
              await this.database.pendingSyncQueue.update(item.id, {
                status: 'failed',
                lastError,
              })
              break
            }

            if (rpcResult.status === 'conflict') {
              conflict = {
                workspaceId: params.cloudWorkspaceId,
                localRevision: item.revision,
                baseRevision,
                serverRevision: rpcResult.server_revision,
                detectedAt: new Date().toISOString(),
                message:
                  rpcResult.message ??
                  `Revision conflict: server is at rev #${rpcResult.server_revision}, local base was #${baseRevision}.`,
              }
              await this.database.pendingSyncQueue.update(item.id, {
                status: 'conflict',
                lastError: conflict.message,
              })
              break
            }

            // Server explicitly confirmed 'accepted' or 'duplicate_acknowledged'
            const syncedAt = new Date().toISOString()
            const confirmedServerRev =
              rpcResult.current_workspace_revision ?? rpcResult.server_revision
            currentServerRev = Math.max(currentServerRev, confirmedServerRev)

            await this.database.transaction(
              'rw',
              this.database.pendingSyncQueue,
              this.database.snapshots,
              this.database.syncMetadata,
              async () => {
                await this.database.pendingSyncQueue.update(item.id, {
                  status: 'processed',
                  serverRevision: rpcResult.server_revision,
                  syncedAt,
                  lastError: null,
                })

                await this.database.snapshots.update(item.snapshotId, {
                  serverRevision: rpcResult.server_revision,
                  stateHash,
                })

                await this.database.syncMetadata.put({
                  id: makeSyncMetaId(params.userId, params.localWorkspaceId),
                  localWorkspaceId: params.localWorkspaceId,
                  userId: params.userId,
                  cloudWorkspaceId: params.cloudWorkspaceId,
                  cloudWorkspaceName:
                    validation.data?.workspaceName ??
                    existingMeta?.cloudWorkspaceName ??
                    'Workspace',
                  lastSyncedServerRevision: currentServerRev,
                  lastSyncedLocalRevision: item.revision,
                  lastSyncedAt: syncedAt,
                })
              },
            )

            uploadedCount += 1
            succeeded = true
            break
          } catch (err) {
            if (isTransientNetworkError(err) && attempt < this.maxRetries) {
              attempt += 1
              await sleep(this.baseBackoffMs * 2 ** (attempt - 1))
              continue
            }

            failedCount += 1
            lastError =
              err instanceof Error ? err.message : 'Network error during upload'
            await this.database.pendingSyncQueue.update(item.id, {
              status: 'failed',
              retryCount: (item.retryCount ?? 0) + attempt + 1,
              lastError,
            })
            break
          }
        }

        if (authExpired || conflict || !succeeded) {
          if (authExpired || conflict) break
        }
      }

      const remainingPending = await this.database.pendingSyncQueue
        .where('workspaceId')
        .equals(params.localWorkspaceId)
        .filter((i) => i.status === 'pending' && i.userId === params.userId)
        .count()

      return {
        uploadedCount,
        failedCount,
        pendingCount: remainingPending,
        latestServerRevision: currentServerRev,
        conflict,
        authExpired,
        error: lastError,
      }
    } finally {
      this.activeUploadJobs.delete(jobKey)
    }
  }

  /**
   * Resets failed queue entries for the authenticated user back to pending and retries upload.
   */
  async retryFailedUploads(params: {
    userId: string
    localWorkspaceId: string
    cloudWorkspaceId: string
  }): Promise<ProcessQueueResult> {
    await this.persistence.initialize()
    const failed = await this.database.pendingSyncQueue
      .where('workspaceId')
      .equals(params.localWorkspaceId)
      .filter((i) => i.status === 'failed' && i.userId === params.userId)
      .toArray()

    for (const item of failed) {
      await this.database.pendingSyncQueue.update(item.id, {
        status: 'pending',
        lastError: null,
      })
    }

    return this.processUploadQueue(params)
  }

  /**
   * Step 7: Download & validate the latest authorized remote snapshot.
   * Verifies schema version and deterministic state hash before storing in IndexedDB.
   */
  async downloadLatestRemoteSnapshot(params: {
    userId: string
    localWorkspaceId: string
    cloudWorkspaceId: string
  }): Promise<DownloadRemoteResult> {
    if (!this.client) {
      return { ok: false, error: 'Supabase is not configured' }
    }

    try {
      const { data, error } = await this.client
        .from('workspace_snapshots')
        .select('*')
        .eq('workspace_id', params.cloudWorkspaceId)
        .order('server_revision', { ascending: false })
        .limit(1)

      if (error) {
        if (isAuthExpiredError(error)) {
          return { ok: false, authExpired: true, error: error.message }
        }
        return { ok: false, error: error.message }
      }

      const row = (data as CloudSnapshotRow[] | null)?.[0]
      if (!row) {
        return { ok: false, error: 'No cloud snapshots found for this workspace' }
      }

      if (row.schema_version !== CURRENT_SCHEMA_VERSION) {
        return {
          ok: false,
          error: `Unsupported remote schema version ${row.schema_version} (expected ${CURRENT_SCHEMA_VERSION})`,
        }
      }

      const validation = validatePersistedState(row.state)
      if (!validation.valid || !validation.data) {
        return {
          ok: false,
          error: `Remote snapshot failed schema validation: ${validation.error}`,
        }
      }

      // Verify state hash integrity
      const computedHash = await computeStateHash(validation.data)
      if (row.state_hash && row.state_hash !== computedHash) {
        return {
          ok: false,
          error: 'Remote snapshot integrity check failed (state hash mismatch)',
        }
      }

      // Normalize local workspaceId so restored snapshot aligns with local IndexedDB workspace key
      const normalizedState = {
        ...validation.data,
        workspaceId: params.localWorkspaceId,
      }

      const stored = await this.persistence.saveRemoteSnapshot({
        state: normalizedState,
        deviceId: row.device_id,
        userId: params.userId,
        serverRevision: row.server_revision,
        baseRevision: row.base_revision,
        stateHash: computedHash,
        createdAt: row.created_at,
      })

      if (!stored.saved || !stored.snapshot) {
        return {
          ok: false,
          error: stored.error ?? 'Failed to persist downloaded snapshot locally',
        }
      }

      await this.saveSyncMetadata({
        id: makeSyncMetaId(params.userId, params.localWorkspaceId),
        localWorkspaceId: params.localWorkspaceId,
        userId: params.userId,
        cloudWorkspaceId: params.cloudWorkspaceId,
        cloudWorkspaceName: normalizedState.workspaceName,
        lastSyncedServerRevision: row.server_revision,
        lastSyncedLocalRevision: stored.snapshot.revision,
        lastSyncedAt: new Date().toISOString(),
      })

      return {
        ok: true,
        snapshot: stored.snapshot,
        serverRevision: row.server_revision,
      }
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to download remote snapshot',
      }
    }
  }

  /**
   * Step 8: Subscribe to authorized workspace snapshot notifications via Supabase Realtime.
   * Ignores events from the current device and never overwrites active unsaved work.
   */
  subscribeToWorkspaceUpdates(params: {
    cloudWorkspaceId: string
    currentDeviceId: string
    onRemoteUpdate: (notification: RemoteUpdateNotification) => void
  }): () => void {
    if (!this.client) return () => {}

    const channelName = `statesync_ws_${params.cloudWorkspaceId}`
    let lastNotifiedRevision = 0
    const channel: RealtimeChannel = this.client
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'workspace_snapshots',
          filter: `workspace_id=eq.${params.cloudWorkspaceId}`,
        },
        (payload) => {
          const row = payload.new as Partial<CloudSnapshotRow> | undefined
          if (!row || typeof row.server_revision !== 'number') return
          if (row.device_id === params.currentDeviceId) return
          // Deduplicate repeated or out-of-order Realtime notifications
          if (row.server_revision <= lastNotifiedRevision) return
          lastNotifiedRevision = row.server_revision

          params.onRemoteUpdate({
            workspaceId: params.cloudWorkspaceId,
            serverRevision: row.server_revision,
            deviceId: row.device_id ?? 'remote-device',
            createdAt: row.created_at ?? new Date().toISOString(),
            reason: row.reason ?? 'autosave',
            snapshot: row as CloudSnapshotRow,
          })
        },
      )
      .subscribe()

    return () => {
      if (this.client) {
        void this.client.removeChannel(channel)
      }
    }
  }
}

export const cloudSyncService = new CloudSyncService()
