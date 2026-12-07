import { FileText } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

interface DraftMemoWidgetProps {
  compact?: boolean
}

export function DraftMemoWidget({ compact }: DraftMemoWidgetProps) {
  const unsavedText = useWorkspaceStore((s) => s.unsavedText)
  const setUnsavedText = useWorkspaceStore((s) => s.setUnsavedText)
  const saveStatus = useWorkspaceStore((s) => s.saveStatus)

  const wordCount = unsavedText.trim()
    ? unsavedText.trim().split(/\s+/).length
    : 0

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <FileText className="h-3.5 w-3.5 text-emerald-600" />
          <span>Working Draft</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-slate-500">
            {wordCount} words · {unsavedText.length} chars
          </span>
          <Badge
            variant={saveStatus === 'dirty' ? 'warning' : 'success'}
            className="text-[10px]"
          >
            {saveStatus === 'dirty' ? 'Editing…' : 'Autosaved'}
          </Badge>
        </div>
      </div>

      <Textarea
        value={unsavedText}
        onChange={(e) => setUnsavedText(e.target.value)}
        rows={compact ? 3 : 5}
        aria-label="Incident and architecture draft memo"
        placeholder="Type operational notes, incident findings, or draft decisions..."
        className="font-sans text-sm leading-relaxed"
      />
    </div>
  )
}
