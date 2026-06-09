import { storage, STORAGE_KEYS } from './storage'

export const API_BASE = 'http://localhost:8000/api'  // change to your deployed URL in production

// ── Token Management ──────────────────────────────────────────────────────────

export async function getJWT(): Promise<string | null> {
  return storage.get<string>(STORAGE_KEYS.JWT_ACCESS)
}

export async function getRefreshToken(): Promise<string | null> {
  return storage.get<string>(STORAGE_KEYS.JWT_REFRESH)
}

export async function saveTokens(access: string, refresh: string) {
  await storage.set(STORAGE_KEYS.JWT_ACCESS, access)
  await storage.set(STORAGE_KEYS.JWT_REFRESH, refresh)
}

export async function clearTokens() {
  await storage.remove(STORAGE_KEYS.JWT_ACCESS)
  await storage.remove(STORAGE_KEYS.JWT_REFRESH)
}

async function refreshAccessToken(): Promise<string | null> {
  const refresh = await getRefreshToken()
  if (!refresh) return null

  const res = await fetch(`${API_BASE}/auth/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  })

  if (!res.ok) {
    await clearTokens()
    return null
  }

  const data = await res.json()
  await storage.set(STORAGE_KEYS.JWT_ACCESS, data.access)
  return data.access
}

// ── Core fetch wrapper with auto JWT refresh ──────────────────────────────────

async function apiFetch(
  path: string,
  options: RequestInit = {},
  retry = true
): Promise<any> {
  let token = await getJWT()

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })

  // JWT expired — try refresh once
  if (res.status === 401 && retry) {
    token = await refreshAccessToken()
    if (token) return apiFetch(path, options, false)
    throw new Error('SESSION_EXPIRED')
  }

  const data = await res.json()

  if (!res.ok) {
    throw new Error(data.error || data.detail || 'API error')
  }

  return data
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export async function loginWithGoogle(googleAccessToken: string) {
  const data = await apiFetch('/auth/google/', {
    method: 'POST',
    body: JSON.stringify({ access_token: googleAccessToken }),
  })
  await saveTokens(data.access, data.refresh)
  return data  // { user, is_new_user, access, refresh }
}

export async function logout() {
  await clearTokens()
  await storage.remove(STORAGE_KEYS.USER)
  await storage.remove(STORAGE_KEYS.STYLE_PROFILE)
}

// ── User ──────────────────────────────────────────────────────────────────────

export async function getMe() {
  return apiFetch('/user/me/')
}

export async function updateSettings(settings: Record<string, any>) {
  return apiFetch('/user/settings/', {
    method: 'PATCH',
    body: JSON.stringify(settings),
  })
}

export async function saveApiKey(openaiApiKey: string, preferredModel?: string) {
  return apiFetch('/user/api-key/', {
    method: 'POST',
    body: JSON.stringify({ openai_api_key: openaiApiKey, preferred_model: preferredModel }),
  })
}

export async function deleteAccount() {
  return apiFetch('/user/', { method: 'DELETE' })
}

// ── Style Profile ─────────────────────────────────────────────────────────────

export async function getStyleProfile() {
  return apiFetch('/user/style-profile/')
}

export async function triggerStyleExtraction(googleAccessToken: string) {
  return apiFetch('/user/style-profile/', {
    method: 'POST',
    body: JSON.stringify({ access_token: googleAccessToken }),
  })
}

export async function checkStyleUpdate(googleAccessToken: string, sentEmailCount: number) {
  return apiFetch('/user/check-style-update/', {
    method: 'POST',
    body: JSON.stringify({ access_token: googleAccessToken, sent_email_count: sentEmailCount }),
  })
}

// ── Drafts ────────────────────────────────────────────────────────────────────

export interface GenerateDraftParams {
  email_thread: string
  tone: string
  variants: number
  creativity: string
  length: string
  thread_id: string
}

export async function generateDraft(params: GenerateDraftParams) {
  return apiFetch('/drafts/generate/', {
    method: 'POST',
    body: JSON.stringify(params),
  })
  // returns { variants: string[], model_used: string, tokens_used: number, draft_log_id: number }
}

export interface SendDraftParams {
  draft_log_id: number
  access_token: string
  to: string
  subject: string
  body: string
  thread_id: string
  in_reply_to: string
  references: string
}

export async function sendDraft(params: SendDraftParams) {
  const { draft_log_id, ...body } = params
  return apiFetch(`/drafts/${draft_log_id}/send/`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function discardDraft(draftLogId: number) {
  return apiFetch(`/drafts/${draftLogId}/discard/`, { method: 'POST' })
}

export async function getDraftStats() {
  return apiFetch('/drafts/stats/')
}
