import { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, Clock, MapPin, MessageSquare, Loader2, PackageCheck, Wallet, Smartphone, Store, KeyRound } from 'lucide-react'
import SteamMark from './SteamMark'
import {
  subscribeToCustomerOrders,
  isActiveStatus,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_FLOW,
  SELF_PICKUP_STATUS_FLOW,
  isSelfPickupOrder,
  type Order,
  type OrderStatus,
} from '../lib/orderService'
import { fetchDishesByCook, type Dish } from '../lib/dishService'
import type { UserProfile } from '../types'

interface CustomerOrdersProps {
  profile: UserProfile
  onBack: () => void
}

function formatCurrency(n: number): string {
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function formatTime(seconds: number | undefined): string {
  if (!seconds) return 'Just now'
  return new Date(seconds * 1000).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: 'bg-chili-500/10 text-chili-600 border-chili-500/30',
  accepted: 'bg-gold-400/10 text-gold-600 border-gold-400/30',
  preparing: 'bg-gold-500/10 text-gold-600 border-gold-500/30',
  out_for_delivery: 'bg-blue-500/10 text-blue-600 border-blue-500/30',
  ready_for_pickup: 'bg-purple-500/10 text-purple-600 border-purple-500/30',
  completed: 'bg-green-600/10 text-green-700 border-green-600/30',
  cancelled: 'bg-charcoal-900/5 text-charcoal-900/50 border-charcoal-900/10',
}

// Short, customer-facing framing of where the order is right now — distinct
// from ORDER_STATUS_LABELS (which is the badge text) because a badge reads
// fine as "Preparing" but a status line reads better as "being prepared".
const STATUS_BLURB: Record<OrderStatus, string> = {
  pending: 'Waiting for the kitchen to accept your order',
  accepted: 'The kitchen has accepted your order',
  preparing: 'Your food is being prepared',
  out_for_delivery: 'Your order is on its way',
  ready_for_pickup: 'Your order is ready — collect it from the kitchen',
  completed: 'Delivered',
  cancelled: 'This order was cancelled',
}

// Self-pickup orders read differently: nothing is "on its way", and the end
// state is "Picked up", not "Delivered".
const PICKUP_BLURB: Partial<Record<OrderStatus, string>> = {
  preparing: "Your food is being prepared — you'll collect it from the kitchen",
  ready_for_pickup: 'Your order is ready — collect it from the kitchen',
  completed: 'Picked up',
}

export default function CustomerOrders({ profile, onBack }: CustomerOrdersProps) {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Dish names/prices aren't stored on the order line itself (only dishId +
  // quantity — see orderService.ts), and unlike CookOrders.tsx a customer's
  // orders can span many different kitchens, so dishes are resolved by
  // fetching each distinct cook's menu the customer has ordered from and
  // merging them into one lookup table.
  const [dishesById, setDishesById] = useState<Record<string, Dish>>({})
  const [filter, setFilter] = useState<'active' | 'all'>('active')

  useEffect(() => {
    setLoading(true)
    const unsubscribe = subscribeToCustomerOrders(
      profile.uid,
      (next) => {
        setOrders(next)
        setLoading(false)
        setLoadError(null)
      },
      () => {
        setLoadError("Couldn't load your orders. Please try again shortly.")
        setLoading(false)
      },
    )
    return unsubscribe
  }, [profile.uid])

  const cookIds = useMemo(() => Array.from(new Set(orders.map((o) => o.cookId))), [orders])

  useEffect(() => {
    if (cookIds.length === 0) return
    let cancelled = false
    Promise.all(cookIds.map((id) => fetchDishesByCook(id).catch(() => [] as Dish[])))
      .then((results) => {
        if (cancelled) return
        const merged: Record<string, Dish> = {}
        results.flat().forEach((d) => {
          merged[d.id] = d
        })
        setDishesById(merged)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // cookIds is derived from `orders` each render — comparing its stringified
    // form keeps this from refetching every time orders re-renders with the
    // same set of kitchens (e.g. a status-only update from the listener).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookIds.join(',')])

  const visibleOrders = useMemo(
    () => (filter === 'active' ? orders.filter((o) => isActiveStatus(o.status)) : orders),
    [orders, filter],
  )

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
            <span className="font-display text-xl font-medium text-charcoal-900">My Orders</span>
          </div>
          <div className="flex rounded-full border border-charcoal-900/10 bg-white p-1">
            {(['active', 'all'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-full px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-widest transition ${
                  filter === f
                    ? 'bg-chili-500 text-white shadow-sm'
                    : 'text-charcoal-900/50 hover:text-charcoal-900'
                }`}
              >
                {f === 'active' ? 'Active' : 'All'}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-10 sm:px-10 lg:px-16">
        {loading ? (
          <div className="flex items-center justify-center py-24 text-charcoal-900/40">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-chili-500/20 bg-chili-500/5 p-6 text-center font-body text-[14px] text-chili-600">
            {loadError}
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="rounded-2xl border border-charcoal-900/8 bg-white p-10 text-center">
            <PackageCheck className="mx-auto h-8 w-8 text-charcoal-900/20" />
            <p className="mt-3 font-body text-[14px] text-charcoal-900/50">
              {filter === 'active'
                ? 'No active orders right now — orders you place will show up here.'
                : "No orders yet — they'll appear here once you place one."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <AnimatePresence initial={false}>
              {visibleOrders.map((order, i) => {
                const pickup = isSelfPickupOrder(order)
                // A pickup order should never show delivery wording, even if
                // its status was set to out_for_delivery.
                const status: OrderStatus = pickup && order.status === 'out_for_delivery' ? 'ready_for_pickup' : order.status
                const flow = pickup ? SELF_PICKUP_STATUS_FLOW : ORDER_STATUS_FLOW
                const flowIdx = flow.indexOf(status)
                const statusLabel = pickup && status === 'completed' ? 'Picked up' : ORDER_STATUS_LABELS[status]
                const blurb = (pickup ? PICKUP_BLURB[status] : undefined) ?? STATUS_BLURB[status]
                return (
                  <motion.div
                    key={order.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ delay: 0.03 * i, duration: 0.3 }}
                    className="rounded-2xl border border-charcoal-900/8 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-body text-[14px] font-semibold text-charcoal-900">
                          {formatCurrency(order.total)} · {order.cartLines.reduce((s, l) => s + l.quantity, 0)} items
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-charcoal-900/40">
                          <Clock className="h-3 w-3" />
                          {formatTime(order.createdAt?.seconds)} ·{' '}
                          <span className="inline-flex items-center gap-1">
                            {order.paymentMethod === 'cod' ? (
                              <Wallet className="h-3 w-3" />
                            ) : (
                              <Smartphone className="h-3 w-3" />
                            )}
                            {order.paymentMethod === 'cod' ? (pickup ? 'Pay at pickup' : 'Cash on delivery') : 'Paid online'}
                          </span>
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest ${STATUS_STYLES[status]}`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    {/* ── Status progress ── only meaningful for orders still
                        moving through the kitchen flow; a cancelled order
                        has no "next step" to visualize. */}
                    {status !== 'cancelled' && (
                      <div className="mt-3 border-t border-charcoal-900/8 pt-3">
                        <div className="flex items-center gap-1">
                          {flow.map((step, idx) => (
                            <div
                              key={step}
                              className={`h-1.5 flex-1 rounded-full ${
                                idx <= flowIdx ? 'bg-chili-500' : 'bg-charcoal-900/10'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="mt-2 font-body text-[12.5px] text-charcoal-900/60">
                          {blurb}
                        </p>
                      </div>
                    )}

                    {pickup && status === 'ready_for_pickup' && order.deliveryOtp && (
                      <div className="mt-3 rounded-xl border border-dashed border-purple-500/40 bg-purple-500/5 px-3.5 py-3 text-center">
                        <p className="flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-purple-700">
                          <KeyRound className="h-3.5 w-3.5" />
                          Your pickup code
                        </p>
                        <p className="mt-1 font-mono text-[26px] font-bold tracking-[0.4em] text-charcoal-900">{order.deliveryOtp}</p>
                        <p className="mt-1 font-body text-[11.5px] text-charcoal-900/50">Show this to the kitchen when you collect your order</p>
                      </div>
                    )}
                    {status === 'cancelled' && (
                      <p className="mt-3 border-t border-charcoal-900/8 pt-3 font-body text-[12.5px] text-charcoal-900/60">
                        {STATUS_BLURB.cancelled}
                      </p>
                    )}

                    <div className="mt-3 space-y-1 border-t border-charcoal-900/8 pt-3">
                      {order.cartLines.map((line, idx) => {
                        const dish = dishesById[line.dishId]
                        return (
                          <div
                            key={`${line.dishId}-${idx}`}
                            className="flex items-center justify-between font-body text-[13px] text-charcoal-900/80"
                          >
                            <span>
                              {line.quantity} × {dish?.name ?? 'Item'}
                            </span>
                            {dish && (
                              <span className="text-charcoal-900/50">{formatCurrency(dish.price * line.quantity)}</span>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {pickup ? (
                      <div className="mt-3 flex items-start gap-1.5 font-body text-[12.5px] font-medium text-purple-700">
                        <Store className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        Self pickup · collect from the kitchen
                      </div>
                    ) : (
                      <div className="mt-3 flex items-start gap-1.5 font-body text-[12.5px] text-charcoal-900/60">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-charcoal-900/30" />
                        {order.deliveryAddress}
                      </div>
                    )}
                    {order.instructions && (
                      <div className="mt-1.5 flex items-start gap-1.5 font-body text-[12.5px] text-charcoal-900/60">
                        <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-charcoal-900/30" />
                        {order.instructions}
                      </div>
                    )}
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>
        )}
      </main>
    </div>
  )
}
