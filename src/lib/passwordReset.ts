import { sendPasswordResetEmail } from 'firebase/auth'
import { auth } from './firebase'

// Sends Firebase's password reset email to the given address.
export async function sendPasswordReset(email: string): Promise<void> {
  const trimmed = email.trim()
  if (!trimmed) {
    throw new Error('Enter your email address first.')
  }
  await sendPasswordResetEmail(auth, trimmed)
}

// Turns Firebase error codes into messages a customer can act on.
export function resetErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ''
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/missing-email':
      return 'Enter your email address first.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.'
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.'
    default:
      // auth/user-not-found is deliberately hidden so the page doesn't reveal
      // which emails have accounts.
      return 'If an account exists for this email, a reset link has been sent. Check your inbox and spam folder.'
  }
}