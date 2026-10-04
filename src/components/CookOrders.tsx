import { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, Clock, MapPin, MessageSquare, ChevronRight, Loader2, PackageCheck, Navigation, Bike, Phone } from 'lucide-react'
import SteamMark from './SteamMark'
import {
  subscribeToCookOrders,
  updateOrderStatus,
  nextStatus,
  isActiveStatus,
  ensureOrderFulfillmentMode,
  notifyNearbyDeliveryPartners,
  ORDER_STATUS_LABELS,
  type Order,
  type OrderStatus,
} from '../lib/orderService'
import { fetchDishesByCook, type Dish } from '../lib/dishService'
import type { UserProfile } from '../types'

interface CookOrdersProps {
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

// What the single "advance" button should say for the order's *current*
// status — i.e. the action that moves it to nextStatus(current). 'preparing'
// isn't listed here since its label depends on the order's fulfillmentMode
// (see getActionLabel below) — everything else is fixed regardless of mode.
// Note: out_for_delivery has no entry here on purpose. Once an order is out
// for delivery, marking it "completed" is the delivery partner's action (see
// DeliveryOrders.tsx's own "Mark delivered" button, tied to their acceptance
// of the delivery) — the cook has nothing left to advance at that point,
// just the status strip below (waiting for a partner / handed off to one).
const ACTION_LABELS: Partial<Record<OrderStatus, string>> = {
  pending: 'Accept order',
  accepted: 'Start preparing',
  ready_for_pickup: 'Mark picked up',
}

function getActionLabel(order: Order): string | undefined {
  if (order.status === 'preparing') {
    return order.fulfillmentMode === 'self_pickup' ? 'Ready for pickup' : 'Mark out for delivery'
  }
  return ACTION_LABELS[order.status]
}

export default function CookOrders({ profile, onBack }: CookOrdersProps) {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Dish names/prices aren't stored on the order line itself (see
  // orderService.ts) — only dishId + quantity — so line items are resolved
  // against the cook's own menu for display.
  const [dishesById, setDishesById] = useState<Record<string, Dish>>({})
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [filter, setFilter] = useState<'active' | 'all'>('active')
  // Shown inline on an order's card if notifying nearby delivery partners
  // fails (e.g. none registered yet) — advancing to out_for_delivery is
  // held back in that case, same as the old assignDeliveryPartner behavior.
  const [advanceErrors, setAdvanceErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    setLoading(true)
    const unsubscribe = subscribeToCookOrders(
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

  useEffect(() => {
    let cancelled = false
    fetchDishesByCook(profile.uid)
      .then((dishes) => {
        if (cancelled) return
        setDishesById(Object.fromEntries(dishes.map((d) => [d.id, d])))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [profile.uid])

  const visibleOrders = useMemo(
    () => (filter === 'active' ? orders.filter((o) => isActiveStatus(o.status)) : orders),
    [orders, filter],
  )

  // Backfill distance + fulfillment mode for any active order that doesn't
  // have it yet — as soon as it's knowable (both parties' coordinates on
  // file), rather than waiting until the cook taps "preparing" to advance.
  // ensureOrderFulfillmentMode is a no-op once the order already has both
  // fields, so this is safe to re-run every time the order list changes.
  useEffect(() => {
    orders.forEach((order) => {
      if (isActiveStatus(order.status) && order.fulfillmentMode == null) {
        ensureOrderFulfillmentMode(order).catch(() => {})
      }
    })
  }, [orders])

  async function handleAdvance(order: Order) {
    const next = nextStatus(order.status, order.fulfillmentMode)
    if (!next) return
    setUpdatingId(order.id)
    setAdvanceErrors((prev) => {
      const { [order.id]: _drop, ...rest } = prev
      return rest
    })
    try {
      // Offer the delivery out to nearby partners right before the order
      // actually goes out — never for self-pickup orders (next would be
      // 'ready_for_pickup', not 'out_for_delivery', so this branch is
      // simply skipped for them). Nobody is assigned yet: deliveryPartnerId
      // stays null until a partner accepts the offer (see DeliveryOrders.tsx
      // on the delivery side), so if this fails (e.g. no delivery partners
      // registered at all) the order is held back rather than going out
      // for delivery with no way to ever get picked up.
      if (next === 'out_for_delivery' && !order.deliveryPartnerId) {
        await notifyNearbyDeliveryPartners(order)
      }
      await updateOrderStatus(order.id, next)
      // No local setOrders call needed — the live listener above will pick
      // up the change and re-render with the confirmed new status.
    } catch (err) {
      setAdvanceErrors((prev) => ({
        ...prev,
        [order.id]: err instanceof Error ? err.message : 'Could not notify delivery partners. Please try again.',
      }))
    } finally {
      setUpdatingId(null)
    }
  }

  async function handleDecline(order: Order) {
    setUpdatingId(order.id)
    try {
      await updateOrderStatus(order.id, 'cancelled')
    } catch {
      // Same as above — safe to just retry.
    } finally {
      setUpdatingId(null)
    }
  }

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
            <span className="font-display text-xl font-medium text-charcoal-900">Orders</span>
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
                ? 'No active orders right now — new orders will show up here.'
                : "No orders yet — they'll appear here as customers check out."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <AnimatePresence initial={false}>
              {visibleOrders.map((order, i) => {
                const action = nextStatus(order.status, order.fulfillmentMode)
                const actionLabel = getActionLabel(order)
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
                          {order.customerName || 'Customer'} · {formatCurrency(order.total)}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-charcoal-900/40">
                          <Clock className="h-3 w-3" />
                          {formatTime(order.createdAt?.seconds)} ·{' '}
                          {order.paymentMethod === 'cod' ? 'Cash on delivery' : 'Paid online'}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest ${STATUS_STYLES[order.status]}`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </div>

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

                    <div className="mt-3 flex items-start gap-1.5 font-body text-[12.5px] text-charcoal-900/60">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-charcoal-900/30" />
                      {order.deliveryAddress}
                    </div>
                    {order.instructions && (
                      <div className="mt-1.5 flex items-start gap-1.5 font-body text-[12.5px] text-charcoal-900/60">
                        <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-charcoal-900/30" />
                        {order.instructions}
                      </div>
                    )}

                    {order.distanceKm != null && (
                      <div className="mt-1.5 flex items-center gap-1.5 font-body text-[12.5px] text-charcoal-900/60">
                        <Navigation className="h-3.5 w-3.5 shrink-0 text-charcoal-900/30" />
                        {order.distanceKm.toFixed(1)} km away ·{' '}
                        {order.fulfillmentMode === 'self_pickup' ? 'Customer self-pickup, no delivery partner needed' : 'Delivery'}
                      </div>
                    )}

                    {order.deliveryPartnerName ? (
                      <div className="mt-3 flex items-center gap-2 rounded-xl border border-blue-500/15 bg-blue-500/5 px-3 py-2.5">
                        <Bike className="h-4 w-4 shrink-0 text-blue-600" />
                        <div className="min-w-0">
                          <p className="font-mono text-[10px] uppercase tracking-wide text-blue-600/70">
                            Order given to delivery partner
                          </p>
                          <p className="font-body text-[12.5px] font-semibold text-blue-700">{order.deliveryPartnerName}</p>
                          {order.deliveryPartnerPhone && (
                            <p className="flex items-center gap-1 font-mono text-[11px] text-blue-600/80">
                              <Phone className="h-3 w-3" />
                              {order.deliveryPartnerPhone}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : order.status === 'out_for_delivery' ? (
                      <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-gold-500/30 bg-gold-50/40 px-3 py-2.5">
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-gold-600" />
                        <p className="font-body text-[12.5px] text-charcoal-900/60">Waiting for a nearby delivery partner to accept…</p>
                      </div>
                    ) : null}

                    {advanceErrors[order.id] && (
                      <p className="mt-3 font-body text-[12.5px] text-chili-600">{advanceErrors[order.id]}</p>
                    )}

                    {isActiveStatus(order.status) && (
                      <div className="mt-4 flex items-center gap-2">
                        {action && actionLabel && (
                          <button
                            onClick={() => handleAdvance(order)}
                            disabled={updatingId === order.id}
                            className="flex items-center gap-1.5 rounded-full bg-chili-500 px-4 py-2 font-body text-[13px] font-semibold text-white shadow-sm transition hover:bg-chili-600 disabled:opacity-50"
                          >
                            {updatingId === order.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            {actionLabel}
                          </button>
                        )}
                        {order.status === 'pending' && (
                          <button
                            onClick={() => handleDecline(order)}
                            disabled={updatingId === order.id}
                            className="rounded-full border border-charcoal-900/10 px-4 py-2 font-body text-[13px] font-medium text-charcoal-900/60 transition hover:border-chili-500/30 hover:text-chili-600 disabled:opacity-50"
                          >
                            Decline
                          </button>
                        )}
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
