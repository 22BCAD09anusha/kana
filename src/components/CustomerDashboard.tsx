import { useState, useRef, useEffect, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import ActiveOrderCard from './ActiveOrderCard'
import {
  Search,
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
  MicOff,
  Star,
  ArrowLeft,
  RotateCw,
  SlidersHorizontal,
  Share2,
  UserPlus,
  Wallet,
  Tag,
  Truck,
  ShoppingBag,
  Copy,
  Check,
  ChevronDown,
  Camera,
  type LucideIcon,
} from 'lucide-react'
import { fetchCooks } from '../lib/authService'
import { fetchDishesByCook, type Dish } from '../lib/dishService'
import { subscribeToCustomerOrders, type Order } from '../lib/orderService'
import SupportInbox from './SupportInbox'
import SteamMark from './SteamMark'
import type { UserProfile } from '../types'

interface CustomerDashboardProps {
  profile: UserProfile
  onProfileUpdate: (profile: UserProfile) => void
  onOpenKitchen: (cook: UserProfile) => void
}

// ── Images ──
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

const KITCHEN_PLACEHOLDER_IMAGE =
  'https://images.pexels.com/photos/8629187/pexels-photo-8629187.jpeg?auto=compress&cs=tinysrgb&w=800'

// ── Dish strip (decorative, not clickable) ──
const DISH_STRIP: { name: string; image: string }[] = [
  { name: 'Chicken Biryani', image: CATEGORIES[1].image },
  { name: 'Paneer Kathi Roll', image: CATEGORIES[2].image },
  { name: 'Classic Burger', image: CATEGORIES[0].image },
  { name: 'Hakka Noodles', image: CATEGORIES[3].image },
  { name: 'Margherita Pizza', image: CATEGORIES[5].image },
  { name: 'Rasmalai', image: CATEGORIES[6].image },
  { name: 'Masala Dosa', image: CATEGORIES[7].image },
  { name: 'Butter Chicken', image: CATEGORIES[4].image },
  { name: 'Veg Dum Biryani', image: CATEGORIES[1].image },
  { name: 'Chicken Kathi Roll', image: CATEGORIES[2].image },
  { name: 'Chilli Paneer', image: CATEGORIES[3].image },
  { name: 'Farmhouse Pizza', image: CATEGORIES[5].image },
  { name: 'Gulab Jamun', image: CATEGORIES[6].image },
  { name: 'Idli Sambar', image: CATEGORIES[7].image },
  { name: 'Chole Bhature', image: CATEGORIES[4].image },
  { name: 'Chocolate Brownie', image: CATEGORIES[6].image },
]
const STRIP_GROUP = [...DISH_STRIP, ...DISH_STRIP]

// ── Coupons ──
type Coupon = {
  id: string
  code: string
  headline: string
  subtitle: string
  terms: string
  newUsersOnly?: boolean
  icon: LucideIcon
  from: string
  to: string
}

const COUPONS: Coupon[] = [
  { id: 'first100', code: 'FIRST100', headline: '₹100 OFF', subtitle: 'Your first order above ₹199', terms: 'New customers only. One use per account.', newUsersOnly: true, icon: Gift, from: 'from-chili-500', to: 'to-chili-600' },
  { id: 'freedel', code: 'FREEDEL', headline: 'Free delivery', subtitle: 'On your first 2 delivery orders', terms: 'Delivery orders only. Not valid for self pickup.', newUsersOnly: true, icon: Truck, from: 'from-orange-500', to: 'to-amber-500' },
  { id: 'welcome50', code: 'WELCOME50', headline: '50% OFF', subtitle: 'Up to ₹75 on your first order', terms: 'New customers only. Maximum discount ₹75.', newUsersOnly: true, icon: Sparkles, from: 'from-fuchsia-500', to: 'to-rose-500' },
  { id: 'kana20', code: 'KANA20', headline: '20% OFF', subtitle: 'On orders above ₹349', terms: 'All kitchens. Maximum discount ₹120.', icon: Percent, from: 'from-violet-600', to: 'to-indigo-600' },
  { id: 'pickup30', code: 'PICKUP30', headline: '₹30 OFF', subtitle: 'On self pickup orders', terms: 'Applies when you choose self pickup at checkout.', icon: ShoppingBag, from: 'from-sky-500', to: 'to-cyan-600' },
  { id: 'weekend15', code: 'WEEKEND15', headline: '15% OFF', subtitle: 'Weekend lunch and dinner', terms: 'Saturday and Sunday only. Maximum discount ₹60.', icon: Tag, from: 'from-amber-500', to: 'to-orange-600' },
  { id: 'dessert40', code: 'SWEET40', headline: '₹40 OFF', subtitle: 'On desserts above ₹150', terms: 'Applies to kitchens with dessert items.', icon: Sparkles, from: 'from-pink-500', to: 'to-rose-600' },
  { id: 'refer100', code: 'REFER100', headline: '₹100 credit', subtitle: 'Refer a friend, you both earn', terms: 'Credit is added after your friend’s first delivered order.', icon: UserPlus, from: 'from-green-500', to: 'to-emerald-600' },
]

const COUPONS_VISIBLE_BY_DEFAULT = 6

// ── Static placeholder kitchens ──
// Remove this array once real kitchens fill the list.
const STATIC_KITCHENS: {
  name: string
  location: string
  image: string
  cuisines: string[]
  budgetForTwo: number
  rating: number
  reviewCount: number
  isNew: boolean
  dishes: { name: string; price: number }[]
}[] = [
  {
    name: "Amma's Idli House", location: 'Jayanagar, Bengaluru', image: MENU_FOOD_IMAGES.southIndian,
    cuisines: ['South Indian', 'Beverages'], budgetForTwo: 150, rating: 4.6, reviewCount: 320, isNew: false,
    dishes: [
      { name: 'Masala Dosa with Sambar & Chutney', price: 80 },
      { name: 'Idli Vada Combo', price: 60 },
      { name: 'Filter Coffee', price: 40 },
    ],
  },
  {
    name: 'Punjabi Rasoi', location: 'Koramangala, Bengaluru', image: MENU_FOOD_IMAGES.indian,
    cuisines: ['North Indian'], budgetForTwo: 350, rating: 4.4, reviewCount: 210, isNew: false,
    dishes: [
      { name: 'Paneer Butter Masala', price: 220 },
      { name: 'Dal Makhani', price: 180 },
      { name: 'Chole Bhature', price: 120 },
      { name: 'Butter Naan', price: 45 },
    ],
  },
  {
    name: 'Kothnur Biryani Co.', location: 'Kothnur, Bengaluru', image: MENU_FOOD_IMAGES.biryani,
    cuisines: ['Biryani'], budgetForTwo: 280, rating: 4.5, reviewCount: 540, isNew: false,
    dishes: [
      { name: 'Homestyle Chicken Biryani', price: 260 },
      { name: 'Veg Dum Biryani', price: 190 },
      { name: 'Raita', price: 40 },
    ],
  },
  {
    name: 'Roll Junction', location: 'HSR Layout, Bengaluru', image: MENU_FOOD_IMAGES.roll,
    cuisines: ['Rolls'], budgetForTwo: 220, rating: 4.2, reviewCount: 150, isNew: true,
    dishes: [
      { name: 'Paneer Kathi Roll', price: 120 },
      { name: 'Chicken Kathi Roll', price: 140 },
    ],
  },
  {
    name: 'Sweet Tooth Kitchen', location: 'Indiranagar, Bengaluru', image: MENU_FOOD_IMAGES.dessert,
    cuisines: ['Desserts'], budgetForTwo: 260, rating: 4.7, reviewCount: 410, isNew: false,
    dishes: [
      { name: 'Rasmalai', price: 90 },
      { name: 'Gulab Jamun', price: 60 },
      { name: 'Chocolate Brownie with Ice Cream', price: 150 },
    ],
  },
  {
    name: 'Wok & Noodle Bay', location: 'Whitefield, Bengaluru', image: MENU_FOOD_IMAGES.noodles,
    cuisines: ['Chinese'], budgetForTwo: 300, rating: 4.1, reviewCount: 96, isNew: false,
    dishes: [
      { name: 'Hakka Noodles', price: 150 },
      { name: 'Chilli Chicken', price: 210 },
    ],
  },
  {
    name: 'Pizza Nonna', location: 'Electronic City, Bengaluru', image: MENU_FOOD_IMAGES.pizza,
    cuisines: ['Pizza'], budgetForTwo: 400, rating: 4.3, reviewCount: 180, isNew: false,
    dishes: [
      { name: 'Margherita Pizza', price: 240 },
      { name: 'Farmhouse Pizza', price: 320 },
    ],
  },
  {
    name: 'Burger Hut Home', location: 'BTM Layout, Bengaluru', image: MENU_FOOD_IMAGES.burger,
    cuisines: ['Burgers'], budgetForTwo: 200, rating: 4.0, reviewCount: 88, isNew: true,
    dishes: [
      { name: 'Classic Veg Burger', price: 110 },
      { name: 'Chicken Burger', price: 150 },
    ],
  },
]

// ── Footer pages ──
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

const NEW_KITCHEN_WINDOW_DAYS = 14
const BUDGET_FRIENDLY_THRESHOLD = 200
const UNDER_FOR_TWO_THRESHOLD = 300
const TOP_RATED_THRESHOLD = 4

// ── Kitchen view model (real cooks and static placeholders share this) ──
type DishView = { name: string; price: number; description: string }

type KitchenView = {
  key: string
  cook: UserProfile | null
  displayName: string
  location: string | null
  image: string
  cuisines: string[]
  budgetForTwo: number | null
  rating: number | null
  reviewCount: number | null
  fssaiVerified: boolean
  nearby: boolean
  isNew: boolean
  hasPhoto: boolean
  comingSoon: boolean
  dishes: DishView[]
  minPrice: number | null
  maxPrice: number | null
  avgPrice: number | null
}

// Rough "near you" signal: a shared comma-separated part of the two areas.
function looksNearby(kitchenLocation: string | null, savedLocation: string | null): boolean {
  if (!kitchenLocation || !savedLocation) return false
  const partsA = kitchenLocation.toLowerCase().split(',').map((p) => p.trim()).filter(Boolean)
  const partsB = savedLocationToText(savedLocation).toLowerCase().split(',').map((p) => p.trim()).filter(Boolean)
  return partsA.some((a) => partsB.some((b) => a === b))
}

function savedLocationToText(saved: string): string {
  try {
    const parsed = JSON.parse(saved)
    if (parsed && typeof parsed === 'object' && 'pincode' in parsed) {
      return [parsed.area, parsed.city].filter(Boolean).join(', ')
    }
  } catch {
    // Legacy plain-text location.
  }
  return saved
}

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

function dishDescription(d: Dish): string {
  const extra = d as Dish & { description?: string | null; category?: string | null }
  return `${extra.description ?? ''} ${extra.category ?? ''}`
}

function priceStats(dishes: DishView[]) {
  const prices = dishes.map((d) => d.price)
  if (prices.length === 0) return { minPrice: null, maxPrice: null, avgPrice: null }
  return {
    minPrice: Math.min(...prices),
    maxPrice: Math.max(...prices),
    avgPrice: prices.reduce((a, b) => a + b, 0) / prices.length,
  }
}

// ── Voice search (Web Speech API) ──
type SpeechResultList = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>
interface SpeechRecognitionInstance {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((event: { results: SpeechResultList }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechRecognitionCtor = new () => SpeechRecognitionInstance

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const VOICE_ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow it in your browser settings and try again.',
  'service-not-allowed': 'Microphone access was blocked. Allow it in your browser settings and try again.',
  'no-speech': 'We didn’t hear anything. Tap the mic and try again.',
  'audio-capture': 'No microphone was found on this device.',
  network: 'Voice search needs an internet connection.',
}

// ── Hero headline animation ──
const heroLetterContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.025 } },
}
const heroLetter = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: 'easeOut' as const } },
}

function AnimatedLetters({ text }: { text: string }) {
  return (
    <>
      {text.split('').map((char, i) => (
        <motion.span key={i} variants={heroLetter} className="inline-block whitespace-pre">
          {char}
        </motion.span>
      ))}
    </>
  )
}

// ── Visual system ──
const FONT_DISPLAY = "'Fraunces', Georgia, serif"
const FONT_BODY = "'Plus Jakarta Sans', system-ui, sans-serif"

const KANA_STYLES = `
@keyframes kanaDrift { 0%,100% { transform: translate3d(0,0,0) scale(1) } 50% { transform: translate3d(18px,-12px,0) scale(1.04) } }
@keyframes kanaFloat { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-3px) } }
@keyframes kanaShimmer { 0% { background-position: -200% 0 } 100% { background-position: 200% 0 } }
@keyframes kanaGradient { 0%,100% { background-position: 0% 50% } 50% { background-position: 100% 50% } }
@keyframes kanaMarquee { from { transform: translateX(0) } to { transform: translateX(-50%) } }
.kana-drift { animation: kanaDrift 16s ease-in-out infinite; }
.kana-float { animation: kanaFloat 5s ease-in-out infinite; }
.kana-shimmer { background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.45) 50%, transparent 70%); background-size: 200% 100%; animation: kanaShimmer 3.5s linear infinite; }
.kana-gradient-text { background-size: 200% 200%; animation: kanaGradient 6s ease infinite; }
.kana-marquee { animation: kanaMarquee 48s linear infinite; }
.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
`

// ── KANA photo mosaic ──
const KANA_LETTERS = [
  ['X...X', 'X..X.', 'X.X..', 'XX...', 'X.X..', 'X..X.', 'X...X'],
  ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  ['X...X', 'XX..X', 'XX..X', 'X.X.X', 'X..XX', 'X..XX', 'X...X'],
  ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
]

const KANA_FOOD_PHOTOS = CATEGORIES.map((c) => c.image.replace('w=600', 'w=400'))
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
          className="kana-float aspect-square overflow-hidden rounded-[6px] shadow-md ring-1 ring-white/70"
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
      className="relative mx-auto grid w-full max-w-[560px] grid-cols-[repeat(23,minmax(0,1fr))] gap-[3px]"
    >
      {cells}
    </div>
  )
}

export default function CustomerDashboard({ profile, onOpenKitchen }: CustomerDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilters, setActiveFilters] = useState<string[]>([])
  const [activeCuisines, setActiveCuisines] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<'recommended' | 'rating' | 'price' | 'dishes'>('recommended')
  const kitchensSectionRef = useRef<HTMLDivElement>(null)

  const [toast, setToast] = useState<string | null>(null)
  const [showAllCoupons, setShowAllCoupons] = useState(false)

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null)
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)

  const [customerOrders, setCustomerOrders] = useState<Order[] | null>(null)

  const [heroAnimKey, setHeroAnimKey] = useState(0)
  const [footerPage, setFooterPage] = useState<FooterPageKey | null>(null)
  const [footerHeroSlide, setFooterHeroSlide] = useState(0)
  const [flippedCards, setFlippedCards] = useState<Set<string>>(new Set())
  const footerScrollPosition = useRef(0)

  const [cooks, setCooks] = useState<UserProfile[]>([])
  const [kitchensLoading, setKitchensLoading] = useState(true)
  const [kitchensError, setKitchensError] = useState<string | null>(null)

  const [dishesByCook, setDishesByCook] = useState<Map<string, Dish[]>>(new Map())
  const [dishesLoading, setDishesLoading] = useState(true)

  const isFirstTimeUser = customerOrders !== null && customerOrders.length === 0

  useEffect(() => {
    return subscribeToCustomerOrders(profile.uid, setCustomerOrders, () => setCustomerOrders([]))
  }, [profile.uid])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 2200)
    return () => window.clearTimeout(id)
  }, [toast])

  useEffect(() => {
    return () => recognitionRef.current?.stop()
  }, [])

  useEffect(() => {
    let cancelled = false
    setKitchensLoading(true)
    setKitchensError(null)
    fetchCooks()
      .then((data) => {
        if (!cancelled) setCooks(data)
      })
      .catch(() => {
        if (!cancelled) setKitchensError('Could not load kitchens right now. Please try again.')
      })
      .finally(() => {
        if (!cancelled) setKitchensLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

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
        if (!cancelled) setDishesByCook(new Map(entries))
      })
      .finally(() => {
        if (!cancelled) setDishesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [cooks])

  useEffect(() => {
    const intervalId = setInterval(() => setHeroAnimKey((k) => k + 1), 7000)
    return () => clearInterval(intervalId)
  }, [])

  useEffect(() => {
    if (!footerPage) return
    const intervalId = window.setInterval(() => {
      setFooterHeroSlide((current) => (current + 1) % FOOTER_PAGES[footerPage].images.length)
    }, 4000)
    return () => window.clearInterval(intervalId)
  }, [footerPage])

  function toggleFilter(filter: string) {
    setActiveFilters((prev) => (prev.includes(filter) ? prev.filter((f) => f !== filter) : [...prev, filter]))
  }

  function toggleCuisine(cuisine: string) {
    setActiveCuisines((prev) => (prev.includes(cuisine) ? prev.filter((c) => c !== cuisine) : [...prev, cuisine]))
  }

  function clearAllFilters() {
    setActiveFilters([])
    setActiveCuisines([])
  }

  async function copyCouponCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setToast(`Copied ${code}`)
    } catch {
      setToast(`Code: ${code}`)
    }
  }

  // Real kitchens open in the shared Dashboard flow, where the cart lives.
  function openKitchen(kitchen: KitchenView) {
    if (kitchen.cook) {
      onOpenKitchen(kitchen.cook)
      return
    }
    setToast(`${kitchen.displayName} is launching soon on KANA`)
  }

  function toggleVoiceSearch() {
    if (listening) {
      recognitionRef.current?.stop()
      return
    }
    const Ctor = getSpeechRecognition()
    if (!Ctor) {
      setVoiceError('Voice search works in Chrome or Edge. Type your search instead.')
      return
    }
    setVoiceError(null)
    const rec = new Ctor()
    rec.lang = 'en-IN'
    rec.interimResults = true
    rec.continuous = false
    rec.maxAlternatives = 1
    rec.onresult = (event) => {
      let transcript = ''
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript
      }
      setSearchQuery(transcript.trim())
    }
    rec.onerror = (event) => {
      setVoiceError(VOICE_ERRORS[event.error] ?? 'Could not hear you. Please try again.')
      setListening(false)
    }
    rec.onend = () => setListening(false)
    recognitionRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch {
      setVoiceError('Could not start the microphone. Please try again.')
      setListening(false)
    }
  }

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

  const q = searchQuery.trim().toLowerCase()

  const realKitchens: KitchenView[] = cooks.map((cook) => {
    const dishes: DishView[] = (dishesByCook.get(cook.uid) ?? [])
      .filter((d) => d.isAvailable)
      .map((d) => ({ name: d.name, price: d.price, description: dishDescription(d) }))
    return {
      key: cook.uid,
      cook,
      displayName: cook.kitchenName?.trim() || cook.name,
      location: cook.kitchenLocation?.trim() || null,
      image: cook.photoUrl || KITCHEN_PLACEHOLDER_IMAGE,
      cuisines: (cook.cuisines ?? []).filter(Boolean),
      budgetForTwo: cook.budgetForTwo ?? null,
      rating: cook.rating ?? null,
      reviewCount: cook.reviewCount ?? null,
      fssaiVerified: !!cook.fssaiVerified,
      nearby: looksNearby(cook.kitchenLocation, profile.savedLocation),
      isNew: isRecentlyJoined(cook.createdAt),
      hasPhoto: !!cook.photoUrl,
      comingSoon: false,
      dishes,
      ...priceStats(dishes),
    }
  })

  const staticKitchenViews: KitchenView[] = STATIC_KITCHENS.map((s) => {
    const dishes: DishView[] = s.dishes.map((d) => ({ ...d, description: '' }))
    return {
      key: `static-${s.name}`,
      cook: null,
      displayName: s.name,
      location: s.location,
      image: s.image,
      cuisines: s.cuisines,
      budgetForTwo: s.budgetForTwo,
      rating: s.rating,
      reviewCount: s.reviewCount,
      fssaiVerified: false,
      nearby: looksNearby(s.location, profile.savedLocation),
      isNew: s.isNew,
      hasPhoto: true,
      comingSoon: true,
      dishes,
      ...priceStats(dishes),
    }
  })

  const allKitchens = [...realKitchens, ...staticKitchenViews]

  const allCuisines = Array.from(new Set(allKitchens.flatMap((k) => k.cuisines))).sort().slice(0, 12)

  const popularDishNames = Array.from(
    new Set(allKitchens.flatMap((k) => k.dishes.map((d) => d.name))),
  ).slice(0, 8)

  const dishResults = q
    ? allKitchens.flatMap((kitchen) =>
        kitchen.dishes
          .filter((d) => d.name.toLowerCase().includes(q) || d.description.toLowerCase().includes(q))
          .map((dish) => ({ dish, kitchen })),
      )
    : []

  const filteredKitchens = allKitchens.filter((k) => {
    if (q) {
      const nameOrLocation =
        k.displayName.toLowerCase().includes(q) || (k.location ?? '').toLowerCase().includes(q)
      const cuisineMatch = k.cuisines.some((c) => c.toLowerCase().includes(q))
      const dishMatch = dishResults.some((r) => r.kitchen.key === k.key)
      if (!nameOrLocation && !cuisineMatch && !dishMatch) return false
    }

    if (activeCuisines.length > 0 && !activeCuisines.some((c) => k.cuisines.includes(c))) return false

    return activeFilters.every((filter) => {
      switch (filter) {
        case 'FSSAI Verified': return k.fssaiVerified
        case 'Near you': return k.nearby
        case 'New': return k.isNew
        case 'Now serving': return k.dishes.length > 0
        case 'Budget friendly': return k.avgPrice !== null && k.avgPrice <= BUDGET_FRIENDLY_THRESHOLD
        case 'Top rated': return (k.rating ?? 0) >= TOP_RATED_THRESHOLD
        case 'Under ₹300 for two': return k.budgetForTwo !== null && k.budgetForTwo <= UNDER_FOR_TWO_THRESHOLD
        case 'With reviews': return (k.reviewCount ?? 0) > 0
        case 'Has photos': return k.hasPhoto
        default: return true
      }
    })
  })

  const sortedKitchens = [...filteredKitchens].sort((a, b) => {
    switch (sortBy) {
      case 'rating': return (b.rating ?? 0) - (a.rating ?? 0)
      case 'price': return (a.minPrice ?? 1e9) - (b.minPrice ?? 1e9)
      case 'dishes': return b.dishes.length - a.dishes.length
      default: return 0
    }
  })

  const visibleCoupons = [...COUPONS].sort((a, b) => {
    const aEligible = !a.newUsersOnly || isFirstTimeUser
    const bEligible = !b.newUsersOnly || isFirstTimeUser
    return Number(bEligible) - Number(aEligible)
  })
  const couponsToShow = showAllCoupons ? visibleCoupons : visibleCoupons.slice(0, COUPONS_VISIBLE_BY_DEFAULT)

  if (footerPage) {
    const page = FOOTER_PAGES[footerPage]
    return (
      <main className="min-h-screen bg-cream-50">
        <div className="mx-auto max-w-7xl px-5 pb-16 pt-6 sm:px-8 lg:px-12">
          <button
            type="button"
            onClick={closeFooterPage}
            className="inline-flex items-center gap-2 rounded-full border border-charcoal-900/10 bg-white px-4 py-2.5 text-[14px] font-semibold text-charcoal-900 shadow-sm transition hover:border-chili-500/30 hover:text-chili-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-chili-500"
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
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.24em] text-gold-400">KANA · Good food, close to home</p>
              <h1 className="mt-3 font-display text-4xl font-bold leading-tight sm:text-6xl">{page.title}</h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/90 sm:text-lg">{page.subtitle}</p>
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
                        <span className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 font-display text-sm font-bold text-chili-600 shadow-sm">0{index + 1}</span>
                        <span className="absolute bottom-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-chili-600 shadow-sm"><RotateCw className="h-4 w-4" /></span>
                      </div>
                      <div className="p-6">
                        <h2 className="font-display text-xl font-bold text-charcoal-900">{section.title}</h2>
                        <p className="mt-3 line-clamp-3 text-[15px] leading-relaxed text-charcoal-900/70">{section.description}</p>
                        <p className="mt-4 font-mono text-[11px] font-bold uppercase tracking-widest text-chili-600">Tap to flip and read more</p>
                      </div>
                    </div>
                    <div className="absolute inset-0 flex flex-col overflow-hidden rounded-2xl border border-chili-500/15 bg-gradient-to-br from-white to-cream-100 p-6 shadow-lg [backface-visibility:hidden] [transform:rotateY(180deg)] sm:p-7">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-chili-500/10 text-chili-600"><RotateCw className="h-4 w-4" /></span>
                      <h2 className="mt-5 font-display text-xl font-bold text-charcoal-900">{section.title}</h2>
                      <p className="mt-3 overflow-y-auto text-[15px] leading-relaxed text-charcoal-900/80">{section.backDescription}</p>
                      {'actionUrl' in section && section.actionUrl && (
                        <a
                          href={section.actionUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                          className="mt-5 inline-flex w-fit items-center gap-2 rounded-xl bg-chili-500 px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-chili-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-chili-500 focus-visible:ring-offset-2"
                        >
                          Visit official FSSAI portal <ArrowRight className="h-4 w-4" />
                        </a>
                      )}
                      <p className="mt-auto pt-4 font-mono text-[11px] font-bold uppercase tracking-widest text-chili-600">Tap to flip back</p>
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
              <span className="font-display font-bold text-charcoal-900">KANA</span>
            </div>
            <p className="text-[13px] font-medium text-charcoal-900/55">© {new Date().getFullYear()} KANA. All rights reserved.</p>
          </div>
        </div>
      </main>
    )
  }

  return (
    <div className="relative w-full bg-cream-50 font-medium" style={{ fontFamily: FONT_BODY }}>
      <style>{KANA_STYLES}</style>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-full bg-charcoal-900 px-5 py-3 text-[14px] font-semibold text-white shadow-2xl">
          <Check className="h-4 w-4 text-green-400" />
          {toast}
        </div>
      )}

      <div className="relative px-6 pt-5 sm:px-10 lg:px-16">
        {/* ── Hero ── */}
        <section className="relative mb-5 overflow-hidden rounded-[2rem] bg-gradient-to-br from-white via-[#fffaf2] to-chili-50 px-6 py-7 shadow-[0_25px_60px_-25px_rgba(154,52,18,0.3)] ring-1 ring-charcoal-900/5 sm:px-10 lg:px-14 lg:py-8">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden">
            <span
              className="kana-drift -ml-4 select-none whitespace-nowrap bg-gradient-to-r from-chili-500 via-gold-500 to-chili-600 bg-clip-text font-black leading-none tracking-tighter text-transparent opacity-[0.12] text-[200px] sm:text-[280px] lg:text-[360px]"
              style={{ fontFamily: FONT_DISPLAY }}
            >
              KANA
            </span>
          </div>

          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-chili-200 bg-white/90 px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-chili-600 shadow-sm backdrop-blur">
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
              className="mt-4 whitespace-nowrap text-[clamp(18px,3vw,46px)] font-black leading-tight tracking-tight text-charcoal-900"
              style={{ fontFamily: FONT_DISPLAY }}
            >
              <span aria-hidden="true">
                <AnimatedLetters text="Homemade meals from " />
                <span className="kana-gradient-text bg-gradient-to-r from-chili-500 via-gold-500 to-chili-600 bg-clip-text italic text-transparent">
                  <AnimatedLetters text="kitchens near you" />
                </span>
              </span>
            </motion.h1>

            <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1fr_1fr]">
              <div>
                <p className="max-w-xl text-[16px] leading-relaxed text-charcoal-900/75">
                  Order from real home cooks in your neighbourhood. Honest, home-cooked food, delivered or picked up.
                </p>

                <div className="relative mt-5 max-w-xl">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-5">
                    <Search className="h-5 w-5 text-chili-500" />
                  </div>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={listening ? 'Listening…' : 'Search dishes, kitchens or cuisines'}
                    aria-label="Search dishes, kitchens or cuisines"
                    className={`w-full rounded-2xl border bg-white py-3.5 pr-24 text-[16px] font-semibold text-charcoal-900 shadow-lg shadow-chili-900/5 transition-all placeholder:font-medium placeholder:text-charcoal-900/45 focus:outline-none focus:ring-4 ${listening ? 'border-chili-500 ring-chili-400/25' : 'border-charcoal-900/10 focus:border-chili-400 focus:ring-chili-400/15'}`}
                    style={{ paddingLeft: '3.25rem' }}
                  />
                  <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-2">
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="flex h-9 w-9 items-center justify-center rounded-full text-charcoal-900/45 transition hover:bg-charcoal-900/5 hover:text-charcoal-900"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={toggleVoiceSearch}
                      aria-label={listening ? 'Stop voice search' : 'Search by voice'}
                      aria-pressed={listening}
                      className={`relative flex h-10 w-10 items-center justify-center rounded-full transition ${listening ? 'bg-chili-500 text-white shadow-lg shadow-chili-500/40' : 'text-chili-500 hover:bg-chili-50'}`}
                    >
                      {listening && <span className="absolute inset-0 animate-ping rounded-full bg-chili-400/50" />}
                      {listening ? <MicOff className="relative h-4 w-4" /> : <Mic className="relative h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {listening && (
                  <p className="mt-2 flex items-center gap-2 text-[14px] font-semibold text-chili-600">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-chili-500" />
                    Listening… say a dish or kitchen name
                  </p>
                )}
                {voiceError && <p className="mt-2 text-[14px] font-semibold text-chili-600">{voiceError}</p>}

                {!searchQuery && popularDishNames.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-charcoal-900/50">Try</span>
                    {popularDishNames.slice(0, 6).map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setSearchQuery(name)}
                        className="rounded-full border border-charcoal-900/10 bg-white px-3 py-1.5 text-[13px] font-semibold text-charcoal-900/80 shadow-sm transition hover:border-chili-300 hover:text-chili-600"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative hidden lg:block">
                <KanaPhotoMosaic />
              </div>
            </div>
          </div>
        </section>
        <ActiveOrderCard orders={customerOrders} />

        {/* ── Decorative dish strip: not clickable, seamless loop ── */}
        <div aria-hidden="true" className="pointer-events-none mb-7 select-none overflow-hidden rounded-2xl bg-white/80 py-3 shadow-sm ring-1 ring-charcoal-900/5">
          <div className="kana-marquee flex w-max">
            {[0, 1].map((group) => (
              <div key={group} className="flex shrink-0">
                {STRIP_GROUP.map((dish, i) => (
                  <div key={`${group}-${i}`} className="flex shrink-0 flex-col items-center gap-1.5 pr-7">
                    <img src={dish.image} alt="" className="h-14 w-14 rounded-full object-cover shadow ring-2 ring-white" />
                    <span className="whitespace-nowrap text-[13px] font-bold text-charcoal-900">{dish.name}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* ── Coupons & deals ── */}
        <div className="mb-7">
          <div className="mb-3 flex items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-chili-500">Offers for you</p>
              <h2 className="text-[24px] font-bold tracking-tight text-charcoal-900 sm:text-[28px]" style={{ fontFamily: FONT_DISPLAY }}>
                Coupons & deals
              </h2>
            </div>
            {isFirstTimeUser && (
              <span className="hidden rounded-full bg-green-600 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white shadow-md md:inline-block">
                New-user offers unlocked
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {couponsToShow.map((coupon) => {
              const eligible = !coupon.newUsersOnly || isFirstTimeUser
              const Icon = coupon.icon
              return (
                <div
                  key={coupon.id}
                  className={`group relative flex overflow-hidden rounded-xl bg-gradient-to-br ${coupon.from} ${coupon.to} text-white shadow-md transition duration-300 hover:-translate-y-0.5 hover:shadow-lg ${eligible ? '' : 'opacity-60 saturate-50'}`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-[19px] font-extrabold leading-tight" style={{ fontFamily: FONT_DISPLAY }}>
                          {coupon.headline}
                        </p>
                        {coupon.newUsersOnly && (
                          <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-charcoal-900">
                            New users
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[14px] font-semibold text-white/95">{coupon.subtitle}</p>
                      <p className="truncate text-[12px] text-white/80">{coupon.terms}</p>
                    </div>
                  </div>

                  <div className="flex w-[108px] shrink-0 flex-col items-center justify-center gap-1.5 border-l-2 border-dashed border-white/50 bg-white/10 px-2">
                    <p className="text-center font-mono text-[12px] font-bold tracking-wider">{coupon.code}</p>
                    <button
                      type="button"
                      onClick={() => copyCouponCode(coupon.code)}
                      disabled={!eligible}
                      className="flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-charcoal-900 shadow-md transition hover:scale-105 disabled:cursor-not-allowed disabled:hover:scale-100"
                    >
                      <Copy className="h-3 w-3" />
                      {eligible ? 'Copy' : 'Used'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {visibleCoupons.length > COUPONS_VISIBLE_BY_DEFAULT && (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllCoupons((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-charcoal-900/10 bg-white px-5 py-2 text-[14px] font-bold text-charcoal-900 shadow-sm transition hover:border-chili-300 hover:text-chili-600"
              >
                {showAllCoupons ? 'Show fewer offers' : `See all ${visibleCoupons.length} offers`}
                <ChevronDown className={`h-4 w-4 transition-transform ${showAllCoupons ? 'rotate-180' : ''}`} />
              </button>
            </div>
          )}
        </div>

        {/* ── Refer & earn (compact) ── */}
        <div className="mb-8 flex flex-col gap-3 overflow-hidden rounded-xl bg-charcoal-900 px-5 py-4 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-chili-500 to-gold-500">
              <Percent className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[18px] font-bold" style={{ fontFamily: FONT_DISPLAY }}>Refer & earn: give ₹100, get ₹100</p>
              <p className="text-[13px] text-white/80">When your friend places their first order, you both get KANA credit.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { icon: Share2, label: 'Share' },
              { icon: UserPlus, label: 'Friend orders' },
              { icon: Wallet, label: 'You both earn' },
            ].map((step, i, steps) => (
              <div key={step.label} className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold text-white ring-1 ring-white/25">
                  <step.icon className="h-3 w-3" />
                  {step.label}
                </span>
                {i < steps.length - 1 && <ArrowRight className="h-3 w-3 text-white/60" />}
              </div>
            ))}
            <button
              type="button"
              onClick={() => copyCouponCode('REFER100')}
              className="rounded-full bg-gradient-to-r from-chili-500 to-gold-500 px-4 py-2 text-[13px] font-bold text-white shadow-md transition hover:scale-105"
            >
              Invite friends
            </button>
          </div>
        </div>

        {/* ── Dish results (when searching) ── */}
        {q && (
          <div className="mb-8">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-chili-500">Dishes</p>
            <h2 className="mb-3 text-[22px] font-bold tracking-tight text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
              {dishResults.length > 0
                ? `${dishResults.length} ${dishResults.length === 1 ? 'dish' : 'dishes'} matching “${searchQuery.trim()}”`
                : `No dishes matching “${searchQuery.trim()}”`}
            </h2>
            {dishResults.length > 0 && (
              <div className="no-scrollbar -mx-6 flex gap-3 overflow-x-auto px-6 pb-2">
                {dishResults.slice(0, 20).map(({ dish, kitchen }) => (
                  <button
                    key={`${kitchen.key}-${dish.name}`}
                    type="button"
                    onClick={() => openKitchen(kitchen)}
                    className="group flex w-[240px] shrink-0 items-center gap-3 rounded-xl bg-white p-3.5 text-left shadow-md ring-1 ring-charcoal-900/5 transition hover:-translate-y-0.5 hover:shadow-lg"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-chili-500 to-gold-500 text-white">
                      <Utensils className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-bold text-charcoal-900">{dish.name}</p>
                      <p className="truncate text-[13px] font-semibold text-charcoal-900/65">{kitchen.displayName}</p>
                    </div>
                    <span className="text-[14px] font-bold text-charcoal-900">₹{dish.price}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Kitchens ── */}
        <div ref={kitchensSectionRef} className="scroll-mt-6 pb-4">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-gold-600">Kitchens</p>
              <h2 className="text-[24px] font-bold tracking-tight text-charcoal-900 sm:text-[28px]" style={{ fontFamily: FONT_DISPLAY }}>
                Home Kitchens {profile.savedLocation ? 'near you' : ''}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-charcoal-900/60" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-full border border-charcoal-900/10 bg-white px-4 py-2 text-[14px] font-bold text-charcoal-900 shadow-sm focus:border-chili-400 focus:outline-none focus:ring-4 focus:ring-chili-400/15"
                aria-label="Sort kitchens"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="no-scrollbar -mx-6 mb-2 flex items-center gap-2 overflow-x-auto px-6 pb-2">
            {FILTERS.map(({ id: filter, icon: Icon }) => {
              const isActive = activeFilters.includes(filter)
              return (
                <button
                  key={filter}
                  onClick={() => toggleFilter(filter)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13.5px] font-bold transition-all duration-200 ${isActive
                    ? 'border-transparent bg-gradient-to-r from-chili-500 to-gold-500 text-white shadow-md'
                    : 'border-charcoal-900/10 bg-white text-charcoal-900/85 shadow-sm hover:border-chili-300 hover:text-chili-600'
                    }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {filter}
                </button>
              )
            })}
          </div>

          {allCuisines.length > 0 && (
            <div className="no-scrollbar -mx-6 mb-5 flex items-center gap-2 overflow-x-auto px-6 pb-2">
              <span className="shrink-0 font-mono text-[11px] font-bold uppercase tracking-widest text-charcoal-900/60">Cuisine</span>
              {allCuisines.map((cuisine) => {
                const isActive = activeCuisines.includes(cuisine)
                return (
                  <button
                    key={cuisine}
                    onClick={() => toggleCuisine(cuisine)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[13px] font-bold transition-all duration-200 ${isActive
                      ? 'border-charcoal-900 bg-charcoal-900 text-white shadow-md'
                      : 'border-charcoal-900/10 bg-white text-charcoal-900/80 hover:border-chili-300 hover:text-chili-600'
                      }`}
                  >
                    {cuisine}
                  </button>
                )
              })}
            </div>
          )}

          {(activeFilters.length > 0 || activeCuisines.length > 0) && (
            <div className="mb-4 flex items-center gap-3 text-[14px] font-semibold text-charcoal-900/70">
              <span>{sortedKitchens.length} matching {sortedKitchens.length === 1 ? 'kitchen' : 'kitchens'}</span>
              <button onClick={clearAllFilters} className="rounded-full px-3 py-1 font-bold text-chili-600 transition hover:bg-chili-50">
                Clear all
              </button>
            </div>
          )}

          {kitchensLoading ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="overflow-hidden rounded-2xl bg-white p-3 shadow-sm">
                  <div className="kana-shimmer mb-3 aspect-[16/10] w-full rounded-xl bg-charcoal-900/8" />
                  <div className="kana-shimmer h-4 w-2/3 rounded bg-charcoal-900/8" />
                  <div className="kana-shimmer mt-2 h-3 w-1/2 rounded bg-charcoal-900/8" />
                </div>
              ))}
            </div>
          ) : kitchensError ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-white py-12 text-center">
              <p className="text-lg font-bold text-charcoal-900/60" style={{ fontFamily: FONT_DISPLAY }}>{kitchensError}</p>
            </div>
          ) : sortedKitchens.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-white py-12 text-center">
              <p className="text-lg font-bold text-charcoal-900/65" style={{ fontFamily: FONT_DISPLAY }}>No kitchens found.</p>
              <p className="mt-2 text-[15px] font-medium text-charcoal-900/55">Try a different dish, kitchen, or cuisine.</p>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {sortedKitchens.map((kitchen, i) => {
                const priceLabel =
                  kitchen.minPrice === null
                    ? null
                    : kitchen.minPrice === kitchen.maxPrice
                      ? `₹${kitchen.minPrice} for one`
                      : `₹${kitchen.minPrice}–₹${kitchen.maxPrice}`
                const matched = q ? dishResults.filter((r) => r.kitchen.key === kitchen.key).map((r) => r.dish) : []

                return (
                  <motion.div
                    key={kitchen.key}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i, 8) * 0.04, duration: 0.4, ease: 'easeOut' }}
                    onClick={() => openKitchen(kitchen)}
                    className="group relative cursor-pointer overflow-hidden rounded-2xl bg-white shadow-md ring-1 ring-charcoal-900/5 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_20px_40px_-12px_rgba(234,88,12,0.28)]"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden">
                      <img
                        src={kitchen.image}
                        alt={kitchen.displayName}
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-charcoal-900/60 via-transparent to-transparent" />

                      {kitchen.isNew && (
                        <div className="absolute left-2.5 top-2.5 rounded-full bg-charcoal-900 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white shadow-md">
                          New
                        </div>
                      )}
                      {kitchen.fssaiVerified && (
                        <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full bg-green-600 px-2 py-0.5 shadow-md">
                          <ShieldCheck className="h-3 w-3 text-white" />
                          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-white">Verified</span>
                        </div>
                      )}
                      {kitchen.comingSoon && (
                        <div className="absolute right-2.5 top-2.5 rounded-full bg-white/95 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-chili-600 shadow-md">
                          Launching soon
                        </div>
                      )}
                      {kitchen.nearby && (
                        <div className="absolute bottom-2.5 left-2.5 rounded-full bg-gradient-to-r from-chili-500 to-gold-500 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white shadow-md">
                          Near you
                        </div>
                      )}
                    </div>

                    <div className="p-4">
                      <div className="mb-1 flex items-start justify-between gap-2">
                        <h3 className="truncate text-[18px] font-bold tracking-tight text-charcoal-900 transition-colors group-hover:text-chili-500" style={{ fontFamily: FONT_DISPLAY }}>
                          {kitchen.displayName}
                        </h3>
                        {kitchen.rating !== null && (
                          <span className="flex shrink-0 items-center gap-1 rounded-full bg-green-600/10 px-2 py-0.5 text-[13px] font-bold text-green-700">
                            <Star className="h-3 w-3 fill-green-700 text-green-700" />
                            {kitchen.rating.toFixed(1)}
                          </span>
                        )}
                      </div>

                      {kitchen.cuisines.length > 0 && (
                        <p className="mb-1 truncate text-[14px] font-semibold text-charcoal-900/75">
                          {kitchen.cuisines.slice(0, 3).join(', ')}
                        </p>
                      )}

                      {kitchen.reviewCount !== null && kitchen.reviewCount > 0 && (
                        <p className="mb-1 text-[13px] font-semibold text-charcoal-900/55">{kitchen.reviewCount}+ reviews</p>
                      )}

                      {matched.length > 0 && (
                        <p className="mb-2 rounded-lg bg-chili-50 px-2.5 py-1.5 text-[13px] font-bold text-chili-700">
                          Serves {matched.slice(0, 2).map((d) => d.name).join(', ')}
                        </p>
                      )}

                      {kitchen.location ? (
                        <div className="mb-2 flex items-center gap-1 text-[14px] font-semibold text-charcoal-900/70">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-chili-500" />
                          <span className="truncate">{kitchen.location}</span>
                        </div>
                      ) : (
                        <p className="mb-2 text-[14px] font-medium text-charcoal-900/50">Location not added yet</p>
                      )}

                      {(kitchen.dishes.length > 0 || priceLabel || kitchen.budgetForTwo !== null) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-charcoal-900/8 pt-2.5 text-[13.5px] font-semibold text-charcoal-900/80">
                          {kitchen.dishes.length > 0 && (
                            <span className="flex items-center gap-1">
                              <Utensils className="h-3.5 w-3.5 text-gold-600" />
                              {kitchen.dishes.length} {kitchen.dishes.length === 1 ? 'dish' : 'dishes'}
                            </span>
                          )}
                          {priceLabel && (
                            <span className="flex items-center gap-1 font-bold text-charcoal-900">
                              <Banknote className="h-3.5 w-3.5 text-chili-500" />
                              {priceLabel}
                            </span>
                          )}
                          {kitchen.budgetForTwo !== null && (
                            <span className="font-bold text-charcoal-900">₹{kitchen.budgetForTwo} for two</span>
                          )}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )
              })}
            </div>
          )}

          {dishesLoading && !kitchensLoading && cooks.length > 0 && (
            <p className="mt-4 text-center text-[13px] font-semibold text-charcoal-900/50">Loading menu details…</p>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <footer className="relative mt-16 overflow-hidden bg-charcoal-900 text-white">
        <span
          aria-hidden="true"
          className="kana-drift pointer-events-none absolute -bottom-20 -right-6 select-none whitespace-nowrap font-black leading-none tracking-tighter text-white/[0.04] text-[220px] sm:text-[340px]"
          style={{ fontFamily: FONT_DISPLAY }}
        >
          KANA
        </span>

        <div className="relative px-6 py-14 sm:px-10 lg:px-16">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-chili-500 to-gold-500 shadow-lg shadow-chili-500/30">
                  <SteamMark className="h-5 w-5 text-white" />
                </div>
                <span className="text-2xl font-black tracking-tight" style={{ fontFamily: FONT_DISPLAY }}>KANA</span>
              </div>
              <p className="mt-4 max-w-xs text-[15px] leading-relaxed text-white/75">
                Home-cooked meals from real kitchens in your neighborhood. No cloud kitchens, no chains.
              </p>
            </div>

            {([
              { key: 'company', heading: 'Company', links: ['About KANA', 'How it works', 'Trust & safety'] },
              { key: 'cooks', heading: 'For home cooks', links: ['Start selling on KANA', 'FSSAI verification', 'Cook resources'] },
              { key: 'support', heading: 'Support', links: ['Help center', 'Contact us', 'Terms & privacy'] },
            ] as const).map((group) => (
              <div key={group.heading}>
                <p className="font-mono text-[12px] font-bold uppercase tracking-[0.2em] text-gold-400">{group.heading}</p>
                <ul className="mt-5 space-y-3">
                  {group.links.map((label) => (
                    <li key={label}>
                      <button
                        type="button"
                        onClick={() => openFooterPage(group.key)}
                        className="text-left text-[15px] font-medium text-white/75 transition hover:translate-x-1 hover:text-gold-400 focus:outline-none focus-visible:text-gold-400"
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
            <p className="text-[13px] font-medium text-white/60">© {new Date().getFullYear()} KANA. All rights reserved.</p>
            <p className="text-[13px] text-white/60" style={{ fontFamily: FONT_DISPLAY }}>
              <em>Good food, made close to home.</em>
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}