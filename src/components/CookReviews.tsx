import { useState } from 'react'
import { Star, X, Loader2, Check, MessageCircle, Pencil } from 'lucide-react'
import { replyToReview, type Order, type Review } from '../lib/orderService'
import type { Dish } from '../lib/dishService'

interface Props {
  reviews: Review[]
  orders: Order[]
  dishes: Dish[]
}

// One-tap replies the cook can send as-is (or tweak before sending).
const QUICK_REPLIES = [
  'Thank you for your feedback — we will keep it in mind!',
  'Sure, we will keep this in mind for your next order.',
  'Thanks for the kind words! We hope to cook for you again soon.',
]
// Extra suggestions shown when the review looks like a complaint (≤2★). Photos alone don't make a complaint.
const COMPLAINT_REPLIES = [
  'We are really sorry about this. Please contact us and we will make it right.',
  'Sorry for the bad experience — we are checking what went wrong in our kitchen.',
]

// Order lines come from paymentService's CartLineInput, whose exact shape
// isn't visible here — read the common field names defensively.
function describeOrderLines(order: Order | undefined, dishes: Dish[]): string[] {
  if (!order?.cartLines) return []
  return (order.cartLines as unknown as Array<Record<string, unknown>>).map((l) => {
    const id = (l.dishId ?? l.id) as string | undefined
    const dish = id ? dishes.find((d) => d.id === id) : undefined
    const name =
      (l.name as string) ?? (l.dishName as string) ?? (l.title as string) ??
      (dish as unknown as { name?: string } | undefined)?.name ?? 'Dish'
    const qty = (l.quantity ?? l.qty ?? 1) as number
    return `${qty} × ${name}`
  })
}

function ReviewCard({ review, order, dishes }: { review: Review; order?: Order; dishes: Dish[] }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(review.cookReply ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)

  const images = review.imageUrls ?? []
  const isComplaint = review.rating <= 2
  const lines = describeOrderLines(order, dishes)
  const suggestions = isComplaint ? [...COMPLAINT_REPLIES, ...QUICK_REPLIES] : QUICK_REPLIES

  async function send() {
    setSaving(true)
    setError(null)
    try {
      await replyToReview(review.id, text)
      setEditing(false)
    } catch (e) {
      setError((e as Error).message || 'Could not send reply.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-xl border border-charcoal-900/10 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="font-body text-[14px] font-semibold text-charcoal-900">{review.customerName || 'Customer'}</p>
        <p className="font-body text-[12px] text-charcoal-900/40">
          {review.createdAt?.toDate().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) ?? ''}
        </p>
      </div>

      {lines.length > 0 && (
        <p className="mt-0.5 font-body text-[12px] text-charcoal-900/50">Ordered: {lines.join(', ')}</p>
      )}

      <div className="mt-1.5 flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className={`h-3.5 w-3.5 ${n <= review.rating ? 'fill-gold-500 text-gold-500' : 'text-charcoal-900/20'}`} />
        ))}
      </div>

      {review.comment && <p className="mt-1.5 font-body text-[13.5px] text-charcoal-900/75">{review.comment}</p>}

      {images.length > 0 && (
        <div className="mt-2.5">
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wide text-charcoal-900/45">Customer photos</p>
          <div className="flex flex-wrap gap-2">
            {images.map((u) => (
              <button key={u} type="button" onClick={() => setZoom(u)} className="h-20 w-20 overflow-hidden rounded-lg border border-charcoal-900/10">
                <img src={u} alt="Customer photo" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Existing reply */}
      {review.cookReply && !editing && (
        <div className="mt-3 rounded-lg bg-cream-100 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/45">Your reply</p>
            <button type="button" onClick={() => { setText(review.cookReply ?? ''); setEditing(true) }} className="flex items-center gap-1 font-body text-[11px] text-charcoal-900/50 hover:text-chili-500">
              <Pencil className="h-3 w-3" /> Edit
            </button>
          </div>
          <p className="mt-1 font-body text-[13px] text-charcoal-900/80">{review.cookReply}</p>
        </div>
      )}

      {/* Reply composer */}
      {!review.cookReply && !editing && (
        <button type="button" onClick={() => setEditing(true)} className="mt-3 flex items-center gap-1.5 font-body text-[12.5px] font-semibold text-chili-500 hover:text-chili-600">
          <MessageCircle className="h-3.5 w-3.5" /> Reply
        </button>
      )}

      {editing && (
        <div className="mt-3">
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => setText(s)} className="rounded-full border border-charcoal-900/15 bg-cream-50 px-2.5 py-1 text-left font-body text-[11.5px] text-charcoal-900/70 transition hover:border-chili-500/40">
                {s}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 500))}
            rows={3}
            placeholder="Pick a quick reply above or write your own…"
            className="mt-2 w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[13px] text-charcoal-900 outline-none focus:border-gold-500/50"
          />
          {error && <p className="mt-1 font-body text-[12px] text-chili-500">{error}</p>}
          <div className="mt-2 flex items-center gap-2">
            <button type="button" onClick={send} disabled={saving || !text.trim()} className="flex items-center gap-1.5 rounded-lg bg-chili-500 px-3.5 py-2 font-body text-[12.5px] font-semibold text-white transition hover:bg-chili-600 disabled:opacity-50">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Send reply
            </button>
            <button type="button" onClick={() => { setEditing(false); setError(null) }} className="font-body text-[12.5px] text-charcoal-900/50 hover:text-charcoal-900">
              Cancel
            </button>
            <span className="ml-auto font-body text-[11px] text-charcoal-900/35">{text.length}/500</span>
          </div>
        </div>
      )}

      {zoom && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4" onClick={() => setZoom(null)}>
          <button type="button" className="absolute right-4 top-4 text-white" aria-label="Close"><X className="h-6 w-6" /></button>
          <img src={zoom} alt="Customer photo" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  )
}

export default function CookReviews({ reviews, orders, dishes }: Props) {
  if (reviews.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-charcoal-900/15 bg-cream-100/50 px-4 py-6 text-center font-body text-[13px] text-charcoal-900/50">
        No reviews yet. Customers can review an order once it is completed.
      </p>
    )
  }
  return (
    <div className="space-y-3">
      {reviews.map((r) => (
        <ReviewCard key={r.id} review={r} order={orders.find((o) => o.id === r.orderId)} dishes={dishes} />
      ))}
    </div>
  )
}
