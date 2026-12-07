import { useState } from 'react'
import { sendPasswordReset, resetErrorMessage } from '../lib/passwordReset'

interface ForgotPasswordLinkProps {
  identifier: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function ForgotPasswordLink({ identifier }: ForgotPasswordLinkProps) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [isError, setIsError] = useState(false)

  async function handleClick() {
    setMessage(null)
    const email = identifier.trim()

    if (!email) {
      setIsError(true)
      setMessage('Type your email above, then tap Forgot again.')
      return
    }
    if (!EMAIL_PATTERN.test(email)) {
      setIsError(true)
      setMessage('Password reset works with your email address.')
      return
    }

    setBusy(true)
    try {
      await sendPasswordReset(email)
      setIsError(false)
      setMessage('Reset link sent. Check your inbox and spam folder.')
    } catch (err) {
      setIsError(true)
      setMessage(resetErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        className="font-body text-[13px] font-semibold text-chili-600 hover:underline disabled:opacity-50"
      >
        {busy ? 'Sending…' : 'Forgot?'}
      </button>
      {message && (
        <p
          role="status"
          className={`mt-2 font-body text-[13px] ${isError ? 'text-chili-600' : 'text-green-700'}`}
        >
          {message}
        </p>
      )}
    </div>
  )
}