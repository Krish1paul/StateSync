import {
  Settings,
  Database,
  KeyRound,
  FlaskConical,
  HelpCircle,
} from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useAuthStore } from '@/store/useAuthStore'
import { useDemoStore } from '@/store/useDemoStore'

export function SettingsView() {
  const authStatus = useAuthStore((s) => s.status)
  const demoModeActive = useDemoStore((s) => s.demoModeActive)
  const setDemoModeActive = useDemoStore((s) => s.setDemoModeActive)
  const openOnboarding = useDemoStore((s) => s.openOnboarding)

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-700">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">
                Environment &amp; Engine Configuration
              </CardTitle>
              <CardDescription>
                Diagnostics for local persistence, Supabase cloud credentials,
                and guided walkthroughs.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="flex items-center gap-3">
              <Database className="h-4 w-4 text-indigo-600 shrink-0" />
              <div>
                <div className="text-sm font-medium text-slate-900">
                  IndexedDB (Dexie v4)
                </div>
                <div className="text-xs text-slate-500">
                  Database `StateSyncDB` active with atomic debounced autosave,
                  recovery detection, and local sync queue.
                </div>
              </div>
            </div>
            <Badge variant="success" className="w-fit">
              Active
            </Badge>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="flex items-center gap-3">
              <KeyRound className="h-4 w-4 text-amber-600 shrink-0" />
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Supabase Project Credentials
                </div>
                <div className="text-xs text-slate-500">
                  Copy{' '}
                  <code className="font-mono text-slate-700">.env.example</code>{' '}
                  to <code className="font-mono text-slate-700">.env</code> and
                  add your project URL and anon key (see{' '}
                  <code className="font-mono text-slate-700">
                    docs/SUPABASE_SETUP.md
                  </code>
                  ).
                </div>
              </div>
            </div>
            <Badge
              variant={isSupabaseConfigured ? 'success' : 'warning'}
              className="w-fit"
            >
              {isSupabaseConfigured ? 'Configured' : 'Not Configured'}
            </Badge>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="flex items-center gap-3">
              <FlaskConical className="h-4 w-4 text-indigo-600 shrink-0" />
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Simulated Local Demo Mode
                </div>
                <div className="text-xs text-slate-500">
                  {authStatus === 'authenticated'
                    ? 'Unavailable while signed into a real cloud account to keep your workspace isolated.'
                    : 'Show quick controls to simulate offline edits and two-device conflicts locally without Supabase.'}
                </div>
              </div>
            </div>
            <Button
              size="sm"
              variant={demoModeActive ? 'default' : 'secondary'}
              disabled={authStatus === 'authenticated'}
              onClick={() => setDemoModeActive(!demoModeActive)}
            >
              {demoModeActive ? 'Disable Demo Bar' : 'Enable Demo Bar'}
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="flex items-center gap-3">
              <HelpCircle className="h-4 w-4 text-slate-500 shrink-0" />
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Guided Product Onboarding
                </div>
                <div className="text-xs text-slate-500">
                  Replay the 4-step StateSync introduction anytime.
                </div>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={openOnboarding}>
              Replay Tour
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
