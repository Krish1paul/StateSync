import 'fake-indexeddb/auto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StateSyncDatabase } from '@/lib/db'
import { computeStateHash } from '@/lib/stateHash'
import { CloudSyncService } from '@/services/cloudSyncService'
import { ConflictResolutionService } from '@/services/conflictResolutionService'
import { PersistenceService } from '@/services/persistenceService'
import {
  CURRENT_SCHEMA_VERSION,
  computeCalculationResults,
  type PersistedWorkspaceState,
} from '@/types/state'

function createWorkspaceState(
  overrides: Partial<PersistedWorkspaceState> = {},
): PersistedWorkspaceState {
  const temporaryCalculations = overrides.temporaryCalculations ?? {
    monthlyActiveUsers: 50000,
    conversionRatePct: 4.0,
    avgContractValueUsd: 150,
    churnRatePct: 2.0,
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
        title: 'Q4 ARR Calculator',
        subtitle: 'Unit economics',
        position: { order: 0, colSpan: 1 },
        properties: { accent: 'indigo', compact: false, pinned: true },
      },
      {
        id: 'w-release-workflow',
        type: 'release-workflow',
        title: 'v2.4 Rollout',
        subtitle: 'Pipeline',
        position: { order: 1, colSpan: 1 },
        properties: { accent: 'sky', compact: false, pinned: false },
      },
    ],
    unsavedText: 'Initial operational notes',
    workflowStage: 'modeling',
    scrollPosition: 80,
    temporaryCalculations,
    calculationResults: computeCalculationResults(temporaryCalculations),
    incompleteActions: [
      {
        id: 'act-1',
        label: 'Verify eu-central failover',
        category: 'ops',
        completed: false,
        assignee: 'Maya',
      },
    ],
    uiPreferences: {
      telemetryRegionFilter: 'all',
    },
    ...overrides,
  }
}

describe('StateSync End-to-End Integration (Phases 1 + 2 + 3)', () => {
  let testDb: StateSyncDatabase
  let persistence: PersistenceService

  beforeEach(async () => {
    testDb = new StateSyncDatabase(`StateSyncE2E_${crypto.randomUUID()}`)
    await testDb.open()
    persistence = new PersistenceService(testDb)
  })

  afterEach(async () => {
    testDb.close()
    await testDb.delete()
  })

  it('runs full pipeline: local edit -> IndexedDB persistence -> pending queue -> cloud RPC acknowledgement', async () => {
    const edited = createWorkspaceState({
      workspaceName: 'Q4 Launch — Live Edit',
      unsavedText: 'Updated pricing assumptions before sync',
    })

    const saved = await persistence.saveSnapshot(edited, {
      reason: 'autosave',
      userId: 'user-a',
      baseRevision: 0,
      deviceId: 'dev_laptop_a',
    })
    expect(saved.saved).toBe(true)
    expect(saved.pendingQueueCount).toBe(1)

    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        status: 'accepted',
        snapshot_id: 'cloud-1',
        server_revision: 1,
        created_at: new Date().toISOString(),
      },
      error: null,
    })

    const cloudSync = new CloudSyncService({
      supabaseClient: { rpc: rpcMock } as unknown as SupabaseClient,
      database: testDb,
      persistence,
    })

    const upload = await cloudSync.processUploadQueue({
      userId: 'user-a',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })

    expect(upload.uploadedCount).toBe(1)
    expect(upload.latestServerRevision).toBe(1)
    expect(upload.pendingCount).toBe(0)

    const meta = await cloudSync.getSyncMetadata('user-a', 'ws_q4_launch')
    expect(meta?.lastSyncedServerRevision).toBe(1)
    expect(meta?.lastSyncedLocalRevision).toBe(1)
  })

  it('recovers a stranded processing queue item after page refresh mid-upload', async () => {
    const saved = await persistence.saveSnapshot(
      createWorkspaceState({ workspaceName: 'Mid-Upload Refresh Edit' }),
      { reason: 'autosave', userId: 'user-a', baseRevision: 0 },
    )
    expect(saved.saved).toBe(true)

    // Simulate browser crash/refresh while item was marked 'processing'
    const queue = await persistence.getPendingSyncQueue('ws_q4_launch')
    await testDb.pendingSyncQueue.update(queue[0].id, { status: 'processing' })

    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        status: 'duplicate_acknowledged',
        snapshot_id: 'cloud-1',
        server_revision: 1,
        current_workspace_revision: 1,
        created_at: new Date().toISOString(),
      },
      error: null,
    })

    const cloudSync = new CloudSyncService({
      supabaseClient: { rpc: rpcMock } as unknown as SupabaseClient,
      database: testDb,
      persistence,
    })

    const res = await cloudSync.processUploadQueue({
      userId: 'user-a',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })

    expect(res.uploadedCount).toBe(1)
    expect(rpcMock).toHaveBeenCalledTimes(1)

    const after = await persistence.getPendingSyncQueue('ws_q4_launch')
    expect(after[0].status).toBe('processed')
  })

  it('deduplicates repeated Realtime notifications for the same server revision', () => {
    let handler: ((payload: { new: unknown }) => void) | null = null
    const mockClient = {
      channel: () => ({
        on: (
          _ev: string,
          _filter: unknown,
          cb: (payload: { new: unknown }) => void,
        ) => {
          handler = cb
          return { subscribe: () => ({ id: 'chan-1' }) }
        },
      }),
      removeChannel: vi.fn(),
    } as unknown as SupabaseClient

    const cloudSync = new CloudSyncService({
      supabaseClient: mockClient,
      database: testDb,
      persistence,
    })

    const onRemoteUpdate = vi.fn()
    const unsub = cloudSync.subscribeToWorkspaceUpdates({
      cloudWorkspaceId: 'cloud-ws-1',
      currentDeviceId: 'dev_laptop_a',
      onRemoteUpdate,
    })

    // Fire duplicate rev #5 notifications
    handler!({ new: { server_revision: 5, device_id: 'dev_tablet_b', reason: 'autosave' } })
    handler!({ new: { server_revision: 5, device_id: 'dev_tablet_b', reason: 'autosave' } })
    // Fire stale rev #4 notification
    handler!({ new: { server_revision: 4, device_id: 'dev_tablet_b', reason: 'autosave' } })
    // Fire newer rev #6 notification
    handler!({ new: { server_revision: 6, device_id: 'dev_tablet_b', reason: 'autosave' } })

    expect(onRemoteUpdate).toHaveBeenCalledTimes(2)
    expect(onRemoteUpdate).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ serverRevision: 5 }),
    )
    expect(onRemoteUpdate).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ serverRevision: 6 }),
    )

    unsub()
  })

  it('executes full concurrent conflict workflow: conflict detection -> auto-merge + manual resolution -> commit & upload', async () => {
    const baseState = createWorkspaceState({
      workspaceName: 'Shared Base',
      workflowStage: 'modeling',
    })
    await persistence.saveSnapshot(baseState, {
      reason: 'autosave',
      userId: 'user-a',
      baseRevision: 1,
      deviceId: 'dev_laptop_a',
    })

    // Laptop A edits title + workflowStage offline
    const laptopState = createWorkspaceState({
      workspaceName: 'Laptop A Title',
      workflowStage: 'review',
    })
    await persistence.saveSnapshot(laptopState, {
      reason: 'offline',
      userId: 'user-a',
      baseRevision: 1,
      deviceId: 'dev_laptop_a',
    })

    // Tablet B edits title differently + changes calculator MAU
    const tabletCalc = {
      monthlyActiveUsers: 80000,
      conversionRatePct: 4.0,
      avgContractValueUsd: 150,
      churnRatePct: 2.0,
    }
    const tabletState = createWorkspaceState({
      workspaceName: 'Tablet B Title',
      temporaryCalculations: tabletCalc,
      calculationResults: computeCalculationResults(tabletCalc),
    })
    const tabletHash = await computeStateHash(tabletState)

    // First upload attempt detects server conflict at rev #2; second upload (merged) succeeds at rev #3
    let rpcCallCount = 0
    const mockClient = {
      rpc: vi.fn().mockImplementation(async () => {
        rpcCallCount += 1
        if (rpcCallCount === 1) {
          return {
            data: {
              status: 'conflict',
              server_revision: 2,
              base_revision: 1,
              message: 'Remote workspace advanced to rev #2',
            },
            error: null,
          }
        }
        return {
          data: {
            status: 'accepted',
            snapshot_id: 'cloud-snap-3',
            server_revision: 3,
            created_at: new Date().toISOString(),
          },
          error: null,
        }
      }),
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () =>
                Promise.resolve({
                  data: [
                    {
                      id: 'cloud-snap-2',
                      workspace_id: 'cloud-ws-1',
                      user_id: 'user-a',
                      device_id: 'dev_tablet_b',
                      local_revision: 2,
                      server_revision: 2,
                      base_revision: 1,
                      schema_version: CURRENT_SCHEMA_VERSION,
                      state: tabletState,
                      state_hash: tabletHash,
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

    const cloudSync = new CloudSyncService({
      supabaseClient: mockClient,
      database: testDb,
      persistence,
    })
    const resolver = new ConflictResolutionService({
      database: testDb,
      persistence,
      cloudSync,
    })

    // 1. Reconnect upload hits conflict
    const firstUpload = await cloudSync.processUploadQueue({
      userId: 'user-a',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })
    expect(firstUpload.conflict?.serverRevision).toBe(2)

    // 2. Download remote snapshot and compute three-way merge
    const remoteDl = await cloudSync.downloadLatestRemoteSnapshot({
      userId: 'user-a',
      localWorkspaceId: 'ws_q4_launch',
      cloudWorkspaceId: 'cloud-ws-1',
    })
    expect(remoteDl.ok).toBe(true)

    const merge = resolver.computeMerge({
      workspaceId: 'ws_q4_launch',
      baseState,
      localState: laptopState,
      remoteState: remoteDl.snapshot!.state,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 2,
      localDeviceId: 'dev_laptop_a',
      remoteDeviceId: 'dev_tablet_b',
    })

    // Independent changes (workflowStage + MAU) auto-merged; only workspaceName conflicts!
    expect(merge.conflicts).toHaveLength(1)
    expect(merge.conflicts[0].fieldPath).toBe('workspaceName')
    expect(merge.mergedState.workflowStage).toBe('review')
    expect(merge.mergedState.temporaryCalculations.monthlyActiveUsers).toBe(80000)

    // 3. User resolves title conflict and commits merged workspace
    const commit = await resolver.commitMergedResolution({
      mergeResult: merge,
      resolutions: {
        [merge.conflicts[0].id]: {
          status: 'custom',
          customValue: 'Unified Q4 Launch',
        },
      },
      userId: 'user-a',
      cloudWorkspaceId: 'cloud-ws-1',
    })

    expect(commit.status).toBe('committed_cloud')
    expect(commit.serverRevision).toBe(3)
    expect(commit.savedSnapshot?.state.workspaceName).toBe('Unified Q4 Launch')
    expect(commit.savedSnapshot?.state.workflowStage).toBe('review')
    expect(
      commit.savedSnapshot?.state.temporaryCalculations.monthlyActiveUsers,
    ).toBe(80000)
    // Derived calculator output recalculated accurately from merged inputs
    expect(commit.savedSnapshot?.state.calculationResults.paidAccounts).toBe(
      3200,
    )
  })
})
