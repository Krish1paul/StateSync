import { useEffect, useMemo, useRef, useState } from 'react'
import { AuthModal } from '@/components/auth/AuthModal'
import { DemoModeBar } from '@/components/demo/DemoModeBar'
import { Sidebar } from '@/components/layout/Sidebar'
import { StatusNoticeBar } from '@/components/layout/StatusNoticeBar'
import { TopNav } from '@/components/layout/TopNav'
import { OnboardingModal } from '@/components/onboarding/OnboardingModal'
import { RecoveryBanner } from '@/components/recovery/RecoveryBanner'
import { RemoteUpdateBanner } from '@/components/sync/RemoteUpdateBanner'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import type { SnapshotRecord } from '@/types/state'

interface AppShellProps {
  children: React.ReactNode
  onSaveNow: () => Promise<void>
  onRestoreSnapshot: (snapshot: SnapshotRecord) => Promise<void>
  onDismissRecovery: () => Promise<void>
  onDownloadLatest: () => Promise<void>
}

export function AppShell({
  children,
  onSaveNow,
  onRestoreSnapshot,
  onDismissRecovery,
  onDownloadLatest,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const setScrollPosition = useWorkspaceStore((s) => s.setScrollPosition)
  const pendingScrollRestore = useWorkspaceStore((s) => s.pendingScrollRestore)
  const clearPendingScrollRestore = useWorkspaceStore(
    (s) => s.clearPendingScrollRestore,
  )
  const device = useMemo(() => getOrCreateDeviceIdentity(), [])

  // Restore scroll position after a snapshot is restored
  useEffect(() => {
    if (pendingScrollRestore === null) return
    const el = mainRef.current
    if (!el) return

    const rafId = requestAnimationFrame(() => {
      el.scrollTo({ top: pendingScrollRestore, behavior: 'auto' })
      clearPendingScrollRestore()
    })

    return () => cancelAnimationFrame(rafId)
  }, [pendingScrollRestore, clearPendingScrollRestore])

  // Capture live scroll position of the workspace container
  useEffect(() => {
    const el = mainRef.current
    if (!el) return

    let rafId = 0
    const handleScroll = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        setScrollPosition(Math.round(el.scrollTop))
      })
    }

    el.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      cancelAnimationFrame(rafId)
      el.removeEventListener('scroll', handleScroll)
    }
  }, [setScrollPosition])

  return (
    <div className="flex h-full min-h-screen bg-[#F8F9FB] text-slate-900">
      <Sidebar
        device={device}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        <TopNav
          device={device}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onSaveNow={onSaveNow}
        />
        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-[1380px]">
            <DemoModeBar onSaveNow={onSaveNow} />
            <StatusNoticeBar />
            <RecoveryBanner
              onRestore={onRestoreSnapshot}
              onDismiss={onDismissRecovery}
            />
            <RemoteUpdateBanner onDownloadLatest={onDownloadLatest} />
            {children}
          </div>
        </main>
      </div>

      <AuthModal />
      <OnboardingModal />
    </div>
  )
}
