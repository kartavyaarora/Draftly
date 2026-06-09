export const storage = {
  async get<T>(key: string): Promise<T | null> {
    return new Promise((resolve) => {
      chrome.storage.local.get([key], (result) => {
        resolve(result[key] ?? null)
      })
    })
  },

  async set(key: string, value: unknown): Promise<void> {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [key]: value }, resolve)
    })
  },

  async remove(key: string): Promise<void> {
    return new Promise((resolve) => {
      chrome.storage.local.remove([key], resolve)
    })
  },

  async clear(): Promise<void> {
    return new Promise((resolve) => {
      chrome.storage.local.clear(resolve)
    })
  },
}

export const STORAGE_KEYS = {
  USER: 'draftly_user',
  SETTINGS: 'draftly_settings',
  STYLE_PROFILE: 'draftly_style_profile',
  CONSENT_GIVEN: 'draftly_consent',
  JWT_ACCESS: 'draftly_jwt_access',
  JWT_REFRESH: 'draftly_jwt_refresh',
}
