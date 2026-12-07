import { useMemo, useState } from 'react'
import {
  Laptop,
  Smartphone,
  CheckCircle2,
  RefreshCw,
  Clock,
  CloudOff,
  UserCheck,
} from 'lucide-react'
import { AuthCard } from '@/components/auth/AuthModal'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getOrCreateDeviceIdentity } from '@/lib/device'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useAuthStore } from '@/store/useAuthStore'
import { useCloudSyncStore } from '@/store/useCloudSyncStore'

interface DeviceManagerViewProps {
  onRefreshDevices: () => Promise<void>
}

function inferDeviceType(name: string, browserInfo: string): 'Mobile / Tablet' | 'Desktop' {
  const combined = `${name} ${browserInfo}`.toLowerCase()
  if (
    combined.includes('ios') ||
    combined.includes('ipad') ||
    combined.includes('iphone') ||
    combined.includes('android')
  ) {
    return 'Mobile / Tablet'
  }
  return 'Desktop'
}

export function DeviceManagerView({
  onRefreshDevices,
}: DeviceManagerViewProps) {
  const localDevice = useMemo(() => getOrCreateDeviceIdentity(), [])
  const authStatus = useAuthStore((s) => s.status)
  const user = useAuthStore((s) => s.user)
  const registeredDevices = useCloudSyncStore((s) => s.registeredDevices)
  const syncedServerRevision = useCloudSyncStore((s) => s.syncedServerRevision)
  const cloudWorkspace = useCloudSyncStore((s) => s.cloudWorkspace)
  const [refreshing, setRefreshing] = useState(false)

  const isAuthenticated = authStatus === 'authenticated' && Boolean(user)

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await onRefreshDevices()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="border-b border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-600">
                <Laptop className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">Device Manager</CardTitle>
                <CardDescription>
                  {isAuthenticated
                    ? `Devices registered to ${user?.email}. Only your current browser session is verified active; other devices reflect their last recorded sync activity.`
                    : 'Local device identity is active on this browser. Sign in to associate and view other devices on your account.'}
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="secondary">
                {isAuthenticated
                  ? `${registeredDevices.length || 1} Registered`
                  : '1 Local Device'}
              </Badge>
              {isAuthenticated && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleRefresh()}
                  disabled={refreshing}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  />
                  Refresh
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-3">
          {isAuthenticated && registeredDevices.length > 0 ? (
            registeredDevices.map((dev) => {
              const isCurrent = dev.device_id === localDevice.deviceId
              const deviceType = inferDeviceType(
                dev.device_name,
                dev.browser_info,
              )
              const DevIcon =
                deviceType === 'Mobile / Tablet' ? Smartphone : Laptop

              return (
                <div
                  key={dev.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border p-4 ${
                    isCurrent
                      ? 'border-indigo-200 bg-indigo-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                        isCurrent
                          ? 'bg-indigo-100 text-indigo-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <DevIcon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {dev.device_name}
                        </span>
                        {isCurrent ? (
                          <Badge variant="success" className="text-[10px]">
                            <CheckCircle2 className="h-3 w-3" />
                            Current Active Device
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">
                            Previously Registered
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px]">
                          {deviceType}
                        </Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500">
                        <span>ID: {dev.device_id}</span>
                        <span>{dev.browser_info}</span>
                        {cloudWorkspace && (
                          <span className="inline-flex items-center gap-1 font-sans">
                            <UserCheck className="h-3 w-3 text-slate-400" />
                            {cloudWorkspace.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:items-end gap-1 shrink-0 font-mono text-[11px]">
                    <Badge variant="default" className="w-fit text-[10px]">
                      Last synced rev #{dev.last_synced_revision}
                    </Badge>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Clock className="h-3 w-3" />
                      Last activity {new Date(dev.last_seen_at).toLocaleString()}
                    </span>
                  </div>
                </div>
              )
            })
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-indigo-200 bg-indigo-50/40 p-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                  <Laptop className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {localDevice.deviceName}
                    </span>
                    <Badge variant="success" className="text-[10px]">
                      <CheckCircle2 className="h-3 w-3" />
                      Current Active Device
                    </Badge>
                    {!isSupabaseConfigured && (
                      <Badge variant="secondary" className="text-[10px]">
                        <CloudOff className="h-3 w-3" />
                        Local Only
                      </Badge>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500">
                    <span>ID: {localDevice.deviceId}</span>
                    <span>
                      {localDevice.browser} on {localDevice.platform}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col sm:items-end gap-1 font-mono text-[11px] text-slate-500">
                <span>Synced server rev #{syncedServerRevision}</span>
                <span>
                  Initialized {new Date(localDevice.createdAt).toLocaleString()}
                </span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {isSupabaseConfigured && !isAuthenticated && (
        <div className="flex justify-center">
          <AuthCard
            title="Sign in to View Your Devices"
            description="Device sessions are private to your authenticated account."
          />
        </div>
      )}
    </div>
  )
}
