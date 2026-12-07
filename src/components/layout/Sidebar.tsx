import {
  LayoutDashboard,
  RefreshCw,
  History,
  GitCompareArrows,
  Laptop,
  Settings,
  Layers,
  X,
  FlaskConical,
  HelpCircle,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/useAuthStore'
import { useCloudSyncStore } from '@/store/useCloudSyncStore'
import { useDemoStore } from '@/store/useDemoStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import type { AppSection, LocalDeviceIdentity } from '@/types/state'

interface NavItem {
  id: AppSection
  label: string
  description: string
  icon: React.ComponentType<{ className?: string }>
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    description: 'Operational canvas',
    icon: LayoutDashboard,
  },
  {
    id: 'sync',
    label: 'Sync Center',
    description: 'Local & cloud status',
    icon: RefreshCw,
  },
  {
    id: 'recovery',
    label: 'Recovery Center',
    description: 'Snapshot timeline',
    icon: History,
  },
  {
    id: 'conflicts',
    label: 'Conflict Manager',
    description: 'Three-way merge',
    icon: GitCompareArrows,
  },
  {
    id: 'devices',
    label: 'Device Manager',
    description: 'Endpoints & sessions',
    icon: Laptop,
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Engine & environment',
    icon: Settings,
  },
]

interface SidebarProps {
  device: LocalDeviceIdentity
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function Sidebar({ device, mobileOpen, onCloseMobile }: SidebarProps) {
  const currentPage = useWorkspaceStore((s) => s.currentPage)
  const setCurrentPage = useWorkspaceStore((s) => s.setCurrentPage)
  const workspaceName = useWorkspaceStore((s) => s.workspaceName)
  const lastSavedRevision = useWorkspaceStore((s) => s.lastSavedRevision)
  const pendingQueueCount = useWorkspaceStore((s) => s.pendingQueueCount)
  const incompleteCount = useWorkspaceStore(
    (s) => s.incompleteActions.filter((a) => !a.completed).length,
  )

  const activeMerge = useCloudSyncStore((s) => s.activeMerge)
  const conflict = useCloudSyncStore((s) => s.conflict)
  const authStatus = useAuthStore((s) => s.status)
  const demoModeActive = useDemoStore((s) => s.demoModeActive)
  const setDemoModeActive = useDemoStore((s) => s.setDemoModeActive)
  const openOnboarding = useDemoStore((s) => s.openOnboarding)

  const conflictCount = activeMerge?.conflicts.length ?? (conflict ? 1 : 0)

  const handleSelect = (id: AppSection) => {
    setCurrentPage(id)
    onCloseMobile()
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#F3F5F8] border-r border-slate-200/90">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200/80 bg-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-900 leading-none">
              StateSync
            </div>
            <div className="mt-1 text-[11px] text-slate-500 leading-none">
              Continuity Engine
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Active workspace card */}
      <div className="px-3.5 pt-4 pb-2">
        <div className="rounded-lg border border-slate-200/90 bg-white p-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Active Workspace
            </span>
            <span className="font-mono text-[10px] font-medium text-indigo-600">
              {lastSavedRevision > 0 ? `rev #${lastSavedRevision}` : 'unsaved'}
            </span>
          </div>
          <div className="mt-1 truncate text-xs font-semibold text-slate-900">
            {workspaceName}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>{incompleteCount} open actions</span>
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Capturing
            </span>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav
        className="flex-1 space-y-1 overflow-y-auto px-3 py-3"
        aria-label="Primary navigation"
      >
        <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Platform
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = currentPage === item.id

          let pillText: string | null = null
          let pillTone = 'bg-slate-200/80 text-slate-700'

          if (item.id === 'conflicts' && conflictCount > 0) {
            pillText = String(conflictCount)
            pillTone = 'bg-red-100 text-red-700 font-semibold'
          } else if (item.id === 'sync' && pendingQueueCount > 0) {
            pillText = String(pendingQueueCount)
            pillTone = 'bg-amber-100 text-amber-800'
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40',
                active
                  ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/90'
                  : 'text-slate-600 hover:bg-white/70 hover:text-slate-900',
              )}
            >
              <Icon
                className={cn(
                  'h-4 w-4 shrink-0 transition-colors',
                  active
                    ? 'text-indigo-600'
                    : 'text-slate-400 group-hover:text-slate-700',
                )}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">
                    {item.label}
                  </span>
                  {pillText && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none',
                        pillTone,
                      )}
                    >
                      {pillText}
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] text-slate-500">
                  {item.description}
                </div>
              </div>
            </button>
          )
        })}
      </nav>

      {/* Quick utility links + Device identity footer */}
      <div className="border-t border-slate-200/80 p-3.5 space-y-2.5 bg-white/60">
        <div className="flex items-center gap-1.5">
          {authStatus !== 'authenticated' && (
            <button
              type="button"
              onClick={() => setDemoModeActive(!demoModeActive)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer',
                demoModeActive
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
              )}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {demoModeActive ? 'Demo On' : 'Demo Mode'}
            </button>
          )}
          <button
            type="button"
            onClick={openOnboarding}
            title="Open guided tour"
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Tour
          </button>
        </div>

        <div className="rounded-lg bg-white border border-slate-200/90 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-800 truncate">
              {device.deviceName}
            </span>
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
              title="Current active browser device"
            />
          </div>
          <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-slate-500">
            <span>{device.deviceId}</span>
            <span>This device</span>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarContent}
      </aside>

      {/* Tablet / Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  )
}
