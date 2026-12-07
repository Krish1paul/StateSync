import { useEffect, useState } from 'react'
import {
  Layers,
  HardDrive,
  Cloud,
  GitCompareArrows,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useDemoStore } from '@/store/useDemoStore'

const STEPS = [
  {
    title: 'Open and work in your workspace',
    description:
      'StateSync captures your complete operational context — workspace title, calculator inputs, rollout pipeline stage, checklist items, widget layout, and unsaved draft notes.',
    icon: Layers,
    tip: 'Try editing any widget on the canvas or selecting a widget to customize it in the inspector.',
  },
  {
    title: 'Automatic local-first protection',
    description:
      'Every change is automatically saved to your browser’s IndexedDB after 650ms of inactivity — no account or internet connection required. Refreshing or closing the browser won’t lose your work.',
    icon: HardDrive,
    tip: 'Watch the top bar transition from “Unsaved changes” to “Saved on this device”.',
  },
  {
    title: 'Optional cross-device cloud sync',
    description: isSupabaseConfigured
      ? 'Sign in with your Supabase account to synchronize snapshots across devices, track registered endpoints, and receive live updates from other devices.'
      : 'Supabase credentials are not configured yet, so StateSync runs cleanly in local-only mode. You can connect a Supabase project anytime in Settings.',
    icon: Cloud,
    tip: 'StateSync clearly distinguishes “Saved on this device” from “Synced across your devices”.',
  },
  {
    title: 'Recover sessions or resolve conflicts safely',
    description:
      'Use Recovery Center to inspect or restore any previous snapshot as a new revision. When two devices edit the same workspace concurrently, Conflict Manager auto-merges independent edits and lets you resolve overlapping ones.',
    icon: GitCompareArrows,
    tip: 'No login is needed to test recovery or try the Local Demo Mode conflict walkthrough.',
  },
]

export function OnboardingModal() {
  const open = useDemoStore((s) => s.onboardingOpen)
  const completeOnboarding = useDemoStore((s) => s.completeOnboarding)
  const setDemoModeActive = useDemoStore((s) => s.setDemoModeActive)
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        completeOnboarding()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, completeOnboarding])

  if (!open) return null

  const current = STEPS[step]
  const Icon = current.icon
  const isLast = step === STEPS.length - 1

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={completeOnboarding}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <Badge variant="default">
              Step {step + 1} of {STEPS.length}
            </Badge>
            <span className="text-xs font-medium text-slate-500">
              Welcome to StateSync
            </span>
          </div>
          <button
            type="button"
            onClick={completeOnboarding}
            aria-label="Skip onboarding"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Progress bar */}
        <div className="h-1 w-full bg-slate-100">
          <div
            className="h-full bg-indigo-600 transition-all duration-200"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-indigo-600">
            <Icon className="h-5 w-5" />
          </div>

          <div>
            <h2
              id="onboarding-title"
              className="text-lg font-semibold tracking-tight text-slate-900"
            >
              {current.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {current.description}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <strong className="font-medium text-slate-800">Tip:</strong>{' '}
            {current.tip}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-6 py-4 bg-slate-50/60 rounded-b-xl">
          <Button variant="ghost" size="sm" onClick={completeOnboarding}>
            Skip Tour
          </Button>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setStep((s) => s - 1)}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>
            )}

            {isLast ? (
              <>
                {!isSupabaseConfigured && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDemoModeActive(true)
                      completeOnboarding()
                    }}
                  >
                    Start with Local Demo Bar
                  </Button>
                )}
                <Button size="sm" onClick={completeOnboarding}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Get Started
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={() => setStep((s) => s + 1)}>
                Continue
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
