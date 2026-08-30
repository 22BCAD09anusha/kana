import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { LogOut, ShoppingBag, ChefHat, Bike, Shield, CheckCircle2, Clock, ExternalLink, ShoppingCart, X } from 'lucide-react'
import SteamMark from './SteamMark'
import CustomerDashboard from './CustomerDashboard'
import { logoutUser } from '../lib/authService'
import type { UserProfile } from '../types'

interface DashboardProps {
  profile: UserProfile
}

const ROLE_CONFIG = {
  customer: {
    label: 'Customer',
    icon: ShoppingBag,
    color: 'from-gold-400 to-gold-500',
    bg: 'bg-gold-400/10',
    text: 'text-gold-600',
    border: 'border-gold-400/30',
    tagline: 'Order from home kitchens near you.',
    stats: [
      { label: 'Orders placed', value: '0' },
      { label: 'Kitchens tried', value: '0' },
      { label: 'Km of food delivered', value: '0' },
    ],
  },
  cook: {
    label: 'Home Cook',
    icon: ChefHat,
    color: 'from-chili-500 to-gold-500',
    bg: 'bg-chili-500/10',
    text: 'text-chili-500',
    border: 'border-chili-500/30',
    tagline: 'Share your kitchen with the neighborhood.',
    stats: [
      { label: 'Dishes listed', value: '0' },
      { label: 'Orders received', value: '0' },
      { label: 'Rating', value: '—' },
    ],
  },
  delivery: {
    label: 'Delivery Partner',
    icon: Bike,
    color: 'from-gold-500 to-gold-300',
    bg: 'bg-gold-500/10',
    text: 'text-gold-500',
    border: 'border-gold-500/30',
    tagline: 'Connect kitchens to customers.',
    stats: [
      { label: 'Deliveries made', value: '0' },
      { label: 'Km covered', value: '0' },
      { label: 'Rating', value: '—' },
    ],
  },
  admin: {
    label: 'Admin',
    icon: Shield,
    color: 'from-charcoal-900 to-charcoal-600',
    bg: 'bg-charcoal-900/10',
    text: 'text-charcoal-900',
    border: 'border-charcoal-900/20',
    tagline: 'Keep KANA running smoothly.',
    stats: [
      { label: 'Total users', value: '—' },
      { label: 'Active orders', value: '—' },
      { label: 'Platform uptime', value: '99.9%' },
    ],
  },
}

const cardMotion = {
  hidden: { opacity: 0, y: 20 },
  show: (i: number) => ({
    opacity: 1, y: 0,
    transition: { delay: 0.08 * i, duration: 0.45, ease: 'easeOut' as const },
  }),
}

export default function Dashboard({ profile }: DashboardProps) {
  const [loggingOut, setLoggingOut] = useState(false)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  
  // Prevent body scroll when profile is open
  useEffect(() => {
    if (isProfileOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = 'unset'
    }
    return () => { document.body.style.overflow = 'unset' }
  }, [isProfileOpen])

  const config = ROLE_CONFIG[profile.role]
  const RoleIcon = config.icon
  const initials = profile.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  async function handleLogout() {
    setLoggingOut(true)
    await logoutUser()
  }

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="min-h-screen bg-cream-50">
      {/* ── Top nav ── */}
      <header className="sticky top-0 z-40 border-b border-charcoal-900/8 bg-cream-50/80 backdrop-blur-md">
<<<<<<< HEAD
        <div className="flex w-full items-center justify-between px-5 py-4 sm:px-8 sm:py-5 md:px-12 lg:px-16 xl:px-20 2xl:px-28">
          <div className="flex items-center gap-3">
            <SteamMark className="h-9 w-9 sm:h-10 sm:w-10" />
            <span className="font-display text-2xl font-semibold text-charcoal-900 sm:text-3xl">KANA</span>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            {profile.role === 'customer' && (
              <button className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white border border-charcoal-900/10 text-charcoal-900/80 shadow-sm transition hover:text-chili-500 hover:border-chili-500/30 sm:h-12 sm:w-12">
                <ShoppingCart className="h-6 w-6" />
                <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-chili-500 font-mono text-[10px] font-bold text-white shadow-sm">
=======
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <SteamMark className="h-7 w-7" />
            <span className="font-display text-xl font-medium text-charcoal-900">KANA</span>
          </div>

          <div className="flex items-center gap-4">
            {profile.role === 'customer' && (
              <button className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white border border-charcoal-900/10 text-charcoal-900/80 shadow-sm transition hover:text-chili-500 hover:border-chili-500/30">
                <ShoppingCart className="h-5 w-5" />
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-chili-500 font-mono text-[9px] font-bold text-white shadow-sm">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                  2
                </span>
              </button>
            )}
            
            {/* Avatar */}
            <button 
              onClick={() => setIsProfileOpen(true)}
<<<<<<< HEAD
              className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-gold-400 to-gold-600 font-body text-base font-bold text-ink-950 shadow-md transition hover:scale-105 sm:h-12 sm:w-12 sm:text-lg"
=======
              className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-gold-400 to-gold-600 font-body text-[14px] font-bold text-ink-950 shadow-md transition hover:scale-105"
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
            >
              {initials}
            </button>
          </div>
        </div>
      </header>

      {/* ── Main Content ── */}
      {profile.role === 'customer' ? (
        <CustomerDashboard profile={profile} />
      ) : (
<<<<<<< HEAD
        <main className="w-full px-5 py-8 sm:px-8 sm:py-10 md:px-12 lg:px-16 xl:px-20 2xl:px-28">
=======
        <main className="mx-auto max-w-5xl px-6 py-10">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
          {/* ── Hero welcome ── */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
<<<<<<< HEAD
            className="relative mb-8 overflow-hidden rounded-2xl bg-ink-950 p-8 text-cream-50 sm:p-10"
=======
            className="relative mb-8 overflow-hidden rounded-2xl bg-ink-950 p-8 text-cream-50"
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
          >
            {/* Background gradient orb */}
            <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-gradient-to-br from-gold-400/25 to-transparent blur-3xl" />
            <div className="pointer-events-none absolute -bottom-8 left-24 h-48 w-48 rounded-full bg-gradient-to-tr from-chili-500/15 to-transparent blur-2xl" />

            <div className="relative">
<<<<<<< HEAD
              <p className="font-mono text-xs uppercase tracking-widest text-gold-400/80">
                {greeting}
              </p>
              <h1 className="mt-1.5 font-display text-4xl font-medium tracking-tight sm:text-5xl">
                {profile.name} 👋
              </h1>
              <p className="mt-2 font-body text-base text-cream-50/70 sm:text-lg">{config.tagline}</p>

              {/* Role badge */}
              <div className={`mt-5 inline-flex items-center gap-2 rounded-full border ${config.border} ${config.bg} px-4 py-1.5`}>
                <RoleIcon className={`h-4 w-4 ${config.text}`} />
                <span className={`font-mono text-xs font-semibold uppercase tracking-widest ${config.text}`}>
=======
              <p className="font-mono text-[11px] uppercase tracking-widest text-gold-400/80">
                {greeting}
              </p>
              <h1 className="mt-1.5 font-display text-4xl font-medium tracking-tight">
                {profile.name} 👋
              </h1>
              <p className="mt-2 font-body text-[15px] text-cream-50/70">{config.tagline}</p>

              {/* Role badge */}
              <div className={`mt-5 inline-flex items-center gap-2 rounded-full border ${config.border} ${config.bg} px-4 py-1.5`}>
                <RoleIcon className={`h-3.5 w-3.5 ${config.text}`} />
                <span className={`font-mono text-[11px] font-semibold uppercase tracking-widest ${config.text}`}>
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                  {config.label}
                </span>
              </div>
            </div>
          </motion.div>

          {/* ── Stats row ── */}
          <div className="mb-6 grid grid-cols-3 gap-4">
            {config.stats.map((stat, i) => (
              <motion.div
                key={stat.label}
                variants={cardMotion}
                initial="hidden"
                animate="show"
                custom={i + 1}
<<<<<<< HEAD
                className="rounded-2xl border border-charcoal-900/8 bg-white p-5 shadow-sm sm:p-6"
              >
                <p className="font-display text-3xl font-medium text-charcoal-900 sm:text-4xl">{stat.value}</p>
                <p className="mt-1 font-mono text-xs uppercase tracking-wide text-charcoal-900/50">
=======
                className="rounded-2xl border border-charcoal-900/8 bg-white p-5 shadow-sm"
              >
                <p className="font-display text-3xl font-medium text-charcoal-900">{stat.value}</p>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-wide text-charcoal-900/50">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                  {stat.label}
                </p>
              </motion.div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Account card */}
            <motion.div
              variants={cardMotion}
              initial="hidden"
              animate="show"
              custom={4}
<<<<<<< HEAD
              className="rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm sm:p-7"
            >
              <p className="font-mono text-xs uppercase tracking-widest text-charcoal-900/50">
=======
              className="rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm"
            >
              <p className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                Account details
              </p>
              <div className="mt-4 space-y-3">
                <div>
<<<<<<< HEAD
                  <p className="font-mono text-[11px] uppercase tracking-wide text-charcoal-900/40">Name</p>
                  <p className="mt-0.5 font-body text-base font-semibold text-charcoal-900">{profile.name}</p>
                </div>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wide text-charcoal-900/40">Email</p>
                  <p className="mt-0.5 font-body text-base text-charcoal-900">{profile.email}</p>
                </div>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wide text-charcoal-900/40">Role</p>
                  <p className={`mt-0.5 font-body text-base font-semibold ${config.text}`}>{config.label}</p>
=======
                  <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">Name</p>
                  <p className="mt-0.5 font-body text-[15px] font-semibold text-charcoal-900">{profile.name}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">Email</p>
                  <p className="mt-0.5 font-body text-[15px] text-charcoal-900">{profile.email}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">Role</p>
                  <p className={`mt-0.5 font-body text-[15px] font-semibold ${config.text}`}>{config.label}</p>
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                </div>
              </div>
            </motion.div>

            {/* FSSAI card — cooks only */}
            {profile.role === 'cook' ? (
              <motion.div
                variants={cardMotion}
                initial="hidden"
                animate="show"
                custom={5}
<<<<<<< HEAD
                className="rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm sm:p-7"
              >
                <p className="font-mono text-xs uppercase tracking-widest text-charcoal-900/50">
=======
                className="rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm"
              >
                <p className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                  FSSAI Certificate
                </p>

                {profile.fssaiUrl ? (
                  <div className="mt-4">
                    <div className="flex items-center gap-2">
                      {profile.fssaiVerified ? (
                        <>
                          <CheckCircle2 className="h-5 w-5 text-green-500" />
<<<<<<< HEAD
                          <span className="font-body text-base font-semibold text-green-600">Verified</span>
=======
                          <span className="font-body text-[14px] font-semibold text-green-600">Verified</span>
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                        </>
                      ) : (
                        <>
                          <Clock className="h-5 w-5 text-gold-500" />
<<<<<<< HEAD
                          <span className="font-body text-base font-semibold text-gold-600">Under review</span>
                        </>
                      )}
                    </div>
                    <p className="mt-2 font-body text-sm text-charcoal-900/60">
=======
                          <span className="font-body text-[14px] font-semibold text-gold-600">Under review</span>
                        </>
                      )}
                    </div>
                    <p className="mt-2 font-body text-[13px] text-charcoal-900/60">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                      {profile.fssaiVerified
                        ? 'Your kitchen displays a verified trust badge.'
                        : 'Your certificate has been uploaded and is being reviewed by our team.'}
                    </p>
                    <a
                      href={profile.fssaiUrl}
                      target="_blank"
                      rel="noopener noreferrer"
<<<<<<< HEAD
                      className="mt-4 inline-flex items-center gap-1.5 font-body text-sm font-semibold text-gold-600 hover:text-chili-500"
                    >
                      View uploaded certificate
                      <ExternalLink className="h-4 w-4" />
=======
                      className="mt-4 inline-flex items-center gap-1.5 font-body text-[13px] font-semibold text-gold-600 hover:text-chili-500"
                    >
                      View uploaded certificate
                      <ExternalLink className="h-3.5 w-3.5" />
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                    </a>
                  </div>
                ) : (
                  <div className="mt-4">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-charcoal-900/20" />
<<<<<<< HEAD
                      <span className="font-body text-base text-charcoal-900/50">Not uploaded</span>
                    </div>
                    <p className="mt-2 font-body text-sm text-charcoal-900/60">
=======
                      <span className="font-body text-[14px] text-charcoal-900/50">Not uploaded</span>
                    </div>
                    <p className="mt-2 font-body text-[13px] text-charcoal-900/60">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                      Uploading a valid FSSAI certificate adds a trust badge to your kitchen profile and builds customer confidence.
                    </p>
                  </div>
                )}
              </motion.div>
            ) : (
              /* Placeholder card for non-cooks */
              <motion.div
                variants={cardMotion}
                initial="hidden"
                animate="show"
                custom={5}
<<<<<<< HEAD
                className="flex items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-cream-100/50 p-6 sm:p-7"
=======
                className="flex items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-cream-100/50 p-6"
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
              >
                <div className="text-center">
                  <div className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${config.color}`}>
                    <RoleIcon className="h-6 w-6 text-white" />
                  </div>
<<<<<<< HEAD
                  <p className="font-body text-sm text-charcoal-900/50">
=======
                  <p className="font-body text-[13px] text-charcoal-900/50">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                    More features coming soon for {config.label}s.
                  </p>
                </div>
              </motion.div>
            )}
          </div>
        </main>
      )}

      {/* ── Slide-over Profile Panel ── */}
      <AnimatePresence>
        {isProfileOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              onClick={() => setIsProfileOpen(false)}
              className="fixed inset-0 z-50 bg-ink-950/40 backdrop-blur-sm"
            />
            
            {/* Panel */}
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed bottom-0 right-0 top-0 z-50 flex w-full max-w-sm flex-col border-l border-charcoal-900/10 bg-cream-50 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-charcoal-900/10 px-6 py-5 bg-white">
                <h2 className="font-display text-xl font-semibold text-charcoal-900">Profile</h2>
                <button
                  onClick={() => setIsProfileOpen(false)}
                  className="rounded-full p-2 text-charcoal-900/60 transition hover:bg-charcoal-900/5 hover:text-charcoal-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto px-6 py-8">
                {/* Profile Header */}
                <div className="mb-8 flex flex-col items-center text-center">
                  <div className="mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-gold-400 to-gold-600 font-body text-3xl font-bold text-ink-950 shadow-lg">
                    {initials}
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-charcoal-900">{profile.name}</h3>
<<<<<<< HEAD
                  <p className="mt-1 font-body text-base text-charcoal-900/60">{profile.email}</p>
=======
                  <p className="mt-1 font-body text-[15px] text-charcoal-900/60">{profile.email}</p>
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                  
                  <div className={`mt-4 inline-flex items-center gap-1.5 rounded-full border ${config.border} ${config.bg} px-3 py-1`}>
                    <RoleIcon className={`h-3.5 w-3.5 ${config.text}`} />
                    <span className={`font-mono text-[10px] font-semibold uppercase tracking-widest ${config.text}`}>
                      {config.label}
                    </span>
                  </div>
                </div>
                
                {/* Stats Summary */}
                <div className="mb-8 space-y-3 rounded-2xl border border-charcoal-900/10 bg-white p-5">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-charcoal-900/50">Your Activity</p>
                  {config.stats.map(stat => (
                    <div key={stat.label} className="flex items-center justify-between">
<<<<<<< HEAD
                      <span className="font-body text-sm text-charcoal-900/80">{stat.label}</span>
                      <span className="font-body text-base font-semibold text-charcoal-900">{stat.value}</span>
=======
                      <span className="font-body text-[14px] text-charcoal-900/80">{stat.label}</span>
                      <span className="font-body text-[15px] font-semibold text-charcoal-900">{stat.value}</span>
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                    </div>
                  ))}
                </div>
              </div>
              
              <div className="border-t border-charcoal-900/10 bg-white p-6">
                <button
                  onClick={handleLogout}
                  disabled={loggingOut}
<<<<<<< HEAD
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-charcoal-900 px-4 py-3.5 font-body text-sm font-semibold text-white transition hover:bg-charcoal-800 disabled:opacity-50"
=======
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-charcoal-900 px-4 py-3.5 font-body text-[14px] font-semibold text-white transition hover:bg-charcoal-800 disabled:opacity-50"
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                >
                  <LogOut className="h-4 w-4" />
                  {loggingOut ? 'Signing out…' : 'Sign out'}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
<<<<<<< HEAD
}
=======
}
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
