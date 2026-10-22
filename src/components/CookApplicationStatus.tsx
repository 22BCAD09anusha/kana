import { useEffect, useState } from 'react'
import { Clock3, FileCheck2, LogOut, ShieldAlert } from 'lucide-react'
import { logoutUser, resubmitCookApplication } from '../lib/authService'
import type { UserProfile } from '../types'

export default function CookApplicationStatus({ profile }: { profile: UserProfile }) {
  const [loggingOut, setLoggingOut] = useState(false)
  const [currentProfile, setCurrentProfile] = useState(profile)
  const [fssaiNumber, setFssaiNumber] = useState(profile.fssaiNumber ?? '')
  const [certificate, setCertificate] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rejected = currentProfile.verificationStatus === 'rejected'

  useEffect(() => {
    setCurrentProfile(profile)
    setFssaiNumber(profile.fssaiNumber ?? '')
  }, [profile])

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logoutUser()
    } finally {
      setLoggingOut(false)
    }
  }

  async function handleResubmit() {
    if (!certificate || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const updated = await resubmitCookApplication(currentProfile.uid, fssaiNumber, certificate)
      setCurrentProfile(updated)
      setCertificate(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not resubmit your FSSAI documents.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-cream-50 px-5 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-charcoal-900/10 bg-white p-7 shadow-sm sm:p-9">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gold-400/15 text-gold-600">
          {rejected ? <ShieldAlert className="h-6 w-6" /> : <Clock3 className="h-6 w-6" />}
        </div>
        <p className="mt-5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-charcoal-900/45">
          KANA cook application
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-charcoal-900">
          {rejected ? 'Update your FSSAI documents' : 'Your application is under review'}
        </h1>
        <p className="mt-3 font-body text-sm leading-relaxed text-charcoal-900/65">
          {rejected
            ? 'The Admin could not approve your FSSAI application yet. Your cook tools stay locked until the required documents are corrected and approved.'
            : 'The Admin is reviewing your FSSAI number and certificate. You can sign in to check this page, but kitchen and selling features remain locked until approval.'}
        </p>
        {currentProfile.fssaiReviewNote && rejected && (
          <div className="mt-5 rounded-xl border border-chili-500/15 bg-chili-500/5 p-4">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-chili-600">Admin note</p>
            <p className="mt-1 font-body text-sm text-charcoal-900/75">{currentProfile.fssaiReviewNote}</p>
          </div>
        )}
        {rejected ? (
          <div className="mt-5 space-y-3 rounded-xl border border-charcoal-900/10 bg-cream-50 p-4">
            <label className="block font-body text-xs font-semibold text-charcoal-900/70" htmlFor="cook-fssai-number">FSSAI license number</label>
            <input
              id="cook-fssai-number"
              value={fssaiNumber}
              onChange={(event) => setFssaiNumber(event.target.value.replace(/\D/g, '').slice(0, 14))}
              inputMode="numeric"
              maxLength={14}
              className="w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-sm"
            />
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-charcoal-900/20 bg-white px-3 py-2.5 font-body text-xs font-semibold text-charcoal-900/70">
              <FileCheck2 className="h-4 w-4" />
              {certificate?.name ?? 'Choose updated FSSAI certificate'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(event) => setCertificate(event.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              disabled={submitting || fssaiNumber.length !== 14 || !certificate}
              onClick={() => void handleResubmit()}
              className="rounded-xl bg-charcoal-900 px-4 py-2.5 font-body text-sm font-semibold text-white disabled:opacity-45"
            >
              {submitting ? 'Submitting…' : 'Resubmit for Admin review'}
            </button>
            {error && <p className="font-body text-xs text-chili-600">{error}</p>}
          </div>
        ) : currentProfile.fssaiNumber && (
          <p className="mt-5 font-body text-xs text-charcoal-900/45">Submitted license: {currentProfile.fssaiNumber}</p>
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
