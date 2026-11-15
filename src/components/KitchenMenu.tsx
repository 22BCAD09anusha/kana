import { useMemo, useState } from 'react'
import { ArrowLeft, BookOpen, LayoutList, MapPin, Minus, Plus, Star, Trash2, UtensilsCrossed, Wallet } from 'lucide-react'
import type { UserProfile } from '../types'
import type { Dish, FoodType } from '../lib/dishService'

interface KitchenMenuProps {
  kitchen: UserProfile
  dishes: Dish[]
  quantities: Record<string, number>
  onUpdateQuantity: (dishId: string, quantity: number) => void
  onBack: () => void
  itemCount: number
  subtotal: number
  onCheckout: () => void
}

type ViewMode = 'list' | 'book'
type FoodFilter = 'All' | FoodType

interface Category {
  key: string
  label: string
}

const FONT_DISPLAY = "'Fraunces', Georgia, serif"
const KITCHEN_PLACEHOLDER_IMAGE =
  'https://images.pexels.com/photos/8629187/pexels-photo-8629187.jpeg?auto=compress&cs=tinysrgb&w=800'
const OTHER_LABEL = 'Other'

// Order categories appear in. Anything else comes after these, alphabetically.
const PREFERRED_ORDER = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Desserts', 'Beverages', 'Hot', 'Cold']

const FOOD_FILTERS: { key: FoodFilter; label: string }[] = [
  { key: 'All', label: 'All' },
  { key: 'Veg', label: 'Veg' },
  { key: 'Non-Veg', label: 'Non-Veg' },
  { key: 'Egg', label: 'Egg' },
]

const VIEW_OPTIONS: { key: ViewMode; label: string; Icon: typeof LayoutList }[] = [
  { key: 'list', label: 'List', Icon: LayoutList },
  { key: 'book', label: 'Book View', Icon: BookOpen },
]

// ── Category helpers ─────────────────────────────────────────────────────
// Labels are compared ignoring case and extra spaces, so "Lunch", "lunch"
// and " LUNCH " all count as the same category.

function normalizeLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

function keyOf(raw: string): string {
  return normalizeLabel(raw).toLowerCase()
}

const PREFERRED_KEYS = PREFERRED_ORDER.map(keyOf)

function rankOf(key: string): number {
  const i = PREFERRED_KEYS.indexOf(key)
  return i === -1 ? PREFERRED_KEYS.length : i
}

// Every distinct category this dish belongs to, duplicates removed,
// in menu order.
function categoriesOfDish(dish: Dish): Category[] {
  const raw = dish.categories?.length ? dish.categories : [OTHER_LABEL]
  const map = new Map<string, Category>()
  for (const item of raw) {
    const label = normalizeLabel(item)
    if (!label) continue
    const key = keyOf(label)
    if (!map.has(key)) map.set(key, { key, label })
  }
  return Array.from(map.values()).sort(
    (a, b) => rankOf(a.key) - rankOf(b.key) || a.label.localeCompare(b.label),
  )
}

function dishHasCategory(dish: Dish, key: string): boolean {
  return categoriesOfDish(dish).some((c) => c.key === key)
}

// The one section a dish is shown under in the full menu: its first category
// in menu order. This is what stops a dish repeating across sections.
function primaryKeyOf(dish: Dish): string {
  return categoriesOfDish(dish)[0]?.key ?? keyOf(OTHER_LABEL)
}

// All categories used across the kitchen's menu, in Breakfast → Cold order.
function buildCategories(dishes: Dish[]): Category[] {
  const map = new Map<string, Category>()
  for (const dish of dishes) {
    for (const c of categoriesOfDish(dish)) {
      if (!map.has(c.key)) {
        const preferred = PREFERRED_ORDER[PREFERRED_KEYS.indexOf(c.key)]
        map.set(c.key, { key: c.key, label: preferred ?? c.label })
      }
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => rankOf(a.key) - rankOf(b.key) || a.label.localeCompare(b.label),
  )
}

function sectionDomId(key: string) {
  return `menu-section-${key.replace(/[^a-z0-9]+/g, '-')}`
}

function isSoldOut(dish: Dish) {
  return !dish.isAvailable || dish.stock <= 0
}

function dishDetails(dish: Dish): string {
  const parts = [`${dish.quantity} ${dish.quantityUnit}`]
  if (dish.preparationTime) parts.push(`Ready in ${dish.preparationTime}`)
  if (!isSoldOut(dish) && dish.stock <= 5) parts.push(`Only ${dish.stock} left`)
  return parts.join(' · ')
}

// ── Small pieces ─────────────────────────────────────────────────────────

// Veg / Non-Veg / Egg symbol, like the squares used on Swiggy and Zomato.
function FoodMark({ type }: { type: FoodType }) {
  const ring = type === 'Veg' ? 'border-green-600' : type === 'Egg' ? 'border-amber-500' : 'border-red-600'
  const dot = type === 'Veg' ? 'bg-green-600' : type === 'Egg' ? 'bg-amber-500' : 'bg-red-600'
  return (
    <span
      title={type}
      className={`mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-2 bg-white ${ring}`}
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} />
    </span>
  )
}

function DishImage({ dish }: { dish: Dish }) {
  if (dish.imageUrl) {
    return <img src={dish.imageUrl} alt={dish.name} className="h-full w-full object-cover" />
  }
  return (
    <div
      className="flex h-full w-full items-center justify-center text-4xl font-black text-charcoal-900/20"
      style={{ fontFamily: FONT_DISPLAY }}
    >
      {dish.name.charAt(0)}
    </div>
  )
}

function AddControl({
  dish,
  quantity,
  onUpdate,
}: {
  dish: Dish
  quantity: number
  onUpdate: (dishId: string, quantity: number) => void
}) {
  if (isSoldOut(dish)) {
    return (
      <div className="w-full rounded-lg bg-charcoal-900/5 py-2 text-center text-[13px] font-bold text-charcoal-900/45">
        Sold out
      </div>
    )
  }

  if (quantity === 0) {
    return (
      <button
        type="button"
        onClick={() => onUpdate(dish.id, 1)}
        className="w-full rounded-lg border-2 border-chili-500 bg-white py-2 text-[14px] font-extrabold uppercase tracking-wide text-chili-600 shadow-sm transition hover:bg-chili-500 hover:text-white active:scale-[0.98]"
      >
        Add
      </button>
    )
  }

  const atLimit = quantity >= dish.stock
  return (
    <div className="flex w-full items-center justify-between rounded-lg bg-chili-500 p-1 text-white shadow-sm">
      <button
        type="button"
        aria-label={`Remove one ${dish.name}`}
        onClick={() => onUpdate(dish.id, quantity - 1)}
        className="flex h-8 w-8 items-center justify-center rounded-md transition hover:bg-white/20"
      >
        {quantity === 1 ? <Trash2 className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
      </button>
      <span className="font-body text-[15px] font-extrabold">{quantity}</span>
      <button
        type="button"
        aria-label={`Add one ${dish.name}`}
        disabled={atLimit}
        onClick={() => onUpdate(dish.id, quantity + 1)}
        className="flex h-8 w-8 items-center justify-center rounded-md transition hover:bg-white/20 disabled:opacity-40"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  )
}

function AlsoIn({ labels }: { labels: string[] }) {
  if (labels.length === 0) return null
  return <p className="pl-6 font-body text-[12px] font-bold text-chili-600">Also in {labels.join(' · ')}</p>
}

// ── List view: image on the right, full name wraps onto as many lines as needed

function DishRow({
  dish,
  quantity,
  onUpdate,
  alsoIn,
}: {
  dish: Dish
  quantity: number
  onUpdate: (dishId: string, quantity: number) => void
  alsoIn: string[]
}) {
  return (
    <article className="flex gap-4 py-5">
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <FoodMark type={dish.foodType} />
          <h4 className="min-w-0 flex-1 break-words text-[18px] font-extrabold leading-snug text-charcoal-900">
            {dish.name}
          </h4>
        </div>
        <p className="mt-1.5 pl-6 text-[16px] font-extrabold text-charcoal-900">₹{dish.price}</p>
        <p className="mt-1 pl-6 font-body text-[12px] font-semibold text-charcoal-900/60">{dishDetails(dish)}</p>
        <div className="mt-1">
          <AlsoIn labels={alsoIn} />
        </div>
        {dish.description && (
          <p className="mt-2 pl-6 text-[14px] leading-relaxed text-charcoal-900/70">{dish.description}</p>
        )}
      </div>

      <div className="flex w-32 shrink-0 flex-col gap-2 sm:w-36">
        <div className="relative h-28 w-full overflow-hidden rounded-xl bg-cream-100 shadow-sm sm:h-32">
          <DishImage dish={dish} />
        </div>
        <AddControl dish={dish} quantity={quantity} onUpdate={onUpdate} />
      </div>
    </article>
  )
}

// ── Book view: printed-menu style card with the full name ────────────────

function BookCard({
  dish,
  quantity,
  onUpdate,
  alsoIn,
}: {
  dish: Dish
  quantity: number
  onUpdate: (dishId: string, quantity: number) => void
  alsoIn: string[]
}) {
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-charcoal-900/10 transition hover:shadow-md">
      <div className="relative aspect-[4/3] bg-cream-100">
        <DishImage dish={dish} />
        {isSoldOut(dish) && (
          <span className="absolute inset-0 flex items-center justify-center bg-charcoal-900/60 font-body text-[12px] font-extrabold uppercase tracking-widest text-white">
            Sold out
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start gap-2">
          <FoodMark type={dish.foodType} />
          <h4
            className="min-w-0 flex-1 break-words text-[18px] font-bold leading-snug text-charcoal-900"
            style={{ fontFamily: FONT_DISPLAY }}
          >
            {dish.name}
          </h4>
          <span className="shrink-0 text-[18px] font-black text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
            ₹{dish.price}
          </span>
        </div>
        <p className="pl-6 font-body text-[12px] font-semibold text-charcoal-900/60">{dishDetails(dish)}</p>
        <AlsoIn labels={alsoIn} />
        {dish.description && (
          <p className="pl-6 text-[13.5px] italic leading-relaxed text-charcoal-900/70">{dish.description}</p>
        )}
        <div className="mt-auto pt-2">
          <AddControl dish={dish} quantity={quantity} onUpdate={onUpdate} />
        </div>
      </div>
    </article>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────

export default function KitchenMenu({
  kitchen,
  dishes,
  quantities,
  onUpdateQuantity,
  onBack,
  itemCount,
  subtotal,
  onCheckout,
}: KitchenMenuProps) {
  const [view, setView] = useState<ViewMode>('list')
  const [foodFilter, setFoodFilter] = useState<FoodFilter>('All')
  const [categoryKey, setCategoryKey] = useState<string>('all')

  const kitchenName = kitchen.kitchenName?.trim() || kitchen.name
  const cuisines = (kitchen.cuisines ?? []).filter(Boolean)

  const allCategories = useMemo(() => buildCategories(dishes), [dishes])

  // Chip counts: food-type counts respect the chosen category, and category
  // counts respect the chosen food type.
  const foodCounts = useMemo(() => {
    const inCategory = dishes.filter((d) => categoryKey === 'all' || dishHasCategory(d, categoryKey))
    const counts: Record<string, number> = { All: inCategory.length, Veg: 0, 'Non-Veg': 0, Egg: 0 }
    inCategory.forEach((d) => {
      counts[d.foodType] = (counts[d.foodType] ?? 0) + 1
    })
    return counts
  }, [dishes, categoryKey])

  const categoryCounts = useMemo(() => {
    const inFood = dishes.filter((d) => foodFilter === 'All' || d.foodType === foodFilter)
    const counts: Record<string, number> = { all: inFood.length }
    allCategories.forEach((c) => {
      counts[c.key] = inFood.filter((d) => dishHasCategory(d, c.key)).length
    })
    return counts
  }, [dishes, foodFilter, allCategories])

  // Dishes that match the food-type filter.
  const foodFilteredDishes = useMemo(
    () => dishes.filter((d) => foodFilter === 'All' || d.foodType === foodFilter),
    [dishes, foodFilter],
  )

  // Each dish is placed in exactly ONE section (its primary category), so it
  // never repeats. When a category tab is picked, that single section shows
  // every dish tagged with the category.
  const sections = useMemo(() => {
    if (categoryKey !== 'all') {
      const cat = allCategories.find((c) => c.key === categoryKey)
      const list = foodFilteredDishes.filter((d) => dishHasCategory(d, categoryKey))
      if (!cat || list.length === 0) return []
      return [
        {
          key: cat.key,
          label: cat.label,
          dishes: list.sort((a, b) => a.name.localeCompare(b.name)),
        },
      ]
    }

    const byPrimary = new Map<string, Dish[]>()
    for (const dish of foodFilteredDishes) {
      const key = primaryKeyOf(dish)
      byPrimary.set(key, [...(byPrimary.get(key) ?? []), dish])
    }

    return allCategories
      .map((cat) => ({
        key: cat.key,
        label: cat.label,
        dishes: (byPrimary.get(cat.key) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .filter((s) => s.dishes.length > 0)
  }, [allCategories, categoryKey, foodFilteredDishes])

  // Other categories a dish belongs to, excluding the section it's shown in.
  function alsoInFor(dish: Dish, sectionKey: string): string[] {
    return categoriesOfDish(dish)
      .filter((c) => c.key !== sectionKey)
      .map((c) => c.label)
  }

  function clearFilters() {
    setFoodFilter('All')
    setCategoryKey('all')
  }

  const filtersActive = foodFilter !== 'All' || categoryKey !== 'all'

  return (
    <div className="min-h-screen bg-cream-50 pb-32">
      <div className="mx-auto grid max-w-7xl items-start gap-10 px-6 py-10 sm:px-10 lg:grid-cols-[340px_1fr] lg:px-12">
        {/* ── LEFT: kitchen identity ── */}
        <aside className="lg:sticky lg:top-10">
          <button
            type="button"
            onClick={onBack}
            className="mb-6 inline-flex items-center gap-2 rounded-full border-2 border-charcoal-900/15 bg-white px-4 py-2 font-body text-[14px] font-bold text-charcoal-900 shadow-sm transition hover:border-chili-500/50 hover:text-chili-600"
          >
            <ArrowLeft className="h-4 w-4" /> Back to kitchens
          </button>

          <div className="overflow-hidden rounded-3xl bg-charcoal-900 text-white shadow-xl">
            <div className="relative aspect-[4/3] overflow-hidden">
              <img
                src={kitchen.photoUrl || KITCHEN_PLACEHOLDER_IMAGE}
                alt={kitchenName}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-charcoal-900 via-charcoal-900/20 to-transparent" />
            </div>

            <div className="relative -mt-14 p-6 pt-0">
              <p className="font-body text-[12px] font-extrabold uppercase tracking-[0.25em] text-gold-400">
                Home kitchen
              </p>
              <h1
                className="mt-2 break-words text-[40px] font-black leading-[1.05] tracking-tight"
                style={{ fontFamily: FONT_DISPLAY }}
              >
                {kitchenName}
              </h1>

              {cuisines.length > 0 && (
                <p className="mt-3 text-[14px] font-semibold leading-relaxed text-white/75">{cuisines.join(' · ')}</p>
              )}

              <div className="mt-5 space-y-2.5 border-t border-white/10 pt-5 text-[14px] font-semibold text-white/85">
                <p className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
                  {kitchen.kitchenLocation || 'Location not added yet'}
                </p>
                {kitchen.rating != null && (
                  <p className="flex items-center gap-2.5">
                    <Star className="h-4 w-4 shrink-0 fill-gold-400 text-gold-400" />
                    Rated {kitchen.rating.toFixed(1)}
                    {kitchen.reviewCount ? ` · ${kitchen.reviewCount}+ reviews` : ''}
                  </p>
                )}
                {kitchen.budgetForTwo != null && (
                  <p className="flex items-center gap-2.5">
                    <Wallet className="h-4 w-4 shrink-0 text-gold-400" />
                    About ₹{kitchen.budgetForTwo} for two
                  </p>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* ── RIGHT: the menu ── */}
        <main className="min-w-0 rounded-[2rem] bg-white p-5 shadow-[0_20px_60px_-30px_rgba(154,52,18,0.25)] ring-1 ring-charcoal-900/10 sm:p-8">
          {/* Header */}
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-body text-[12px] font-extrabold uppercase tracking-[0.3em] text-chili-600">Full menu</p>
              <h2
                className="mt-1 text-6xl font-black leading-none tracking-tight text-charcoal-900 sm:text-7xl"
                style={{ fontFamily: FONT_DISPLAY }}
              >
                MENU
              </h2>
              <p className="mt-3 font-body text-[15px] font-semibold text-charcoal-900/70">
                {dishes.length} {dishes.length === 1 ? 'dish' : 'dishes'} · {allCategories.length}{' '}
                {allCategories.length === 1 ? 'category' : 'categories'}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Menu layout"
              className="flex rounded-full border-2 border-charcoal-900/15 bg-white p-1 shadow-sm"
            >
              {VIEW_OPTIONS.map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={view === key}
                  onClick={() => setView(key)}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 font-body text-[13px] font-bold transition ${
                    view === key ? 'bg-charcoal-900 text-white' : 'text-charcoal-900/70 hover:text-charcoal-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
          </header>

          {/* Veg / Non-Veg / Egg filter */}
          <div className="mt-8">
            <p className="mb-2 font-body text-[12px] font-extrabold uppercase tracking-wider text-charcoal-900/70">
              Food type
            </p>
            <div className="flex flex-wrap gap-2">
              {FOOD_FILTERS.map((f) => {
                const active = foodFilter === f.key
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFoodFilter(f.key)}
                    className={`flex items-center gap-2 rounded-full border-2 px-4 py-2 font-body text-[14px] font-extrabold transition ${
                      active
                        ? 'border-charcoal-900 bg-charcoal-900 text-white'
                        : 'border-charcoal-900/15 bg-white text-charcoal-900 hover:border-charcoal-900/40'
                    }`}
                  >
                    {f.key !== 'All' && <FoodMark type={f.key as FoodType} />}
                    {f.label}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                        active ? 'bg-white/20' : 'bg-charcoal-900/10'
                      }`}
                    >
                      {foodCounts[f.key] ?? 0}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Category tabs, sticky while scrolling */}
          {allCategories.length > 0 && (
            <div className="sticky top-0 z-20 -mx-5 mt-6 border-b-2 border-charcoal-900/10 bg-white/95 px-5 backdrop-blur-md sm:-mx-8 sm:px-8">
              <div className="no-scrollbar flex gap-2 overflow-x-auto py-3">
                <button
                  type="button"
                  onClick={() => setCategoryKey('all')}
                  className={`shrink-0 rounded-full px-4 py-2 font-body text-[14px] font-extrabold transition ${
                    categoryKey === 'all'
                      ? 'bg-chili-500 text-white'
                      : 'bg-cream-100 text-charcoal-900 hover:bg-chili-100'
                  }`}
                >
                  All <span className="opacity-70">{categoryCounts.all ?? 0}</span>
                </button>
                {allCategories.map((cat) => {
                  const count = categoryCounts[cat.key] ?? 0
                  if (count === 0) return null
                  const active = categoryKey === cat.key
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setCategoryKey(cat.key)}
                      className={`shrink-0 rounded-full px-4 py-2 font-body text-[14px] font-extrabold transition ${
                        active ? 'bg-chili-500 text-white' : 'bg-cream-100 text-charcoal-900 hover:bg-chili-100'
                      }`}
                    >
                      {cat.label} <span className="opacity-70">{count}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Sections */}
          {dishes.length === 0 ? (
            <div className="mt-10 flex flex-col items-center rounded-2xl border-2 border-dashed border-charcoal-900/20 bg-cream-100/60 py-16 text-center">
              <UtensilsCrossed className="h-8 w-8 text-charcoal-900/30" />
              <p className="mt-3 font-body text-[16px] font-bold text-charcoal-900/70">
                This kitchen hasn't added any dishes yet.
              </p>
            </div>
          ) : sections.length === 0 ? (
            <div className="mt-10 flex flex-col items-center rounded-2xl border-2 border-dashed border-charcoal-900/20 bg-white py-14 text-center">
              <p className="font-body text-[16px] font-bold text-charcoal-900">No dishes match these filters.</p>
              {filtersActive && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 rounded-full bg-charcoal-900 px-5 py-2 font-body text-[14px] font-bold text-white"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            sections.map((section) => (
              <section key={section.key} id={sectionDomId(section.key)} className="scroll-mt-28 pt-8">
                <div className="mb-2 flex items-end justify-between gap-4 border-b-2 border-charcoal-900 pb-2">
                  <h3 className="font-body text-[24px] font-black tracking-tight text-charcoal-900 sm:text-[28px]">
                    {section.label}
                  </h3>
                  <span className="mb-1 font-body text-[13px] font-extrabold text-chili-600">
                    {section.dishes.length} {section.dishes.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                {view === 'list' ? (
                  <div className="divide-y-2 divide-charcoal-900/8">
                    {section.dishes.map((dish) => (
                      <DishRow
                        key={dish.id}
                        dish={dish}
                        quantity={quantities[dish.id] ?? 0}
                        onUpdate={onUpdateQuantity}
                        alsoIn={alsoInFor(dish, section.key)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid gap-4 pt-4 sm:grid-cols-2 xl:grid-cols-3">
                    {section.dishes.map((dish) => (
                      <BookCard
                        key={dish.id}
                        dish={dish}
                        quantity={quantities[dish.id] ?? 0}
                        onUpdate={onUpdateQuantity}
                        alsoIn={alsoInFor(dish, section.key)}
                      />
                    ))}
                  </div>
                )}
              </section>
            ))
          )}
        </main>
      </div>

      {itemCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-charcoal-900/10 bg-white/95 px-6 py-4 backdrop-blur-md sm:px-10 lg:px-16">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
            <p className="font-body text-[14px] font-semibold text-charcoal-900/70">
              {itemCount} {itemCount === 1 ? 'item' : 'items'} ·{' '}
              <span className="font-extrabold text-charcoal-900">₹{subtotal}</span>
            </p>
            <button
              type="button"
              onClick={onCheckout}
              className="rounded-xl bg-chili-500 px-6 py-3 font-body text-[15px] font-bold text-white shadow-lg shadow-chili-500/25 transition hover:bg-chili-600"
            >
              View cart & checkout
            </button>
          </div>
        </div>
      )}
    </div>
  )
}