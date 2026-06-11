const GMAIL_BASE = 'https://www.googleapis.com/gmail/v1/users/me'

async function gmailFetch(path: string, token: string, options: RequestInit = {}) {
  const res = await fetch(`${GMAIL_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error?.message || 'Gmail API error')
  }
  return res.json()
}

export async function getUserProfile(token: string) {
  const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  })
  return res.json()
}

export async function getSentEmails(token: string, maxResults = 100) {
  const data = await gmailFetch(
    `/messages?labelIds=SENT&maxResults=${maxResults}`,
    token
  )
  return data.messages || []
}

export async function getSentEmailCount(token: string): Promise<number> {
  const data = await gmailFetch('/labels/SENT', token)
  return data.messagesTotal || 0
}

export async function getEmailMessage(token: string, messageId: string) {
  return gmailFetch(`/messages/${messageId}?format=full`, token)
}

export async function getEmailThread(token: string, threadId: string) {
  return gmailFetch(`/threads/${threadId}?format=full`, token)
}

export function extractEmailBody(message: any): string {
  const payload = message.payload
  if (!payload) return ''

  const getTextFromPart = (part: any): string => {
    if (part.mimeType === 'text/plain' && part.body?.data) {
      return atob(part.body.data.replace(/-/g, '+').replace(/_/g, '/'))
    }
    if (part.parts) {
      return part.parts.map(getTextFromPart).join('\n')
    }
    return ''
  }

  return getTextFromPart(payload).trim()
}

export function extractHeader(message: any, name: string): string {
  const headers = message.payload?.headers || []
  return headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || ''
}

export async function sendEmail(
  token: string,
  to: string,
  subject: string,
  body: string,
  threadId: string,
  inReplyTo: string,
  references: string
) {
  const replySubject = subject.startsWith('Re:') ? subject : `Re: ${subject}`
  const emailLines = [
    `To: ${to}`,
    `Subject: ${replySubject}`,
    `In-Reply-To: ${inReplyTo}`,
    `References: ${references}`,
    `Content-Type: text/plain; charset=utf-8`,
    ``,
    body,
  ]
  const raw = btoa(unescape(encodeURIComponent(emailLines.join('\r\n'))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

  return gmailFetch('/messages/send', token, {
    method: 'POST',
    body: JSON.stringify({ raw, threadId }),
  })
}

export async function fetchSentEmailBodies(token: string, count = 50): Promise<string[]> {
  const messages = await getSentEmails(token, count)
  const bodies: string[] = []
  for (const msg of messages.slice(0, 30)) {
    try {
      const full = await getEmailMessage(token, msg.id)
      const body = extractEmailBody(full)
      if (body && body.length > 20) bodies.push(body)
    } catch {}
  }
  return bodies
}
