import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { LogOut, ShoppingBag, ChefHat, Bike, Shield, CheckCircle2, ShoppingCart, X, Loader2, Upload, ExternalLink, UtensilsCrossed, IndianRupee, Star, Check, AlertCircle, Camera, Phone, Pencil, Bell, ClipboardList, ChevronRight as ChevronRightIcon, MapPin } from 'lucide-react'
import SteamMark from './SteamMark'
import CustomerDashboard from './CustomerDashboard'
import CookMenu from './CookMenu'
import CookOrders from './CookOrders'
import DeliveryOrders from './DeliveryOrders'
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
    // 'Orders placed' and 'Kitchens tried' are overridden below with real
    // numbers from customerOrders (see the "Your Activity" card render).
    // 'Km of food delivered' has no backing data anywhere in this app yet
    // (no distance tracking), so it stays a static placeholder for now.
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

// Kept in sync with the "What's on your mind?" categories on the customer
// side so a cook's chosen cuisines actually match what customers browse by.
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

export default function Dashboard({ profile: initialProfile }: DashboardProps) {
  const [loggingOut, setLoggingOut] = useState(false)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const [profile, setProfile] = useState(initialProfile)
  const [cookView, setCookView] = useState<'overview' | 'menu' | 'orders'>('overview')
  const [dishCount, setDishCount] = useState<number | null>(null)
  // The cook's dishes — also used to show dish names on customer reviews.
  const [cookDishes, setCookDishes] = useState<Dish[]>([])

  // ── Live orders + notification badge (cook-only) ──
  // One Firestore listener backs both the "Orders received" stat and the
  // unread badge on the bell — see the effect below for how a newly
  // arrived order is told apart from the orders that already existed when
  // the listener first attached.
  const [cookOrders, setCookOrders] = useState<Order[]>([])
  const [unseenOrderCount, setUnseenOrderCount] = useState(0)
  // Customer reviews for this kitchen (cook-only), newest first.
  const [cookReviews, setCookReviews] = useState<Review[]>([])
  const seenOrderIdsRef = useRef<Set<string> | null>(null)
  // Customer flow: which kitchen (if any) they've tapped into to view its
  // public menu. Null means they're on the browse/feed view.
  const [viewingKitchen, setViewingKitchen] = useState<UserProfile | null>(null)

  // ── Live orders (customer-only) ──
  // Backs the "Orders placed" stat (previously hardcoded to '0' in
  // ROLE_CONFIG below) and the "My Orders" history/tracking screen.
  const [customerOrders, setCustomerOrders] = useState<Order[]>([])

  // ── Cart (customer flow) ──
  // Lives here so the header badge, the kitchen menu, and the checkout page
  // all read/write the same state instead of each keeping their own copy.
  const [cart, setCart] = useState<CartLine[]>([])
  const [isCheckingOut, setIsCheckingOut] = useState(false)
  // Which kitchen the current cart belongs to. Needed so the header cart
  // icon knows which kitchen's checkout page to jump back into once the
  // customer has navigated away from it — cart items alone don't carry
  // that back-reference.
  const [cartKitchen, setCartKitchen] = useState<UserProfile | null>(null)
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0)

  // Used by OrderingPage, where every line already exists in the cart — it
  // can only change an existing line's quantity or remove it, never add a
  // brand-new one (that's fine there; the checkout page never adds items).
  function handleUpdateCartQuantity(dishId: string, quantity: number) {
    setCart((prev) => {
      if (quantity <= 0) return prev.filter((l) => l.dish.id !== dishId)
      return prev.map((l) => (l.dish.id === dishId ? { ...l, quantity } : l))
    })
  }

  // Used by CookMenu (viewOnly), where tapping "Add" the first time needs
  // to insert a brand-new line — handleUpdateCartQuantity above can't do
  // that since .map() only ever touches lines that already exist.
  function handleAddOrUpdateCartItem(dish: Dish, quantity: number) {
    setCart((prev) => {
      if (quantity <= 0) return prev.filter((l) => l.dish.id !== dish.id)
      const exists = prev.some((l) => l.dish.id === dish.id)
      if (exists) return prev.map((l) => (l.dish.id === dish.id ? { ...l, quantity } : l))
      return [...prev, { dish, quantity }]
    })
  }

  // Adding from a kitchen that isn't the cart's current kitchen starts a
  // fresh cart for that kitchen, the way most food-delivery apps handle it,
  // instead of silently mixing dishes from two different kitchens into one
  // order.
  function handleMenuUpdateQuantity(kitchen: UserProfile, dish: Dish, quantity: number) {
    if (cartKitchen && cartKitchen.uid !== kitchen.uid) {
      setCart(quantity > 0 ? [{ dish, quantity }] : [])
    } else {
      handleAddOrUpdateCartItem(dish, quantity)
    }
    setCartKitchen(kitchen)
  }

  // Add-FSSAI-later form state (number only — same simplified check as registration)
  const [fssaiNumber, setFssaiNumber] = useState('')
  const [fssaiSubmitting, setFssaiSubmitting] = useState(false)
  const [fssaiError, setFssaiError] = useState<string | null>(null)

  // Certificate photo — separate, optional attachment (doesn't affect fssaiVerified)
  const [fssaiFileUploading, setFssaiFileUploading] = useState(false)
  const [fssaiFileError, setFssaiFileError] = useState<string | null>(null)

  // ── Kitchen profile (cook-only): cuisines, budget for two, rating ──
  // Rating/reviewCount are no longer editable: they are the real average of
  // customer reviews, written by submitReview in orderService.ts.
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>(initialProfile.cuisines ?? [])
  const [budgetForTwo, setBudgetForTwo] = useState(initialProfile.budgetForTwo != null ? String(initialProfile.budgetForTwo) : '')
  const [kitchenProfileSaving, setKitchenProfileSaving] = useState(false)
  const [kitchenProfileError, setKitchenProfileError] = useState<string | null>(null)
  const [kitchenProfileSaved, setKitchenProfileSaved] = useState(false)

  // ── Profile photo + phone number (any role) ──
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [isEditingPhone, setIsEditingPhone] = useState(false)
  const [phoneInput, setPhoneInput] = useState(initialProfile.phone ?? '')
  const [phoneSaving, setPhoneSaving] = useState(false)
  const [phoneError, setPhoneError] = useState<string | null>(null)

  // ── Order History sub-panel (customer-only) ──
  // Order History used to render inline inside the profile panel, but that
  // makes the profile scroll forever once a customer has more than a
  // handful of orders. It's now just a single "Order History" row inside
  // the profile; tapping it opens the real list in its own panel, layered
  // on top of the profile the same way the profile layers on top of the
  // dashboard.
  const [isOrderHistoryOpen, setIsOrderHistoryOpen] = useState(false)

  // Prevent body scroll when profile (or the order history sub-panel) is open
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

  // Live order feed for cooks. Every snapshot updates cookOrders (drives the
  // "Orders received" stat and the orders page); the id-diffing below is
  // just for the bell badge — the very first snapshot is the cook's
  // existing backlog, not new arrivals, so it only seeds seenOrderIdsRef
  // without incrementing the badge. Every snapshot after that, any order id
  // not already in the set is genuinely new and bumps the badge.
  useEffect(() => {
    if (profile.role !== 'cook') return
    seenOrderIdsRef.current = null
    const unsubscribe = subscribeToCookOrders(profile.uid, (orders) => {
      setCookOrders(orders)
      const seen = seenOrderIdsRef.current
      if (seen === null) {
        seenOrderIdsRef.current = new Set(orders.map((o) => o.id))
        return
      }
      const newlyArrived = orders.filter((o) => !seen.has(o.id))
      if (newlyArrived.length > 0) {
        setUnseenOrderCount((prev) => prev + newlyArrived.length)
        newlyArrived.forEach((o) => seen.add(o.id))
      }
    })
    return unsubscribe
  }, [profile.role, profile.uid])

  // Live list of reviews customers have left for this kitchen.
  useEffect(() => {
    if (profile.role !== 'cook') return
    const unsubscribe = subscribeToCookReviews(profile.uid, setCookReviews)
    return unsubscribe
  }, [profile.role, profile.uid])

  function openOrders() {
    setUnseenOrderCount(0)
    setCookView('orders')
  }

  // Live order feed for customers — same pattern as the cook listener
  // above, minus the unseen-badge diffing (customers don't get a
  // notification bell for their own orders, just the live list/stat).
  useEffect(() => {
    if (profile.role !== 'customer') return
    const unsubscribe = subscribeToCustomerOrders(profile.uid, setCustomerOrders)
    return unsubscribe
  }, [profile.role, profile.uid])

  // Reorder from order history: replaces whatever's currently in the cart
  // with this past order's lines (cart is single-kitchen, same as the rest
  // of the app), closes the profile drawer, and drops the customer straight
  // into checkout for that kitchen so they can review/edit before paying.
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
        // Not editable any more — pass the current real values straight back
        // so saving this form never changes the review-based rating.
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

  // ── Kitchen location (cook-only) ──
  // Same geolocation-only pattern as LocationPicker's customer flow — a
  // manually-typed kitchenLocation has no coordinates behind it, so
  // distance-based delivery/self-pickup routing only works once a cook has
  // used this at least once.
  const [kitchenLocating, setKitchenLocating] = useState(false)
  const [kitchenLocationError, setKitchenLocationError] = useState<string | null>(null)
  const [kitchenLocationInput, setKitchenLocationInput] = useState(initialProfile.kitchenLocation ?? '')
  const [kitchenLocationSaving, setKitchenLocationSaving] = useState(false)

  // Manual text entry, geocoded the same way LocationPicker's customer-side
  // manual save is — this is what lets two different typed addresses (e.g.
  // testing cook + customer from the same device) resolve to two different,
  // real coordinates instead of only working via "Use current location".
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

  // ── Delivery partner's own location (delivery-only) ──
  // Same geolocation-only pattern as kitchen location above. Without this
  // set, this partner never counts as "nearby" a kitchen and won't get
  // delivery offers at all (see notifyNearbyDeliveryPartners).
  const [deliveryLocating, setDeliveryLocating] = useState(false)
  const [deliveryLocationError, setDeliveryLocationError] = useState<string | null>(null)
  const [deliveryLocationInput, setDeliveryLocationInput] = useState(initialProfile.deliveryLocation ?? '')
  const [deliveryLocationSaving, setDeliveryLocationSaving] = useState(false)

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
        setDeliveryLocationError("Saved, but couldn't pin an exact location for matching nearby deliveries — try a more specific address, or use current location instead.")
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
      {/* Full-bleed: no centered max-width wrapper, so the logo and avatar sit
          at the true screen edges instead of floating inside a boxed column.
          Horizontal padding matches CustomerDashboard's content padding
          exactly, so the logo/avatar line up with the search bar and cards
          below rather than sitting narrower than the page. */}
      <header className="sticky top-0 z-40 border-b border-charcoal-900/8 bg-cream-50/80 backdrop-blur-md">
        <div className="flex w-full items-center justify-between gap-4 px-6 py-4 sm:px-10 lg:px-16">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-chili-500 to-gold-500 shadow-sm">
              <SteamMark className="h-5 w-5 text-white" />
            </div>
            <span className="font-display text-xl font-semibold tracking-tight text-charcoal-900">KANA</span>
          </div>

          {profile.role === 'customer' && (
            <div className="hidden sm:block">
              <LocationPicker profile={profile} onUpdated={setProfile} variant="bar" />
            </div>
          )}

          <div className="flex items-center gap-4">
            {profile.role === 'customer' && (
              <button
                onClick={() => {
                  if (!cartKitchen || cart.length === 0) return
                  setViewingKitchen(cartKitchen)
                  setIsCheckingOut(true)
                }}
                disabled={cart.length === 0}
                aria-label="View cart"
                className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white border border-charcoal-900/10 text-charcoal-900/80 shadow-sm transition hover:text-chili-500 hover:border-chili-500/30 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-charcoal-900/80 disabled:hover:border-charcoal-900/10"
              >
                <ShoppingCart className="h-5 w-5" />
                {cartCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-chili-500 font-mono text-[9px] font-bold text-white shadow-sm">
                    {cartCount > 9 ? '9+' : cartCount}
                  </span>
                )}
              </button>
            )}

            {profile.role === 'cook' && (
              <button
                onClick={openOrders}
                aria-label="Orders"
                className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white border border-charcoal-900/10 text-charcoal-900/80 shadow-sm transition hover:text-chili-500 hover:border-chili-500/30"
              >
                <Bell className="h-5 w-5" />
                {unseenOrderCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-chili-500 font-mono text-[9px] font-bold text-white shadow-sm">
                    {unseenOrderCount > 9 ? '9+' : unseenOrderCount}
                  </span>
                )}
              </button>
            )}

            {/* Avatar */}
            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              aria-label="Open profile"
              title="Profile"
              className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-gold-400 to-gold-600 font-body text-[14px] font-bold text-ink-950 shadow-md transition hover:scale-105"
            >
              {profile.photoUrl ? (
                <img src={profile.photoUrl} alt={profile.name} className="h-full w-full object-cover" />
              ) : (
                initials
              )}
            </button>
          </div>
        </div>

        {/* Location on its own row on small screens, where the header above hides it */}
        {profile.role === 'customer' && (
          <div className="border-t border-charcoal-900/8 px-6 py-2.5 sm:hidden">
            <LocationPicker profile={profile} onUpdated={setProfile} variant="bar" />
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
        <main className="mx-auto max-w-5xl px-6 py-10">
          {/* ── Hero welcome ── */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="relative mb-8 overflow-hidden rounded-2xl bg-ink-950 p-8 text-cream-50"
          >
            {/* Background gradient orb */}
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

              {/* Role badge */}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <div className={`inline-flex items-center gap-2 rounded-full border ${config.border} ${config.bg} px-4 py-1.5`}>
                  <RoleIcon className={`h-3.5 w-3.5 ${config.text}`} />
                  <span className={`font-mono text-[11px] font-semibold uppercase tracking-widest ${config.text}`}>
                    {config.label}
                  </span>
                </div>

                {profile.role === 'cook' && (
                  <button
                    onClick={() => setCookView('menu')}
                    className="inline-flex items-center gap-2 rounded-full bg-chili-500 px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-widest text-white shadow-sm transition hover:bg-chili-600"
                  >
                    Manage Menu
                  </button>
                )}

                {profile.role === 'cook' && (
                  <button
                    onClick={openOrders}
                    className="relative inline-flex items-center gap-2 rounded-full border border-cream-50/25 bg-white/5 px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-widest text-cream-50 shadow-sm transition hover:bg-white/10"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Orders
                    {unseenOrderCount > 0 && (
                      <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-chili-500 px-1 font-mono text-[9px] font-bold text-white">
                        {unseenOrderCount > 9 ? '9+' : unseenOrderCount}
                      </span>
                    )}
                  </button>
                )}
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
                className="rounded-2xl border border-charcoal-900/8 bg-white p-5 shadow-sm"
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

          <div className="grid gap-4 lg:grid-cols-2">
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

            {/* FSSAI card — cooks only */}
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

                {/* Certificate photo — optional, independent of number verification */}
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
            ) : profile.role === 'delivery' ? (
              /* Nudge card for delivery partners — the real list is the
                 "Your deliveries" section below this grid. */
              <motion.div
                variants={cardMotion}
                initial="hidden"
                animate="show"
                custom={5}
                className="flex items-center justify-center rounded-2xl border border-dashed border-gold-500/30 bg-cream-100/50 p-6"
              >
                <div className="text-center">
                  <div className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${config.color}`}>
                    <RoleIcon className="h-6 w-6 text-white" />
                  </div>
                  <p className="font-body text-[13px] text-charcoal-900/50">
                    Delivery requests near you appear below as soon as a cook marks an order out for delivery — accept one to add it to your list.
                  </p>
                </div>
              </motion.div>
            ) : (
              /* Placeholder card — admin only, for now */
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

          {/* Delivery location — delivery partner-only. Needed before this
              partner will show up as "nearby" for any kitchen's delivery
              requests (see notifyNearbyDeliveryPartners in orderService.ts). */}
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
                Only delivery partners near a kitchen are notified about its deliveries — set this so requests actually reach you.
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

          {/* Delivery orders — delivery partner-only */}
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

          {/* Kitchen profile — cook-only: cuisines, budget for two, rating */}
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
                This is what customers see on your kitchen card while browsing — keep it accurate.
              </p>

              {/* Kitchen location — needed for distance-based delivery/self-pickup routing */}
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

              {/* Cuisines */}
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

              {/* Budget for two + rating (for now) */}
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

                  {/* Phone number */}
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
                
                {/* Delivery location — customers only */}
                {profile.role === 'customer' && (
                  <div className="mb-8">
                    <p className="mb-3 font-mono text-[10px] uppercase tracking-widest text-charcoal-900/50">
                      Delivery location
                    </p>
                    <LocationPicker profile={profile} onUpdated={setProfile} variant="inline" />
                  </div>
                )}

                {/* Stats Summary — dark card with a soft glowing border, each
                    row highlights on hover. Values mirror the same real
                    dishCount/profile.rating used on the main dashboard, not
                    the static placeholders in ROLE_CONFIG. */}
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

                {/* Customer reviews — cooks only. Shows what each customer
                    ordered, their rating, comment and photos, and lets the
                    kitchen reply. */}
                {profile.role === 'cook' && (
                  <div className="mb-8">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-display text-lg font-semibold text-charcoal-900">Customer reviews</h3>
                      <span className="font-body text-[13px] text-charcoal-900/50">{cookReviews.length}</span>
                    </div>
                    <CookReviews reviews={cookReviews} orders={cookOrders} dishes={cookDishes} />
                  </div>
                )}

                {/* Order history — customers only. Just a heading + count
                    here; the actual list (which only grows) opens in its
                    own sub-panel via isOrderHistoryOpen below, instead of
                    making this profile panel scroll forever. */}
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

      {/* ── Order History sub-panel — layered above the profile panel ── */}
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
              <div className="flex items-center justify-between border-b border-charcoal-900/10 px-6 py-5 bg-white">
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
