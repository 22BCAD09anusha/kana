import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { LogOut, ShoppingBag, ChefHat, Bike, Shield, CheckCircle2, ShoppingCart, X, Loader2, Upload, ExternalLink, UtensilsCrossed, IndianRupee, Star, Check, AlertCircle, Camera, Phone, Pencil, Bell, ClipboardList, ChevronRight as ChevronRightIcon, MapPin, User } from 'lucide-react'
import SteamMark from './SteamMark'
import CustomerDashboard from './CustomerDashboard'
import CookMenu from './CookMenu'
import CookOrders from './CookOrders'
import DeliveryOrders from './DeliveryOrders'
import DeliveryPartnerHome from './DeliveryPartnerHome'
import OrderHistoryPanel from './OrderHistoryPanel'
import CookReviews from './CookReviews'
import AdminDashboard from './AdminDashboard'
import OrderingPage, { type CartLine } from './OrderingPage'
import LocationPicker, { reverseGeocode, geocodeAddress } from './LocationPicker'
import { subscribeToCookOrders, subscribeToCustomerOrders, subscribeToCookReviews, type Order, type Review } from '../lib/orderService'
import {
  logoutUser,
  verifyFssaiNumber,
  validateFssaiNumber,
  uploadFssaiCertificate,
  validateFssaiFile,
  updateKitchenProfile,
  updateKitchenLocation,
  updateDeliveryLocation,
  updateProfilePhoto,
  updateProfileDetails,
  validateProfilePhoto,
  validatePhoneNumber,
} from '../lib/authService'
import { fetchDishesByCook, type Dish } from '../lib/dishService'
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

const CUISINE_OPTIONS = [
  'North Indian', 'South Indian', 'Chinese', 'Biryani', 'Rolls',
  'Pizza', 'Burgers', 'Desserts', 'Beverages', 'Bengali', 'Gujarati', 'Maharashtrian',
]

const cardMotion = {
  hidden: { opacity: 0, y: 20 },
  show: (i: number) => ({
    opacity: 1, y: 0,
    transition: { delay: 0.08 * i, duration: 0.45, ease: 'easeOut' as const },
  }),
}

// Light pill around the location picker so the address is readable on the
// orange header. The [&_*] rules force the picker's text to dark.
const LOCATION_PILL =
  'w-full rounded-full bg-white px-1 py-0.5 shadow-lg ring-2 ring-white/70 [&_*]:!text-charcoal-900 [&_svg]:!text-chili-600'

export default function Dashboard({ profile: initialProfile }: DashboardProps) {
  const [loggingOut, setLoggingOut] = useState(false)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const [profile, setProfile] = useState(initialProfile)
  const [cookView, setCookView] = useState<'overview' | 'menu' | 'orders'>('overview')
  const [dishCount, setDishCount] = useState<number | null>(null)
  const [cookDishes, setCookDishes] = useState<Dish[]>([])

  // ── Live orders + notification badge (cook-only) ──
  const [cookOrders, setCookOrders] = useState<Order[]>([])
  const [unseenOrderCount, setUnseenOrderCount] = useState(0)
  const [cookReviews, setCookReviews] = useState<Review[]>([])
  const [seenOrderIds, setSeenOrderIds] = useState<Set<string> | null>(null)
  // Customer flow: the kitchen whose public menu is open. Null = browse view.
  const [viewingKitchen, setViewingKitchen] = useState<UserProfile | null>(null)

  // ── Live orders (customer-only) ──
  const [customerOrders, setCustomerOrders] = useState<Order[]>([])

  // ── Cart (customer flow) ──
  const [cart, setCart] = useState<CartLine[]>([])
  const [isCheckingOut, setIsCheckingOut] = useState(false)
  const [cartKitchen, setCartKitchen] = useState<UserProfile | null>(null)
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0)

  function handleUpdateCartQuantity(dishId: string, quantity: number) {
    setCart((prev) => {
      if (quantity <= 0) return prev.filter((l) => l.dish.id !== dishId)
      return prev.map((l) => (l.dish.id === dishId ? { ...l, quantity } : l))
    })
  }

  function handleAddOrUpdateCartItem(dish: Dish, quantity: number) {
    setCart((prev) => {
      if (quantity <= 0) return prev.filter((l) => l.dish.id !== dish.id)
      const exists = prev.some((l) => l.dish.id === dish.id)
      if (exists) return prev.map((l) => (l.dish.id === dish.id ? { ...l, quantity } : l))
      return [...prev, { dish, quantity }]
    })
  }

  function handleMenuUpdateQuantity(kitchen: UserProfile, dish: Dish, quantity: number) {
    if (cartKitchen && cartKitchen.uid !== kitchen.uid) {
      setCart(quantity > 0 ? [{ dish, quantity }] : [])
    } else {
      handleAddOrUpdateCartItem(dish, quantity)
    }
    setCartKitchen(kitchen)
  }

  // ── FSSAI form state ──
  const [fssaiNumber, setFssaiNumber] = useState('')
  const [fssaiSubmitting, setFssaiSubmitting] = useState(false)
  const [fssaiError, setFssaiError] = useState<string | null>(null)
  const [fssaiFileUploading, setFssaiFileUploading] = useState(false)
  const [fssaiFileError, setFssaiFileError] = useState<string | null>(null)

  // ── Kitchen profile (cook-only) ──
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>(initialProfile.cuisines ?? [])
  const [budgetForTwo, setBudgetForTwo] = useState(initialProfile.budgetForTwo != null ? String(initialProfile.budgetForTwo) : '')
  const [kitchenProfileSaving, setKitchenProfileSaving] = useState(false)
  const [kitchenProfileError, setKitchenProfileError] = useState<string | null>(null)
  const [kitchenProfileSaved, setKitchenProfileSaved] = useState(false)

  // ── Profile photo + phone (any role) ──
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [isEditingPhone, setIsEditingPhone] = useState(false)
  const [phoneInput, setPhoneInput] = useState(initialProfile.phone ?? '')
  const [phoneSaving, setPhoneSaving] = useState(false)
  const [phoneError, setPhoneError] = useState<string | null>(null)

  // ── Order History sub-panel (customer-only) ──
  const [isOrderHistoryOpen, setIsOrderHistoryOpen] = useState(false)

  // ── Kitchen location (cook-only) ──
  const [kitchenLocating, setKitchenLocating] = useState(false)
  const [kitchenLocationError, setKitchenLocationError] = useState<string | null>(null)
  const [kitchenLocationInput, setKitchenLocationInput] = useState(initialProfile.kitchenLocation ?? '')
  const [kitchenLocationSaving, setKitchenLocationSaving] = useState(false)

  // ── Delivery partner location (delivery-only) ──
  const [deliveryLocating, setDeliveryLocating] = useState(false)
  const [deliveryLocationError, setDeliveryLocationError] = useState<string | null>(null)
  const [deliveryLocationInput, setDeliveryLocationInput] = useState(initialProfile.deliveryLocation ?? '')
  const [deliveryLocationSaving, setDeliveryLocationSaving] = useState(false)

  // Lock body scroll while a panel is open
  useEffect(() => {
    if (isProfileOpen || isOrderHistoryOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = 'unset'
    }
    return () => { document.body.style.overflow = 'unset' }
  }, [isProfileOpen, isOrderHistoryOpen])

  useEffect(() => {
    if (profile.role !== 'cook') return
    let cancelled = false
    fetchDishesByCook(profile.uid).then((dishes) => {
      if (!cancelled) {
        setDishCount(dishes.length)
        setCookDishes(dishes)
      }
    }).catch(() => {})
    return () => { cancelled = true }
  }, [profile.role, profile.uid, cookView])

  // Live order feed for cooks. The first snapshot is the existing backlog and
  // only seeds the seen set. Later snapshots bump the bell badge for new ids.
  useEffect(() => {
    if (profile.role !== 'cook') return
    setSeenOrderIds(null)
    const unsubscribe = subscribeToCookOrders(profile.uid, (orders) => {
      setCookOrders(orders)
      setSeenOrderIds((prev) => {
        if (prev === null) return new Set(orders.map((o) => o.id))
        const newlyArrived = orders.filter((o) => !prev.has(o.id))
        if (newlyArrived.length > 0) {
          setUnseenOrderCount((count) => count + newlyArrived.length)
          const next = new Set(prev)
          newlyArrived.forEach((o) => next.add(o.id))
          return next
        }
        return prev
      })
    })
    return unsubscribe
  }, [profile.role, profile.uid])

  useEffect(() => {
    if (profile.role !== 'cook') return
    const unsubscribe = subscribeToCookReviews(profile.uid, setCookReviews)
    return unsubscribe
  }, [profile.role, profile.uid])

  useEffect(() => {
    if (profile.role !== 'customer') return
    const unsubscribe = subscribeToCustomerOrders(profile.uid, setCustomerOrders)
    return unsubscribe
  }, [profile.role, profile.uid])

  function openOrders() {
    setUnseenOrderCount(0)
    setCookView('orders')
  }

  // Reorder: replace the cart with this past order and jump to checkout.
  function handleReorderFromHistory(kitchen: UserProfile, lines: CartLine[]) {
    setCart(lines)
    setCartKitchen(kitchen)
    setViewingKitchen(kitchen)
    setIsCheckingOut(true)
    setIsProfileOpen(false)
    setIsOrderHistoryOpen(false)
  }

  function toggleCuisine(cuisine: string) {
    setKitchenProfileSaved(false)
    setSelectedCuisines((prev) =>
      prev.includes(cuisine) ? prev.filter((c) => c !== cuisine) : [...prev, cuisine]
    )
  }

  async function handleSaveKitchenProfile() {
    setKitchenProfileError(null)
    setKitchenProfileSaved(false)

    const budgetNum = budgetForTwo.trim() === '' ? null : Number(budgetForTwo)
    if (budgetNum !== null && (Number.isNaN(budgetNum) || budgetNum <= 0)) {
      setKitchenProfileError('Enter a valid budget for two.')
      return
    }

    setKitchenProfileSaving(true)
    try {
      const updated = await updateKitchenProfile(profile.uid, {
        cuisines: selectedCuisines,
        budgetForTwo: budgetNum,
        rating: profile.rating ?? null,
        reviewCount: profile.reviewCount ?? null,
      })
      setProfile(updated)
      setKitchenProfileSaved(true)
    } catch (err: unknown) {
      setKitchenProfileError((err as { message?: string }).message ?? 'Could not save your kitchen profile. Please try again.')
    } finally {
      setKitchenProfileSaving(false)
    }
  }

  async function handleSaveKitchenLocationText() {
    const trimmed = kitchenLocationInput.trim()
    if (!trimmed) {
      setKitchenLocationError('Please enter a location.')
      return
    }
    setKitchenLocationSaving(true)
    setKitchenLocationError(null)
    try {
      const coords = (await geocodeAddress(trimmed)) ?? undefined
      const updated = await updateKitchenLocation(profile.uid, trimmed, coords)
      setProfile(updated)
      setKitchenLocationError(
        coords
          ? 'Saved. This pin is a guess from the typed address and can be off. Stand at your kitchen and tap "Use current location" so customers get exact directions.'
          : "Saved, but couldn't pin an exact location. Use current location instead.",
      )
    } catch {
      setKitchenLocationError('Could not save your kitchen location. Please try again.')
    } finally {
      setKitchenLocationSaving(false)
    }
  }

  function useCurrentKitchenLocation() {
    setKitchenLocationError(null)
    if (!navigator.geolocation) {
      setKitchenLocationError('Location services are not available in this browser.')
      return
    }
    setKitchenLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const address = await reverseGeocode(pos.coords.latitude, pos.coords.longitude)
          const updated = await updateKitchenLocation(profile.uid, address, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          })
          setProfile(updated)
          setKitchenLocationInput(address)
        } catch {
          setKitchenLocationError('Could not detect your kitchen location. Please try again.')
        } finally {
          setKitchenLocating(false)
        }
      },
      () => {
        setKitchenLocationError('Location permission was denied.')
        setKitchenLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  async function handleSaveDeliveryLocationText() {
    const trimmed = deliveryLocationInput.trim()
    if (!trimmed) {
      setDeliveryLocationError('Please enter a location.')
      return
    }
    setDeliveryLocationSaving(true)
    setDeliveryLocationError(null)
    try {
      const coords = (await geocodeAddress(trimmed)) ?? undefined
      const updated = await updateDeliveryLocation(profile.uid, trimmed, coords)
      setProfile(updated)
      if (!coords) {
        setDeliveryLocationError("Saved, but couldn't pin an exact location for matching nearby deliveries. Try a more specific address, or use current location instead.")
      }
    } catch {
      setDeliveryLocationError('Could not save your location. Please try again.')
    } finally {
      setDeliveryLocationSaving(false)
    }
  }

  function useCurrentDeliveryLocation() {
    setDeliveryLocationError(null)
    if (!navigator.geolocation) {
      setDeliveryLocationError('Location services are not available in this browser.')
      return
    }
    setDeliveryLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const address = await reverseGeocode(pos.coords.latitude, pos.coords.longitude)
          const updated = await updateDeliveryLocation(profile.uid, address, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          })
          setProfile(updated)
          setDeliveryLocationInput(address)
        } catch {
          setDeliveryLocationError('Could not detect your location. Please try again.')
        } finally {
          setDeliveryLocating(false)
        }
      },
      () => {
        setDeliveryLocationError('Location permission was denied.')
        setDeliveryLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const config = ROLE_CONFIG[profile.role]

  async function handlePhotoSelect(file: File | null) {
    if (!file) return
    const validationError = validateProfilePhoto(file)
    if (validationError) {
      setPhotoError(validationError)
      return
    }
    setPhotoError(null)
    setPhotoUploading(true)
    try {
      const updated = await updateProfilePhoto(profile.uid, file)
      setProfile(updated)
    } catch (err: unknown) {
      setPhotoError((err as { message?: string }).message ?? 'Upload failed. Please try again.')
    } finally {
      setPhotoUploading(false)
    }
  }

  async function handleSavePhone() {
    setPhoneError(null)
    const trimmed = phoneInput.trim()
    if (trimmed.length > 0) {
      const validationError = validatePhoneNumber(trimmed)
      if (validationError) {
        setPhoneError(validationError)
        return
      }
    }
    setPhoneSaving(true)
    try {
      const updated = await updateProfileDetails(profile.uid, { phone: trimmed || null })
      setProfile(updated)
      setIsEditingPhone(false)
    } catch (err: unknown) {
      setPhoneError((err as { message?: string }).message ?? 'Could not save your phone number. Please try again.')
    } finally {
      setPhoneSaving(false)
    }
  }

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

  async function handleFssaiNumberSubmit() {
    const validationError = validateFssaiNumber(fssaiNumber)
    if (validationError) {
      setFssaiError(validationError)
      return
    }
    setFssaiSubmitting(true)
    setFssaiError(null)
    try {
      const updated = await verifyFssaiNumber(profile.uid, fssaiNumber)
      setProfile(updated)
      setFssaiNumber('')
    } catch (err: unknown) {
      setFssaiError((err as { message?: string }).message ?? 'Could not submit your license. Please try again.')
    } finally {
      setFssaiSubmitting(false)
    }
  }

  async function handleFssaiFileSelect(file: File | null) {
    if (!file) return
    const validationError = validateFssaiFile(file)
    if (validationError) {
      setFssaiFileError(validationError)
      return
    }
    setFssaiFileError(null)
    setFssaiFileUploading(true)
    try {
      const updated = await uploadFssaiCertificate(profile.uid, file)
      setProfile(updated)
    } catch (err: unknown) {
      setFssaiFileError((err as { message?: string }).message ?? 'Upload failed. Please try again.')
    } finally {
      setFssaiFileUploading(false)
    }
  }

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  if (profile.role === 'admin') {
    return <AdminDashboard profile={profile} onLogout={handleLogout} />
  }

  if (profile.role === 'cook' && cookView === 'menu') {
    return <CookMenu profile={profile} onBack={() => setCookView('overview')} />
  }

  if (profile.role === 'cook' && cookView === 'orders') {
    return <CookOrders profile={profile} onBack={() => setCookView('overview')} />
  }

  if (profile.role === 'customer' && viewingKitchen && isCheckingOut) {
    return (
      <OrderingPage
        kitchen={viewingKitchen}
        customer={profile}
        cart={cart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onBack={() => setIsCheckingOut(false)}
        onOrderPlaced={() => {
          setCart([])
          setCartKitchen(null)
          setIsCheckingOut(false)
          setViewingKitchen(null)
        }}
        onCustomerUpdate={setProfile}
      />
    )
  }

  if (profile.role === 'customer' && viewingKitchen) {
    return (
      <CookMenu
        profile={viewingKitchen}
        onBack={() => setViewingKitchen(null)}
        viewOnly
        cart={cartKitchen?.uid === viewingKitchen.uid ? cart : []}
        onUpdateQuantity={(dish, quantity) => handleMenuUpdateQuantity(viewingKitchen, dish, quantity)}
        onCheckout={() => setIsCheckingOut(true)}
      />
    )
  }

  return (
    <div className="min-h-screen bg-cream-50">
      {/* ── Top nav ── */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-gradient-to-r from-[#2a1a0e] via-[#9a3412] to-[#ea580c] shadow-lg">
        <div className="flex w-full items-center justify-between gap-4 px-4 py-3 sm:px-8 lg:px-12">
          {/* Brand */}
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 ring-2 ring-white/40 shadow-md">
              <SteamMark className="h-6 w-6 text-white" />
            </div>
            <span className="font-display text-[28px] font-black leading-none tracking-wide text-white drop-shadow-md">
              KANA
            </span>
          </div>

          {/* Location: light pill, centred (desktop) */}
          {profile.role === 'customer' && (
            <div className="hidden min-w-0 flex-1 justify-center sm:flex">
              <div className="w-full max-w-[600px]">
                <div className={LOCATION_PILL}>
                  <LocationPicker profile={profile} onUpdated={setProfile} variant="bar" />
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex shrink-0 items-center gap-3">
            {profile.role === 'customer' && (
              <button
                type="button"
                onClick={() => {
                  if (!cartKitchen || cart.length === 0) return
                  setViewingKitchen(cartKitchen)
                  setIsCheckingOut(true)
                }}
                disabled={cart.length === 0}
                aria-label="View cart"
                className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-white bg-white/20 text-white shadow-md transition hover:scale-105 hover:bg-white hover:text-[#9a3412] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100 disabled:hover:bg-white/20 disabled:hover:text-white"
              >
                <ShoppingCart className="h-6 w-6" strokeWidth={2.2} />
                {cartCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 font-mono text-[11px] font-bold text-[#9a3412] shadow">
                    {cartCount > 9 ? '9+' : cartCount}
                  </span>
                )}
              </button>
            )}

            {profile.role === 'cook' && (
              <button
                type="button"
                onClick={openOrders}
                aria-label="Orders"
                className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-white bg-white/20 text-white shadow-md transition hover:scale-105 hover:bg-white hover:text-[#9a3412]"
              >
                <Bell className="h-6 w-6" strokeWidth={2.2} />
                {unseenOrderCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 font-mono text-[11px] font-bold text-[#9a3412] shadow">
                    {unseenOrderCount > 9 ? '9+' : unseenOrderCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              aria-label="Open profile"
              title="Profile"
              className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-white/25 shadow-md transition hover:scale-105"
            >
              <User className="h-6 w-6 text-white" strokeWidth={2.2} />
              {profile.photoUrl && (
                <img
                  src={profile.photoUrl}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                  onError={(e) => { e.currentTarget.style.display = 'none' }}
                />
              )}
            </button>
          </div>
        </div>

        {/* Location on its own row on small screens */}
        {profile.role === 'customer' && (
          <div className="border-t border-white/15 px-4 py-2.5 sm:hidden">
            <div className={LOCATION_PILL}>
              <LocationPicker profile={profile} onUpdated={setProfile} variant="bar" />
            </div>
          </div>
        )}
      </header>

      {/* ── Main Content ── */}
      {profile.role === 'customer' ? (
        <CustomerDashboard
          profile={profile}
          onProfileUpdate={setProfile}
          onOpenKitchen={setViewingKitchen}
        />
      ) : (
        <main className="mx-auto w-full max-w-[1680px] px-4 py-7 sm:px-6 lg:px-10 2xl:px-12">
          {profile.role === 'delivery' ? (
            <DeliveryPartnerHome profile={profile} />
          ) : (
            <>
              {/* ── Hero welcome ── */}
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="relative mb-8 overflow-hidden rounded-[28px] bg-ink-950 p-7 text-cream-50 shadow-xl sm:p-9 lg:p-11"
              >
                <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-gradient-to-br from-gold-400/25 to-transparent blur-3xl" />
                <div className="pointer-events-none absolute -bottom-8 left-24 h-48 w-48 rounded-full bg-gradient-to-tr from-chili-500/15 to-transparent blur-2xl" />

                <div className="relative">
                  <p className="font-mono text-[11px] uppercase tracking-widest text-gold-400/80">
                    {greeting}
                  </p>
                  <h1 className="mt-1.5 font-display text-4xl font-medium tracking-tight">
                    {profile.name} 👋
                  </h1>
                  <p className="mt-2 font-body text-[15px] text-cream-50/70">{config.tagline}</p>

                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <div className={`inline-flex items-center gap-2 rounded-full border ${config.border} ${config.bg} px-4 py-1.5`}>
                      <RoleIcon className={`h-3.5 w-3.5 ${config.text}`} />
                      <span className={`font-mono text-[11px] font-semibold uppercase tracking-widest ${config.text}`}>
                        {config.label}
                      </span>
                    </div>
                  </div>
                </div>
              </motion.div>

              {/* ── Stats row ── */}
              <div className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-3 lg:gap-5">
                {config.stats.map((stat, i) => (
                  <motion.div
                    key={stat.label}
                    variants={cardMotion}
                    initial="hidden"
                    animate="show"
                    custom={i + 1}
                    className="group relative overflow-hidden rounded-[24px] border border-charcoal-900/8 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg sm:p-6"
                  >
                    <p className="font-display text-3xl font-medium text-charcoal-900">
                      {profile.role === 'cook' && stat.label === 'Dishes listed'
                        ? (dishCount ?? '—')
                        : profile.role === 'cook' && stat.label === 'Orders received'
                          ? cookOrders.length
                          : profile.role === 'cook' && stat.label === 'Rating'
                            ? (profile.rating != null ? profile.rating.toFixed(1) : '—')
                            : stat.value}
                    </p>
                    <p className="mt-1 font-mono text-[11px] uppercase tracking-wide text-charcoal-900/50">
                      {stat.label}
                    </p>
                  </motion.div>
                ))}
              </div>

              {/* ── Cook workspace ── */}
              <div className="min-w-0 space-y-7">
                <section className="mx-auto w-full max-w-5xl">
                  <div className="mb-4 text-center">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-chili-600">Kitchen workspace</p>
                    <h2 className="mt-1 font-display text-2xl font-semibold text-charcoal-900 sm:text-3xl">What would you like to do?</h2>
                    <p className="mt-1 font-body text-sm text-charcoal-900/55">Manage your dishes or take care of incoming orders.</p>
                  </div>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setCookView('menu')}
                      className="group flex min-h-[190px] flex-col items-start justify-between rounded-[28px] bg-chili-500 p-7 text-left text-white shadow-lg shadow-chili-500/15 transition duration-200 hover:-translate-y-1 hover:bg-chili-600 hover:shadow-xl sm:p-8"
                    >
                      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15">
                        <UtensilsCrossed className="h-7 w-7" />
                      </span>
                      <span className="mt-6 flex w-full items-end justify-between gap-4">
                        <span>
                          <span className="block font-display text-2xl font-semibold sm:text-3xl">Manage Menu</span>
                          <span className="mt-1 block font-body text-sm text-white/80">Add dishes, update prices and availability</span>
                        </span>
                        <ChevronRightIcon className="mb-1 h-7 w-7 shrink-0 transition-transform group-hover:translate-x-1" />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={openOrders}
                      className="group relative flex min-h-[190px] flex-col items-start justify-between overflow-hidden rounded-[28px] bg-charcoal-900 p-7 text-left text-white shadow-lg shadow-charcoal-900/15 transition duration-200 hover:-translate-y-1 hover:bg-charcoal-800 hover:shadow-xl sm:p-8"
                    >
                      <span className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full border-[18px] border-gold-400/10" />
                      <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-400/15 text-gold-300">
                        <ClipboardList className="h-7 w-7" />
                      </span>
                      <span className="relative mt-6 flex w-full items-end justify-between gap-4">
                        <span>
                          <span className="block font-display text-2xl font-semibold sm:text-3xl">View Orders</span>
                          <span className="mt-1 block font-body text-sm text-white/65">Review and manage customer orders</span>
                        </span>
                        <span className="flex items-center gap-2">
                          {unseenOrderCount > 0 && (
                            <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-gold-400 px-2 font-body text-sm font-black text-charcoal-900">
                              {unseenOrderCount > 99 ? '99+' : unseenOrderCount}
                            </span>
                          )}
                          <ChevronRightIcon className="mb-1 h-7 w-7 shrink-0 text-gold-300 transition-transform group-hover:translate-x-1" />
                        </span>
                      </span>
                    </button>
                  </div>
                </section>

                <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                  {/* Account card */}
                  <motion.div
                    variants={cardMotion}
                    initial="hidden"
                    animate="show"
                    custom={4}
                    className="rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm"
                  >
                    <p className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
                      Account details
                    </p>
                    <div className="mt-4 space-y-3">
                      <div>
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
                      </div>
                    </div>
                  </motion.div>

                  {/* FSSAI card: cooks only */}
                  {profile.role === 'cook' ? (
                    <motion.div
                      variants={cardMotion}
                      initial="hidden"
                      animate="show"
                      custom={5}
                      className="rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm"
                    >
                      <p className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
                        FSSAI Certificate
                      </p>

                      {profile.fssaiVerified ? (
                        <div className="mt-4">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-5 w-5 text-green-500" />
                            <span className="font-body text-[14px] font-semibold text-green-600">FSSAI Verified</span>
                          </div>
                          <p className="mt-2 font-body text-[13px] text-charcoal-900/60">
                            Your kitchen displays a verified trust badge, visible to customers.
                          </p>
                          {profile.fssaiNumber && (
                            <p className="mt-1 font-mono text-[12px] text-charcoal-900/40">{profile.fssaiNumber}</p>
                          )}
                        </div>
                      ) : (
                        <div className="mt-4">
                          <div className="flex items-center gap-2">
                            <div className={`h-2 w-2 rounded-full ${profile.verificationStatus === 'pending' ? 'bg-gold-500' : profile.verificationStatus === 'rejected' ? 'bg-chili-500' : 'bg-charcoal-900/20'}`} />
                            <span className="font-body text-[14px] font-semibold text-charcoal-900/70">
                              {profile.verificationStatus === 'pending'
                                ? 'Waiting for admin review'
                                : profile.verificationStatus === 'rejected'
                                  ? 'Documents need changes'
                                  : 'Not submitted'}
                            </span>
                          </div>
                          <p className="mt-2 font-body text-[13px] text-charcoal-900/60">
                            Submit your FSSAI license number and certificate. The verified badge appears only after an admin reviews and approves your documents.
                          </p>
                          {profile.fssaiNumber && (
                            <p className="mt-1 font-mono text-[12px] text-charcoal-900/45">Submitted license: {profile.fssaiNumber}</p>
                          )}
                          {profile.fssaiReviewNote && profile.verificationStatus === 'rejected' && (
                            <p className="mt-2 rounded-lg bg-chili-500/5 px-3 py-2 font-body text-[12px] text-chili-600">{profile.fssaiReviewNote}</p>
                          )}

                          <div className="mt-4 rounded-xl border border-dashed border-gold-500/40 bg-cream-100 p-3.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={14}
                              value={fssaiNumber}
                              onChange={(e) => { setFssaiNumber(e.target.value.replace(/\D/g, '')); setFssaiError(null) }}
                              placeholder="14-digit FSSAI number"
                              className="w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[13px] text-charcoal-900 outline-none focus:border-gold-500/50"
                            />
                            <button
                              type="button"
                              onClick={handleFssaiNumberSubmit}
                              disabled={fssaiSubmitting || fssaiNumber.length !== 14}
                              className="mt-2 rounded-lg bg-charcoal-900 px-3 py-2 font-body text-xs font-semibold text-white disabled:opacity-40"
                            >
                              {fssaiSubmitting ? 'Submitting…' : 'Submit license for review'}
                            </button>
                            {fssaiError && (
                              <p className="mt-1.5 font-body text-[12px] text-chili-500">{fssaiError}</p>
                            )}
                            {fssaiNumber.length > 0 && validateFssaiNumber(fssaiNumber) && (
                              <p className="mt-1.5 font-body text-[12px] text-chili-500">{validateFssaiNumber(fssaiNumber)}</p>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="mt-4 border-t border-charcoal-900/8 pt-4">
                        <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">
                          Certificate photo <span className="normal-case">(optional)</span>
                        </p>
                        {profile.fssaiUrl && (
                          <a
                            href={profile.fssaiUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex items-center gap-1.5 font-body text-[13px] font-semibold text-gold-600 hover:text-chili-500"
                          >
                            View uploaded certificate
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <label className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-charcoal-900/15 bg-white py-2 font-body text-[13px] font-semibold text-charcoal-900 transition hover:border-gold-500/50">
                          {fssaiFileUploading ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin text-gold-500" />
                              Uploading…
                            </>
                          ) : (
                            <>
                              <Upload className="h-4 w-4" />
                              {profile.fssaiUrl ? 'Replace certificate photo' : 'Upload certificate photo'}
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            className="hidden"
                            disabled={fssaiFileUploading}
                            onChange={(e) => handleFssaiFileSelect(e.target.files?.[0] ?? null)}
                          />
                        </label>
                        {fssaiFileError && (
                          <p className="mt-1.5 font-body text-[12px] text-chili-500">{fssaiFileError}</p>
                        )}
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      variants={cardMotion}
                      initial="hidden"
                      animate="show"
                      custom={5}
                      className="flex items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-cream-100/50 p-6"
                    >
                      <div className="text-center">
                        <div className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${config.color}`}>
                          <RoleIcon className="h-6 w-6 text-white" />
                        </div>
                        <p className="font-body text-[13px] text-charcoal-900/50">
                          More features coming soon for {config.label}s.
                        </p>
                      </div>
                    </motion.div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Delivery location: delivery partner only */}
          {profile.role === 'delivery' && (
            <motion.div
              variants={cardMotion}
              initial="hidden"
              animate="show"
              custom={6}
              className="mt-4 rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
                  Your location
                </p>
                <MapPin className="h-4 w-4 text-gold-500" />
              </div>
              <p className="mt-1 font-body text-[13px] text-charcoal-900/60">
                Only delivery partners near a kitchen are notified about its deliveries. Set this so requests actually reach you.
              </p>

              <div className="mt-4 rounded-xl border border-dashed border-gold-500/40 bg-cream-100 p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">Current location</p>
                <p className="mt-1 font-body text-[13px] text-charcoal-900">
                  {profile.deliveryLocation || 'Not set yet'}
                </p>

                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    value={deliveryLocationInput}
                    onChange={(e) => setDeliveryLocationInput(e.target.value)}
                    placeholder="e.g. Jakkur, Bangalore"
                    className="min-w-0 flex-1 rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[13px] text-charcoal-900 outline-none focus:border-gold-500/50"
                  />
                  <button
                    onClick={handleSaveDeliveryLocationText}
                    disabled={deliveryLocationSaving || deliveryLocating}
                    className="flex-shrink-0 rounded-lg border border-charcoal-900/15 px-3 py-2 font-body text-[12.5px] font-semibold text-charcoal-900 transition hover:bg-white disabled:opacity-50"
                  >
                    {deliveryLocationSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save'}
                  </button>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <div className="h-px flex-1 bg-charcoal-900/10" />
                  <span className="font-mono text-[9px] uppercase tracking-wide text-charcoal-900/35">or</span>
                  <div className="h-px flex-1 bg-charcoal-900/10" />
                </div>

                <button
                  onClick={useCurrentDeliveryLocation}
                  disabled={deliveryLocating || deliveryLocationSaving}
                  className="mt-2 flex items-center gap-1.5 rounded-lg bg-charcoal-900 px-3 py-2 font-body text-[12.5px] font-semibold text-white transition hover:bg-charcoal-800 disabled:opacity-50"
                >
                  {deliveryLocating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Detecting…
                    </>
                  ) : profile.deliveryLat ? (
                    'Update via current location'
                  ) : (
                    'Use current location instead'
                  )}
                </button>

                {deliveryLocationError && (
                  <p className="mt-1.5 font-body text-[12px] text-chili-500">{deliveryLocationError}</p>
                )}
              </div>
            </motion.div>
          )}

          {/* Delivery orders: delivery partner only */}
          {profile.role === 'delivery' && (
            <motion.div
              variants={cardMotion}
              initial="hidden"
              animate="show"
              custom={7}
              className="mt-4 rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm"
            >
              <DeliveryOrders profile={profile} />
            </motion.div>
          )}

          {/* Kitchen profile: cook only */}
          {profile.role === 'cook' && (
            <motion.div
              variants={cardMotion}
              initial="hidden"
              animate="show"
              custom={6}
              className="mt-4 rounded-2xl border border-charcoal-900/8 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
                  Kitchen profile
                </p>
                <UtensilsCrossed className="h-4 w-4 text-gold-500" />
              </div>
              <p className="mt-1 font-body text-[13px] text-charcoal-900/60">
                This is what customers see on your kitchen card while browsing. Keep it accurate.
              </p>

              <div className="mt-5 rounded-xl border border-dashed border-gold-500/40 bg-cream-100 p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">Kitchen location</p>
                <p className="mt-1 font-body text-[13px] text-charcoal-900">
                  {profile.kitchenLocation || 'Not set yet'}
                </p>
                <p className="mt-1 font-body text-[11.5px] text-charcoal-900/50">
                  Used to work out whether an order is close enough for the customer to self-pickup, or needs a delivery partner.
                </p>

                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    value={kitchenLocationInput}
                    onChange={(e) => setKitchenLocationInput(e.target.value)}
                    placeholder="e.g. Jakkur, Bangalore"
                    className="min-w-0 flex-1 rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[13px] text-charcoal-900 outline-none focus:border-gold-500/50"
                  />
                  <button
                    onClick={handleSaveKitchenLocationText}
                    disabled={kitchenLocationSaving || kitchenLocating}
                    className="flex-shrink-0 rounded-lg border border-charcoal-900/15 px-3 py-2 font-body text-[12.5px] font-semibold text-charcoal-900 transition hover:bg-white disabled:opacity-50"
                  >
                    {kitchenLocationSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save'}
                  </button>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <div className="h-px flex-1 bg-charcoal-900/10" />
                  <span className="font-mono text-[9px] uppercase tracking-wide text-charcoal-900/35">or</span>
                  <div className="h-px flex-1 bg-charcoal-900/10" />
                </div>

                <button
                  onClick={useCurrentKitchenLocation}
                  disabled={kitchenLocating || kitchenLocationSaving}
                  className="mt-2 flex items-center gap-1.5 rounded-lg bg-charcoal-900 px-3 py-2 font-body text-[12.5px] font-semibold text-white transition hover:bg-charcoal-800 disabled:opacity-50"
                >
                  {kitchenLocating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Detecting…
                    </>
                  ) : profile.kitchenLat ? (
                    'Update via current location'
                  ) : (
                    'Use current location instead'
                  )}
                </button>

                {kitchenLocationError && (
                  <p className="mt-1.5 font-body text-[12px] text-chili-500">{kitchenLocationError}</p>
                )}
              </div>

              <div className="mt-5">
                <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">
                  Cuisines you cook
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {CUISINE_OPTIONS.map((cuisine) => {
                    const isSelected = selectedCuisines.includes(cuisine)
                    return (
                      <button
                        key={cuisine}
                        type="button"
                        onClick={() => toggleCuisine(cuisine)}
                        className={`rounded-full border px-3.5 py-1.5 font-body text-[13px] font-medium transition ${
                          isSelected
                            ? 'border-chili-500 bg-chili-500 text-white shadow-sm'
                            : 'border-charcoal-900/12 bg-white text-charcoal-900/70 hover:border-chili-300 hover:bg-chili-50 hover:text-chili-600'
                        }`}
                      >
                        {cuisine}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">
                    Budget for two (₹)
                  </label>
                  <div className="relative mt-1.5">
                    <IndianRupee className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-charcoal-900/35" />
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={budgetForTwo}
                      onChange={(e) => { setBudgetForTwo(e.target.value); setKitchenProfileSaved(false) }}
                      placeholder="500"
                      className="w-full rounded-lg border border-charcoal-900/15 bg-white py-2.5 pl-8 pr-3 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">
                    Rating
                  </label>
                  <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-charcoal-900/10 bg-charcoal-900/[0.03] px-3 py-2.5">
                    <Star className="h-3.5 w-3.5 text-gold-500" />
                    <span className="font-body text-[14px] text-charcoal-900">
                      {profile.rating != null ? profile.rating.toFixed(1) : 'No reviews yet'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">
                    Reviews
                  </label>
                  <div className="mt-1.5 rounded-lg border border-charcoal-900/10 bg-charcoal-900/[0.03] px-3 py-2.5 font-body text-[14px] text-charcoal-900">
                    {profile.reviewCount ?? 0}
                  </div>
                </div>
              </div>

              <p className="mt-2 font-body text-[12px] text-charcoal-900/40">
                Your rating is the average of reviews from customers whose orders you completed. It updates automatically.
              </p>

              {kitchenProfileError && (
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-chili-500/20 bg-chili-500/5 px-3 py-2.5">
                  <AlertCircle className="h-4 w-4 flex-shrink-0 text-chili-500" />
                  <p className="font-body text-[12px] text-chili-500">{kitchenProfileError}</p>
                </div>
              )}

              <div className="mt-5 flex items-center gap-3">
                <button
                  onClick={handleSaveKitchenProfile}
                  disabled={kitchenProfileSaving}
                  className="flex items-center gap-2 rounded-xl bg-chili-500 px-5 py-2.5 font-body text-[13px] font-semibold text-white shadow-sm transition hover:bg-chili-600 disabled:opacity-50"
                >
                  {kitchenProfileSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    'Save kitchen profile'
                  )}
                </button>
                {kitchenProfileSaved && !kitchenProfileSaving && (
                  <span className="flex items-center gap-1.5 font-body text-[13px] font-medium text-green-600">
                    <Check className="h-4 w-4" />
                    Saved
                  </span>
                )}
              </div>
            </motion.div>
          )}

          {profile.role === 'cook' && (
            <section className="mt-5 rounded-[24px] border border-charcoal-900/10 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-chili-600">Customer voice</p>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-charcoal-900">Recent reviews</h2>
                </div>
                <span className="rounded-full bg-[#fff1df] px-3 py-1.5 font-body text-xs font-bold text-charcoal-900">
                  {cookReviews.length} {cookReviews.length === 1 ? 'review' : 'reviews'}
                </span>
              </div>
              <CookReviews reviews={cookReviews} orders={cookOrders} dishes={cookDishes} />
            </section>
          )}
        </main>
      )}

      {/* ── Slide-over Profile Panel ── */}
      <AnimatePresence>
        {isProfileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              onClick={() => setIsProfileOpen(false)}
              className="fixed inset-0 z-50 bg-ink-950/40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed bottom-0 right-0 top-0 z-50 flex w-full md:w-1/2 flex-col border-l border-charcoal-900/10 bg-cream-50 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-charcoal-900/10 bg-white px-6 py-5">
                <h2 className="font-display text-xl font-semibold text-charcoal-900">Profile</h2>
                <button
                  onClick={() => setIsProfileOpen(false)}
                  className="rounded-full p-2 text-charcoal-900/60 transition hover:bg-charcoal-900/5 hover:text-charcoal-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-8">
                <div className="mb-8 flex flex-col items-center text-center">
                  <div className="relative mb-4">
                    <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-gold-400 to-gold-600 font-body text-3xl font-bold text-ink-950 shadow-lg">
                      {profile.photoUrl ? (
                        <img src={profile.photoUrl} alt={profile.name} className="h-full w-full object-cover" />
                      ) : (
                        initials
                      )}
                    </div>
                    <label className="absolute bottom-0 right-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-cream-50 bg-charcoal-900 text-white shadow-md transition hover:bg-charcoal-800">
                      {photoUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Camera className="h-3.5 w-3.5" />
                      )}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={photoUploading}
                        onChange={(e) => handlePhotoSelect(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                  {photoError && (
                    <p className="mb-2 font-body text-[12px] text-chili-500">{photoError}</p>
                  )}
                  <h3 className="font-display text-2xl font-semibold text-charcoal-900">{profile.name}</h3>
                  <p className="mt-1 font-body text-[15px] text-charcoal-900/60">{profile.email}</p>

                  <div className="mt-3 w-full">
                    {isEditingPhone ? (
                      <div className="rounded-xl border border-dashed border-gold-500/40 bg-white p-3 text-left">
                        <div className="relative">
                          <Phone className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-charcoal-900/35" />
                          <input
                            type="tel"
                            value={phoneInput}
                            onChange={(e) => setPhoneInput(e.target.value.replace(/[^\d+\s-]/g, ''))}
                            placeholder="10-digit mobile number"
                            className="w-full rounded-lg border border-charcoal-900/15 bg-white py-2 pl-8 pr-3 font-body text-[13px] text-charcoal-900 outline-none focus:border-gold-500/50"
                          />
                        </div>
                        {phoneError && (
                          <p className="mt-1.5 font-body text-[12px] text-chili-500">{phoneError}</p>
                        )}
                        <div className="mt-2.5 flex gap-2">
                          <button
                            onClick={handleSavePhone}
                            disabled={phoneSaving}
                            className="flex-1 rounded-lg bg-chili-500 py-2 font-body text-[12.5px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-50"
                          >
                            {phoneSaving ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            onClick={() => {
                              setIsEditingPhone(false)
                              setPhoneError(null)
                              setPhoneInput(profile.phone ?? '')
                            }}
                            className="flex-1 rounded-lg border border-charcoal-900/15 py-2 font-body text-[12.5px] font-semibold text-charcoal-900 transition hover:bg-cream-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setIsEditingPhone(true)}
                        className="mx-auto flex items-center gap-1.5 font-body text-[13.5px] font-medium text-charcoal-900/60 transition hover:text-chili-500"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        {profile.phone || 'Add phone number'}
                        <Pencil className="h-3 w-3 text-charcoal-900/35" />
                      </button>
                    )}
                  </div>

                  <div className={`mt-4 inline-flex items-center gap-1.5 rounded-full border ${config.border} ${config.bg} px-3 py-1`}>
                    <RoleIcon className={`h-3.5 w-3.5 ${config.text}`} />
                    <span className={`font-mono text-[10px] font-semibold uppercase tracking-widest ${config.text}`}>
                      {config.label}
                    </span>
                  </div>
                </div>

                {profile.role === 'customer' && (
                  <div className="mb-8">
                    <p className="mb-3 font-mono text-[10px] uppercase tracking-widest text-charcoal-900/50">
                      Delivery location
                    </p>
                    <LocationPicker profile={profile} onUpdated={setProfile} variant="inline" />
                  </div>
                )}

                <div className="relative mb-8 overflow-hidden rounded-2xl bg-ink-950 p-5 shadow-[0_0_0_1px_rgba(234,179,8,0.25),0_0_24px_rgba(234,179,8,0.15)] transition-shadow duration-300 hover:shadow-[0_0_0_1px_rgba(234,179,8,0.4),0_0_36px_rgba(234,179,8,0.25)]">
                  <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gradient-to-br from-gold-400/25 to-transparent blur-3xl" />
                  <div className="pointer-events-none absolute -bottom-8 left-10 h-32 w-32 rounded-full bg-gradient-to-tr from-chili-500/15 to-transparent blur-2xl" />

                  <p className="relative font-mono text-[10px] uppercase tracking-widest text-gold-400/70">Your Activity</p>
                  <div className="relative mt-2 space-y-1">
                    {config.stats.map((stat) => {
                      const uniqueKitchens = new Set(customerOrders.map((o) => o.cookId).filter(Boolean)).size
                      const value =
                        profile.role === 'cook' && stat.label === 'Dishes listed'
                          ? (dishCount ?? '—')
                          : profile.role === 'cook' && stat.label === 'Rating'
                            ? (profile.rating != null ? profile.rating.toFixed(1) : '—')
                            : profile.role === 'customer' && stat.label === 'Orders placed'
                              ? customerOrders.length
                              : profile.role === 'customer' && stat.label === 'Kitchens tried'
                                ? uniqueKitchens
                                : stat.value
                      return (
                        <div
                          key={stat.label}
                          className="flex items-center justify-between rounded-lg px-2 py-2 transition-colors duration-200 hover:bg-white/5"
                        >
                          <span className="font-body text-[14px] text-cream-50/70">{stat.label}</span>
                          <span className="font-body text-[15px] font-semibold text-cream-50">{value}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {profile.role === 'cook' && (
                  <div className="mb-8">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-display text-lg font-semibold text-charcoal-900">Customer reviews</h3>
                      <span className="font-body text-[13px] text-charcoal-900/50">{cookReviews.length}</span>
                    </div>
                    <CookReviews reviews={cookReviews} orders={cookOrders} dishes={cookDishes} />
                  </div>
                )}

                {profile.role === 'customer' && (
                  <div className="mb-8">
                    <button
                      type="button"
                      onClick={() => setIsOrderHistoryOpen(true)}
                      className="flex w-full items-center justify-between rounded-xl border border-charcoal-900/10 bg-white px-4 py-3.5 text-left shadow-sm transition hover:border-chili-500/30"
                    >
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-charcoal-900/70">
                        Order History
                      </span>
                      <span className="flex items-center gap-1.5 text-charcoal-900/40">
                        <span className="font-body text-[13px] text-charcoal-900/50">{customerOrders.length}</span>
                        <ChevronRightIcon className="h-4 w-4" />
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div className="border-t border-charcoal-900/10 bg-white p-6">
                <button
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-charcoal-900 px-4 py-3.5 font-body text-[14px] font-semibold text-white transition hover:bg-charcoal-800 disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  {loggingOut ? 'Signing out…' : 'Sign out'}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── Order History sub-panel ── */}
      <AnimatePresence>
        {isOrderHistoryOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              onClick={() => setIsOrderHistoryOpen(false)}
              className="fixed inset-0 z-[60] bg-ink-950/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed bottom-0 right-0 top-0 z-[60] flex w-full max-w-sm flex-col border-l border-charcoal-900/10 bg-cream-50 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-charcoal-900/10 bg-white px-6 py-5">
                <h2 className="font-display text-xl font-semibold text-charcoal-900">Order History</h2>
                <button
                  onClick={() => setIsOrderHistoryOpen(false)}
                  className="rounded-full p-2 text-charcoal-900/60 transition hover:bg-charcoal-900/5 hover:text-charcoal-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-6 py-6">
                <OrderHistoryPanel orders={customerOrders} onReorder={handleReorderFromHistory} profile={profile} />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}