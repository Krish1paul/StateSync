import 'fake-indexeddb/auto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StateSyncDatabase } from '@/lib/db'
import { computeStateHash } from '@/lib/stateHash'
import { CloudSyncService } from '@/services/cloudSyncService'
import { PersistenceService } from '@/services/persistenceService'
import {
  CURRENT_SCHEMA_VERSION,
  computeCalculationResults,
  type PersistedWorkspaceState,
} from '@/types/state'

function createSampleState(
  overrides: Partial<PersistedWorkspaceState> = {},
): PersistedWorkspaceState {
  const temporaryCalculations = overrides.temporaryCalculations ?? {
    monthlyActiveUsers: 48500,
    conversionRatePct: 4.2,
    avgContractValueUsd: 149,
    churnRatePct: 2.1,
  }

  return {
    workspaceId: 'ws_q4_launch',
    workspaceName: 'Q4 Launch Command',
    currentPage: 'workspace',
    activeTab: 'overview',
    selectedWidgetId: 'w-revenue-model',
    widgets: [
      {
        id: 'w-revenue-model',
        type: 'revenue-model',
        title: 'Q4 ARR Scenario Calculator',
        subtitle: 'Interactive unit-economics scratchpad',
        position: { order: 0, colSpan: 1 },
        properties: { accent: 'indigo', compact: false, pinned: true },
      },
    ],
    unsavedText: 'Draft operational memo',
    workflowStage: 'modeling',
    scrollPosition: 120,
    temporaryCalculations,
    calculationResults: computeCalculationResults(temporaryCalculations),
    incompleteActions: [
      {
        id: 'act-1',
        label: 'Verify failover',
        category: 'ops',
        completed: false,
        assignee: 'Maya R.',
      },
    ],
    uiPreferences: {
      telemetryRegionFilter: 'all',
    },
    ...overrides,
  }
}

describe('CloudSyncService (Phase 2)', () => {
  let testDb: StateSyncDatabase
  let persistence: PersistenceService

  beforeEach(async () => {
    testDb = new StateSyncDatabase(`StateSyncCloudTest_${crypto.randomUUID()}`)
    await testDb.open()
    persistence = new PersistenceService(testDb)
  })

  afterEach(async () => {
    testDb.close()
    await testDb.delete()
  })

  it('gracefully handles missing Supabase configuration', async () => {
    const sync = new CloudSyncService({
      supabaseClient: null,
      database: testDb,
      persistence,
    })

    expect(sync.isConfigured()).toBe(false)
    const init = await sync.initializeCloudWorkspace({
      userId: 'user-1',
      localWorkspaceId: 'ws_q4_launch',
      defaultWorkspaceName: 'Q4 Launch Command',
    })
    expect(init.ok).toBe(false)
    expect(init.error).toContain('not configured')
  })

  it('initializes workspace, registers device, and flags remote recovery without overwriting local state', async () => {
    const remoteState = createSampleState({
      workspaceName: 'Tablet Remote Edit',
      unsavedText: 'Edited on Tablet B',
    })
    const remoteHash = await computeStateHash(remoteState)

    const upsertMock = vi.fn().mockResolvedValue({ error: null })
    const mockClient = {
      rpc: vi.fn().mockResolvedValue({
        data: {
          id: 'cloud-ws-1',
          owner_id: 'user-1',
          name: 'Tablet Remote Edit',
          current_revision: 3,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        error: null,
      }),
      from: vi.fn((table: string) => {
        if (table === 'device_sessions') {
          return {
            upsert: upsertMock,
            select: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    {
                      id: 'ds-1',
                      user_id: 'user-1',
                      device_id: 'dev_tablet',
                      device_name: 'iOS · Safari',
                      browser_info: 'Safari on iOS',
                      last_synced_revision: 3,
                      last_seen_at: new Date().toISOString(),
                      created_at: new Date().toISOString(),
                    },
                  ],
                  error: null,
                }),
            }),
          }
        }
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: 'snap-remote-3',
                        workspace_id: 'cloud-ws-1',
                        user_id: 'user-1',
                        device_id: 'dev_tablet',
                        local_revision: 3,
                        server_revision: 3,
                        base_revision: 2,
                        schema_version: CURRENT_SCHEMA_VERSION,
                        state: remoteState,
                        state_hash: remoteHash,
                        reason: 'autosave',
                        created_at: new Date().toISOString(),
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        }
      }),
    } as unknown as SupabaseClient

    const sync = new CloudSyncService({
      supabaseClient: mockClient,
      database: testDb,
      persistence,
    })

    const init = await sync.initializeCloudWorkspace({
      userId: 'user-1',
      localWorkspaceId: 'ws_q4_launch',
      defaultWorkspaceName: 'Q4 Launch Command',
    })

    expect(init.ok).toBe(true)
    expect(upsertMock).toHaveBeenCalledTimes(1)
    expect(init.needsRemoteRecovery).toBe(true)
    expect(init.conflict).toBeNull()
    // Ensure local IndexedDB was NOT silently overwritten during initialization
    const localSnaps = await persistence.listValidSnapshots('ws_q4_launch')
    expect(localSnaps.snapshots).toHaveLength(0)
  })

  it('uploads pending queue in order, acknowledges after server confirmation, and never uploads another user data', async () => {
    // Save 1 snapshot for user-1 and 1 snapshot for user-2
    await persistence.saveSnapshot(
      createSampleState({ workspaceName: 'User 1 Edit' }),
      { reason: 'autosave', userId: 'user-1', baseRevision: 0 },
    )
    await persistence.saveSnapshot(
      createSampleState({ workspaceName: 'User 2 Private Edit' }),
      { reason: 'autosave', userId: 'user-2', baseRevision: 0 },
    )

    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        status: 'accepted',
        snapshot_id: 'cloud-snap-1',
        server_revision: 1,
        created_at: new Date().toISOString(),
      },
      error: null,
    })

    const mockClient = { rpc: rpcMock } as unknown as SupabaseClient
    const sync = new CloudSyncService({
      supabaseClient: mockClient,
      database: testDb,
      persistence,
      baseBackoffMs: 5,
    })

    const res = await sync.processUploadQueue({
      userId: 'user-1',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })

    expect(res.uploadedCount).toBe(1)
    expect(res.latestServerRevision).toBe(1)
    expect(rpcMock).toHaveBeenCalledTimes(1)

    const queue = await persistence.getPendingSyncQueue('ws_q4_launch')
    const user1Item = queue.find((i) => i.userId === 'user-1')
    const user2Item = queue.find((i) => i.userId === 'user-2')
    expect(user1Item?.status).toBe('processed')
    expect(user1Item?.serverRevision).toBe(1)
    // User 2's local data remains untouched and pending locally
    expect(user2Item?.status).toBe('pending')
  })

  it('prevents duplicate concurrent sync jobs and retries transient network errors', async () => {
    await persistence.saveSnapshot(
      createSampleState({ unsavedText: 'Retry test' }),
      { reason: 'autosave', userId: 'user-1', baseRevision: 0 },
    )

    let calls = 0
    const rpcMock = vi.fn().mockImplementation(async () => {
      calls += 1
      await new Promise((r) => setTimeout(r, 15))
      if (calls === 1) {
        return { data: null, error: { message: 'Failed to fetch (network)' } }
      }
      return {
        data: {
          status: 'accepted',
          snapshot_id: 'cloud-snap-1',
          server_revision: 1,
          created_at: new Date().toISOString(),
        },
        error: null,
      }
    })

    const sync = new CloudSyncService({
      supabaseClient: { rpc: rpcMock } as unknown as SupabaseClient,
      database: testDb,
      persistence,
      maxRetries: 2,
      baseBackoffMs: 5,
    })

    const [first, concurrent] = await Promise.all([
      sync.processUploadQueue({
        userId: 'user-1',
        localWorkspaceId: 'ws_q4_launch',
        cloudWorkspaceId: 'cloud-ws-1',
      }),
      sync.processUploadQueue({
        userId: 'user-1',
        localWorkspaceId: 'ws_q4_launch',
        cloudWorkspaceId: 'cloud-ws-1',
      }),
    ])

    expect(concurrent.skippedConcurrent).toBe(true)
    expect(first.uploadedCount).toBe(1)
    expect(calls).toBe(2)
  })

  it('preserves queue when offline and pauses sync on authentication expiration', async () => {
    await persistence.saveSnapshot(
      createSampleState({ unsavedText: 'Offline draft' }),
      { reason: 'offline', userId: 'user-1', baseRevision: 0 },
    )

    const offlineSync = new CloudSyncService({
      supabaseClient: { rpc: vi.fn() } as unknown as SupabaseClient,
      database: testDb,
      persistence,
      isOnlineFn: () => false,
    })

    const offlineRes = await offlineSync.processUploadQueue({
      userId: 'user-1',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })
    expect(offlineRes.skippedOffline).toBe(true)
    expect(offlineRes.pendingCount).toBe(1)

    // Now online, but server reports JWT expired
    const expiredSync = new CloudSyncService({
      supabaseClient: {
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'JWT expired', status: 401 },
        }),
      } as unknown as SupabaseClient,
      database: testDb,
      persistence,
      isOnlineFn: () => true,
    })

    const expiredRes = await expiredSync.processUploadQueue({
      userId: 'user-1',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })
    expect(expiredRes.authExpired).toBe(true)
    // Queue item stays pending so it uploads once user re-authenticates
    expect(expiredRes.pendingCount).toBe(1)
  })

  it('detects revision conflicts without overwriting remote or local snapshots', async () => {
    await persistence.saveSnapshot(
      createSampleState({ workspaceName: 'Conflicting Local' }),
      { reason: 'autosave', userId: 'user-1', baseRevision: 1 },
    )

    const sync = new CloudSyncService({
      supabaseClient: {
        rpc: vi.fn().mockResolvedValue({
          data: {
            status: 'conflict',
            server_revision: 4,
            base_revision: 1,
            message: 'Remote workspace advanced to rev #4',
          },
          error: null,
        }),
      } as unknown as SupabaseClient,
      database: testDb,
      persistence,
    })

    const res = await sync.processUploadQueue({
      userId: 'user-1',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })

    expect(res.conflict).not.toBeNull()
    expect(res.conflict?.serverRevision).toBe(4)
    expect(res.uploadedCount).toBe(0)

    const queue = await persistence.getPendingSyncQueue('ws_q4_launch')
    expect(queue[0].status).toBe('conflict')
  })

  it('downloads and validates remote snapshots, and rejects invalid or hash-mismatched remote snapshots', async () => {
    const validRemoteState = createSampleState({
      workspaceName: 'Verified Cloud State',
      unsavedText: 'Restored from Laptop A',
    })
    const validHash = await computeStateHash(validRemoteState)

    // 1. Reject tampered state_hash
    const tamperedClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () =>
                Promise.resolve({
                  data: [
                    {
                      id: 'bad-snap',
                      workspace_id: 'cloud-ws-1',
                      user_id: 'user-1',
                      device_id: 'dev_laptop',
                      local_revision: 2,
                      server_revision: 2,
                      base_revision: 1,
                      schema_version: CURRENT_SCHEMA_VERSION,
                      state: validRemoteState,
                      state_hash: 'sha256_tampered_hash',
                      reason: 'autosave',
                      created_at: new Date().toISOString(),
                    },
                  ],
                  error: null,
                }),
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient

    const badSync = new CloudSyncService({
      supabaseClient: tamperedClient,
      database: testDb,
      persistence,
    })
    const badRes = await badSync.downloadLatestRemoteSnapshot({
      userId: 'user-1',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })
    expect(badRes.ok).toBe(false)
    expect(badRes.error).toContain('integrity check failed')

    // 2. Accept valid remote snapshot with matching hash
    const validClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () =>
                Promise.resolve({
                  data: [
                    {
                      id: 'good-snap',
                      workspace_id: 'cloud-ws-1',
                      user_id: 'user-1',
                      device_id: 'dev_laptop',
                      local_revision: 2,
                      server_revision: 2,
                      base_revision: 1,
                      schema_version: CURRENT_SCHEMA_VERSION,
                      state: validRemoteState,
                      state_hash: validHash,
                      reason: 'autosave',
                      created_at: new Date().toISOString(),
                    },
                  ],
                  error: null,
                }),
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient

    const goodSync = new CloudSyncService({
      supabaseClient: validClient,
      database: testDb,
      persistence,
    })
    const goodRes = await goodSync.downloadLatestRemoteSnapshot({
      userId: 'user-1',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })
    expect(goodRes.ok).toBe(true)
    expect(goodRes.serverRevision).toBe(2)
    expect(goodRes.snapshot?.state.workspaceName).toBe('Verified Cloud State')
    expect(goodRes.snapshot?.source).toBe('remote')
  })

  it('handles Realtime notifications from other devices while ignoring own device', () => {
    let capturedHandler: ((payload: { new: unknown }) => void) | null = null
    const removeChannel = vi.fn()

    const mockClient = {
      channel: () => ({
        on: (
          _event: string,
          _filter: unknown,
          cb: (payload: { new: unknown }) => void,
        ) => {
          capturedHandler = cb
          return {
            subscribe: () => ({ id: 'mock-channel' }),
          }
        },
      }),
      removeChannel,
    } as unknown as SupabaseClient

    const sync = new CloudSyncService({
      supabaseClient: mockClient,
      database: testDb,
      persistence,
    })

    const onRemoteUpdate = vi.fn()
    const unsub = sync.subscribeToWorkspaceUpdates({
      cloudWorkspaceId: 'cloud-ws-1',
      currentDeviceId: 'dev_laptop_a',
      onRemoteUpdate,
    })

    // Own device event should be ignored
    capturedHandler!({
      new: { server_revision: 5, device_id: 'dev_laptop_a', reason: 'autosave' },
    })
    expect(onRemoteUpdate).not.toHaveBeenCalled()

    // Another device event should fire notification without touching local state
    capturedHandler!({
      new: { server_revision: 6, device_id: 'dev_tablet_b', reason: 'autosave' },
    })
    expect(onRemoteUpdate).toHaveBeenCalledTimes(1)
    expect(onRemoteUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        serverRevision: 6,
        deviceId: 'dev_tablet_b',
      }),
    )

    unsub()
    expect(removeChannel).toHaveBeenCalledTimes(1)
  })
})
