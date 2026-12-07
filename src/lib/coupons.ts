import {
  Gift,
  Percent,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  UserPlus,
  type LucideIcon,
} from 'lucide-react'

// Single source of truth for all KANA coupons. The dashboard shows these,
// and the checkout validates and applies them.
// Discounts apply to the food subtotal only. Delivery fee and GST are
// calculated separately in OrderingPage.

export interface CouponRules {
  flat?: number            // fixed rupee discount
  percent?: number         // percentage of food subtotal
  maxDiscount?: number     // cap for percentage discounts
  minSubtotal?: number     // minimum food subtotal
  freeDelivery?: boolean   // removes the delivery fee
  deliveryOnly?: boolean
  selfPickupOnly?: boolean
  dessertOnly?: boolean    // needs at least one dessert in the cart
  weekendOnly?: boolean
  maxOrderCount?: number   // valid only while the customer has fewer orders than this
}

export interface KanaCoupon {
  code: string
  headline: string
  subtitle: string
  terms: string
  icon: LucideIcon
  from: string
  to: string
  newUsersOnly?: boolean   // only valid with zero previous (non-cancelled) orders
  referralOnly?: boolean   // not applied at checkout
  rules: CouponRules
}

export const COUPONS: KanaCoupon[] = [
  {
    code: 'FIRST100',
    headline: '₹100 OFF',
    subtitle: 'Your first order above ₹199',
    terms: 'New customers only. One use per account.',
    newUsersOnly: true,
    icon: Gift,
    from: 'from-chili-500',
    to: 'to-chili-600',
    rules: { flat: 100, minSubtotal: 199 },
  },
  {
    code: 'FREEDEL',
    headline: 'Free delivery',
    subtitle: 'On your first 2 delivery orders',
    terms: 'Delivery orders only. Not valid for self pickup.',
    newUsersOnly: false,
    icon: Truck,
    from: 'from-orange-500',
    to: 'to-amber-500',
    rules: { freeDelivery: true, deliveryOnly: true, maxOrderCount: 2 },
  },
  {
    code: 'WELCOME50',
    headline: '50% OFF',
    subtitle: 'Up to ₹75 on your first order',
    terms: 'New customers only. Maximum discount ₹75.',
    newUsersOnly: true,
    icon: Sparkles,
    from: 'from-fuchsia-500',
    to: 'to-rose-500',
    rules: { percent: 50, maxDiscount: 75 },
  },
  {
    code: 'KANA20',
    headline: '20% OFF',
    subtitle: 'On orders above ₹349',
    terms: 'All kitchens. Maximum discount ₹120.',
    icon: Percent,
    from: 'from-violet-600',
    to: 'to-indigo-600',
    rules: { percent: 20, maxDiscount: 120, minSubtotal: 349 },
  },
  {
    code: 'PICKUP30',
    headline: '₹30 OFF',
    subtitle: 'On self pickup orders',
    terms: 'Applies when you choose self pickup at checkout.',
    icon: ShoppingBag,
    from: 'from-sky-500',
    to: 'to-cyan-600',
    rules: { flat: 30, selfPickupOnly: true },
  },
  {
    code: 'WEEKEND15',
    headline: '15% OFF',
    subtitle: 'Weekend lunch and dinner',
    terms: 'Saturday and Sunday only. Maximum discount ₹60.',
    icon: Tag,
    from: 'from-amber-500',
    to: 'to-orange-600',
    rules: { percent: 15, maxDiscount: 60, weekendOnly: true },
  },
  {
    code: 'SWEET40',
    headline: '₹40 OFF',
    subtitle: 'On desserts above ₹150',
    terms: 'Needs a dessert in your cart.',
    icon: Sparkles,
    from: 'from-pink-500',
    to: 'to-rose-600',
    rules: { flat: 40, minSubtotal: 150, dessertOnly: true },
  },
  {
    code: 'REFER100',
    headline: '₹100 credit',
    subtitle: 'Refer a friend, you both earn',
    terms: 'Credit is added after your friend’s first delivered order.',
    referralOnly: true,
    icon: UserPlus,
    from: 'from-green-500',
    to: 'to-emerald-600',
    rules: {},
  },
]

export interface CouponContext {
  subtotal: number
  fulfillment: 'delivery' | 'self_pickup'
  orderCount: number       // -1 while the order history is still loading
  hasDessert: boolean
  now: Date
}

export type CouponResult =
  | { ok: true; coupon: KanaCoupon; discount: number; freeDelivery: boolean }
  | { ok: false; coupon: KanaCoupon; reason: string }

export function findCoupon(code: string): KanaCoupon | undefined {
  const normalised = code.trim().toUpperCase()
  return COUPONS.find((c) => c.code === normalised)
}

// The one place where coupon rules are decided. Used for both the coupon
// list and the bill, so the displayed discount always matches the total.
export function evaluateCoupon(coupon: KanaCoupon, ctx: CouponContext): CouponResult {
  const fail = (reason: string): CouponResult => ({ ok: false, coupon, reason })
  const r = coupon.rules

  if (coupon.referralOnly) {
    return fail('Referral credit is added after your friend’s first delivered order, not at checkout.')
  }
  if (ctx.orderCount < 0) {
    return fail('Checking your eligibility…')
  }
  if (coupon.newUsersOnly && ctx.orderCount > 0) {
    return fail('This offer is only for first-time orders.')
  }
  if (r.maxOrderCount !== undefined && ctx.orderCount >= r.maxOrderCount) {
    return fail(`Valid only on your first ${r.maxOrderCount} orders.`)
  }
  if (r.deliveryOnly && ctx.fulfillment !== 'delivery') {
    return fail('Valid for delivery orders only. Switch to delivery to use it.')
  }
  if (r.selfPickupOnly && ctx.fulfillment !== 'self_pickup') {
    return fail('Valid for self pickup orders only.')
  }
  if (r.dessertOnly && !ctx.hasDessert) {
    return fail('Add a dessert from the kitchen to use this offer.')
  }
  if (r.weekendOnly && ctx.now.getDay() !== 0 && ctx.now.getDay() !== 6) {
    return fail('Valid on Saturdays and Sundays only.')
  }
  if (r.minSubtotal !== undefined && ctx.subtotal < r.minSubtotal) {
    return fail(`Add ₹${r.minSubtotal - ctx.subtotal} more to your food total to use this offer.`)
  }

  let discount = 0
  if (r.flat !== undefined) discount = r.flat
  if (r.percent !== undefined) discount = Math.round((ctx.subtotal * r.percent) / 100)
  if (r.maxDiscount !== undefined) discount = Math.min(discount, r.maxDiscount)
  discount = Math.min(discount, ctx.subtotal)

  const freeDelivery = !!r.freeDelivery
  if (discount === 0 && !freeDelivery) {
    return fail('This offer does not add a benefit to your order.')
  }

  return { ok: true, coupon, discount, freeDelivery }
}