import { FormEvent, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Eye, EyeOff, Upload, X, AlertCircle } from 'lucide-react'
import SteamMark from './SteamMark'
import { UserRole, UserProfile, ROLE_OPTIONS } from '../types'
<<<<<<< HEAD
import { registerUser, logoutUser, firebaseErrorMessage } from '../lib/authService'
=======
import {
  registerUser,
  logoutUser,
  firebaseErrorMessage,
  validateFssaiNumber,
  validateFssaiFile,
} from '../lib/authService'
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44

interface RegisterProps {
  onNavigateLogin?: () => void
  onAuthSuccess?: (profile: UserProfile) => void
}

const fieldMotion = {
  hidden: { opacity: 0, y: 10 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.06 * i, duration: 0.4, ease: 'easeOut' as const } }),
}

export default function Register({ onNavigateLogin, onAuthSuccess }: RegisterProps) {
  const [role, setRole] = useState<UserRole>('customer')
  const [name, setName] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fssaiFile, setFssaiFile] = useState<File | null>(null)
<<<<<<< HEAD
=======
  const [fssaiNumber, setFssaiNumber] = useState('')
  const [fssaiFileError, setFssaiFileError] = useState<string | null>(null)
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  const [agreedToTerms, setAgreedToTerms] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword
<<<<<<< HEAD

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (passwordsMismatch || !agreedToTerms) return
=======
  const cookNeedsFssai = role === 'cook' && (!fssaiFile || !fssaiNumber.trim())

  function handleFileChange(file: File | null) {
    setFssaiFileError(null)
    if (file) {
      const err = validateFssaiFile(file)
      if (err) {
        setFssaiFileError(err)
        setFssaiFile(null)
        return
      }
    }
    setFssaiFile(file)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (passwordsMismatch || !agreedToTerms || cookNeedsFssai) return
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44

    setLoading(true)
    setError(null)

    try {
<<<<<<< HEAD
      await registerUser(name, identifier, password, role, fssaiFile)
=======
      await registerUser(name, identifier, password, role, fssaiFile, fssaiNumber)
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
      await logoutUser()
      if (onNavigateLogin) onNavigateLogin()
    } catch (err: unknown) {
      const code = (err as { code?: string }).code ?? ''
<<<<<<< HEAD
      setError(firebaseErrorMessage(code))
=======
      const message = (err as { message?: string }).message ?? ''
      // FSSAI validation errors carry their own human-readable message
      setError(code.startsWith('fssai/') ? message : firebaseErrorMessage(code))
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
      setLoading(false)
    }
  }

  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-cream-50 lg:grid-cols-2">
      {/* Form panel */}
      <div className="order-2 flex items-center justify-center px-6 py-12 lg:order-1">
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
            Create your account
          </h1>
          <p className="mt-2 font-body text-[15px] text-charcoal-900/70">
=======
          <h1 className="font-display text-4xl font-medium tracking-tight text-charcoal-900">
            Create your account
          </h1>
          <p className="mt-2 font-body text-base text-charcoal-900/70">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
            Join KANA as a customer, cook, delivery partner, or admin.
          </p>


<<<<<<< HEAD
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
=======
          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
            <motion.div variants={fieldMotion} initial="hidden" animate="show" custom={0}>
              <label htmlFor="name" className="mb-1.5 block font-mono text-[11.5px] font-semibold uppercase tracking-widest text-charcoal-900/80">
                Full name
              </label>
              <input
                id="name"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ananya Rao"
                className="input-field"
              />
            </motion.div>

            <motion.div variants={fieldMotion} initial="hidden" animate="show" custom={1}>
              <label htmlFor="reg-identifier" className="mb-1.5 block font-mono text-[11.5px] font-semibold uppercase tracking-widest text-charcoal-900/80">
                Email
              </label>
              <input
                id="reg-identifier"
                type="email"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com"
                className="input-field"
              />
            </motion.div>

            <motion.div variants={fieldMotion} initial="hidden" animate="show" custom={2} className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-password" className="mb-1.5 block font-mono text-[11.5px] font-semibold uppercase tracking-widest text-charcoal-900/80">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="input-field pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-charcoal-600/60 hover:text-charcoal-900"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="confirm-password" className="mb-1.5 block font-mono text-[11.5px] font-semibold uppercase tracking-widest text-charcoal-900/80">
                  Confirm
                </label>
                <input
                  id="confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field"
                />
              </div>
            </motion.div>
<<<<<<< HEAD
            
=======

>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
            <motion.div variants={fieldMotion} initial="hidden" animate="show" custom={3}>
              <label htmlFor="role" className="mb-1.5 block font-mono text-[11.5px] font-semibold uppercase tracking-widest text-charcoal-900/80">
                Account Type
              </label>
              <select
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="input-field cursor-pointer"
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </motion.div>
            {passwordsMismatch && (
              <p className="-mt-2 font-body text-[13px] text-chili-500">Passwords don't match yet.</p>
            )}

            <AnimatePresence>
              {role === 'cook' && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                  className="glow-ring overflow-hidden rounded-xl"
                >
                  <div className="rounded-xl border border-dashed border-gold-500/40 bg-cream-100 p-4">
                    <p className="font-mono text-[11px] uppercase tracking-wide text-charcoal-900/80">
<<<<<<< HEAD
                      FSSAI certificate <span className="text-charcoal-600/60 normal-case">(optional)</span>
                    </p>
                    <p className="mt-1 font-body text-[13px] text-charcoal-900/60">
                      Kitchens with a verified FSSAI certificate get a trust badge on their profile.
                    </p>

=======
                      FSSAI certificate <span className="text-chili-500 normal-case">(required)</span>
                    </p>
                    <p className="mt-1 font-body text-[13px] text-charcoal-900/60">
                      Home cooks must provide a valid FSSAI license number and certificate before they can list a kitchen.
                    </p>

                    <div className="mt-3">
                      <label htmlFor="fssai-number" className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wide text-charcoal-900/70">
                        FSSAI license number
                      </label>
                      <input
                        id="fssai-number"
                        type="text"
                        inputMode="numeric"
                        maxLength={14}
                        value={fssaiNumber}
                        onChange={(e) => setFssaiNumber(e.target.value.replace(/\D/g, ''))}
                        placeholder="14-digit number"
                        className="input-field"
                      />
                      {fssaiNumber.length > 0 && validateFssaiNumber(fssaiNumber) && (
                        <p className="mt-1 font-body text-[12px] text-chili-500">{validateFssaiNumber(fssaiNumber)}</p>
                      )}
                    </div>

>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                    {fssaiFile ? (
                      <div className="mt-3 flex items-center justify-between rounded-lg bg-white px-3 py-2">
                        <span className="truncate font-body text-[13px] text-charcoal-900">{fssaiFile.name}</span>
                        <button
                          type="button"
<<<<<<< HEAD
                          onClick={() => setFssaiFile(null)}
=======
                          onClick={() => handleFileChange(null)}
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                          className="ml-2 text-charcoal-600/60 hover:text-charcoal-900"
                          aria-label="Remove file"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-charcoal-900/15 bg-white py-2.5 font-body text-[13px] font-semibold text-charcoal-900 transition hover:border-gold-500/50 hover:bg-cream-50">
                        <Upload className="h-4 w-4" />
                        Upload certificate
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="hidden"
<<<<<<< HEAD
                          onChange={(e) => setFssaiFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    )}
=======
                          onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    )}
                    {fssaiFileError && (
                      <p className="mt-2 font-body text-[12px] text-chili-500">{fssaiFileError}</p>
                    )}
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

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

            <label className="flex items-start gap-2.5 pt-1">
              <input
                type="checkbox"
                checked={agreedToTerms}
                onChange={(e) => setAgreedToTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-charcoal-900/30 text-gold-500 focus:ring-gold-400"
              />
              <span className="font-body text-[13px] leading-snug text-charcoal-900/70">
                I agree to KANA's Terms of Service and Privacy Policy.
              </span>
            </label>

            <button
              type="submit"
<<<<<<< HEAD
              disabled={!agreedToTerms || loading}
=======
              disabled={!agreedToTerms || loading || cookNeedsFssai}
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
              className="btn-primary mt-1"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-950/20 border-t-ink-950" />
                  Creating account…
                </span>
              ) : (
                'Create account'
              )}
            </button>
          </form>

          <p className="mt-6 text-center font-body text-[14px] text-charcoal-900/65">
            Already on KANA?{' '}
            <button type="button" onClick={onNavigateLogin} className="font-bold text-gold-500 hover:text-chili-500">
              Log in
            </button>
          </p>
        </motion.div>
      </div>

      {/* Brand panel */}
      <div className="relative order-1 hidden overflow-hidden lg:order-2 lg:block">
        <div
          className="food-shot absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage:
              "url('https://images.unsplash.com/photo-1599488292666-5fd16f034acd?q=80&w=1600&auto=format&fit=crop')",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950 via-ink-950/70 to-ink-950/30" />
        <div className="absolute inset-0 bg-gradient-to-l from-ink-950/40 via-transparent to-transparent" />

        <div className="relative flex h-full flex-col justify-between p-12 text-cream-50">
          <div className="flex items-center gap-2">
            <SteamMark className="h-8 w-8" glow />
            <span className="font-display text-2xl font-medium">KANA</span>
          </div>

          <div className="max-w-sm">
            <h2 className="font-display text-4xl font-medium leading-[1.15] tracking-tight">
              Bring your kitchen
              <br />
              to the neighborhood.
            </h2>
            <p className="mt-4 font-body text-[15px] leading-relaxed text-cream-50/90">
              Whether you're ordering dinner, running a home kitchen, delivering
              orders, or keeping KANA running — it starts with an account.
            </p>
          </div>

          <div />
        </div>
      </div>
    </div>
  )
}
