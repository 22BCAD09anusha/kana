import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './firebase'
import { haversineKm } from './distance'
import {
  isSelfPickupOrder,
  type IssueStatus,
  type Order,
  type OrderIssue,
  type Review,
} from './orderService'

// ── Shared helpers ───────────────────────────────────────────────────────────

function sortNewest<T extends { createdAt: { seconds: number } | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
}

// ── Delivery partner ratings (customer rates the partner) ────────────────────

export interface DeliveryRating {
  id: string
  orderId: string
  partnerId: string
  customerId: string
  stars: number
  comment: string | null
  createdAt: { seconds: number } | null
}

// Ratings a specific partner has received.
export function subscribeToPartnerRatings(
  partnerId: string,
  onChange: (ratings: DeliveryRating[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const q = query(collection(db, 'deliveryRatings'), where('partnerId', '==', partnerId))
  return onSnapshot(
    q,
    (snap) => onChange(sortNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRating, 'id'>) })))),
    (err) => onError?.(err),
  )
}

// ── Partner stats (computed from live data, never hardcoded) ────────────────

export interface PartnerStats {
  deliveriesMade: number
  kmCovered: number
  averageRating: number | null
  ratingCount: number
}

// Straight-line km from the kitchen to the customer, using the snapshot
// saved on the order. Falls back to 0 for orders that never had coordinates.
function kmForOrder(order: Order): number {
  if (typeof order.distanceKm === 'number') return order.distanceKm
  if (order.kitchenLat != null && order.kitchenLng != null && order.customerLat != null && order.customerLng != null) {
    return haversineKm(order.kitchenLat, order.kitchenLng, order.customerLat, order.customerLng)
  }
  return 0
}

export function computePartnerStats(partnerId: string, orders: Order[], ratings: DeliveryRating[]): PartnerStats {
  // Only completed home deliveries this partner actually did. Self-pickup
  // orders never have a partner, so they're excluded.
  const delivered = orders.filter(
    (o) => o.deliveryPartnerId === partnerId && o.status === 'completed' && !isSelfPickupOrder(o),
  )
  const kmCovered = delivered.reduce((sum, o) => sum + kmForOrder(o), 0)
  const ratingCount = ratings.length
  const averageRating =
    ratingCount > 0
      ? Math.round((ratings.reduce((sum, r) => sum + r.stars, 0) / ratingCount) * 10) / 10
      : null

  return {
    deliveriesMade: delivered.length,
    kmCovered: Math.round(kmCovered * 10) / 10,
    averageRating,
    ratingCount,
  }
}

// ── Food reviews for specific orders ─────────────────────────────────────────
// Review documents use the order id as their id, so they can be fetched directly.
export async function fetchFoodReviews(orderIds: string[]): Promise<Record<string, Review>> {
  const unique = Array.from(new Set(orderIds.filter(Boolean)))
  const entries = await Promise.all(
    unique.map(async (id) => {
      const snap = await getDoc(doc(db, 'reviews', id))
      return snap.exists() ? ([id, { id: snap.id, ...(snap.data() as Omit<Review, 'id'>) }] as const) : null
    }),
  )
  return Object.fromEntries(entries.filter((e): e is readonly [string, Review] => e !== null))
}

// ── Admin feeds ──────────────────────────────────────────────────────────────

export function subscribeToAllIssues(
  onChange: (issues: OrderIssue[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    collection(db, 'issues'),
    (snap) => onChange(sortNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderIssue, 'id'>) })))),
    (err) => onError?.(err),
  )
}

export function subscribeToAllReviews(
  onChange: (reviews: Review[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    collection(db, 'reviews'),
    (snap) => onChange(sortNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) })))),
    (err) => onError?.(err),
  )
}

export function subscribeToAllDeliveryRatings(
  onChange: (ratings: DeliveryRating[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    collection(db, 'deliveryRatings'),
    (snap) => onChange(sortNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRating, 'id'>) })))),
    (err) => onError?.(err),
  )
}

// Admin decision on a customer complaint. An approved refund on an online
// payment sets refundStatus to 'pending' on the order, which your backend's
// Razorpay refund job picks up (a browser can't issue refunds).
export type AdminDecision = Extract<IssueStatus, 'refund_approved' | 'rejected' | 'resolved'>

export async function resolveIssue(issue: OrderIssue, decision: AdminDecision, response: string): Promise<void> {
  const batch = writeBatch(db)
  batch.update(doc(db, 'issues', issue.id), {
    status: decision,
    adminResponse: response.trim().slice(0, 500) || null,
    resolvedAt: serverTimestamp(),
  })
  if (decision === 'refund_approved' && issue.paymentMethod === 'razorpay') {
    batch.update(doc(db, 'orders', issue.orderId), {
      refundStatus: 'pending',
      updatedAt: serverTimestamp(),
    })
  }
  await batch.commit()
}