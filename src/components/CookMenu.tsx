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
  SlidersHorizontal,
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
  normalizeCategories,
  type Dish,
  type CookEarnings,
  type FoodType,
} from '../lib/dishService'
import type { UserProfile } from '../types'
import type { CartLine } from './OrderingPage'

interface CookMenuProps {
  profile: UserProfile
  onBack: () => void
  /** When true, renders the read-only public menu a customer sees: no earnings,
   * no add/edit/delete/availability controls, and only available dishes. */
  viewOnly?: boolean
  /** The customer's cart, owned by a parent so it survives leaving this page. */
  cart?: CartLine[]
  /** Add/update/remove a line in the parent-owned cart. quantity <= 0 removes it. */
  onUpdateQuantity?: (dish: Dish, quantity: number) => void
  /** Fires when the customer taps "Checkout" on the floating cart bar. */
  onCheckout?: (lines: CartLine[]) => void
}

// Suggested categories shown as checkboxes in the dish form. Cooks can add their own.
const CATEGORIES = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snacks',
  'Desserts',
  'Beverages',
  'Hot',
  'Cold',
]

type FoodFilter = 'All' | FoodType

const FOOD_FILTERS: { key: FoodFilter; label: string }[] = [
  { key: 'All', label: 'All' },
  { key: 'Veg', label: '🟢 Veg' },
  { key: 'Non-Veg', label: '🔴 Non-Veg' },
  { key: 'Egg', label: '🟡 Egg' },
]

const cardMotion = {
  hidden: { opacity: 0, y: 12 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.03 * i, duration: 0.3, ease: 'easeOut' as const },
  }),
}

function formatCurrency(n: number): string {
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function foodTypeLabel(type: FoodType): string {
  return type === 'Veg' ? '🟢 Veg' : type === 'Non-Veg' ? '🔴 Non-Veg' : '🟡 Egg'
}

// Keeps suggested categories in their listed order (Breakfast → Cold),
// then any custom ones alphabetically after them.
function categorySortKey(label: string): number {
  const i = CATEGORIES.indexOf(label)
  return i === -1 ? 1000 : i
}

function sortCategories(labels: string[]): string[] {
  return [...labels].sort((a, b) => categorySortKey(a) - categorySortKey(b) || a.localeCompare(b))
}

// ── Small pieces ─────────────────────────────────────────────────────────────

function AddDishButton({ onClick, size = 'md' }: { onClick: () => void; size?: 'md' | 'lg' }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ scale: 1.06, y: -2 }}
      whileTap={{ scale: 0.94 }}
      animate={{
        boxShadow: [
          '0 0 0 0 rgba(226,72,28,0.6)',
          '0 0 0 14px rgba(226,72,28,0)',
          '0 0 0 0 rgba(226,72,28,0)',
        ],
      }}
      transition={{ duration: 2, repeat: Infinity, ease: 'easeOut' }}
      className={`group relative flex shrink-0 items-center gap-2 overflow-hidden rounded-full bg-gradient-to-r from-chili-500 via-chili-600 to-gold-500 font-body font-black uppercase tracking-wider text-white ${
        size === 'lg' ? 'px-8 py-4 text-[16px]' : 'px-6 py-3 text-[15px]'
      }`}
    >
      {/* Shine sweep on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-full"
      />
      <motion.span
        whileHover={{ rotate: 90 }}
        transition={{ type: 'spring', stiffness: 300, damping: 15 }}
        className="relative flex"
      >
        <Plus className="h-5 w-5" strokeWidth={3} />
      </motion.span>
      <span className="relative">Add Dish</span>
    </motion.button>
  )
}

function FilterChip({
  label,
  count,
  active,
  onClick,
}: {
  label: string
  count: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex shrink-0 items-center gap-2 rounded-full border-2 px-4 py-2 font-body text-[14px] font-extrabold transition-all duration-200 active:scale-95 ${
        active
          ? 'border-chili-500 bg-chili-500 text-white shadow-md shadow-chili-500/30'
          : 'border-charcoal-900/15 bg-white text-charcoal-900 hover:-translate-y-0.5 hover:border-gold-500/60'
      }`}
    >
      {label}
      <span
        className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
          active ? 'bg-white/25 text-white' : 'bg-charcoal-900/10 text-charcoal-900'
        }`}
      >
        {count}
      </span>
    </button>
  )
}

interface DishCardProps {
  dish: Dish
  index: number
  viewOnly: boolean
  cartQty: number
  toggling: boolean
  onToggle: (dish: Dish) => void
  onEdit: (dish: Dish) => void
  onDelete: (dishId: string) => void
  onAdd: (dish: Dish) => void
  onDecrement: (dish: Dish) => void
}

function DishCard({
  dish,
  index,
  viewOnly,
  cartQty,
  toggling,
  onToggle,
  onEdit,
  onDelete,
  onAdd,
  onDecrement,
}: DishCardProps) {
  return (
    <motion.div
      variants={cardMotion}
      initial="hidden"
      animate="show"
      custom={index}
      className={`flex gap-3 rounded-xl border-2 border-charcoal-900/10 bg-white p-3 shadow-sm transition hover:shadow-md ${
        !viewOnly && !dish.isAvailable ? 'opacity-60' : ''
      }`}
    >
      {/* Thumbnail */}
      <div className="relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-lg bg-cream-100 sm:h-24 sm:w-24">
        {dish.imageUrl ? (
          <img src={dish.imageUrl} alt={dish.name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <UtensilsCrossed className="h-6 w-6 text-charcoal-900/25" />
          </div>
        )}
        {!viewOnly && !dish.isAvailable && (
          <div className="absolute bottom-1 left-1 rounded bg-charcoal-900/85 px-1.5 py-0.5 font-body text-[10px] font-bold uppercase tracking-wide text-white">
            Hidden
          </div>
        )}
      </div>

      {/* Details */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate font-body text-[16px] font-extrabold leading-tight text-charcoal-900">
            {dish.name}
          </h3>
          <span className="flex-shrink-0 font-body text-[16px] font-extrabold text-chili-600">
            {formatCurrency(dish.price)}
          </span>
        </div>

        {dish.categories.length > 0 && (
          <p className="mt-0.5 truncate font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/60">
            {dish.categories.join(' · ')}
          </p>
        )}

        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {dish.quantity != null && (
            <span className="rounded-md bg-gold-400/15 px-2 py-0.5 font-body text-[11px] font-bold text-charcoal-900">
              {dish.quantity} {dish.quantityUnit ?? 'Serving'}
            </span>
          )}
          {dish.foodType && (
            <span className="rounded-md bg-charcoal-900/5 px-2 py-0.5 font-body text-[11px] font-bold text-charcoal-900">
              {foodTypeLabel(dish.foodType)}
            </span>
          )}
          {dish.stock != null && (
            <span
              className={`rounded-md px-2 py-0.5 font-body text-[11px] font-bold ${
                dish.stock > 0 ? 'bg-green-600/15 text-green-800' : 'bg-chili-500/15 text-chili-700'
              }`}
            >
              {dish.stock > 0 ? `${dish.stock} left` : 'Sold out'}
            </span>
          )}
        </div>

        {dish.preparationTime && (
          <p className="mt-1.5 flex items-center gap-1 font-body text-[12px] font-semibold text-charcoal-900/65">
            <Clock className="h-3 w-3" />
            Ready in {dish.preparationTime}
          </p>
        )}

        {/* Actions */}
        <div className="mt-auto pt-2">
          {!viewOnly && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => onToggle(dish)}
                disabled={toggling}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border-2 border-charcoal-900/15 py-1.5 font-body text-[12px] font-bold text-charcoal-900 transition hover:border-gold-500/60 disabled:opacity-50"
              >
                {toggling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : dish.isAvailable ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                {dish.isAvailable ? 'Live' : 'Hidden'}
              </button>
              <button
                onClick={() => onEdit(dish)}
                aria-label="Edit dish"
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border-2 border-charcoal-900/15 text-charcoal-900 transition hover:border-gold-500/60"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => onDelete(dish.id)}
                aria-label="Delete dish"
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border-2 border-charcoal-900/15 text-charcoal-900 transition hover:border-chili-500/60 hover:text-chili-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {viewOnly &&
            (cartQty === 0 ? (
              <button
                onClick={() => onAdd(dish)}
                disabled={dish.stock === 0}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-chili-500 py-2 font-body text-[13px] font-bold text-white transition hover:bg-chili-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {dish.stock === 0 ? 'Sold out' : 'Add'}
              </button>
            ) : (
              <div className="flex items-center justify-between rounded-lg border-2 border-chili-500/40 bg-chili-50 px-1 py-0.5">
                <button
                  onClick={() => onDecrement(dish)}
                  aria-label="Remove one"
                  className="flex h-8 w-9 items-center justify-center rounded-md text-chili-700 transition hover:bg-white"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="font-body text-[15px] font-extrabold text-charcoal-900">{cartQty}</span>
                <button
                  onClick={() => onAdd(dish)}
                  aria-label="Add one more"
                  className="flex h-8 w-9 items-center justify-center rounded-md text-chili-700 transition hover:bg-white"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            ))}
        </div>
      </div>
    </motion.div>
  )
}

// ── Main component ───────────────────────────────────────────────────────────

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

  const [foodFilter, setFoodFilter] = useState<FoodFilter>('All')
  const [categoryFilter, setCategoryFilter] = useState<string>('All')

  // ── Cart (customer viewOnly mode only) ──
  const cartQuantities: Record<string, number> = useMemo(
    () => Object.fromEntries(cart.map((line) => [line.dish.id, line.quantity])),
    [cart],
  )
  const cartItemCount = cart.reduce((sum, l) => sum + l.quantity, 0)
  const cartTotal = cart.reduce((sum, l) => sum + l.dish.price * l.quantity, 0)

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

  // ── Dish sets and filters ──
  const baseDishes = useMemo(
    () => (viewOnly ? dishes.filter((d) => d.isAvailable) : dishes),
    [dishes, viewOnly],
  )

  // Every category in use, plus the suggested ones, in a fixed order.
  const categoryOptions = useMemo(() => {
    const set = new Set<string>(CATEGORIES)
    baseDishes.forEach((d) => d.categories.forEach((c) => set.add(c)))
    return sortCategories(Array.from(set))
  }, [baseDishes])

  const filteredDishes = useMemo(
    () =>
      baseDishes.filter(
        (d) =>
          (foodFilter === 'All' || d.foodType === foodFilter) &&
          (categoryFilter === 'All' || d.categories.includes(categoryFilter)),
      ),
    [baseDishes, foodFilter, categoryFilter],
  )

  // Counts on the food-type chips respect the selected category, and vice versa.
  const foodCounts = useMemo(() => {
    const inCategory = baseDishes.filter(
      (d) => categoryFilter === 'All' || d.categories.includes(categoryFilter),
    )
    const counts: Record<string, number> = { All: inCategory.length, Veg: 0, 'Non-Veg': 0, Egg: 0 }
    inCategory.forEach((d) => {
      counts[d.foodType] = (counts[d.foodType] ?? 0) + 1
    })
    return counts
  }, [baseDishes, categoryFilter])

  const categoryCounts = useMemo(() => {
    const inFood = baseDishes.filter((d) => foodFilter === 'All' || d.foodType === foodFilter)
    const counts: Record<string, number> = { All: inFood.length }
    inFood.forEach((d) => {
      d.categories.forEach((c) => {
        counts[c] = (counts[c] ?? 0) + 1
      })
    })
    return counts
  }, [baseDishes, foodFilter])

  // When no category is picked, dishes are grouped under each of their categories.
  // A dish ticked for Lunch and Dinner appears under both headings.
  const sections = useMemo(() => {
    if (categoryFilter !== 'All') {
      return [{ title: categoryFilter, dishes: filteredDishes }]
    }
    const map = new Map<string, Dish[]>()
    for (const dish of filteredDishes) {
      const labels = dish.categories.length ? dish.categories : ['Other']
      for (const label of labels) {
        map.set(label, [...(map.get(label) ?? []), dish])
      }
    }
    return sortCategories(Array.from(map.keys())).map((title) => ({
      title,
      dishes: map.get(title) ?? [],
    }))
  }, [filteredDishes, categoryFilter])

  const totalDishes = dishes.length
  const availableDishes = dishes.filter((d) => d.isAvailable).length
  const kitchenDisplayName = profile.kitchenName?.trim() || profile.name
  const filtersActive = foodFilter !== 'All' || categoryFilter !== 'All'

  function clearFilters() {
    setFoodFilter('All')
    setCategoryFilter('All')
  }

  return (
    <div className="min-h-screen bg-cream-50">
      {/* ── Top bar: Back is always visible ── */}
      <header className="sticky top-0 z-40 border-b border-charcoal-900/10 bg-cream-50/95 backdrop-blur-md">
        <div className="flex w-full items-center justify-between gap-3 px-4 py-3 sm:px-10 lg:px-16">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={onBack}
              className="flex shrink-0 items-center gap-2 rounded-full border-2 border-charcoal-900/15 bg-white px-4 py-2 font-body text-[14px] font-bold text-charcoal-900 shadow-sm transition hover:border-chili-500/50 hover:text-chili-600"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <SteamMark className="hidden h-7 w-7 sm:block" />
            {viewOnly ? (
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate font-body text-[18px] font-extrabold text-charcoal-900">
                  {kitchenDisplayName}
                </span>
                {profile.fssaiVerified && (
                  <span className="hidden items-center gap-1 rounded-full bg-green-600/10 px-2.5 py-1 font-body text-[11px] font-bold uppercase tracking-wide text-green-700 sm:flex">
                    FSSAI Verified
                  </span>
                )}
              </div>
            ) : (
              <span className="font-body text-[18px] font-extrabold text-charcoal-900">KANA</span>
            )}
          </div>
          {!viewOnly && <AddDishButton onClick={openAddForm} />}
        </div>
      </header>

      <main className="w-full px-4 py-8 sm:px-10 lg:px-16">
        {/* ── Hero ── */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="group relative mb-6 overflow-hidden rounded-2xl bg-ink-950 p-6 text-cream-50 shadow-[0_0_0_1px_rgba(234,179,8,0.15)] transition-shadow duration-500 hover:shadow-[0_0_0_1.5px_rgba(234,179,8,0.5),0_0_40px_rgba(234,179,8,0.3)] sm:p-8"
        >
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-gradient-to-br from-gold-400/25 to-transparent blur-3xl transition-transform duration-500 group-hover:scale-125" />
          <div className="pointer-events-none absolute -bottom-8 left-24 h-48 w-48 rounded-full bg-gradient-to-tr from-chili-500/15 to-transparent blur-2xl transition-transform duration-500 group-hover:scale-110" />
          <div className="relative">
            {viewOnly ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="font-body text-[12px] font-bold uppercase tracking-widest text-gold-400">Home kitchen</p>
                  {profile.rating != null && (
                    <span className="flex items-center gap-1 rounded-md bg-green-600/20 px-2 py-0.5 font-body text-[13px] font-bold text-green-400">
                      <Star className="h-3 w-3 fill-green-400 text-green-400" />
                      {profile.rating.toFixed(1)}
                      {profile.reviewCount ? ` (${profile.reviewCount}+ reviews)` : ''}
                    </span>
                  )}
                </div>
                <h1 className="mt-1.5 font-body text-4xl font-extrabold tracking-tight">{kitchenDisplayName}</h1>
                {profile.cuisines && profile.cuisines.length > 0 && (
                  <p className="mt-1.5 font-body text-[15px] font-bold text-gold-300">
                    {profile.cuisines.join(', ')}
                  </p>
                )}
                <p className="mt-2 font-body text-[15px] font-medium text-cream-50/80">
                  {profile.kitchenLocation || 'Home-cooked meals, made to order.'}
                  {profile.budgetForTwo != null ? ` · ₹${profile.budgetForTwo} for two` : ''}
                </p>
              </>
            ) : (
              <>
                <p className="font-body text-[12px] font-bold uppercase tracking-widest text-gold-400">Your kitchen</p>
                <h1 className="mt-1.5 font-body text-4xl font-extrabold tracking-tight">Menu &amp; Earnings</h1>
                <p className="mt-2 font-body text-[15px] font-medium text-cream-50/80">
                  {totalDishes === 0
                    ? "You haven't listed any dishes yet. Add your first one to start receiving orders."
                    : `${availableDishes} of ${totalDishes} dish${totalDishes === 1 ? '' : 'es'} currently available to customers.`}
                </p>
              </>
            )}
          </div>
        </motion.div>

        {/* ── Earnings row (cook-only) ── */}
        {!viewOnly && (
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
                className="rounded-xl border border-charcoal-900/10 bg-white p-4 shadow-sm"
              >
                <stat.icon className="h-4 w-4 text-gold-600" />
                <p className="mt-2 font-body text-[22px] font-extrabold text-charcoal-900">
                  {loadingEarnings ? <Loader2 className="h-5 w-5 animate-spin text-charcoal-900/30" /> : stat.value}
                </p>
                <p className="mt-0.5 font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/60">
                  {stat.label}
                </p>
              </motion.div>
            ))}
          </div>
        )}

        {loadError && (
          <div className="mb-5 flex items-center gap-2 rounded-xl border border-chili-500/30 bg-chili-500/5 px-4 py-3">
            <AlertCircle className="h-4 w-4 flex-shrink-0 text-chili-600" />
            <p className="font-body text-[14px] font-semibold text-chili-600">{loadError}</p>
          </div>
        )}

        {/* ── Filters ── */}
        {!loadingDishes && baseDishes.length > 0 && (
          <div className="mb-6 space-y-4 rounded-2xl border-2 border-charcoal-900/10 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-body text-[13px] font-extrabold uppercase tracking-wider text-charcoal-900">
                <SlidersHorizontal className="h-4 w-4" />
                Filter your menu
              </p>
              {filtersActive && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-full px-3 py-1 font-body text-[13px] font-bold text-chili-600 transition hover:bg-chili-50"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div>
              <p className="mb-2 font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/65">
                Food type
              </p>
              <div className="flex flex-wrap gap-2">
                {FOOD_FILTERS.map((f) => (
                  <FilterChip
                    key={f.key}
                    label={f.label}
                    count={foodCounts[f.key] ?? 0}
                    active={foodFilter === f.key}
                    onClick={() => setFoodFilter(f.key)}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/65">
                Category
              </p>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                <FilterChip
                  label="All"
                  count={categoryCounts.All ?? 0}
                  active={categoryFilter === 'All'}
                  onClick={() => setCategoryFilter('All')}
                />
                {categoryOptions.map((c) => (
                  <FilterChip
                    key={c}
                    label={c}
                    count={categoryCounts[c] ?? 0}
                    active={categoryFilter === c}
                    onClick={() => setCategoryFilter(c)}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── Dish list ── */}
        <div className="mb-3 flex items-center justify-between">
          <p className="font-body text-[14px] font-extrabold uppercase tracking-wider text-charcoal-900">
            {viewOnly ? 'Menu' : 'Your dishes'}
          </p>
          {baseDishes.length > 0 && (
            <p className="font-body text-[13px] font-semibold text-charcoal-900/60">
              Showing {filteredDishes.length} of {baseDishes.length}
            </p>
          )}
        </div>

        {loadingDishes ? (
          <div className="flex items-center justify-center rounded-xl border border-charcoal-900/10 bg-white py-16">
            <Loader2 className="h-6 w-6 animate-spin text-gold-600" />
          </div>
        ) : baseDishes.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-charcoal-900/20 bg-cream-100/60 py-14 text-center">
            <UtensilsCrossed className="h-8 w-8 text-charcoal-900/30" />
            <p className="mt-3 font-body text-[15px] font-semibold text-charcoal-900/70">
              {viewOnly ? "This kitchen hasn't added any dishes yet." : 'No dishes yet.'}
            </p>
            {!viewOnly && (
              <div className="mt-5">
                <AddDishButton onClick={openAddForm} size="lg" />
              </div>
            )}
          </div>
        ) : filteredDishes.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-charcoal-900/20 bg-white py-12 text-center">
            <p className="font-body text-[15px] font-bold text-charcoal-900">No dishes match these filters.</p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-3 rounded-full bg-charcoal-900 px-4 py-2 font-body text-[13px] font-bold text-white transition hover:bg-charcoal-800"
            >
              Clear filters
            </button>
          </div>
        ) : (
          sections.map((section, si) => (
            <section key={section.title} className="mb-8">
              <div className="mb-3 flex items-center justify-between border-b-2 border-charcoal-900/15 pb-2">
                <h3 className="font-body text-[18px] font-black uppercase tracking-wide text-charcoal-900">
                  {section.title}
                </h3>
                <span className="rounded-full bg-chili-500 px-3 py-1 font-body text-[12px] font-extrabold text-white">
                  {section.dishes.length} {section.dishes.length === 1 ? 'dish' : 'dishes'}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {section.dishes.map((dish, di) => (
                  <DishCard
                    key={`${section.title}-${dish.id}`}
                    dish={dish}
                    index={si * 2 + di}
                    viewOnly={viewOnly}
                    cartQty={cartQuantities[dish.id] ?? 0}
                    toggling={togglingId === dish.id}
                    onToggle={handleToggleAvailability}
                    onEdit={openEditForm}
                    onDelete={setDeletingId}
                    onAdd={viewOnly ? addToCart : () => {}}
                    onDecrement={viewOnly ? decrementCart : () => {}}
                  />
                ))}
              </div>
            </section>
          ))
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
            className="fixed inset-x-0 bottom-0 z-30 border-t border-charcoal-900/10 bg-white/95 px-4 py-3 backdrop-blur-md sm:px-10 lg:px-16"
          >
            <div className="mx-auto flex max-w-2xl items-center gap-4">
              <div className="flex flex-1 items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-chili-500/15 text-chili-600">
                  <ShoppingCart className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-body text-[14px] font-extrabold text-charcoal-900">
                    {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'}
                  </p>
                  <p className="font-body text-[13px] font-semibold text-charcoal-900/65">{formatCurrency(cartTotal)}</p>
                </div>
              </div>
              <button
                onClick={() => onCheckout?.(cart)}
                className="rounded-xl bg-chili-500 px-6 py-3 font-body text-[15px] font-bold text-white shadow-lg shadow-chili-500/25 transition hover:bg-chili-600"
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
              <h3 className="font-body text-lg font-extrabold text-charcoal-900">Delete this dish?</h3>
              <p className="mt-2 font-body text-[14px] font-medium text-charcoal-900/70">
                This can't be undone. Customers will no longer see it on your menu.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  onClick={() => setDeletingId(null)}
                  className="flex-1 rounded-xl border-2 border-charcoal-900/15 py-2.5 font-body text-[14px] font-bold text-charcoal-900 transition hover:bg-charcoal-900/5"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDelete(deletingId)}
                  className="flex-1 rounded-xl bg-chili-500 py-2.5 font-body text-[14px] font-bold text-white transition hover:bg-chili-600"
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
  const [foodType, setFoodType] = useState<FoodType | ''>(dish?.foodType ?? '')
  const [description, setDescription] = useState(dish?.description ?? '')
  const [categories, setCategories] = useState<string[]>(dish?.categories ?? [])
  const [customCategory, setCustomCategory] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(dish?.imageUrl ?? null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Preset categories plus any custom ones already selected, so custom
  // labels stay visible as checkboxes while editing.
  const shownCategories = Array.from(new Set([...CATEGORIES, ...categories]))

  function toggleCategory(label: string) {
    setCategories((prev) =>
      prev.includes(label) ? prev.filter((c) => c !== label) : [...prev, label],
    )
  }

  function addCustomCategory() {
    const label = customCategory.trim().replace(/\s+/g, ' ')
    if (!label) return
    setCategories((prev) =>
      prev.some((c) => c.toLowerCase() === label.toLowerCase()) ? prev : [...prev, label],
    )
    setCustomCategory('')
  }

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

    if (!preparationTime) return setError('Please select a preparation time.')
    if (!foodType) return setError('Please select a food type.')

    const cleanCategories = normalizeCategories(categories)
    if (cleanCategories.length === 0) return setError('Please choose at least one category.')

    if (!isEditing && !imageFile) return setError('Please add a photo of the dish.')

    const dishData = {
      name,
      price: priceNum,
      quantity: quantityNum,
      quantityUnit,
      stock: stockNum,
      preparationTime,
      foodType: foodType as FoodType,
      description,
      categories: cleanCategories,
      isAvailable: stockNum > 0,
    }

    setSaving(true)
    try {
      if (isEditing && dish) {
        await updateDish(dish.id, cookId, dishData, imageFile)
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
          <h2 className="font-body text-xl font-extrabold text-charcoal-900">
            {isEditing ? 'Edit dish' : 'Add a dish'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-2 text-charcoal-900/70 transition hover:bg-charcoal-900/5 hover:text-charcoal-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {/* Image */}
          <label className="relative flex aspect-[4/3] w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-charcoal-900/25 bg-white">
            {imagePreview ? (
              <img src={imagePreview} alt="Dish preview" className="h-full w-full object-cover" />
            ) : (
              <div className="flex flex-col items-center gap-2 text-charcoal-900/60">
                <ImagePlus className="h-6 w-6" />
                <span className="font-body text-[14px] font-semibold">Add a photo</span>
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
              <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                Dish name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Homestyle Chicken Biryani"
                className="mt-1.5 w-full rounded-lg border-2 border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[15px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
              />
            </div>

            <div>
              <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                Price (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="250"
                className="mt-1.5 w-full rounded-lg border-2 border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[15px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                  Quantity / Serving *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="500"
                  className="mt-1.5 w-full rounded-lg border-2 border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[15px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
                />
              </div>

              <div>
                <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                  Unit *
                </label>
                <select
                  value={quantityUnit}
                  onChange={(e) => setQuantityUnit(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border-2 border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[15px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
                >
                  <option value="Plate">Plate</option>
                  <option value="Bowl">Bowl</option>
                  <option value="Pieces">Pieces</option>
                  <option value="grams (g)">grams (g)</option>
                  <option value="kg">Kilograms (kg)</option>
                  <option value="ml">Millilitres (ml)</option>
                  <option value="L">Litres (L)</option>
                  <option value="Serving">Serving</option>
                  <option value="Cup">Cup</option>
                  <option value="Glass">Glass</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                Available stock / portions *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                placeholder="10"
                className="mt-1.5 w-full rounded-lg border-2 border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[15px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
              />
              <p className="mt-1 font-body text-[12px] font-medium text-charcoal-900/60">
                Number of portions available for customers to order today.
              </p>
            </div>

            <div>
              <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                Preparation time *
              </label>
              <select
                value={preparationTime}
                onChange={(e) => setPreparationTime(e.target.value)}
                className="mt-1.5 w-full rounded-lg border-2 border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[15px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
              >
                <option value="">Select preparation time</option>
                <option value="5 minutes">5 minutes</option>
                <option value="10 minutes">10 minutes</option>
                <option value="15 minutes">15 minutes</option>
                <option value="20 minutes">20 minutes</option>
                <option value="30 minutes">30 minutes</option>
                <option value="45 minutes">45 minutes</option>
                <option value="1 hour">1 hour</option>
                <option value="1+ hours">1+ hours</option>
              </select>
            </div>

            <div>
              <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                Food type *
              </label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['Veg', 'Non-Veg', 'Egg'] as FoodType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setFoodType(type)}
                    className={`rounded-lg border-2 px-3 py-2.5 font-body text-[13px] font-bold transition ${
                      foodType === type
                        ? 'border-chili-500 bg-chili-500/10 text-chili-700'
                        : 'border-charcoal-900/15 bg-white text-charcoal-900/80 hover:border-gold-500/60'
                    }`}
                  >
                    {foodTypeLabel(type)}
                  </button>
                ))}
              </div>
            </div>

            {/* ── Categories: checkboxes, a dish can belong to several ── */}
            <div>
              <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                Categories * <span className="normal-case font-medium">(tick every one that applies)</span>
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {shownCategories.map((label) => {
                  const checked = categories.includes(label)
                  return (
                    <label
                      key={label}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border-2 px-3 py-2.5 font-body text-[14px] font-bold transition ${
                        checked
                          ? 'border-chili-500 bg-chili-500/10 text-chili-700'
                          : 'border-charcoal-900/15 bg-white text-charcoal-900/80 hover:border-gold-500/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCategory(label)}
                        className="h-4 w-4 accent-chili-500"
                      />
                      {label}
                    </label>
                  )
                })}
              </div>

              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addCustomCategory()
                    }
                  }}
                  placeholder="Add your own, e.g. Italian"
                  className="min-w-0 flex-1 rounded-lg border-2 border-charcoal-900/15 bg-white px-3 py-2 font-body text-[14px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
                />
                <button
                  type="button"
                  onClick={addCustomCategory}
                  disabled={!customCategory.trim()}
                  className="rounded-lg border-2 border-charcoal-900/15 bg-white px-4 py-2 font-body text-[14px] font-bold text-charcoal-900 transition hover:border-gold-500/60 disabled:opacity-40"
                >
                  Add
                </button>
              </div>
            </div>

            <div>
              <label className="font-body text-[12px] font-bold uppercase tracking-wide text-charcoal-900/70">
                Description <span className="normal-case font-medium">(optional)</span>
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="What makes this dish special?"
                className="mt-1.5 w-full resize-none rounded-lg border-2 border-charcoal-900/15 bg-white px-3 py-2.5 font-body text-[15px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
              />
            </div>
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border-2 border-chili-500/30 bg-chili-500/5 px-3 py-2.5">
              <AlertCircle className="h-4 w-4 flex-shrink-0 text-chili-600" />
              <p className="font-body text-[13px] font-semibold text-chili-700">{error}</p>
            </div>
          )}
        </div>

        <div className="border-t border-charcoal-900/10 bg-white p-6">
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-chili-500 px-4 py-3.5 font-body text-[15px] font-bold text-white transition hover:bg-chili-600 disabled:opacity-50"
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