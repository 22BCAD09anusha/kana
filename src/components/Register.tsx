import { FormEvent, useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Eye, EyeOff, AlertCircle, Loader2, CheckCircle2, Upload, X } from 'lucide-react'
import SteamMark from './SteamMark'
import { UserRole, UserProfile, ROLE_OPTIONS } from '../types'
import {
  registerUser,
  logoutUser,
  firebaseErrorMessage,
  validateFssaiNumber,
  validateFssaiFile,
} from '../lib/authService'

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
  const [kitchenName, setKitchenName] = useState('')
  const [kitchenLocation, setKitchenLocation] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fssaiNumber, setFssaiNumber] = useState('')
  const [fssaiVerifying, setFssaiVerifying] = useState(false)
  const [fssaiVerified, setFssaiVerified] = useState(false)
  const [fssaiFile, setFssaiFile] = useState<File | null>(null)
  const [fssaiFileError, setFssaiFileError] = useState<string | null>(null)
  const [agreedToTerms, setAgreedToTerms] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const verifyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword

  // Simulated FSSAI number verification
  // When a valid 14-digit number is entered, show a loading spinner for ~2s then tick
  useEffect(() => {
    // Clear previous timer
    if (verifyTimerRef.current) {
      clearTimeout(verifyTimerRef.current)
      verifyTimerRef.current = null
    }
    setFssaiVerified(false)
    setFssaiVerifying(false)

    const trimmed = fssaiNumber.trim()
    if (trimmed.length === 14 && !validateFssaiNumber(trimmed)) {
      // Valid 14-digit number — start simulated verification
      setFssaiVerifying(true)
      verifyTimerRef.current = setTimeout(() => {
        setFssaiVerifying(false)
        setFssaiVerified(true)
      }, 2000)
    }

    return () => {
      if (verifyTimerRef.current) clearTimeout(verifyTimerRef.current)
    }
  }, [fssaiNumber])

  function handleFssaiFileChange(file: File | null) {
    if (!file) {
      setFssaiFile(null)
      setFssaiFileError(null)
      return
    }
    const err = validateFssaiFile(file)
    setFssaiFileError(err)
    setFssaiFile(err ? null : file)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (passwordsMismatch || !agreedToTerms) return
    if (role === 'cook' && kitchenName.trim().length === 0) return
    // If they typed an FSSAI number but it's still verifying, wait
    if (fssaiVerifying) return

    setLoading(true)
    setError(null)

    try {
      await registerUser(
        name,
        identifier,
        password,
        role,
        fssaiNumber || undefined,
        fssaiFile,
        role === 'cook' ? kitchenName.trim() : undefined,
        role === 'cook' ? kitchenLocation.trim() || undefined : undefined,
      )
      await logoutUser()
      if (onNavigateLogin) onNavigateLogin()
    } catch (err: unknown) {
      const code = (err as { code?: string }).code ?? ''
      const message = (err as { message?: string }).message ?? ''
      // FSSAI validation errors carry their own human-readable message
      setError(code.startsWith('fssai/') ? message : firebaseErrorMessage(code))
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
          className="w-full max-w-md"
        >
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <SteamMark className="h-7 w-7" />
            <span className="font-display text-xl font-medium text-charcoal-900">KANA</span>
          </div>

          <h1 className="font-display text-4xl font-medium tracking-tight text-charcoal-900">
            Create your account
          </h1>
          <p className="mt-2 font-body text-base text-charcoal-900/70">
            Join KANA as a customer, cook, delivery partner, or admin.
          </p>


          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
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
                      Kitchen details
                    </p>

                    <div className="mt-3">
                      <label htmlFor="kitchen-name" className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wide text-charcoal-900/70">
                        Kitchen name
                      </label>
                      <input
                        id="kitchen-name"
                        type="text"
                        required={role === 'cook'}
                        value={kitchenName}
                        onChange={(e) => setKitchenName(e.target.value)}
                        placeholder="e.g. Veena's Kitchen"
                        className="input-field"
                      />
                      <p className="mt-1 font-body text-[12px] text-charcoal-900/50">
                        This is what customers will see instead of your personal name.
                      </p>
                    </div>

                    <div className="mt-3">
                      <label htmlFor="kitchen-location" className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wide text-charcoal-900/70">
                        Area / neighborhood
                      </label>
                      <input
                        id="kitchen-location"
                        type="text"
                        value={kitchenLocation}
                        onChange={(e) => setKitchenLocation(e.target.value)}
                        placeholder="e.g. Indiranagar, Bengaluru"
                        className="input-field"
                      />
                      <p className="mt-1 font-body text-[12px] text-charcoal-900/50">
                        Used to show your kitchen to nearby customers. You can update this later.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl border border-dashed border-gold-500/40 bg-cream-100 p-4">
                    <p className="font-mono text-[11px] uppercase tracking-wide text-charcoal-900/80">
                      FSSAI verification <span className="text-gold-500 normal-case">(optional)</span>
                    </p>
                    <p className="mt-1 font-body text-[13px] text-charcoal-900/60">
                      Adding your FSSAI license earns a verified badge on your kitchen — customers trust verified cooks more. You can always add it later.
                    </p>

                    <div className="mt-3">
                      <label htmlFor="fssai-number" className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wide text-charcoal-900/70">
                        FSSAI license number
                      </label>
                      <div className="relative">
                        <input
                          id="fssai-number"
                          type="text"
                          inputMode="numeric"
                          maxLength={14}
                          value={fssaiNumber}
                          onChange={(e) => setFssaiNumber(e.target.value.replace(/\D/g, ''))}
                          placeholder="14-digit number (optional)"
                          className="input-field pr-10"
                        />
                        {/* Verification status indicator */}
                        <div className="absolute right-3 top-1/2 -translate-y-1/2">
                          <AnimatePresence mode="wait">
                            {fssaiVerifying && (
                              <motion.div
                                key="verifying"
                                initial={{ opacity: 0, scale: 0.5 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.5 }}
                                transition={{ duration: 0.2 }}
                              >
                                <Loader2 className="h-4 w-4 animate-spin text-gold-500" />
                              </motion.div>
                            )}
                            {fssaiVerified && (
                              <motion.div
                                key="verified"
                                initial={{ opacity: 0, scale: 0.5 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.5 }}
                                transition={{ type: 'spring', stiffness: 300, damping: 15 }}
                              >
                                <CheckCircle2 className="h-4 w-4 text-green-500" />
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                      {/* Status text below the input */}
                      <AnimatePresence mode="wait">
                        {fssaiVerifying && (
                          <motion.p
                            key="verifying-text"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="mt-1.5 font-body text-[12px] text-gold-500"
                          >
                            Verifying FSSAI number…
                          </motion.p>
                        )}
                        {fssaiVerified && (
                          <motion.p
                            key="verified-text"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="mt-1.5 flex items-center gap-1 font-body text-[12px] font-semibold text-green-600"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            FSSAI Verified
                          </motion.p>
                        )}
                        {fssaiNumber.length > 0 && !fssaiVerifying && !fssaiVerified && validateFssaiNumber(fssaiNumber) && (
                          <motion.p
                            key="error-text"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="mt-1.5 font-body text-[12px] text-chili-500"
                          >
                            {validateFssaiNumber(fssaiNumber)}
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Certificate photo — optional, independent of number verification */}
                    <div className="mt-4">
                      <label htmlFor="fssai-file" className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wide text-charcoal-900/70">
                        Certificate photo <span className="text-charcoal-900/40 normal-case">(optional)</span>
                      </label>
                      {fssaiFile ? (
                        <div className="flex items-center justify-between rounded-lg border border-charcoal-900/15 bg-white px-3 py-2">
                          <span className="truncate font-body text-[13px] text-charcoal-900">{fssaiFile.name}</span>
                          <button
                            type="button"
                            onClick={() => handleFssaiFileChange(null)}
                            className="ml-2 text-charcoal-600/60 hover:text-charcoal-900"
                            aria-label="Remove file"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-charcoal-900/15 bg-white py-2 font-body text-[13px] font-semibold text-charcoal-900 transition hover:border-gold-500/50">
                          <Upload className="h-4 w-4" />
                          Choose file (JPG, PNG, WEBP, or PDF)
                          <input
                            id="fssai-file"
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            className="hidden"
                            onChange={(e) => handleFssaiFileChange(e.target.files?.[0] ?? null)}
                          />
                        </label>
                      )}
                      {fssaiFileError && (
                        <p className="mt-1.5 font-body text-[12px] text-chili-500">{fssaiFileError}</p>
                      )}
                    </div>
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
              disabled={!agreedToTerms || loading || fssaiVerifying}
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

        <div className="relative flex h-full flex-col p-12 text-cream-50">
          <div className="flex items-center gap-2">
            <SteamMark className="h-8 w-8" glow />
            <span className="font-display text-2xl font-medium">KANA</span>
          </div>

          <div className="flex-1" />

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
        </div>
      </div>
    </div>
  )
}
