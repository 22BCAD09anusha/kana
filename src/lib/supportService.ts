import { auth } from './firebase'

export interface SupportMessage {
  id: string
  threadId: string
  customerId: string
  customerName: string
  customerEmail: string
  senderId: string
  senderRole: 'customer' | 'admin'
  senderName: string
  body: string
  createdAt: string | { seconds: number; nanoseconds?: number } | null
}

async function supportRequest(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const currentUser = auth.currentUser
  if (!currentUser) throw new Error('Your session expired. Sign in again.')
  const token = await currentUser.getIdToken()
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })
  const result = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('Support service route was not found. Restart or deploy the updated KANA backend.')
    }
    throw new Error(typeof result.message === 'string'
      ? result.message
      : `Support request failed (${response.status}). Please try again.`)
  }
  return result
}

export async function fetchSupportMessages(): Promise<SupportMessage[]> {
  const result = await supportRequest('/api/support/messages')
  if (!Array.isArray(result.messages)) throw new Error('The support service returned an invalid conversation.')
  return result.messages as SupportMessage[]
}

export async function sendSupportMessage(body: string): Promise<void> {
  const message = body.trim()
  if (!message) throw new Error('Write a message before sending.')
  if (message.length > 2000) throw new Error('Messages must be 2,000 characters or fewer.')

  await supportRequest('/api/support/messages', {
    method: 'POST',
    body: JSON.stringify({ message }),
  })
}
