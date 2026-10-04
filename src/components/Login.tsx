import { FormEvent, useState, MouseEvent } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
<<<<<<< HEAD
import { Eye, EyeOff, AlertCircle } from 'lucide-react'
import SteamMark from './SteamMark'
import { loginUser, loginWithGoogle, firebaseErrorMessage } from '../lib/authService'
=======
import { Eye, EyeOff, AlertCircle, CheckCircle2 } from 'lucide-react'
import SteamMark from './SteamMark'
import { loginUser, loginWithGoogle, resetPassword, firebaseErrorMessage } from '../lib/authService'
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
import type { UserProfile } from '../types'

interface LoginProps {
  onNavigateRegister?: () => void
  onAuthSuccess?: (profile: UserProfile) => void
}

function handleSpotlight(e: MouseEvent<HTMLDivElement>) {
  const rect = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--x', `${e.clientX - rect.left}px`)
  e.currentTarget.style.setProperty('--y', `${e.clientY - rect.top}px`)
}

const fieldMotion = {
  hidden: { opacity: 0, y: 10 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.08 * i, duration: 0.4, ease: 'easeOut' as const } }),
}

export default function Login({ onNavigateRegister, onAuthSuccess }: LoginProps) {
  const [identifier, setIdentifier] = useState('test@example.com')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
<<<<<<< HEAD
=======
  const [resetLoading, setResetLoading] = useState(false)
  const [resetSent, setResetSent] = useState(false)
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const profile = await loginUser(identifier, password)
      if (profile) onAuthSuccess?.(profile)
      // onAuthChange in App.tsx also fires as backup
    } catch (err: any) {
      console.error('Login error:', err)
      const code = err.code ?? ''
      let msg = firebaseErrorMessage(code)
      if (msg === 'Something went wrong. Please try again.' && err.message) {
        msg = err.message
      }
      setError(msg)
      setLoading(false)
    }
  }

  async function handleGoogle() {
    setGoogleLoading(true)
    setError(null)
    try {
      const profile = await loginWithGoogle()
      if (profile) onAuthSuccess?.(profile)
    } catch (err: unknown) {
      const code = (err as { code?: string }).code ?? ''
      setError(firebaseErrorMessage(code))
      setGoogleLoading(false)
    }
  }

<<<<<<< HEAD
=======
  async function handleForgotPassword(e: MouseEvent<HTMLAnchorElement>) {
    e.preventDefault()
    setResetSent(false)
    if (!identifier.trim()) {
      setError('Enter your email above, then tap "Forgot?" again.')
      return
    }
    setResetLoading(true)
    setError(null)
    try {
      await resetPassword(identifier.trim())
      setResetSent(true)
    } catch (err: unknown) {
      const code = (err as { code?: string }).code ?? ''
      setError(firebaseErrorMessage(code))
    } finally {
      setResetLoading(false)
    }
  }

>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-cream-50 lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden lg:block">
        <div
          className="food-shot absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage:
              "url('https://images.unsplash.com/photo-1614955177711-2540ad25432b?q=80&w=1600&auto=format&fit=crop')",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/75 to-ink-950/25" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink-950/40 via-transparent to-transparent" />

        <div className="relative flex h-full flex-col p-12 text-cream-50">
          <div className="flex items-center gap-2">
            <SteamMark className="h-8 w-8" glow />
            <span className="font-display text-2xl font-medium">KANA</span>
          </div>

          <div className="flex-1" />

          <div className="max-w-sm">
            <h2 className="font-display text-4xl font-medium leading-[1.15] tracking-tight">
              Real recipes.
              <br />
              Real home kitchens.
            </h2>
            <p className="mt-4 font-body text-[15px] leading-relaxed text-cream-50/90">
              Every order on KANA comes from a home cook nearby — not a commercial
              kitchen. Log in to pick up where you left off.
            </p>
          </div>

          <div className="glow-ring mt-8 rounded-2xl">
            <div className="rounded-2xl border border-cream-50/10 bg-ink-950/60 p-5 backdrop-blur-md">
              <p className="font-mono text-[10px] uppercase tracking-wider text-gold-400">
                From a customer near you
              </p>
              <p className="mt-2 font-display text-lg italic leading-snug text-cream-50/90">
                "Tasted just like my grandmother's kitchen."
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-6 py-12">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
<<<<<<< HEAD
          className="w-full max-w-sm"
=======
          className="w-full max-w-md"
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
        >
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <SteamMark className="h-7 w-7" />
            <span className="font-display text-xl font-medium text-charcoal-900">KANA</span>
          </div>

<<<<<<< HEAD
          <h1 className="font-display text-3xl font-medium tracking-tight text-charcoal-900">
            Welcome back
          </h1>
          <p className="mt-2 font-body text-[15px] text-charcoal-900/70">
            Log in to order, cook, deliver, or manage KANA.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
=======
          <h1 className="font-display text-4xl font-medium tracking-tight text-charcoal-900">
            Welcome back
          </h1>
          <p className="mt-2 font-body text-base text-charcoal-900/70">
            Log in to order, cook, deliver, or manage KANA.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
            <motion.div variants={fieldMotion} initial="hidden" animate="show" custom={0}>
              <label htmlFor="identifier" className="mb-1.5 block font-mono text-[11.5px] font-semibold uppercase tracking-widest text-charcoal-900/80">
                Email
              </label>
              <input
                id="identifier"
                type="email"
                required
                autoComplete="off"
                value={identifier}
<<<<<<< HEAD
                onChange={(e) => setIdentifier(e.target.value)}
=======
                onChange={(e) => {
                  setIdentifier(e.target.value)
                  setResetSent(false)
                }}
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                placeholder="you@example.com"
                className="input-field"
              />
            </motion.div>

            <motion.div variants={fieldMotion} initial="hidden" animate="show" custom={1}>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="block font-mono text-[11.5px] font-semibold uppercase tracking-widest text-charcoal-900/80">
                  Password
                </label>
<<<<<<< HEAD
                <a href="#" className="font-body text-[13px] font-semibold text-gold-500 hover:text-chili-500">
                  Forgot?
=======
                <a
                  href="#"
                  onClick={handleForgotPassword}
                  aria-disabled={resetLoading}
                  className="font-body text-[13px] font-semibold text-gold-500 hover:text-chili-500"
                >
                  {resetLoading ? 'Sending…' : 'Forgot?'}
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                </a>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-charcoal-600/60 hover:text-charcoal-900"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </motion.div>

<<<<<<< HEAD
=======
            {/* Reset confirmation */}
            <AnimatePresence>
              {resetSent && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex items-start gap-2 rounded-xl border border-gold-500/30 bg-gold-500/10 px-4 py-3"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gold-500" />
                  <p className="font-body text-[13px] text-charcoal-900">
                    Password reset email sent to {identifier}. Check your inbox.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
            {/* Error message */}
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex items-start gap-2 rounded-xl border border-chili-500/25 bg-chili-500/8 px-4 py-3"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-chili-500" />
                  <p className="font-body text-[13px] text-chili-500">{error}</p>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.div variants={fieldMotion} initial="hidden" animate="show" custom={2}>
              <button type="submit" disabled={loading || googleLoading} className="btn-primary mt-2">
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-950/20 border-t-ink-950" />
                    Signing in…
                  </span>
                ) : (
                  'Log in'
                )}
              </button>
            </motion.div>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-charcoal-900/10" />
            <span className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">or</span>
            <div className="h-px flex-1 bg-charcoal-900/10" />
          </div>

          <div onMouseMove={handleSpotlight} className="spotlight rounded-xl">
            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading || googleLoading}
              className="btn-secondary relative z-[2] flex items-center justify-center gap-2.5 disabled:opacity-50"
            >
              {googleLoading ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-charcoal-900/20 border-t-charcoal-900" />
              ) : (
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
                  <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.87c2.27-2.09 3.58-5.17 3.58-8.82Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.87-3.02c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.11A12 12 0 0 0 12 24Z" />
                  <path fill="#FBBC05" d="M5.27 14.27a7.2 7.2 0 0 1 0-4.54v-3.1H1.27a12 12 0 0 0 0 10.75l4-3.11Z" />
                  <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.27 6.63l4 3.1C6.22 6.86 8.87 4.75 12 4.75Z" />
                </svg>
              )}
              {googleLoading ? 'Connecting…' : 'Continue with Google'}
            </button>
          </div>

          <p className="mt-8 text-center font-body text-[14px] text-charcoal-900/65">
            New to KANA?{' '}
            <button type="button" onClick={onNavigateRegister} className="font-bold text-gold-500 hover:text-chili-500">
              Create an account
            </button>
          </p>
        </motion.div>
      </div>
    </div>
  )
}
