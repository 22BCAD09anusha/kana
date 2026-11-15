import { useState, useEffect, useMemo } from 'react'
import {
  Bike,
  Clock,
  MapPin,
  PackageCheck,
  RotateCcw,
  Truck,
  X,
  Store,
  Trash2,
  Star,
  AlertTriangle,
} from 'lucide-react'
import {
  ORDER_STATUS_LABELS,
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
import OrderTrackingModal, { DeliveryRatingBox } from './OrderTrackingModal'

interface OrderHistoryPanelProps {
  orders: Order[]
  onReorder: (kitchen: UserProfile, lines: CartLine[]) => void
  profile?: UserProfile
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

// Self-pickup orders reuse the same status values as delivery ones, but they
// should never read like a delivery: "Ready for pickup" / "Picked up".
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

export default function OrderHistoryPanel({ orders, onReorder }: OrderHistoryPanelProps) {
  const [dishesById, setDishesById] = useState<Record<string, Dish>>({})
  const [kitchensById, setKitchensById] = useState<Record<string, UserProfile>>({})
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [cancelNotices, setCancelNotices] = useState<Record<string, string>>({})
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null)
  const [reviewsByOrderId, setReviewsByOrderId] = useState<Record<string, Review>>({})
  const [reviewsError, setReviewsError] = useState<string | null>(null)
  const [issuesByOrderId, setIssuesByOrderId] = useState<Record<string, OrderIssue>>({})
  const [issuesError, setIssuesError] = useState<string | null>(null)

  const customerId = orders[0]?.customerId ?? ''

  useEffect(() => {
    if (!customerId) return
    setReviewsError(null)
    return subscribeToCustomerReviews(
      customerId,
      (reviews) => setReviewsByOrderId(Object.fromEntries(reviews.map((review) => [review.orderId, review]))),
      (error) => setReviewsError(error.message || 'Could not load kitchen replies.'),
    )
  }, [customerId])

  useEffect(() => {
    if (!customerId) return
    setIssuesError(null)
    return subscribeToCustomerIssues(
      customerId,
      (issues) => setIssuesByOrderId(Object.fromEntries(issues.map((issue) => [issue.orderId, issue]))),
      (error) => setIssuesError(error.message || 'Could not load your reports.'),
    )
  }, [customerId])

  const safeOrders = useMemo(() => (Array.isArray(orders) ? orders.filter(Boolean) : []), [orders])

  const cookIds = useMemo(
    () =>
      Array.from(
        new Set(
          safeOrders
            .map((o) => o?.cookId)
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0),
        ),
      ),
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
  }, [cookIds])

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

  const hasCancellable = safeOrders.some((o) => canCustomerCancel(o, now))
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
      <div className="rounded-2xl border border-dashed border-charcoal-900/15 bg-white/70 px-4 py-12 text-center">
        <PackageCheck className="mx-auto h-9 w-9 text-charcoal-900/25" />
        <p className="mt-3 font-body text-[15px] font-semibold text-charcoal-900/65">No orders yet</p>
        <p className="mt-1 font-body text-[13px] text-charcoal-900/45">
          Your orders will appear here after you place one.
        </p>
      </div>
    )
  }

  return (
    <>
      {loadingDetails && (
        <p className="mb-3 font-body text-[12px] text-charcoal-900/45">Loading order details…</p>
      )}
      {reviewsError && (
        <p role="alert" className="mb-3 font-body text-[12px] text-chili-600">
          Kitchen replies could not be loaded. {reviewsError}
        </p>
      )}
      {issuesError && (
        <p role="alert" className="mb-3 font-body text-[12px] text-chili-600">
          Your support reports could not be loaded. {issuesError}
        </p>
      )}

      <div className="space-y-4">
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
            <div key={key} className="rounded-2xl border border-charcoal-900/10 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 shrink-0 text-chili-500" />
                    <p className="truncate font-body text-[15px] font-semibold text-charcoal-900">
                      {kitchen?.name ?? (loadingDetails ? 'Loading kitchen…' : 'Kitchen')}
                    </p>
                  </div>
                  <p className="mt-1 flex items-center gap-1 font-mono text-[11px] text-charcoal-900/45">
                    <Clock className="h-3 w-3" />
                    {formatDateTime(order?.createdAt?.seconds)}
                  </p>
                </div>

                <span
                  className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider ${
                    STATUS_STYLES[getStatusKey(order, status)] ?? STATUS_STYLES.pending
                  }`}
                >
                  {statusLabel}
                </span>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-charcoal-900/8 pt-4">
                {lines.length > 0 ? (
                  lines.map((line, idx) => {
                    const dish = line?.dishId ? dishesById[line.dishId] : undefined
                    return (
                      <div key={`${line?.dishId ?? 'item'}-${idx}`} className="flex items-center justify-between gap-3">
                        <p className="min-w-0 truncate font-body text-[13.5px] text-charcoal-900/70">
                          {Number(line?.quantity) || 0} × {dish?.name ?? (loadingDetails ? 'Loading item…' : 'Item')}
                        </p>
                        {dish?.price != null && (
                          <span className="shrink-0 font-body text-[12.5px] text-charcoal-900/50">
                            {formatCurrency(Number(dish.price) * (Number(line?.quantity) || 0))}
                          </span>
                        )}
                      </div>
                    )
                  })
                ) : (
                  <p className="font-body text-[12.5px] text-charcoal-900/45">
                    Item details unavailable for this older order.
                  </p>
                )}
              </div>

              {!pickup && isActive && order.deliveryPartnerName && (
                <p className="mt-4 flex items-center gap-1.5 font-body text-[13px] font-semibold text-charcoal-900/70">
                  <Bike className="h-4 w-4 shrink-0 text-blue-600" />
                  {order.deliveryPartnerName}
                  {order.deliveryPartnerPhone ? ` · ${order.deliveryPartnerPhone}` : ''}
                </p>
              )}

              <div className="mt-4 border-t border-charcoal-900/8 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 font-body text-[12.5px] text-charcoal-900/55">
                    {itemCount} item{itemCount === 1 ? '' : 's'} ·{' '}
                    {order?.paymentMethod === 'cod'
                      ? pickup
                        ? 'Pay at pickup'
                        : 'Cash on delivery'
                      : 'Paid online'}
                  </p>
                  <p className="shrink-0 font-display text-[20px] font-semibold text-charcoal-900">
                    {formatCurrency(order?.total)}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {(isActive || (pickup && status === 'completed')) && (
                    <button
                      type="button"
                      onClick={() => setTrackingOrderId(order.id)}
                      className="flex items-center gap-1.5 rounded-full border border-charcoal-900/12 bg-cream-50 px-4 py-2 font-body text-[12.5px] font-semibold text-charcoal-900 transition hover:border-chili-500/40 hover:text-chili-600"
                    >
                      {pickup ? <Store className="h-3.5 w-3.5" /> : <Truck className="h-3.5 w-3.5" />}
                      {pickup ? (status === 'completed' ? 'View pickup' : 'Pickup status') : 'Track live'}
                    </button>
                  )}
                  {canCustomerCancel(order, now) && (
                    <button
                      type="button"
                      onClick={() => handleCancel(order)}
                      disabled={cancellingId === order.id}
                      className="flex items-center gap-1.5 rounded-full border border-chili-500/30 bg-white px-4 py-2 font-body text-[12.5px] font-semibold text-chili-600 transition hover:bg-chili-500/5 disabled:opacity-40"
                    >
                      <X className="h-3.5 w-3.5" />
                      {cancellingId === order.id
                        ? 'Cancelling…'
                        : `Cancel (${Math.floor(cancelSecondsLeft(order, now) / 60)}:${String(
                            cancelSecondsLeft(order, now) % 60,
                          ).padStart(2, '0')})`}
                    </button>
                  )}
                  {status !== 'pending' && isActive && (
                    <p className="basis-full font-body text-[12px] text-charcoal-900/45">
                      Orders can’t be cancelled after the kitchen accepts them.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => handleReorder(order)}
                    disabled={!canReorder}
                    title={canReorder ? undefined : 'Items from this order are no longer available'}
                    className="ml-auto flex items-center gap-1.5 rounded-full bg-chili-500 px-4 py-2 font-body text-[12.5px] font-semibold text-white transition hover:bg-chili-600 disabled:cursor-not-allowed disabled:opacity-35"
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
                      className="flex items-center justify-center rounded-full border border-charcoal-900/12 bg-white px-3 py-2 text-charcoal-900/55 transition hover:border-chili-500/40 hover:text-chili-600 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {status === 'cancelled' && (
                <div className="mt-4 rounded-xl border border-charcoal-900/10 bg-cream-50 px-4 py-3">
                  <p className="font-body text-[12.5px] text-charcoal-900/70">
                    {cancelNotices[order.id] ??
                      (order?.cancelledBy === 'customer' ? refundMessageFor(order) : 'This order was cancelled.')}
                  </p>
                  {order?.paymentMethod === 'razorpay' && order?.refundStatus === 'processed' && (
                    <p className="mt-1 font-body text-[12px] font-semibold text-green-700">
                      Refund issued to your original payment method.
                    </p>
                  )}
                </div>
              )}

              {status === 'completed' && (
                <>
                  <DeliveryRatingBox order={order} />
                  <ReviewBox order={order} review={reviewsByOrderId[order.id]} />
                  <ReportIssueBox order={order} issue={issuesByOrderId[order.id]} />
                </>
              )}
            </div>
          )
        })}
      </div>

      {trackingOrderId && (
        <OrderTrackingModal orderId={trackingOrderId} onClose={() => setTrackingOrderId(null)} />
      )}
    </>
  )
}

// ── Review box (shown on completed orders) ───────────────────────────────────
function ReviewBox({ order, review }: { order: Order; review?: Review }) {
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
      <div className="mt-3 rounded-xl border border-gold-500/25 bg-gold-50/50 px-4 py-3">
        <div className="flex items-center gap-1.5">
          <p className="font-body text-[12.5px] text-charcoal-900/70">Thanks for your review!</p>
          {reviewedRating != null && (
            <span className="ml-auto flex items-center gap-0.5 font-body text-[12.5px] font-semibold text-gold-700">
              {reviewedRating} <Star className="h-3.5 w-3.5 fill-current" />
            </span>
          )}
        </div>
        {review?.cookReply && (
          <div className="mt-2 border-t border-gold-500/20 pt-2">
            <p className="font-body text-[11.5px] font-semibold text-charcoal-900/55">Kitchen reply</p>
            <p className="mt-0.5 whitespace-pre-wrap font-body text-[12.5px] text-charcoal-900/75">{review.cookReply}</p>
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
    } catch (err: unknown) {
      setError((err as { message?: string }).message ?? "Couldn't submit your review. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-charcoal-900/10 bg-cream-50 px-4 py-3.5">
      <p className="font-body text-[12.5px] font-semibold text-charcoal-900">How was your order?</p>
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
        className="mt-2 w-full resize-none rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[13px] text-charcoal-900 outline-none focus:border-gold-500/50"
      />
      <div className="mt-2.5">
        <ReviewPhotoPicker urls={photos} onChange={setPhotos} disabled={saving} />
      </div>
      {error && <p className="mt-1.5 font-body text-[12px] text-chili-600">{error}</p>}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={saving}
        className="mt-2 rounded-full bg-chili-500 px-4 py-2 font-body text-[12px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-40"
      >
        {saving ? 'Submitting…' : 'Submit review'}
      </button>
    </div>
  )
}

// ── Report a problem (shown on completed orders) ─────────────────────────────
function ReportIssueBox({ order, issue }: { order: Order; issue?: OrderIssue }) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<IssueType>('spoilt')
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  if (issue || sent) {
    const status = issue?.status ?? 'open'
    return (
      <div className="mt-3 rounded-xl border border-charcoal-900/10 bg-white px-4 py-3">
        <p className="font-body text-[12.5px] font-semibold text-charcoal-900">{ISSUE_STATUS_LABELS[status]}</p>
        {status === 'open' && (
          <p className="mt-1 font-body text-[12.5px] text-charcoal-900/70">
            KANA support will review your report and contact you.
          </p>
        )}
        {issue?.adminResponse && (
          <p className="mt-1 font-body text-[12.5px] text-charcoal-900/70">KANA support: {issue.adminResponse}</p>
        )}
        {status === 'refund_approved' && (
          <p className="mt-1 font-body text-[12px] text-charcoal-900/55">
            {order.paymentMethod === 'razorpay'
              ? 'The amount goes back to your original payment method in 2–5 working days.'
              : 'Please share your payment details with KANA support. Your refund will be completed within 2–3 working days.'}
          </p>
        )}
      </div>
    )
  }

  if (!canReportIssue(order)) return null

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 flex items-center gap-1.5 font-body text-[12.5px] font-semibold text-chili-600 hover:text-chili-500"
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
    <div className="mt-3 rounded-xl border border-chili-500/25 bg-white px-4 py-3.5">
      <p className="font-body text-[12.5px] font-semibold text-charcoal-900">What went wrong?</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(Object.keys(ISSUE_TYPE_LABELS) as IssueType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setType(t)}
            className={`rounded-full border px-3 py-1 font-body text-[12px] ${
              type === t
                ? 'border-chili-500 bg-chili-500/10 text-chili-600'
                : 'border-charcoal-900/15 text-charcoal-900/70'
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
        className="mt-2 w-full resize-none rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[13px] text-charcoal-900 outline-none focus:border-chili-500/40"
      />
      <div className="mt-2.5">
        <ReportPhotoPicker urls={photos} onChange={setPhotos} disabled={saving} max={4} />
      </div>
      {type === 'spoilt' && photos.length === 0 && (
        <p className="mt-1 font-body text-[11.5px] text-charcoal-900/50">A photo is required for spoilt food.</p>
      )}
      {error && <p className="mt-1.5 font-body text-[12px] text-chili-600">{error}</p>}
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={saving}
          className="rounded-full bg-chili-500 px-4 py-2 font-body text-[12px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-40"
        >
          {saving ? 'Sending…' : 'Send report'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="font-body text-[12px] text-charcoal-900/50 hover:text-charcoal-900"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}