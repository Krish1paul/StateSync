import { create } from 'zustand'

const ONBOARDING_KEY = 'statesync:onboarding_completed_v1'

function readOnboardingCompleted(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(ONBOARDING_KEY) === 'true'
    }
  } catch {
    // Ignore storage errors
  }
  return false
}

function writeOnboardingCompleted(completed: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ONBOARDING_KEY, completed ? 'true' : 'false')
    }
  } catch {
    // Ignore storage errors
  }
}

interface DemoAndOnboardingState {
  onboardingOpen: boolean
  onboardingCompleted: boolean
  demoModeActive: boolean
  demoMergeActive: boolean

  openOnboarding: () => void
  completeOnboarding: () => void
  setDemoModeActive: (active: boolean) => void
  setDemoMergeActive: (active: boolean) => void
}

const initiallyCompleted = readOnboardingCompleted()

export const useDemoStore = create<DemoAndOnboardingState>((set) => ({
  onboardingOpen: !initiallyCompleted,
  onboardingCompleted: initiallyCompleted,
  demoModeActive: false,
  demoMergeActive: false,

  openOnboarding: () => set({ onboardingOpen: true }),

  completeOnboarding: () => {
    writeOnboardingCompleted(true)
    set({ onboardingOpen: false, onboardingCompleted: true })
  },

  setDemoModeActive: (demoModeActive) => set({ demoModeActive }),
  setDemoMergeActive: (demoMergeActive) => set({ demoMergeActive }),
}))
