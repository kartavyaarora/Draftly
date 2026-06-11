import { create } from 'zustand'

export interface UserProfile {
  email: string
  name: string
  picture: string
  accessToken: string
}

export interface StyleProfile {
  avgLength: 'short' | 'medium' | 'long'
  toneLeaning: 'formal' | 'neutral' | 'casual'
  commonGreetings: string[]
  commonSignoffs: string[]
  sentEmailCount: number
  lastExtracted: number | null
  samplePhrases: string[]
}

export interface UserSettings {
  openaiApiKey: string
  preferredModel: 'gpt-4o-mini' | 'gpt-4o' | 'gpt-3.5-turbo'
  autoSend: boolean
  theme: 'dark' | 'light'
  defaultTone: 'formal' | 'neutral' | 'casual'
  defaultVariants: 1 | 2 | 3
  defaultCreativity: 'low' | 'medium' | 'high'
  defaultLength: 'brief' | 'medium' | 'detailed'
}

export interface DraftState {
  variants: string[]
  selectedVariant: number
  isGenerating: boolean
  error: string | null
}

interface AppState {
  user: UserProfile | null
  settings: UserSettings
  styleProfile: StyleProfile | null
  draft: DraftState
  isLoggedIn: boolean

  setUser: (user: UserProfile | null) => void
  setSettings: (settings: Partial<UserSettings>) => void
  setStyleProfile: (profile: StyleProfile) => void
  setDraft: (draft: Partial<DraftState>) => void
  resetDraft: () => void
  logout: () => void
}

const defaultSettings: UserSettings = {
  openaiApiKey: '',
  preferredModel: 'gpt-4o-mini',
  autoSend: false,
  theme: 'dark',
  defaultTone: 'neutral',
  defaultVariants: 1,
  defaultCreativity: 'medium',
  defaultLength: 'medium',
}

const defaultDraft: DraftState = {
  variants: [],
  selectedVariant: 0,
  isGenerating: false,
  error: null,
}

export const useStore = create<AppState>((set) => ({
  user: null,
  settings: defaultSettings,
  styleProfile: null,
  draft: defaultDraft,
  isLoggedIn: false,

  setUser: (user) => set({ user, isLoggedIn: !!user }),
  setSettings: (newSettings) =>
    set((state) => ({ settings: { ...state.settings, ...newSettings } })),
  setStyleProfile: (profile) => set({ styleProfile: profile }),
  setDraft: (draft) =>
    set((state) => ({ draft: { ...state.draft, ...draft } })),
  resetDraft: () => set({ draft: defaultDraft }),
  logout: () => set({ user: null, isLoggedIn: false, styleProfile: null }),
}))
