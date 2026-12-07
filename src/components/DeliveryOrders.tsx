import { useState, useEffect, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Clock,
  MapPin,
  ChefHat,
  ChevronRight,
  Loader2,
  PackageCheck,
  Phone,
  Bell,
  Check,
  X as XIcon,
  Navigation,
  KeyRound,
  Banknote,
} from 'lucide-react'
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
  isSelfPickupOrder,
  ORDER_STATUS_LABELS,
  type Order,
  type OrderStatus,
  type AppNotification,
} from '../lib/orderService'
import { fetchUserProfile } from '../lib/authService'
import { haversineKm } from '../lib/distance'
import { fetchRoute, buildSimulation, tripEtaMinutes, type DeliveryPhase, type LatLng } from '../lib/trip'
import DeliveryMap from './DeliveryMap'
import type { UserProfile } from '../types'

// In the Vite dev server there's no moving scooter, so the partner's position
// is simulated along the real road route. In production the device's real GPS
// is used instead (or set VITE_SIMULATE_PARTNER=false to force real GPS).
const SIMULATE_PARTNER_MOVEMENT = import.meta.env.DEV && import.meta.env.VITE_SIMULATE_PARTNER !== 'false'
const SIM_SPEEDUP = 20
const SIM_TICK_MS = 3000

const FONT_DISPLAY = "'Fraunces', Georgia, serif"

interface DeliveryOrdersProps {
  profile: UserProfile
}

interface Points {
  kitchen: LatLng | null
  customer: LatLng | null
}

interface PendingOffer {
  notification: AppNotification
  order: Order | null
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
  out_for_delivery: 'bg-blue-500/10 text-blue-700 border-blue-500/30',
  completed: 'bg-green-600/10 text-green-700 border-green-600/30',
  cancelled: 'bg-charcoal-900/5 text-charcoal-900/60 border-charcoal-900/15',
}

// Opens Google Maps directions to the customer's door.
function navigateLink(p: LatLng | null): string | null {
  return p ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : null
}

export default function DeliveryOrders({ profile }: DeliveryOrdersProps) {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'active' | 'all'>('active')
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  // Profiles for kitchens and customers, keyed by uid.
  const [profilesById, setProfilesById] = useState<Record<string, UserProfile>>({})
  const profilesRef = useRef(profilesById)
  useEffect(() => {
    profilesRef.current = profilesById
  }, [profilesById])

  // Kitchen and customer coordinates for each order, for the map.
  const [pointsById, setPointsById] = useState<Record<string, Points>>({})
  const pointsRef = useRef(pointsById)
  useEffect(() => {
    pointsRef.current = pointsById
  }, [pointsById])

  // "Mark delivered" panel
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [otpInput, setOtpInput] = useState('')
  const [cashConfirmed, setCashConfirmed] = useState(false)
  const [completeError, setCompleteError] = useState<string | null>(null)

  // Pending delivery offers
  const [offers, setOffers] = useState<PendingOffer[]>([])
  const [respondingId, setRespondingId] = useState<string | null>(null)
  const [offerError, setOfferError] = useState<string | null>(null)

  // ── Notifications: delivery offers ──
  useEffect(() => {
    return subscribeToNotifications(profile.uid, (notifications) => {
      const pending = notifications.filter((n) => n.type === 'delivery_offer' && !n.read)
      setOffers((prev) =>
        pending.map((n) => prev.find((o) => o.notification.id === n.id) ?? { notification: n, order: null }),
      )
    })
  }, [profile.uid])

  // Fill in order details for offers that don't have them yet.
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

  // Remove offers once another partner accepts them, or they're no longer active.
  const offerOrderIds = offers.map((o) => o.notification.orderId).join(',')
  useEffect(() => {
    const ids = Array.from(new Set(offers.map((o) => o.notification.orderId)))
    const unsubs = ids.map((orderId) =>
      subscribeToOrder(orderId, (order) => {
        const taken = !!order?.deliveryPartnerId && order.deliveryPartnerId !== profile.uid
        const gone = !order || !isActiveStatus(order.status) || isSelfPickupOrder(order)
        if (!taken && !gone) return
        setOffers((prev) => {
          prev
            .filter((o) => o.notification.orderId === orderId)
            .forEach((o) => markNotificationRead(o.notification.id).catch(() => {}))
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
      setOffers((prev) => prev.filter((o) => o.notification.id !== offer.notification.id))
    } catch (err) {
      setOfferError(
        err instanceof Error ? err.message : 'Could not accept this delivery. Someone may have already taken it.',
      )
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

  // ── Live list of this partner's accepted deliveries ──
  useEffect(() => {
    setLoading(true)
    return subscribeToDeliveryOrders(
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
  }, [profile.uid])

  const activeDeliveryIds = useMemo(
    () => orders.filter((o) => o.status === 'out_for_delivery').map((o) => o.id).join(','),
    [orders],
  )
  const ordersRef = useRef(orders)
  ordersRef.current = orders
  const lastSentAtRef = useRef<Record<string, number>>({})

  // ── Load kitchen and customer profiles (names, phones, locations) ──
  const profileIds = useMemo(
    () => Array.from(new Set(orders.flatMap((o) => [o.cookId, o.customerId]).filter(Boolean))),
    [orders],
  )
  const profileKey = profileIds.join(',')
  useEffect(() => {
    const missing = profileIds.filter((id) => !profilesRef.current[id])
    if (missing.length === 0) return
    let cancelled = false
    Promise.all(missing.map((id) => fetchUserProfile(id).catch(() => null))).then((results) => {
      if (cancelled) return
      setProfilesById((prev) => {
        const next = { ...prev }
        results.forEach((p, i) => {
          if (p) next[missing[i]] = p
        })
        return next
      })
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey])

  // ── Load route endpoints for each order (kitchen and customer coordinates) ──
  useEffect(() => {
    const missing = orders.filter((o) => !pointsRef.current[o.id])
    if (missing.length === 0) return
    let cancelled = false
    Promise.all(
      missing.map((o) =>
        getOrderPoints(o).catch(() => ({ kitchen: null, customer: null }) as Points),
      ),
    ).then((results) => {
      if (cancelled) return
      setPointsById((prev) => {
        const next = { ...prev }
        missing.forEach((o, i) => {
          next[o.id] = results[i]
        })
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [orders])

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
      const routeKm = path.reduce(
        (km, p, i) => (i === 0 ? 0 : km + haversineKm(path[i - 1].lat, path[i - 1].lng, p.lat, p.lng)),
        0,
      )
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
      getOrderPoints(o)
        .then((p) => {
          points[id] = p
        })
        .catch(() => {})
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
          if (pt?.kitchen && phase === 'to_kitchen' && haversineKm(here.lat, here.lng, pt.kitchen.lat, pt.kitchen.lng) < 0.15) {
            phase = 'to_customer'
          }
          if (pt?.customer && haversineKm(here.lat, here.lng, pt.customer.lat, pt.customer.lng) < 0.1) {
            phase = 'arrived'
          }
          phases[orderId] = phase

          updateLiveDeliveryLocation(orderId, here.lat, here.lng, {
            deliveryPhase: phase,
            etaMinutes: tripEtaMinutes({
              partner: here,
              kitchen: pt?.kitchen ?? null,
              customer: pt?.customer ?? null,
              phase,
            }),
          }).catch(() => {})
        })
      },
      () => {
        // Permission denied or unavailable. The customer's map won't show a live position.
      },
      { enableHighAccuracy: true, maximumAge: 10000 },
    )

    return () => navigator.geolocation.clearWatch(watchId)
  }, [activeDeliveryIds])

  const visibleOrders = useMemo(
    () => (filter === 'active' ? orders.filter((o) => isActiveStatus(o.status)) : orders),
    [orders, filter],
  )
  const activeCount = orders.filter((o) => isActiveStatus(o.status)).length

  // ── Mark delivered ──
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
      <div className="rounded-2xl border border-chili-500/30 bg-chili-500/5 p-6 text-center font-body text-[15px] font-semibold text-chili-700">
        {loadError}
      </div>
    )
  }

  return (
    <div className="space-y-10">
      {/* ── Section header: centred, the main focus ── */}
      <div className="text-center">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.25em] text-charcoal-900/60">
          Delivery workspace
        </p>
        <h2 className="mt-2 font-display text-[30px] font-medium leading-tight text-charcoal-900 sm:text-[36px]" style={{ fontFamily: FONT_DISPLAY }}>
          Upcoming deliveries
        </h2>
        <p className="mt-1 font-body text-[14px] text-charcoal-900/60">
          {activeCount === 0
            ? 'No active deliveries right now. New requests appear below.'
            : `${activeCount} active ${activeCount === 1 ? 'delivery' : 'deliveries'} on your list.`}
        </p>
      </div>

      {/* ── Delivery requests ── */}
      {offers.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-center gap-2">
            <Bell className="h-5 w-5 text-chili-600" />
            <p className="font-mono text-[12px] font-bold uppercase tracking-[0.2em] text-chili-600">
              New requests · {offers.length}
            </p>
          </div>

          {offerError && (
            <p className="text-center font-body text-[14px] font-semibold text-chili-700">{offerError}</p>
          )}

          <div className="mx-auto grid max-w-3xl gap-4">
            <AnimatePresence initial={false}>
              {offers.map((offer) => (
                <motion.div
                  key={offer.notification.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#d4531f] to-[#ea580c] p-5 text-white shadow-lg"
                >
                  <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full border-[14px] border-white/10" />

                  <div className="relative flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-white/80">
                        Delivery request
                      </p>
                      <p className="mt-1 font-display text-[24px] font-semibold leading-tight" style={{ fontFamily: FONT_DISPLAY }}>
                        {offer.order ? formatCurrency(offer.order.total) : ''}
                        {offer.order?.customerName ? ` · ${offer.order.customerName}` : ''}
                      </p>
                      <p className="mt-1 font-body text-[14px] text-white/90">{offer.notification.message}</p>
                    </div>
                    <Navigation className="h-5 w-5 shrink-0 text-white/80" />
                  </div>

                  {offer.order && (
                    <div className="relative mt-4 flex items-start gap-2 rounded-xl bg-white/15 p-3 ring-1 ring-white/25">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                      <div>
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/75">Drop-off</p>
                        <p className="font-body text-[15px] font-bold text-white">{offer.order.deliveryAddress}</p>
                      </div>
                    </div>
                  )}

                  <div className="relative mt-4 flex gap-3">
                    <button
                      onClick={() => handleAcceptOffer(offer)}
                      disabled={respondingId === offer.notification.id}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 font-body text-[15px] font-bold text-[#9a3412] shadow-md transition hover:scale-[1.02] disabled:opacity-50"
                    >
                      {respondingId === offer.notification.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      Accept
                    </button>
                    <button
                      onClick={() => handleDeclineOffer(offer)}
                      disabled={respondingId === offer.notification.id}
                      className="flex items-center justify-center gap-2 rounded-xl border-2 border-white/60 px-4 py-3 font-body text-[15px] font-bold text-white transition hover:bg-white/10 disabled:opacity-50"
                    >
                      <XIcon className="h-4 w-4" />
                      Decline
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </section>
      )}

      {/* ── Filter: centred segmented control ── */}
      <div className="flex justify-center">
        <div className="inline-flex rounded-full border border-charcoal-900/10 bg-white p-1 shadow-sm">
          {(['active', 'all'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-full px-5 py-2 font-mono text-[12px] font-bold uppercase tracking-wider transition ${
                filter === f
                  ? 'bg-charcoal-900 text-white shadow-sm'
                  : 'text-charcoal-900/65 hover:text-charcoal-900'
              }`}
            >
              {f === 'active' ? 'Active' : 'All'}
            </button>
          ))}
        </div>
      </div>

      {/* ── Delivery cards ── */}
      {visibleOrders.length === 0 ? (
        <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-charcoal-900/20 bg-white px-6 py-12 text-center">
          <PackageCheck className="mx-auto h-9 w-9 text-charcoal-900/30" />
          <p className="mt-3 font-display text-[20px] font-medium text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
            No deliveries assigned yet
          </p>
          <p className="mt-1 font-body text-[14px] text-charcoal-900/60">
            New delivery requests will appear above.
          </p>
        </div>
      ) : (
        <div className="mx-auto grid max-w-3xl gap-6">
          <AnimatePresence initial={false}>
            {visibleOrders.map((order, i) => {
              const cook = profilesById[order.cookId]
              const customer = profilesById[order.customerId]
              const points = pointsById[order.id]
              const customerPoint = points?.customer ?? null
              const kitchenPoint = points?.kitchen ?? null
              const partnerPoint =
                order.deliveryPartnerLat != null && order.deliveryPartnerLng != null
                  ? { lat: order.deliveryPartnerLat, lng: order.deliveryPartnerLng }
                  : null
              const navLink = navigateLink(customerPoint)
              const customerPhone = customer?.phone ?? null
              const showMap =
                order.status !== 'completed' && order.status !== 'cancelled' && (!!customerPoint || !!kitchenPoint)

              return (
                <motion.div
                  key={order.id}
                  layout
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ delay: 0.03 * i, duration: 0.3 }}
                  className="overflow-hidden rounded-2xl border border-charcoal-900/8 bg-white shadow-md ring-1 ring-charcoal-900/5"
                >
                  {/* Header strip */}
                  <div className="flex items-center justify-between gap-3 border-b border-charcoal-900/8 px-5 py-4">
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-charcoal-900/50">
                        Customer
                      </p>
                      <p className="truncate font-display text-[22px] font-semibold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
                        {order.customerName || customer?.name || 'Customer'}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 font-body text-[13px] text-charcoal-900/60">
                        <Clock className="h-3.5 w-3.5" />
                        {formatTime(order.createdAt?.seconds)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-[22px] font-semibold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
                        {formatCurrency(order.total)}
                      </p>
                      <span
                        className={`mt-1 inline-block rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider ${
                          STATUS_STYLES[order.status] ?? 'bg-charcoal-900/5 text-charcoal-900 border-charcoal-900/15'
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3 p-5">
                    {/* Drop-off: dark card, like the cook hero */}
                    <div className="relative overflow-hidden rounded-2xl bg-ink-950 p-5 text-white">
                      <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-gradient-to-br from-gold-400/25 to-transparent blur-2xl" />
                      <p className="relative flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">
                        <MapPin className="h-3.5 w-3.5" />
                        Deliver to
                      </p>
                      <p className="relative mt-2 font-body text-[18px] font-bold leading-snug">{order.deliveryAddress}</p>

                      <div className="relative mt-4 flex flex-wrap gap-2">
                        {customerPhone && (
                          <a
                            href={`tel:${customerPhone}`}
                            className="flex items-center gap-2 rounded-xl bg-gold-500 px-4 py-2.5 font-body text-[14px] font-bold text-charcoal-900 shadow-md transition hover:bg-gold-400"
                          >
                            <Phone className="h-4 w-4" />
                            Call customer
                          </a>
                        )}
                        {navLink && (
                          <a
                            href={navLink}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-2 rounded-xl border border-white/30 px-4 py-2.5 font-body text-[14px] font-bold text-white transition hover:bg-white/10"
                          >
                            <Navigation className="h-4 w-4" />
                            Navigate
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Pickup kitchen */}
                    <div className="flex items-start gap-3 rounded-xl border border-charcoal-900/8 bg-cream-50 p-4">
                      <ChefHat className="mt-0.5 h-4 w-4 shrink-0 text-chili-500" />
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-charcoal-900/50">
                          Pick up from
                        </p>
                        <p className="font-body text-[16px] font-bold text-charcoal-900">
                          {cook?.kitchenName || cook?.name || 'Kitchen'}
                        </p>
                        {cook?.kitchenLocation && (
                          <p className="font-body text-[14px] text-charcoal-900/65">{cook.kitchenLocation}</p>
                        )}
                        {cook?.phone && (
                          <a
                            href={`tel:${cook.phone}`}
                            className="mt-1 inline-flex items-center gap-1.5 font-body text-[14px] font-bold text-chili-600"
                          >
                            <Phone className="h-3.5 w-3.5" />
                            {cook.phone}
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Map */}
                    {showMap && (
                      <div className="h-64 overflow-hidden rounded-2xl border border-charcoal-900/10 [&>div]:h-full">
                        <DeliveryMap kitchen={kitchenPoint} customer={customerPoint} partner={partnerPoint} />
                      </div>
                    )}

                    {/* Actions */}
                    {order.status === 'out_for_delivery' && (
                      <div className="pt-1">
                        {confirmingId !== order.id ? (
                          <button
                            onClick={() => openConfirm(order)}
                            className="flex items-center gap-2 rounded-xl bg-chili-500 px-5 py-3 font-body text-[15px] font-bold text-white shadow-md transition hover:bg-chili-600"
                          >
                            <ChevronRight className="h-4 w-4" />
                            Mark delivered
                          </button>
                        ) : (
                          <div className="rounded-2xl border border-gold-500/40 bg-gold-50/60 p-4">
                            <label className="mb-2 flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-charcoal-900/70">
                              <KeyRound className="h-4 w-4" />
                              Code from customer
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              value={otpInput}
                              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                              placeholder="4-digit code"
                              className="w-full rounded-xl border border-charcoal-900/15 bg-white px-4 py-3 font-mono text-[20px] font-bold tracking-[0.35em] text-charcoal-900 focus:border-chili-500 focus:outline-none"
                            />

                            {order.paymentMethod === 'cod' && (
                              <label className="mt-4 flex items-center gap-2 font-body text-[14px] font-semibold text-charcoal-900">
                                <input
                                  type="checkbox"
                                  checked={cashConfirmed}
                                  onChange={(e) => setCashConfirmed(e.target.checked)}
                                  className="h-5 w-5 rounded border-charcoal-900/30 accent-chili-500"
                                />
                                <Banknote className="h-4 w-4 text-gold-600" />
                                I've collected {formatCurrency(order.total)} cash from the customer
                              </label>
                            )}

                            {completeError && (
                              <p className="mt-3 font-body text-[14px] font-semibold text-chili-700">{completeError}</p>
                            )}

                            <div className="mt-4 flex gap-3">
                              <button
                                onClick={() => handleCompleteDelivery(order)}
                                disabled={
                                  updatingId === order.id ||
                                  otpInput.length !== 4 ||
                                  (order.paymentMethod === 'cod' && !cashConfirmed)
                                }
                                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-chili-500 px-4 py-3 font-body text-[15px] font-bold text-white shadow-md transition hover:bg-chili-600 disabled:opacity-50"
                              >
                                {updatingId === order.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Check className="h-4 w-4" />
                                )}
                                Confirm delivered
                              </button>
                              <button
                                onClick={closeConfirm}
                                disabled={updatingId === order.id}
                                className="rounded-xl border border-charcoal-900/20 bg-white px-4 py-3 font-body text-[15px] font-bold text-charcoal-900 transition hover:bg-cream-50 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}