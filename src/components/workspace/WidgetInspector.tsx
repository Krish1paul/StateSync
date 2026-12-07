import { Sliders, Code2, RotateCcw } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import type { WidgetProperties } from '@/types/state'

const ACCENTS: { id: WidgetProperties['accent']; swatch: string }[] = [
  { id: 'indigo', swatch: 'bg-indigo-600' },
  { id: 'sky', swatch: 'bg-sky-500' },
  { id: 'emerald', swatch: 'bg-emerald-600' },
  { id: 'amber', swatch: 'bg-amber-500' },
]

export function WidgetInspector() {
  const widgets = useWorkspaceStore((s) => s.widgets)
  const selectedWidgetId = useWorkspaceStore((s) => s.selectedWidgetId)
  const updateWidgetProperties = useWorkspaceStore(
    (s) => s.updateWidgetProperties,
  )
  const updateWidgetTitle = useWorkspaceStore((s) => s.updateWidgetTitle)
  const toggleWidgetSpan = useWorkspaceStore((s) => s.toggleWidgetSpan)
  const resetWorkspaceState = useWorkspaceStore((s) => s.resetWorkspaceState)

  const lastSavedRevision = useWorkspaceStore((s) => s.lastSavedRevision)
  const activeTab = useWorkspaceStore((s) => s.activeTab)
  const workflowStage = useWorkspaceStore((s) => s.workflowStage)
  const scrollPosition = useWorkspaceStore((s) => s.scrollPosition)
  const unsavedText = useWorkspaceStore((s) => s.unsavedText)
  const openActions = useWorkspaceStore(
    (s) => s.incompleteActions.filter((a) => !a.completed).length,
  )

  const selectedWidget = widgets.find((w) => w.id === selectedWidgetId) ?? null

  return (
    <aside className="space-y-4">
      {/* Widget Property Inspector */}
      <Card>
        <CardHeader className="border-b border-slate-100 pb-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-indigo-600" />
              <CardTitle>Widget Inspector</CardTitle>
            </div>
            {selectedWidget && (
              <span className="font-mono text-[11px] text-slate-400">
                #{selectedWidget.position.order + 1}
              </span>
            )}
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {selectedWidget ? (
            <div className="space-y-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600">
                  Widget Title
                </span>
                <Input
                  value={selectedWidget.title}
                  onChange={(e) =>
                    updateWidgetTitle(selectedWidget.id, e.target.value)
                  }
                  className="h-8 text-xs"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600">
                  Accent Indicator
                </span>
                <div className="flex items-center gap-2">
                  {ACCENTS.map((accent) => (
                    <button
                      key={accent.id}
                      type="button"
                      onClick={() =>
                        updateWidgetProperties(selectedWidget.id, {
                          accent: accent.id,
                        })
                      }
                      aria-label={`Set ${accent.id} accent`}
                      className={cn(
                        'h-6 w-6 rounded-full transition-transform cursor-pointer',
                        accent.swatch,
                        selectedWidget.properties.accent === accent.id
                          ? 'ring-2 ring-slate-900 ring-offset-2 ring-offset-white scale-105'
                          : 'opacity-55 hover:opacity-100',
                      )}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="text-xs font-medium text-slate-800">
                    Full-Width Span
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Occupy 2 grid columns
                  </div>
                </div>
                <Switch
                  checked={selectedWidget.position.colSpan === 2}
                  onCheckedChange={() => toggleWidgetSpan(selectedWidget.id)}
                  aria-label="Toggle full-width span"
                />
              </div>

              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="text-xs font-medium text-slate-800">
                    Compact Density
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Condense widget padding
                  </div>
                </div>
                <Switch
                  checked={selectedWidget.properties.compact}
                  onCheckedChange={(compact) =>
                    updateWidgetProperties(selectedWidget.id, { compact })
                  }
                  aria-label="Toggle compact density"
                />
              </div>

              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="text-xs font-medium text-slate-800">
                    Pin Widget
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Highlight priority module
                  </div>
                </div>
                <Switch
                  checked={selectedWidget.properties.pinned}
                  onCheckedChange={(pinned) =>
                    updateWidgetProperties(selectedWidget.id, { pinned })
                  }
                  aria-label="Toggle pin widget"
                />
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Select any widget on the canvas to inspect and modify its
              persisted properties.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Live Operational State Capture Inspector */}
      <Card>
        <CardHeader className="border-b border-slate-100 pb-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-slate-500" />
              <CardTitle>Captured State</CardTitle>
            </div>
            <span className="font-mono text-[10px] font-semibold text-emerald-700">
              LIVE
            </span>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-3">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-3 font-mono text-[11px] space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">localRevision</span>
              <span className="font-medium text-indigo-700">
                #{lastSavedRevision}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">activeTab</span>
              <span className="text-slate-800">{activeTab}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">workflowStage</span>
              <span className="text-slate-800">{workflowStage}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">selectedWidget</span>
              <span className="text-slate-800 truncate max-w-[130px]">
                {selectedWidgetId ?? 'none'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">scrollY</span>
              <span className="text-slate-800">{scrollPosition}px</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">draftChars</span>
              <span className="text-slate-800">{unsavedText.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">openActions</span>
              <span className="text-slate-800">{openActions}</span>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={resetWorkspaceState}
            className="w-full text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Sample Values
          </Button>
        </CardContent>
      </Card>
    </aside>
  )
}
