import { useEffect, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, Bike, Check, KeyRound, Loader2, MapPin, Phone, Star, Store, X } from 'lucide-react'
import DeliveryMap, { type MapPoint } from './DeliveryMap'
import {
  customerHandoffCode,
  customerTrackingSteps,
  getOrderPoints,
  isSelfPickupOrder,
  subscribeToOrder,
  type Order,
  type OrderStatus,
} from '../lib/orderService'
import type { DeliveryPhase } from '../lib/trip'
import { haversineKm } from '../lib/distance'
import { rateDeliveryPartner } from '../lib/deliveryRatingService'

// Fields written after the base Order type was defined. Optional, so older
// order documents without them still work.
export type TrackedOrder = Order & {
  deliveryRated?: boolean
  deliveryRating?: number | null
}

const STAR_SLOTS = [1, 2, 3, 4, 5]

function pointFrom(lat: number | null | undefined, lng: number | null | undefined): MapPoint | null {
  return lat != null && lng != null ? { lat, lng } : null
}

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`
}

function headlineFor(status: OrderStatus, pickup: boolean, phase: DeliveryPhase | null): string {
  switch (status) {
    case 'pending':
      return 'Waiting for the kitchen to accept'
    case 'accepted':
      return 'The kitchen accepted your order'
    case 'preparing':
      return 'Your food is being prepared'
    case 'ready_for_pickup':
      return 'Ready! Head to the kitchen'
    case 'out_for_delivery':
      if (pickup) return 'Ready! Head to the kitchen'
      if (phase === 'arrived') return 'Your delivery partner has arrived'
      if (phase === 'to_customer') return 'Your food is on the way'
      return 'Your partner is heading to the kitchen'
    case 'completed':
      return pickup ? 'Picked up. Enjoy your meal!' : 'Delivered. Enjoy your meal!'
    case 'cancelled':
      return 'This order was cancelled'
    default:
      return 'Updating your order'
  }
}

// ── Main modal ───────────────────────────────────────────────────────────────

interface OrderTrackingModalProps {
  orderId: string
  onClose: () => void
}

export default function OrderTrackingModal({ orderId, onClose }: OrderTrackingModalProps) {
  const [order, setOrder] = useState<TrackedOrder | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  // Kitchen and customer coordinates looked up from the profiles, used only
  // for older orders that don't have them saved on the order.
  const [fallback, setFallback] = useState<{ kitchen: MapPoint | null; customer: MapPoint | null }>({
    kitchen: null,
    customer: null,
  })

  // Live listener: fires on every status change and every partner location update.
  useEffect(() => {
    setLoading(true)
    setFailed(false)
    return subscribeToOrder(
      orderId,
      (next) => {
        setOrder(next)
        setFailed(!next)
        setLoading(false)
      },
      () => {
        setFailed(true)
        setLoading(false)
      },
    )
  }, [orderId])

  const loadedId = order?.id ?? null
  const needsFallback = !!order && (order.kitchenLat == null || order.customerLat == null)

  useEffect(() => {
    if (!order || !needsFallback) return
    let cancelled = false
    getOrderPoints(order)
      .then((points) => {
        if (!cancelled) setFallback(points)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedId, needsFallback])

  if (loading) {
    return (
      <Overlay onClose={onClose}>
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-chili-500" />
        </div>
      </Overlay>
    )
  }

  if (failed || !order) {
    return (
      <Overlay onClose={onClose}>
        <p className="py-16 text-center font-body text-[15px] font-semibold text-charcoal-900/70">
          This order could not be loaded. Please try again.
        </p>
      </Overlay>
    )
  }

  const pickup = isSelfPickupOrder(order)
  // A pickup order should never read as "out for delivery" (same rule as CustomerOrders).
  const status: OrderStatus =
    pickup && order.status === 'out_for_delivery' ? 'ready_for_pickup' : order.status
  const phase: DeliveryPhase | null = order.deliveryPhase ?? null

  const steps = customerTrackingSteps(order)
  const stepIndex = steps.findIndex((s) => s.key === status)
  const cancelled = status === 'cancelled'
  const completed = status === 'completed'
  const onTheWay = !pickup && status === 'out_for_delivery'
  const hasPartner = !pickup && !!order.deliveryPartnerId

  const kitchenPoint = pointFrom(order.kitchenLat, order.kitchenLng) ?? fallback.kitchen
  const customerPoint = pointFrom(order.customerLat, order.customerLng) ?? fallback.customer
  const partnerPoint = pointFrom(order.deliveryPartnerLat, order.deliveryPartnerLng)

  const showMap = onTheWay && (!!partnerPoint || !!kitchenPoint || !!customerPoint)
  const distanceKm =
    partnerPoint && customerPoint
      ? haversineKm(partnerPoint.lat, partnerPoint.lng, customerPoint.lat, customerPoint.lng)
      : null

  const etaText = onTheWay
    ? phase === 'arrived'
      ? 'Arrived at your address'
      : order.etaMinutes != null
        ? `Arriving in about ${Math.max(1, Math.round(order.etaMinutes))} min`
        : null
    : null

  const handoff = customerHandoffCode(order)
  const showCode = !!handoff && (status === 'out_for_delivery' || status === 'ready_for_pickup')

  return (
    <Overlay onClose={onClose}>
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-body text-[12px] font-extrabold uppercase tracking-[0.2em] text-chili-600">
            Track order
          </p>
          <h2 className="mt-1 font-body text-[24px] font-black text-charcoal-900">
            Order #{order.id.slice(-6).toUpperCase()}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-full p-2 text-charcoal-900/70 transition hover:bg-charcoal-900/5"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Headline */}
      {!cancelled && (
        <div className="mt-5 rounded-2xl bg-charcoal-900 p-5 text-white">
          <p className="font-body text-[18px] font-extrabold leading-snug">{headlineFor(status, pickup, phase)}</p>
          {etaText && <p className="mt-1.5 font-body text-[14px] font-bold text-gold-300">{etaText}</p>}
          {distanceKm !== null && onTheWay && phase !== 'arrived' && (
            <p className="mt-1 font-body text-[13px] font-semibold text-white/70">
              {formatDistance(distanceKm)} from your address
            </p>
          )}
        </div>
      )}

      {/* Live map */}
      {showMap && (
        <div className="mt-5 h-72 overflow-hidden rounded-2xl border-2 border-charcoal-900/10 [&>div]:h-full">
          <DeliveryMap kitchen={kitchenPoint} customer={customerPoint} partner={partnerPoint} />
        </div>
      )}

      {/* Delivery partner: name and phone */}
      {hasPartner && !cancelled && (
        <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border-2 border-blue-600/20 bg-blue-50 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
              <Bike className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-body text-[11px] font-extrabold uppercase tracking-wider text-charcoal-900/60">
                Delivery partner
              </p>
              <p className="truncate font-body text-[17px] font-extrabold text-charcoal-900">
                {order.deliveryPartnerName ?? 'Assigned'}
              </p>
              <p className="font-body text-[13px] font-semibold text-charcoal-900/70">
                {order.deliveryPartnerPhone ?? 'Phone not shared'}
              </p>
            </div>
          </div>
          {order.deliveryPartnerPhone && (
            <a
              href={`tel:${order.deliveryPartnerPhone}`}
              className="flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 font-body text-[14px] font-bold text-white shadow-md transition hover:bg-blue-700"
            >
              <Phone className="h-4 w-4" />
              Call
            </a>
          )}
        </div>
      )}

      {!pickup && !hasPartner && !cancelled && !completed && (
        <div className="mt-5 rounded-2xl border-2 border-dashed border-charcoal-900/20 p-4 text-center">
          <p className="font-body text-[14px] font-semibold text-charcoal-900/70">
            Finding a delivery partner for you…
          </p>
        </div>
      )}

      {/* Handoff code */}
      {showCode && handoff && (
        <div className="mt-5 rounded-2xl border-2 border-dashed border-purple-500/40 bg-purple-500/5 px-4 py-4 text-center">
          <p className="flex items-center justify-center gap-1.5 font-body text-[12px] font-extrabold uppercase tracking-wider text-purple-700">
            <KeyRound className="h-4 w-4" />
            {handoff.kind === 'pickup' ? 'Your pickup code' : 'Share this code with your partner'}
          </p>
          <p className="mt-1.5 font-mono text-[30px] font-bold tracking-[0.4em] text-charcoal-900">
            {handoff.code}
          </p>
          <p className="mt-1 font-body text-[12px] text-charcoal-900/60">
            {handoff.kind === 'pickup'
              ? 'Show this at the kitchen to collect your order'
              : 'Your partner will ask for this before handing over the food'}
          </p>
        </div>
      )}

      {/* Progress */}
      {!cancelled && (
        <ol className="mt-6 space-y-4">
          {steps.map((step, i) => {
            const done = stepIndex >= 0 && i <= stepIndex
            const current = i === stepIndex && !completed
            return (
              <li key={step.key} className="flex items-start gap-3">
                <motion.span
                  animate={current ? { scale: [1, 1.12, 1] } : { scale: 1 }}
                  transition={current ? { repeat: Infinity, duration: 1.6 } : undefined}
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    done ? 'bg-chili-500 text-white' : 'border-2 border-charcoal-900/20 text-charcoal-900/30'
                  }`}
                >
                  {done && <Check className="h-4 w-4" strokeWidth={3} />}
                </motion.span>
                <div>
                  <p
                    className={`font-body text-[15px] ${
                      done ? 'font-extrabold text-charcoal-900' : 'font-semibold text-charcoal-900/40'
                    }`}
                  >
                    {step.label}
                  </p>
                  {current && (
                    <p className="font-body text-[12.5px] text-charcoal-900/60">{step.description}</p>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {/* Address or pickup location */}
      <div className="mt-6 flex items-start gap-3 rounded-2xl border-2 border-charcoal-900/10 bg-white p-4">
        {pickup ? (
          <Store className="mt-0.5 h-4 w-4 shrink-0 text-charcoal-900/60" />
        ) : (
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-charcoal-900/60" />
        )}
        <div>
          <p className="font-body text-[11px] font-extrabold uppercase tracking-wider text-charcoal-900/60">
            {pickup ? 'Pickup from' : 'Delivery address'}
          </p>
          <p className="mt-0.5 font-body text-[14px] font-semibold text-charcoal-900">
            {pickup ? order.kitchenLocation || 'the kitchen' : order.deliveryAddress}
          </p>
        </div>
      </div>

      {cancelled && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl bg-charcoal-900/5 p-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-charcoal-900/60" />
          <p className="font-body text-[13.5px] font-semibold text-charcoal-900/70">
            {order.paymentMethod === 'razorpay'
              ? 'This order was cancelled. Any payment will be refunded to your original payment method.'
              : 'This order was cancelled. You have not been charged.'}
          </p>
        </div>
      )}

      {/* Rating (only after a completed delivery) */}
      {completed && (
        <div className="mt-6">
          <DeliveryRatingBox order={order} />
        </div>
      )}
    </Overlay>
  )
}

// ── Delivery partner rating ──────────────────────────────────────────────────
// Shown on the tracking screen and on completed order cards. Renders nothing
// for self-pickup orders, unfinished orders, or orders with no partner.
export function DeliveryRatingBox({ order }: { order: TrackedOrder }) {
  const [stars, setStars] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const applicable = !isSelfPickupOrder(order) && order.status === 'completed' && !!order.deliveryPartnerId
  if (!applicable) return null

  const partnerName = order.deliveryPartnerName ?? 'your delivery partner'

  if (order.deliveryRated) {
    return (
      <div className="mt-3 flex items-center gap-3 rounded-xl bg-green-600/10 px-3.5 py-2.5">
        <div className="flex gap-0.5">
          {STAR_SLOTS.map((n) => (
            <Star
              key={n}
              className={`h-4 w-4 ${
                n <= (order.deliveryRating ?? 0) ? 'fill-gold-500 text-gold-500' : 'text-charcoal-900/20'
              }`}
            />
          ))}
        </div>
        <p className="font-body text-[12.5px] font-bold text-green-800">Thanks for rating {partnerName}!</p>
      </div>
    )
  }

  async function handleSubmit() {
    if (stars === 0) {
      setError('Tap a star to rate your delivery.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await rateDeliveryPartner(order, stars, comment)
      // The live order listener sets deliveryRated, which switches this box
      // to the thank-you state.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your rating.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 rounded-2xl border-2 border-gold-400/50 bg-gold-400/10 p-4">
      <p className="font-body text-[15px] font-extrabold text-charcoal-900">
        How was your delivery with {partnerName}?
      </p>
      <div className="mt-2 flex gap-1" onMouseLeave={() => setHover(0)}>
        {STAR_SLOTS.map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} star${n === 1 ? '' : 's'}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => setStars(n)}
            className="p-0.5 transition hover:scale-110"
          >
            <Star
              className={`h-8 w-8 ${n <= (hover || stars) ? 'fill-gold-500 text-gold-500' : 'text-charcoal-900/25'}`}
            />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={300}
        rows={2}
        placeholder="Anything to add? (optional)"
        className="mt-3 w-full resize-none rounded-xl border-2 border-charcoal-900/15 bg-white px-3 py-2 font-body text-[13.5px] font-semibold text-charcoal-900 outline-none focus:border-gold-500/60"
      />
      {error && <p className="mt-2 font-body text-[12.5px] font-semibold text-chili-700">{error}</p>}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={saving}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-charcoal-900 py-2.5 font-body text-[14px] font-bold text-white transition hover:bg-charcoal-800 disabled:opacity-50"
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        Submit rating
      </button>
    </div>
  )
}

// ── Overlay ──────────────────────────────────────────────────────────────────

function Overlay({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', damping: 26, stiffness: 240 }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-cream-50 p-6 shadow-2xl sm:rounded-3xl sm:p-8"
      >
        {children}
      </motion.div>
    </div>
  )
}