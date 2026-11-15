import { doc, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import { isSelfPickupOrder, type Order } from './orderService'

export type RatableOrder = Pick<
  Order,
  'id' | 'customerId' | 'deliveryPartnerId' | 'status' | 'fulfillmentMode' | 'fulfillmentChoice'
> & { deliveryRated?: boolean }

// Saves the customer's rating for the delivery partner.
// Writes only, with no reads. Firestore reads of a rating document that
// doesn't exist yet are denied by the rules, so this file never reads.
// Both writes happen in one batch:
//   1. deliveryRatings/{orderId}: the rating (one per order, by document id)
//   2. orders/{orderId}: deliveryRated = true
export async function rateDeliveryPartner(
  order: RatableOrder,
  stars: number,
  comment: string,
): Promise<void> {
  if (order.status !== 'completed') {
    throw new Error('You can rate your delivery once the order is delivered.')
  }
  if (isSelfPickupOrder(order)) {
    throw new Error('Self-pickup orders have no delivery partner to rate.')
  }
  if (!order.deliveryPartnerId) {
    throw new Error('No delivery partner was assigned to this order.')
  }
  if (order.deliveryRated) {
    throw new Error('You have already rated this delivery.')
  }
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    throw new Error('Please choose a rating from 1 to 5 stars.')
  }

  const batch = writeBatch(db)

  batch.set(doc(db, 'deliveryRatings', order.id), {
    orderId: order.id,
    partnerId: order.deliveryPartnerId,
    customerId: order.customerId,
    stars,
    comment: comment.trim().slice(0, 300) || null,
    createdAt: serverTimestamp(),
  })

  batch.update(doc(db, 'orders', order.id), {
    deliveryRated: true,
    deliveryRating: stars,
    updatedAt: serverTimestamp(),
  })

  try {
    await batch.commit()
  } catch (err) {
    const e = err as { code?: string; message?: string }
    console.error('Delivery rating failed:', e?.code, e?.message)
    if (e?.code === 'permission-denied') {
      throw new Error('This delivery could not be rated. It may already be rated, or your session expired. Sign out, sign in, and try again.')
    }
    throw new Error(e?.message || 'Could not save your rating. Please try again.')
  }
}