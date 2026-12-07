import { Globe, Gauge, ShieldCheck, Clock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

interface RegionMetric {
  id: string
  region: string
  p95LatencyMs: number
  recoveryRatePct: number
  activeSessions: number
  status: 'healthy' | 'elevated'
}

const REGIONS: RegionMetric[] = [
  {
    id: 'us-east',
    region: 'us-east-1 (Virginia)',
    p95LatencyMs: 38,
    recoveryRatePct: 99.94,
    activeSessions: 1420,
    status: 'healthy',
  },
  {
    id: 'eu-central',
    region: 'eu-central-1 (Frankfurt)',
    p95LatencyMs: 54,
    recoveryRatePct: 99.89,
    activeSessions: 980,
    status: 'healthy',
  },
  {
    id: 'ap-south',
    region: 'ap-south-1 (Mumbai)',
    p95LatencyMs: 82,
    recoveryRatePct: 99.72,
    activeSessions: 615,
    status: 'elevated',
  },
]

interface DeploymentMetricsWidgetProps {
  compact?: boolean
}

export function DeploymentMetricsWidget({
  compact,
}: DeploymentMetricsWidgetProps) {
  const selectedRegion = useWorkspaceStore(
    (s) => s.uiPreferences.telemetryRegionFilter,
  )
  const setTelemetryRegionFilter = useWorkspaceStore(
    (s) => s.setTelemetryRegionFilter,
  )

  const visibleRegions =
    selectedRegion === 'all'
      ? REGIONS
      : REGIONS.filter((r) => r.id === selectedRegion)

  return (
    <div className="space-y-4">
      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Snapshot Latency</span>
            <Gauge className="h-3.5 w-3.5 text-amber-600" />
          </div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-slate-900">
            46ms
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700">
            Sample baseline
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>State Integrity</span>
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-slate-900">
            99.85%
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Zero silent drops
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Sample Sessions</span>
            <Globe className="h-3.5 w-3.5 text-sky-600" />
          </div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-slate-900">
            3,015
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Across 3 regions
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Autosave Debounce</span>
            <Clock className="h-3.5 w-3.5 text-indigo-600" />
          </div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-slate-900">
            650ms
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            IndexedDB active
          </div>
        </div>
      </div>

      {/* Region filter & bars */}
      {!compact && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              Sample Regional Health (Filter Persisted)
            </span>
            <div className="flex items-center gap-1">
              {['all', ...REGIONS.map((r) => r.id)].map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTelemetryRegionFilter(id)}
                  aria-pressed={selectedRegion === id}
                  className={cn(
                    'rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                    selectedRegion === id
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                  )}
                >
                  {id}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {visibleRegions.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 rounded-lg border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full',
                        item.status === 'healthy'
                          ? 'bg-emerald-500'
                          : 'bg-amber-500',
                      )}
                    />
                    <span className="truncate text-xs font-medium text-slate-800">
                      {item.region}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-5 font-mono text-xs text-slate-500 shrink-0">
                  <span>{item.p95LatencyMs}ms p95</span>
                  <span className="hidden sm:inline">
                    {item.recoveryRatePct}%
                  </span>
                  <span className="font-medium text-slate-700">
                    {item.activeSessions.toLocaleString()} active
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
