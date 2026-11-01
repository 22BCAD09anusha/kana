import { useState, useEffect, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Clock, MapPin, ChefHat, ChevronRight, Loader2, PackageCheck, Phone, Bell, Check, X as XIcon, Navigation, KeyRound, Banknote } from 'lucide-react'
import {
  subscribeToDeliveryOrders,
  subscribeToNotifications,
  markNotificationRead,
  completeDeliveryOrder,
  updateLiveDeliveryLocation,
  acceptDeliveryOffer,
  getOrderPoints,
  fetchOrderById,
  subscribeToOrder,
  isActiveStatus,
  ORDER_STATUS_LABELS,
  type Order,
  type OrderStatus,
  type AppNotification,
} from '../lib/orderService'
import { fetchUserProfile } from '../lib/authService'
import { haversineKm } from '../lib/distance'
import { fetchRoute, buildSimulation, tripEtaMinutes, type DeliveryPhase, type LatLng } from '../lib/trip'
import type { UserProfile } from '../types'

// While developing there's one laptop and no moving scooter, so in the Vite
// dev server the partner's position is SIMULATED along the real road route
// (partner's saved location → kitchen → customer) and written to the order
// exactly like real GPS would be. In a production build, or with
// VITE_SIMULATE_PARTNER=false, the device's real GPS is used instead.
const SIMULATE_PARTNER_MOVEMENT = import.meta.env.DEV && import.meta.env.VITE_SIMULATE_PARTNER !== 'false'
// 20 → a 40-minute trip plays out in ~2 minutes. The ETA shown to the
// customer counts down with the scooter, not with the wall clock.
const SIM_SPEEDUP = 20
const SIM_TICK_MS = 3000

interface DeliveryOrdersProps {
  profile: UserProfile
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

const STATUS_STYLES: Partial<Record<OrderStatus, string>> = {
  out_for_delivery: 'bg-blue-500/10 text-blue-600 border-blue-500/30',
  completed: 'bg-green-600/10 text-green-700 border-green-600/30',
  cancelled: 'bg-charcoal-900/5 text-charcoal-900/50 border-charcoal-900/10',
}

// A pending offer paired with the order it's for — fetched lazily once the
// offer notification comes in, since the notification itself only carries
// orderId + a short message, not the full order (see fetchOrderById).
interface PendingOffer {
  notification: AppNotification
  order: Order | null
}

// Two sections live here now:
//  - "Delivery requests": unread 'delivery_offer' notifications this partner
//    hasn't acted on yet — nobody is assigned to these orders until someone
//    accepts (see notifyNearbyDeliveryPartners in orderService.ts).
//  - "Your deliveries": orders this partner has actually accepted (carries
//    their deliveryPartnerId — see subscribeToDeliveryOrders), the only ones
//    that are "theirs to do something about" going forward.
export default function DeliveryOrders({ profile }: DeliveryOrdersProps) {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [kitchensById, setKitchensById] = useState<Record<string, UserProfile>>({})
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [filter, setFilter] = useState<'active' | 'all'>('active')

  // ── "Mark delivered" panel — one order at a time ──
  // Requires the customer's OTP (and, for cash-on-delivery orders, a
  // confirmation that cash was collected) before the order can be closed
  // out. See completeDeliveryOrder in orderService.ts for the actual check.
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [otpInput, setOtpInput] = useState('')
  const [cashConfirmed, setCashConfirmed] = useState(false)
  const [completeError, setCompleteError] = useState<string | null>(null)

  // ── Pending delivery offers (not yet accepted by anyone) ──
  const [offers, setOffers] = useState<PendingOffer[]>([])
  const [respondingId, setRespondingId] = useState<string | null>(null)
  const [offerError, setOfferError] = useState<string | null>(null)

  useEffect(() => {
    const unsubscribe = subscribeToNotifications(profile.uid, (notifications) => {
      const pendingOfferNotifications = notifications.filter((n) => n.type === 'delivery_offer' && !n.read)
      setOffers((prev) =>
        pendingOfferNotifications.map((n) => {
          const existing = prev.find((o) => o.notification.id === n.id)
          return existing ?? { notification: n, order: null }
        }),
      )
    })
    return unsubscribe
  }, [profile.uid])

  // Fill in order details for any offer that doesn't have them yet.
  useEffect(() => {
    const missing = offers.filter((o) => !o.order)
    if (missing.length === 0) return
    let cancelled = false
    Promise.all(missing.map((o) => fetchOrderById(o.notification.orderId).catch(() => null))).then((results) => {
      if (cancelled) return
      setOffers((prev) =>
        prev.map((o) => {
          const i = missing.findIndex((m) => m.notification.id === o.notification.id)
          return i === -1 ? o : { ...o, order: results[i] }
        }),
      )
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offers.map((o) => o.notification.id).join(',')])

  // Live-hide offers: watch each offered order. As soon as ANOTHER partner
  // accepts it (or it's cancelled / turns out to be self-pickup) it
  // disappears from this partner's list. A decline only marks THIS
  // partner's own notification read, so other partners still see the offer.
  const offerOrderIds = offers.map((o) => o.notification.orderId).join(',')
  useEffect(() => {
    const ids = Array.from(new Set(offers.map((o) => o.notification.orderId)))
    const unsubs = ids.map((orderId) =>
      subscribeToOrder(orderId, (order) => {
        const taken = !!order?.deliveryPartnerId && order.deliveryPartnerId !== profile.uid
        const gone = !order || !isActiveStatus(order.status) || order.fulfillmentMode === 'self_pickup'
        if (!taken && !gone) return
        setOffers((prev) => {
          prev.filter((o) => o.notification.orderId === orderId).forEach((o) => markNotificationRead(o.notification.id).catch(() => {}))
          return prev.filter((o) => o.notification.orderId !== orderId)
        })
      }),
    )
    return () => unsubs.forEach((u) => u())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerOrderIds, profile.uid])

  async function handleAcceptOffer(offer: PendingOffer) {
    setRespondingId(offer.notification.id)
    setOfferError(null)
    try {
      await acceptDeliveryOffer(offer.notification.orderId, {
        uid: profile.uid,
        name: profile.name,
        phone: profile.phone,
        lat: profile.deliveryLat,
        lng: profile.deliveryLng,
      })
      await markNotificationRead(offer.notification.id).catch(() => {})
      // subscribeToDeliveryOrders below will pick up the now-assigned order
      // on its own; just drop this offer out of the pending list.
      setOffers((prev) => prev.filter((o) => o.notification.id !== offer.notification.id))
    } catch (err) {
      setOfferError(err instanceof Error ? err.message : 'Could not accept this delivery. Someone may have already taken it.')
      // It's stale either way — clear it out of the list on the next read.
      await markNotificationRead(offer.notification.id).catch(() => {})
      setOffers((prev) => prev.filter((o) => o.notification.id !== offer.notification.id))
    } finally {
      setRespondingId(null)
    }
  }

  function handleDeclineOffer(offer: PendingOffer) {
    markNotificationRead(offer.notification.id).catch(() => {})
    setOffers((prev) => prev.filter((o) => o.notification.id !== offer.notification.id))
  }

  useEffect(() => {
    setLoading(true)
    const unsubscribe = subscribeToDeliveryOrders(
      profile.uid,
      (next) => {
        setOrders(next)
        setLoading(false)
        setLoadError(null)
      },
      () => {
        setLoadError("Couldn't load your deliveries. Please try again shortly.")
        setLoading(false)
      },
    )
    return unsubscribe
  }, [profile.uid])

  // ── Live location sharing — only while something is actually out for
  // delivery, and only ever this partner's own device position. The customer
  // sees their saved text address; these updates support delivery-phase and
  // ETA calculations. watchPosition can fire many times a minute, so
  // lastSentAtRef throttles writes to preserve database and device resources.
  const lastSentAtRef = useRef<Record<string, number>>({})
  const activeDeliveryIds = useMemo(
    () => orders.filter((o) => o.status === 'out_for_delivery').map((o) => o.id).join(','),
    [orders],
  )

  const ordersRef = useRef(orders)
  ordersRef.current = orders

  // ── Simulated movement (dev) ──
  useEffect(() => {
    if (!SIMULATE_PARTNER_MOVEMENT) return
    const ids = activeDeliveryIds ? activeDeliveryIds.split(',') : []
    if (ids.length === 0) return

    let cancelled = false
    const timers: ReturnType<typeof setInterval>[] = []

    ids.forEach(async (orderId) => {
      const order = ordersRef.current.find((o) => o.id === orderId)
      if (!order) return
      const { kitchen, customer } = await getOrderPoints(order)
      if (cancelled || !customer) return

      // Resume from wherever the scooter already is (page reload mid-trip),
      // else from the partner's saved location, else from the kitchen.
      const start: LatLng | null =
        order.deliveryPartnerLat != null && order.deliveryPartnerLng != null
          ? { lat: order.deliveryPartnerLat, lng: order.deliveryPartnerLng }
          : profile.deliveryLat != null && profile.deliveryLng != null
            ? { lat: profile.deliveryLat, lng: profile.deliveryLng }
            : kitchen
      if (!start || order.deliveryPhase === 'arrived') return

      const goingToKitchen = !!kitchen && order.deliveryPhase !== 'to_customer'
      const legToKitchen = goingToKitchen ? await fetchRoute(start, kitchen!) : []
      const legToCustomer = await fetchRoute(goingToKitchen ? kitchen! : start, customer)
      if (cancelled) return

      const path = [...legToKitchen, ...legToCustomer]
      const kitchenIdx = goingToKitchen ? legToKitchen.length - 1 : -1
      // Real-time minutes for this route, played back SIM_SPEEDUP× faster.
      const routeKm = path.reduce((km, p, i) => (i === 0 ? 0 : km + haversineKm(path[i - 1].lat, path[i - 1].lng, p.lat, p.lng)), 0)
      const realSeconds = (routeKm / 25) * 3600
      const steps = Math.max(8, Math.ceil(realSeconds / SIM_SPEEDUP / (SIM_TICK_MS / 1000)))
      const sim = buildSimulation(path, kitchenIdx, steps)

      let i = 0
      const timer = setInterval(() => {
        const step = sim[i++]
        if (!step || cancelled) {
          clearInterval(timer)
          return
        }
        updateLiveDeliveryLocation(orderId, step.point.lat, step.point.lng, {
          deliveryPhase: step.phase,
          etaMinutes: step.etaMinutes,
        }).catch(() => {})
        if (step.phase === 'arrived') clearInterval(timer)
      }, SIM_TICK_MS)
      timers.push(timer)
    })

    return () => {
      cancelled = true
      timers.forEach(clearInterval)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDeliveryIds])

  // ── Real GPS (production) ──
  useEffect(() => {
    if (SIMULATE_PARTNER_MOVEMENT) return
    const ids = activeDeliveryIds ? activeDeliveryIds.split(',') : []
    if (ids.length === 0 || !('geolocation' in navigator)) return

    const LOCATION_UPDATE_INTERVAL_MS = 15000
    const points: Record<string, { kitchen: LatLng | null; customer: LatLng | null }> = {}
    const phases: Record<string, DeliveryPhase> = {}
    ids.forEach((id) => {
      const o = ordersRef.current.find((x) => x.id === id)
      if (!o) return
      phases[id] = o.deliveryPhase ?? 'to_kitchen'
      getOrderPoints(o).then((p) => { points[id] = p }).catch(() => {})
    })

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now()
        const here = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        ids.forEach((orderId) => {
          const lastSentAt = lastSentAtRef.current[orderId] ?? 0
          if (now - lastSentAt < LOCATION_UPDATE_INTERVAL_MS) return
          lastSentAtRef.current[orderId] = now

          const pt = points[orderId]
          let phase: DeliveryPhase = phases[orderId] ?? 'to_kitchen'
          if (pt?.kitchen && phase === 'to_kitchen' && haversineKm(here.lat, here.lng, pt.kitchen.lat, pt.kitchen.lng) < 0.15) phase = 'to_customer'
          if (pt?.customer && haversineKm(here.lat, here.lng, pt.customer.lat, pt.customer.lng) < 0.1) phase = 'arrived'
          phases[orderId] = phase

          updateLiveDeliveryLocation(orderId, here.lat, here.lng, {
            deliveryPhase: phase,
            etaMinutes: tripEtaMinutes({ partner: here, kitchen: pt?.kitchen ?? null, customer: pt?.customer ?? null, phase }),
          }).catch(() => {})
        })
      },
      () => {
        // Permission denied / unavailable — the customer's map just won't
        // show a live partner position.
      },
      { enableHighAccuracy: true, maximumAge: 10000 },
    )

    return () => navigator.geolocation.clearWatch(watchId)
  }, [activeDeliveryIds])

  // Kitchen name/pickup context for each order — resolved against cookId,
  // same pattern OrderHistoryPanel uses for the customer side.
  useEffect(() => {
    const cookIds = Array.from(new Set(orders.map((o) => o.cookId))).filter((id) => !kitchensById[id])
    if (cookIds.length === 0) return
    let cancelled = false
    Promise.all(cookIds.map((id) => fetchUserProfile(id).catch(() => null))).then((results) => {
      if (cancelled) return
      setKitchensById((prev) => {
        const next = { ...prev }
        results.forEach((kitchen, i) => {
          if (kitchen) next[cookIds[i]] = kitchen
        })
        return next
      })
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders.map((o) => o.cookId).join(',')])

  const visibleOrders = useMemo(
    () => (filter === 'active' ? orders.filter((o) => isActiveStatus(o.status)) : orders),
    [orders, filter],
  )

  function openConfirm(order: Order) {
    setConfirmingId(order.id)
    setOtpInput('')
    setCashConfirmed(false)
    setCompleteError(null)
  }

  function closeConfirm() {
    setConfirmingId(null)
    setCompleteError(null)
  }

  async function handleCompleteDelivery(order: Order) {
    setUpdatingId(order.id)
    setCompleteError(null)
    try {
      await completeDeliveryOrder(order.id, otpInput, cashConfirmed)
      setConfirmingId(null)
    } catch (err) {
      // Wrong OTP or "collect cash first" — keep the panel open so they can retry.
      setCompleteError(err instanceof Error ? err.message : 'Could not complete this delivery. Please try again.')
    } finally {
      setUpdatingId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-charcoal-900/40">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="rounded-2xl border border-chili-500/20 bg-chili-500/5 p-6 text-center font-body text-[14px] text-chili-600">
        {loadError}
      </div>
    )
  }

  return (
    <div>
      {/* ── Delivery requests — pending offers, nobody assigned yet ── */}
      {offers.length > 0 && (
        <div className="mb-6">
          <div className="mb-3 flex items-center gap-2">
            <Bell className="h-3.5 w-3.5 text-chili-500" />
            <p className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">
              Delivery requests · {offers.length}
            </p>
          </div>

          {offerError && (
            <p className="mb-3 font-body text-[12.5px] text-chili-600">{offerError}</p>
          )}

          <div className="space-y-3">
            <AnimatePresence initial={false}>
              {offers.map((offer) => (
                <motion.div
                  key={offer.notification.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="rounded-2xl border border-dashed border-gold-500/40 bg-gold-50/40 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-body text-[13.5px] font-semibold text-charcoal-900">
                        {offer.order ? formatCurrency(offer.order.total) : ''} {offer.order?.customerName ? `· ${offer.order.customerName}` : ''}
                      </p>
                      <p className="mt-0.5 font-body text-[12.5px] text-charcoal-900/60">{offer.notification.message}</p>
                    </div>
                    <Navigation className="h-4 w-4 shrink-0 text-gold-600" />
                  </div>

                  {offer.order && (
                    <div className="mt-2.5 flex items-start gap-1.5 font-body text-[12.5px] text-charcoal-900/70">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-chili-500" />
                      <span>Drop-off: {offer.order.deliveryAddress}</span>
                    </div>
                  )}

                  <div className="mt-3.5 flex gap-2">
                    <button
                      onClick={() => handleAcceptOffer(offer)}
                      disabled={respondingId === offer.notification.id}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gold-500 px-4 py-2 font-body text-[13px] font-semibold text-white shadow-sm transition hover:bg-gold-600 disabled:opacity-50"
                    >
                      {respondingId === offer.notification.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      Accept
                    </button>
                    <button
                      onClick={() => handleDeclineOffer(offer)}
                      disabled={respondingId === offer.notification.id}
                      className="flex items-center justify-center gap-1.5 rounded-full border border-charcoal-900/15 bg-white px-4 py-2 font-body text-[13px] font-semibold text-charcoal-900/70 transition hover:bg-cream-50 disabled:opacity-50"
                    >
                      <XIcon className="h-3.5 w-3.5" />
                      Decline
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        <p className="font-mono text-[11px] uppercase tracking-widest text-charcoal-900/50">Your deliveries</p>
        <div className="flex rounded-full border border-charcoal-900/10 bg-white p-1">
          {(['active', 'all'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-full px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-widest transition ${
                filter === f ? 'bg-gold-500 text-white shadow-sm' : 'text-charcoal-900/50 hover:text-charcoal-900'
              }`}
            >
              {f === 'active' ? 'Active' : 'All'}
            </button>
          ))}
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-charcoal-900/15 bg-white/70 px-4 py-8 text-center">
          <PackageCheck className="mx-auto h-7 w-7 text-charcoal-900/25" />
          <p className="mt-2 font-body text-[13px] font-semibold text-charcoal-900/65">No deliveries assigned yet</p>
          <p className="mt-1 font-body text-[12px] text-charcoal-900/45">
            You'll be notified here as soon as a cook marks an order out for delivery.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence initial={false}>
            {visibleOrders.map((order, i) => {
              const kitchen = kitchensById[order.cookId]
              return (
                <motion.div
                  key={order.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ delay: 0.03 * i, duration: 0.3 }}
                  className="rounded-2xl border border-charcoal-900/10 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-body text-[14px] font-semibold text-charcoal-900">
                        {order.customerName || 'Customer'} · {formatCurrency(order.total)}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 font-mono text-[10.5px] text-charcoal-900/45">
                        <Clock className="h-3 w-3" />
                        {formatTime(order.createdAt?.seconds)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[9px] font-bold uppercase tracking-wider ${STATUS_STYLES[order.status] ?? STATUS_STYLES.completed}`}
                    >
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1.5 border-t border-charcoal-900/8 pt-3">
                    <div className="flex items-start gap-1.5 font-body text-[12.5px] text-charcoal-900/70">
                      <ChefHat className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
                      <span>
                        Pickup: {kitchen?.kitchenName || kitchen?.name || 'Kitchen'}
                        {kitchen?.kitchenLocation ? ` — ${kitchen.kitchenLocation}` : ''}
                      </span>
                    </div>
                    <div className="flex items-start gap-1.5 font-body text-[12.5px] text-charcoal-900/70">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-chili-500" />
                      <span>Drop-off: {order.deliveryAddress}</span>
                    </div>
                    {kitchen?.phone && (
                      <div className="flex items-center gap-1.5 font-mono text-[11px] text-charcoal-900/45">
                        <Phone className="h-3 w-3" />
                        {kitchen.phone}
                      </div>
                    )}
                  </div>

                  {order.status === 'out_for_delivery' && (
                    <div className="mt-4">
                      {confirmingId !== order.id ? (
                        <button
                          onClick={() => openConfirm(order)}
                          className="flex items-center gap-1.5 rounded-full bg-gold-500 px-4 py-2 font-body text-[13px] font-semibold text-white shadow-sm transition hover:bg-gold-600"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                          Mark delivered
                        </button>
                      ) : (
                        <div className="rounded-xl border border-gold-500/30 bg-gold-50/40 p-3.5">
                          <label className="mb-1.5 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-widest text-charcoal-900/55">
                            <KeyRound className="h-3.5 w-3.5" />
                            Code from customer
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={otpInput}
                            onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                            placeholder="4-digit code"
                            className="w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-mono text-[15px] tracking-[0.3em] text-charcoal-900 focus:border-gold-500 focus:outline-none"
                          />

                          {order.paymentMethod === 'cod' && (
                            <label className="mt-3 flex items-center gap-2 font-body text-[12.5px] text-charcoal-900/70">
                              <input
                                type="checkbox"
                                checked={cashConfirmed}
                                onChange={(e) => setCashConfirmed(e.target.checked)}
                                className="h-4 w-4 rounded border-charcoal-900/25 text-gold-500 focus:ring-gold-500"
                              />
                              <Banknote className="h-3.5 w-3.5 text-gold-600" />
                              I've collected {formatCurrency(order.total)} cash from the customer
                            </label>
                          )}

                          {completeError && (
                            <p className="mt-2 font-body text-[12px] text-chili-600">{completeError}</p>
                          )}

                          <div className="mt-3 flex gap-2">
                            <button
                              onClick={() => handleCompleteDelivery(order)}
                              disabled={
                                updatingId === order.id ||
                                otpInput.length !== 4 ||
                                (order.paymentMethod === 'cod' && !cashConfirmed)
                              }
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gold-500 px-4 py-2 font-body text-[13px] font-semibold text-white shadow-sm transition hover:bg-gold-600 disabled:opacity-50"
                            >
                              {updatingId === order.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              Confirm delivered
                            </button>
                            <button
                              onClick={closeConfirm}
                              disabled={updatingId === order.id}
                              className="rounded-full border border-charcoal-900/15 bg-white px-4 py-2 font-body text-[13px] font-semibold text-charcoal-900/70 transition hover:bg-cream-50 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}
