import { useEffect, useMemo, useState } from 'react'
import { Bike, MessageSquare, Star, AlertTriangle } from 'lucide-react'
import type { Review } from '../lib/orderService'
import {
  subscribeToAllReviews,
  subscribeToAllDeliveryRatings,
  type DeliveryRating,
} from '../lib/partnerFeedbackService'

type Tab = 'food' | 'delivery'

function formatDate(seconds?: number): string {
  if (!seconds) return 'Recently'
  return new Date(seconds * 1000).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function StarRow({ value }: { value: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`h-4 w-4 ${n <= value ? 'fill-gold-500 text-gold-500' : 'text-charcoal-900/20'}`} />
      ))}
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-xl border border-dashed border-charcoal-900/15 px-4 py-8 text-center font-body text-sm text-charcoal-900/50">
      {text}
    </p>
  )
}

export default function AdminFeedbackPanel({ people }: { people: Map<string, { name?: unknown }> }) {
  const [tab, setTab] = useState<Tab>('food')
  const [reviews, setReviews] = useState<Review[]>([])
  const [ratings, setRatings] = useState<DeliveryRating[]>([])
  const [reviewsError, setReviewsError] = useState<string | null>(null)
  const [ratingsError, setRatingsError] = useState<string | null>(null)

  useEffect(() => {
    return subscribeToAllReviews(
      (list) => {
        setReviews(list)
        setReviewsError(null)
      },
      (e) => setReviewsError(e.message),
    )
  }, [])

  useEffect(() => {
    return subscribeToAllDeliveryRatings(
      (list) => {
        setRatings(list)
        setRatingsError(null)
      },
      (e) => setRatingsError(e.message),
    )
  }, [])

  function partnerName(partnerId: string): string {
    const name = people.get(partnerId)?.name
    return typeof name === 'string' && name.trim() ? name : `Partner ${partnerId.slice(0, 8)}`
  }

  const partnerSummary = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>()
    ratings.forEach((r) => {
      const entry = map.get(r.partnerId) ?? { sum: 0, count: 0 }
      map.set(r.partnerId, { sum: entry.sum + r.stars, count: entry.count + 1 })
    })
    return Array.from(map.entries())
      .map(([partnerId, v]) => ({
        partnerId,
        average: Math.round((v.sum / v.count) * 10) / 10,
        count: v.count,
      }))
      .sort((a, b) => b.count - a.count)
  }, [ratings])

  const tabs: { key: Tab; label: string; count: number; icon: typeof MessageSquare }[] = [
    { key: 'food', label: 'Food reviews', count: reviews.length, icon: MessageSquare },
    { key: 'delivery', label: 'Delivery ratings', count: ratings.length, icon: Bike },
  ]

  return (
    <section className="rounded-2xl border border-charcoal-900/8 bg-white p-5 shadow-sm">
      <div className="mb-5">
        <h1 className="font-display text-2xl font-semibold text-charcoal-900">Feedback & ratings</h1>
        <p className="mt-1 font-body text-xs text-charcoal-900/50">
          Food reviews and delivery ratings from customers. Complaints are handled under Complaints & issues.
        </p>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon
          const active = tab === t.key
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 font-body text-sm font-semibold transition ${
                active
                  ? 'border-charcoal-900 bg-charcoal-900 text-white'
                  : 'border-charcoal-900/10 bg-white text-charcoal-900 hover:border-charcoal-900/30'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
              <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${active ? 'bg-white/20' : 'bg-charcoal-900/10'}`}>
                {t.count}
              </span>
            </button>
          )
        })}
      </div>

      {tab === 'food' && (
        <div className="space-y-4">
          {reviewsError && <ErrorBox message={`Could not load food reviews: ${reviewsError}`} />}
          {!reviewsError && reviews.length === 0 && <Empty text="No food reviews yet." />}
          {reviews.map((r) => (
            <article key={r.id} className="rounded-xl border border-charcoal-900/8 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-body text-sm font-semibold text-charcoal-900">{r.customerName || 'Customer'}</p>
                <p className="font-body text-xs text-charcoal-900/50">
                  Order #{r.orderId.slice(-6).toUpperCase()} · {formatDate(r.createdAt?.seconds)}
                </p>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <StarRow value={r.rating} />
                <span className="font-body text-sm font-semibold text-charcoal-900">{r.rating}/5</span>
              </div>
              {r.comment && <p className="mt-2 font-body text-sm text-charcoal-900/80">{r.comment}</p>}
              {r.imageUrls && r.imageUrls.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.imageUrls.map((url) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer" className="h-16 w-16 overflow-hidden rounded-lg border border-charcoal-900/10">
                      <img src={url} alt="Customer photo" className="h-full w-full object-cover" />
                    </a>
                  ))}
                </div>
              )}
              <p className="mt-3 font-body text-xs text-charcoal-900/60">
                {r.cookReply ? `Kitchen replied: ${r.cookReply}` : 'No kitchen reply yet'}
              </p>
            </article>
          ))}
        </div>
      )}

      {tab === 'delivery' && (
        <div className="space-y-4">
          {ratingsError && <ErrorBox message={`Could not load delivery ratings: ${ratingsError}`} />}

          {partnerSummary.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {partnerSummary.map((p) => (
                <div key={p.partnerId} className="rounded-xl border border-charcoal-900/8 bg-cream-50 p-4">
                  <p className="font-body text-xs font-semibold text-charcoal-900/60">{partnerName(p.partnerId)}</p>
                  <p className="mt-1 font-display text-3xl font-semibold text-charcoal-900">{p.average.toFixed(1)}</p>
                  <p className="font-body text-xs text-charcoal-900/50">
                    from {p.count} rating{p.count === 1 ? '' : 's'}
                  </p>
                </div>
              ))}
            </div>
          )}

          {!ratingsError && ratings.length === 0 && <Empty text="No delivery ratings yet." />}
          {ratings.map((r) => (
            <article key={r.id} className="rounded-xl border border-charcoal-900/8 p-4">
              <div className="flex items-center justify-between gap-3">
                <StarRow value={r.stars} />
                <p className="font-body text-xs text-charcoal-900/50">{formatDate(r.createdAt?.seconds)}</p>
              </div>
              {r.comment && <p className="mt-2 font-body text-sm text-charcoal-900/80">{r.comment}</p>}
              <p className="mt-2 font-body text-xs text-charcoal-900/50">
                Order #{r.orderId.slice(-6).toUpperCase()} · {partnerName(r.partnerId)}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-50 px-4 py-3 font-body text-xs text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  )
}