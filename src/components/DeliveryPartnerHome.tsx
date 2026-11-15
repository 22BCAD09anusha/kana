import { useEffect, useMemo, useState } from 'react'
import {
  Bike,
  Mail,
  Phone,
  Star,
  MessageSquare,
  Loader2,
  PackageCheck,
  Route,
  Award,
  UserRound,
  Sparkles,
  CalendarDays,
  Clock3,
  ClipboardList,
} from 'lucide-react'
import type { UserProfile } from '../types'
import { subscribeToDeliveryOrders, type Order, type Review } from '../lib/orderService'
import {
  subscribeToPartnerRatings,
  computePartnerStats,
  fetchFoodReviews,
  type DeliveryRating,
} from '../lib/partnerFeedbackService'

const FONT_DISPLAY = "'Fraunces', Georgia, serif"

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function formatDate(seconds?: number): string {
  if (!seconds) return 'Recently'
  return new Date(seconds * 1000).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/**
 * Order status values can differ between parts of an app.
 * Normalize the value before comparing it so "Delivered",
 * "DELIVERED", and "completed" are all treated consistently.
 */
function normalizedStatus(status: unknown): string {
  return String(status ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
}

function isCompletedStatus(status: unknown): boolean {
  const value = normalizedStatus(status)
  return ['completed', 'complete', 'delivered', 'success', 'successful'].includes(value)
}

function statusLabel(status: unknown): string {
  const value = normalizedStatus(status)
  if (!value) return 'Status unavailable'
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function StarRow({ value, size = 'h-4 w-4' }: { value: number; size?: string }) {
  return (
    <div className="flex gap-0.5" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${size} ${n <= value ? 'fill-gold-500 text-gold-500' : 'text-charcoal-900/15'}`}
        />
      ))}
    </div>
  )
}

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  iconStyle,
}: {
  label: string
  value: string
  sub: string
  icon: typeof PackageCheck
  iconStyle: string
}) {
  return (
    <article className="group relative min-w-0 overflow-hidden rounded-3xl border border-charcoal-900/10 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg sm:p-6">
      <div className={`mb-5 flex h-11 w-11 items-center justify-center rounded-2xl ${iconStyle}`}>
        <Icon className="h-5 w-5" />
      </div>
      <p className="font-body text-[11px] font-extrabold uppercase tracking-[0.15em] text-charcoal-900/55">{label}</p>
      <p className="mt-2 break-words font-body text-3xl font-black leading-none tracking-tight text-charcoal-900 sm:text-4xl">{value}</p>
      <p className="mt-3 font-body text-xs font-semibold text-charcoal-900/55">{sub}</p>
      <div className="pointer-events-none absolute -bottom-8 -right-5 h-24 w-24 rounded-full bg-gold-400/10 transition-transform duration-300 group-hover:scale-150" />
    </article>
  )
}

export default function DeliveryPartnerHome({ profile }: { profile: UserProfile }) {
  const [orders, setOrders] = useState<Order[]>([])
  const [ratings, setRatings] = useState<DeliveryRating[]>([])
  const [foodReviews, setFoodReviews] = useState<Record<string, Review>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    return subscribeToDeliveryOrders(
      profile.uid,
      (next) => {
        setOrders(next)
        setLoading(false)
        setError(null)
      },
      () => {
        setError('Could not load your deliveries. Please refresh and try again.')
        setLoading(false)
      },
    )
  }, [profile.uid])

  useEffect(() => {
    return subscribeToPartnerRatings(
      profile.uid,
      setRatings,
      () => setError('Could not load customer ratings.'),
    )
  }, [profile.uid])

  // Count both "completed" and "delivered" orders.
  const completedOrders = useMemo(
    () => orders.filter((order) => isCompletedStatus(order.status)),
    [orders],
  )

  const completedIds = useMemo(() => completedOrders.map((order) => order.id), [completedOrders])
  const completedKey = completedIds.join(',')

  useEffect(() => {
    if (completedIds.length === 0) {
      setFoodReviews({})
      return
    }

    let cancelled = false
    fetchFoodReviews(completedIds)
      .then((map) => {
        if (!cancelled) setFoodReviews(map)
      })
      .catch(() => {
        // Delivery information remains available even if food reviews fail to load.
      })

    return () => {
      cancelled = true
    }
    // completedKey represents the list of completed order IDs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completedKey])

  const computedStats = useMemo(
    () => computePartnerStats(profile.uid, orders, ratings),
    [profile.uid, orders, ratings],
  )

  // Use the normalized count for the displayed total rather than relying
  // on the service helper's single status comparison.
  const deliveriesMade = completedOrders.length

  const ratingByOrder = useMemo(
    () => Object.fromEntries(ratings.map((rating) => [rating.orderId, rating])) as Record<string, DeliveryRating>,
    [ratings],
  )

  const feedbackOrders = completedOrders.filter(
    (order) => ratingByOrder[order.id] || foodReviews[order.id],
  )

  const displayName = profile.name || 'Partner'
  const averageRating = computedStats.averageRating
  const ratingCount = computedStats.ratingCount

  return (
    <div className="relative left-1/2 w-[min(1680px,calc(100vw-48px))] min-w-0 -translate-x-1/2 space-y-7 px-1 pb-10 sm:w-[min(1680px,calc(100vw-64px))] sm:px-2 xl:space-y-8">
      {/* Full-width welcome banner */}
      <section className="relative isolate overflow-hidden rounded-[30px] bg-charcoal-900 px-6 py-8 text-white shadow-xl sm:px-9 sm:py-10 xl:px-12">
        <div className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full border-[42px] border-gold-500/10" />
        <div className="pointer-events-none absolute -bottom-32 right-[22%] h-72 w-72 rounded-full bg-gold-500/10 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-7 lg:flex-row lg:items-center">
          <div className="max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-gold-400/30 bg-gold-400/10 px-3 py-1.5 font-body text-[11px] font-extrabold uppercase tracking-[0.2em] text-gold-300">
              <Sparkles className="h-3.5 w-3.5" /> {greeting()}
            </div>
            <h1 className="text-4xl font-black leading-tight tracking-tight sm:text-5xl xl:text-6xl" style={{ fontFamily: FONT_DISPLAY }}>
              Welcome, {displayName}
            </h1>
            <p className="mt-4 max-w-xl font-body text-sm font-medium leading-6 text-white/70 sm:text-base">
              Your dedication keeps KANA moving. Here’s a look at your deliveries, performance and customer feedback.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-gold-500/40 bg-gold-500/10 px-4 py-2 font-body text-xs font-extrabold uppercase tracking-wider text-gold-300">
                <Bike className="h-4 w-4" /> KANA delivery partner
              </span>
              <a href="#your-deliveries" className="inline-flex items-center gap-2 rounded-full bg-gold-400 px-4 py-2 font-body text-xs font-black text-charcoal-900 transition hover:bg-gold-300">
                <ClipboardList className="h-4 w-4" /> Go to deliveries
              </a>
            </div>
          </div>

          <div className="grid w-full grid-cols-2 gap-3 sm:max-w-[390px] lg:max-w-[340px]">
            <div className="rounded-2xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur-sm">
              <PackageCheck className="mb-3 h-5 w-5 text-gold-300" />
              <p className="font-body text-2xl font-black text-white">{loading ? '—' : deliveriesMade}</p>
              <p className="mt-1 font-body text-[10px] font-bold uppercase tracking-wider text-white/55">Delivered orders</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur-sm">
              <Star className="mb-3 h-5 w-5 text-gold-300" />
              <p className="font-body text-2xl font-black text-white">
                {averageRating != null ? averageRating.toFixed(1) : '—'}
              </p>
              <p className="mt-1 font-body text-[10px] font-bold uppercase tracking-wider text-white/55">Your rating</p>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <p className="rounded-2xl border border-chili-500/30 bg-chili-500/5 px-5 py-4 font-body text-sm font-bold text-chili-700">
          {error}
        </p>
      )}

      {/* Performance cards */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-body text-[11px] font-extrabold uppercase tracking-[0.2em] text-gold-700">Your activity</p>
            <h2 className="mt-1 font-body text-2xl font-black text-charcoal-900 sm:text-3xl">Performance overview</h2>
          </div>
          <p className="font-body text-xs font-semibold text-charcoal-900/45">Updated from your delivery activity</p>
        </div>

        {loading ? (
          <div className="flex min-h-40 items-center justify-center rounded-3xl border border-charcoal-900/10 bg-white">
            <Loader2 className="h-7 w-7 animate-spin text-gold-600" />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            <StatCard
              label="Deliveries made"
              value={String(deliveriesMade)}
              sub="Orders successfully delivered"
              icon={PackageCheck}
              iconStyle="bg-gold-400/20 text-gold-700"
            />
            <StatCard
              label="Distance covered"
              value={`${Number(computedStats.kmCovered || 0).toFixed(1)} km`}
              sub="Recorded kitchen-to-customer distance"
              icon={Route}
              iconStyle="bg-orange-100 text-orange-700"
            />
            <StatCard
              label="Customer rating"
              value={averageRating != null ? averageRating.toFixed(1) : '—'}
              sub={ratingCount > 0 ? `Based on ${ratingCount} rating${ratingCount === 1 ? '' : 's'}` : 'No ratings received yet'}
              icon={Star}
              iconStyle="bg-amber-100 text-amber-700"
            />
          </div>
        )}
      </section>

      {/* Three-column dashboard: useful information fills both sides of the page */}
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(210px,0.68fr)_minmax(0,2.2fr)] 2xl:grid-cols-[minmax(225px,0.68fr)_minmax(0,2.25fr)_minmax(270px,0.82fr)]">
        {/* Left rail: quick activity and delivery guidance */}
        <aside className="min-w-0 space-y-5 xl:sticky xl:top-5">
          <section className="overflow-hidden rounded-[26px] border border-charcoal-900/10 bg-white shadow-sm">
            <div className="bg-[#fff5e3] px-5 py-5">
              <p className="font-body text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-800">At a glance</p>
              <h2 className="mt-1 font-body text-xl font-black text-charcoal-900">Delivery summary</h2>
              <p className="mt-1 font-body text-xs leading-5 text-charcoal-900/55">A quick snapshot of your assigned work</p>
            </div>
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="font-body text-sm font-semibold text-charcoal-900/65">All assigned orders</span>
                <span className="font-body text-xl font-black text-charcoal-900">{loading ? '—' : orders.length}</span>
              </div>
              <div className="h-px bg-charcoal-900/10" />
              <div className="flex items-center justify-between gap-3">
                <span className="font-body text-sm font-semibold text-charcoal-900/65">Delivered successfully</span>
                <span className="font-body text-xl font-black text-green-700">{loading ? '—' : deliveriesMade}</span>
              </div>
              <div className="h-px bg-charcoal-900/10" />
              <div className="flex items-center justify-between gap-3">
                <span className="font-body text-sm font-semibold text-charcoal-900/65">Other order statuses</span>
                <span className="font-body text-xl font-black text-gold-800">{loading ? '—' : Math.max(orders.length - deliveriesMade, 0)}</span>
              </div>
              <div className="pt-1">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-body text-[10px] font-extrabold uppercase tracking-wider text-charcoal-900/50">Delivered share</span>
                  <span className="font-body text-xs font-black text-charcoal-900">
                    {loading || orders.length === 0 ? '—' : `${Math.round((deliveriesMade / orders.length) * 100)}%`}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-charcoal-900/10">
                  <div
                    className="h-full rounded-full bg-gold-500 transition-all"
                    style={{ width: `${loading || orders.length === 0 ? 0 : Math.min((deliveriesMade / orders.length) * 100, 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

        </aside>

        {/* Main column: deliveries and feedback */}
        <div className="min-w-0 space-y-7">
          <section id="your-deliveries" className="overflow-hidden rounded-[28px] border-2 border-gold-500/25 bg-white shadow-md ring-1 ring-gold-500/5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-charcoal-900/10 bg-[#fff5e3] px-5 py-5 sm:px-7 sm:py-6">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-charcoal-900 text-gold-300">
                  <ClipboardList className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-body text-2xl font-black text-charcoal-900 sm:text-3xl">Your Deliveries</h2>
                  <p className="font-body text-sm font-semibold text-charcoal-900/60">Your assigned orders and delivery status</p>
                </div>
              </div>
              <span className="rounded-full bg-gold-400/20 px-3 py-1.5 font-body text-xs font-extrabold text-charcoal-900">
                {orders.length} {orders.length === 1 ? 'order' : 'orders'}
              </span>
            </div>

            {loading ? (
              <div className="flex min-h-36 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-gold-600" />
              </div>
            ) : orders.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-400/15 text-gold-700">
                  <Bike className="h-6 w-6" />
                </div>
                <p className="mt-4 font-body text-base font-black text-charcoal-900">No deliveries to show yet</p>
                <p className="mt-1 font-body text-sm text-charcoal-900/55">
                  Orders assigned to your delivery account will appear here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-charcoal-900/10">
                {orders.map((order) => {
                  const delivered = isCompletedStatus(order.status)
                  return (
                    <article key={order.id} className="flex flex-col gap-4 px-5 py-6 transition-colors hover:bg-[#fffaf1]/80 sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-7">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className={`mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${delivered ? 'bg-green-50 text-green-700' : 'bg-gold-400/15 text-gold-800'}`}>
                          {delivered ? <PackageCheck className="h-5 w-5" /> : <Clock3 className="h-5 w-5" />}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-body text-lg font-black text-charcoal-900 sm:text-xl">
                            {order.customerName || 'Customer'}
                          </p>
                          <p className="mt-1 font-body text-xs font-semibold text-charcoal-900/50">
                            Order #{order.id.slice(-6).toUpperCase()}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 font-body text-xs text-charcoal-900/50">
                            <CalendarDays className="h-3.5 w-3.5" />
                            {formatDate(order.createdAt?.seconds)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className={`rounded-full px-3 py-1.5 font-body text-[10px] font-extrabold uppercase tracking-wider ${delivered ? 'bg-green-50 text-green-700' : 'bg-gold-400/20 text-charcoal-900'}`}>
                          {statusLabel(order.status)}
                        </span>
                        {ratingByOrder[order.id] && (
                          <span className="inline-flex items-center gap-1 font-body text-xs font-extrabold text-charcoal-900">
                            <Star className="h-3.5 w-3.5 fill-gold-500 text-gold-500" />
                            {ratingByOrder[order.id].stars}/5
                          </span>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          {/* Customer feedback */}
          <section>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b-2 border-charcoal-900 pb-4">
              <div>
                <p className="font-body text-[11px] font-extrabold uppercase tracking-[0.2em] text-gold-700">What customers say</p>
                <h2 className="mt-1 font-body text-2xl font-black text-charcoal-900 sm:text-3xl">Customer feedback</h2>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full bg-gold-400/15 px-3.5 py-2 font-body text-xs font-extrabold text-charcoal-900">
                <MessageSquare className="h-3.5 w-3.5 text-gold-700" />
                {feedbackOrders.length} {feedbackOrders.length === 1 ? 'review' : 'reviews'}
              </span>
            </div>

            {feedbackOrders.length === 0 ? (
              <div className="rounded-3xl border-2 border-dashed border-charcoal-900/15 bg-white px-5 py-10 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-400/15 text-gold-700">
                  <MessageSquare className="h-6 w-6" />
                </div>
                <p className="mt-4 font-body text-lg font-black text-charcoal-900">No customer feedback yet</p>
                <p className="mx-auto mt-2 max-w-md font-body text-sm leading-6 text-charcoal-900/55">
                  Ratings and comments will appear here when customers review your completed deliveries.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {feedbackOrders.map((order) => {
                  const rating = ratingByOrder[order.id]
                  const food = foodReviews[order.id]
                  return (
                    <article key={order.id} className="rounded-3xl border border-charcoal-900/10 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
                      <div>
                        <p className="font-body text-lg font-black text-charcoal-900">{order.customerName || 'Customer'}</p>
                        <p className="mt-1 font-body text-xs font-semibold text-charcoal-900/50">
                          Order #{order.id.slice(-6).toUpperCase()} · {formatDate(order.createdAt?.seconds)}
                        </p>
                      </div>

                      {rating && (
                        <div className="mt-4 rounded-2xl bg-[#fff5e3] p-4">
                          <p className="font-body text-[10px] font-extrabold uppercase tracking-[0.16em] text-charcoal-900/55">Delivery rating</p>
                          <div className="mt-2 flex items-center gap-3">
                            <StarRow value={rating.stars} />
                            <span className="font-body text-sm font-black text-charcoal-900">{rating.stars}/5</span>
                          </div>
                          {rating.comment && <p className="mt-3 font-body text-sm font-semibold leading-6 text-charcoal-900">“{rating.comment}”</p>}
                        </div>
                      )}

                      {food && (
                        <div className="mt-3 rounded-2xl bg-cream-100 p-4">
                          <p className="font-body text-[10px] font-extrabold uppercase tracking-[0.16em] text-charcoal-900/55">Food review</p>
                          <div className="mt-2 flex items-center gap-3">
                            <StarRow value={food.rating} />
                            <span className="font-body text-sm font-black text-charcoal-900">{food.rating}/5</span>
                          </div>
                          {food.comment && <p className="mt-3 font-body text-sm font-semibold leading-6 text-charcoal-900">{food.comment}</p>}
                          {food.imageUrls && food.imageUrls.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-2">
                              {food.imageUrls.map((url) => (
                                <a key={url} href={url} target="_blank" rel="noreferrer" className="h-20 w-20 overflow-hidden rounded-xl border border-charcoal-900/10">
                                  <img src={url} alt="Customer photo" className="h-full w-full object-cover" />
                                </a>
                              ))}
                            </div>
                          )}
                          {food.cookReply && (
                            <p className="mt-4 border-t border-charcoal-900/10 pt-3 font-body text-xs font-semibold leading-5 text-charcoal-900/70">
                              Kitchen replied: {food.cookReply}
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        </div>

        {/* Side column: profile and partner summary */}
        <aside className="min-w-0 space-y-6 2xl:sticky 2xl:top-5">
          <section className="overflow-hidden rounded-[26px] border border-charcoal-900/10 bg-white shadow-sm">
            <div className="bg-charcoal-900 px-5 py-5 text-white sm:px-6">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-400 text-charcoal-900">
                  <UserRound className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-body text-lg font-black">Your profile</h2>
                  <p className="font-body text-xs font-medium text-white/55">Registered account details</p>
                </div>
              </div>
            </div>
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <p className="font-body text-[10px] font-extrabold uppercase tracking-[0.16em] text-charcoal-900/45">Full name</p>
                <p className="mt-1.5 font-body text-base font-extrabold text-charcoal-900">{displayName}</p>
              </div>
              <div>
                <p className="font-body text-[10px] font-extrabold uppercase tracking-[0.16em] text-charcoal-900/45">Email address</p>
                <p className="mt-1.5 flex items-start gap-2 break-all font-body text-sm font-bold text-charcoal-900">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-gold-700" /> {profile.email || 'Not added'}
                </p>
              </div>
              <div>
                <p className="font-body text-[10px] font-extrabold uppercase tracking-[0.16em] text-charcoal-900/45">Phone number</p>
                <p className="mt-1.5 flex items-center gap-2 font-body text-sm font-bold text-charcoal-900">
                  <Phone className="h-4 w-4 shrink-0 text-gold-700" /> {profile.phone || 'Not added yet'}
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-[26px] border border-gold-500/20 bg-[#fff5e3] p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-400/30 text-gold-800">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <p className="font-body text-[10px] font-extrabold uppercase tracking-[0.16em] text-gold-800">Partner snapshot</p>
                <h3 className="font-body text-lg font-black text-charcoal-900">Your contribution</h3>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/80 p-4">
                <p className="font-body text-2xl font-black text-charcoal-900">{loading ? '—' : orders.length}</p>
                <p className="mt-1 font-body text-[10px] font-bold uppercase tracking-wider text-charcoal-900/50">Total orders</p>
              </div>
              <div className="rounded-2xl bg-white/80 p-4">
                <p className="font-body text-2xl font-black text-charcoal-900">{loading ? '—' : deliveriesMade}</p>
                <p className="mt-1 font-body text-[10px] font-bold uppercase tracking-wider text-charcoal-900/50">Delivered</p>
              </div>
            </div>
            <p className="mt-4 font-body text-xs leading-5 text-charcoal-900/60">
              Every successful handoff helps make someone’s day. Thank you for being part of KANA.
            </p>
          </section>

        </aside>
      </div>

    </div>
  )
}
