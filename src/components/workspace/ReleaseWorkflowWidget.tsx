import { useState } from 'react'
import { CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import type { IncompleteAction, WorkflowStage } from '@/types/state'

const STAGES: { id: WorkflowStage; label: string }[] = [
  { id: 'scoping', label: 'Scoping' },
  { id: 'modeling', label: 'Modeling' },
  { id: 'review', label: 'Review' },
  { id: 'ready-to-ship', label: 'Ready' },
]

interface ReleaseWorkflowWidgetProps {
  compact?: boolean
}

export function ReleaseWorkflowWidget({ compact }: ReleaseWorkflowWidgetProps) {
  const workflowStage = useWorkspaceStore((s) => s.workflowStage)
  const setWorkflowStage = useWorkspaceStore((s) => s.setWorkflowStage)
  const actions = useWorkspaceStore((s) => s.incompleteActions)
  const toggleAction = useWorkspaceStore((s) => s.toggleAction)
  const addAction = useWorkspaceStore((s) => s.addAction)
  const removeAction = useWorkspaceStore((s) => s.removeAction)

  const [draftLabel, setDraftLabel] = useState('')
  const [category, setCategory] =
    useState<IncompleteAction['category']>('review')

  const completedCount = actions.filter((a) => a.completed).length

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!draftLabel.trim()) return
    addAction(draftLabel, category)
    setDraftLabel('')
  }

  return (
    <div className="space-y-4">
      {/* Workflow Stage Selector */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600">
            Current Workflow Stage
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            {completedCount}/{actions.length} complete
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {STAGES.map((stage) => {
            const active = workflowStage === stage.id
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setWorkflowStage(stage.id)}
                aria-pressed={active}
                className={cn(
                  'rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/35',
                  active
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                )}
              >
                {stage.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Incomplete actions list */}
      {actions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
          No actions in the rollout checklist. Add one below to track progress.
        </div>
      ) : (
        <div className="space-y-1.5">
          {actions.map((action) => (
            <div
              key={action.id}
              className="group flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 transition-colors hover:border-slate-300 hover:bg-white"
            >
              <button
                type="button"
                onClick={() => toggleAction(action.id)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
              >
                {action.completed ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                )}
                <span
                  className={cn(
                    'truncate text-xs',
                    action.completed
                      ? 'text-slate-400 line-through'
                      : 'text-slate-800',
                  )}
                >
                  {action.label}
                </span>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                  {action.category}
                </Badge>
                <button
                  type="button"
                  onClick={() => removeAction(action.id)}
                  aria-label={`Remove ${action.label}`}
                  className="text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-600 transition-all cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick add incomplete action */}
      {!compact && (
        <form onSubmit={handleAdd} className="flex items-center gap-2">
          <Input
            value={draftLabel}
            onChange={(e) => setDraftLabel(e.target.value)}
            placeholder="Add a rollout action..."
            aria-label="New rollout action"
            className="h-8 text-xs"
          />
          <select
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as IncompleteAction['category'])
            }
            aria-label="Action category"
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:outline-none focus:border-indigo-500"
          >
            <option value="review">review</option>
            <option value="deploy">deploy</option>
            <option value="finance">finance</option>
            <option value="ops">ops</option>
          </select>
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            disabled={!draftLabel.trim()}
            aria-label="Add action"
            className="h-8 px-2.5"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </form>
      )}
    </div>
  )
}
