import type { LocalDeviceIdentity } from '@/types/state'

const DEVICE_STORAGE_KEY = 'statesync:device_identity'

function detectBrowser(): string {
  if (typeof navigator === 'undefined') return 'Unknown Browser'
  const ua = navigator.userAgent
  if (ua.includes('Edg/')) return 'Microsoft Edge'
  if (ua.includes('Chrome/')) return 'Chrome'
  if (ua.includes('Firefox/')) return 'Firefox'
  if (ua.includes('Safari/') && !ua.includes('Chrome/')) return 'Safari'
  return 'Web Browser'
}

function detectPlatform(): string {
  if (typeof navigator === 'undefined') return 'Unknown OS'
  const ua = navigator.userAgent
  if (ua.includes('Mac')) return 'macOS'
  if (ua.includes('Win')) return 'Windows'
  if (ua.includes('Linux')) return 'Linux'
  if (ua.includes('iPhone') || ua.includes('iPad')) return 'iOS'
  if (ua.includes('Android')) return 'Android'
  return 'Unknown OS'
}

function generateShortId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8)
  }
  return Math.random().toString(36).slice(2, 10)
}

export function getOrCreateDeviceIdentity(): LocalDeviceIdentity {
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(DEVICE_STORAGE_KEY)
      if (existing) {
        const parsed = JSON.parse(existing) as Partial<LocalDeviceIdentity>
        if (
          typeof parsed.deviceId === 'string' &&
          parsed.deviceId.trim().length > 0 &&
          typeof parsed.deviceName === 'string'
        ) {
          return {
            deviceId: parsed.deviceId,
            deviceName: parsed.deviceName,
            platform: parsed.platform ?? detectPlatform(),
            browser: parsed.browser ?? detectBrowser(),
            createdAt: parsed.createdAt ?? new Date().toISOString(),
          }
        }
      }
    }
  } catch {
    // Fall back to generating a fresh identity if storage is corrupted or unavailable
  }

  const platform = detectPlatform()
  const browser = detectBrowser()

  const identity: LocalDeviceIdentity = {
    deviceId: `dev_${generateShortId()}`,
    deviceName: `${platform} · ${browser}`,
    platform,
    browser,
    createdAt: new Date().toISOString(),
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(identity))
    }
  } catch {
    // Ignore storage write errors in restricted browsing modes
  }

  return identity
}
