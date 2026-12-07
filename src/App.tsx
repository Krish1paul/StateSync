import { AppShell } from '@/components/layout/AppShell'
import { WorkspaceView } from '@/components/workspace/WorkspaceView'
import { SyncCenterView } from '@/features/sync/SyncCenterView'
import { RecoveryCenterView } from '@/features/recovery/RecoveryCenterView'
import { ConflictManagerView } from '@/features/conflicts/ConflictManagerView'
import { DeviceManagerView } from '@/features/devices/DeviceManagerView'
import { SettingsView } from '@/features/settings/SettingsView'
import { useCloudSyncEngine } from '@/hooks/useCloudSyncEngine'
import { usePersistenceEngine } from '@/hooks/usePersistenceEngine'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

export function App() {
  const currentPage = useWorkspaceStore((s) => s.currentPage)
  const { saveNow, restoreSnapshot, dismissRecovery, refreshHistory } =
    usePersistenceEngine()
  const {
    syncNow,
    downloadLatest,
    retryFailed,
    refreshDevices,
    commitActiveMerge,
  } = useCloudSyncEngine({
    onRestoreSnapshot: restoreSnapshot,
    onRefreshLocalHistory: refreshHistory,
  })

  const renderSection = () => {
    switch (currentPage) {
      case 'workspace':
        return <WorkspaceView />
      case 'sync':
        return (
          <SyncCenterView
            onSaveNow={saveNow}
            onSyncNow={syncNow}
            onDownloadLatest={downloadLatest}
            onRetryFailed={retryFailed}
          />
        )
      case 'recovery':
        return (
          <RecoveryCenterView
            onRestoreSnapshot={restoreSnapshot}
            onSaveNow={saveNow}
          />
        )
      case 'conflicts':
        return <ConflictManagerView onCommitMerge={commitActiveMerge} />
      case 'devices':
        return <DeviceManagerView onRefreshDevices={refreshDevices} />
      case 'settings':
        return <SettingsView />
    }
  }

  return (
    <AppShell
      onSaveNow={saveNow}
      onRestoreSnapshot={restoreSnapshot}
      onDismissRecovery={dismissRecovery}
      onDownloadLatest={downloadLatest}
    >
      {renderSection()}
    </AppShell>
  )
}

export default App
