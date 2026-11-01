// ── lib/paymentService.ts ──────────────────────────────────────────────
//
// IMPORTANT: Razorpay's secret key must never live in frontend code. The
// functions below that talk to Razorpay's Orders API and verify payment
// signatures are written as calls to YOUR OWN backend (a Cloud Function /
// API route) — replace BACKEND_URL and the two fetch calls with your real
// endpoints. Nothing in this file should ever import razorpay's Node SDK
// or reference a key_secret directly.

import { auth } from './firebase'

async function authenticatedHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser
  if (!user) throw new Error('Sign in with an active customer account to place an order.')
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await user.getIdToken()}`,
  }
}

export interface CartLineInput {
  dishId: string
  quantity: number
}

// What the customer picked at checkout. This MUST be saved on the order
// document — the cook screen and the tracking screen both read it to decide
// whether to show the delivery flow or the self-pickup flow.
export type FulfillmentChoice = 'delivery' | 'self_pickup'

export interface PlacedOrder {
  orderId: string
  status: 'placed' | 'paid'
  paymentMethod: 'razorpay' | 'cod'
}

// Thrown/rejected by openRazorpayCheckout when the payment doesn't succeed.
// UI code (e.g. OrderingPage.tsx) should catch this, show a "Payment Failed"
// screen with `message`, and offer a "Try Again" button that calls
// openRazorpayCheckout again with the SAME `order` (Razorpay order ids
// stay valid for retries until they expire / get paid).
export class PaymentFailedError extends Error {
  reason: 'failed' | 'cancelled'
  constructor(message: string, reason: 'failed' | 'cancelled') {
    super(message)
    this.name = 'PaymentFailedError'
    this.reason = reason
  }
}

interface CreateOrderInput {
  amountInPaise: number
  cartLines: CartLineInput[]
  kitchenId: string
  customerId: string
  deliveryAddress: string
  instructions: string
  fulfillmentChoice: FulfillmentChoice // backend must persist this on the order doc
}

interface RazorpayOrder {
  id: string // Razorpay order id, e.g. "order_abc123"
  amount: number
  currency: 'INR'
  keyId: string // your Razorpay key_id (public — safe to expose), returned by your backend
}

// Point this at your actual backend (Cloud Function / Express route / etc).
const BACKEND_URL = import.meta.env.VITE_API_BASE_URL ?? ''

// 1. Ask the backend to create a Razorpay order.
// Your backend should:
//   - validate the cart server-side (recompute price from the DB, never
//     trust the client's amount)
//   - call Razorpay's Orders API with key_secret
//   - create a matching "pending" order document in Firestore
//   - return { id, amount, currency, keyId }
export async function createRazorpayOrder(input: CreateOrderInput): Promise<RazorpayOrder> {
  const res = await fetch(`${BACKEND_URL}/api/orders/razorpay`, {
    method: 'POST',
    headers: await authenticatedHeaders(),
    body: JSON.stringify(input),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.message ?? 'Could not start payment. Please try again.')
  }
  return res.json()
}

interface OpenCheckoutInput {
  order: RazorpayOrder
  customerName: string
  customerEmail: string
  customerPhone?: string
  themeColor?: string
}

// 2. Load Razorpay's checkout.js once, then open the modal with the order
// id from step 1. On success, Razorpay hands back a payment id + order id
// + signature — send those to the backend for HMAC verification BEFORE
// treating the order as paid. Do not trust this callback alone; a
// compromised or modified client could fake a "success" here.
export async function openRazorpayCheckout({
  order,
  customerName,
  customerEmail,
  customerPhone,
  themeColor,
}: OpenCheckoutInput): Promise<PlacedOrder> {
  await loadRazorpayScript()

  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      name: 'KANA',
      description: 'Order payment',
      order_id: order.id,
      prefill: {
        name: customerName,
        email: customerEmail,
        contact: customerPhone,
      },
      theme: { color: themeColor ?? '#e05a2b' },
      handler: async (response: RazorpaySuccessResponse) => {
        try {
          // 3. Backend verifies the signature and flips the order to "paid",
          // then triggers the cook-notification step (see notificationService).
          const verifyRes = await fetch(`${BACKEND_URL}/api/orders/razorpay/verify`, {
            method: 'POST',
            headers: await authenticatedHeaders(),
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          })
          if (!verifyRes.ok) throw new Error('Payment verification failed.')
          const verified = await verifyRes.json()
          resolve({ orderId: verified.orderId, status: 'paid', paymentMethod: 'razorpay' })
        } catch (err) {
          reject(err)
        }
      },
      modal: {
        // User closed the Razorpay pay page (back/X) without finishing.
        ondismiss: () =>
          reject(new PaymentFailedError('Payment was cancelled. Please try again.', 'cancelled')),
      },
    })

    // Card declined, insufficient funds, bank timeout, etc. — Razorpay
    // reports this while the pay page is still open, before it closes.
    rzp.on('payment.failed', (response: RazorpayFailedResponse) => {
      reject(
        new PaymentFailedError(
          response?.error?.description ?? 'Payment failed. Please try again.',
          'failed',
        ),
      )
    })

    rzp.open()
  })
}

interface PlaceCodOrderInput {
  cartLines: CartLineInput[]
  kitchenId: string
  customerId: string
  deliveryAddress: string
  instructions: string
  totalAmount: number
  fulfillmentChoice: FulfillmentChoice // backend must persist this on the order doc
}

// COD skips Razorpay entirely — just creates the order directly, marked
// "placed" (not "paid"), and your backend should still notify the cook the
// same way it would for a paid order.
export async function placeCodOrder(input: PlaceCodOrderInput): Promise<PlacedOrder> {
  const res = await fetch(`${BACKEND_URL}/api/orders/cod`, {
    method: 'POST',
    headers: await authenticatedHeaders(),
    body: JSON.stringify(input),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.message ?? 'Could not place your order. Please try again.')
  }
  const data = await res.json()
  return { orderId: data.orderId, status: 'placed', paymentMethod: 'cod' }
}

// ── Razorpay checkout.js loader ──
interface RazorpaySuccessResponse {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

interface RazorpayFailedResponse {
  error?: {
    code?: string
    description?: string
    reason?: string
  }
}

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => {
      open: () => void
      on: (event: 'payment.failed', handler: (response: RazorpayFailedResponse) => void) => void
    }
  }
}

let razorpayScriptPromise: Promise<void> | null = null

function loadRazorpayScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve()
  if (razorpayScriptPromise) return razorpayScriptPromise

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Could not load payment gateway. Check your connection.'))
    document.body.appendChild(script)
  })
  return razorpayScriptPromise
}
