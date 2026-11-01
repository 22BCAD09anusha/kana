import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowLeft,
  Plus,
  Pencil,
  Trash2,
  ImagePlus,
  Loader2,
  X,
  Eye,
  EyeOff,
  IndianRupee,
  Package,
  TrendingUp,
  Clock,
  UtensilsCrossed,
  AlertCircle,
  Star,
  Minus,
  ShoppingCart,
} from 'lucide-react'
import SteamMark from './SteamMark'
import {
  createDish,
  updateDish,
  deleteDish,
  setDishAvailability,
  fetchDishesByCook,
  fetchCookEarnings,
  validateDishName,
  validateDishPrice,
  validateDishImage,
  type Dish,
  type CookEarnings,
  type FoodType,
} from '../lib/dishService'
import type { UserProfile } from '../types'
import type { CartLine } from './OrderingPage'

interface CookMenuProps {
  profile: UserProfile
  onBack: () => void
  /** When true, renders the read-only public menu a customer sees after
   * tapping a kitchen card — no earnings, no add/edit/delete/availability
   * controls, and only dishes the cook has marked available. */
  viewOnly?: boolean
  /** The customer's cart, owned by a parent (e.g. Dashboard) so it survives
   * navigating away from this kitchen and back — a local useState here got
   * wiped every time the page unmounted. Only relevant in viewOnly mode. */
  cart?: CartLine[]
  /** Add/update/remove a line in that parent-owned cart. Takes the full
   * dish (not just its id) because this is the point where a brand-new
   * line first gets created, so the parent needs the dish's name/price to
   * store alongside the quantity. quantity <= 0 removes the line. */
  onUpdateQuantity?: (dish: Dish, quantity: number) => void
  /** Fires when the customer taps "Checkout" on the floating cart bar. */
  onCheckout?: (lines: CartLine[]) => void
}

const cardMotion = {
  hidden: { opacity: 0, y: 16 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.04 * i, duration: 0.4, ease: 'easeOut' as const },
  }),
}

const CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Desserts', 'Beverages']

function formatCurrency(n: number): string {
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export default function CookMenu({
  profile,
  onBack,
  viewOnly = false,
  cart = [],
  onUpdateQuantity,
  onCheckout,
}: CookMenuProps) {
  const [dishes, setDishes] = useState<Dish[]>([])
  const [loadingDishes, setLoadingDishes] = useState(true)
  const [earnings, setEarnings] = useState<CookEarnings | null>(null)
  const [loadingEarnings, setLoadingEarnings] = useState(!viewOnly)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingDish, setEditingDish] = useState<Dish | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  // ── Cart (customer viewOnly mode only) ──
  // The cart itself now lives in the parent (via the `cart` prop) so it
  // survives leaving this page — this component just reads it and asks the
  // parent to change it. cartQuantities is a quick id -> quantity lookup
  // derived from that prop, not its own state.
  const cartQuantities: Record<string, number> = useMemo(
    () => Object.fromEntries(cart.map((line) => [line.dish.id, line.quantity])),
    [cart]
  )
  const cartLines = cart
  const cartItemCount = cartLines.reduce((sum, l) => sum + l.quantity, 0)
  const cartTotal = cartLines.reduce((sum, l) => sum + l.dish.price * l.quantity, 0)

  function addToCart(dish: Dish) {
    const current = cartQuantities[dish.id] ?? 0
    if (dish.stock != null && current >= dish.stock) return
    onUpdateQuantity?.(dish, current + 1)
  }

  function decrementCart(dish: Dish) {
    const current = cartQuantities[dish.id] ?? 0
    onUpdateQuantity?.(dish, Math.max(0, current - 1))
  }

  const loadDishes = useCallback(async () => {
    setLoadingDishes(true)
    try {
      const data = await fetchDishesByCook(profile.uid)
      setDishes(data)
      setLoadError(null)
    } catch {
      setLoadError('Could not load your menu. Please refresh.')
    } finally {
      setLoadingDishes(false)
    }
  }, [profile.uid])

  const loadEarnings = useCallback(async () => {
    setLoadingEarnings(true)
    try {
      const data = await fetchCookEarnings(profile.uid)
      setEarnings(data)
    } catch {
      // Non-critical — leave earnings blank rather than blocking the page
      setEarnings(null)
    } finally {
      setLoadingEarnings(false)
    }
  }, [profile.uid])

  useEffect(() => {
    loadDishes()
    if (!viewOnly) loadEarnings()
  }, [loadDishes, loadEarnings, viewOnly])

  function openAddForm() {
    setEditingDish(null)
    setIsFormOpen(true)
  }

  function openEditForm(dish: Dish) {
    setEditingDish(dish)
    setIsFormOpen(true)
  }

  async function handleToggleAvailability(dish: Dish) {
    setTogglingId(dish.id)
    const next = !dish.isAvailable
    setDishes((prev) => prev.map((d) => (d.id === dish.id ? { ...d, isAvailable: next } : d)))
    try {
      await setDishAvailability(dish.id, next)
    } catch {
      setDishes((prev) => prev.map((d) => (d.id === dish.id ? { ...d, isAvailable: !next } : d)))
    } finally {
      setTogglingId(null)
    }
  }

  async function handleDelete(dishId: string) {
    setDeletingId(dishId)
    try {
      await deleteDish(dishId)
      setDishes((prev) => prev.filter((d) => d.id !== dishId))
    } catch {
      setLoadError('Could not delete that dish. Please try again.')
    } finally {
      setDeletingId(null)
    }
  }

  const totalDishes = dishes.length
  const availableDishes = dishes.filter((d) => d.isAvailable).length
  const visibleDishes = viewOnly ? dishes.filter((d) => d.isAvailable) : dishes
  const kitchenDisplayName = profile.kitchenName?.trim() || profile.name

  return (
    <div className="min-h-screen bg-cream-50">
      {/* ── Top nav ── */}
      <header className="sticky top-0 z-40 border-b border-charcoal-900/8 bg-cream-50/80 backdrop-blur-md">
        <div className="flex w-full items-center justify-between px-6 py-4 sm:px-10 lg:px-16">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="flex h-9 w-9 items-center justify-center rounded-full text-charcoal-900/60 transition hover:bg-charcoal-900/5 hover:text-charcoal-900"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <SteamMark className="h-7 w-7" />
            {viewOnly ? (
              <div className="flex items-center gap-2">
                <span className="font-display text-lg font-semibold text-charcoal-900">{kitchenDisplayName}</span>
                {profile.fssaiVerified && (
                  <span className="flex items-center gap-1 rounded-full bg-green-600/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-green-700">
                    FSSAI Verified
                  </span>
                )}
              </div>
            ) : (
              <span className="font-display text-xl font-medium text-charcoal-900">KANA</span>
            )}
          </div>
          {!viewOnly && (
            <button
              onClick={openAddForm}
              className="flex items-center gap-2 rounded-full bg-chili-500 px-4 py-2.5 font-body text-[13px] font-semibold text-white shadow-sm transition hover:bg-chili-600"
            >
              <Plus className="h-4 w-4" />
              Add dish
            </button>
          )}
        </div>
      </header>

      <main className="w-full px-6 py-10 sm:px-10 lg:px-16">
        {/* ── Hero ── */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="group relative mb-8 overflow-hidden rounded-2xl bg-ink-950 p-8 text-cream-50 shadow-[0_0_0_1px_rgba(234,179,8,0.15)] transition-shadow duration-500 hover:shadow-[0_0_0_1.5px_rgba(234,179,8,0.5),0_0_40px_rgba(234,179,8,0.3)]"
        >
          {/* Ambient glow orbs — present at rest, brighten further on hover so
              the inside tint matches the gold border glow rather than only
              the border reacting. */}
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-gradient-to-br from-gold-400/25 to-transparent blur-3xl transition-transform duration-500 group-hover:scale-125" />
          <div className="pointer-events-none absolute -bottom-8 left-24 h-48 w-48 rounded-full bg-gradient-to-tr from-chili-500/15 to-transparent blur-2xl transition-transform duration-500 group-hover:scale-110" />
          {/* Subtle overall wash that fades in on hover, tying the inside color to the border glow */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-gold-400/0 via-transparent to-chili-500/0 opacity-0 transition-opacity duration-500 group-hover:from-gold-400/10 group-hover:to-chili-500/10 group-hover:opacity-100" />
          <div className="relative">
            {viewOnly ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="font-mono text-[11px] uppercase tracking-widest text-gold-400/80">Home kitchen</p>
                  {profile.rating != null && (
                    <span className="flex items-center gap-1 rounded-md bg-green-600/15 px-2 py-0.5 font-body text-[12.5px] font-bold text-green-400">
                      <Star className="h-3 w-3 fill-green-400 text-green-400" />
                      {profile.rating.toFixed(1)}
                      {profile.reviewCount ? ` (${profile.reviewCount}+ reviews)` : ''}
                    </span>
                  )}
                </div>
                <h1 className="mt-1.5 font-display text-4xl font-medium tracking-tight">{kitchenDisplayName}</h1>
                {profile.cuisines && profile.cuisines.length > 0 && (
                  <p className="mt-1.5 font-body text-[14px] font-medium text-gold-300/90">
                    {profile.cuisines.join(', ')}
                  </p>
                )}
                <p className="mt-2 font-body text-[15px] text-cream-50/70">
                  {profile.kitchenLocation || 'Home-cooked meals, made to order.'}
                  {profile.budgetForTwo != null ? ` · ₹${profile.budgetForTwo} for two` : ''}
                </p>
              </>
            ) : (
              <>
                <p className="font-mono text-[11px] uppercase tracking-widest text-gold-400/80">Your kitchen</p>
                <h1 className="mt-1.5 font-display text-4xl font-medium tracking-tight">Menu &amp; Earnings</h1>
                <p className="mt-2 font-body text-[15px] text-cream-50/70">
                  {totalDishes === 0
                    ? "You haven't listed any dishes yet — add your first one to start receiving orders."
                    : `${availableDishes} of ${totalDishes} dish${totalDishes === 1 ? '' : 'es'} currently available to customers.`}
                </p>
              </>
            )}
          </div>
        </motion.div>

        {/* ── Earnings row (cook-only) ── */}
        {!viewOnly && (
          <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              {
                label: 'Total earnings',
                value: earnings ? formatCurrency(earnings.totalEarnings) : '—',
                icon: IndianRupee,
              },
              {
                label: 'Completed orders',
                value: earnings ? String(earnings.completedOrders) : '—',
                icon: Package,
              },
              {
                label: 'Avg. order value',
                value: earnings ? formatCurrency(Math.round(earnings.avgOrderValue)) : '—',
                icon: TrendingUp,
              },
              {
                label: 'Pending orders',
                value: earnings ? String(earnings.pendingOrders) : '—',
                icon: Clock,
              },
            ].map((stat, i) => (
              <motion.div
                key={stat.label}
                variants={cardMotion}
                initial="hidden"
                animate="show"
                custom={i}
                className="rounded-2xl border border-charcoal-900/8 bg-white p-5 shadow-sm"
              >
                <stat.icon className="h-4 w-4 text-gold-500" />
                <p className="mt-3 font-display text-2xl font-medium text-charcoal-900">
                  {loadingEarnings ? <Loader2 className="h-5 w-5 animate-spin text-charcoal-900/30" /> : stat.value}
                </p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">{stat.label}</p>
              </motion.div>
            ))}
          </div>
        )}

        {loadError && (
          <div className="mb-6 flex items-center gap-2 rounded-xl border border-chili-500/20 bg-chili-500/5 px-4 py-3">
            <AlertCircle className="h-4 w-4 flex-shrink-0 text-chili-500" />
            <p className="font-body text-[13px] text-chili-500">{loadError}</p>
          </div>
        )}

        {/* ── Dish grid ── */}
        <p className="mb-4 font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
          {viewOnly ? 'Menu' : 'Your dishes'}
        </p>

        {loadingDishes ? (
          <div className="flex items-center justify-center rounded-2xl border border-charcoal-900/8 bg-white py-20">
            <Loader2 className="h-6 w-6 animate-spin text-gold-500" />
          </div>
        ) : visibleDishes.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-cream-100/50 py-16 text-center">
            <UtensilsCrossed className="h-8 w-8 text-charcoal-900/25" />
            <p className="mt-3 font-body text-[14px] text-charcoal-900/60">
              {viewOnly ? "This kitchen hasn't added any dishes yet." : 'No dishes yet.'}
            </p>
            {!viewOnly && (
              <button
                onClick={openAddForm}
                className="mt-4 flex items-center gap-2 rounded-full bg-charcoal-900 px-4 py-2.5 font-body text-[13px] font-semibold text-white transition hover:bg-charcoal-800"
              >
                <Plus className="h-4 w-4" />
                Add your first dish
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleDishes.map((dish, i) => (
              <motion.div
                key={dish.id}
                variants={cardMotion}
                initial="hidden"
                animate="show"
                custom={i}
                className={`overflow-hidden rounded-2xl border border-charcoal-900/8 bg-white shadow-sm transition ${!viewOnly && !dish.isAvailable ? 'opacity-60' : ''
                  }`}
              >
                <div className="relative aspect-[4/3] w-full bg-cream-100">
                  {dish.imageUrl ? (
                    <img src={dish.imageUrl} alt={dish.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <UtensilsCrossed className="h-8 w-8 text-charcoal-900/20" />
                    </div>
                  )}
                  {!viewOnly && !dish.isAvailable && (
                    <div className="absolute left-3 top-3 rounded-full bg-charcoal-900/80 px-2.5 py-1 font-mono text-[9px] font-semibold uppercase tracking-wide text-white">
                      Unavailable
                    </div>
                  )}
                </div>

                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-[16px] font-semibold leading-tight text-charcoal-900">
                      {dish.name}
                    </h3>
                    <span className="flex-shrink-0 font-body text-[15px] font-semibold text-chili-500">
                      {formatCurrency(dish.price)}
                    </span>
                  </div>
                  {dish.category && (
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">
                      {dish.category}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap gap-2">
                    {dish.quantity != null && (
                      <span className="rounded-full bg-gold-400/10 px-2 py-1 font-mono text-[9px] font-semibold uppercase tracking-wide text-charcoal-900/65">
                        {dish.quantity} {dish.quantityUnit ?? 'Serving'}
                      </span>
                    )}
                    {dish.foodType && (
                      <span className="rounded-full bg-charcoal-900/5 px-2 py-1 font-mono text-[9px] font-semibold uppercase tracking-wide text-charcoal-900/65">
                        {dish.foodType === 'Veg' ? '🟢 Veg' : dish.foodType === 'Non-Veg' ? '🔴 Non-Veg' : '🟡 Egg'}
                      </span>
                    )}
                    {dish.stock != null && (
                      <span className={`rounded-full px-2 py-1 font-mono text-[9px] font-semibold uppercase tracking-wide ${dish.stock > 0 ? 'bg-green-500/10 text-green-700' : 'bg-chili-500/10 text-chili-600'
                        }`}>
                        {dish.stock > 0 ? `${dish.stock} left` : 'Sold out'}
                      </span>
                    )}
                  </div>

                  {dish.preparationTime && (
                    <p className="mt-2 flex items-center gap-1 font-body text-[11px] text-charcoal-900/45">
                      <Clock className="h-3 w-3" />
                      Ready in {dish.preparationTime}
                    </p>
                  )}
                  {dish.description && (
                    <p className="mt-2 line-clamp-2 font-body text-[13px] text-charcoal-900/60">
                      {dish.description}
                    </p>
                  )}

                  {!viewOnly && (
                    <div className="mt-4 flex items-center gap-2 border-t border-charcoal-900/8 pt-3">
                      <button
                        onClick={() => handleToggleAvailability(dish)}
                        disabled={togglingId === dish.id}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-charcoal-900/12 py-2 font-body text-[12px] font-semibold text-charcoal-900/70 transition hover:border-gold-500/40 disabled:opacity-50"
                      >
                        {togglingId === dish.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : dish.isAvailable ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        {dish.isAvailable ? 'Live' : 'Hidden'}
                      </button>
                      <button
                        onClick={() => openEditForm(dish)}
                        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-charcoal-900/12 text-charcoal-900/60 transition hover:border-gold-500/40 hover:text-charcoal-900"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setDeletingId(dish.id)}
                        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-charcoal-900/12 text-charcoal-900/60 transition hover:border-chili-500/40 hover:text-chili-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* ── Add to cart / quantity stepper (customer view) ── */}
                  {viewOnly && (
                    <div className="mt-4 border-t border-charcoal-900/8 pt-3">
                      {(cartQuantities[dish.id] ?? 0) === 0 ? (
                        <button
                          onClick={() => addToCart(dish)}
                          disabled={dish.stock === 0}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-chili-500 py-2 font-body text-[12.5px] font-semibold text-white transition hover:bg-chili-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {dish.stock === 0 ? 'Sold out' : 'Add'}
                        </button>
                      ) : (
                        <div className="flex items-center justify-between rounded-lg border border-chili-500/30 bg-chili-50 px-1 py-1">
                          <button
                            onClick={() => decrementCart(dish)}
                            aria-label="Remove one"
                            className="flex h-7 w-8 items-center justify-center rounded-md text-chili-600 transition hover:bg-white"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="font-mono text-[13px] font-bold text-charcoal-900">
                            {cartQuantities[dish.id]}
                          </span>
                          <button
                            onClick={() => addToCart(dish)}
                            aria-label="Add one more"
                            className="flex h-7 w-8 items-center justify-center rounded-md text-chili-600 transition hover:bg-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </main>

      {/* ── Floating cart bar (customer view only) ── */}
      <AnimatePresence>
        {viewOnly && cartItemCount > 0 && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="fixed inset-x-0 bottom-0 z-30 border-t border-charcoal-900/8 bg-white/95 px-6 py-4 backdrop-blur-md sm:px-10 lg:px-16"
          >
            <div className="mx-auto flex max-w-2xl items-center gap-4">
              <div className="flex flex-1 items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-chili-500/10 text-chili-500">
                  <ShoppingCart className="h-4.5 w-4.5" />
                </div>
                <div>
                  <p className="font-body text-[13px] font-semibold text-charcoal-900">
                    {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'}
                  </p>
                  <p className="font-body text-[12px] text-charcoal-900/50">{formatCurrency(cartTotal)}</p>
                </div>
              </div>
              <button
                onClick={() => onCheckout?.(cartLines)}
                className="rounded-xl bg-chili-500 px-6 py-3 font-body text-[14px] font-semibold text-white shadow-lg shadow-chili-500/25 transition hover:bg-chili-600"
              >
                Checkout
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Add/Edit dish form (slide-over) ── */}
      <AnimatePresence>
        {isFormOpen && (
          <DishForm
            cookId={profile.uid}
            dish={editingDish}
            onClose={() => setIsFormOpen(false)}
            onSaved={() => {
              setIsFormOpen(false)
              loadDishes()
            }}
          />
        )}
      </AnimatePresence>

      {/* ── Delete confirmation ── */}
      <AnimatePresence>
        {deletingId && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeletingId(null)}
              className="fixed inset-0 z-50 bg-ink-950/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 shadow-2xl"
            >
              <h3 className="font-display text-lg font-semibold text-charcoal-900">Delete this dish?</h3>
              <p className="mt-2 font-body text-[14px] text-charcoal-900/60">
                This can't be undone. Customers will no longer see it on your menu.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  onClick={() => setDeletingId(null)}
                  className="flex-1 rounded-xl border border-charcoal-900/15 py-2.5 font-body text-[13px] font-semibold text-charcoal-900 transition hover:bg-charcoal-900/5"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDelete(deletingId)}
                  className="flex-1 rounded-xl bg-chili-500 py-2.5 font-body text-[13px] font-semibold text-white transition hover:bg-chili-600"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Add/Edit form ──────────────────────────────────────────────────────────
interface DishFormProps {
  cookId: string
  dish: Dish | null
  onClose: () => void
  onSaved: () => void
}

function DishForm({ cookId, dish, onClose, onSaved }: DishFormProps) {
  const isEditing = !!dish
  const [name, setName] = useState(dish?.name ?? '')
  const [price, setPrice] = useState(dish ? String(dish.price) : '')
  const [quantity, setQuantity] = useState(dish?.quantity ? String(dish.quantity) : '')
  const [quantityUnit, setQuantityUnit] = useState(dish?.quantityUnit ?? 'Plate')
  const [stock, setStock] = useState(dish?.stock != null ? String(dish.stock) : '')
  const [preparationTime, setPreparationTime] = useState(dish?.preparationTime ?? '')
  const [foodType, setFoodType] = useState<FoodType | ''>(
    dish?.foodType ?? '',
  )
  const [description, setDescription] = useState(dish?.description ?? '')
  const [category, setCategory] = useState(dish?.category ?? '')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(dish?.imageUrl ?? null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function handleImageSelect(file: File | null) {
    if (!file) return
    const validationError = validateDishImage(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setError(null)
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
  }

  async function handleSubmit() {
    setError(null)
    const nameError = validateDishName(name)
    if (nameError) return setError(nameError)
    const priceNum = parseFloat(price)
    const priceError = validateDishPrice(priceNum)
    if (priceError) return setError(priceError)

    const quantityNum = parseFloat(quantity)
    if (!Number.isFinite(quantityNum) || quantityNum <= 0) {
      return setError('Please enter a valid quantity or serving size.')
    }

    const stockNum = parseInt(stock, 10)
    if (!Number.isInteger(stockNum) || stockNum < 0) {
      return setError('Please enter a valid available stock.')
    }

    if (!category) return setError('Please select a category.')
    if (!preparationTime) return setError('Please select a preparation time.')
    if (!foodType) return setError('Please select a food type.')
    if (!isEditing && !imageFile) return setError('Please add a photo of the dish.')

    const dishData = {
      name,
      price: priceNum,
      quantity: quantityNum,
      quantityUnit,
      stock: stockNum,
      preparationTime,
      foodType,
      description,
      category,
      isAvailable: stockNum > 0,
    }

    setSaving(true)
    try {
      if (isEditing && dish) {
        await updateDish(
          dish.id,
          cookId,
          dishData,
          imageFile,
        )
      } else {
        await createDish(cookId, dishData, imageFile!)
      }
      onSaved()
    } catch (err: unknown) {
      setError((err as { message?: string }).message ?? 'Something went wrong. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 bg-ink-950/40 backdrop-blur-sm"
      />
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        className="fixed bottom-0 right-0 top-0 z-50 flex w-full max-w-md flex-col border-l border-charcoal-900/10 bg-cream-50 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-charcoal-900/10 bg-white px-6 py-5">
          <h2 className="font-display text-xl font-semibold text-charcoal-900">
            {isEditing ? 'Edit dish' : 'Add a dish'}
          </h2>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-charcoal-900/60 transition hover:bg-charcoal-900/5 hover:text-charcoal-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {/* Image */}
          <label className="relative flex aspect-[4/3] w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-charcoal-900/20 bg-white">
            {imagePreview ? (
              <img src={imagePreview} alt="Dish preview" className="h-full w-full object-cover" />
            ) : (
              <div className="flex flex-col items-center gap-2 text-charcoal-900/40">
                <ImagePlus className="h-6 w-6" />
                <span className="font-body text-[13px]">Add a photo</span>
              </div>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleImageSelect(e.target.files?.[0] ?? null)}
            />
          </label>

          <div className="mt-5 space-y-4">
            <div>
              <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                Dish name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Homestyle Chicken Biryani"
                className="mt-1.5 w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
              />
            </div>

            <div>
              <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                Price (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="250"
                className="mt-1.5 w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                  Quantity / Serving *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="500"
                  className="mt-1.5 w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
                />
              </div>

              <div>
                <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                  Unit *
                </label>
                <select
                  value={quantityUnit}
                  onChange={(e) => setQuantityUnit(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
                >
                  <option value="Plate">Plate</option>
                  <option value="Bowl">Bowl</option>
                  <option value="Pieces">Pieces</option>
                  <option value="grams (g)">grams (g)</option>
                  <option value="kg">Kilograms (kg)</option>
                  <option value="ml">Millilitres (ml)</option>
                  <option value="L">Litres (L)</option>
                  <option value="Serving">Serving</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                Available stock / portions *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                placeholder="10"
                className="mt-1.5 w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
              />
              <p className="mt-1 font-body text-[11px] text-charcoal-900/45">
                Number of portions available for customers to order today.
              </p>
            </div>

            <div>
              <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                Preparation time *
              </label>
              <select
                value={preparationTime}
                onChange={(e) => setPreparationTime(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
              >
                <option value="">Select preparation time</option>
                <option value="15 minutes">15 minutes</option>
                <option value="20 minutes">20 minutes</option>
                <option value="30 minutes">30 minutes</option>
                <option value="45 minutes">45 minutes</option>
                <option value="1 hour">1 hour</option>
                <option value="1+ hours">1+ hours</option>
              </select>
            </div>

            <div>
              <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                Food type *
              </label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['Veg', 'Non-Veg', 'Egg'] as FoodType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setFoodType(type)}
                    className={`rounded-lg border px-3 py-2.5 font-body text-[12px] font-semibold transition ${foodType === type
                      ? 'border-chili-500 bg-chili-500/10 text-chili-600'
                      : 'border-charcoal-900/15 bg-white text-charcoal-900/60 hover:border-gold-500/50'
                      }`}
                  >
                    {type === 'Veg' ? '🟢 Veg' : type === 'Non-Veg' ? '🔴 Non-Veg' : '🟡 Egg'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
              >
                <option value="">Select a category</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/50">
                Description <span className="normal-case">(optional)</span>
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="What makes this dish special?"
                className="mt-1.5 w-full resize-none rounded-lg border border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[14px] text-charcoal-900 outline-none focus:border-gold-500/50"
              />
            </div>
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-chili-500/20 bg-chili-500/5 px-3 py-2.5">
              <AlertCircle className="h-4 w-4 flex-shrink-0 text-chili-500" />
              <p className="font-body text-[12px] text-chili-500">{error}</p>
            </div>
          )}
        </div>

        <div className="border-t border-charcoal-900/10 bg-white p-6">
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-chili-500 px-4 py-3.5 font-body text-[14px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isEditing ? 'Saving…' : 'Adding…'}
              </>
            ) : isEditing ? (
              'Save changes'
            ) : (
              'Add dish'
            )}
          </button>
        </div>
      </motion.div>
    </>
  )
}
