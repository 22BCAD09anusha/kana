import { useState, useEffect, useMemo } from 'react'
import { Check, Clock, MapPin, PackageCheck, RotateCcw, Truck, X, Bike, Phone, KeyRound } from 'lucide-react'
import { ORDER_STATUS_LABELS, estimateEtaMinutes, haversineKm, type Order, type OrderStatus } from '../lib/orderService'
import { fetchDishesByCook, type Dish } from '../lib/dishService'
import { fetchUserProfile } from '../lib/authService'
import type { UserProfile } from '../types'
import type { CartLine } from './OrderingPage'
import DeliveryMap, { type MapPoint } from './DeliveryMap'

interface OrderHistoryPanelProps {
  orders: Order[]
  onReorder: (kitchen: UserProfile, lines: CartLine[]) => void
  // The customer's own profile — used for their savedLat/savedLng so the
  // tracking map can plot their delivery address alongside the kitchen and
  // the delivery partner's live position.
  profile: UserProfile
}

function formatCurrency(n: unknown): string {
  const amount = typeof n === 'number' && Number.isFinite(n) ? n : 0
  return `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function formatDateTime(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds)) return 'Recently'
  return new Date(seconds * 1000).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

const SAFE_STATUS_LABELS: Record<string, string> = {
  pending: 'Order placed',
  accepted: 'Accepted',
  preparing: 'Preparing',
  out_for_delivery: 'Out for delivery',
  ready_for_pickup: 'Ready for pickup',
  completed: 'Delivered',
  cancelled: 'Cancelled',
}

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-chili-500/10 text-chili-600 border-chili-500/20',
  accepted: 'bg-gold-400/15 text-gold-700 border-gold-500/20',
  preparing: 'bg-gold-500/15 text-gold-700 border-gold-500/20',
  out_for_delivery: 'bg-blue-500/10 text-blue-700 border-blue-500/20',
  ready_for_pickup: 'bg-purple-500/10 text-purple-700 border-purple-500/20',
  completed: 'bg-green-600/10 text-green-700 border-green-600/20',
  cancelled: 'bg-charcoal-900/5 text-charcoal-900/45 border-charcoal-900/10',
}

// Two parallel tracks — which one applies to a given order depends on its
// fulfillmentMode, decided server-side once distance is known (see
// determineFulfillmentMode in orderService.ts). Both are 5 steps long so
// the same STATUS_INDEX-based progress bar below works for either.
const DELIVERY_TRACK_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: 'pending', label: 'Order placed' },
  { status: 'accepted', label: 'Kitchen accepted' },
  { status: 'preparing', label: 'Preparing' },
  { status: 'out_for_delivery', label: 'Out for delivery' },
  { status: 'completed', label: 'Delivered' },
]

const SELF_PICKUP_TRACK_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: 'pending', label: 'Order placed' },
  { status: 'accepted', label: 'Kitchen accepted' },
  { status: 'preparing', label: 'Preparing' },
  { status: 'ready_for_pickup', label: 'Ready for pickup' },
  { status: 'completed', label: 'Picked up' },
]

const STATUS_INDEX: Partial<Record<OrderStatus, number>> = {
  pending: 0,
  accepted: 1,
  preparing: 2,
  out_for_delivery: 3,
  ready_for_pickup: 3,
  completed: 4,
}

function getCartLines(order: Order) {
  return Array.isArray(order.cartLines) ? order.cartLines : []
}

export default function OrderHistoryPanel({ orders, onReorder, profile }: OrderHistoryPanelProps) {
  const [dishesById, setDishesById] = useState<Record<string, Dish>>({})
  const [kitchensById, setKitchensById] = useState<Record<string, UserProfile>>({})
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null)

  const safeOrders = Array.isArray(orders) ? orders.filter(Boolean) : []

  const cookIds = useMemo(
    () => Array.from(new Set(safeOrders.map((o) => o?.cookId).filter((id): id is string => typeof id === 'string' && id.trim().length > 0))),
    [safeOrders],
  )

  useEffect(() => {
    if (cookIds.length === 0) {
      setDishesById({})
      setKitchensById({})
      setLoadingDetails(false)
      return
    }

    let cancelled = false
    setLoadingDetails(true)

    Promise.all([
      Promise.all(cookIds.map((id) => fetchDishesByCook(id).catch(() => [] as Dish[]))),
      Promise.all(cookIds.map((id) => fetchUserProfile(id).catch(() => null))),
    ])
      .then(([dishResults, kitchenResults]) => {
        if (cancelled) return

        const mergedDishes: Record<string, Dish> = {}
        dishResults.flat().forEach((dish) => {
          if (dish?.id) mergedDishes[dish.id] = dish
        })

        const mergedKitchens: Record<string, UserProfile> = {}
        kitchenResults.forEach((kitchen, index) => {
          if (kitchen) mergedKitchens[cookIds[index]] = kitchen
        })

        setDishesById(mergedDishes)
        setKitchensById(mergedKitchens)
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookIds.join(',')])

  function handleReorder(order: Order) {
    const kitchen = order?.cookId ? kitchensById[order.cookId] : undefined
    if (!kitchen) return

    const lines = getCartLines(order)
      .map((line) => {
        if (!line?.dishId) return null
        const dish = dishesById[line.dishId]
        const quantity = Number(line.quantity)
        return dish && quantity > 0 ? { dish, quantity } : null
      })
      .filter((line): line is CartLine => line !== null)

    if (lines.length > 0) onReorder(kitchen, lines)
  }

  if (safeOrders.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-charcoal-900/15 bg-white/70 px-4 py-8 text-center">
        <PackageCheck className="mx-auto h-7 w-7 text-charcoal-900/25" />
        <p className="mt-2 font-body text-[13px] font-semibold text-charcoal-900/65">No orders yet</p>
        <p className="mt-1 font-body text-[12px] text-charcoal-900/45">
          Your orders will appear here after you place one.
        </p>
      </div>
    )
  }

  return (
    <>
      {loadingDetails && (
        <p className="mb-3 font-body text-[11.5px] text-charcoal-900/45">Loading order details…</p>
      )}

      <div className="space-y-3">
        {safeOrders.map((order, orderIndex) => {
          const lines = getCartLines(order)
          const kitchen = order?.cookId ? kitchensById[order.cookId] : undefined
          const itemCount = lines.reduce((sum, line) => sum + (Number(line?.quantity) || 0), 0)
          const status = typeof order?.status === 'string' ? order.status : 'pending'
          const statusLabel = ORDER_STATUS_LABELS?.[status as OrderStatus] ?? SAFE_STATUS_LABELS[status] ?? 'Order placed'
          const canReorder = !!kitchen && lines.some((line) => line?.dishId && dishesById[line.dishId])
          const isActive = ['pending', 'accepted', 'preparing', 'out_for_delivery'].includes(status)
          const key = order?.id || `order-${orderIndex}`

          return (
            <div key={key} className="rounded-2xl border border-charcoal-900/10 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-chili-500" />
                    <p className="truncate font-body text-[14px] font-semibold text-charcoal-900">
                      {kitchen?.name ?? (loadingDetails ? 'Loading kitchen…' : 'Kitchen')}
                    </p>
                  </div>
                  <p className="mt-1 flex items-center gap-1 font-mono text-[10.5px] text-charcoal-900/45">
                    <Clock className="h-3 w-3" />
                    {formatDateTime(order?.createdAt?.seconds)}
                  </p>
                </div>

                <span className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[9px] font-bold uppercase tracking-wider ${STATUS_STYLES[status] ?? STATUS_STYLES.pending}`}>
                  {statusLabel}
                </span>
              </div>

              <div className="mt-3 space-y-1 border-t border-charcoal-900/8 pt-3">
                {lines.length > 0 ? (
                  lines.map((line, idx) => {
                    const dish = line?.dishId ? dishesById[line.dishId] : undefined
                    return (
                      <div key={`${line?.dishId ?? 'item'}-${idx}`} className="flex items-center justify-between gap-3">
                        <p className="min-w-0 truncate font-body text-[12.5px] text-charcoal-900/65">
                          {Number(line?.quantity) || 0} × {dish?.name ?? (loadingDetails ? 'Loading item…' : 'Item')}
                        </p>
                        {dish?.price != null && (
                          <span className="shrink-0 font-body text-[11.5px] text-charcoal-900/45">
                            {formatCurrency(Number(dish.price) * (Number(line?.quantity) || 0))}
                          </span>
                        )}
                      </div>
                    )
                  })
                ) : (
                  <p className="font-body text-[12px] text-charcoal-900/45">Item details unavailable for this older order.</p>
                )}
              </div>

              <div className="mt-3 flex items-end justify-between gap-3 border-t border-charcoal-900/8 pt-3">
                <div>
                  <p className="font-body text-[11px] text-charcoal-900/45">
                    {itemCount} item{itemCount === 1 ? '' : 's'} · {order?.paymentMethod === 'cod' ? 'Cash on delivery' : 'Paid online'}
                  </p>
                  <p className="mt-0.5 font-display text-[17px] font-semibold text-charcoal-900">{formatCurrency(order?.total)}</p>
                </div>

                <div className="flex shrink-0 gap-2">
                  {isActive && (
                    <button
                      type="button"
                      onClick={() => setTrackingOrder(order)}
                      className="flex items-center gap-1.5 rounded-full border border-charcoal-900/12 bg-cream-50 px-3 py-2 font-body text-[11.5px] font-semibold text-charcoal-900 transition hover:border-gold-500/40"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      Track
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleReorder(order)}
                    disabled={!canReorder}
                    title={canReorder ? undefined : 'Items from this order are no longer available'}
                    className="flex items-center gap-1.5 rounded-full bg-chili-500 px-3 py-2 font-body text-[11.5px] font-semibold text-white transition hover:bg-chili-600 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reorder
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {trackingOrder && (() => {
        const status = trackingOrder.status as OrderStatus
        const currentIndex = STATUS_INDEX[status] ?? 0
        const cancelled = status === 'cancelled'
        const kitchen = trackingOrder.cookId ? kitchensById[trackingOrder.cookId] : undefined
        const trackSteps = trackingOrder.fulfillmentMode === 'self_pickup' ? SELF_PICKUP_TRACK_STEPS : DELIVERY_TRACK_STEPS

        // ── Map points + ETA ──
        // kitchen/customer points come from stored profile coordinates —
        // static for the life of the order. The partner's point is live
        // (see updateLiveDeliveryLocation in orderService.ts, written from
        // DeliveryOrders.tsx) and only exists once they've shared a
        // position at least once.
        const kitchenPoint: MapPoint | null =
          kitchen?.kitchenLat != null && kitchen?.kitchenLng != null
            ? { lat: kitchen.kitchenLat, lng: kitchen.kitchenLng }
            : null
        const customerPoint: MapPoint | null =
          profile.savedLat != null && profile.savedLng != null
            ? { lat: profile.savedLat, lng: profile.savedLng }
            : null
        const partnerPoint: MapPoint | null =
          trackingOrder.deliveryPartnerLat != null && trackingOrder.deliveryPartnerLng != null
            ? { lat: trackingOrder.deliveryPartnerLat, lng: trackingOrder.deliveryPartnerLng }
            : null

        // Prefer the partner's actual live distance to the customer; fall
        // back to the kitchen→customer distance computed at order time
        // (see ensureOrderFulfillmentMode) if the partner hasn't shared a
        // live position yet. Either way this is a straight-line estimate,
        // not routed — see estimateEtaMinutes for the caveat.
        const etaDistanceKm =
          partnerPoint && customerPoint
            ? haversineKm(partnerPoint.lat, partnerPoint.lng, customerPoint.lat, customerPoint.lng)
            : trackingOrder.distanceKm
        const showEta =
          trackingOrder.fulfillmentMode === 'delivery' && status === 'out_for_delivery' && etaDistanceKm != null
        const showMap = trackingOrder.fulfillmentMode !== null && (kitchenPoint || customerPoint || partnerPoint)

        return (
          <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink-950/45 p-4 sm:items-center">
            <div className="w-full max-w-sm rounded-3xl bg-cream-50 p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-gold-700">Track order</p>
                  <h3 className="mt-1 font-display text-xl font-semibold text-charcoal-900">{kitchen?.name ?? 'Your order'}</h3>
                </div>
                <button type="button" onClick={() => setTrackingOrder(null)} className="rounded-full p-2 text-charcoal-900/55 hover:bg-charcoal-900/5">
                  <X className="h-4 w-4" />
                </button>
              </div>

              {cancelled ? (
                <div className="mt-5 rounded-2xl border border-chili-500/15 bg-chili-500/5 p-4">
                  <p className="font-body text-[13px] font-semibold text-chili-600">This order was cancelled.</p>
                </div>
              ) : (
                <div className="mt-6 space-y-0">
                  {trackSteps.map((step, index) => {
                    const done = index <= currentIndex
                    const current = index === currentIndex && status !== 'completed'
                    return (
                      <div key={step.status} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <div className={`flex h-7 w-7 items-center justify-center rounded-full border ${done ? 'border-chili-500 bg-chili-500 text-white' : 'border-charcoal-900/15 bg-white text-charcoal-900/25'}`}>
                            {done ? <Check className="h-4 w-4" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                          </div>
                          {index < trackSteps.length - 1 && <div className={`h-9 w-px ${index < currentIndex ? 'bg-chili-500' : 'bg-charcoal-900/10'}`} />}
                        </div>
                        <div className="pt-1">
                          <p className={`font-body text-[13px] ${done ? 'font-semibold text-charcoal-900' : 'text-charcoal-900/40'}`}>{step.label}</p>
                          {current && <p className="mt-0.5 font-body text-[11px] text-chili-500">Current status</p>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {showMap && (
                <div className="mt-5">
                  <DeliveryMap kitchen={kitchenPoint} customer={customerPoint} partner={partnerPoint} />
                  {showEta && etaDistanceKm != null && (
                    <p className="mt-2 flex items-center justify-center gap-1.5 font-body text-[12.5px] font-semibold text-charcoal-900/70">
                      <Clock className="h-3.5 w-3.5 text-chili-500" />
                      Arriving in ~{estimateEtaMinutes(etaDistanceKm)} min
                      {!partnerPoint && ' (estimate)'}
                    </p>
                  )}
                </div>
              )}

              {trackingOrder.deliveryPartnerName && (
                <div className="mt-5 flex items-center gap-2 rounded-xl border border-blue-500/15 bg-blue-500/5 px-3 py-2.5">
                  <Bike className="h-4 w-4 shrink-0 text-blue-600" />
                  <div className="min-w-0">
                    <p className="font-body text-[12.5px] font-semibold text-blue-700">{trackingOrder.deliveryPartnerName}</p>
                    {trackingOrder.deliveryPartnerPhone && (
                      <p className="flex items-center gap-1 font-mono text-[11px] text-blue-600/80">
                        <Phone className="h-3 w-3" />
                        {trackingOrder.deliveryPartnerPhone}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Only exists once a partner has accepted (see acceptDeliveryOffer
                  in orderService.ts) and gets cleared the moment it's used
                  (see completeDeliveryOrder) — so this naturally disappears
                  once the order is delivered. */}
              {trackingOrder.deliveryOtp && (
                <div className="mt-3 rounded-xl border border-dashed border-gold-500/40 bg-gold-50/50 px-3.5 py-3 text-center">
                  <p className="flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-gold-700">
                    <KeyRound className="h-3.5 w-3.5" />
                    Your delivery code
                  </p>
                  <p className="mt-1 font-mono text-[26px] font-bold tracking-[0.4em] text-charcoal-900">
                    {trackingOrder.deliveryOtp}
                  </p>
                  <p className="mt-1 font-body text-[11.5px] text-charcoal-900/50">
                    Share this with your delivery partner when they arrive
                  </p>
                </div>
              )}
            </div>
          </div>
        )
      })()}
    </>
  )
}
