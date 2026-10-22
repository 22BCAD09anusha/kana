import { useState, useEffect, useMemo } from 'react'
import { Check, Clock, MapPin, PackageCheck, RotateCcw, Truck, X, Bike, Phone, KeyRound, Store, Trash2, Star, AlertTriangle } from 'lucide-react'
import {
  ORDER_STATUS_LABELS,
  estimateEtaMinutes,
  customerTrackingSteps,
  customerHandoffCode,
  deleteOrder,
  cancelOrderByCustomer,
  canCustomerCancel,
  cancelSecondsLeft,
  refundMessageFor,
  submitReview,
  submitIssue,
  canReportIssue,
  subscribeToCustomerIssues,
  ISSUE_TYPE_LABELS,
  ISSUE_STATUS_LABELS,
  subscribeToCustomerReviews,
  type IssueType,
  type Order,
  type OrderStatus,
  type OrderIssue,
  type Review,
} from '../lib/orderService'
import { fetchDishesByCook, type Dish } from '../lib/dishService'
import { fetchUserProfile } from '../lib/authService'
import type { UserProfile } from '../types'
import type { CartLine } from './OrderingPage'
import ReviewPhotoPicker from './ReviewPhotoPicker'
import ReportPhotoPicker from './ReportPhotoPicker'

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

// The step lists (delivery vs self pickup) live in orderService.ts —
// see customerTrackingSteps. Both are 5 steps long so the same STATUS_INDEX
// below works for either.
const STATUS_INDEX: Partial<Record<OrderStatus, number>> = {
  pending: 0,
  accepted: 1,
  preparing: 2,
  out_for_delivery: 3,
  ready_for_pickup: 3,
  completed: 4,
}

// Self-pickup orders reuse the same status values as delivery ones (the cook
// may set either 'ready_for_pickup' or 'out_for_delivery'), but they should
// never *read* like a delivery: "Ready for pickup" / "Picked up".
function isSelfPickup(order: Order | null | undefined): boolean {
  return order?.fulfillmentMode === 'self_pickup' || order?.fulfillmentChoice === 'self_pickup'
}

function getStatusKey(order: Order, status: string): string {
  return isSelfPickup(order) && status === 'out_for_delivery' ? 'ready_for_pickup' : status
}

function getStatusLabel(order: Order, status: string): string {
  if (isSelfPickup(order)) {
    if (status === 'out_for_delivery' || status === 'ready_for_pickup') return 'Ready for pickup'
    if (status === 'completed') return 'Picked up'
  }
  return ORDER_STATUS_LABELS?.[status as OrderStatus] ?? SAFE_STATUS_LABELS[status] ?? 'Order placed'
}

function getCartLines(order: Order) {
  return Array.isArray(order.cartLines) ? order.cartLines : []
}

export default function OrderHistoryPanel({ orders, onReorder, profile }: OrderHistoryPanelProps) {
  const [dishesById, setDishesById] = useState<Record<string, Dish>>({})
  const [kitchensById, setKitchensById] = useState<Record<string, UserProfile>>({})
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  // Cancellation (2-minute window). `now` ticks once a second, but only while
  // at least one order is still inside its window.
  const [now, setNow] = useState(() => Date.now())
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  // Refund / confirmation message shown on the order card after cancelling.
  const [cancelNotices, setCancelNotices] = useState<Record<string, string>>({})
  // Store only the id and look the order up in the live `orders` prop, so the
  // tracking card (status steps, partner pin, ETA) updates in real time
  // instead of freezing on the snapshot taken when "Track" was tapped.
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null)
  const [reviewedInSession, setReviewedInSession] = useState<Set<string>>(() => new Set())
  const [reviewsByOrderId, setReviewsByOrderId] = useState<Record<string, Review>>({})
  const [reviewsError, setReviewsError] = useState<string | null>(null)
  const [issuesByOrderId, setIssuesByOrderId] = useState<Record<string, OrderIssue>>({})
  const [issuesError, setIssuesError] = useState<string | null>(null)
  const trackingOrder: Order | null = useMemo(
    () => (trackingOrderId && Array.isArray(orders) ? orders.find((o) => o?.id === trackingOrderId) ?? null : null),
    [orders, trackingOrderId],
  )

  useEffect(() => {
    setReviewsError(null)
    return subscribeToCustomerReviews(
      profile.uid,
      (reviews) => setReviewsByOrderId(Object.fromEntries(reviews.map((review) => [review.orderId, review]))),
      (error) => setReviewsError(error.message || 'Could not load kitchen replies.'),
    )
  }, [profile.uid])

  useEffect(() => {
    setIssuesError(null)
    return subscribeToCustomerIssues(
      profile.uid,
      (issues) => setIssuesByOrderId(Object.fromEntries(issues.map((issue) => [issue.orderId, issue]))),
      (error) => setIssuesError(error.message || 'Could not load your reports.'),
    )
  }, [profile.uid])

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

  // Clears an order that never completed (stuck / test orders). Deleting the
  // shared document removes it from the cook's list too.
  async function handleRemove(order: Order) {
    if (!window.confirm("Remove this order? It will also disappear from the kitchen's list.")) return
    setRemovingId(order.id)
    if (trackingOrderId === order.id) setTrackingOrderId(null)
    try {
      await deleteOrder(order.id)
    } catch {
      window.alert("Couldn't remove this order. Please try again.")
    } finally {
      setRemovingId(null)
    }
  }

  const hasCancellable = Array.isArray(orders) && orders.some((o) => o && canCustomerCancel(o, now))
  useEffect(() => {
    if (!hasCancellable) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [hasCancellable])

  async function handleCancel(order: Order) {
    if (!window.confirm('Cancel this order?')) return
    setCancellingId(order.id)
    try {
      await cancelOrderByCustomer(order.id)
      setCancelNotices((prev) => ({ ...prev, [order.id]: refundMessageFor(order) }))
    } catch (err: unknown) {
      window.alert((err as { message?: string }).message ?? "Couldn't cancel this order. Please try again.")
    } finally {
      setCancellingId(null)
    }
  }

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
      {reviewsError && (
        <p role="alert" className="mb-3 font-body text-[11.5px] text-chili-600">
          Kitchen replies could not be loaded. {reviewsError}
        </p>
      )}
      {issuesError && (
        <p role="alert" className="mb-3 font-body text-[11.5px] text-chili-600">
          Your support reports could not be loaded. {issuesError}
        </p>
      )}

      <div className="space-y-3">
        {safeOrders.map((order, orderIndex) => {
          const lines = getCartLines(order)
          const kitchen = order?.cookId ? kitchensById[order.cookId] : undefined
          const itemCount = lines.reduce((sum, line) => sum + (Number(line?.quantity) || 0), 0)
          const status = typeof order?.status === 'string' ? order.status : 'pending'
          const statusLabel = getStatusLabel(order, status)
          const pickup = isSelfPickup(order)
          const canReorder = !!kitchen && lines.some((line) => line?.dishId && dishesById[line.dishId])
          const isActive = ['pending', 'accepted', 'preparing', 'out_for_delivery', 'ready_for_pickup'].includes(status)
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

                <span className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[9px] font-bold uppercase tracking-wider ${STATUS_STYLES[getStatusKey(order, status)] ?? STATUS_STYLES.pending}`}>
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

              <div className="mt-3 border-t border-charcoal-900/8 pt-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 font-body text-[11.5px] text-charcoal-900/50">
                    {itemCount} item{itemCount === 1 ? '' : 's'} · {order?.paymentMethod === 'cod' ? (pickup ? 'Pay at pickup' : 'Cash on delivery') : 'Paid online'}
                  </p>
                  <p className="shrink-0 font-display text-[18px] font-semibold text-charcoal-900">{formatCurrency(order?.total)}</p>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {(isActive || (pickup && status === 'completed')) && (
                    <button
                      type="button"
                      onClick={() => setTrackingOrderId(order.id)}
                      className="flex items-center gap-1.5 rounded-full border border-charcoal-900/12 bg-cream-50 px-3 py-2 font-body text-[11.5px] font-semibold text-charcoal-900 transition hover:border-gold-500/40"
                    >
                      {pickup ? <Store className="h-3.5 w-3.5" /> : <Truck className="h-3.5 w-3.5" />}
                      {pickup ? (status === 'completed' ? 'View pickup' : 'Pickup status') : 'Track'}
                    </button>
                  )}
                  {canCustomerCancel(order, now) && (
                    <button
                      type="button"
                      onClick={() => handleCancel(order)}
                      disabled={cancellingId === order.id}
                      className="flex items-center gap-1.5 rounded-full border border-chili-500/30 bg-white px-3 py-2 font-body text-[11.5px] font-semibold text-chili-600 transition hover:bg-chili-500/5 disabled:opacity-40"
                    >
                      <X className="h-3.5 w-3.5" />
                      {cancellingId === order.id ? 'Cancelling…' : `Cancel (${Math.floor(cancelSecondsLeft(order, now) / 60)}:${String(cancelSecondsLeft(order, now) % 60).padStart(2, '0')})`}
                    </button>
                  )}
                  {status !== 'pending' && isActive && (
                    <p className="basis-full font-body text-[11px] text-charcoal-900/45">
                      Orders can’t be cancelled after the kitchen accepts them.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => handleReorder(order)}
                    disabled={!canReorder}
                    title={canReorder ? undefined : 'Items from this order are no longer available'}
                    className="ml-auto flex items-center gap-1.5 rounded-full bg-chili-500 px-3.5 py-2 font-body text-[11.5px] font-semibold text-white transition hover:bg-chili-600 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reorder
                  </button>
                  {status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => handleRemove(order)}
                      disabled={removingId === order.id}
                      title="Remove this order"
                      aria-label="Remove this order"
                      className="flex items-center justify-center rounded-full border border-charcoal-900/12 bg-white px-2.5 py-2 text-charcoal-900/55 transition hover:border-chili-500/40 hover:text-chili-600 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {status === 'cancelled' && (
                <div className="mt-3 rounded-xl border border-charcoal-900/10 bg-cream-50 px-3.5 py-3">
                  <p className="font-body text-[12px] text-charcoal-900/70">
                    {cancelNotices[order.id] ?? (order?.cancelledBy === 'customer' ? refundMessageFor(order) : 'This order was cancelled.')}
                  </p>
                  {order?.paymentMethod === 'razorpay' && order?.refundStatus === 'processed' && (
                    <p className="mt-1 font-body text-[11.5px] font-semibold text-green-700">Refund issued to your original payment method.</p>
                  )}
                </div>
              )}

              {status === 'completed' && (
                <>
                  <ReviewBox
                    order={order}
                    review={reviewsByOrderId[order.id]}
                    onReviewed={() => setReviewedInSession((previous) => new Set(previous).add(order.id))}
                  />
                  <ReportIssueBox order={order} issue={issuesByOrderId[order.id]} />
                </>
              )}
            </div>
          )
        })}
      </div>

      {trackingOrder && (() => {
        const status = trackingOrder.status as OrderStatus
        const currentIndex = STATUS_INDEX[status] ?? 0
        const cancelled = status === 'cancelled'
        const kitchen = trackingOrder.cookId ? kitchensById[trackingOrder.cookId] : undefined
        const pickup = isSelfPickup(trackingOrder)
        const trackSteps = customerTrackingSteps(trackingOrder)
        const handoff = customerHandoffCode(trackingOrder)
        const readyForPickup = pickup && (status === 'ready_for_pickup' || status === 'out_for_delivery')

        const pickupLocation =
          trackingOrder.kitchenLocation ||
          kitchen?.kitchenLocation ||
          ''
        const customerAddress = pickup ? pickupLocation : trackingOrder.deliveryAddress

        // Prefer the partner's actual live distance to the customer; fall
        // back to the kitchen→customer distance computed at order time
        // (see ensureOrderFulfillmentMode) if the partner hasn't shared a
        // live position yet. Either way this is a straight-line estimate,
        // not routed — see estimateEtaMinutes for the caveat.
        const etaDistanceKm =
          trackingOrder.distanceKm
        const showEta =
          trackingOrder.fulfillmentMode === 'delivery' && status === 'out_for_delivery' && etaDistanceKm != null
        return (
          <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink-950/45 p-4 sm:items-center">
            <div className="w-full max-w-sm rounded-3xl bg-cream-50 p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-gold-700">{pickup ? 'Track pickup' : 'Track order'}</p>
                  <h3 className="mt-1 font-display text-xl font-semibold text-charcoal-900">{kitchen?.name ?? 'Your order'}</h3>
                </div>
                <button type="button" onClick={() => setTrackingOrderId(null)} className="rounded-full p-2 text-charcoal-900/55 hover:bg-charcoal-900/5">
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
                      <div key={step.key} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <div className={`flex h-7 w-7 items-center justify-center rounded-full border ${done ? 'border-chili-500 bg-chili-500 text-white' : 'border-charcoal-900/15 bg-white text-charcoal-900/25'}`}>
                            {done ? <Check className="h-4 w-4" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                          </div>
                          {index < trackSteps.length - 1 && <div className={`h-9 w-px ${index < currentIndex ? 'bg-chili-500' : 'bg-charcoal-900/10'}`} />}
                        </div>
                        <div className="pt-1">
                          <p className={`font-body text-[13px] ${done ? 'font-semibold text-charcoal-900' : 'text-charcoal-900/40'}`}>{step.label}</p>
                          {current && (
                            <p className="mt-0.5 font-body text-[11px] text-chili-500">
                              {step.description}
                            </p>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {readyForPickup && !cancelled && (
                <div className="mt-5 rounded-xl border border-purple-500/20 bg-purple-500/5 px-3.5 py-3">
                  <p className="flex items-center gap-1.5 font-body text-[13px] font-semibold text-purple-700">
                    <Store className="h-4 w-4" />
                    Your order is ready!
                  </p>
                  <p className="mt-1 font-body text-[12px] text-charcoal-900/65">
                    Collect it from {kitchen?.kitchenName || kitchen?.name || 'the kitchen'}
                    {pickupLocation ? ` — ${pickupLocation}` : ''}.
                  </p>
                </div>
              )}

              {pickup && !cancelled && status === 'completed' && (
                <p className="mt-4 flex items-center gap-1.5 font-body text-[12.5px] font-semibold text-green-700">
                  <Check className="h-4 w-4" />
                  You collected this order. Enjoy your meal!
                </p>
              )}

              {!readyForPickup && pickup && !cancelled && status !== 'completed' && (
                <p className="mt-4 font-body text-[12px] text-charcoal-900/55">
                  Self pickup — your 4-digit pickup code will appear here once your order is ready to collect.
                </p>
              )}

              {/* Self pickup: appears only once the cook marks the order ready
                  (markReadyForPickup generates it) and is cleared the moment
                  the cook verifies it (completePickupOrder). Delivery: appears
                  once a partner accepts and is cleared by completeDeliveryOrder.
                  Either way it disappears on its own once the order is done. */}
              {handoff && !cancelled && (
                <div className="mt-3 rounded-xl border border-dashed border-gold-500/40 bg-gold-50/50 px-3.5 py-3 text-center">
                  <p className="flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-gold-700">
                    <KeyRound className="h-3.5 w-3.5" />
                    {handoff.kind === 'pickup' ? 'Your pickup code' : 'Your delivery code'}
                  </p>
                  <p className="mt-1 font-mono text-[26px] font-bold tracking-[0.4em] text-charcoal-900">
                    {handoff.code}
                  </p>
                  <p className="mt-1 font-body text-[11.5px] text-charcoal-900/50">
                    {handoff.kind === 'pickup'
                      ? 'Show this code to the kitchen when you collect your order'
                      : 'Share this with your delivery partner when they arrive'}
                  </p>
                </div>
              )}

              {customerAddress && (
                <div className="mt-5 rounded-xl border border-charcoal-900/10 bg-white px-3.5 py-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-charcoal-900/45">
                    {pickup ? 'Pickup address' : 'Delivery address'}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap font-body text-[12.5px] text-charcoal-900/80">{customerAddress}</p>
                </div>
              )}
              {showEta && etaDistanceKm != null && (
                <div className="mt-2">
                  <p className="mt-2 flex items-center justify-center gap-1.5 font-body text-[12.5px] font-semibold text-charcoal-900/70">
                    <Clock className="h-3.5 w-3.5 text-chili-500" />
                    Arriving in ~{trackingOrder.etaMinutes != null ? Math.max(1, trackingOrder.etaMinutes) : estimateEtaMinutes(etaDistanceKm)} min (estimate)
                  </p>
                </div>
              )}

              {!pickup && trackingOrder.deliveryPartnerName && (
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
            </div>
          </div>
        )
      })()}
    </>
  )
}

// ── Review box (shown on completed orders) ───────────────────────────────────
// Submitting writes reviews/{orderId} and updates the cook's rating — see
// submitReview in orderService.ts.
function ReviewBox({ order, review, onReviewed }: { order: Order; review?: Review; onReviewed: () => void }) {
  const [stars, setStars] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [justReviewed, setJustReviewed] = useState<number | null>(null)
  const [photos, setPhotos] = useState<string[]>([])

  const reviewedRating = order.reviewed ? order.reviewRating ?? null : justReviewed
  if (order.reviewed || justReviewed != null) {
    return (
      <div className="mt-3 rounded-xl border border-gold-500/25 bg-gold-50/50 px-3.5 py-2.5">
        <div className="flex items-center gap-1.5">
          <p className="font-body text-[12px] text-charcoal-900/70">Thanks for your review!</p>
          {reviewedRating != null && (
            <span className="ml-auto flex items-center gap-0.5 font-body text-[12px] font-semibold text-gold-700">
              {reviewedRating} <Star className="h-3.5 w-3.5 fill-current" />
            </span>
          )}
        </div>
        {review?.cookReply && (
          <div className="mt-2 border-t border-gold-500/20 pt-2">
            <p className="font-body text-[11px] font-semibold text-charcoal-900/55">Kitchen reply</p>
            <p className="mt-0.5 whitespace-pre-wrap font-body text-[12px] text-charcoal-900/75">{review.cookReply}</p>
          </div>
        )}
      </div>
    )
  }

  async function handleSubmit() {
    if (stars < 1) {
      setError('Tap the stars to choose a rating.')
      return
    }
    setError(null)
    setSaving(true)
    try {
      await submitReview(order, stars, comment, photos)
      setJustReviewed(stars)
      onReviewed()
    } catch (err: unknown) {
      setError((err as { message?: string }).message ?? "Couldn't submit your review. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-charcoal-900/10 bg-cream-50 px-3.5 py-3">
      <p className="font-body text-[12px] font-semibold text-charcoal-900">How was your order?</p>
      <div className="mt-1.5 flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} star${n === 1 ? '' : 's'}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => setStars(n)}
            className="p-0.5"
          >
            <Star className={`h-6 w-6 ${n <= (hover || stars) ? 'fill-gold-500 text-gold-500' : 'text-charcoal-900/25'}`} />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={500}
        rows={2}
        placeholder="Tell others about the food (optional)"
        className="mt-2 w-full resize-none rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[12.5px] text-charcoal-900 outline-none focus:border-gold-500/50"
      />
      <div className="mt-2.5">
        <ReviewPhotoPicker urls={photos} onChange={setPhotos} disabled={saving} />
      </div>
      {error && <p className="mt-1.5 font-body text-[11.5px] text-chili-600">{error}</p>}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={saving}
        className="mt-2 rounded-full bg-chili-500 px-4 py-2 font-body text-[11.5px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-40"
      >
        {saving ? 'Submitting…' : 'Submit review'}
      </button>
    </div>
  )
}

// ── Report a problem (shown on completed orders) ─────────────────────────────
// Separate from the review: this is how a customer asks for a refund when the
// food was spoilt / wrong / missing. Writes issues/{orderId}
// (see submitIssue in orderService.ts). KANA support handles
// reports in the Admin dashboard. Allowed for ISSUE_WINDOW_HOURS after ordering.
function ReportIssueBox({ order, issue }: { order: Order; issue?: OrderIssue }) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<IssueType>('spoilt')
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  // Already reported: show the status and KANA support's reply.
  if (issue || sent) {
    const status = issue?.status ?? 'open'
    return (
      <div className="mt-3 rounded-xl border border-charcoal-900/10 bg-white px-3.5 py-2.5">
        <p className="font-body text-[12px] font-semibold text-charcoal-900">{ISSUE_STATUS_LABELS[status]}</p>
        {status === 'open' && <p className="mt-1 font-body text-[12px] text-charcoal-900/70">KANA support will review your report and contact you.</p>}
        {issue?.adminResponse && (
          <p className="mt-1 font-body text-[12px] text-charcoal-900/70">KANA support: {issue.adminResponse}</p>
        )}
        {status === 'refund_approved' && (
          <p className="mt-1 font-body text-[11.5px] text-charcoal-900/55">
            {order.paymentMethod === 'razorpay'
              ? 'The amount goes back to your original payment method in 2–5 working days.'
              : 'Please share your payment details with KANA support. Your refund will be completed within 2–3 working days.'}
          </p>
        )}
      </div>
    )
  }

  if (issue || !canReportIssue(order)) return null

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 flex items-center gap-1.5 font-body text-[12px] font-semibold text-chili-600 hover:text-chili-500"
      >
        <AlertTriangle className="h-3.5 w-3.5" /> Something wrong with this order? Report a problem
      </button>
    )
  }

  async function handleSubmit() {
    setError(null)
    setSaving(true)
    try {
      await submitIssue(order, type, description, photos)
      setSent(true)
    } catch (err) {
      setError((err as Error).message || "Couldn't send your report. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-chili-500/25 bg-white px-3.5 py-3">
      <p className="font-body text-[12px] font-semibold text-charcoal-900">What went wrong?</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(Object.keys(ISSUE_TYPE_LABELS) as IssueType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setType(t)}
            className={`rounded-full border px-3 py-1 font-body text-[11.5px] ${
              type === t ? 'border-chili-500 bg-chili-500/10 text-chili-600' : 'border-charcoal-900/15 text-charcoal-900/70'
            }`}
          >
            {ISSUE_TYPE_LABELS[t]}
          </button>
        ))}
      </div>
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={1000}
        rows={3}
        placeholder="Tell KANA support what happened"
        className="mt-2 w-full resize-none rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[12.5px] text-charcoal-900 outline-none focus:border-chili-500/40"
      />
      <div className="mt-2.5">
        <ReportPhotoPicker urls={photos} onChange={setPhotos} disabled={saving} max={4} />
      </div>
      {type === 'spoilt' && photos.length === 0 && (
        <p className="mt-1 font-body text-[11px] text-charcoal-900/50">A photo is required for spoilt food.</p>
      )}
      {error && <p className="mt-1.5 font-body text-[11.5px] text-chili-600">{error}</p>}
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={saving}
          className="rounded-full bg-chili-500 px-4 py-2 font-body text-[11.5px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-40"
        >
          {saving ? 'Sending…' : 'Send report'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="font-body text-[11.5px] text-charcoal-900/50 hover:text-charcoal-900">
          Cancel
        </button>
      </div>
    </div>
  )
}
