
import {
  doc,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore'

import { db } from './firebase'
import type { Order } from './orderService'

export interface DeliveryRating {
  stars: number
  comment: string | null
  ratedAt?: unknown
}

// Uses the existing Order fields and adds delivery rating information.
export type TrackedOrder = Order & {
  deliveryRating?: DeliveryRating | null
}

// Listen for live changes to a particular order.
// This includes delivery partner location updates.
export function subscribeToOrder(
  orderId: string,
  onChange: (order: TrackedOrder | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'orders', orderId),
    (snap) => {
      if (!snap.exists()) {
        onChange(null)
        return
      }

      onChange({
        ...(snap.data() as TrackedOrder),
        id: snap.id,
      })
    },
    (err) => onError(err),
  )
}

// Save the customer's delivery rating after the order is completed.
export async function submitDeliveryRating(
  orderId: string,
  stars: number,
  comment: string,
): Promise<void> {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    throw new Error('Choose between 1 and 5 stars.')
  }

  await updateDoc(doc(db, 'orders', orderId), {
    deliveryRating: {
      stars,
      comment: comment.trim().slice(0, 300) || null,
      ratedAt: serverTimestamp(),
    },
  })
}
