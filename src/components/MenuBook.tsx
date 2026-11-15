import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Minus, Plus, Trash2 } from 'lucide-react'
import type { Dish } from '../lib/dishService'

const FONT_DISPLAY = "'Fraunces', Georgia, serif"
const DISHES_PER_PAGE = 2

export function DishPlaceholder({ name }: { name: string }) {
  return (
    <div
      className="flex h-full w-full items-center justify-center text-4xl font-bold text-charcoal-900/20"
      style={{ fontFamily: FONT_DISPLAY }}
    >
      {name[0]}
    </div>
  )
}

// Shared add / quantity control, used by both the card grid and the book.
export function DishAddControl({
  dish,
  quantity,
  onUpdateQuantity,
}: {
  dish: Dish
  quantity: number
  onUpdateQuantity: (dishId: string, quantity: number) => void
}) {
  if (!dish.isAvailable) {
    return (
      <button
        disabled
        className="w-full rounded-xl bg-charcoal-900/10 py-2.5 text-[13px] font-semibold text-charcoal-900/40"
      >
        Unavailable
      </button>
    )
  }

  if (quantity === 0) {
    return (
      <button
        onClick={() => onUpdateQuantity(dish.id, 1)}
        className="w-full rounded-xl bg-chili-500 py-2.5 text-[13px] font-semibold text-white transition hover:bg-chili-600"
      >
        + Add
      </button>
    )
  }

  return (
    <div className="flex items-center justify-between rounded-xl border border-chili-500/30 bg-chili-50 px-2 py-1.5">
      <button
        onClick={() => onUpdateQuantity(dish.id, quantity - 1)}
        aria-label="Remove one"
        className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-chili-600"
      >
        {quantity === 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
      </button>
      <span className="font-mono text-sm font-bold text-charcoal-900">{quantity}</span>
      <button
        onClick={() => onUpdateQuantity(dish.id, quantity + 1)}
        disabled={quantity >= dish.stock}
        aria-label="Add one"
        className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-chili-600 disabled:opacity-40"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

function BookEntry({
  dish,
  quantity,
  onUpdateQuantity,
}: {
  dish: Dish
  quantity: number
  onUpdateQuantity: (dishId: string, quantity: number) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/3] overflow-hidden rounded-lg bg-cream-100">
        {dish.imageUrl ? (
          <img src={dish.imageUrl} alt={dish.name} className="h-full w-full object-cover" />
        ) : (
          <DishPlaceholder name={dish.name} />
        )}
      </div>

      {/* Name · dotted leader · price, like a printed menu */}
      <div className="flex items-baseline gap-2">
        <h3 className="shrink-0 text-xl font-bold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
          {dish.name}
        </h3>
        <span className="min-w-6 flex-1 translate-y-[-4px] border-b-2 border-dotted border-charcoal-900/25" />
        <span className="shrink-0 text-lg font-bold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
          ₹{dish.price}
        </span>
      </div>

      <p className="font-mono text-[10.5px] uppercase tracking-widest text-charcoal-900/50">
        {dish.category ? `${dish.category} · ` : ''}
        {dish.quantity} {dish.quantityUnit} · {dish.foodType}
      </p>

      {dish.description && (
        <p className="text-[13.5px] italic leading-relaxed text-charcoal-900/70">{dish.description}</p>
      )}

      <p className="text-[12px] text-charcoal-900/50">
        {dish.preparationTime ? `Ready in ${dish.preparationTime} · ` : ''}
        {dish.stock} left
      </p>

      <div className="mt-auto pt-1">
        <DishAddControl dish={dish} quantity={quantity} onUpdateQuantity={onUpdateQuantity} />
      </div>
    </div>
  )
}

export default function MenuBook({
  kitchenName,
  dishes,
  quantities,
  onUpdateQuantity,
}: {
  kitchenName: string
  dishes: Dish[]
  quantities: Record<string, number>
  onUpdateQuantity: (dishId: string, quantity: number) => void
}) {
  const [page, setPage] = useState(0)
  const [direction, setDirection] = useState(1)

  const spreads: Dish[][] = []
  for (let i = 0; i < dishes.length; i += DISHES_PER_PAGE) {
    spreads.push(dishes.slice(i, i + DISHES_PER_PAGE))
  }
  const total = spreads.length
  if (total === 0) return null

  const safePage = Math.min(page, total - 1)

  function go(delta: number) {
    const next = safePage + delta
    if (next < 0 || next >= total) return
    setDirection(delta)
    setPage(next)
  }

  return (
    <div className="rounded-3xl bg-[#f7efe1] p-4 shadow-xl ring-1 ring-charcoal-900/10 sm:p-8">
      <div className="mb-6 text-center">
        <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-charcoal-900/50">Menu</p>
        <h2 className="mt-1 text-3xl font-bold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
          {kitchenName}
        </h2>
      </div>

      <div className="relative overflow-hidden" style={{ perspective: 1400 }}>
        <AnimatePresence mode="wait">
          <motion.div
            key={safePage}
            initial={{ opacity: 0, rotateY: direction > 0 ? -20 : 20 }}
            animate={{ opacity: 1, rotateY: 0 }}
            exit={{ opacity: 0, rotateY: direction > 0 ? 20 : -20 }}
            transition={{ duration: 0.35 }}
            style={{ transformOrigin: direction > 0 ? 'left center' : 'right center' }}
            className="grid gap-8 rounded-2xl bg-white p-5 shadow-inner sm:grid-cols-2 sm:p-8"
          >
            {spreads[safePage].map((dish) => (
              <BookEntry
                key={dish.id}
                dish={dish}
                quantity={quantities[dish.id] ?? 0}
                onUpdateQuantity={onUpdateQuantity}
              />
            ))}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <button
          onClick={() => go(-1)}
          disabled={safePage === 0}
          className="flex items-center gap-1.5 rounded-full border border-charcoal-900/15 bg-white px-4 py-2 text-[13px] font-semibold text-charcoal-900 transition hover:border-chili-300 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" /> Previous
        </button>
        <span className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
          Page {safePage + 1} of {total}
        </span>
        <button
          onClick={() => go(1)}
          disabled={safePage === total - 1}
          className="flex items-center gap-1.5 rounded-full border border-charcoal-900/15 bg-white px-4 py-2 text-[13px] font-semibold text-charcoal-900 transition hover:border-chili-300 disabled:opacity-40"
        >
          Next <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}