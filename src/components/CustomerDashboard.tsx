import { useState, useRef, useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  Search,
  ChevronLeft,
  ChevronRight,
  MapPin,
  ArrowRight,
  ShieldCheck,
  Gift,
  Percent,
  X,
  Sparkles,
  Utensils,
  Banknote,
  Mic,
  Star,
  ArrowLeft,
  RotateCw,
} from 'lucide-react'
import { fetchCooks } from '../lib/authService'
import { fetchDishesByCook, type Dish } from '../lib/dishService'
import SupportInbox from './SupportInbox'
import SteamMark from './SteamMark'
import type { UserProfile } from '../types'

interface CustomerDashboardProps {
  profile: UserProfile
  onProfileUpdate: (profile: UserProfile) => void
  onOpenKitchen: (cook: UserProfile) => void
}

const CATEGORIES = [
  { id: 'burgers', name: 'Burgers', image: 'https://images.pexels.com/photos/1639557/pexels-photo-1639557.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'biryani', name: 'Biryani', image: 'https://images.pexels.com/photos/1624487/pexels-photo-1624487.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'rolls', name: 'Rolls', image: 'https://images.pexels.com/photos/461198/pexels-photo-461198.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'chinese', name: 'Chinese', image: 'https://images.pexels.com/photos/2347311/pexels-photo-2347311.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'north_indian', name: 'North Indian', image: 'https://images.pexels.com/photos/29148133/pexels-photo-29148133.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'pizza', name: 'Pizza', image: 'https://images.pexels.com/photos/1146760/pexels-photo-1146760.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'desserts', name: 'Desserts', image: 'https://images.pexels.com/photos/376464/pexels-photo-376464.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'south_indian', name: 'South Indian', image: 'https://images.pexels.com/photos/2403391/pexels-photo-2403391.jpeg?auto=compress&cs=tinysrgb&w=600' },
]

const MENU_FOOD_IMAGES = {
  burger: CATEGORIES[0].image.replace('w=600', 'w=1200'),
  biryani: CATEGORIES[1].image.replace('w=600', 'w=1200'),
  roll: CATEGORIES[2].image.replace('w=600', 'w=1200'),
  noodles: CATEGORIES[3].image.replace('w=600', 'w=1200'),
  indian: CATEGORIES[4].image.replace('w=600', 'w=1200'),
  pizza: CATEGORIES[5].image.replace('w=600', 'w=1200'),
  dessert: CATEGORIES[6].image.replace('w=600', 'w=1200'),
  southIndian: CATEGORIES[7].image.replace('w=600', 'w=1200'),
}

// Platform-wide promos — these are KANA's own offers, not claims about any
// specific kitchen's pricing, so they don't need to be backed by cook data.
const OFFERS = [
  { id: 'first-order', title: 'Free delivery', subtitle: 'On your first order', icon: Gift, from: 'from-chili-500', to: 'to-chili-600' },
  { id: 'refer', title: 'Refer & earn', subtitle: 'Give ₹100, get ₹100', icon: Percent, from: 'from-green-500', to: 'to-green-600' },
]

// A single, neutral placeholder used for every kitchen card until cooks can
// upload a real cover photo — deliberately NOT randomized per-cook, so it
// doesn't masquerade as a real photo of that kitchen.
const KITCHEN_PLACEHOLDER_IMAGE =
  'https://images.pexels.com/photos/8629187/pexels-photo-8629187.jpeg?auto=compress&cs=tinysrgb&w=800'

// A kitchen counts as "new" for 14 days after its account was created — a
// real signal read straight off the cook's own createdAt timestamp.
const NEW_KITCHEN_WINDOW_DAYS = 14
// "Budget friendly" means the kitchen's average dish price is at or below
// this — a real number computed from that kitchen's own menu, not a guess.
const BUDGET_FRIENDLY_THRESHOLD = 200

const FOOTER_PAGES = {
  company: {
    title: 'A little more about KANA',
    subtitle: 'Good food, made close to home.',
    images: [MENU_FOOD_IMAGES.biryani, MENU_FOOD_IMAGES.pizza, MENU_FOOD_IMAGES.roll],
    sections: [
      {
        title: 'About KANA',
        description: 'KANA brings customers and independent home cooks together, making it easier to discover fresh, home-cooked meals from kitchens in the neighborhood.',
        backDescription: 'Every kitchen has its own story, recipes, and way of cooking. Browse local menus, meet the cooks behind the meals, and find something made for your table.',
        image: MENU_FOOD_IMAGES.burger,
        imageAlt: 'Freshly prepared burger',
      },
      {
        title: 'How it works',
        description: 'Explore available kitchens, browse their menus, and choose delivery or self pickup when ordering. Order updates and details are available in your account.',
        backDescription: 'Choose a kitchen and dishes, add them to your order, then select an available fulfilment option. Follow preparation and fulfilment updates from your order history.',
        image: MENU_FOOD_IMAGES.biryani,
        imageAlt: 'Freshly prepared biryani',
      },
      {
        title: 'Trust & safety',
        description: 'KANA reviews cook applications and FSSAI details before enabling a kitchen to sell. After an order, customers can leave a review or report an issue from Order history.',
        backDescription: 'Only cooks approved by Admin can access selling features. Share honest feedback after your meal, and use the order issue option if something needs attention.',
        image: MENU_FOOD_IMAGES.southIndian,
        imageAlt: 'Freshly prepared South Indian meal',
      },
    ],
  },
  cooks: {
    title: 'Cook with KANA',
    subtitle: 'Share the food you love making with your neighborhood.',
    images: [MENU_FOOD_IMAGES.indian, MENU_FOOD_IMAGES.roll, MENU_FOOD_IMAGES.dessert],
    sections: [
      {
        title: 'Start selling on KANA',
        description: 'Create a cook account and submit your kitchen details and FSSAI documents. You can sign in to follow your application; selling access begins after Admin verification.',
        backDescription: 'After registering, upload your FSSAI certificate and provide accurate kitchen details. Sign in any time to view the review status; selling tools unlock once the application is approved.',
        image: MENU_FOOD_IMAGES.dessert,
        imageAlt: 'Freshly prepared dessert',
      },
      {
        title: 'FSSAI verification',
        description: 'Submit your FSSAI information for review. The Admin team checks the application before approving a cook account. Visit the official FSSAI portal for licensing information.',
        backDescription: 'Before applying, make sure your licence details are current and the uploaded document is clear and readable. For licence requirements and official services, use the government FSSAI portal.',
        image: MENU_FOOD_IMAGES.indian,
        imageAlt: 'Fresh Indian dishes ready to serve',
        actionUrl: 'https://foscos.fssai.gov.in/',
      },
      {
        title: 'Cook resources',
        description: 'Keep your kitchen profile, menu, availability, and FSSAI details accurate and up to date. Sign in to see your application status and manage your kitchen after approval.',
        backDescription: 'A complete kitchen profile helps customers understand what you make. Keep dish descriptions, prices, photos, and availability current so customers can order with confidence.',
        image: MENU_FOOD_IMAGES.noodles,
        imageAlt: 'Freshly prepared noodles',
      },
    ],
  },
  support: {
    title: 'Here when you need us',
    subtitle: 'Find the right next step for your KANA question.',
    images: [MENU_FOOD_IMAGES.pizza, MENU_FOOD_IMAGES.southIndian, MENU_FOOD_IMAGES.burger],
    sections: [
      {
        title: 'Help center',
        description: 'For help with an order, open Order history in your account and choose the available help or issue-reporting option for that order.',
        backDescription: 'Order history includes your order status, payment information, and available actions. For a specific problem, report it from the order so the details are attached.',
        image: MENU_FOOD_IMAGES.roll,
        imageAlt: 'Freshly prepared rolls',
      },
      {
        title: 'Contact us',
        description: 'Send a message to KANA Admin and continue the conversation here. For a specific order concern, Order history also has an issue-reporting option.',
        backDescription: 'Use the support conversation below to send a message to KANA Admin. Your messages and replies appear together in the thread; you can return to this page to continue the conversation.',
        image: MENU_FOOD_IMAGES.pizza,
        imageAlt: 'Freshly prepared pizza',
      },
      {
        title: 'Terms & privacy',
        description: 'KANA handles account and order information to provide the marketplace experience. Detailed terms and privacy information will be published here when available.',
        backDescription: 'Your account details are used to provide marketplace features such as orders, delivery or pickup coordination, reviews, and support. Use only information needed to use your account.',
        image: MENU_FOOD_IMAGES.indian,
        imageAlt: 'Fresh Indian meal',
      },
    ],
  },
} as const

type FooterPageKey = keyof typeof FOOTER_PAGES

// Very rough "near you" signal: true only when the cook's own free-text
// kitchen area and the customer's saved location share a comma-separated
// part (e.g. both mention "Bengaluru" or both mention "Indiranagar").
// No fabricated distances — either we can say it looks nearby, or we say
// nothing.
//
// savedLocation is now the customer's structured delivery address saved as
// JSON (see OrderingPage.tsx) rather than a flat string, so it's unpacked
// into its own comma-separated "area, city" text before comparing. Older
// accounts may still have the legacy plain-text string, which is used as-is.
function looksNearby(kitchenLocation: string | null, savedLocation: string | null): boolean {
  if (!kitchenLocation || !savedLocation) return false
  const partsA = kitchenLocation.toLowerCase().split(',').map((p) => p.trim()).filter(Boolean)
  const partsB = savedLocationToText(savedLocation).toLowerCase().split(',').map((p) => p.trim()).filter(Boolean)
  return partsA.some((a) => partsB.some((b) => a === b))
}

// Unpacks a saved delivery address (JSON, see OrderingPage.tsx) into a
// comma-separated "area, city" string for the loose matching above. Falls
// back to the raw string for legacy plain-text locations saved before that
// change.
function savedLocationToText(saved: string): string {
  try {
    const parsed = JSON.parse(saved)
    if (parsed && typeof parsed === 'object' && 'pincode' in parsed) {
      return [parsed.area, parsed.city].filter(Boolean).join(', ')
    }
  } catch {
    // Not JSON — legacy plain-text location, use as-is.
  }
  return saved
}

// UserProfile.createdAt is typed `unknown` (see types.ts) since it's really
// a Firestore Timestamp. Handle both the SDK Timestamp shape and a plain
// Date without assuming either.
function toDateSafe(value: unknown): Date | null {
  if (!value) return null
  if (value instanceof Date) return value
  if (typeof value === 'object') {
    const v = value as { toDate?: () => Date; seconds?: number }
    if (typeof v.toDate === 'function') return v.toDate()
    if (typeof v.seconds === 'number') return new Date(v.seconds * 1000)
  }
  return null
}

function isRecentlyJoined(createdAt: unknown): boolean {
  const date = toDateSafe(createdAt)
  if (!date) return false
  const days = (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24)
  return days >= 0 && days <= NEW_KITCHEN_WINDOW_DAYS
}

// ── Hero headline: letter-by-letter reveal ──
// staggerChildren on the parent drives each letter's entrance in sequence.
const heroLetterContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.028 } },
}
const heroLetter = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' as const } },
}

// Renders text as one motion.span per character (spaces preserved as
// non-breaking so they don't collapse). className is applied per-letter so
// gradient/text-clip styling on "kitchens near you" still renders correctly.
function AnimatedLetters({ text, className }: { text: string; className?: string }) {
  return (
    <>
      {text.split('').map((char, i) => (
        <motion.span key={i} variants={heroLetter} className={`inline-block ${className ?? ''}`}>
          {char === ' ' ? '\u00A0' : char}
        </motion.span>
      ))}
    </>
  )
}

export default function CustomerDashboard({ profile, onProfileUpdate, onOpenKitchen }: CustomerDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilters, setActiveFilters] = useState<string[]>([])
  const [isHoveringSlider, setIsHoveringSlider] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const kitchensSectionRef = useRef<HTMLDivElement>(null)

  // Which "What's on your mind?" category is selected, if any. Cook profiles
  // don't store a cuisine field (see types.ts), so this runs the category
  // name through the same name/location search kitchens already support —
  // a real, working filter, just not true cuisine matching yet.
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)

  // Hero headline replay: bumping this key remounts the animated heading,
  // so the letter-by-letter reveal plays again instead of only once on the
  // very first load.
  const [heroAnimKey, setHeroAnimKey] = useState(0)
  const [footerPage, setFooterPage] = useState<FooterPageKey | null>(null)
  const [footerHeroSlide, setFooterHeroSlide] = useState(0)
  const [flippedCards, setFlippedCards] = useState<Set<string>>(new Set())
  const footerScrollPosition = useRef(0)

  const [cooks, setCooks] = useState<UserProfile[]>([])
  const [kitchensLoading, setKitchensLoading] = useState(true)
  const [kitchensError, setKitchensError] = useState<string | null>(null)

  // Real per-kitchen menu data (dish count + price range) used instead of
  // fabricated ratings or delivery times — see fetchDishesByCook.
  const [dishesByCook, setDishesByCook] = useState<Map<string, Dish[]>>(new Map())
  const [dishesLoading, setDishesLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setKitchensLoading(true)
    setKitchensError(null)
    fetchCooks()
      .then((data) => {
        if (cancelled) return
        setCooks(data)
      })
      .catch(() => {
        if (cancelled) return
        setKitchensError('Could not load kitchens right now. Please try again.')
      })
      .finally(() => {
        if (!cancelled) setKitchensLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Once we know which cooks exist, pull each one's real menu so cards can
  // show an honest dish count and price range. Fine at the scale of a
  // handful of kitchens; if the platform grows to hundreds of cooks this
  // should become a denormalized dishCount/minPrice on the cook doc instead
  // of N parallel reads.
  useEffect(() => {
    if (cooks.length === 0) {
      setDishesLoading(false)
      return
    }
    let cancelled = false
    setDishesLoading(true)
    Promise.all(
      cooks.map((cook) =>
        fetchDishesByCook(cook.uid)
          .then((dishes) => [cook.uid, dishes] as const)
          .catch(() => [cook.uid, [] as Dish[]] as const)
      )
    )
      .then((entries) => {
        if (cancelled) return
        setDishesByCook(new Map(entries))
      })
      .finally(() => {
        if (!cancelled) setDishesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [cooks])

  // Replay the hero headline animation on a loop, not just once at mount.
  useEffect(() => {
    const intervalId = setInterval(() => {
      setHeroAnimKey((k) => k + 1)
    }, 7000)
    return () => clearInterval(intervalId)
  }, [])

  useEffect(() => {
    if (!footerPage) return
    const intervalId = window.setInterval(() => {
      setFooterHeroSlide((current) => (current + 1) % FOOTER_PAGES[footerPage].images.length)
    }, 4000)
    return () => window.clearInterval(intervalId)
  }, [footerPage])

  // Auto-scroll logic for the categories slider
  useEffect(() => {
    let intervalId: NodeJS.Timeout
    if (!isHoveringSlider && scrollRef.current) {
      intervalId = setInterval(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollBy({ left: 1, behavior: 'auto' })
          if (scrollRef.current.scrollLeft >= scrollRef.current.scrollWidth - scrollRef.current.clientWidth - 10) {
            scrollRef.current.scrollLeft = 0
          }
        }
      }, 30)
    }
    return () => clearInterval(intervalId)
  }, [isHoveringSlider])

  function toggleFilter(filter: string) {
    setActiveFilters(prev =>
      prev.includes(filter)
        ? prev.filter(f => f !== filter)
        : [...prev, filter]
    )
  }

  function scrollCategories(direction: 'left' | 'right') {
    if (scrollRef.current) {
      const scrollAmount = direction === 'left' ? -400 : 400
      scrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' })
    }
  }

  function handleCategoryClick(categoryName: string) {
    if (selectedCategory === categoryName) {
      setSelectedCategory(null)
      setSearchQuery('')
      return
    }
    setSelectedCategory(categoryName)
    setSearchQuery(categoryName)
    kitchensSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const FILTERS = [
    { id: 'Near you', icon: MapPin },
    { id: 'FSSAI Verified', icon: ShieldCheck },
    { id: 'New', icon: Sparkles },
    { id: 'Now serving', icon: Utensils },
    { id: 'Budget friendly', icon: Banknote },
  ]

  // Build display-ready kitchens from real cook accounts + their real menus —
  // no fabricated ratings, delivery times, or distances anywhere here.
  const kitchens = cooks.map((cook) => {
    const dishes = dishesByCook.get(cook.uid) ?? []
    const availableDishes = dishes.filter((d) => d.isAvailable)
    const prices = availableDishes.map((d) => d.price)
    const minPrice = prices.length ? Math.min(...prices) : null
    const maxPrice = prices.length ? Math.max(...prices) : null
    const avgPrice = prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null

    return {
      cook,
      displayName: cook.kitchenName?.trim() || cook.name,
      location: cook.kitchenLocation?.trim() || null,
      // Real, cook-uploaded photo when they've set one (same photo they
      // upload from their own profile panel) — falls back to the neutral
      // placeholder only until they add one, never a random stock photo.
      coverImage: cook.photoUrl || null,
      // Cook-entered, not fabricated — set from the "Kitchen profile" card
      // in the cook's own dashboard (see Dashboard.tsx).
      cuisines: (cook.cuisines ?? []).filter(Boolean),
      budgetForTwo: cook.budgetForTwo ?? null,
      // Cook-entered for now (see Dashboard.tsx note) — once real orders
      // and reviews exist, swap this for an aggregate computed from them.
      rating: cook.rating ?? null,
      reviewCount: cook.reviewCount ?? null,
      fssaiVerified: !!cook.fssaiVerified,
      nearby: looksNearby(cook.kitchenLocation, profile.savedLocation),
      isNew: isRecentlyJoined(cook.createdAt),
      dishCount: availableDishes.length,
      minPrice,
      maxPrice,
      avgPrice,
    }
  })

  const filteredKitchens = kitchens.filter(
    ({ displayName, location, fssaiVerified, nearby, isNew, dishCount, avgPrice }) => {
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase()
        const matchesName = displayName.toLowerCase().includes(q)
        const matchesLocation = !!location && location.toLowerCase().includes(q)
        if (!matchesName && !matchesLocation) return false
      }

      if (activeFilters.length === 0) return true

      return activeFilters.every(filter => {
        if (filter === 'FSSAI Verified') return fssaiVerified
        if (filter === 'Near you') return nearby
        if (filter === 'New') return isNew
        if (filter === 'Now serving') return dishCount > 0
        if (filter === 'Budget friendly') return avgPrice !== null && avgPrice <= BUDGET_FRIENDLY_THRESHOLD
        return true
      })
    }
  )

  const infiniteCategories = [...CATEGORIES, ...CATEGORIES, ...CATEGORIES, ...CATEGORIES]

  function openFooterPage(page: FooterPageKey) {
    footerScrollPosition.current = window.scrollY
    setFlippedCards(new Set())
    setFooterHeroSlide(0)
    setFooterPage(page)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function closeFooterPage() {
    setFooterPage(null)
    requestAnimationFrame(() => window.scrollTo({ top: footerScrollPosition.current, behavior: 'smooth' }))
  }

  function toggleFooterCard(title: string) {
    setFlippedCards((current) => {
      const next = new Set(current)
      if (next.has(title)) next.delete(title)
      else next.add(title)
      return next
    })
  }

  if (footerPage) {
    const page = FOOTER_PAGES[footerPage]
    return (
      <main className="min-h-screen bg-cream-50">
        <div className="mx-auto max-w-7xl px-5 pb-16 pt-6 sm:px-8 lg:px-12">
          <button
            type="button"
            onClick={closeFooterPage}
            className="inline-flex items-center gap-2 rounded-full border border-charcoal-900/10 bg-white px-4 py-2.5 font-body text-[13px] font-semibold text-charcoal-900 shadow-sm transition hover:border-chili-500/30 hover:text-chili-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-chili-500"
          >
            <ArrowLeft className="h-4 w-4" /> Back to KANA
          </button>

          <section className="relative mt-6 min-h-[300px] overflow-hidden rounded-[2rem] bg-charcoal-900 sm:min-h-[380px]">
            <div
              className="absolute inset-0 flex transition-transform duration-1000 ease-in-out motion-reduce:transition-none"
              style={{ width: `${page.images.length * 100}%`, transform: `translateX(-${footerHeroSlide * (100 / page.images.length)}%)` }}
            >
              {page.images.map((image, index) => (
                <img key={`${image}-${index}`} src={image} alt="" className="h-full w-1/3 shrink-0 object-cover" />
              ))}
            </div>
            <div className="absolute inset-0 bg-gradient-to-r from-charcoal-900/85 via-charcoal-900/55 to-charcoal-900/10" />
            <div className="relative flex min-h-[300px] max-w-2xl flex-col justify-end p-7 text-white sm:min-h-[380px] sm:p-12">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.24em] text-gold-400">KANA · Good food, close to home</p>
              <h1 className="mt-3 font-display text-4xl font-semibold leading-tight sm:text-6xl">{page.title}</h1>
              <p className="mt-4 max-w-xl font-body text-base leading-relaxed text-white/85 sm:text-lg">{page.subtitle}</p>
            </div>
            <div className="absolute bottom-5 right-6 z-10 flex items-center gap-2 sm:bottom-7 sm:right-8">
              {page.images.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  aria-label={`Show food image ${index + 1}`}
                  aria-current={footerHeroSlide === index ? 'true' : undefined}
                  onClick={() => setFooterHeroSlide(index)}
                  className={`h-2.5 rounded-full border border-white/80 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-charcoal-900 ${footerHeroSlide === index ? 'w-7 bg-white' : 'w-2.5 bg-white/45 hover:bg-white/75'}`}
                />
              ))}
            </div>
          </section>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {page.sections.map((section, index) => (
              <article key={section.title}>
                <div className="group [perspective:1200px]">
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`${flippedCards.has(section.title) ? 'Show front of' : 'Flip'} ${section.title} card`}
                    aria-pressed={flippedCards.has(section.title)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        toggleFooterCard(section.title)
                      }
                    }}
                    onClick={() => toggleFooterCard(section.title)}
                    className={`relative h-[390px] w-full rounded-2xl text-left outline-none transition-transform duration-700 [transform-style:preserve-3d] focus-visible:ring-2 focus-visible:ring-chili-500 focus-visible:ring-offset-4 sm:h-[420px] ${flippedCards.has(section.title) ? '[transform:rotateY(180deg)]' : ''}`}
                  >
                    <div className="absolute inset-0 overflow-hidden rounded-2xl border border-charcoal-900/8 bg-white shadow-sm [backface-visibility:hidden]">
                      <div className="relative h-56 overflow-hidden bg-cream-100">
                        <img
                          src={section.image}
                          alt={section.imageAlt}
                          onError={(event) => {
                            event.currentTarget.onerror = null
                            event.currentTarget.src = KITCHEN_PLACEHOLDER_IMAGE
                          }}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-charcoal-900/65 via-transparent to-transparent" />
                        <span className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 font-display text-sm font-semibold text-chili-600 shadow-sm">0{index + 1}</span>
                        <span className="absolute bottom-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-chili-600 shadow-sm"><RotateCw className="h-4 w-4" /></span>
                      </div>
                      <div className="p-6">
                        <h2 className="font-display text-xl font-semibold text-charcoal-900">{section.title}</h2>
                        <p className="mt-3 line-clamp-3 font-body text-[14px] leading-relaxed text-charcoal-900/60">{section.description}</p>
                        <p className="mt-4 font-mono text-[10px] font-semibold uppercase tracking-widest text-chili-600">Tap to flip and read more</p>
                      </div>
                    </div>
                    <div className="absolute inset-0 flex flex-col overflow-hidden rounded-2xl border border-chili-500/15 bg-gradient-to-br from-white to-cream-100 p-6 shadow-lg [backface-visibility:hidden] [transform:rotateY(180deg)] sm:p-7">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-chili-500/10 text-chili-600"><RotateCw className="h-4 w-4" /></span>
                      <h2 className="mt-5 font-display text-xl font-semibold text-charcoal-900">{section.title}</h2>
                      <p className="mt-3 overflow-y-auto font-body text-[14px] leading-relaxed text-charcoal-900/70">{section.backDescription}</p>
                      {'actionUrl' in section && section.actionUrl && (
                        <a
                          href={section.actionUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                          className="mt-5 inline-flex w-fit items-center gap-2 rounded-xl bg-chili-500 px-4 py-2.5 font-body text-[12px] font-semibold text-white transition hover:bg-chili-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-chili-500 focus-visible:ring-offset-2"
                        >
                          Visit official FSSAI portal <ArrowRight className="h-4 w-4" />
                        </a>
                      )}
                      <p className="mt-auto pt-4 font-mono text-[10px] font-semibold uppercase tracking-widest text-chili-600">Tap to flip back</p>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {footerPage === 'support' && <SupportInbox profile={profile} />}

          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-charcoal-900/10 pt-6 text-center sm:flex-row sm:text-left">
            <div className="flex items-center gap-2">
              <SteamMark className="h-6 w-6 text-chili-500" />
              <span className="font-display font-semibold text-charcoal-900">KANA</span>
            </div>
            <p className="font-body text-xs text-charcoal-900/45">© {new Date().getFullYear()} KANA. All rights reserved.</p>
          </div>
        </div>
      </main>
    )
  }

  return (
    <div className="w-full bg-cream-50 pb-0">
      <div className="px-6 pt-6 sm:px-10 lg:px-16">
        {/* ── Hero panel: headline + search ──
            White by default, sitting flush and quiet — the gold glow border
            only appears on hover instead of being on permanently. */}
        <div className="group relative mb-10 overflow-hidden rounded-3xl border border-charcoal-900/8 bg-white px-6 py-10 shadow-sm transition-shadow duration-500 hover:border-transparent hover:shadow-[0_0_0_1.5px_rgba(234,179,8,0.5),0_0_40px_rgba(234,179,8,0.28)] sm:px-10 sm:py-14">
          {/* Ambient glow orbs, hidden until hover so the panel reads as plain white at rest */}
          <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-gradient-to-br from-gold-400/20 to-transparent opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-100" />
          <div className="pointer-events-none absolute -bottom-16 left-16 h-56 w-56 rounded-full bg-gradient-to-tr from-chili-500/15 to-transparent opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-100" />
          {/* Subtle overall wash tying the inside color to the border glow color */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-gold-400/0 via-transparent to-chili-500/0 opacity-0 transition-opacity duration-500 group-hover:from-gold-400/[0.06] group-hover:to-chili-500/[0.06] group-hover:opacity-100" />

          <div className="relative">
            <motion.h1
              key={heroAnimKey}
              variants={heroLetterContainer}
              initial="hidden"
              animate="show"
              aria-label="Homemade meals from kitchens near you"
              className="max-w-3xl font-display text-[44px] font-bold leading-[1.05] tracking-tight text-charcoal-900 sm:text-[60px] lg:text-[72px]"
            >
              <span aria-hidden="true">
                <AnimatedLetters text="Homemade meals from " />
              </span>
              <span aria-hidden="true" className="bg-gradient-to-r from-chili-500 to-gold-500 bg-clip-text text-transparent">
                <AnimatedLetters
                  text="kitchens near you"
                  className="bg-gradient-to-r from-chili-500 to-gold-500 bg-clip-text text-transparent"
                />
              </span>
            </motion.h1>

            {/* ── Search bar ── */}
            <div className="relative mt-8 max-w-2xl">
              <div className="absolute inset-y-0 left-0 flex items-center pl-5">
                <Search className="h-4.5 w-4.5 text-charcoal-900/40" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setSelectedCategory(null)
                }}
                placeholder="Search for a kitchen, dish, or dish area..."
                className="w-full rounded-full border border-charcoal-900/10 bg-cream-50 py-4 pl-12 pr-11 font-body text-[15px] text-charcoal-900 shadow-sm transition-all placeholder:text-charcoal-900/35 focus:border-chili-400 focus:outline-none focus:ring-4 focus:ring-chili-400/10"
              />
              {searchQuery ? (
                <button
                  onClick={() => {
                    setSearchQuery('')
                    setSelectedCategory(null)
                  }}
                  aria-label="Clear search"
                  className="absolute inset-y-0 right-0 flex items-center pr-4 text-charcoal-900/30 hover:text-charcoal-900/60"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : (
                <button
                  aria-label="Search by voice"
                  className="absolute inset-y-0 right-0 flex items-center pr-4 text-charcoal-900/30 transition hover:text-chili-500"
                >
                  <Mic className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── Offers ── */}
        <div className="no-scrollbar mb-10 -mx-6 flex items-center gap-3 overflow-x-auto px-6 pb-1">
          {OFFERS.map((offer) => (
            <div
              key={offer.id}
              className={`flex min-w-[240px] shrink-0 items-center gap-3 rounded-2xl bg-gradient-to-br ${offer.from} ${offer.to} px-5 py-4 shadow-md`}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 backdrop-blur-sm">
                <offer.icon className="h-4.5 w-4.5 text-white" />
              </div>
              <div>
                <p className="font-display text-[14px] font-semibold text-white">{offer.title}</p>
                <p className="font-body text-[12px] text-white/80">{offer.subtitle}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── What's on your mind ── */}
        <div className="mb-12">
          <div className="mb-6 flex items-end justify-between">
            <div>
              <h2 className="font-display text-[26px] sm:text-3xl font-semibold tracking-tight text-charcoal-900">
                What's on your mind?
              </h2>
              {selectedCategory && (
                <p className="mt-1 font-body text-[13px] text-charcoal-900/50">
                  Showing kitchens matching <span className="font-semibold text-chili-500">{selectedCategory}</span> — tap again to clear
                </p>
              )}
            </div>
            <div className="hidden items-center gap-2 md:flex">
              <button
                onClick={() => scrollCategories('left')}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-charcoal-900/10 bg-white text-charcoal-900/60 shadow-sm transition hover:border-chili-300 hover:bg-chili-50 hover:text-chili-500"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                onClick={() => scrollCategories('right')}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-charcoal-900/10 bg-white text-charcoal-900/60 shadow-sm transition hover:border-chili-300 hover:bg-chili-50 hover:text-chili-500"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div
            ref={scrollRef}
            onMouseEnter={() => setIsHoveringSlider(true)}
            onMouseLeave={() => setIsHoveringSlider(false)}
            className="no-scrollbar -mx-6 flex items-center gap-6 overflow-x-auto px-6 pb-4"
          >
            {infiniteCategories.map((cat, i) => {
              const isSelected = selectedCategory === cat.name
              return (
                <button
                  key={`${cat.id}-${i}`}
                  onClick={() => handleCategoryClick(cat.name)}
                  className="group flex w-[104px] cursor-pointer flex-col items-center gap-3 shrink-0 focus:outline-none"
                >
                  <div
                    className={`h-[100px] w-[100px] overflow-hidden rounded-full border-[3px] bg-cream-100 shadow-sm transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-lg ${
                      isSelected
                        ? 'border-chili-500 ring-2 ring-chili-500/30 ring-offset-2 ring-offset-cream-50'
                        : 'border-white group-hover:border-chili-300'
                    }`}
                  >
                    <img
                      src={cat.image}
                      alt={cat.name}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                      loading="lazy"
                    />
                  </div>
                  <span
                    className={`font-display text-[14px] font-medium transition-colors ${
                      isSelected ? 'text-chili-500' : 'text-charcoal-900/80 group-hover:text-chili-500'
                    }`}
                  >
                    {cat.name}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="mb-10 h-px w-full bg-charcoal-900/10" />

        {/* ── Filters & Title ── */}
        <div ref={kitchensSectionRef} className="mb-6 scroll-mt-6">
          <h2 className="mb-5 font-display text-[26px] sm:text-3xl font-semibold tracking-tight text-charcoal-900">
            Home Kitchens {profile.savedLocation ? 'near you' : ''}
          </h2>

          <div className="no-scrollbar -mx-6 flex items-center gap-2.5 overflow-x-auto px-6 pb-2">
            {FILTERS.map(({ id: filter, icon: Icon }) => {
              const isActive = activeFilters.includes(filter)
              return (
                <button
                  key={filter}
                  onClick={() => toggleFilter(filter)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2.5 font-display text-[13.5px] font-semibold tracking-tight transition-all duration-200 ${
                    isActive
                      ? 'border-chili-500 bg-chili-500 text-white shadow-md shadow-chili-500/25'
                      : 'border-charcoal-900/12 bg-white text-charcoal-900/75 shadow-sm hover:-translate-y-0.5 hover:border-chili-300 hover:bg-chili-50 hover:text-chili-600 hover:shadow-md'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {filter}
                </button>
              )
            })}

            {activeFilters.length > 0 && (
              <button
                onClick={() => setActiveFilters([])}
                className="shrink-0 rounded-full px-3 py-2.5 font-body text-[13px] font-medium text-charcoal-900/40 transition hover:bg-charcoal-900/5 hover:text-chili-500"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        {/* ── Kitchen Feed ── */}
        {kitchensLoading ? (
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="animate-pulse">
                <div className="mb-3 aspect-[4/3] w-full rounded-2xl bg-charcoal-900/8" />
                <div className="h-4 w-2/3 rounded bg-charcoal-900/8" />
                <div className="mt-2 h-3 w-1/2 rounded bg-charcoal-900/8" />
              </div>
            ))}
          </div>
        ) : kitchensError ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-cream-100/50 py-16 text-center">
            <p className="font-display text-xl font-medium text-charcoal-900/50">{kitchensError}</p>
          </div>
        ) : filteredKitchens.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-cream-100/50 py-16 text-center">
            <p className="font-display text-xl font-medium text-charcoal-900/50">
              {kitchens.length === 0 ? 'No kitchens have joined yet.' : 'No kitchens found.'}
            </p>
            <p className="mt-2 font-body text-[14px] text-charcoal-900/40">
              {kitchens.length === 0 ? 'Check back soon as home cooks sign up.' : 'Try adjusting your filters or search query.'}
            </p>
          </div>
        ) : (
          <>
            {/* Real, computed count — not a placeholder claim */}
            <div className="mb-6 flex items-center gap-3 rounded-2xl bg-charcoal-900 px-5 py-3.5 shadow-md">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10">
                <Utensils className="h-4 w-4 text-gold-400" />
              </div>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-gold-400">
                  {filteredKitchens.length} {filteredKitchens.length === 1 ? 'kitchen' : 'kitchens'} to explore
                </p>
                <p className="font-body text-[12.5px] text-white/65">
                  Every kitchen below is a real, registered home cook — nothing here is placeholder data.
                </p>
              </div>
            </div>

            <div className="grid gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredKitchens.map(({ cook, displayName, location, coverImage, cuisines, budgetForTwo, rating, reviewCount, fssaiVerified, nearby, isNew, dishCount, minPrice, maxPrice }, i) => {
                const priceLabel =
                  minPrice === null
                    ? null
                    : minPrice === maxPrice
                      ? `₹${minPrice} for one`
                      : `₹${minPrice}–₹${maxPrice}`

                return (
                  <motion.div
                    key={cook.uid}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04, duration: 0.4, ease: 'easeOut' }}
                    onClick={() => onOpenKitchen(cook)}
                    className="group cursor-pointer overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-charcoal-900/5 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-charcoal-900/10"
                  >
                    <div className="relative aspect-[3/2] w-full overflow-hidden">
                      <img
                        src={coverImage || KITCHEN_PLACEHOLDER_IMAGE}
                        alt={displayName}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />

                      {isNew && (
                        <div className="absolute left-3 top-3 rounded-md bg-charcoal-900 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-white shadow-md">
                          New
                        </div>
                      )}

                      {fssaiVerified && (
                        <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-green-600 px-2.5 py-1 shadow-md">
                          <ShieldCheck className="h-3 w-3 text-white" />
                          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-white">FSSAI Verified</span>
                        </div>
                      )}

                      {nearby && (
                        <div className="absolute bottom-3 left-3 rounded-full bg-chili-500 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-white shadow-md">
                          Near you
                        </div>
                      )}
                    </div>

                    <div className="p-4">
                      <div className="mb-1 flex items-start justify-between gap-2">
                        <h3 className="truncate font-display text-lg font-bold tracking-tight text-charcoal-900 transition-colors group-hover:text-chili-500">
                          {displayName}
                        </h3>
                        {rating !== null && (
                          <span className="flex shrink-0 items-center gap-1 rounded-md bg-green-600/10 px-1.5 py-0.5 font-body text-[12.5px] font-bold text-green-700">
                            <Star className="h-3 w-3 fill-green-700 text-green-700" />
                            {rating.toFixed(1)}
                          </span>
                        )}
                      </div>

                      {cuisines.length > 0 && (
                        <p className="mb-1.5 truncate font-body text-[13px] font-medium text-charcoal-900/60">
                          {cuisines.slice(0, 3).join(', ')}
                        </p>
                      )}

                      {reviewCount !== null && reviewCount > 0 && (
                        <p className="mb-1.5 font-body text-[12px] text-charcoal-900/40">
                          {reviewCount}+ reviews
                        </p>
                      )}

                      {location ? (
                        <div className="mb-2.5 flex items-center gap-1 font-body text-[13px] text-charcoal-900/55">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{location}</span>
                        </div>
                      ) : (
                        <p className="mb-2.5 font-body text-[13px] text-charcoal-900/35">Location not added yet</p>
                      )}

                      {(dishCount > 0 || priceLabel || budgetForTwo !== null) && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-charcoal-900/8 pt-2.5 font-body text-[13px] text-charcoal-900/70">
                          {dishCount > 0 && (
                            <span className="flex items-center gap-1.5">
                              <Utensils className="h-3.5 w-3.5 text-gold-600" />
                              {dishCount} {dishCount === 1 ? 'dish' : 'dishes'}
                            </span>
                          )}
                          {priceLabel && (
                            <span className="flex items-center gap-1.5 font-semibold text-charcoal-900">
                              <Banknote className="h-3.5 w-3.5 text-chili-500" />
                              {priceLabel}
                            </span>
                          )}
                          {budgetForTwo !== null && (
                            <span className="flex items-center gap-1.5 font-semibold text-charcoal-900">
                              ₹{budgetForTwo} for two
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </>
        )}

        {filteredKitchens.length > 0 && (
          <div className="mt-16 flex justify-center">
            <button className="inline-flex items-center gap-2 rounded-xl border border-charcoal-900/10 bg-white px-6 py-3 font-body text-[14px] font-semibold text-charcoal-900 shadow-sm transition hover:bg-chili-50 hover:border-chili-300 hover:text-chili-600">
              Load more kitchens
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {dishesLoading && !kitchensLoading && cooks.length > 0 && (
          <p className="mt-4 text-center font-body text-[12px] text-charcoal-900/35">Loading menu details…</p>
        )}
      </div>

      {/* ── Footer ── */}
      <footer className="mt-20 border-t border-charcoal-900/10 bg-gradient-to-b from-white to-cream-50">
        <div className="px-6 py-12 sm:px-10 lg:px-16">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-chili-500 to-gold-500 shadow-sm">
                  <SteamMark className="h-5 w-5 text-white" />
                </div>
                <span className="font-display text-xl font-semibold text-charcoal-900">KANA</span>
              </div>
              <p className="mt-3 max-w-xs font-body text-[13px] leading-relaxed text-charcoal-900/60">
                Home-cooked meals from real kitchens in your neighborhood — no cloud kitchens, no chains.
              </p>
            </div>

            {([
              { key: 'company', heading: 'Company', links: ['About KANA', 'How it works', 'Trust & safety'] },
              { key: 'cooks', heading: 'For home cooks', links: ['Start selling on KANA', 'FSSAI verification', 'Cook resources'] },
              { key: 'support', heading: 'Support', links: ['Help center', 'Contact us', 'Terms & privacy'] },
            ] as const).map((group) => (
              <div key={group.heading}>
                <button
                  type="button"
                  onClick={() => openFooterPage(group.key)}
                  className="font-mono text-[10px] font-semibold uppercase tracking-widest text-charcoal-900/50 transition hover:text-chili-600 focus:outline-none focus-visible:text-chili-600"
                >
                  {group.heading}
                </button>
                <ul className="mt-4 space-y-3">
                  {group.links.map((label) => (
                    <li key={label}>
                      <button
                        type="button"
                        onClick={() => openFooterPage(group.key)}
                        className="text-left font-body text-[13px] text-charcoal-900/65 transition hover:text-chili-600 focus:outline-none focus-visible:text-chili-600"
                      >
                        {label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-5 border-t border-charcoal-900/10 pt-6 sm:flex-row sm:items-center">
            <p className="font-body text-[12px] text-charcoal-900/45">© {new Date().getFullYear()} KANA. All rights reserved.</p>
            <p className="font-body text-[12px] text-charcoal-900/45">Good food, made close to home.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
