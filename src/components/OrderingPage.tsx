import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowLeft,
  MapPin,
  Minus,
  Plus,
  Trash2,
  ShieldCheck,
  Wallet,
  Smartphone,
  Loader2,
  CheckCircle2,
  ChevronRight,
  Receipt,
  Pencil,
  Tag,
  Check,
  AlertCircle,
  Bike,
  Store,
} from 'lucide-react'
import type { UserProfile } from '../types'
import type { Dish } from '../lib/dishService'
import { createRazorpayOrder, openRazorpayCheckout, placeCodOrder, type PlacedOrder } from '../lib/paymentService'
import { updateCustomerLocation } from '../lib/authService'
import { setOrderFulfillmentChoice } from '../lib/orderService'
import {
  type AddressDraft,
  draftFromSavedLocation,
  isAddressComplete,
  formatAddress,
  serializeAddress,
} from '../lib/address'

// ── Types ──────────────────────────────────────────────────────────────
export interface CartLine {
  dish: Dish
  quantity: number
}

interface OrderingPageProps {
  kitchen: UserProfile
  customer: UserProfile
  cart: CartLine[]
  onUpdateQuantity: (dishId: string, quantity: number) => void
  onBack: () => void
  onOrderPlaced: (order: PlacedOrder) => void
  // Called after the checkout address is saved to the backend, with the
  // freshly-updated profile — the parent MUST store this back into whatever
  // holds `customer` (App state, context, etc). Without this, the save
  // succeeds server-side but the next time OrderingPage mounts it's handed
  // the same stale `customer` prop, so the saved address never shows up and
  // the customer has to re-enter it on every order.
  onCustomerUpdate: (customer: UserProfile) => void
}

// Platform fee + delivery fee are shown as real, itemized line items rather
// than baked silently into the total — customers should be able to see
// exactly what they're paying for. Replace these with values from your own
// pricing config/backend once that exists; these are placeholders.
const DELIVERY_FEE = 25
const PLATFORM_FEE = 6

// The customer chooses at checkout. 'self_pickup' = they collect from the
// kitchen: no delivery fee and no delivery partner is ever notified.
type FulfillmentChoice = 'delivery' | 'self_pickup'
const GST_RATE = 0.05 // 5% — food delivery GST slab; confirm with your finance/tax setup

type PaymentMethod = 'razorpay' | 'cod'

// ── Entrance animation for the checkout sections ──
// staggerChildren makes the cards settle in one after another instead of
// the page just appearing flat and all at once.
const checkoutStagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
}
const fadeUpItem = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' as const } },
}

// Structured delivery address (AddressDraft) and its helpers now live in
// ../lib/address so LocationPicker.tsx uses the exact same shape — see that
// file for why.

// ── Checkout coupons ──
// Real, working discounts (not just decorative offer cards) — applied
// against the item subtotal before fees/GST.
interface Coupon {
  code: string
  label: string
  description: string
  computeDiscount: (subtotal: number) => number
}

const COUPONS: Coupon[] = [
  {
    code: 'FIRST50',
    label: '₹50 OFF',
    description: 'Flat ₹50 off on your first order',
    computeDiscount: (subtotal) => Math.min(50, subtotal),
  },
  {
    code: 'KANA10',
    label: '10% OFF',
    description: '10% off, up to ₹40',
    computeDiscount: (subtotal) => Math.min(Math.round(subtotal * 0.1), 40),
  },
]

export default function OrderingPage({
  kitchen,
  customer,
  cart,
  onUpdateQuantity,
  onBack,
  onOrderPlaced,
  onCustomerUpdate,
}: OrderingPageProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('razorpay')
  const [fulfillment, setFulfillment] = useState<FulfillmentChoice>('delivery')
  const [isPlacingOrder, setIsPlacingOrder] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)
  const [paymentFailed, setPaymentFailed] = useState(false)
  const [placedOrder, setPlacedOrder] = useState<PlacedOrder | null>(null)
  const [instructions, setInstructions] = useState('')
  const [addressDraft, setAddressDraft] = useState<AddressDraft>(() =>
    draftFromSavedLocation(customer.savedLocation)
  )
  const [isEditingAddress, setIsEditingAddress] = useState(() => !isAddressComplete(draftFromSavedLocation(customer.savedLocation)))

  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null)
  const [couponError, setCouponError] = useState<string | null>(null)

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.dish.price * line.quantity, 0),
    [cart]
  )
  const discount = appliedCoupon ? appliedCoupon.computeDiscount(subtotal) : 0
  const gst = useMemo(() => Math.round((subtotal - discount) * GST_RATE), [subtotal, discount])
  const deliveryFee = fulfillment === 'self_pickup' ? 0 : DELIVERY_FEE
  const total = Math.max(0, subtotal - discount) + deliveryFee + PLATFORM_FEE + gst
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0)

  const deliveryAddress = isEditingAddress || !isAddressComplete(addressDraft) ? null : formatAddress(addressDraft)

  function handleApplyCoupon() {
    const code = couponInput.trim().toUpperCase()
    if (!code) return
    const match = COUPONS.find((c) => c.code === code)
    if (!match) {
      setCouponError('Invalid coupon code.')
      setAppliedCoupon(null)
      return
    }
    setCouponError(null)
    setAppliedCoupon(match)
  }

  function handleRemoveCoupon() {
    setAppliedCoupon(null)
    setCouponInput('')
    setCouponError(null)
  }

  // Persist the checked-out address onto the customer's profile so it's
  // there next time — previously this only ever lived in local component
  // state and vanished the moment OrderingPage unmounted. Saved as JSON
  // (not the flattened display string) so every field, including pincode,
  // survives and the form doesn't have to be filled in again next visit.
  async function handleSaveAddress() {
    if (!isAddressComplete(addressDraft)) return
    setIsEditingAddress(false)
    try {
      const updated = await updateCustomerLocation(customer.uid, serializeAddress(addressDraft))
      // Push the fresh profile back up to whatever owns `customer` — without
      // this the address is saved in the DB but this component (and every
      // future mount of it) keeps seeing the old prop, so it looks like the
      // address never saved.
      onCustomerUpdate(updated)
    } catch {
      // Non-fatal: the address is still filled in and usable for *this*
      // order even if saving it to the profile failed.
    }
  }

  async function handlePlaceOrder() {
    if (cart.length === 0 || !deliveryAddress) return
    setOrderError(null)
    setPaymentFailed(false)
    setIsPlacingOrder(true)

    try {
      if (paymentMethod === 'razorpay') {
        // 1. Ask YOUR backend to create a Razorpay order (amount, currency,
        //    receipt id). The Razorpay secret key must live server-side —
        //    never in this file — so this is a network call, not a direct
        //    Razorpay SDK call from the browser.
        const razorpayOrder = await createRazorpayOrder({
          amountInPaise: total * 100,
          cartLines: cart.map((l) => ({ dishId: l.dish.id, quantity: l.quantity })),
          kitchenId: kitchen.uid,
          customerId: customer.uid,
          deliveryAddress,
          instructions,
          fulfillmentChoice: fulfillment,
        })

        // 2. Open Razorpay's checkout modal with that order id. On success,
        //    Razorpay returns a payment id + signature that YOUR backend
        //    must verify (HMAC with the secret key) before marking the
        //    order paid — never trust the client-side success callback alone.
        const result = await openRazorpayCheckout({
          order: razorpayOrder,
          customerName: customer.name,
          customerEmail: customer.email,
          customerPhone: customer.phone ?? undefined,
          themeColor: '#e05a2b', // chili-500
        })

        setOrderFulfillmentChoice(result.orderId, fulfillment).catch(() => {})
        setPlacedOrder(result)
        onOrderPlaced(result)
      } else {
        const result = await placeCodOrder({
          cartLines: cart.map((l) => ({ dishId: l.dish.id, quantity: l.quantity })),
          kitchenId: kitchen.uid,
          customerId: customer.uid,
          deliveryAddress,
          instructions,
          totalAmount: total,
          fulfillmentChoice: fulfillment,
        })
        setOrderFulfillmentChoice(result.orderId, fulfillment).catch(() => {})
        setPlacedOrder(result)
        onOrderPlaced(result)
      }
    } catch (err: unknown) {
      const message = (err as { message?: string }).message ?? 'Could not place your order. Please try again.'
      setOrderError(message)
      // Only show the full "payment failed" screen for actual Razorpay
      // attempts (cancelled modal, failed charge, verification failure) —
      // not for things like a missing address, which stay inline.
      if (paymentMethod === 'razorpay') {
        setPaymentFailed(true)
      }
    } finally {
      setIsPlacingOrder(false)
    }
  }

  function handleRetryPayment() {
    setPaymentFailed(false)
    setOrderError(null)
  }

  // ── Success state ──
  if (placedOrder) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-50 px-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-xl ring-1 ring-charcoal-900/5"
        >
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-green-600/10">
            <CheckCircle2 className="h-8 w-8 text-green-600" />
          </div>
          <h2 className="font-display text-2xl font-bold text-charcoal-900">Order placed!</h2>
          <p className="mt-2 font-body text-[14px] text-charcoal-900/60">
            {kitchen.kitchenName || kitchen.name} has been notified and will start preparing your order.
          </p>
          {fulfillment === 'self_pickup' && (
            <div className="mt-5 rounded-xl bg-chili-500/5 p-4 text-left ring-1 ring-chili-500/15">
              <div className="mb-2.5 flex items-center gap-2">
                <Store className="h-4 w-4 text-chili-500" />
                <p className="font-display text-[14px] font-semibold text-charcoal-900">Self pickup</p>
              </div>
              <ol className="space-y-2 font-body text-[12.5px] text-charcoal-900/70">
                <li className="flex gap-2">
                  <span className="font-mono font-semibold text-chili-500">1</span>
                  Track your order — we'll tell you when it's ready.
                </li>
                <li className="flex gap-2">
                  <span className="font-mono font-semibold text-chili-500">2</span>
                  A 4-digit pickup code appears on your order screen once it's ready.
                </li>
                <li className="flex gap-2">
                  <span className="font-mono font-semibold text-chili-500">3</span>
                  Go to {kitchen.kitchenName || kitchen.kitchenLocation || 'the kitchen'} and show the code to collect your food.
                </li>
              </ol>
            </div>
          )}
          <div className="mt-6 rounded-xl bg-cream-100 p-4 text-left">
            <div className="flex items-center justify-between font-body text-[13px]">
              <span className="text-charcoal-900/50">Order ID</span>
              <span className="font-mono font-semibold text-charcoal-900">{placedOrder.orderId}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between font-body text-[13px]">
              <span className="text-charcoal-900/50">Payment</span>
              <span className="font-semibold text-charcoal-900">
                {paymentMethod === 'razorpay'
                  ? 'Paid online'
                  : fulfillment === 'self_pickup'
                    ? 'Cash at pickup'
                    : 'Cash on delivery'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between font-body text-[13px]">
              <span className="text-charcoal-900/50">Total</span>
              <span className="font-semibold text-charcoal-900">₹{total}</span>
            </div>
          </div>
          <button
            onClick={onBack}
            className="mt-6 w-full rounded-xl bg-charcoal-900 py-3.5 font-body text-[14px] font-semibold text-white transition hover:bg-charcoal-800"
          >
            Back to kitchens
          </button>
        </motion.div>
      </div>
    )
  }

  // ── Payment failed / cancelled state ──
  if (paymentFailed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-50 px-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-xl ring-1 ring-charcoal-900/5"
        >
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-chili-500/10">
            <AlertCircle className="h-8 w-8 text-chili-500" />
          </div>
          <h2 className="font-display text-2xl font-bold text-charcoal-900">Payment not completed</h2>
          <p className="mt-2 font-body text-[14px] text-charcoal-900/60">
            {orderError ?? 'Your payment did not go through, so your order has not been placed.'}
          </p>
          <div className="mt-6 rounded-xl bg-cream-100 p-4 text-left">
            <div className="flex items-center justify-between font-body text-[13px]">
              <span className="text-charcoal-900/50">Amount</span>
              <span className="font-semibold text-charcoal-900">₹{total}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between font-body text-[13px]">
              <span className="text-charcoal-900/50">Status</span>
              <span className="font-semibold text-chili-600">Not paid</span>
            </div>
          </div>
          <button
            onClick={handleRetryPayment}
            className="mt-6 w-full rounded-xl bg-chili-500 py-3.5 font-body text-[14px] font-semibold text-white transition hover:bg-chili-600"
          >
            Try again
          </button>
          <button
            onClick={onBack}
            className="mt-2.5 w-full rounded-xl py-2.5 font-body text-[13px] font-semibold text-charcoal-900/50 transition hover:bg-cream-100"
          >
            Back to kitchens
          </button>
        </motion.div>
      </div>
    )
  }

  // ── Checkout state ──
  return (
    <div className="min-h-screen bg-cream-50 pb-32">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-charcoal-900/8 bg-cream-50/90 px-6 py-4 backdrop-blur-md sm:px-10 lg:px-16">
        <button
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-full text-charcoal-900/70 transition hover:bg-charcoal-900/5"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="font-display text-lg font-semibold text-charcoal-900">Checkout</h1>
          <p className="font-body text-[12.5px] text-charcoal-900/50">
            {kitchen.kitchenName || kitchen.name}
          </p>
        </div>
      </header>

      <motion.main
        variants={checkoutStagger}
        initial="hidden"
        animate="show"
        className="mx-auto max-w-2xl px-6 py-8 sm:px-10"
      >
        {/* ── Delivery address ── */}
        <motion.section variants={fadeUpItem} className="mb-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-charcoal-900/5">
          <div className="mb-3 flex items-center gap-2">
            <MapPin className="h-4 w-4 text-chili-500" />
            <h2 className="font-display text-[15px] font-semibold text-charcoal-900">Delivering to</h2>
          </div>
          {isEditingAddress ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={addressDraft.houseNo}
                  onChange={(e) => setAddressDraft((a) => ({ ...a, houseNo: e.target.value }))}
                  placeholder="Flat / house no.*"
                  className="rounded-xl border border-charcoal-900/15 bg-cream-50 p-3 font-body text-[13.5px] text-charcoal-900 outline-none focus:border-chili-400"
                />
                <input
                  type="text"
                  value={addressDraft.landmark}
                  onChange={(e) => setAddressDraft((a) => ({ ...a, landmark: e.target.value }))}
                  placeholder="Landmark (optional)"
                  className="rounded-xl border border-charcoal-900/15 bg-cream-50 p-3 font-body text-[13.5px] text-charcoal-900 outline-none focus:border-chili-400"
                />
              </div>
              <input
                type="text"
                value={addressDraft.area}
                onChange={(e) => setAddressDraft((a) => ({ ...a, area: e.target.value }))}
                placeholder="Street, area, locality*"
                className="w-full rounded-xl border border-charcoal-900/15 bg-cream-50 p-3 font-body text-[13.5px] text-charcoal-900 outline-none focus:border-chili-400"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={addressDraft.city}
                  onChange={(e) => setAddressDraft((a) => ({ ...a, city: e.target.value }))}
                  placeholder="City*"
                  className="rounded-xl border border-charcoal-900/15 bg-cream-50 p-3 font-body text-[13.5px] text-charcoal-900 outline-none focus:border-chili-400"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={addressDraft.pincode}
                  onChange={(e) =>
                    setAddressDraft((a) => ({ ...a, pincode: e.target.value.replace(/[^\d]/g, '').slice(0, 6) }))
                  }
                  placeholder="Pincode*"
                  className="rounded-xl border border-charcoal-900/15 bg-cream-50 p-3 font-body text-[13.5px] text-charcoal-900 outline-none focus:border-chili-400"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={handleSaveAddress}
                  disabled={!isAddressComplete(addressDraft)}
                  className="rounded-lg bg-chili-500 px-4 py-2 font-body text-[12.5px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-50"
                >
                  Save address
                </button>
                <p className="font-body text-[11.5px] text-charcoal-900/40">*Required</p>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setIsEditingAddress(true)}
              className="flex w-full items-center justify-between rounded-xl bg-cream-50 px-4 py-3 text-left transition hover:bg-cream-100"
            >
              <span className="font-body text-[13.5px] text-charcoal-900/80">
                {isAddressComplete(addressDraft) ? formatAddress(addressDraft) : 'Add a delivery address'}
              </span>
              <Pencil className="h-3.5 w-3.5 shrink-0 text-charcoal-900/35" />
            </button>
          )}
        </motion.section>

        {/* ── Delivery or self pickup ── */}
        <motion.section variants={fadeUpItem} className="mb-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-charcoal-900/5">
          <h2 className="mb-3 font-display text-[15px] font-semibold text-charcoal-900">How do you want your order?</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {([
              { key: 'delivery', label: 'Delivery', sub: `₹${DELIVERY_FEE} · partner brings it`, Icon: Bike },
              { key: 'self_pickup', label: 'Self pickup', sub: 'Free · collect from the kitchen', Icon: Store },
            ] as const).map(({ key, label, sub, Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setFulfillment(key)}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                  fulfillment === key ? 'border-chili-500 bg-chili-500/5' : 'border-charcoal-900/10 hover:bg-cream-50'
                }`}
              >
                <Icon className={`h-4 w-4 ${fulfillment === key ? 'text-chili-500' : 'text-charcoal-900/40'}`} />
                <span className="font-body text-[13.5px] font-semibold text-charcoal-900">{label}</span>
                <span className="font-body text-[11.5px] text-charcoal-900/50">{sub}</span>
              </button>
            ))}
          </div>
          {fulfillment === 'self_pickup' && (
            <p className="mt-3 flex items-start gap-1.5 font-body text-[12px] text-charcoal-900/60">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-charcoal-900/30" />
              Pick up from {kitchen.kitchenName || kitchen.kitchenLocation || 'the kitchen'}. You'll get a pickup code once your order is ready — show it at the kitchen. No delivery partner will be assigned.
            </p>
          )}
        </motion.section>

        {/* ── Cart items ── */}
        <motion.section variants={fadeUpItem} className="mb-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-charcoal-900/5">
          <h2 className="mb-3 font-display text-[15px] font-semibold text-charcoal-900">
            Your order · {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </h2>
          {cart.length === 0 ? (
            <p className="py-6 text-center font-body text-[13.5px] text-charcoal-900/40">
              Your cart is empty.
            </p>
          ) : (
            <div className="divide-y divide-charcoal-900/6">
              {cart.map((line) => (
                <div key={line.dish.id} className="flex items-center gap-3 py-3">
                  {line.dish.imageUrl ? (
                    <img
                      src={line.dish.imageUrl}
                      alt={line.dish.name}
                      className="h-14 w-14 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-cream-100 font-display text-lg text-charcoal-900/20">
                      {line.dish.name[0]}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-body text-[14px] font-medium text-charcoal-900">
                      {line.dish.name}
                    </p>
                    <p className="font-body text-[13px] text-charcoal-900/55">₹{line.dish.price}</p>
                  </div>
                  <div className="flex items-center gap-2 rounded-full border border-charcoal-900/10 bg-cream-50 px-1 py-1">
                    <button
                      onClick={() =>
                        onUpdateQuantity(line.dish.id, line.quantity === 1 ? 0 : line.quantity - 1)
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-full text-charcoal-900/60 transition hover:bg-white hover:text-chili-500"
                    >
                      {line.quantity === 1 ? <Trash2 className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
                    </button>
                    <span className="w-4 text-center font-mono text-[12.5px] font-semibold text-charcoal-900">
                      {line.quantity}
                    </span>
                    <button
                      onClick={() => onUpdateQuantity(line.dish.id, line.quantity + 1)}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-charcoal-900/60 transition hover:bg-white hover:text-chili-500"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Add cooking instructions (optional) — e.g. less spicy"
            rows={2}
            className="mt-3 w-full resize-none rounded-xl border border-dashed border-charcoal-900/15 bg-cream-50 p-3 font-body text-[13px] text-charcoal-900 outline-none placeholder:text-charcoal-900/35 focus:border-chili-400"
          />
        </motion.section>

        {/* ── Offers / coupon ── */}
        <motion.section variants={fadeUpItem} className="mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-chili-500 to-gold-500 p-[1.5px] shadow-sm">
          <div className="rounded-[15px] bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <Tag className="h-4 w-4 text-chili-500" />
              <h2 className="font-display text-[15px] font-semibold text-charcoal-900">Offers for you</h2>
            </div>

            {appliedCoupon ? (
              <div className="flex items-center justify-between rounded-xl bg-green-600/10 px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-green-600">
                    <Check className="h-3.5 w-3.5 text-white" />
                  </div>
                  <div>
                    <p className="font-body text-[13px] font-semibold text-charcoal-900">
                      {appliedCoupon.code} applied
                    </p>
                    <p className="font-body text-[12px] text-charcoal-900/55">You saved ₹{discount}</p>
                  </div>
                </div>
                <button
                  onClick={handleRemoveCoupon}
                  className="font-body text-[12.5px] font-semibold text-chili-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            ) : (
              <>
                <div className="mb-3 flex gap-2">
                  {COUPONS.map((c) => (
                    <button
                      key={c.code}
                      onClick={() => {
                        setCouponInput(c.code)
                        setCouponError(null)
                        setAppliedCoupon(c)
                      }}
                      className="flex-1 rounded-xl border border-dashed border-chili-300 bg-chili-50 px-3 py-2.5 text-left transition hover:border-chili-400 hover:bg-chili-100"
                    >
                      <p className="font-display text-[13px] font-bold text-chili-600">{c.label}</p>
                      <p className="mt-0.5 font-body text-[11px] leading-tight text-charcoal-900/55">
                        {c.description}
                      </p>
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase())
                      setCouponError(null)
                    }}
                    placeholder="Have a coupon code?"
                    className="flex-1 rounded-xl border border-charcoal-900/15 bg-cream-50 px-4 py-2.5 font-mono text-[13px] uppercase tracking-wide text-charcoal-900 outline-none placeholder:font-body placeholder:normal-case placeholder:text-charcoal-900/35 focus:border-chili-400"
                  />
                  <button
                    onClick={handleApplyCoupon}
                    disabled={!couponInput.trim()}
                    className="rounded-xl bg-charcoal-900 px-4 py-2.5 font-body text-[12.5px] font-semibold text-white transition hover:bg-charcoal-800 disabled:opacity-40"
                  >
                    Apply
                  </button>
                </div>
                {couponError && (
                  <p className="mt-2 font-body text-[12px] text-chili-600">{couponError}</p>
                )}
              </>
            )}
          </div>
        </motion.section>

        {/* ── Bill summary ── */}
        <motion.section variants={fadeUpItem} className="mb-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-charcoal-900/5">
          <div className="mb-3 flex items-center gap-2">
            <Receipt className="h-4 w-4 text-gold-600" />
            <h2 className="font-display text-[15px] font-semibold text-charcoal-900">Bill details</h2>
          </div>
          <div className="space-y-2 font-body text-[13.5px]">
            <div className="flex justify-between text-charcoal-900/70">
              <span>Item total</span>
              <span>₹{subtotal}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-green-700">
                <span>Coupon discount ({appliedCoupon?.code})</span>
                <span>−₹{discount}</span>
              </div>
            )}
            <div className="flex justify-between text-charcoal-900/70">
              <span>{fulfillment === 'self_pickup' ? 'Delivery fee (self pickup)' : 'Delivery fee'}</span>
              <span>{fulfillment === 'self_pickup' ? 'Free' : `₹${deliveryFee}`}</span>
            </div>
            <div className="flex justify-between text-charcoal-900/70">
              <span>Platform fee</span>
              <span>₹{PLATFORM_FEE}</span>
            </div>
            <div className="flex justify-between text-charcoal-900/70">
              <span>GST</span>
              <span>₹{gst}</span>
            </div>
            <div className="mt-2 flex justify-between border-t border-charcoal-900/8 pt-2 font-semibold text-charcoal-900">
              <span>To pay</span>
              <span>₹{total}</span>
            </div>
          </div>
        </motion.section>

        {/* ── Payment method ── */}
        <motion.section variants={fadeUpItem} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-charcoal-900/5">
          <h2 className="mb-3 font-display text-[15px] font-semibold text-charcoal-900">Payment method</h2>
          <div className="space-y-2.5">
            <button
              onClick={() => setPaymentMethod('razorpay')}
              className={`flex w-full items-center gap-3 rounded-xl border-2 p-3.5 text-left transition ${
                paymentMethod === 'razorpay'
                  ? 'border-chili-500 bg-chili-50'
                  : 'border-charcoal-900/10 hover:border-charcoal-900/20'
              }`}
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-gold-400 to-chili-500">
                <Smartphone className="h-4 w-4 text-white" />
              </div>
              <div className="flex-1">
                <p className="font-body text-[14px] font-semibold text-charcoal-900">
                  UPI / Card / Netbanking
                </p>
                <p className="font-body text-[12px] text-charcoal-900/50">Pay securely via Razorpay</p>
              </div>
              <ChevronRight className="h-4 w-4 text-charcoal-900/30" />
            </button>

            <button
              onClick={() => setPaymentMethod('cod')}
              className={`flex w-full items-center gap-3 rounded-xl border-2 p-3.5 text-left transition ${
                paymentMethod === 'cod'
                  ? 'border-chili-500 bg-chili-50'
                  : 'border-charcoal-900/10 hover:border-charcoal-900/20'
              }`}
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-charcoal-900/10">
                <Wallet className="h-4 w-4 text-charcoal-900/70" />
              </div>
              <div className="flex-1">
                <p className="font-body text-[14px] font-semibold text-charcoal-900">
                  {fulfillment === 'self_pickup' ? 'Pay at pickup' : 'Cash on delivery'}
                </p>
                <p className="font-body text-[12px] text-charcoal-900/50">
                  {fulfillment === 'self_pickup' ? 'Pay cash when you collect your order' : 'Pay when your order arrives'}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-charcoal-900/30" />
            </button>
          </div>

          <div className="mt-4 flex items-center gap-1.5 font-body text-[11.5px] text-charcoal-900/40">
            <ShieldCheck className="h-3.5 w-3.5" />
            Payments are encrypted and processed securely
          </div>
        </motion.section>

        {orderError && (
          <p className="mt-4 rounded-xl bg-chili-50 px-4 py-3 font-body text-[13px] text-chili-600">
            {orderError}
          </p>
        )}
      </motion.main>

      {/* ── Sticky place-order bar ── */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-charcoal-900/8 bg-white/95 px-6 py-4 backdrop-blur-md sm:px-10 lg:px-16">
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          <div className="flex-1">
            <p className="font-body text-[12px] text-charcoal-900/50">Total</p>
            <p className="font-display text-lg font-bold text-charcoal-900">₹{total}</p>
          </div>
          <button
            onClick={handlePlaceOrder}
            disabled={isPlacingOrder || cart.length === 0 || !deliveryAddress}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-chili-500 py-3.5 font-body text-[14.5px] font-semibold text-white shadow-lg shadow-chili-500/25 transition hover:bg-chili-600 disabled:opacity-50"
          >
            {isPlacingOrder ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Placing order…
              </>
            ) : paymentMethod === 'razorpay' ? (
              `Pay ₹${total}`
            ) : (
              'Place order'
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
