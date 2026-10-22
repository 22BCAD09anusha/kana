import { useState } from 'react'
import { LogOut, ShieldAlert } from 'lucide-react'
import { logoutUser } from '../lib/authService'
import type { UserProfile } from '../types'

export default function AccountStatus({ profile }: { profile: UserProfile }) {
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logoutUser()
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-cream-50 px-5 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-charcoal-900/10 bg-white p-7 shadow-sm sm:p-9">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-chili-500/10 text-chili-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <p className="mt-5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-charcoal-900/45">
          KANA account access
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-charcoal-900">Access temporarily paused</h1>
        <p className="mt-3 font-body text-sm leading-relaxed text-charcoal-900/65">
          KANA support paused this account after a review. Account features remain unavailable while it is blocked.
        </p>
        {profile.accountStatusReason && (
          <div className="mt-5 rounded-xl border border-chili-500/15 bg-chili-500/5 p-4">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-chili-600">Admin note</p>
            <p className="mt-1 font-body text-sm text-charcoal-900/75">{profile.accountStatusReason}</p>
          </div>
        )}
        <button
          type="button"
          disabled={loggingOut}
          onClick={() => void handleLogout()}
          className="mt-7 inline-flex items-center gap-2 rounded-xl border border-charcoal-900/10 px-4 py-2.5 font-body text-sm font-semibold text-charcoal-900/75 transition hover:bg-cream-50 disabled:opacity-50"
        >
          <LogOut className="h-4 w-4" />
          {loggingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </section>
    </main>
  )
}
