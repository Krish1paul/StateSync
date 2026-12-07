import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export interface SupabaseConfigStatus {
  configured: boolean
  urlValid: boolean
  keyPresent: boolean
  reason?: string
}

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const rawAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
)?.trim()

function validateSupabaseConfig(
  url: string | undefined,
  key: string | undefined,
): SupabaseConfigStatus {
  if (!url || !key) {
    return {
      configured: false,
      urlValid: Boolean(url),
      keyPresent: Boolean(key),
      reason: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY',
    }
  }

  if (
    url.includes('your-project-id') ||
    key.includes('your-supabase-anon-key')
  ) {
    return {
      configured: false,
      urlValid: false,
      keyPresent: false,
      reason: 'Placeholder Supabase credentials detected in environment',
    }
  }

  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        configured: false,
        urlValid: false,
        keyPresent: true,
        reason: 'VITE_SUPABASE_URL must use http(s) protocol',
      }
    }
  } catch {
    return {
      configured: false,
      urlValid: false,
      keyPresent: true,
      reason: 'VITE_SUPABASE_URL is not a valid URL',
    }
  }

  return {
    configured: true,
    urlValid: true,
    keyPresent: true,
  }
}

export const supabaseConfigStatus = validateSupabaseConfig(rawUrl, rawAnonKey)
export const isSupabaseConfigured = supabaseConfigStatus.configured

/**
 * Public anon Supabase client (never uses service-role credentials).
 * Returns null when environment variables are missing or invalid so the
 * application continues operating cleanly in local-only mode.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl!, rawAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null
