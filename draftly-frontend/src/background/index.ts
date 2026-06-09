import { storage, STORAGE_KEYS } from '../utils/storage'
import { loginWithGoogle, logout, getMe, triggerStyleExtraction, checkStyleUpdate, clearTokens } from '../utils/api'
import { getSentEmailCount } from '../utils/gmail'

// ── Message Handler ───────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message).then(sendResponse).catch((err) => {
    sendResponse({ error: err.message })
  })
  return true
})

async function handleMessage(message: { type: string; payload?: any }) {
  switch (message.type) {
    case 'LOGIN':
      return handleLogin()
    case 'LOGOUT':
      return handleLogout()
    case 'GET_AUTH_TOKEN':
      return getGoogleToken()
    case 'CHECK_AUTH':
      return checkAuth()
    case 'EXTRACT_STYLE':
      return handleExtractStyle()
    case 'CHECK_STYLE_UPDATE':
      return handleCheckStyleUpdate()
    default:
      throw new Error(`Unknown message type: ${message.type}`)
  }
}

// ── Google Token ──────────────────────────────────────────────────────────────
async function getGoogleToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: false }, (token) => {
      if (chrome.runtime.lastError || !token) {
        reject(new Error('No Google token'))
      } else {
        resolve(token)
      }
    })
  })
}

async function getGoogleTokenInteractive(): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: true }, (token) => {
      if (chrome.runtime.lastError || !token) {
        reject(new Error(chrome.runtime.lastError?.message || 'Login cancelled'))
      } else {
        resolve(token)
      }
    })
  })
}

// ── Auth ──────────────────────────────────────────────────────────────────────
async function handleLogin() {
  // 1. Get Google access token interactively
  const googleToken = await getGoogleTokenInteractive()

  // 2. Exchange with our backend → get JWT + user profile
  const data = await loginWithGoogle(googleToken)

  // 3. Store user locally for quick access
  await storage.set(STORAGE_KEYS.USER, data.user)

  // 4. Store settings from backend profile
  const settings = {
    openaiApiKey: '',           // never stored locally — lives on backend encrypted
    preferredModel: data.user.preferred_model || 'gpt-4o-mini',
    autoSend: data.user.auto_send || false,
    theme: data.user.theme || 'dark',
    defaultTone: data.user.default_tone || 'neutral',
    defaultVariants: String(data.user.default_variants || '1'),
    defaultCreativity: data.user.default_creativity || 'medium',
    defaultLength: data.user.default_length || 'medium',
    hasApiKey: data.user.has_openai_key || false,
  }
  await storage.set(STORAGE_KEYS.SETTINGS, settings)

  // 5. Store style profile if exists
  if (data.user.style_profile) {
    await storage.set(STORAGE_KEYS.STYLE_PROFILE, data.user.style_profile)
  }

  return { success: true, user: data.user, is_new_user: data.is_new_user }
}

async function handleLogout() {
  try {
    const googleToken = await getGoogleToken().catch(() => null)
    if (googleToken) {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${googleToken}`, { method: 'POST' })
      chrome.identity.removeCachedAuthToken({ token: googleToken }, () => {})
    }
  } catch {}
  await logout()
  await storage.clear()
  return { success: true }
}

async function checkAuth() {
  const user = await storage.get(STORAGE_KEYS.USER)
  if (!user) return { isLoggedIn: false }

  // Verify JWT is still valid by hitting /user/me/
  try {
    const freshUser = await getMe()
    // Sync latest user data
    await storage.set(STORAGE_KEYS.USER, freshUser)
    const settings = await storage.get(STORAGE_KEYS.SETTINGS)
    await storage.set(STORAGE_KEYS.SETTINGS, {
      ...(settings as any),
      preferredModel: freshUser.preferred_model,
      autoSend: freshUser.auto_send,
      theme: freshUser.theme,
      defaultTone: freshUser.default_tone,
      defaultVariants: String(freshUser.default_variants),
      defaultCreativity: freshUser.default_creativity,
      defaultLength: freshUser.default_length,
      hasApiKey: freshUser.has_openai_key,
    })
    if (freshUser.style_profile) {
      await storage.set(STORAGE_KEYS.STYLE_PROFILE, freshUser.style_profile)
    }
    return { isLoggedIn: true, user: freshUser }
  } catch (e: any) {
    if (e.message === 'SESSION_EXPIRED') {
      await storage.clear()
      return { isLoggedIn: false, reason: 'session_expired' }
    }
    // Network error — use cached user
    return { isLoggedIn: true, user }
  }
}

// ── Style Profile ─────────────────────────────────────────────────────────────
async function handleExtractStyle() {
  try {
    const googleToken = await getGoogleToken()
    const res = await triggerStyleExtraction(googleToken)
    return { success: true, message: res.message }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

async function handleCheckStyleUpdate() {
  try {
    const googleToken = await getGoogleToken()
    const count = await getSentEmailCount(googleToken)
    const res = await checkStyleUpdate(googleToken, count)
    if (res.triggered) {
      // Celery task started on backend — clear local profile so popup shows "building"
      return { needsUpdate: true }
    }
    return { needsUpdate: false }
  } catch {
    return { needsUpdate: false }
  }
}
