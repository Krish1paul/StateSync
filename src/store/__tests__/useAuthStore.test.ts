import type { Session, SupabaseClient, User } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/store/useAuthStore'

function createMockUser(id = 'user-1', email = 'alex@statesync.dev'): User {
  return {
    id,
    email,
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: new Date().toISOString(),
  } as User
}

function createMockSession(user: User): Session {
  return {
    access_token: 'mock-access-token',
    refresh_token: 'mock-refresh-token',
    expires_in: 3600,
    token_type: 'bearer',
    user,
  } as Session
}

describe('useAuthStore', () => {
  beforeEach(() => {
    useAuthStore.setState({
      status: 'unauthenticated',
      user: null,
      session: null,
      error: null,
      infoMessage: null,
      submitting: false,
      authModalOpen: false,
    })
  })

  it('handles missing Supabase configuration gracefully', async () => {
    const unsub = await useAuthStore.getState().initializeAuth(null)
    expect(useAuthStore.getState().status).toBe('unconfigured')
    expect(useAuthStore.getState().user).toBeNull()
    unsub()
  })

  it('restores an existing authenticated session on startup', async () => {
    const user = createMockUser()
    const session = createMockSession(user)
    const unsubscribe = vi.fn()

    const mockClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe } },
        }),
      },
    } as unknown as SupabaseClient

    const cleanup = await useAuthStore.getState().initializeAuth(mockClient)
    expect(useAuthStore.getState().status).toBe('authenticated')
    expect(useAuthStore.getState().user?.email).toBe('alex@statesync.dev')
    cleanup()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('provides clear feedback on invalid login credentials', async () => {
    const mockClient = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { session: null, user: null },
          error: { message: 'Invalid login credentials' },
        }),
      },
    } as unknown as SupabaseClient

    const res = await useAuthStore
      .getState()
      .signIn('alex@statesync.dev', 'wrongpass', mockClient)

    expect(res.ok).toBe(false)
    expect(useAuthStore.getState().error).toBe('Invalid login credentials')
    expect(useAuthStore.getState().status).toBe('unauthenticated')
  })

  it('signs in, handles session expiration, and signs out cleanly', async () => {
    const user = createMockUser()
    const session = createMockSession(user)

    const mockClient = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { session, user },
          error: null,
        }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
    } as unknown as SupabaseClient

    const res = await useAuthStore
      .getState()
      .signIn('alex@statesync.dev', 'secret123', mockClient)
    expect(res.ok).toBe(true)
    expect(useAuthStore.getState().status).toBe('authenticated')

    useAuthStore.getState().markSessionExpired()
    expect(useAuthStore.getState().status).toBe('expired')
    expect(useAuthStore.getState().user).toBeNull()

    await useAuthStore.getState().signOut(mockClient)
    expect(useAuthStore.getState().status).toBe('unauthenticated')
  })
})
