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
    headline: 'Food made\nwith love,\nnot factories.',
    body: 'Every dish on KANA comes from a real home kitchen in your neighbourhood — cooked by people who love feeding others.',
    accent: 'from-gold-400 to-gold-600',
  },
  {
    id: 1,
    image: '/food2.png',
    eyebrow: 'For Home Cooks',
    headline: 'Turn your\nkitchen into\na business.',
    body: 'Are you a home cook with a passion for food? KANA helps you reach customers nearby, earn on your own schedule.',
    accent: 'from-chili-500 to-gold-500',
  },
  {
    id: 2,
    image: '/food3.png',
    eyebrow: 'Why KANA',
    headline: 'Fresh.\nLocal.\nAuthentic.',
    body: 'No dark kitchens. No preservatives. Just honest, home-cooked meals delivered fresh to your door.',
    accent: 'from-gold-300 to-gold-500',
  },
]

const SLIDE_DURATION = 4000 // 4 s per slide

export default function SplashScreen({ onFinish }: SplashScreenProps) {
  const [current, setCurrent] = useState(0)
  const [progress, setProgress] = useState(0)
  const onFinishRef = useRef(onFinish)
  useEffect(() => { onFinishRef.current = onFinish }, [onFinish])

  useEffect(() => {
    setProgress(0)
    const startTime = Date.now()

    const id = setInterval(() => {
      const elapsed = Date.now() - startTime
      const pct = Math.min((elapsed / SLIDE_DURATION) * 100, 100)
      setProgress(pct)

      if (elapsed >= SLIDE_DURATION) {
        clearInterval(id)
        setCurrent(prev => {
          const next = prev + 1
          if (next >= SLIDES.length) {
            // All slides done — go to login
            setTimeout(() => onFinishRef.current(), 0)
            return prev
          }
          return next
        })
        setProgress(0)
      }
    }, 50)

    return () => clearInterval(id)
  }, [current])

  const slide = SLIDES[current]

  return (
    <div className="relative flex h-screen w-full overflow-hidden bg-ink-950">
      {/* Background crossfade */}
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

      {/* Dark overlays */}
      <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/65 to-ink-950/15" />
      <div className="absolute inset-0 bg-gradient-to-r from-ink-950/55 via-ink-950/15 to-transparent" />

      {/* Header */}
      <div className="absolute left-0 right-0 top-0 flex items-center justify-between px-8 pt-10">
        <div className="flex items-center gap-2">
          <SteamMark className="h-7 w-7" glow />
          <span className="font-display text-xl font-medium text-cream-50">KANA</span>
        </div>

        {/* Dot indicators (tap to jump) */}
        <div className="flex items-center gap-2">
          {SLIDES.map((s, i) => (
            <div
              key={s.id}
              className="relative h-1 overflow-hidden rounded-full bg-cream-50/25 transition-all duration-300"
              style={{ width: i === current ? 32 : 16 }}
            >
              {i === current && (
                <motion.div
                  className="absolute inset-y-0 left-0 rounded-full bg-gold-400"
                  style={{ width: `${progress}%` }}
                />
              )}
              {i < current && (
                <div className="absolute inset-0 rounded-full bg-gold-400" />
              )}
            </div>
          ))}
        </div>

        {/* Skip button */}
        <button onClick={() => onFinishRef.current()} className="font-mono text-[13px] font-semibold tracking-wider text-cream-50/70 hover:text-cream-50 z-10 relative">
          SKIP
        </button>
      </div>

      {/* Slide content */}
      <div className="relative flex h-full w-full flex-col justify-end px-8 pb-20 lg:px-14 lg:pb-24">
        <AnimatePresence mode="wait">
          <motion.div
            key={slide.id}
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            className="max-w-lg"
          >
            <div className="mb-4 inline-flex items-center gap-2">
              <div className={`h-1.5 w-6 rounded-full bg-gradient-to-r ${slide.accent}`} />
              <span className="font-mono text-[11px] uppercase tracking-widest text-gold-400">
                {slide.eyebrow}
              </span>
            </div>

            <h1 className="font-display text-5xl font-medium leading-[1.1] tracking-tight text-cream-50 lg:text-6xl">
              {slide.headline.split('\n').map((line, i) => (
                <span key={i}>{line}<br /></span>
              ))}
            </h1>

            <p className="mt-5 max-w-sm font-body text-[15px] leading-relaxed text-cream-50/75">
              {slide.body}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
