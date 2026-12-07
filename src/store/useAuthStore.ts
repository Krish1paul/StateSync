import { create } from 'zustand'
import type { Session, SupabaseClient, User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase as defaultSupabase } from '@/lib/supabase'

export type AuthStatus =
  | 'unconfigured'
  | 'loading'
  | 'authenticated'
  | 'unauthenticated'
  | 'expired'

interface AuthState {
  status: AuthStatus
  user: User | null
  session: Session | null
  error: string | null
  infoMessage: string | null
  submitting: boolean
  authModalOpen: boolean

  openAuthModal: () => void
  closeAuthModal: () => void
  clearMessages: () => void
  initializeAuth: (client?: SupabaseClient | null) => Promise<() => void>
  signIn: (
    email: string,
    password: string,
    client?: SupabaseClient | null,
  ) => Promise<{ ok: boolean; error?: string }>
  signUp: (
    email: string,
    password: string,
    client?: SupabaseClient | null,
  ) => Promise<{ ok: boolean; needsConfirmation?: boolean; error?: string }>
  signOut: (client?: SupabaseClient | null) => Promise<void>
  markSessionExpired: (message?: string) => void
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: isSupabaseConfigured ? 'loading' : 'unconfigured',
  user: null,
  session: null,
  error: null,
  infoMessage: null,
  submitting: false,
  authModalOpen: false,

  openAuthModal: () =>
    set({ authModalOpen: true, error: null, infoMessage: null }),
  closeAuthModal: () => set({ authModalOpen: false, error: null }),
  clearMessages: () => set({ error: null, infoMessage: null }),

  initializeAuth: async (client = defaultSupabase) => {
    if (!client) {
      set({
        status: 'unconfigured',
        user: null,
        session: null,
        error: null,
      })
      return () => {}
    }

    set({ status: 'loading', error: null })

    try {
      const { data, error } = await client.auth.getSession()
      if (error) {
        set({
          status: 'unauthenticated',
          user: null,
          session: null,
          error: error.message,
        })
      } else if (data.session?.user) {
        set({
          status: 'authenticated',
          user: data.session.user,
          session: data.session,
          error: null,
        })
      } else {
        set({
          status: 'unauthenticated',
          user: null,
          session: null,
          error: null,
        })
      }
    } catch (err) {
      set({
        status: 'unauthenticated',
        user: null,
        session: null,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to restore authentication session',
      })
    }

    const { data: listener } = client.auth.onAuthStateChange(
      (event, session) => {
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          if (session?.user) {
            set({
              status: 'authenticated',
              user: session.user,
              session,
              error: null,
              authModalOpen: false,
            })
          }
          return
        }

        if (event === 'SIGNED_OUT') {
          const prevStatus = get().status
          set({
            status: prevStatus === 'expired' ? 'expired' : 'unauthenticated',
            user: null,
            session: null,
          })
        }
      },
    )

    return () => {
      listener.subscription.unsubscribe()
    }
  },

  signIn: async (email, password, client = defaultSupabase) => {
    if (!client) {
      const msg = 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      set({ error: msg })
      return { ok: false, error: msg }
    }

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !password) {
      const msg = 'Please enter both email and password.'
      set({ error: msg })
      return { ok: false, error: msg }
    }

    set({ submitting: true, error: null, infoMessage: null })

    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      })

      if (error || !data.session?.user) {
        const msg = error?.message || 'Invalid email or password.'
        set({ submitting: false, error: msg })
        return { ok: false, error: msg }
      }

      set({
        status: 'authenticated',
        user: data.session.user,
        session: data.session,
        submitting: false,
        error: null,
        infoMessage: null,
        authModalOpen: false,
      })
      return { ok: true }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Sign-in failed unexpectedly.'
      set({ submitting: false, error: msg })
      return { ok: false, error: msg }
    }
  },

  signUp: async (email, password, client = defaultSupabase) => {
    if (!client) {
      const msg = 'Supabase is not configured.'
      set({ error: msg })
      return { ok: false, error: msg }
    }

    const trimmedEmail = email.trim()
    if (!trimmedEmail || password.length < 6) {
      const msg = 'Enter a valid email and a password of at least 6 characters.'
      set({ error: msg })
      return { ok: false, error: msg }
    }

    set({ submitting: true, error: null, infoMessage: null })

    try {
      const { data, error } = await client.auth.signUp({
        email: trimmedEmail,
        password,
      })

      if (error) {
        set({ submitting: false, error: error.message })
        return { ok: false, error: error.message }
      }

      if (data.session?.user) {
        set({
          status: 'authenticated',
          user: data.session.user,
          session: data.session,
          submitting: false,
          error: null,
          authModalOpen: false,
        })
        return { ok: true, needsConfirmation: false }
      }

      set({
        submitting: false,
        infoMessage:
          'Account created. Check your email to confirm your address, then sign in.',
      })
      return { ok: true, needsConfirmation: true }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Registration failed unexpectedly.'
      set({ submitting: false, error: msg })
      return { ok: false, error: msg }
    }
  },

  signOut: async (client = defaultSupabase) => {
    // Note: Logging out NEVER deletes local IndexedDB snapshots.
    if (client) {
      try {
        await client.auth.signOut()
      } catch {
        // Always clear local auth session state even if network signOut fails
      }
    }

    set({
      status: client ? 'unauthenticated' : 'unconfigured',
      user: null,
      session: null,
      error: null,
      infoMessage: null,
    })
  },

  markSessionExpired: (message) =>
    set({
      status: 'expired',
      user: null,
      session: null,
      error:
        message ??
        'Your cloud session expired. Sign in again to resume synchronization. Local changes remain safely saved.',
    }),
}))
