import { Calculator, TrendingUp } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

interface RevenueModelWidgetProps {
  compact?: boolean
}

export function RevenueModelWidget({ compact }: RevenueModelWidgetProps) {
  const calc = useWorkspaceStore((s) => s.temporaryCalculations)
  const results = useWorkspaceStore((s) => s.calculationResults)
  const updateCalculation = useWorkspaceStore((s) => s.updateCalculation)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">
            Monthly Active Users
          </span>
          <Input
            type="number"
            min={0}
            step={500}
            value={calc.monthlyActiveUsers}
            onChange={(e) =>
              updateCalculation(
                'monthlyActiveUsers',
                Math.max(0, Number(e.target.value)),
              )
            }
            className="font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">
            Conversion Rate (%)
          </span>
          <Input
            type="number"
            min={0}
            max={100}
            step={0.1}
            value={calc.conversionRatePct}
            onChange={(e) =>
              updateCalculation(
                'conversionRatePct',
                Math.min(100, Math.max(0, Number(e.target.value))),
              )
            }
            className="font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">
            Avg. Monthly Plan ($)
          </span>
          <Input
            type="number"
            min={0}
            step={5}
            value={calc.avgContractValueUsd}
            onChange={(e) =>
              updateCalculation(
                'avgContractValueUsd',
                Math.max(0, Number(e.target.value)),
              )
            }
            className="font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">
            Monthly Churn (%)
          </span>
          <Input
            type="number"
            min={0}
            max={100}
            step={0.1}
            value={calc.churnRatePct}
            onChange={(e) =>
              updateCalculation(
                'churnRatePct',
                Math.min(100, Math.max(0, Number(e.target.value))),
              )
            }
            className="font-mono text-xs"
          />
        </label>
      </div>

      {/* Live output summary (persisted & recomputed from validated inputs) */}
      <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/80 p-3">
        <div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Paid Accounts
          </div>
          <div className="mt-1 font-mono text-sm font-semibold text-slate-900">
            {results.paidAccounts.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Net MRR
          </div>
          <div className="mt-1 font-mono text-sm font-semibold text-indigo-700">
            ${results.netMrr.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Projected ARR
          </div>
          <div className="mt-1 flex items-center gap-1 font-mono text-sm font-semibold text-emerald-700">
            <TrendingUp className="h-3.5 w-3.5 shrink-0" />$
            {(results.projectedArr / 1_000_000).toFixed(2)}M
          </div>
        </div>
      </div>

      {!compact && (
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <Calculator className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span>
            Inputs and projected results are saved automatically to this device.
          </span>
        </div>
      )}
    </div>
  )
}
