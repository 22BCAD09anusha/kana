import { useState, useRef, useEffect, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import KitchenMenu from './KitchenMenu'
import type { CartLine } from './OrderingPage'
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
  Camera,
  SlidersHorizontal,
  Share2,
  UserPlus,
  Wallet,
  Tag,
  type LucideIcon,
} from 'lucide-react'
import { fetchCooks } from '../lib/authService'
import { fetchDishesByCook, type Dish } from '../lib/dishService'
import SupportInbox from './SupportInbox'
import SteamMark from './SteamMark'
import type { UserProfile } from '../types'
import OrderingPage from './OrderingPage'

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

type Offer = {
  id: string
  title: string
  subtitle: string
  detail: string
  cta: string
  icon: LucideIcon
  from: string
  to: string
  tags?: string[]
  steps?: { icon: LucideIcon; label: string }[]
}

// Platform-wide promos — KANA's own offers, not claims about any specific
// kitchen's pricing, so they don't need to be backed by cook data.
const OFFERS: Offer[] = [
  {
    id: 'first-order',
    title: 'Free delivery',
    subtitle: 'On your first order',
    detail: 'Enjoy free delivery on your first KANA order from any home kitchen near you.',
    tags: ['New customers', 'Home delivery', 'Any kitchen'],
    cta: 'Order now',
    icon: Gift,
    from: 'from-chili-500',
    to: 'to-chili-600',
  },
  {
    id: 'refer',
    title: 'Refer & earn',
    subtitle: 'Give ₹100, get ₹100',
    detail: 'Invite a friend. When they place their first order, you both get ₹100 in KANA credit.',
    steps: [
      { icon: Share2, label: 'Share your invite' },
      { icon: UserPlus, label: 'Friend orders' },
      { icon: Wallet, label: 'You both earn' },
    ],
    cta: 'Invite friends',
    icon: Percent,
    from: 'from-green-500',
    to: 'to-green-600',
  },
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
// "Under ₹300 for two" uses the cook-entered budgetForTwo value.
const UNDER_FOR_TWO_THRESHOLD = 300
// "Top rated" means a cook-entered rating of 4.0 or above.
const TOP_RATED_THRESHOLD = 4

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
// Renders text letter by letter for the entrance animation. Each word is
// wrapped in its own nowrap group so the browser can only wrap between words,
// never in the middle of one (which is what split "from" into "f" and "rom").
// Renders text letter by letter for the entrance animation. Each word is kept
// together so it can't break mid-word, and a margin on each word (except the
// last) creates the space between words.
function AnimatedLetters({ text, className }: { text: string; className?: string }) {
  const words = text.trim().split(' ')
  return (
    <>
      {words.map((word, wi) => (
        <span
          key={wi}
          className={`inline-block whitespace-nowrap ${wi < words.length - 1 ? 'mr-[0.28em]' : ''}`}
        >
          {word.split('').map((char, i) => (
            <motion.span key={i} variants={heroLetter} className={`inline-block ${className ?? ''}`}>
              {char}
            </motion.span>
          ))}
        </span>
      ))}
    </>
  )
}

// ── KANA visual system ──
const FONT_DISPLAY = "'Fraunces', Georgia, serif"
const FONT_BODY = "'Plus Jakarta Sans', system-ui, sans-serif"

const KANA_STYLES = `
@keyframes kanaDrift { 0%,100% { transform: translate3d(0,0,0) scale(1) } 50% { transform: translate3d(18px,-12px,0) scale(1.04) } }
@keyframes kanaFloat { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-3px) } }
@keyframes kanaShimmer { 0% { background-position: -200% 0 } 100% { background-position: 200% 0 } }
@keyframes kanaGradient { 0%,100% { background-position: 0% 50% } 50% { background-position: 100% 50% } }
.kana-drift { animation: kanaDrift 16s ease-in-out infinite; }
.kana-float { animation: kanaFloat 5s ease-in-out infinite; }
.kana-shimmer { background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.45) 50%, transparent 70%); background-size: 200% 100%; animation: kanaShimmer 3.5s linear infinite; }
.kana-gradient-text { background-size: 200% 200%; animation: kanaGradient 6s ease infinite; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
header {
  background: linear-gradient(90deg, #2a1a0e 0%, #9a3412 50%, #ea580c 100%) !important;
  color: #fff7ed !important;
  box-shadow: 0 8px 24px -10px rgba(154, 52, 18, 0.5);
}
header span, header p, header h1, header h2 { color: #fff7ed !important; }

/* Header buttons: clear white border, visible icons, hover and focus highlight */
header button,
header a {
  opacity: 1 !important;
  color: #ffffff !important;
  background: rgba(255, 255, 255, 0.2) !important;
  border: 2px solid #ffffff !important;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25);
  transition: transform 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease, color 0.2s ease;
}
header button svg,
header a svg {
  color: #ffffff !important;
  stroke: #ffffff;
  opacity: 1 !important;
}
header button:hover,
header a:hover {
  background: #ffffff !important;
  color: #9a3412 !important;
  transform: translateY(-2px) scale(1.06);
  box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.35), 0 8px 20px rgba(0, 0, 0, 0.3);
}
header button:hover svg,
header a:hover svg {
  color: #9a3412 !important;
  stroke: #9a3412;
}
header button:active,
header a:active {
  transform: scale(0.96);
}
header button:focus-visible,
header a:focus-visible {
  outline: 3px solid #fde68a;
  outline-offset: 3px;
}
`

// ── KANA photo mosaic ──
// 7 rows × 23 columns: four letters (5 columns each) with 1-column gaps.
// Lit cells show a food photo; unlit cells show a small dot so the letter
// shapes stay readable.
const KANA_LETTERS = [
  ['X...X', 'X..X.', 'X.X..', 'XX...', 'X.X..', 'X..X.', 'X...X'], // K
  ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'], // A
  ['X...X', 'XX..X', 'XX..X', 'X.X.X', 'X..XX', 'X..XX', 'X...X'], // N
  ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'], // A
]

// Base food photos. Each lit tile picks one of these and then a different
// crop and colour tone, so neighbouring tiles don't look identical. To add
// more variety, paste extra photo URLs into this list.
const KANA_FOOD_PHOTOS = [
  CATEGORIES[0].image.replace('w=600', 'w=400'),
  CATEGORIES[1].image.replace('w=600', 'w=400'),
  CATEGORIES[2].image.replace('w=600', 'w=400'),
  CATEGORIES[3].image.replace('w=600', 'w=400'),
  CATEGORIES[4].image.replace('w=600', 'w=400'),
  CATEGORIES[5].image.replace('w=600', 'w=400'),
  CATEGORIES[6].image.replace('w=600', 'w=400'),
  CATEGORIES[7].image.replace('w=600', 'w=400'),
]

const KANA_CROPS = ['center', 'left center', 'right center', 'center top', 'center bottom']
const KANA_TONES = [
  'none',
  'saturate(1.4) hue-rotate(-8deg)',
  'brightness(1.08) contrast(1.05)',
  'sepia(0.15) saturate(1.25)',
  'saturate(1.2) brightness(0.95)',
]

function KanaPhotoMosaic() {
  let litIndex = 0

  const cells: ReactNode[] = []
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 23; c++) {
      // Map column to a letter (5 cols each, 1 gap column between letters).
      const letterIndex = Math.floor(c / 6)
      const colInLetter = c % 6
      const isGap = colInLetter === 5
      const pixel = !isGap && letterIndex < KANA_LETTERS.length
        ? KANA_LETTERS[letterIndex][r][colInLetter]
        : '.'

      if (pixel !== 'X') {
        cells.push(<div key={`${r}-${c}`} className="aspect-square rounded-full bg-charcoal-900/[0.07]" />)
        continue
      }

      const n = litIndex++
      const photo = KANA_FOOD_PHOTOS[n % KANA_FOOD_PHOTOS.length]
      const crop = KANA_CROPS[Math.floor(n / KANA_FOOD_PHOTOS.length) % KANA_CROPS.length]
      const tone = KANA_TONES[Math.floor(n / (KANA_FOOD_PHOTOS.length * KANA_CROPS.length)) % KANA_TONES.length]

      cells.push(
        <div
          key={`${r}-${c}`}
          className="kana-float aspect-square overflow-hidden rounded-[6px] shadow-sm ring-1 ring-white/70"
          style={{ animationDelay: `-${(n % 9) * 0.6}s` }}
        >
          <img
            src={photo}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
            style={{ objectPosition: crop, filter: tone }}
          />
        </div>
      )
    }
  }

  return (
    <div
      role="img"
      aria-label="KANA"
      className="relative mx-auto grid w-full max-w-[640px] grid-cols-[repeat(23,minmax(0,1fr))] gap-[3px]"
    >
      {cells}
    </div>
  )
}

export default function CustomerDashboard({ profile, onProfileUpdate, onOpenKitchen }: CustomerDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilters, setActiveFilters] = useState<string[]>([])
  const [activeCuisines, setActiveCuisines] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<'recommended' | 'rating' | 'price' | 'dishes'>('recommended')
  const [isHoveringSlider, setIsHoveringSlider] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const kitchensSectionRef = useRef<HTMLDivElement>(null)

  // Which "What's on your mind?" category is selected, if any. Cook profiles
  // don't store a cuisine field (see types.ts), so this runs the category
  // name through the same name/location search kitchens already support —
  // a real, working filter, just not true cuisine matching yet.
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [openedKitchen, setOpenedKitchen] = useState<UserProfile | null>(null)
  const [checkingOut, setCheckingOut] = useState(false)
const [cart, setCart] = useState<CartLine[]>([])

function handleUpdateQuantity(dishId: string, quantity: number) {
  const dish = openedKitchen
    ? dishesByCook.get(openedKitchen.uid)?.find((d) => d.id === dishId)
    : undefined

  setCart((prev) => {
    if (quantity <= 0) return prev.filter((l) => l.dish.id !== dishId)
    const existing = prev.find((l) => l.dish.id === dishId)
    if (existing) {
      return prev.map((l) => (l.dish.id === dishId ? { ...l, quantity } : l))
    }
    return dish ? [...prev, { dish, quantity }] : prev
  })
}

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
    let intervalId: ReturnType<typeof setInterval> | undefined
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
    return () => {
      if (intervalId !== undefined) clearInterval(intervalId)
    }
  }, [isHoveringSlider])

  function toggleFilter(filter: string) {
    setActiveFilters((prev) =>
      prev.includes(filter)
        ? prev.filter((f) => f !== filter)
        : [...prev, filter]
    )
  }

  function toggleCuisine(cuisine: string) {
    setActiveCuisines((prev) =>
      prev.includes(cuisine)
        ? prev.filter((c) => c !== cuisine)
        : [...prev, cuisine]
    )
  }

  function clearAllFilters() {
    setActiveFilters([])
    setActiveCuisines([])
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

  // Scroll the customer to the available home kitchens when they click
  // the "Order now" offer button.
  function handleOrderNow() {
    kitchensSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }

  // Share the currently running KANA app URL with friends. Devices that
  // support the native share sheet can choose WhatsApp, Messages, etc.
  // Desktop browsers fall back to copying the link to the clipboard.
  async function handleInviteFriends() {
    const appLink = window.location.origin
    const shareData = {
      title: 'Join me on KANA!',
      text: 'Discover delicious homemade food from nearby home kitchens. Join me on KANA!',
      url: appLink,
    }

    if (navigator.share) {
      try {
        await navigator.share(shareData)
        return
      } catch (error) {
        // Closing the share sheet is not an error and should not trigger
        // a clipboard message.
        if (error instanceof Error && error.name === 'AbortError') return
      }
    }

    try {
      await navigator.clipboard.writeText(appLink)
      window.alert('KANA app link copied! Share it with your friends.')
    } catch {
      // Clipboard may be unavailable in an insecure context or browser.
      window.prompt('Copy your KANA app link:', appLink)
    }
  }

  const FILTERS: { id: string; icon: LucideIcon }[] = [
    { id: 'Near you', icon: MapPin },
    { id: 'FSSAI Verified', icon: ShieldCheck },
    { id: 'New', icon: Sparkles },
    { id: 'Now serving', icon: Utensils },
    { id: 'Budget friendly', icon: Banknote },
    { id: 'Top rated', icon: Star },
    { id: 'Under ₹300 for two', icon: Wallet },
    { id: 'With reviews', icon: Tag },
    { id: 'Has photos', icon: Camera },
  ]

  const SORT_OPTIONS = [
    { id: 'recommended', label: 'Recommended' },
    { id: 'rating', label: 'Top rated first' },
    { id: 'price', label: 'Price: low to high' },
    { id: 'dishes', label: 'Most dishes' },
  ] as const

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

  // Cuisines actually offered by the registered kitchens, shown as chips.
  const allCuisines = Array.from(new Set(kitchens.flatMap((k) => k.cuisines))).sort().slice(0, 12)

  const filteredKitchens = kitchens.filter((k) => {
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase()
      const matchesName = k.displayName.toLowerCase().includes(q)
      const matchesLocation = !!k.location && k.location.toLowerCase().includes(q)
      if (!matchesName && !matchesLocation) return false
    }

    if (activeCuisines.length > 0 && !activeCuisines.some((c) => k.cuisines.includes(c))) return false

    if (activeFilters.length === 0) return true

    return activeFilters.every((filter) => {
      switch (filter) {
        case 'FSSAI Verified': return k.fssaiVerified
        case 'Near you': return k.nearby
        case 'New': return k.isNew
        case 'Now serving': return k.dishCount > 0
        case 'Budget friendly': return k.avgPrice !== null && k.avgPrice <= BUDGET_FRIENDLY_THRESHOLD
        case 'Top rated': return (k.rating ?? 0) >= TOP_RATED_THRESHOLD
        case 'Under ₹300 for two': return k.budgetForTwo !== null && k.budgetForTwo <= UNDER_FOR_TWO_THRESHOLD
        case 'With reviews': return (k.reviewCount ?? 0) > 0
        case 'Has photos': return !!k.coverImage
        default: return true
      }
    })
  })

  const sortedKitchens = [...filteredKitchens].sort((a, b) => {
    switch (sortBy) {
      case 'rating': return (b.rating ?? 0) - (a.rating ?? 0)
      case 'price': return (a.minPrice ?? 1e9) - (b.minPrice ?? 1e9)
      case 'dishes': return b.dishCount - a.dishCount
      default: return 0
    }
  })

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
if (openedKitchen && checkingOut) {
  return (
    <OrderingPage
      kitchen={openedKitchen}
      customer={profile}
      cart={cart}
      onUpdateQuantity={handleUpdateQuantity}
      onBack={() => {
        setCheckingOut(false)
        setOpenedKitchen(null)
      }}
      onOrderPlaced={() => setCart([])}
      onCustomerUpdate={onProfileUpdate}
    />
  )
}

if (openedKitchen) {
  return (
    <KitchenMenu
      kitchen={openedKitchen}
      dishes={dishesByCook.get(openedKitchen.uid) ?? []}
      quantities={Object.fromEntries(cart.map((l) => [l.dish.id, l.quantity]))}
      onUpdateQuantity={handleUpdateQuantity}
      onBack={() => setOpenedKitchen(null)}
      itemCount={cart.reduce((sum, l) => sum + l.quantity, 0)}
      subtotal={cart.reduce((sum, l) => sum + l.dish.price * l.quantity, 0)}
      onCheckout={() => setCheckingOut(true)}
    />
  )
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
    <div className="relative w-full bg-cream-50" style={{ fontFamily: FONT_BODY }}>
      <style>{KANA_STYLES}</style>

      <div className="relative px-6 pt-6 sm:px-10 lg:px-16">
        {/* ── Hero ── */}
        <section className="relative mb-6 overflow-hidden rounded-[2rem] bg-gradient-to-br from-white via-[#fffaf2] to-chili-50 px-6 py-10 shadow-[0_25px_60px_-25px_rgba(154,52,18,0.3)] ring-1 ring-charcoal-900/5 sm:px-10 lg:px-14 lg:py-12">
          {/* KANA watermark behind the headline */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden">
            <span
              className="kana-drift -ml-4 select-none whitespace-nowrap bg-gradient-to-r from-chili-500 via-gold-500 to-chili-600 bg-clip-text font-black leading-none tracking-tighter text-transparent opacity-[0.18] text-[220px] sm:text-[300px] lg:text-[400px]"
              style={{ fontFamily: FONT_DISPLAY }}
            >
              KANA
            </span>
          </div>

          <div className="relative grid items-center gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-chili-200 bg-white/80 px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-chili-600 shadow-sm backdrop-blur">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
                </span>
                Fresh from home kitchens
              </span>

              <motion.h1
                key={heroAnimKey}
                variants={heroLetterContainer}
                initial="hidden"
                animate="show"
                aria-label="Homemade meals from kitchens near you"
                className="mt-5 max-w-2xl text-[40px] font-black leading-[1.05] tracking-tight text-charcoal-900 sm:text-[52px] lg:text-[56px]"
                style={{ fontFamily: FONT_DISPLAY }}
              >
                <span aria-hidden="true" className="block">
                  <AnimatedLetters text="Homemade meals from " />
                </span>
                <span
                  aria-hidden="true"
                  className="kana-gradient-text block bg-gradient-to-r from-chili-500 via-gold-500 to-chili-600 bg-clip-text italic text-transparent"
                >
                  <AnimatedLetters text="kitchens near you" />
                </span>
              </motion.h1>

              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-charcoal-900/65">
                Order from real home cooks in your neighbourhood. Honest, home-cooked food, delivered or picked up.
              </p>

              {/* Search bar */}
              <div className="relative mt-6 max-w-xl">
                <div className="absolute inset-y-0 left-0 flex items-center pl-5">
                  <Search className="h-5 w-5 text-chili-500" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setSelectedCategory(null)
                  }}
                  placeholder="Search for a kitchen, dish, or dish area..."
                  className="w-full rounded-2xl border border-charcoal-900/10 bg-white py-3.5 pr-12 text-[15px] text-charcoal-900 shadow-lg shadow-chili-900/5 transition-all placeholder:text-charcoal-900/35 focus:border-chili-400 focus:outline-none focus:ring-4 focus:ring-chili-400/15"
                  style={{ paddingLeft: '3.25rem' }}
                />
                {searchQuery ? (
                  <button
                    onClick={() => {
                      setSearchQuery('')
                      setSelectedCategory(null)
                    }}
                    aria-label="Clear search"
                    className="absolute inset-y-0 right-0 flex items-center pr-4 text-charcoal-900/30 transition hover:text-charcoal-900/60"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <button aria-label="Search by voice" className="absolute inset-y-0 right-0 flex items-center pr-4 text-charcoal-900/30 transition hover:text-chili-500">
                    <Mic className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* KANA shaped photo mosaic */}
            <div className="relative">
              <KanaPhotoMosaic />
            </div>
          </div>
        </section>

        {/* ── Offers ── */}
        <div className="mb-6 grid gap-4 md:grid-cols-2">
          {OFFERS.map((offer) => (
            <div
              key={offer.id}
              className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br ${offer.from} ${offer.to} p-5 text-white shadow-lg transition duration-300 hover:-translate-y-0.5 hover:shadow-xl sm:p-6`}
            >
              <div aria-hidden="true" className="kana-shimmer pointer-events-none absolute inset-0 opacity-60" />
              <div className="relative flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30">
                    <offer.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[18px] font-bold leading-tight" style={{ fontFamily: FONT_DISPLAY }}>{offer.title}</p>
                    <p className="text-[13px] font-semibold text-white/90">{offer.subtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (offer.id === 'first-order') {
                      handleOrderNow()
                    } else if (offer.id === 'refer') {
                      void handleInviteFriends()
                    }
                  }}
                  className="shrink-0 rounded-full bg-white px-4 py-2 text-[12px] font-bold text-charcoal-900 shadow-md transition hover:scale-105 active:scale-95"
                >
                  {offer.cta}
                </button>
              </div>

              <p className="relative mt-4 text-[13px] leading-relaxed text-white/85">{offer.detail}</p>

              {offer.tags && (
                <div className="relative mt-4 flex flex-wrap gap-2">
                  {offer.tags.map((tag) => (
                    <span key={tag} className="rounded-full bg-white/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white ring-1 ring-white/25">
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {offer.steps && (
                <div className="relative mt-4 flex flex-wrap items-center gap-2">
                  {offer.steps.map((step, i, steps) => (
                    <div key={step.label} className="flex items-center gap-2">
                      <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[12px] font-semibold text-white ring-1 ring-white/25">
                        <step.icon className="h-3.5 w-3.5" />
                        {step.label}
                      </span>
                      {i < steps.length - 1 && <ArrowRight className="h-3.5 w-3.5 text-white/70" />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* ── Categories (compact) ── */}
        <div className="mb-8">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-chili-500">Explore</p>
              <h2 className="mt-1 text-[24px] font-bold tracking-tight text-charcoal-900 sm:text-[28px]" style={{ fontFamily: FONT_DISPLAY }}>
                What's on your mind?
              </h2>
              {selectedCategory && (
                <p className="mt-1 text-[12px] text-charcoal-900/50">
                  Showing kitchens matching <span className="font-semibold text-chili-500">{selectedCategory}</span> · tap again to clear
                </p>
              )}
            </div>
            <div className="hidden items-center gap-2 md:flex">
              <button
                onClick={() => scrollCategories('left')}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-charcoal-900/10 bg-white text-charcoal-900/60 shadow-sm transition hover:border-chili-300 hover:text-chili-500"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => scrollCategories('right')}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-charcoal-900/10 bg-white text-charcoal-900/60 shadow-sm transition hover:border-chili-300 hover:text-chili-500"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            ref={scrollRef}
            onMouseEnter={() => setIsHoveringSlider(true)}
            onMouseLeave={() => setIsHoveringSlider(false)}
            className="no-scrollbar -mx-6 flex items-center gap-5 overflow-x-auto px-6 pb-2 pt-1"
          >
            {infiniteCategories.map((cat, i) => {
              const isSelected = selectedCategory === cat.name
              return (
                <button
                  key={`${cat.id}-${i}`}
                  onClick={() => handleCategoryClick(cat.name)}
                  className="group flex w-[96px] shrink-0 cursor-pointer flex-col items-center gap-2.5 focus:outline-none"
                >
                  <div
                    className={`rounded-full p-[3px] transition-all duration-300 group-hover:-translate-y-1 ${isSelected
                      ? 'bg-gradient-to-br from-chili-500 to-gold-500 shadow-lg shadow-chili-500/35'
                      : 'bg-transparent group-hover:bg-gradient-to-br group-hover:from-chili-400 group-hover:to-gold-400 group-hover:shadow-lg'
                      }`}
                  >
                    <div className="h-[84px] w-[84px] overflow-hidden rounded-full bg-cream-100 shadow-md ring-4 ring-white">
                      <img
                        src={cat.image}
                        alt={cat.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
                      />
                    </div>
                  </div>
                  <span
                    className={`text-[13px] font-semibold transition-colors ${isSelected ? 'text-chili-500' : 'text-charcoal-900/80 group-hover:text-chili-500'
                      }`}
                    style={{ fontFamily: FONT_DISPLAY }}
                  >
                    {cat.name}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* ── Kitchens ── */}
        <div ref={kitchensSectionRef} className="scroll-mt-6">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold-600">Kitchens</p>
              <h2 className="mt-1 text-[24px] font-bold tracking-tight text-charcoal-900 sm:text-[28px]" style={{ fontFamily: FONT_DISPLAY }}>
                Home Kitchens {profile.savedLocation ? 'near you' : ''}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-charcoal-900/50" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-full border border-charcoal-900/10 bg-white px-4 py-2 text-[13px] font-semibold text-charcoal-900 shadow-sm focus:border-chili-400 focus:outline-none focus:ring-4 focus:ring-chili-400/15"
                aria-label="Sort kitchens"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Status filters */}
          <div className="no-scrollbar -mx-6 mb-3 flex items-center gap-2.5 overflow-x-auto px-6 pb-2">
            {FILTERS.map(({ id: filter, icon: Icon }) => {
              const isActive = activeFilters.includes(filter)
              return (
                <button
                  key={filter}
                  onClick={() => toggleFilter(filter)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-semibold transition-all duration-200 ${isActive
                    ? 'border-transparent bg-gradient-to-r from-chili-500 to-gold-500 text-white shadow-lg shadow-chili-500/30'
                    : 'border-charcoal-900/10 bg-white text-charcoal-900/75 shadow-sm hover:-translate-y-0.5 hover:border-chili-300 hover:text-chili-600 hover:shadow-md'
                    }`}
                  style={{ fontFamily: FONT_DISPLAY }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {filter}
                </button>
              )
            })}
          </div>

          {/* Cuisine chips built from the cuisines cooks actually entered */}
          {allCuisines.length > 0 && (
            <div className="no-scrollbar -mx-6 mb-6 flex items-center gap-2 overflow-x-auto px-6 pb-2">
              <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-widest text-charcoal-900/45">Cuisine</span>
              {allCuisines.map((cuisine) => {
                const isActive = activeCuisines.includes(cuisine)
                return (
                  <button
                    key={cuisine}
                    onClick={() => toggleCuisine(cuisine)}
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition-all duration-200 ${isActive
                      ? 'border-charcoal-900 bg-charcoal-900 text-white shadow-md'
                      : 'border-charcoal-900/10 bg-white text-charcoal-900/70 hover:border-chili-300 hover:text-chili-600'
                      }`}
                  >
                    {cuisine}
                  </button>
                )
              })}
            </div>
          )}

          {(activeFilters.length > 0 || activeCuisines.length > 0) && (
            <div className="mb-6 flex items-center gap-3 text-[13px] text-charcoal-900/60">
              <span>{sortedKitchens.length} matching {sortedKitchens.length === 1 ? 'kitchen' : 'kitchens'}</span>
              <button
                onClick={clearAllFilters}
                className="rounded-full px-3 py-1 font-semibold text-chili-600 transition hover:bg-chili-50"
              >
                Clear all
              </button>
            </div>
          )}

          {/* Kitchen feed */}
          {kitchensLoading ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="overflow-hidden rounded-3xl bg-white p-3 shadow-sm">
                  <div className="kana-shimmer relative mb-4 aspect-[4/3] w-full rounded-2xl bg-charcoal-900/8" />
                  <div className="kana-shimmer h-4 w-2/3 rounded bg-charcoal-900/8" />
                  <div className="kana-shimmer mt-2 h-3 w-1/2 rounded bg-charcoal-900/8" />
                </div>
              ))}
            </div>
          ) : kitchensError ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-charcoal-900/15 bg-white py-16 text-center">
              <p className="text-xl font-semibold text-charcoal-900/50" style={{ fontFamily: FONT_DISPLAY }}>{kitchensError}</p>
            </div>
          ) : sortedKitchens.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-charcoal-900/15 bg-white py-16 text-center">
              <p className="text-xl font-semibold text-charcoal-900/50" style={{ fontFamily: FONT_DISPLAY }}>
                {kitchens.length === 0 ? 'No kitchens have joined yet.' : 'No kitchens found.'}
              </p>
              <p className="mt-2 text-[14px] text-charcoal-900/40">
                {kitchens.length === 0 ? 'Check back soon as home cooks sign up.' : 'Try adjusting your filters or search query.'}
              </p>
            </div>
          ) : (
            <>
              {/* Real, computed count */}
              <div className="relative mb-6 flex items-center gap-4 overflow-hidden rounded-2xl bg-charcoal-900 px-5 py-4 shadow-xl">
                <div aria-hidden="true" className="kana-shimmer pointer-events-none absolute inset-0 opacity-[0.07]" />
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-chili-500 to-gold-500">
                  <Utensils className="h-4 w-4 text-white" />
                </div>
                <div className="relative">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-gold-400">
                    {sortedKitchens.length} {sortedKitchens.length === 1 ? 'kitchen' : 'kitchens'} to explore
                  </p>
                  <p className="text-[13px] text-white/65">
                    Every kitchen below is a real, registered home cook. Nothing here is placeholder data.
                  </p>
                </div>
              </div>

              <div className="grid gap-x-6 gap-y-8 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sortedKitchens.map(({ cook, displayName, location, coverImage, cuisines, budgetForTwo, rating, reviewCount, fssaiVerified, nearby, isNew, dishCount, minPrice, maxPrice }, i) => {
                  const priceLabel =
                    minPrice === null
                      ? null
                      : minPrice === maxPrice
                        ? `₹${minPrice} for one`
                        : `₹${minPrice}–₹${maxPrice}`

                  return (
                    <motion.div
                      key={cook.uid}
                      initial={{ opacity: 0, y: 24, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ delay: i * 0.05, duration: 0.5, ease: 'easeOut' }}
                      onClick={() => setOpenedKitchen(cook)}
                      className="group relative cursor-pointer overflow-hidden rounded-3xl bg-white shadow-md ring-1 ring-charcoal-900/5 transition-all duration-500 hover:-translate-y-2 hover:shadow-[0_25px_50px_-12px_rgba(234,88,12,0.28)]"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden">
                        <img
                          src={coverImage || KITCHEN_PLACEHOLDER_IMAGE}
                          alt={displayName}
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-charcoal-900/55 via-transparent to-transparent" />

                        {isNew && (
                          <div className="absolute left-3 top-3 rounded-full bg-charcoal-900 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-white shadow-md">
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
                          <div className="absolute bottom-3 left-3 rounded-full bg-gradient-to-r from-chili-500 to-gold-500 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-white shadow-md">
                            Near you
                          </div>
                        )}
                      </div>

                      <div className="p-5">
                        <div className="mb-1 flex items-start justify-between gap-2">
                          <h3 className="truncate text-[19px] font-bold tracking-tight text-charcoal-900 transition-colors group-hover:text-chili-500" style={{ fontFamily: FONT_DISPLAY }}>
                            {displayName}
                          </h3>
                          {rating !== null && (
                            <span className="flex shrink-0 items-center gap-1 rounded-full bg-green-600/10 px-2 py-0.5 text-[12.5px] font-bold text-green-700">
                              <Star className="h-3 w-3 fill-green-700 text-green-700" />
                              {rating.toFixed(1)}
                            </span>
                          )}
                        </div>

                        {cuisines.length > 0 && (
                          <p className="mb-1.5 truncate text-[13px] font-medium text-charcoal-900/60">
                            {cuisines.slice(0, 3).join(', ')}
                          </p>
                        )}

                        {reviewCount !== null && reviewCount > 0 && (
                          <p className="mb-1.5 text-[12px] text-charcoal-900/40">{reviewCount}+ reviews</p>
                        )}

                        {location ? (
                          <div className="mb-3 flex items-center gap-1 text-[13px] text-charcoal-900/55">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-chili-500" />
                            <span className="truncate">{location}</span>
                          </div>
                        ) : (
                          <p className="mb-3 text-[13px] text-charcoal-900/35">Location not added yet</p>
                        )}

                        {(dishCount > 0 || priceLabel || budgetForTwo !== null) && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-charcoal-900/8 pt-3 text-[13px] text-charcoal-900/70">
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
                              <span className="font-semibold text-charcoal-900">₹{budgetForTwo} for two</span>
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

          {sortedKitchens.length > 0 && (
            <div className="mt-12 flex justify-center">
              <button className="group inline-flex items-center gap-2 rounded-full border border-charcoal-900/10 bg-white px-7 py-3.5 text-[14px] font-semibold text-charcoal-900 shadow-sm transition hover:border-transparent hover:bg-gradient-to-r hover:from-chili-500 hover:to-gold-500 hover:text-white hover:shadow-lg hover:shadow-chili-500/30">
                Load more kitchens
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>
            </div>
          )}

          {dishesLoading && !kitchensLoading && cooks.length > 0 && (
            <p className="mt-4 text-center text-[12px] text-charcoal-900/35">Loading menu details…</p>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <footer className="relative mt-20 overflow-hidden bg-charcoal-900 text-white">
        <span
          aria-hidden="true"
          className="kana-drift pointer-events-none absolute -bottom-20 -right-6 select-none whitespace-nowrap font-black leading-none tracking-tighter text-white/[0.04] text-[220px] sm:text-[340px]"
          style={{ fontFamily: FONT_DISPLAY }}
        >
          KANA
        </span>

        <div className="relative px-6 py-16 sm:px-10 lg:px-16">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-chili-500 to-gold-500 shadow-lg shadow-chili-500/30">
                  <SteamMark className="h-5 w-5 text-white" />
                </div>
                <span className="text-2xl font-black tracking-tight" style={{ fontFamily: FONT_DISPLAY }}>KANA</span>
              </div>
              <p className="mt-4 max-w-xs text-[14px] leading-relaxed text-white/60">
                Home-cooked meals from real kitchens in your neighborhood. No cloud kitchens, no chains.
              </p>
            </div>

            {([
              { key: 'company', heading: 'Company', links: ['About KANA', 'How it works', 'Trust & safety'] },
              { key: 'cooks', heading: 'For home cooks', links: ['Start selling on KANA', 'FSSAI verification', 'Cook resources'] },
              { key: 'support', heading: 'Support', links: ['Help center', 'Contact us', 'Terms & privacy'] },
            ] as const).map((group) => (
              <div key={group.heading}>
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-gold-400">{group.heading}</p>
                <ul className="mt-5 space-y-3">
                  {group.links.map((label) => (
                    <li key={label}>
                      <button
                        type="button"
                        onClick={() => openFooterPage(group.key)}
                        className="text-left text-[14px] text-white/60 transition hover:translate-x-1 hover:text-gold-400 focus:outline-none focus-visible:text-gold-400"
                      >
                        {label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
            <p className="text-[12px] text-white/45">© {new Date().getFullYear()} KANA. All rights reserved.</p>
            <p className="text-[12px] text-white/45" style={{ fontFamily: FONT_DISPLAY }}>
              <em>Good food, made close to home.</em>
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}