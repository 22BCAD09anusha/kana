import { collection, doc, getDoc, updateDoc, addDoc, onSnapshot, query, where, serverTimestamp, runTransaction, type Timestamp } from 'firebase/firestore'
import { db } from './firebase'
import type { CartLineInput } from './paymentService'
import { fetchUserProfile, fetchDeliveryPartners } from './authService'
import { haversineKm } from './distance'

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

  await updateDoc(doc(db, 'orders', order.id), { distanceKm, fulfillmentMode })
  return { ...order, distanceKm, fulfillmentMode }
}

// ── Delivery partner matching ──────────────────────────────────────────────────
// Distance rule: only delivery partners within this radius of the kitchen
// are told about a new delivery at all. Straight-line km (see distance.ts),
// same "good enough, not routing-grade" caveat as the self-pickup band check.
const DELIVERY_OFFER_RADIUS_KM = 7

// Called once a cook marks an order out for delivery. Nobody is assigned
// yet — this only pushes a 'delivery_offer' notification to every delivery
// partner within DELIVERY_OFFER_RADIUS_KM of the kitchen (by their own saved
// deliveryLat/deliveryLng, see updateDeliveryLocation in authService.ts).
// The order's deliveryPartnerId stays null until one of them actually taps
// "Accept" (see acceptDeliveryOffer below) — first to accept gets it.
//
// If the cook has no kitchen coordinates on file, or no delivery partner has
// set their own location yet, this falls back to notifying every registered
// delivery partner rather than silently notifying nobody — same "degrade to
// the old default" reasoning as ensureOrderFulfillmentMode.
export async function notifyNearbyDeliveryPartners(order: Order): Promise<{ notifiedCount: number }> {
  const [cook, partners] = await Promise.all([fetchUserProfile(order.cookId), fetchDeliveryPartners()])
  if (partners.length === 0) {
    throw new Error('No delivery partners are registered yet.')
  }

  const kitchenHasCoords = cook?.kitchenLat != null && cook?.kitchenLng != null
  const nearby = kitchenHasCoords
    ? partners.filter((p) => {
        if (p.deliveryLat == null || p.deliveryLng == null) return false
        return haversineKm(cook!.kitchenLat!, cook!.kitchenLng!, p.deliveryLat, p.deliveryLng) <= DELIVERY_OFFER_RADIUS_KM
      })
    : partners // no kitchen coords to compare against — fall back to everyone

  const toNotify = nearby.length > 0 ? nearby : partners // nobody nearby yet — still offer it out rather than strand the order

  await Promise.all(
    toNotify.map((p) =>
      notifyUser(
        p.uid,
        order.id,
        'delivery_offer',
        `Delivery available: pickup near ${formatShortAddress(order.deliveryAddress)} · ${formatCurrencyForNotification(order.total)}`,
      ),
    ),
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
  partner: { uid: string; name: string | null; phone: string | null },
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

  // Best-effort — the assignment itself already succeeded above.
  notifyUser(updatedOrder.cookId, orderId, 'delivery_assigned', `${partner.name ?? 'A delivery partner'} accepted the delivery for ${formatShortAddress(updatedOrder.deliveryAddress)}`).catch(() => {})

  return updatedOrder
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

// ── Live delivery-partner location (for the customer's tracking map) ──────────
// Written from DeliveryOrders.tsx on a throttled interval while the partner
// has this order out_for_delivery — see the geolocation watch there. Plain
// best-effort write: a failed or missed update just means the customer's
// map doesn't move this tick, nothing else in the order flow depends on it.
export async function updateLiveDeliveryLocation(orderId: string, lat: number, lng: number): Promise<void> {
  await updateDoc(doc(db, 'orders', orderId), { deliveryPartnerLat: lat, deliveryPartnerLng: lng })
}

// Re-exported so OrderHistoryPanel.tsx can work out "how far away is the
// partner right now" without needing to know about distance.ts directly —
// same helper acceptDeliveryOffer's matching logic and ensureOrderFulfillmentMode
// already use elsewhere in this file.
export { haversineKm } from './distance'

// Straight-line-distance ETA — there's no routing/traffic API wired up here,
// so this is deliberately a rough estimate, same "good enough, not
// routing-grade" caveat as DELIVERY_OFFER_RADIUS_KM and the self-pickup
// distance band above. 18 km/h is a rough average for city delivery
// (scooter/bike, with stops) — adjust if that doesn't match reality.
const AVERAGE_DELIVERY_SPEED_KMH = 18

export function estimateEtaMinutes(distanceKm: number): number {
  return Math.max(2, Math.round((distanceKm / AVERAGE_DELIVERY_SPEED_KMH) * 60))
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
