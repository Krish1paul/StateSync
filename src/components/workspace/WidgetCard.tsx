import {
  ArrowDown,
  ArrowUp,
  Columns2,
  Maximize2,
  Pin,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { WorkspaceWidget } from '@/types/state'

const ACCENT_STYLES: Record<WorkspaceWidget['properties']['accent'], string> = {
  indigo: 'before:bg-indigo-600',
  sky: 'before:bg-sky-500',
  emerald: 'before:bg-emerald-600',
  amber: 'before:bg-amber-500',
}

interface WidgetCardProps {
  widget: WorkspaceWidget
  isSelected: boolean
  isFirst: boolean
  isLast: boolean
  onSelect: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onToggleSpan: () => void
  children: React.ReactNode
}

export function WidgetCard({
  widget,
  isSelected,
  isFirst,
  isLast,
  onSelect,
  onMoveUp,
  onMoveDown,
  onToggleSpan,
  children,
}: WidgetCardProps) {
  return (
    <section
      onClick={onSelect}
      className={cn(
        'group relative overflow-hidden rounded-xl border bg-white transition-all duration-150',
        'before:absolute before:inset-x-0 before:top-0 before:h-[2.5px] before:content-[""]',
        ACCENT_STYLES[widget.properties.accent],
        widget.position.colSpan === 2 ? 'md:col-span-2' : 'md:col-span-1',
        isSelected
          ? 'border-indigo-300 ring-2 ring-indigo-500/15 shadow-sm'
          : 'border-slate-200/90 shadow-xs hover:border-slate-300',
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-slate-900">
              {widget.title}
            </h3>
            {widget.properties.pinned && (
              <Pin
                className="h-3 w-3 shrink-0 text-indigo-600"
                aria-label="Pinned widget"
              />
            )}
          </div>
          {!widget.properties.compact && (
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {widget.subtitle}
            </p>
          )}
        </div>

        {/* Quick layout controls */}
        <div
          className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            disabled={isFirst}
            onClick={onMoveUp}
            aria-label={`Move ${widget.title} up`}
            title="Move widget up"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={isLast}
            onClick={onMoveDown}
            aria-label={`Move ${widget.title} down`}
            title="Move widget down"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleSpan}
            aria-label={
              widget.position.colSpan === 2
                ? `Shrink ${widget.title} to half width`
                : `Expand ${widget.title} to full width`
            }
            title={
              widget.position.colSpan === 2
                ? 'Shrink to half width'
                : 'Expand to full width'
            }
            className="hidden md:inline-flex rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            {widget.position.colSpan === 2 ? (
              <Columns2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className={cn(widget.properties.compact ? 'p-4' : 'p-5')}>
        {children}
      </div>
    </section>
  )
}
