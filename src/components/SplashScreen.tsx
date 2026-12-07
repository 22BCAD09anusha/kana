import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import SteamMark from './SteamMark'

interface SplashScreenProps {
  onFinish: () => void
}

const SLIDES = [
  {
    id: 0,
    image: '/food1.png',
    eyebrow: 'Welcome to KANA',
    headline: 'Food made with love, not factories.',
    body: 'Every dish on KANA comes from a real home kitchen in your neighbourhood, cooked by people who love feeding others.',
    accent: 'from-gold-400 to-gold-600',
  },
  {
    id: 1,
    image: '/food2.png',
    eyebrow: 'For Home Cooks',
    headline: 'Turn your kitchen into a business.',
    body: 'Are you a home cook with a passion for food? KANA helps you reach customers nearby and earn on your own schedule.',
    accent: 'from-chili-500 to-gold-500',
  },
  {
    id: 2,
    image: '/food3.png',
    eyebrow: 'Why KANA',
    headline: 'Fresh. Local. Authentic.',
    body: 'No dark kitchens. No preservatives. Just honest, home-cooked meals delivered fresh to your door.',
    accent: 'from-gold-300 to-gold-500',
  },
]

// Total stay is 45 seconds: three slides of 15 seconds each.
const SLIDE_MS = 20000
const TOTAL_MS = SLIDE_MS * SLIDES.length
const ILLUSTRATION = '/kana-illustration.png'

export default function SplashScreen({ onFinish }: SplashScreenProps) {
  const [current, setCurrent] = useState(0)
  const [imageFailed, setImageFailed] = useState(false)
  const onFinishRef = useRef(onFinish)
  const finishedRef = useRef(false)

  useEffect(() => {
    onFinishRef.current = onFinish
  }, [onFinish])

  // One clock for the whole splash, started once on mount. Re-renders cannot
  // restart or shorten it.
  useEffect(() => {
    const startedAt = Date.now()
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startedAt
      if (elapsed >= TOTAL_MS) {
        window.clearInterval(tick)
        finish()
        return
      }
      setCurrent(Math.min(Math.floor(elapsed / SLIDE_MS), SLIDES.length - 1))
    }, 250)
    return () => window.clearInterval(tick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function finish() {
    if (finishedRef.current) return
    finishedRef.current = true
    onFinishRef.current()
  }

  const slide = SLIDES[current]

  return (
    <div className="min-h-screen bg-cream-50 lg:h-screen lg:overflow-hidden">
      <div className="grid min-h-screen grid-cols-1 lg:h-screen lg:grid-cols-2">
        {/* ── LEFT: food slideshow ── */}
        <section className="relative flex min-h-[60vh] flex-col overflow-hidden bg-ink-950 lg:min-h-0">
          <AnimatePresence mode="sync">
            <motion.div
              key={slide.id}
              initial={{ opacity: 0, scale: 1.06 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url('${slide.image}')` }}
            />
          </AnimatePresence>
          <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/60 to-ink-950/20" />

          {/* Top bar with SKIP */}
          <header className="relative z-10 flex items-center justify-between px-8 pt-8 lg:px-12">
            <div className="flex items-center gap-2">
              <SteamMark className="h-7 w-7" glow />
              <span className="font-display text-xl font-semibold text-cream-50">KANA</span>
            </div>
            <button
              type="button"
              onClick={finish}
              className="rounded-full border border-cream-50/40 px-4 py-1.5 font-mono text-[13px] font-semibold tracking-wider text-cream-50 transition hover:bg-cream-50 hover:text-ink-950"
            >
              SKIP
            </button>
          </header>

          {/* Slide text, bottom-aligned */}
          <div className="relative z-10 mt-auto px-8 pb-10 pt-16 lg:px-12 lg:pb-14">
            <AnimatePresence mode="wait">
              <motion.div
                key={slide.id}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 1.00, ease: 'easeOut' }}
                className="max-w-md"
              >
                <div className="mb-3 inline-flex items-center gap-2">
                  <div className={`h-1.5 w-6 rounded-full bg-gradient-to-r ${slide.accent}`} />
                  <span className="font-mono text-[11px] uppercase tracking-widest text-gold-400">
                    {slide.eyebrow}
                  </span>
                </div>
                <h1 className="font-display text-3xl font-medium leading-tight text-cream-50 sm:text-4xl lg:text-5xl">
                  {slide.headline}
                </h1>
                <p className="mt-4 text-[15px] leading-relaxed text-cream-50/85">{slide.body}</p>
              </motion.div>
            </AnimatePresence>

            {/* Progress bars: tap to jump to a slide */}
            <div className="mt-8 flex items-center gap-2">
              {SLIDES.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Go to slide ${i + 1}`}
                  onClick={() => setCurrent(i)}
                  className="relative h-1 overflow-hidden rounded-full bg-cream-50/25 transition-all duration-300"
                  style={{ width: i === current ? 48 : 24 }}
                >
                  {i < current && <div className="absolute inset-0 rounded-full bg-gold-400" />}
                  {i === current && (
                    <motion.div
                      key={`bar-${current}`}
                      className="absolute inset-y-0 left-0 rounded-full bg-gold-400"
                      initial={{ width: '0%' }}
                      animate={{ width: '100%' }}
                      transition={{ duration: SLIDE_MS / 20000, ease: 'linear' }}
                    />
                  )}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ── RIGHT: illustration fills the panel, note sits over the bottom ── */}
        <section className="relative min-h-[60vh] overflow-hidden bg-cream-50 lg:min-h-0">
          <motion.img
            src={ILLUSTRATION}
            alt="KANA: two home cooks in their kitchen"
            onError={() => setImageFailed(true)}
            initial={{ opacity: 0, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            className="absolute inset-0 h-full w-full object-cover object-[center_20%]"
            style={{ display: imageFailed ? 'none' : 'block' }}
          />

          {imageFailed && (
            <div className="absolute inset-0 flex items-center justify-center p-8 text-center">
              <p className="font-body text-sm text-charcoal-900/60">
                Illustration not found. Save it as public/kana-illustration.png
              </p>
            </div>
          )}

          {/* Soft fade so the note stays readable over the picture */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-cream-50 via-cream-50/70 to-transparent" />

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.15, ease: 'easeOut' }}
            className="absolute inset-x-6 bottom-6 rounded-2xl border border-charcoal-900/10 bg-white/90 p-6 text-center shadow-lg backdrop-blur sm:inset-x-10 lg:inset-x-12"
          >
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-chili-600">
              Why WE built KANA
            </p>
            <p className="mt-3 font-display text-xl font-medium leading-snug text-charcoal-900 sm:text-2xl">
              These two women are our inspiration.
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-charcoal-900/75">
              Every bowl we have ever shared began with patience, a warm kitchen and hands that
              cooked with love long before we had a name for it. We built KANA together to carry
              that feeling out of our own kitchen and into every neighbourhood, so that more
              families can taste home again.
            </p>
            <p className="mt-4 font-display text-base italic text-chili-600">
              This is our story, and we are proud to share it with you.
            </p>
          </motion.div>
        </section>
      </div>
    </div>
  )
  useEffect(() => {
  console.log('SplashScreen mounted')
  return () => console.log('SplashScreen unmounted')
}, [])
}