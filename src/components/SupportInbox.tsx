import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Loader2, MessageCircle, Send } from 'lucide-react'
import type { UserProfile } from '../types'
import { fetchSupportMessages, sendSupportMessage, type SupportMessage } from '../lib/supportService'

function messageTime(value: SupportMessage['createdAt']): string {
  const date = typeof value === 'string'
    ? new Date(value)
    : value && typeof value.seconds === 'number'
      ? new Date(value.seconds * 1000)
      : null
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
    : 'Just now'
}

export default function SupportInbox({ profile }: { profile: UserProfile }) {
  const [messages, setMessages] = useState<SupportMessage[]>([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    async function loadMessages() {
      try {
        const nextMessages = await fetchSupportMessages()
        if (!active) return
        setMessages(nextMessages)
        setError(null)
      } catch (loadError) {
        if (!active) return
        console.error('Could not load KANA support messages:', loadError)
        setError(loadError instanceof Error ? loadError.message : 'Could not load your support conversation. Please try again.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadMessages()
    const interval = window.setInterval(() => void loadMessages(), 5000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [profile.uid])

  async function refreshConversation() {
    setLoading(true)
    try {
      setMessages(await fetchSupportMessages())
      setError(null)
    } catch (loadError) {
      console.error('Could not refresh KANA support messages:', loadError)
      setError(loadError instanceof Error ? loadError.message : 'Could not load your support conversation. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const sortedMessages = useMemo(
    () => [...messages].sort((a, b) => {
      const time = (value: SupportMessage['createdAt']) =>
        typeof value === 'string' ? new Date(value).getTime()
          : value && typeof value.seconds === 'number' ? value.seconds * 1000 : 0
      return time(a.createdAt) - time(b.createdAt)
    }),
    [messages],
  )

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      await sendSupportMessage(message)
      setMessage('')
      try {
        setMessages(await fetchSupportMessages())
      } catch (refreshError) {
        console.error('Message sent, but the KANA support conversation did not refresh:', refreshError)
        setError('Your message was sent, but the conversation could not refresh. Please try again.')
      }
    } catch (sendError) {
      console.error('Could not send KANA support message:', sendError)
      setError(sendError instanceof Error ? sendError.message : 'Could not send your message. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="mt-10 overflow-hidden rounded-3xl border border-charcoal-900/10 bg-white shadow-sm">
      <div className="flex items-start gap-4 bg-charcoal-900 px-5 py-5 text-white sm:px-7">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gold-400 text-charcoal-900">
          <MessageCircle className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-semibold">Message KANA Admin</h2>
          <p className="mt-1 font-body text-[13px] leading-relaxed text-white/65">Send a message here and see Admin replies in this conversation.</p>
        </div>
      </div>

      <div className="max-h-[420px] min-h-[160px] space-y-3 overflow-y-auto bg-cream-50/70 p-4 sm:p-6">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 font-body text-sm text-charcoal-900/50">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading conversation…
          </div>
        ) : sortedMessages.length ? sortedMessages.map((item) => {
          const isCustomer = item.senderRole === 'customer'
          return (
            <div key={item.id} className={`flex ${isCustomer ? 'justify-end' : 'justify-start'}`}>
              <article className={`max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[75%] ${isCustomer ? 'rounded-br-md bg-chili-500 text-white' : 'rounded-bl-md border border-charcoal-900/8 bg-white text-charcoal-900 shadow-sm'}`}>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <p className={`font-body text-[11px] font-semibold ${isCustomer ? 'text-white/80' : 'text-chili-600'}`}>{isCustomer ? 'You' : item.senderName || 'KANA Admin'}</p>
                  <time className={`font-body text-[10px] ${isCustomer ? 'text-white/65' : 'text-charcoal-900/40'}`}>{messageTime(item.createdAt)}</time>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words font-body text-[13px] leading-relaxed">{item.body}</p>
              </article>
            </div>
          )
        }) : (
          <div className="py-8 text-center">
            <MessageCircle className="mx-auto h-7 w-7 text-chili-500/70" />
            <p className="mt-3 font-body text-sm font-semibold text-charcoal-900">Start a conversation</p>
            <p className="mt-1 font-body text-xs text-charcoal-900/50">Your message will appear here, along with Admin’s reply.</p>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-charcoal-900/8 p-4 sm:p-5">
        {error && (
          <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-chili-500/20 bg-chili-50 px-3 py-2">
            <p className="font-body text-xs text-chili-700">{error}</p>
            <button type="button" onClick={() => void refreshConversation()} className="rounded-lg border border-chili-500/20 bg-white px-3 py-1.5 font-body text-xs font-semibold text-chili-700 hover:bg-chili-500/5">
              Try again
            </button>
          </div>
        )}
        <label htmlFor="kana-support-message" className="sr-only">Your message to KANA Admin</label>
        <div className="flex items-end gap-3">
          <textarea
            id="kana-support-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Write your message…"
            className="min-h-[78px] flex-1 resize-y rounded-xl border border-charcoal-900/10 bg-cream-50 px-4 py-3 font-body text-sm text-charcoal-900 outline-none transition placeholder:text-charcoal-900/35 focus:border-chili-500/50 focus:ring-2 focus:ring-chili-500/10"
          />
          <button
            type="submit"
            disabled={sending || loading || !message.trim()}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-chili-500 px-4 font-body text-[13px] font-semibold text-white shadow-sm transition hover:bg-chili-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-chili-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">{sending ? 'Sending' : 'Send'}</span>
          </button>
        </div>
        <p className="mt-2 text-right font-body text-[10px] text-charcoal-900/40">{message.length}/2000</p>
      </form>
    </section>
  )
}
