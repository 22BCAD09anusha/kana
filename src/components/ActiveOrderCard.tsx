import { useEffect, useState } from 'react'
import { Bike, ChefHat, Store, Truck, type LucideIcon } from 'lucide-react'
import { fetchUserProfile } from '../lib/authService'
import type { Order } from '../lib/orderService'
import type { UserProfile } from '../types'
import OrderTrackingModal from './OrderTrackingModal'

const ACTIVE_STATUSES = ['pending', 'accepted', 'preparing', 'out_for_delivery', 'ready_for_pickup']

const FONT_DISPLAY = "'Fraunces', Georgia, serif"

function isPickup(order: Order): boolean {
  return order.fulfillmentMode === 'self_pickup' || order.fulfillmentChoice === 'self_pickup'
}

// 0 = placed, 1 = preparing, 2 = on the way / ready, 3 = done
function progressStep(order: Order): number {
  switch (order.status) {
    case 'accepted':
    case 'preparing':
      return 1
    case 'out_for_delivery':
    case 'ready_for_pickup':
      return 2
    case 'completed':
      return 3
    default:
      return 0
  }
}

function foodText(order: Order): string {
  switch (order.status) {
    case 'accepted':
      return 'Kitchen accepted your order'
    case 'preparing':
      return 'Being prepared now'
    case 'out_for_delivery':
    case 'ready_for_pickup':
      return 'Ready'
    case 'completed':
      return 'Done'
    default:
      return 'Waiting for the kitchen to accept'
  }
}

function deliveryText(order: Order): string {
  if (isPickup(order)) {
    if (order.status === 'ready_for_pickup' || order.status === 'out_for_delivery') {
      return 'Ready — collect from the kitchen'
    }
    if (order.status === 'completed') return 'Picked up'
    return 'Ready for pickup once the food is done'
  }
  if (order.status === 'completed') return 'Delivered'
  if (order.status === 'out_for_delivery') {
    return order.deliveryPartnerName ? `On the way with ${order.deliveryPartnerName}` : 'On the way'
  }
  if (order.deliveryPartnerName) return `${order.deliveryPartnerName} will pick it up`
  return 'A delivery partner will be assigned when the food is ready'
}

function StatusTile({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-cream-50 p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-chili-500/10 text-chili-600">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-charcoal-900/50">{title}</p>
        <p className="mt-0.5 font-body text-[14px] font-semibold text-charcoal-900">{text}</p>
      </div>
    </div>
  )
}

export default function ActiveOrderCard({ orders }: { orders: Order[] | null }) {
  const active = (orders ?? [])
    .filter((o) => ACTIVE_STATUSES.includes(String(o?.status)))
    .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))[0]

  const [kitchen, setKitchen] = useState<UserProfile | null>(null)
  const [tracking, setTracking] = useState(false)
  const cookId = active?.cookId ?? null

  useEffect(() => {
    if (!cookId) {
      setKitchen(null)
      return
    }
    let cancelled = false
    fetchUserProfile(cookId)
      .then((profile) => {
        if (!cancelled) setKitchen(profile)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [cookId])

  if (!active) return null

  const pickup = isPickup(active)
  const step = progressStep(active)
  const steps = pickup
    ? ['Placed', 'Preparing', 'Ready', 'Picked up']
    : ['Placed', 'Preparing', 'On the way', 'Delivered']
  const kitchenName = kitchen?.kitchenName || kitchen?.name || 'Your kitchen'
  const total = typeof active.total === 'number' ? `₹${Math.round(active.total)}` : ''

  return (
    <>
      <section className="mb-7 overflow-hidden rounded-2xl border border-chili-500/20 bg-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-charcoal-900/8 bg-cream-50 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-green-500" />
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-chili-600">Active order</p>
          </div>
          <p className="font-body text-[14px] font-semibold text-charcoal-900" style={{ fontFamily: FONT_DISPLAY }}>
            {kitchenName}
          </p>
        </div>

        <div className="px-5 py-5">
          <ol className="grid grid-cols-4 gap-2">
            {steps.map((label, index) => {
              const done = index <= step
              return (
                <li key={label} className="min-w-0">
                  <div className={`h-1.5 rounded-full ${done ? 'bg-chili-500' : 'bg-charcoal-900/10'}`} />
                  <p className={`mt-2 truncate font-body text-[12px] font-semibold ${done ? 'text-charcoal-900' : 'text-charcoal-900/40'}`}>
                    {label}
                  </p>
                </li>
              )
            })}
          </ol>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <StatusTile icon={ChefHat} title="Food" text={foodText(active)} />
            <StatusTile icon={pickup ? Store : Bike} title={pickup ? 'Pickup' : 'Delivery'} text={deliveryText(active)} />
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="font-body text-[13px] text-charcoal-900/60">
              {total} · {pickup ? 'Self pickup' : 'Delivery'}
            </p>
            <button
              type="button"
              onClick={() => setTracking(true)}
              className="flex items-center gap-2 rounded-full bg-charcoal-900 px-5 py-2.5 font-body text-[13px] font-semibold text-white transition hover:bg-charcoal-800"
            >
              {pickup ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
              Track live
            </button>
          </div>
        </div>
      </section>

      {tracking && <OrderTrackingModal orderId={active.id} onClose={() => setTracking(false)} />}
    </>
  )
}