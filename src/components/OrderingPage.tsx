import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  ArrowLeft,
  Bike,
  Check,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  Copy,
  Loader2,
  MapPin,
  Minus,
  Pencil,
  Plus,
  Receipt,
  ShieldCheck,
  Smartphone,
  Store,
  Tag,
  Trash2,
  Wallet,
} from 'lucide-react'
import type { UserProfile } from '../types'
import type { Dish } from '../lib/dishService'
import { createRazorpayOrder, openRazorpayCheckout, placeCodOrder, type PlacedOrder } from '../lib/paymentService'
import { updateCustomerLocation } from '../lib/authService'
import { setOrderFulfillmentChoice, subscribeToCustomerOrders } from '../lib/orderService'
import {
  type AddressDraft,
  draftFromSavedLocation,
  isAddressComplete,
  formatAddress,
  serializeAddress,
} from '../lib/address'
import {
  COUPONS,
  evaluateCoupon,
  findCoupon,
  type CouponContext,
} from '../lib/coupons'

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
  onCustomerUpdate: (customer: UserProfile) => void
}

type FulfillmentChoice = 'delivery' | 'self_pickup'
type PaymentMethod = 'razorpay' | 'cod'

// Placeholder fees. Replace with your pricing config when you have one.
const DELIVERY_FEE = 25
const PLATFORM_FEE = 6
const GST_RATE = 0.05

const FONT_DISPLAY = "'Fraunces', Georgia, serif"

const DESSERT_WORDS = [
  'dessert', 'sweet', 'rasmalai', 'gulab', 'jamun', 'brownie',
  'ice cream', 'kulfi', 'halwa', 'kheer', 'ladoo',
]

type DishExtra = Dish & { description?: string | null; category?: string | null }

function isDessert(dish: Dish): boolean {
  const extra = dish as DishExtra
  const text = `${dish.name} ${extra.description ?? ''} ${extra.category ?? ''}`.toLowerCase()
  return DESSERT_WORDS.some((word) => text.includes(word))
}

function formatMoney(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

const inputClass =
  'rounded-xl border border-charcoal-900/15 bg-cream-50 px-4 py-3 font-body text-[14px] text-charcoal-900 outline-none focus:border-chili-400'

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
    draftFromSavedLocation(customer.savedLocation),
  )
  const [isEditingAddress, setIsEditingAddress] = useState(
    () => !isAddressComplete(draftFromSavedLocation(customer.savedLocation)),
  )

  // Coupons
  const [appliedCode, setAppliedCode] = useState<string | null>(null)
  const [couponInput, setCouponInput] = useState('')
  const [couponError, setCouponError] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [showOffers, setShowOffers] = useState(false)

  // Order count, used for first-time offers. -1 = still loading.
  const [orderCount, setOrderCount] = useState(-1)
  useEffect(() => {
    return subscribeToCustomerOrders(
      customer.uid,
      (orders) => setOrderCount(orders.filter((o) => o.status !== 'cancelled').length),
      () => setOrderCount(0),
    )
  }, [customer.uid])

  // ── Amounts ──
  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.dish.price * line.quantity, 0),
    [cart],
  )
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0)
  const hasDessert = cart.some((line) => isDessert(line.dish))

  const couponContext: CouponContext = {
    subtotal,
    fulfillment,
    orderCount,
    hasDessert,
    now: new Date(),
  }

  const appliedCoupon = appliedCode ? findCoupon(appliedCode) : undefined
  const couponResult = appliedCoupon ? evaluateCoupon(appliedCoupon, couponContext) : null
  const couponBlocking = !!couponResult && !couponResult.ok

  const discount = couponResult?.ok ? couponResult.discount : 0
  const freeDelivery = couponResult?.ok ? couponResult.freeDelivery : false
  const taxableAmount = Math.max(0, subtotal - discount)
  const deliveryFee = fulfillment === 'delivery' && !freeDelivery ? DELIVERY_FEE : 0
  const gst = Math.round(taxableAmount * GST_RATE)
  const total = Math.round(taxableAmount + deliveryFee + PLATFORM_FEE + gst)

  const deliveryAddress =
    isEditingAddress || !isAddressComplete(addressDraft) ? null : formatAddress(addressDraft)

  const canPlaceOrder =
    cart.length > 0 && !!deliveryAddress && !couponBlocking && !isPlacingOrder

  // ── Coupon actions ──
  function applyCode(raw: string) {
    const code = raw.trim().toUpperCase()
    if (!code) return
    const coupon = findCoupon(code)
    if (!coupon) {
      setCouponError('That code is not valid. Check the code and try again.')
      return
    }
    setAppliedCode(coupon.code)
    setCouponInput('')
    setCouponError(null)
  }

  function removeCoupon() {
    setAppliedCode(null)
    setCouponError(null)
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
    } catch {
      // Clipboard can be blocked. The code is still shown on screen.
    }
    setCopiedCode(code)
    window.setTimeout(() => setCopiedCode(null), 1500)
  }

  async function pasteCode() {
    try {
      const text = await navigator.clipboard.readText()
      setCouponInput(text.trim().toUpperCase())
      setCouponError(null)
    } catch {
      setCouponError('Paste the code into the box instead.')
    }
  }

  // ── Address ──
  async function handleSaveAddress() {
    if (!isAddressComplete(addressDraft)) return
    setIsEditingAddress(false)
    try {
      const updated = await updateCustomerLocation(customer.uid, serializeAddress(addressDraft))
      onCustomerUpdate(updated)
    } catch {
      // The address still works for this order even if saving it failed.
    }
  }

  // ── Place order ──
  async function handlePlaceOrder() {
    if (!canPlaceOrder || !deliveryAddress) return
    setOrderError(null)
    setPaymentFailed(false)
    setIsPlacingOrder(true)

    try {
      if (paymentMethod === 'razorpay') {
        // The backend must recompute the total and re-check the coupon.
        // Never trust the amount sent from the browser.
        const razorpayOrder = await createRazorpayOrder({
          amountInPaise: total * 100,
          cartLines: cart.map((l) => ({ dishId: l.dish.id, quantity: l.quantity })),
          kitchenId: kitchen.uid,
          customerId: customer.uid,
          deliveryAddress,
          instructions,
          fulfillmentChoice: fulfillment,
        })

        const result = await openRazorpayCheckout({
          order: razorpayOrder,
          customerName: customer.name,
          customerEmail: customer.email,
          customerPhone: customer.phone ?? undefined,
          themeColor: '#e05a2b',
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
      if (paymentMethod === 'razorpay') setPaymentFailed(true)
    } finally {
      setIsPlacingOrder(false)
    }
  }

  // ── Success ──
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
              <p className="mb-2 font-display text-[14px] font-semibold text-charcoal-900">Self pickup</p>
              <ol className="space-y-2 font-body text-[12.5px] text-charcoal-900/70">
                <li>1. We will tell you when the order is ready.</li>
                <li>2. A 4-digit pickup code appears on your order screen.</li>
                <li>3. Show the code at {kitchen.kitchenName || kitchen.kitchenLocation || 'the kitchen'} to collect.</li>
              </ol>
            </div>
          )}

          <div className="mt-6 space-y-1.5 rounded-xl bg-cream-100 p-4 text-left font-body text-[13px]">
            <div className="flex justify-between">
              <span className="text-charcoal-900/50">Order ID</span>
              <span className="font-mono font-semibold text-charcoal-900">{placedOrder.orderId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-charcoal-900/50">Payment</span>
              <span className="font-semibold text-charcoal-900">
                {paymentMethod === 'razorpay'
                  ? 'Paid online'
                  : fulfillment === 'self_pickup'
                    ? 'Cash at pickup'
                    : 'Cash on delivery'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-charcoal-900/50">Total</span>
              <span className="font-semibold text-charcoal-900">{formatMoney(total)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="mt-6 w-full rounded-xl bg-charcoal-900 py-3.5 font-body text-[14px] font-semibold text-white transition hover:bg-charcoal-800"
          >
            Back to kitchens
          </button>
        </motion.div>
      </div>
    )
  }

  // ── Payment failed ──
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
          <div className="mt-6 rounded-xl bg-cream-100 p-4 text-left font-body text-[13px]">
            <div className="flex justify-between">
              <span className="text-charcoal-900/50">Amount</span>
              <span className="font-semibold text-charcoal-900">{formatMoney(total)}</span>
            </div>
            <div className="mt-1.5 flex justify-between">
              <span className="text-charcoal-900/50">Status</span>
              <span className="font-semibold text-chili-600">Not paid</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPaymentFailed(false)
              setOrderError(null)
            }}
            className="mt-6 w-full rounded-xl bg-chili-500 py-3.5 font-body text-[14px] font-semibold text-white transition hover:bg-chili-600"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={onBack}
            className="mt-2.5 w-full rounded-xl py-2.5 font-body text-[13px] font-semibold text-charcoal-900/50 transition hover:bg-cream-100"
          >
            Back to kitchens
          </button>
        </motion.div>
      </div>
    )
  }

  // ── Checkout ──
  const kitchenName = kitchen.kitchenName || kitchen.name
  const offerRows = COUPONS.map((coupon) => ({
    coupon,
    result: evaluateCoupon(coupon, couponContext),
  }))

  const payLabel = isPlacingOrder
    ? 'Placing order…'
    : paymentMethod === 'razorpay'
      ? `Pay ${formatMoney(total)}`
      : 'Place order'

  return (
    <div className="min-h-screen bg-cream-50 pb-36">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-charcoal-900/8 bg-cream-50/95 backdrop-blur-md">
        <div className="flex items-center gap-4 px-5 py-4 sm:px-8 lg:px-12">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-charcoal-900/10 bg-white text-charcoal-900/70 shadow-sm transition hover:text-chili-600"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-chili-600">Checkout</p>
            <h1 className="truncate text-xl font-semibold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
              {kitchenName}
            </h1>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-white px-3.5 py-2 font-body text-[13px] font-semibold text-charcoal-900 shadow-sm ring-1 ring-charcoal-900/8">
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </div>
        </div>
      </header>

      <main className="grid gap-6 px-5 py-8 sm:px-8 lg:grid-cols-3 lg:gap-8 lg:px-12">
        {/* ── 1. YOUR ORDER ── */}
        <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-charcoal-900/5 sm:p-6">
          <h2 className="font-display text-xl font-semibold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
            Your order
          </h2>

          {cart.length === 0 ? (
            <p className="py-8 text-center font-body text-[14px] text-charcoal-900/50">Your cart is empty.</p>
          ) : (
            <div className="mt-4 divide-y divide-charcoal-900/8">
              {cart.map((line) => (
                <div key={line.dish.id} className="flex items-center gap-4 py-3.5">
                  {line.dish.imageUrl ? (
                    <img src={line.dish.imageUrl} alt={line.dish.name} className="h-14 w-14 shrink-0 rounded-2xl object-cover" />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-cream-100 font-display text-xl text-charcoal-900/30">
                      {line.dish.name.charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-body text-[15px] font-semibold text-charcoal-900">{line.dish.name}</p>
                    <p className="font-body text-[13px] text-charcoal-900/55">
                      {formatMoney(line.dish.price)} each · {formatMoney(line.dish.price * line.quantity)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 rounded-full border border-charcoal-900/10 bg-cream-50 p-1">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => onUpdateQuantity(line.dish.id, line.quantity === 1 ? 0 : line.quantity - 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-charcoal-900/65 transition hover:bg-white hover:text-chili-600"
                    >
                      {line.quantity === 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                    </button>
                    <span className="w-6 text-center font-mono text-[14px] font-semibold text-charcoal-900">{line.quantity}</span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => onUpdateQuantity(line.dish.id, line.quantity + 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-charcoal-900/65 transition hover:bg-white hover:text-chili-600"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Cooking instructions (optional), for example: less spicy"
            rows={2}
            className="mt-3 w-full resize-none rounded-2xl border border-dashed border-charcoal-900/20 bg-cream-50 px-4 py-3 font-body text-[14px] text-charcoal-900 outline-none placeholder:text-charcoal-900/40 focus:border-chili-400"
          />

          {/* Fulfilment */}
          <div className="mt-6 border-t border-charcoal-900/8 pt-5">
            <p className="mb-3 font-body text-[13px] font-semibold text-charcoal-900/60">How do you want it?</p>
            <div className="grid grid-cols-2 gap-3">
              {([
                { key: 'delivery', label: 'Delivery', sub: `${formatMoney(DELIVERY_FEE)}`, Icon: Bike },
                { key: 'self_pickup', label: 'Self pickup', sub: 'No fee', Icon: Store },
              ] as const).map(({ key, label, sub, Icon }) => {
                const selected = fulfillment === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFulfillment(key)}
                    className={`flex items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
                      selected ? 'border-chili-500 bg-chili-500/5' : 'border-charcoal-900/10 hover:border-charcoal-900/25'
                    }`}
                  >
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${selected ? 'bg-chili-500 text-white' : 'bg-cream-100 text-charcoal-900/60'}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block font-body text-[14px] font-semibold text-charcoal-900">{label}</span>
                      <span className="block font-body text-[12px] text-charcoal-900/55">{sub}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Address */}
          <div className="mt-5">
            <div className="flex items-center justify-between gap-3">
              <p className="font-body text-[13px] font-semibold text-charcoal-900/60">
                {fulfillment === 'self_pickup' ? 'Your details' : 'Delivery address'}
              </p>
              {!isEditingAddress && isAddressComplete(addressDraft) && (
                <button
                  type="button"
                  onClick={() => setIsEditingAddress(true)}
                  className="flex items-center gap-1.5 font-body text-[13px] font-semibold text-chili-600 hover:text-chili-500"
                >
                  <Pencil className="h-3.5 w-3.5" /> Change
                </button>
              )}
            </div>

            {isEditingAddress ? (
              <div className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={addressDraft.houseNo}
                    onChange={(e) => setAddressDraft((a) => ({ ...a, houseNo: e.target.value }))}
                    placeholder="Flat / house no. *"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={addressDraft.landmark}
                    onChange={(e) => setAddressDraft((a) => ({ ...a, landmark: e.target.value }))}
                    placeholder="Landmark (optional)"
                    className={inputClass}
                  />
                </div>
                <input
                  type="text"
                  value={addressDraft.area}
                  onChange={(e) => setAddressDraft((a) => ({ ...a, area: e.target.value }))}
                  placeholder="Street, area, locality *"
                  className={`w-full ${inputClass}`}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={addressDraft.city}
                    onChange={(e) => setAddressDraft((a) => ({ ...a, city: e.target.value }))}
                    placeholder="City *"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={addressDraft.pincode}
                    onChange={(e) =>
                      setAddressDraft((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) }))
                    }
                    placeholder="Pincode *"
                    className={inputClass}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSaveAddress}
                    disabled={!isAddressComplete(addressDraft)}
                    className="rounded-xl bg-chili-500 px-5 py-2.5 font-body text-[13px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-50"
                  >
                    Save address
                  </button>
                  <p className="font-body text-[12px] text-charcoal-900/45">* Required</p>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex items-start gap-3 rounded-2xl bg-cream-50 p-4">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-chili-500" />
                <p className="font-body text-[14px] text-charcoal-900/80">
                  {isAddressComplete(addressDraft) ? formatAddress(addressDraft) : 'Add your address to continue.'}
                </p>
              </div>
            )}

            {fulfillment === 'self_pickup' && (
              <p className="mt-3 flex items-start gap-2 font-body text-[12.5px] text-charcoal-900/65">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-chili-500" />
                Pick up from {kitchen.kitchenLocation || kitchenName}. A pickup code appears on your order screen once it is ready.
              </p>
            )}
          </div>
        </section>

        {/* ── 2. BILL DETAILS ── */}
        <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-charcoal-900/5 sm:p-6">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-gold-600" />
            <h2 className="font-display text-xl font-semibold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
              Bill details
            </h2>
          </div>

          <div className="mt-4 space-y-2.5 font-body text-[14px]">
            <div className="flex justify-between text-charcoal-900/75">
              <span>Item total ({itemCount} {itemCount === 1 ? 'item' : 'items'})</span>
              <span>{formatMoney(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between font-semibold text-green-700">
                <span>Coupon ({appliedCode})</span>
                <span>−{formatMoney(discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-charcoal-900/75">
              <span>Delivery fee</span>
              <span>
                {fulfillment === 'self_pickup'
                  ? 'Not applicable'
                  : freeDelivery
                    ? <span className="font-semibold text-green-700">Free</span>
                    : formatMoney(DELIVERY_FEE)}
              </span>
            </div>
            <div className="flex justify-between text-charcoal-900/75">
              <span>Platform fee</span>
              <span>{formatMoney(PLATFORM_FEE)}</span>
            </div>
            <div className="flex justify-between text-charcoal-900/75">
              <span>GST ({Math.round(GST_RATE * 100)}%)</span>
              <span>{formatMoney(gst)}</span>
            </div>
            <div className="mt-3 flex justify-between border-t border-charcoal-900/10 pt-3 text-[16px] font-bold text-charcoal-900">
              <span>To pay</span>
              <span>{formatMoney(total)}</span>
            </div>
          </div>

          {/* Coupon entry */}
          <div className="mt-5 border-t border-charcoal-900/8 pt-5">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-chili-500" />
              <p className="font-body text-[14px] font-semibold text-charcoal-900">Offers and discounts</p>
            </div>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => {
                  setCouponInput(e.target.value.toUpperCase())
                  setCouponError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applyCode(couponInput)
                }}
                placeholder="Enter or paste a code"
                className="min-w-0 flex-1 rounded-xl border border-charcoal-900/15 bg-cream-50 px-4 py-2.5 font-mono text-[13px] uppercase tracking-wider text-charcoal-900 outline-none focus:border-chili-400"
              />
              <button
                type="button"
                onClick={pasteCode}
                aria-label="Paste code from clipboard"
                className="flex items-center justify-center rounded-xl border border-charcoal-900/15 bg-white px-3 text-charcoal-900/70 transition hover:text-chili-600"
              >
                <Clipboard className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => applyCode(couponInput)}
                disabled={!couponInput.trim()}
                className="rounded-xl bg-charcoal-900 px-4 font-body text-[13px] font-semibold text-white transition hover:bg-charcoal-800 disabled:opacity-40"
              >
                Apply
              </button>
            </div>
            {couponError && <p className="mt-2 font-body text-[12.5px] text-chili-600">{couponError}</p>}

            {/* Applied state */}
            {appliedCoupon && couponResult && (
              <div
                className={`mt-3 flex items-start justify-between gap-3 rounded-2xl p-3.5 ${
                  couponResult.ok ? 'bg-green-600/10' : 'bg-chili-500/10'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      couponResult.ok ? 'bg-green-600 text-white' : 'bg-chili-500 text-white'
                    }`}
                  >
                    {couponResult.ok ? <Check className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                  </span>
                  <div>
                    <p className="font-body text-[13.5px] font-semibold text-charcoal-900">
                      {appliedCoupon.code} {couponResult.ok ? 'applied' : 'not applied'}
                    </p>
                    <p className="font-body text-[12.5px] text-charcoal-900/65">
                      {couponResult.ok
                        ? couponResult.discount > 0
                          ? `You save ${formatMoney(couponResult.discount)}${couponResult.freeDelivery ? ' and delivery is free' : ''}`
                          : 'Delivery is free'
                        : couponResult.reason}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={removeCoupon}
                  className="shrink-0 font-body text-[12.5px] font-semibold text-chili-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowOffers((s) => !s)}
              aria-expanded={showOffers}
              className="mt-4 flex w-full items-center justify-between rounded-xl px-1 py-2 font-body text-[13px] font-semibold text-chili-600 transition hover:text-chili-500"
            >
              {showOffers ? 'Hide offers' : `View offers (${COUPONS.length})`}
              <ChevronDown className={`h-4 w-4 transition-transform ${showOffers ? 'rotate-180' : ''}`} />
            </button>

            {showOffers && (
              <div className="mt-2 space-y-2.5">
                {offerRows.map(({ coupon, result }) => {
                  const Icon = coupon.icon
                  const isApplied = appliedCode === coupon.code
                  const eligible = result.ok
                  return (
                    <div
                      key={coupon.code}
                      className={`rounded-2xl border p-3.5 transition ${
                        isApplied ? 'border-chili-500 bg-chili-500/5' : 'border-charcoal-900/10 bg-white'
                      } ${eligible ? '' : 'opacity-70'}`}
                    >
                      <div className="flex items-start gap-3">
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${coupon.from} ${coupon.to} text-white`}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-display text-[15px] font-semibold text-charcoal-900">{coupon.headline}</p>
                            <span className="rounded-md bg-charcoal-900/5 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-charcoal-900">
                              {coupon.code}
                            </span>
                          </div>
                          <p className="mt-0.5 font-body text-[12.5px] text-charcoal-900/65">{coupon.subtitle}</p>
                          <p className={`mt-1 font-body text-[12px] ${eligible ? 'text-green-700' : 'text-charcoal-900/50'}`}>
                            {eligible ? 'Available for this order' : result.reason}
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => copyCode(coupon.code)}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-charcoal-900/15 bg-white py-2 font-body text-[12.5px] font-semibold text-charcoal-900 transition hover:border-chili-300 hover:text-chili-600"
                        >
                          {copiedCode === coupon.code ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedCode === coupon.code ? 'Copied' : 'Copy code'}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyCode(coupon.code)}
                          disabled={!eligible || isApplied}
                          className="flex-1 rounded-lg bg-chili-500 py-2 font-body text-[12.5px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-40"
                        >
                          {isApplied ? 'Applied' : 'Apply'}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {couponBlocking && (
            <p className="mt-4 rounded-xl bg-chili-500/10 px-3.5 py-2.5 font-body text-[12.5px] text-chili-700">
              Remove the coupon or choose a valid one to continue.
            </p>
          )}
        </section>

        {/* ── 3. PAYMENT METHOD ── */}
        <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-charcoal-900/5 sm:p-6">
          <h2 className="font-display text-xl font-semibold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
            Payment method
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setPaymentMethod('razorpay')}
              className={`flex items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
                paymentMethod === 'razorpay' ? 'border-chili-500 bg-chili-500/5' : 'border-charcoal-900/10 hover:border-charcoal-900/25'
              }`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-gold-400 to-chili-500 text-white">
                <Smartphone className="h-5 w-5" />
              </span>
              <span>
                <span className="block font-body text-[14px] font-semibold text-charcoal-900">UPI, card or netbanking</span>
                <span className="block font-body text-[12px] text-charcoal-900/55">Secure payment via Razorpay</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('cod')}
              className={`flex items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
                paymentMethod === 'cod' ? 'border-chili-500 bg-chili-500/5' : 'border-charcoal-900/10 hover:border-charcoal-900/25'
              }`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cream-100 text-charcoal-900/70">
                <Wallet className="h-5 w-5" />
              </span>
              <span>
                <span className="block font-body text-[14px] font-semibold text-charcoal-900">
                  {fulfillment === 'self_pickup' ? 'Pay at pickup' : 'Cash on delivery'}
                </span>
                <span className="block font-body text-[12px] text-charcoal-900/55">
                  {fulfillment === 'self_pickup' ? 'Pay when you collect' : 'Pay when your order arrives'}
                </span>
              </span>
            </button>
          </div>
          <p className="mt-4 flex items-center gap-1.5 font-body text-[12px] text-charcoal-900/45">
            <ShieldCheck className="h-3.5 w-3.5" /> Payments are encrypted and processed securely
          </p>
        </section>

        <div className="space-y-3 lg:col-span-3">
          {orderError && (
            <p className="rounded-xl bg-chili-50 px-4 py-3 font-body text-[13px] text-chili-600">{orderError}</p>
          )}
          {!deliveryAddress && cart.length > 0 && (
            <p className="text-center font-body text-[12px] text-charcoal-900/50">Add your address to continue.</p>
          )}
        </div>
      </main>

      {/* Fixed pay bar: always visible, no scrolling needed */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-charcoal-900/10 bg-white/95 px-5 py-3.5 backdrop-blur-md">
        <div className="flex w-full items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-body text-[12px] text-charcoal-900/55">To pay</p>
            <p className="font-display text-xl font-bold text-charcoal-900">{formatMoney(total)}</p>
          </div>
          <button
            type="button"
            onClick={handlePlaceOrder}
            disabled={!canPlaceOrder}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-chili-500 py-3.5 font-body text-[15px] font-bold text-white shadow-lg shadow-chili-500/25 transition hover:bg-chili-600 disabled:opacity-50 lg:flex-none lg:w-[420px]"
          >
            {isPlacingOrder && <Loader2 className="h-4 w-4 animate-spin" />}
            {payLabel}
          </button>
        </div>
      </div>
    </div>
  )
}