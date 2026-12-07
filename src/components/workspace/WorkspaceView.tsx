import { Layers, CheckCircle2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { WidgetCard } from '@/components/workspace/WidgetCard'
import { WidgetInspector } from '@/components/workspace/WidgetInspector'
import { RevenueModelWidget } from '@/components/workspace/RevenueModelWidget'
import { ReleaseWorkflowWidget } from '@/components/workspace/ReleaseWorkflowWidget'
import { DraftMemoWidget } from '@/components/workspace/DraftMemoWidget'
import { DeploymentMetricsWidget } from '@/components/workspace/DeploymentMetricsWidget'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import type { WorkspaceTab, WorkspaceWidget } from '@/types/state'

function renderWidgetBody(widget: WorkspaceWidget) {
  switch (widget.type) {
    case 'revenue-model':
      return <RevenueModelWidget compact={widget.properties.compact} />
    case 'release-workflow':
      return <ReleaseWorkflowWidget compact={widget.properties.compact} />
    case 'draft-memo':
      return <DraftMemoWidget compact={widget.properties.compact} />
    case 'deployment-metrics':
      return <DeploymentMetricsWidget compact={widget.properties.compact} />
  }
}

function matchesTab(widget: WorkspaceWidget, tab: WorkspaceTab): boolean {
  if (tab === 'overview') return true
  if (tab === 'calculations') return widget.type === 'revenue-model'
  if (tab === 'notes') return widget.type === 'draft-memo'
  if (tab === 'activity') {
    return (
      widget.type === 'release-workflow' ||
      widget.type === 'deployment-metrics'
    )
  }
  return true
}

export function WorkspaceView() {
  const workspaceName = useWorkspaceStore((s) => s.workspaceName)
  const setWorkspaceName = useWorkspaceStore((s) => s.setWorkspaceName)
  const activeTab = useWorkspaceStore((s) => s.activeTab)
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab)
  const widgets = useWorkspaceStore((s) => s.widgets)
  const selectedWidgetId = useWorkspaceStore((s) => s.selectedWidgetId)
  const selectWidget = useWorkspaceStore((s) => s.selectWidget)
  const moveWidget = useWorkspaceStore((s) => s.moveWidget)
  const toggleWidgetSpan = useWorkspaceStore((s) => s.toggleWidgetSpan)

  const orderedWidgets = [...widgets]
    .sort((a, b) => a.position.order - b.position.order)
    .filter((w) => matchesTab(w, activeTab))

  return (
    <div className="space-y-6">
      {/* Workspace context bar */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 text-indigo-600">
            <Layers className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 max-w-sm">
            <label className="sr-only" htmlFor="workspace-name-input">
              Workspace Name
            </label>
            <Input
              id="workspace-name-input"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              className="h-8 border-transparent bg-transparent px-2 text-sm font-semibold text-slate-900 hover:border-slate-200 focus-visible:border-indigo-500 focus-visible:bg-white"
            />
          </div>
          <Badge variant="success" className="hidden md:inline-flex shrink-0">
            <CheckCircle2 className="h-3 w-3" />
            Autosave Active
          </Badge>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as WorkspaceTab)}
        >
          <TabsList className="w-full sm:w-auto overflow-x-auto">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="calculations">Calculations</TabsTrigger>
            <TabsTrigger value="notes">Notes</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Main 2-region grid: Interactive widgets + Inspector */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <div className="xl:col-span-8 2xl:col-span-9">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {orderedWidgets.map((widget, idx) => (
              <WidgetCard
                key={widget.id}
                widget={widget}
                isSelected={selectedWidgetId === widget.id}
                isFirst={idx === 0}
                isLast={idx === orderedWidgets.length - 1}
                onSelect={() => selectWidget(widget.id)}
                onMoveUp={() => moveWidget(widget.id, 'up')}
                onMoveDown={() => moveWidget(widget.id, 'down')}
                onToggleSpan={() => toggleWidgetSpan(widget.id)}
              >
                {renderWidgetBody(widget)}
              </WidgetCard>
            ))}
          </div>
        </div>

        <div className="xl:col-span-4 2xl:col-span-3 xl:sticky xl:top-22">
          <WidgetInspector />
        </div>
      </div>
    </div>
  )
}
