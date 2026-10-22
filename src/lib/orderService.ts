import { collection, doc, getDoc, updateDoc, addDoc, deleteDoc, onSnapshot, query, where, serverTimestamp, runTransaction, writeBatch, type Timestamp } from 'firebase/firestore'
import { db } from './firebase'
import type { CartLineInput } from './paymentService'
import { fetchUserProfile, fetchDeliveryPartners } from './authService'
import { haversineKm } from './distance'
import { tripEtaMinutes, minutesForRoadKm, ROAD_FACTOR, type DeliveryPhase, type LatLng } from './trip'

// ── Types ────────────────────────────────────────────────────────────────────
// Mirrors the order document paymentService.ts's backend endpoints
// (/api/orders/razorpay/verify and /api/orders/cod) create in the `orders`
// collection. That backend isn't part of this codebase, so if your actual
// field names differ, adjust the shape below to match — everything here
// only reads/writes it, never creates the doc itself.
//
// `status` is the kitchen-fulfillment status (this file), which is separate
// from the one-time payment outcome ('placed' | 'paid') recorded on the
// order at checkout — an order can be paid and still be "pending" for the
// cook to accept.
// 'ready_for_pickup' is the self-pickup counterpart to 'out_for_delivery' —
// used for the 2–5 km band where no delivery partner is assigned and the
// customer collects the order themselves (see determineFulfillmentMode).
export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'out_for_delivery'
  | 'ready_for_pickup'
  | 'completed'
  | 'cancelled'

// How an order gets from the kitchen to the customer, decided once from
// distanceKm (see determineFulfillmentMode) and then fixed for that order.
export type FulfillmentMode = 'delivery' | 'self_pickup'

export interface Order {
  id: string
  cookId: string
  customerId: string
  customerName: string | null
  cartLines: CartLineInput[]
  total: number
  deliveryAddress: string
  instructions: string | null
  paymentMethod: 'razorpay' | 'cod'
  status: OrderStatus
  createdAt: Timestamp | null
  // Straight-line km between the cook's kitchen and the customer's saved
  // location, computed once both have coordinates on file (see
  // ensureOrderFulfillmentMode). Null until that's been done, or if either
  // side never set a GPS-captured location.
  distanceKm: number | null
  // Set alongside distanceKm, from determineFulfillmentMode. Null until
  // distanceKm is known.
  fulfillmentMode: FulfillmentMode | null
  // What the customer picked at checkout. 'self_pickup' means they collect
  // the food themselves: no delivery fee, no partner is ever notified.
  // Missing/null on older orders (those fall back to the distance rule).
  fulfillmentChoice?: FulfillmentMode | null
  // Populated only for fulfillmentMode === 'delivery', once a partner
  // accepts (see acceptDeliveryOffer). Null for self-pickup orders and for
  // delivery orders that are still just offered out, not yet accepted.
  deliveryPartnerId: string | null
  deliveryPartnerName: string | null
  deliveryPartnerPhone: string | null
  // A 4-digit code generated the moment a delivery partner accepts (see
  // acceptDeliveryOffer) and shown to the customer on their order-tracking
  // screen. The partner has to ask the customer for it and enter it back in
  // (see completeDeliveryOrder) before the order can be marked delivered —
  // this is what stops a delivery being marked "done" without actually
  // reaching the right customer. Cleared back to null once used.
  deliveryOtp: string | null
  // For paymentMethod === 'cod' deliveries only: whether the partner has
  // confirmed collecting cash from the customer. Required (must be true)
  // before completeDeliveryOrder will let a COD order be marked delivered.
  // Always true for razorpay orders, since there's no cash to collect.
  cashCollected: boolean
  // The delivery partner's live GPS position while this order is
  // out_for_delivery (see updateLiveDeliveryLocation, written from
  // DeliveryOrders.tsx via the browser's geolocation watch). Null until the
  // partner's device has reported a position at least once, and whenever
  // they haven't granted location permission — the customer's tracking map
  // just falls back to a straight-line estimate in that case.
  deliveryPartnerLat: number | null
  deliveryPartnerLng: number | null
  // Snapshot of the two endpoints, written by ensureOrderFulfillmentMode so
  // the trip (ETA, partner movement) doesn't depend on profiles that can be
  // edited later. May be missing on older orders — use getOrderPoints().
  kitchenLat: number | null
  kitchenLng: number | null
  // Snapshot of the kitchen's display location for pickup directions. Optional
  // because orders created before this field was added won't have it.
  kitchenLocation?: string | null
  customerLat: number | null
  customerLng: number | null
  // Live trip state, written when the partner accepts and then on every
  // location update from DeliveryOrders.tsx. etaMinutes = minutes until the
  // food reaches the customer, counting down as the partner moves.
  etaMinutes: number | null
  // Initial estimated delivery timestamp, captured once when a partner accepts
  // so admin delay checks are not reset by each live countdown update.
  etaDeadlineAt?: number | null
  deliveryPhase: DeliveryPhase | null
  // Set when the customer cancels (see cancelOrderByCustomer).
  cancelledBy?: 'customer' | 'cook' | null
  refundStatus?: 'not_required' | 'pending' | 'processed' | null
  // Set once the customer has reviewed this order (see submitReview).
  reviewed?: boolean
  reviewRating?: number | null
}

// Ordered so index+1 is always "what happens next" for a delivery order.
export const ORDER_STATUS_FLOW: OrderStatus[] = ['pending', 'accepted', 'preparing', 'out_for_delivery', 'completed']

// Self-pickup orders skip the delivery-partner leg entirely.
export const SELF_PICKUP_STATUS_FLOW: OrderStatus[] = ['pending', 'accepted', 'preparing', 'ready_for_pickup', 'completed']

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'New order',
  accepted: 'Accepted',
  preparing: 'Preparing',
  out_for_delivery: 'Out for delivery',
  ready_for_pickup: 'Ready for pickup',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

// What tapping the single "advance" action on an order should move it to
// next, or null once it's done (completed/cancelled — nothing further for
// the cook to do). fulfillmentMode picks which flow applies once the order
// is past "accepted"; before a mode is known, orders follow the default
// (delivery) flow, same as always.
export function nextStatus(current: OrderStatus, fulfillmentMode?: FulfillmentMode | null): OrderStatus | null {
  const flow = fulfillmentMode === 'self_pickup' ? SELF_PICKUP_STATUS_FLOW : ORDER_STATUS_FLOW
  const idx = flow.indexOf(current)
  if (idx === -1 || idx === flow.length - 1) return null
  return flow[idx + 1]
}

export function isActiveStatus(status: OrderStatus): boolean {
  return status !== 'completed' && status !== 'cancelled'
}

// ── Distance & fulfillment mode ───────────────────────────────────────────────
// Distance rule (see KANA's delivery-distance policy):
//   < 2 km  → delivery, offered to nearby partners
//   2–5 km  → self-pickup ONLY — no delivery partner is ever assigned
//   > 5 km  → delivery required
// So only the 2–5 km band is 'self_pickup'; both ends of the range fall
// back to 'delivery'.
export function determineFulfillmentMode(distanceKm: number): FulfillmentMode {
  return distanceKm >= 2 && distanceKm <= 5 ? 'self_pickup' : 'delivery'
}

// Backfills distanceKm + fulfillmentMode on an order the first time it's
// needed (called from CookOrders right before showing the action button).
// Does nothing if already set, or if either party never captured GPS
// coordinates for their location — in that case the order just stays on
// the default delivery flow, same as before this feature existed.
export async function ensureOrderFulfillmentMode(order: Order): Promise<Order> {
  if (order.fulfillmentChoice === 'self_pickup' || order.fulfillmentMode === 'self_pickup') {
    const hasKitchenCoordinates = order.kitchenLat != null && order.kitchenLng != null
    const hasKitchenLocation = !!order.kitchenLocation?.trim()
    if (order.fulfillmentMode === 'self_pickup' && (hasKitchenCoordinates || hasKitchenLocation)) return order

    const cook = await fetchUserProfile(order.cookId)
    const snapshot = {
      ...(!hasKitchenCoordinates && cook?.kitchenLat != null && cook.kitchenLng != null
        ? { kitchenLat: cook.kitchenLat, kitchenLng: cook.kitchenLng }
        : {}),
      ...(!hasKitchenCoordinates && !hasKitchenLocation && cook?.kitchenLocation
        ? { kitchenLocation: cook.kitchenLocation }
        : {}),
    }
    const updates = { fulfillmentMode: 'self_pickup' as const, ...snapshot }
    await updateDoc(doc(db, 'orders', order.id), updates)
    return { ...order, ...updates }
  }
  if (order.fulfillmentMode != null && order.distanceKm != null) return order

  const [cook, customer] = await Promise.all([
    fetchUserProfile(order.cookId),
    fetchUserProfile(order.customerId),
  ])

  if (!cook?.kitchenLat || !cook?.kitchenLng || !customer?.savedLat || !customer?.savedLng) {
    return order // no coordinates on one side or the other — leave ungraded, defaults to delivery flow
  }

  const distanceKm = haversineKm(cook.kitchenLat, cook.kitchenLng, customer.savedLat, customer.savedLng)
  const fulfillmentMode = determineFulfillmentMode(distanceKm)

  const snapshot = {
    kitchenLat: cook.kitchenLat,
    kitchenLng: cook.kitchenLng,
    kitchenLocation: cook.kitchenLocation,
    customerLat: customer.savedLat,
    customerLng: customer.savedLng,
  }
  await updateDoc(doc(db, 'orders', order.id), { distanceKm, fulfillmentMode, ...snapshot })
  return { ...order, distanceKm, fulfillmentMode, ...snapshot }
}

// ── Delivery partner matching ──────────────────────────────────────────────────
// Distance rule: only delivery partners within this radius of the kitchen
// are told about a new delivery at all. Straight-line km (see distance.ts),
// same "good enough, not routing-grade" caveat as the self-pickup band check.
const DELIVERY_OFFER_RADIUS_KM = 5

// true  → a partner outside the radius is NEVER offered the order (use this
//         in production; the cook gets an error if nobody is close).
// false → if nobody is inside the radius, the order is still offered to the
//         closest registered partners rather than stranding it. Handy while
//         testing with a single delivery partner. The offer text always shows
//         how far the pickup is, so a far partner can see it and decline.
const STRICT_NEARBY_ONLY = true

// Thrown by notifyNearbyDeliveryPartners when there is simply nobody to offer
// the delivery to (no partners registered, or none within the radius). The
// cook screen catches this specific error and switches the order to
// self-pickup instead of leaving it stuck on "Mark out for delivery".
export class NoDeliveryPartnerError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NoDeliveryPartnerError'
  }
}

// Called once a cook marks an order out for delivery. Nobody is assigned
// yet — this pushes a 'delivery_offer' notification to delivery partners
// near the kitchen, nearest first. The order's deliveryPartnerId stays null
// until one of them taps "Accept" (see acceptDeliveryOffer) — first wins.
export async function notifyNearbyDeliveryPartners(order: Order): Promise<{ notifiedCount: number }> {
  // Hard guard: self-pickup orders (2–5 km band) must never reach a partner,
  // no matter which screen calls this.
  const graded = await ensureOrderFulfillmentMode(order)
  if (graded.fulfillmentMode === 'self_pickup') {
    throw new Error('This order is self-pickup — no delivery partner is assigned.')
  }
  order = graded

  const [cook, customerProfile, partners] = await Promise.all([
    fetchUserProfile(order.cookId),
    fetchUserProfile(order.customerId).catch(() => null),
    fetchDeliveryPartners(),
  ])
  if (partners.length === 0) {
    throw new NoDeliveryPartnerError('No delivery partners are registered yet.')
  }

  const kitchen: LatLng | null =
    cook?.kitchenLat != null && cook?.kitchenLng != null ? { lat: cook.kitchenLat, lng: cook.kitchenLng } : null
  const customer: LatLng | null =
    order.customerLat != null && order.customerLng != null
      ? { lat: order.customerLat, lng: order.customerLng }
      : customerProfile?.savedLat != null && customerProfile?.savedLng != null
        ? { lat: customerProfile.savedLat, lng: customerProfile.savedLng }
        : null

  if (!kitchen) {
    throw new Error("This kitchen has no pinned location, so nearby partners can't be matched. Set the kitchen location first.")
  }

  const ranked = partners
    .map((p) => {
      const here: LatLng | null = p.deliveryLat != null && p.deliveryLng != null ? { lat: p.deliveryLat, lng: p.deliveryLng } : null
      const pickupKm = kitchen && here ? haversineKm(kitchen.lat, kitchen.lng, here.lat, here.lng) : null
      return { p, here, pickupKm }
    })
    .sort((x, y) => (x.pickupKm ?? Infinity) - (y.pickupKm ?? Infinity))

  const nearby = kitchen ? ranked.filter((x) => x.pickupKm != null && x.pickupKm <= DELIVERY_OFFER_RADIUS_KM) : ranked
  const toNotify = nearby.length > 0 ? nearby : STRICT_NEARBY_ONLY ? [] : ranked
  if (toNotify.length === 0) {
    throw new NoDeliveryPartnerError(`No delivery partner is within ${DELIVERY_OFFER_RADIUS_KM} km of this kitchen right now.`)
  }

  const pickupLabel = formatShortAddress(cook?.kitchenName || cook?.kitchenLocation || 'the kitchen')
  await Promise.all(
    toNotify.map(({ p, here, pickupKm }) => {
      const eta = tripEtaMinutes({ partner: here, kitchen, customer, phase: 'to_kitchen' })
      const parts = [
        `Delivery available: pickup at ${pickupLabel}`,
        pickupKm != null ? `${pickupKm.toFixed(1)} km from you` : null,
        eta != null ? `~${eta} min to deliver` : null,
        formatCurrencyForNotification(order.total),
      ].filter(Boolean)
      return notifyUser(p.uid, order.id, 'delivery_offer', parts.join(' · '))
    }),
  )

  return { notifiedCount: toNotify.length }
}

// Delivery partner taps "Accept" on a delivery_offer notification. First to
// accept wins: this runs as a transaction so two partners tapping at nearly
// the same moment can't both end up assigned. Throws if the order was
// already claimed by someone else (or cancelled) by the time this runs —
// the caller should mark the offer notification read either way so it
// disappears from that partner's list.
export async function acceptDeliveryOffer(
  orderId: string,
  partner: { uid: string; name: string | null; phone: string | null; lat?: number | null; lng?: number | null },
): Promise<Order> {
  const orderRef = doc(db, 'orders', orderId)

  const updatedOrder = await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef)
    if (!snap.exists()) throw new Error('This order no longer exists.')
    const current = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) }

    if (current.deliveryPartnerId) {
      throw new Error(
        current.deliveryPartnerId === partner.uid
          ? 'You already accepted this delivery.'
          : 'Another delivery partner already accepted this one.',
      )
    }
    if (!isActiveStatus(current.status)) {
      throw new Error('This order is no longer active.')
    }
    if (current.fulfillmentMode === 'self_pickup' || current.fulfillmentChoice === 'self_pickup') {
      throw new Error('This order is self-pickup — no delivery needed.')
    }

    const updates = {
      deliveryPartnerId: partner.uid,
      deliveryPartnerName: partner.name,
      deliveryPartnerPhone: partner.phone,
      deliveryOtp: generateDeliveryOtp(),
      cashCollected: current.paymentMethod === 'cod' ? false : true,
    }
    tx.update(orderRef, updates)
    return { ...current, ...updates }
  })

  // Best-effort: quote the customer an ETA and drop the scooter on the map at
  // the partner's saved location right away. The assignment already succeeded.
  let result: Order = updatedOrder
  try {
    const { kitchen, customer } = await getOrderPoints(updatedOrder)
    const start: LatLng | null = partner.lat != null && partner.lng != null ? { lat: partner.lat, lng: partner.lng } : null
    const etaMinutes = tripEtaMinutes({ partner: start, kitchen, customer, phase: 'to_kitchen' })
    const tripState = {
      etaMinutes,
      deliveryPhase: 'to_kitchen' as DeliveryPhase,
      ...(start ? { deliveryPartnerLat: start.lat, deliveryPartnerLng: start.lng } : {}),
      ...(typeof etaMinutes === 'number' ? { etaDeadlineAt: Date.now() + etaMinutes * 60_000 } : {}),
    }
    await updateDoc(orderRef, tripState)
    result = { ...updatedOrder, ...tripState }
  } catch {
    // no ETA/position yet — the first live location update fills it in
  }

  // Best-effort — the assignment itself already succeeded above.
  notifyUser(updatedOrder.cookId, orderId, 'delivery_assigned', `${partner.name ?? 'A delivery partner'} accepted the delivery for ${formatShortAddress(updatedOrder.deliveryAddress)}`).catch(() => {})

  return result
}

// Delivery partner taps "Mark delivered". Unlike updateOrderStatus (a thin,
// trusting wrapper used by the cook for every other transition), this one
// actually checks something before writing:
//   - the code the partner typed in must match the OTP the customer was
//     shown (see acceptDeliveryOffer) — proves the handoff happened at the
//     right doorstep, not just that someone tapped a button
//   - for paymentMethod === 'cod' orders, cash must have been collected
// Runs as a transaction so a partner can't slip past the OTP/cash check by
// racing two taps, and so the check always runs against the OTP actually
// stored on the order right now, not a possibly-stale copy in the UI.
export async function completeDeliveryOrder(
  orderId: string,
  enteredOtp: string,
  cashCollected: boolean,
): Promise<void> {
  const orderRef = doc(db, 'orders', orderId)

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef)
    if (!snap.exists()) throw new Error('This order no longer exists.')
    const current = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) }

    if (!isActiveStatus(current.status)) {
      throw new Error('This order is already closed.')
    }
    if (!current.deliveryOtp || current.deliveryOtp !== enteredOtp.trim()) {
      throw new Error('That code doesn’t match. Ask the customer for the code on their order screen.')
    }
    if (current.paymentMethod === 'cod' && !cashCollected) {
      throw new Error('Confirm you’ve collected the cash before marking this delivered.')
    }

    tx.update(orderRef, {
      status: 'completed' as OrderStatus,
      cashCollected: current.paymentMethod === 'cod' ? cashCollected : true,
      deliveryOtp: null, // used — no reason to keep it around
      updatedAt: serverTimestamp(),
    })
  })
}

// ── Self pickup ───────────────────────────────────────────────────────────────
// True if the customer is collecting this order themselves — either because
// they chose "Self pickup" at checkout, or because the distance rule graded
// it that way. No delivery partner is ever involved in these orders.
export function isSelfPickupOrder(order: Pick<Order, 'fulfillmentMode' | 'fulfillmentChoice'>): boolean {
  return order.fulfillmentMode === 'self_pickup' || order.fulfillmentChoice === 'self_pickup'
}

// Cook taps "Mark ready for pickup". Moves the order to 'ready_for_pickup'
// and generates the 4-digit pickup code the customer sees on their tracking
// screen (stored in deliveryOtp, same field the delivery handoff uses — an
// order is only ever one or the other). No delivery partner is notified.
export async function markReadyForPickup(orderId: string): Promise<void> {
  const orderRef = doc(db, 'orders', orderId)
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef)
    if (!snap.exists()) throw new Error('This order no longer exists.')
    const current = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) }

    if (!isActiveStatus(current.status)) throw new Error('This order is already closed.')
    if (current.status === 'ready_for_pickup') return // already done — keep the same code

    tx.update(orderRef, {
      status: 'ready_for_pickup' as OrderStatus,
      fulfillmentMode: 'self_pickup' as FulfillmentMode,
      deliveryOtp: current.deliveryOtp ?? generateDeliveryOtp(),
      cashCollected: current.paymentMethod === 'cod' ? false : true,
      updatedAt: serverTimestamp(),
    })
  })
}

// Cook enters the code the customer shows them (and, for cash orders,
// confirms they took the money) before the order can be closed as picked
// up. Same checks as completeDeliveryOrder, just for the pickup counter.
export async function completePickupOrder(
  orderId: string,
  enteredOtp: string,
  cashCollected: boolean,
): Promise<void> {
  const orderRef = doc(db, 'orders', orderId)

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef)
    if (!snap.exists()) throw new Error('This order no longer exists.')
    const current = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) }

    if (!isActiveStatus(current.status)) throw new Error('This order is already closed.')
    if (!current.deliveryOtp || current.deliveryOtp !== enteredOtp.trim()) {
      throw new Error('That code doesn’t match. Ask the customer for the pickup code on their order screen.')
    }
    if (current.paymentMethod === 'cod' && !cashCollected) {
      throw new Error('Confirm you’ve collected the cash before handing over the order.')
    }

    tx.update(orderRef, {
      status: 'completed' as OrderStatus,
      cashCollected: current.paymentMethod === 'cod' ? cashCollected : true,
      deliveryOtp: null,
      updatedAt: serverTimestamp(),
    })
  })
}

// ── Customer tracking helpers (used by OrderHistoryPanel) ────────────────────
export interface TrackingStep {
  key: string
  label: string
  description: string
}

// Step list shown on the customer's tracking screen. Delivery and self-pickup
// are both 5 steps long so the panel's STATUS_INDEX works for either.
export function customerTrackingSteps(
  order: Pick<Order, 'fulfillmentMode' | 'fulfillmentChoice'>,
): TrackingStep[] {
  if (isSelfPickupOrder(order)) {
    return [
      { key: 'pending', label: 'Order placed', description: 'Waiting for the kitchen to accept' },
      { key: 'accepted', label: 'Accepted', description: 'The kitchen has accepted your order' },
      { key: 'preparing', label: 'Preparing', description: 'Your food is being cooked' },
      { key: 'ready_for_pickup', label: 'Ready for pickup', description: 'Head over and show your pickup code' },
      { key: 'completed', label: 'Picked up', description: 'Enjoy your meal!' },
    ]
  }
  return [
    { key: 'pending', label: 'Order placed', description: 'Waiting for the kitchen to accept' },
    { key: 'accepted', label: 'Accepted', description: 'The kitchen has accepted your order' },
    { key: 'preparing', label: 'Preparing', description: 'Your food is being cooked' },
    { key: 'out_for_delivery', label: 'Out for delivery', description: 'Your delivery partner is on the way' },
    { key: 'completed', label: 'Delivered', description: 'Enjoy your meal!' },
  ]
}

// The code the customer shows at pickup / tells the delivery partner.
// Stored in deliveryOtp; it only exists at the right stage and is cleared
// when the order is completed.
export function customerHandoffCode(
  order: Order,
): { kind: 'pickup' | 'delivery'; code: string } | null {
  if (!order.deliveryOtp) return null
  if (order.status === 'completed' || order.status === 'cancelled') return null
  return { kind: isSelfPickupOrder(order) ? 'pickup' : 'delivery', code: order.deliveryOtp }
}

// Deletes the shared order document (also removes it from the cook's list).
// Needs the `allow delete` rule on /orders in firestore.rules.
export async function deleteOrder(orderId: string): Promise<void> {
  await deleteDoc(doc(db, 'orders', orderId))
}

// ── Customer cancellation (within a short window) ────────────────────────────
// A customer may cancel on their own only for the first CANCEL_WINDOW_SECONDS
// after placing the order, and only before the food has left the kitchen.
// Cancelling just flips the order to 'cancelled' and records how any money
// should go back (refundStatus). The actual Razorpay refund CANNOT be issued
// from the browser (it needs your Razorpay secret key) — your backend should
// watch for orders with refundStatus === 'pending' (or expose a
// /api/orders/refund endpoint you call after this) and call Razorpay's refund
// API, then set refundStatus to 'processed'.
export const CANCEL_WINDOW_SECONDS = 120
const CUSTOMER_CANCELLABLE: OrderStatus[] = ['pending']

export type RefundStatus = 'not_required' | 'pending' | 'processed'

export function cancelSecondsLeft(order: Pick<Order, 'createdAt' | 'status'>, nowMs: number = Date.now()): number {
  if (!order.createdAt || !CUSTOMER_CANCELLABLE.includes(order.status)) return 0
  const elapsed = nowMs / 1000 - order.createdAt.seconds
  return Math.max(0, Math.ceil(CANCEL_WINDOW_SECONDS - elapsed))
}

export function canCustomerCancel(order: Pick<Order, 'createdAt' | 'status'>, nowMs: number = Date.now()): boolean {
  return cancelSecondsLeft(order, nowMs) > 0
}

// What to tell the customer after cancelling — depends on HOW THEY PAID, not
// on delivery vs self-pickup. (Self-pickup + paid online = refunded exactly
// like delivery; self-pickup + pay-at-counter = nothing was paid.)
export function refundMessageFor(order: Pick<Order, 'paymentMethod'>): string {
  return order.paymentMethod === 'razorpay'
    ? 'Your order is cancelled. Since you paid online, the full amount will be refunded to your original payment method within 2–5 working days.'
    : 'Your order is cancelled. You hadn’t paid anything (cash on delivery / pay at pickup), so there is nothing to refund and nothing to pay.'
}

export async function cancelOrderByCustomer(orderId: string): Promise<{ refundStatus: RefundStatus }> {
  const orderRef = doc(db, 'orders', orderId)
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef)
    if (!snap.exists()) throw new Error('This order no longer exists.')
    const current = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) }

    if (current.status === 'cancelled') throw new Error('This order is already cancelled.')
    if (!CUSTOMER_CANCELLABLE.includes(current.status)) {
      throw new Error('Once the kitchen accepts your order, it can no longer be cancelled.')
    }
    if (!canCustomerCancel(current)) {
      throw new Error('The 2-minute cancellation window has passed. Please contact the kitchen.')
    }

    const refundStatus: RefundStatus = current.paymentMethod === 'razorpay' ? 'pending' : 'not_required'
    tx.update(orderRef, {
      status: 'cancelled' as OrderStatus,
      cancelledBy: 'customer',
      cancelledAt: serverTimestamp(),
      refundStatus,
      deliveryOtp: null,
      updatedAt: serverTimestamp(),
    })
    return { refundStatus }
  })
}

// ── Customer reviews → cook rating ───────────────────────────────────────────
// One review per order (the review document's id IS the order id, so a second
// submit can't create a duplicate). Submitting runs one transaction that:
//   1. creates reviews/{orderId}
//   2. marks the order as reviewed (so the UI can show "You rated ★4")
//   3. updates the cook's profile aggregate: ratingSum, ratingCount, and the
//      rating / reviewCount fields the rest of the app already displays
// The first real review replaces the old self-reported rating/reviewCount.
export interface Review {
  id: string
  orderId: string
  cookId: string
  customerId: string
  customerName: string | null
  rating: number
  comment: string
  createdAt: Timestamp | null
  // Photos the customer attached (e.g. of spoilt food), as Cloudinary URLs.
  imageUrls?: string[]
  // The kitchen's reply to this review (see replyToReview).
  cookReply?: string | null
  cookReplyAt?: Timestamp | null
}

export async function submitReview(
  order: Pick<Order, 'id' | 'cookId' | 'customerId' | 'customerName' | 'status'>,
  rating: number,
  comment: string,
  imageUrls: string[] = [],
): Promise<void> {
  if (order.status !== 'completed') throw new Error('You can review an order once it is completed.')
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Please choose a rating from 1 to 5 stars.')

  // Orders don't always carry the customer's name, so fall back to their
  // profile — otherwise the kitchen only ever sees "Customer".
  const customerName =
    order.customerName ?? (await fetchUserProfile(order.customerId).catch(() => null))?.name ?? null

  const reviewRef = doc(db, 'reviews', order.id)
  const orderRef = doc(db, 'orders', order.id)
  const cookRef = doc(db, 'users', order.cookId)

  await runTransaction(db, async (tx) => {
    const [reviewSnap, cookSnap] = await Promise.all([tx.get(reviewRef), tx.get(cookRef)])
    if (reviewSnap.exists()) throw new Error('You have already reviewed this order.')
    if (!cookSnap.exists()) throw new Error('This kitchen no longer exists.')

    const cook = cookSnap.data() as { ratingSum?: number; ratingCount?: number }
    const ratingSum = (cook.ratingSum ?? 0) + rating
    const ratingCount = (cook.ratingCount ?? 0) + 1

    tx.set(reviewRef, {
      orderId: order.id,
      cookId: order.cookId,
      customerId: order.customerId,
      customerName,
      rating,
      comment: comment.trim().slice(0, 500),
      imageUrls: imageUrls.slice(0, 3),
      createdAt: serverTimestamp(),
    })
    tx.update(orderRef, { reviewed: true, reviewRating: rating, updatedAt: serverTimestamp() })
    tx.update(cookRef, {
      ratingSum,
      ratingCount,
      rating: Math.round((ratingSum / ratingCount) * 10) / 10,
      reviewCount: ratingCount,
      lastReviewId: order.id,
    })
  })
}

// ── Order issues (spoilt food, wrong item…) → KANA support ───────────────────
// One issue per order (doc id = order id). KANA support reviews customer
// reports and decides whether a refund or other resolution is appropriate.
// Approving a refund on an ONLINE-paid order sets order.refundStatus to
// 'pending' — same flag cancelOrderByCustomer uses — so your backend's
// Razorpay refund job picks it up. A browser can't issue Razorpay refunds.
// For cash orders, KANA support requests payment details from the customer.
export type IssueType = 'spoilt' | 'wrong_item' | 'missing_item' | 'other'
export type IssueStatus = 'open' | 'refund_approved' | 'rejected' | 'resolved'

export const ISSUE_TYPE_LABELS: Record<IssueType, string> = {
  spoilt: 'Food was spoilt',
  wrong_item: 'Wrong item',
  missing_item: 'Item missing',
  other: 'Something else',
}
export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  open: 'Reported — waiting for KANA support',
  refund_approved: 'Refund approved',
  rejected: 'KANA support declined',
  resolved: 'Resolved',
}
// How long after ordering a customer can still report a problem.
export const ISSUE_WINDOW_HOURS = 48

export interface OrderIssue {
  id: string
  orderId: string
  cookId: string
  customerId: string
  customerName: string | null
  type: IssueType
  description: string
  imageUrls: string[]
  total: number
  paymentMethod: 'razorpay' | 'cod'
  status: IssueStatus
  adminResponse?: string | null
  createdAt: Timestamp | null
  resolvedAt?: Timestamp | null
}

export function canReportIssue(order: Pick<Order, 'status' | 'createdAt'>, nowMs: number = Date.now()): boolean {
  if (order.status !== 'completed') return false
  if (!order.createdAt) return true
  return nowMs / 1000 - order.createdAt.seconds < ISSUE_WINDOW_HOURS * 3600
}

export async function submitIssue(
  order: Pick<Order, 'id' | 'cookId' | 'customerId' | 'customerName' | 'status' | 'total' | 'paymentMethod'>,
  type: IssueType,
  description: string,
  imageUrls: string[] = [],
): Promise<void> {
  if (order.status !== 'completed') throw new Error('You can report a problem once the order is completed.')
  const text = description.trim()
  if (text.length < 10) throw new Error('Please describe the problem (at least a few words).')
  if (type === 'spoilt' && imageUrls.length === 0) throw new Error('Please attach a photo of the spoilt food.')

  const customerName =
    order.customerName ?? (await fetchUserProfile(order.customerId).catch(() => null))?.name ?? null

  const batch = writeBatch(db)
  batch.set(doc(db, 'issues', order.id), {
    orderId: order.id,
    cookId: order.cookId,
    customerId: order.customerId,
    customerName,
    type,
    description: text.slice(0, 1000),
    imageUrls: imageUrls.slice(0, 4),
    total: order.total,
    paymentMethod: order.paymentMethod,
    status: 'open' as IssueStatus,
    createdAt: serverTimestamp(),
  })
  await batch.commit() // a second report for the same order is rejected by the rules (doc id = order id)
}

export function subscribeToCustomerIssues(
  customerId: string,
  onChange: (issues: OrderIssue[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const q = query(collection(db, 'issues'), where('customerId', '==', customerId))
  return onSnapshot(
    q,
    (snap) => {
      const issues = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderIssue, 'id'>) }))
      issues.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      onChange(issues)
    },
    onError,
  )
}

// Live list of a kitchen's reviews, newest first (for the cook's dashboard).
export function subscribeToCookReviews(
  cookId: string,
  onChange: (reviews: Review[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const q = query(collection(db, 'reviews'), where('cookId', '==', cookId))
  return onSnapshot(
    q,
    (snap) => {
      const reviews = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))
      reviews.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      onChange(reviews)
    },
    (err) => onError?.(err),
  )
}

// Live list of reviews the customer has left, including any kitchen replies.
export function subscribeToCustomerReviews(
  customerId: string,
  onChange: (reviews: Review[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const q = query(collection(db, 'reviews'), where('customerId', '==', customerId))
  return onSnapshot(
    q,
    (snap) => {
      const reviews = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))
      reviews.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      onChange(reviews)
    },
    onError,
  )
}

// Kitchen replies to (or edits its reply on) a customer review. Only the
// reply fields are written; the Firestore rules allow nothing else.
export async function replyToReview(reviewId: string, text: string): Promise<void> {
  const reply = text.trim().slice(0, 500)
  if (!reply) throw new Error('Please write a reply first.')
  await updateDoc(doc(db, 'reviews', reviewId), { cookReply: reply, cookReplyAt: serverTimestamp() })
}

// ── Live delivery-partner location (for the customer's tracking map) ──────────
// Written from DeliveryOrders.tsx on a throttled interval while the partner
// has this order out_for_delivery — see the geolocation watch there. Plain
// best-effort write: a failed or missed update just means the customer's
// map doesn't move this tick, nothing else in the order flow depends on it.
export async function updateLiveDeliveryLocation(
  orderId: string,
  lat: number,
  lng: number,
  trip: { deliveryPhase?: DeliveryPhase; etaMinutes?: number | null } = {},
): Promise<void> {
  await updateDoc(doc(db, 'orders', orderId), { deliveryPartnerLat: lat, deliveryPartnerLng: lng, ...trip })
}

// Kitchen + customer coordinates for an order: the snapshot on the order if
// it has one, otherwise looked up from the two profiles (older orders).
export async function getOrderPoints(order: Order): Promise<{ kitchen: LatLng | null; customer: LatLng | null }> {
  let kitchen: LatLng | null = order.kitchenLat != null && order.kitchenLng != null ? { lat: order.kitchenLat, lng: order.kitchenLng } : null
  let customer: LatLng | null = order.customerLat != null && order.customerLng != null ? { lat: order.customerLat, lng: order.customerLng } : null
  if (!kitchen) {
    const cook = await fetchUserProfile(order.cookId).catch(() => null)
    if (cook?.kitchenLat != null && cook?.kitchenLng != null) kitchen = { lat: cook.kitchenLat, lng: cook.kitchenLng }
  }
  if (!customer) {
    const c = await fetchUserProfile(order.customerId).catch(() => null)
    if (c?.savedLat != null && c?.savedLng != null) customer = { lat: c.savedLat, lng: c.savedLng }
  }
  return { kitchen, customer }
}

// Re-exported so OrderHistoryPanel.tsx can work out "how far away is the
// partner right now" without needing to know about distance.ts directly —
// same helper acceptDeliveryOffer's matching logic and ensureOrderFulfillmentMode
// already use elsewhere in this file.
export { haversineKm } from './distance'
export { tripEtaMinutes, deliveryFeeForKm, type DeliveryPhase } from './trip'

// Straight-line-distance ETA — there's no routing/traffic API wired up here,
// so this is deliberately a rough estimate, same "good enough, not
// routing-grade" caveat as DELIVERY_OFFER_RADIUS_KM and the self-pickup
// distance band above. 18 km/h is a rough average for city delivery
// (scooter/bike, with stops) — adjust if that doesn't match reality.
// Now shares the speed + road-factor assumptions in trip.ts. Prefer
// order.etaMinutes (live, includes the kitchen leg) over calling this.
export function estimateEtaMinutes(straightLineKm: number): number {
  return Math.max(2, minutesForRoadKm(straightLineKm * ROAD_FACTOR))
}

// Live listener on one order. Used by delivery partners so an offer vanishes
// the moment another partner accepts it (or the order is cancelled).
export function subscribeToOrder(
  orderId: string,
  onChange: (order: Order | null) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    doc(db, 'orders', orderId),
    (snap) => onChange(snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } : null),
    (err) => onError?.(err),
  )
}

// ── Fetch a single order (used to show offer details before accepting) ────────
export async function fetchOrderById(orderId: string): Promise<Order | null> {
  const snap = await getDoc(doc(db, 'orders', orderId))
  if (!snap.exists()) return null
  return { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) }
}

// Simple 4-digit code — this only needs to be hard to guess by chance in a
// single doorstep handoff, not cryptographically secure.
function generateDeliveryOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000))
}

function formatShortAddress(address: string): string {
  return address.split(',').slice(0, 2).join(',').trim()
}

function formatCurrencyForNotification(n: number): string {
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

// ── Live order feed for a cook ────────────────────────────────────────────────
// A real-time listener (not a one-off fetch) so a newly placed order shows
// up — and can be flagged as a notification — without the cook having to
// refresh the page. Sorted client-side rather than via an `orderBy` in the
// query so this doesn't depend on a composite Firestore index existing
// (same reasoning as fetchDishesByCook in dishService.ts).
//
// Returns an unsubscribe function — call it on unmount or the listener
// keeps running.
export function subscribeToCookOrders(
  cookId: string,
  onChange: (orders: Order[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(collection(db, 'orders'), where('cookId', '==', cookId))
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      orders.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      onChange(orders)
    },
    (err) => onError?.(err),
  )
}

// Cook advances (or cancels) an order. No transition validation here beyond
// what the UI already restricts to (see nextStatus) — this is a thin,
// trusting wrapper around the Firestore write.
export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
  await updateDoc(doc(db, 'orders', orderId), { status, updatedAt: serverTimestamp() })
}

// Called from OrderingPage right after an order is placed, to record whether
// the customer chose delivery or self pickup at checkout. The backend order
// endpoints may not store this themselves, so it's written here as well.
// Allowed by the Firestore rules because the signed-in customer owns the order.
// Best-effort: the caller ignores failures (the distance rule still applies).
export async function setOrderFulfillmentChoice(orderId: string, choice: FulfillmentMode): Promise<void> {
  await updateDoc(doc(db, 'orders', orderId), { fulfillmentChoice: choice, updatedAt: serverTimestamp() })
}

// ── Live order feed for a customer ────────────────────────────────────────────
// Same shape as subscribeToCookOrders above, just filtered by customerId
// instead of cookId — this is what powers the customer's order history /
// tracking screen and the real "Orders placed" count (previously hardcoded
// to '0' in Dashboard.tsx's ROLE_CONFIG). A live listener rather than a
// one-off fetch so a COD/Razorpay order the customer just placed — and any
// status update the cook makes afterwards — shows up without a refresh.
//
// Returns an unsubscribe function — call it on unmount or the listener
// keeps running.
export function subscribeToCustomerOrders(
  customerId: string,
  onChange: (orders: Order[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(collection(db, 'orders'), where('customerId', '==', customerId))
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      orders.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      onChange(orders)
    },
    (err) => onError?.(err),
  )
}

// ── Live order feed for a delivery partner ────────────────────────────────────
// Same pattern as the cook/customer feeds above, filtered to orders this
// partner has actually been assigned.
export function subscribeToDeliveryOrders(
  deliveryPartnerId: string,
  onChange: (orders: Order[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(collection(db, 'orders'), where('deliveryPartnerId', '==', deliveryPartnerId))
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      orders.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      onChange(orders)
    },
    (err) => onError?.(err),
  )
}

// ── Notifications ──────────────────────────────────────────────────────────────
// A plain Firestore collection rather than push notifications (FCM would
// need a service worker + backend signing, which is more infra than this
// project needs). Each doc is one notification for one user; the delivery
// dashboard's bell badge is just "how many of mine are unread".
export interface AppNotification {
  id: string
  toUserId: string
  orderId: string
  // 'delivery_offer': sent to nearby delivery partners when a cook marks an
  // order out for delivery — nobody is assigned yet, this is an invite to
  // accept (see notifyNearbyDeliveryPartners). 'delivery_assigned': sent to
  // the cook once a delivery partner actually accepts (see
  // acceptDeliveryOffer) — the cook-facing confirmation, not the offer itself.
  type: 'delivery_offer' | 'delivery_assigned'
  message: string
  read: boolean
  createdAt: Timestamp | null
}

export async function notifyUser(toUserId: string, orderId: string, type: AppNotification['type'], message: string): Promise<void> {
  await addDoc(collection(db, 'notifications'), {
    toUserId,
    orderId,
    type,
    message,
    read: false,
    createdAt: serverTimestamp(),
  })
}

export function subscribeToNotifications(
  userId: string,
  onChange: (notifications: AppNotification[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(collection(db, 'notifications'), where('toUserId', '==', userId))
  return onSnapshot(
    q,
    (snap) => {
      const notifications = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
      notifications.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      onChange(notifications)
    },
    (err) => onError?.(err),
  )
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await updateDoc(doc(db, 'notifications', notificationId), { read: true })
}
