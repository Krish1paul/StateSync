import 'fake-indexeddb/auto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StateSyncDatabase } from '@/lib/db'
import { computeStateHash } from '@/lib/stateHash'
import { CloudSyncService } from '@/services/cloudSyncService'
import { ConflictResolutionService } from '@/services/conflictResolutionService'
import { threeWayMerge } from '@/services/mergeEngine'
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
        title: 'Q4 ARR Calculator',
        subtitle: 'Unit economics',
        position: { order: 0, colSpan: 1 },
        properties: { accent: 'indigo', compact: false, pinned: true },
      },
    ],
    unsavedText: 'Base memo',
    workflowStage: 'modeling',
    scrollPosition: 0,
    temporaryCalculations,
    calculationResults: computeCalculationResults(temporaryCalculations),
    incompleteActions: [
      {
        id: 'act-1',
        label: 'Verify failover',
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

describe('ConflictResolutionService — Safe Merge Commit (Phase 3)', () => {
  let testDb: StateSyncDatabase
  let persistence: PersistenceService

  beforeEach(async () => {
    testDb = new StateSyncDatabase(`StateSyncMergeTest_${crypto.randomUUID()}`)
    await testDb.open()
    persistence = new PersistenceService(testDb)
  })

  afterEach(async () => {
    testDb.close()
    await testDb.delete()
  })

  it('commits a validated merge, uploads via RPC, and preserves all original snapshots', async () => {
    const base = createSampleState({ workspaceName: 'Base Title' })
    const local = createSampleState({ workspaceName: 'Local Title' })
    const remote = createSampleState({ workspaceName: 'Remote Title' })

    // Seed original local snapshot rev #1
    await persistence.saveSnapshot(base, {
      reason: 'autosave',
      userId: 'user-1',
      baseRevision: 1,
    })

    const merge = threeWayMerge({
      workspaceId: 'ws_q4_launch',
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 2,
      localDeviceId: 'dev_a',
      remoteDeviceId: 'dev_b',
    })

    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        status: 'accepted',
        snapshot_id: 'cloud-snap-3',
        server_revision: 3,
        created_at: new Date().toISOString(),
      },
      error: null,
    })

    const cloudSync = new CloudSyncService({
      supabaseClient: { rpc: rpcMock } as unknown as SupabaseClient,
      database: testDb,
      persistence,
    })

    const resolver = new ConflictResolutionService({
      database: testDb,
      persistence,
      cloudSync,
    })

    const titleConflict = merge.conflicts[0]
    const outcome = await resolver.commitMergedResolution({
      mergeResult: merge,
      resolutions: {
        [titleConflict.id]: {
          status: 'custom',
          customValue: 'Merged Final Title',
        },
      },
      userId: 'user-1',
      cloudWorkspaceId: 'cloud-ws-1',
    })

    expect(outcome.status).toBe('committed_cloud')
    expect(outcome.serverRevision).toBe(3)
    expect(outcome.savedSnapshot?.state.workspaceName).toBe('Merged Final Title')
    expect(rpcMock).toHaveBeenCalledTimes(1)

    // Verify original snapshot history was preserved (rev #1 + new merged rev #2)
    const history = await persistence.listValidSnapshots('ws_q4_launch')
    expect(history.snapshots).toHaveLength(2)
    expect(history.snapshots[0].state.workspaceName).toBe('Merged Final Title')
    expect(history.snapshots[1].state.workspaceName).toBe('Base Title')
  })

  it('rejects stale server revision during merge commit and re-compares against newer remote snapshot', async () => {
    const base = createSampleState({ workspaceName: 'Base' })
    const local = createSampleState({ workspaceName: 'Local Edit' })
    const remoteRev2 = createSampleState({ workspaceName: 'Remote Rev 2' })
    const newerRemoteRev3 = createSampleState({
      workspaceName: 'Remote Rev 3 (Newer)',
      unsavedText: 'Updated while user was merging',
    })
    const newerHash = await computeStateHash(newerRemoteRev3)

    const merge = threeWayMerge({
      workspaceId: 'ws_q4_launch',
      baseState: base,
      localState: local,
      remoteState: remoteRev2,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 2,
      localDeviceId: 'dev_a',
      remoteDeviceId: 'dev_b',
    })

    const mockClient = {
      rpc: vi.fn().mockResolvedValue({
        data: {
          status: 'conflict',
          server_revision: 3,
          base_revision: 2,
          message: 'Server advanced to rev #3',
        },
        error: null,
      }),
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () =>
                Promise.resolve({
                  data: [
                    {
                      id: 'cloud-snap-3',
                      workspace_id: 'cloud-ws-1',
                      user_id: 'user-1',
                      device_id: 'dev_c',
                      local_revision: 3,
                      server_revision: 3,
                      base_revision: 2,
                      schema_version: CURRENT_SCHEMA_VERSION,
                      state: newerRemoteRev3,
                      state_hash: newerHash,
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

    const outcome = await resolver.commitMergedResolution({
      mergeResult: merge,
      resolutions: {
        [merge.conflicts[0].id]: { status: 'keep_local' },
      },
      userId: 'user-1',
      cloudWorkspaceId: 'cloud-ws-1',
    })

    expect(outcome.status).toBe('stale_remote')
    expect(outcome.serverRevision).toBe(3)
    expect(outcome.updatedMerge).toBeDefined()
    expect(outcome.updatedMerge?.remoteRevision).toBe(3)
    expect(outcome.updatedMerge?.remoteState.workspaceName).toBe(
      'Remote Rev 3 (Newer)',
    )
    // User's resolved local choice was preserved in IndexedDB, never discarded
    expect(outcome.savedSnapshot?.state.workspaceName).toBe('Local Edit')
  })

  it('preserves merged snapshot locally when cloud upload fails due to network error', async () => {
    const base = createSampleState({ workspaceName: 'Base' })
    const local = createSampleState({ workspaceName: 'Local Choice' })
    const remote = createSampleState({ workspaceName: 'Remote Choice' })

    const merge = threeWayMerge({
      workspaceId: 'ws_q4_launch',
      baseState: base,
      localState: local,
      remoteState: remote,
      baseRevision: 1,
      localRevision: 2,
      remoteRevision: 2,
      localDeviceId: 'dev_a',
      remoteDeviceId: 'dev_b',
    })

    const cloudSync = new CloudSyncService({
      supabaseClient: {
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'Failed to fetch (network down)' },
        }),
      } as unknown as SupabaseClient,
      database: testDb,
      persistence,
      maxRetries: 1,
      baseBackoffMs: 5,
    })

    const resolver = new ConflictResolutionService({
      database: testDb,
      persistence,
      cloudSync,
    })

    const outcome = await resolver.commitMergedResolution({
      mergeResult: merge,
      resolutions: {
        [merge.conflicts[0].id]: { status: 'keep_local' },
      },
      userId: 'user-1',
      cloudWorkspaceId: 'cloud-ws-1',
    })

    expect(outcome.status).toBe('upload_failed_saved_locally')
    expect(outcome.savedSnapshot?.state.workspaceName).toBe('Local Choice')

    const history = await persistence.listValidSnapshots('ws_q4_launch')
    expect(history.snapshots).toHaveLength(1)
  })
})
