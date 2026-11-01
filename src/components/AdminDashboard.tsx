import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { AlertTriangle, BarChart3, Ban, ChefHat, ClipboardList, Download, FileCheck2, LayoutDashboard, Loader2, LogOut, MessageSquare, RefreshCw, Shield, ShieldCheck, ShoppingBag, Store, Users, Bike, BadgeCheck } from 'lucide-react'
import { auth } from '../lib/firebase'
import { ISSUE_STATUS_LABELS, ISSUE_TYPE_LABELS, type IssueStatus } from '../lib/orderService'
import type { UserProfile } from '../types'

type AdminSection = 'overview' | 'customers' | 'cooks' | 'verification' | 'orders' | 'delivery' | 'issues' | 'support' | 'analytics' | 'reviews' | 'delays'
type Row = Record<string, unknown> & { id: string }
type Dataset = 'users' | 'orders' | 'reviews' | 'issues' | 'dishes' | 'supportMessages'
type AdminData = Record<Dataset, Row[]>
type ReadErrors = Partial<Record<Dataset, string>>
type FssaiDecision = 'verified' | 'rejected'
type Summary = { customers: number; cooks: number; orders: number; deliveryPartners: number; pendingVerifications: number; revenue: number }

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
}

const SECTION_LABELS: Record<AdminSection, string> = {
  overview: 'Dashboard',
  customers: 'Customers',
  cooks: 'Cooks',
  verification: 'Cook verification',
  orders: 'Orders',
  delivery: 'Delivery partners',
  issues: 'Complaints & issues',
  support: 'Customer support',
  analytics: 'Reports & analytics',
  reviews: 'Reviews',
  delays: 'Late orders',
}

const SECTION_ICONS: Record<AdminSection, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  customers: Users,
  cooks: ChefHat,
  verification: BadgeCheck,
  orders: ShoppingBag,
  delivery: Bike,
  issues: MessageSquare,
  support: MessageSquare,
  analytics: BarChart3,
  reviews: MessageSquare,
  delays: AlertTriangle,
}

const EMPTY_DATA: AdminData = { users: [], orders: [], reviews: [], issues: [], dishes: [], supportMessages: [] }

function dateLabel(value: unknown): string {
  if (!value || typeof value !== 'object') return '—'
  const timestamp = value as { toDate?: () => Date; seconds?: number }
  const date = timestamp.toDate?.() ?? (timestamp.seconds ? new Date(timestamp.seconds * 1000) : null)
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
    : '—'
}

function text(value: unknown, fallback = '—'): string {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function price(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
    : '—'
}

async function adminPost(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const currentUser = auth.currentUser
  if (!currentUser) throw new Error('Your session expired. Sign in again.')
  const token = await currentUser.getIdToken()
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) throw new Error(adminApiError(response, result, path, 'The admin action failed.'))
  return result
}

function adminApiError(
  response: Response,
  result: Record<string, unknown>,
  path: string,
  fallback: string,
): string {
  if (typeof result.message === 'string') return result.message
  if (response.status === 404) {
    return `Admin API route ${path} returned 404. Restart the backend from backend/ and ensure VITE_API_BASE_URL points to it.`
  }
  return `Admin API request failed with HTTP ${response.status}${response.statusText ? ` (${response.statusText})` : ''}: ${fallback}`
}

async function adminGet(path: string): Promise<Record<string, unknown>> {
  const currentUser = auth.currentUser
  if (!currentUser) throw new Error('Your session expired. Sign in again.')
  const token = await currentUser.getIdToken()
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const result = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) throw new Error(adminApiError(response, result, path, 'Could not load admin data.'))
  return result
}

function Status({ value }: { value: unknown }) {
  const label = text(value, 'unknown').replace(/_/g, ' ')
  return (
    <span className="inline-flex rounded-full border border-charcoal-900/10 bg-cream-100 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-charcoal-900/70">
      {label}
    </span>
  )
}

export default function AdminDashboard({ profile, onLogout }: { profile: UserProfile; onLogout: () => void }) {
  const [data, setData] = useState<AdminData>(EMPTY_DATA)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [summaryError, setSummaryError] = useState<string | null>(null)
  const [errors, setErrors] = useState<ReadErrors>({})
  const [loading, setLoading] = useState(true)
  const [authorization, setAuthorization] = useState<'checking' | 'allowed' | 'denied'>('checking')
  const [authorizationError, setAuthorizationError] = useState<string | null>(null)
  const [section, setSection] = useState<AdminSection>('overview')
  const [search, setSearch] = useState('')

  const load = useCallback(async () => {
    if (authorization !== 'allowed') return
    setLoading(true)
    const collections: Dataset[] = ['users', 'orders', 'reviews', 'issues', 'dishes', 'supportMessages']
    const [results, summaryResult] = await Promise.all([
      Promise.all(collections.map(async (name) => {
      try {
        const result = await adminGet(`/api/admin/records/${name}`)
        if (!Array.isArray(result.records) || !result.records.every(isRow)) {
          throw new Error(`The admin ${name} response was invalid.`)
        }
        return {
          name,
          rows: result.records,
          error: null,
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown read error'
        return { name, rows: [], error: message }
      }
      })),
      adminGet('/api/admin/summary').then((value) => ({ value, error: null })).catch((error: unknown) => ({
        value: null,
        error: error instanceof Error ? error.message : 'Could not load platform summary.',
      })),
    ])

    const nextData = { ...EMPTY_DATA }
    const nextErrors: ReadErrors = {}
    for (const result of results) {
      nextData[result.name] = result.rows
      if (result.error) nextErrors[result.name] = result.error
    }
    setData(nextData)
    setErrors(nextErrors)
    setSummary(summaryResult.value as Summary | null)
    setSummaryError(summaryResult.error)
    setLoading(false)
  }, [authorization])

  useEffect(() => {
    let cancelled = false
    const currentUser = auth.currentUser
    if (!currentUser) {
      setAuthorization('denied')
      setAuthorizationError('Sign in with the provisioned administrator account.')
      return
    }
    currentUser.getIdTokenResult(true)
      .then((token) => {
        if (cancelled) return
        if (token.claims.admin === true) {
          setAuthorization('allowed')
          setAuthorizationError(null)
        } else {
          setAuthorization('denied')
          setAuthorizationError('You signed in with the regular login, but this account is not provisioned for Admin access yet. No separate Admin login is needed; ask the platform owner to authorize this account.')
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setAuthorization('denied')
        setAuthorizationError(error instanceof Error ? error.message : 'Could not verify the administrator session.')
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (authorization === 'allowed') void load()
  }, [authorization, load])

  useEffect(() => {
    if (authorization !== 'allowed') return
    let active = true
    const refreshSupport = async () => {
      try {
        const result = await adminGet('/api/admin/records/supportMessages')
        if (!Array.isArray(result.records) || !result.records.every(isRow)) {
          throw new Error('The admin support response was invalid.')
        }
        if (!active) return
        setData((current) => ({ ...current, supportMessages: result.records as Row[] }))
        setErrors((current) => {
          const { supportMessages: _supportError, ...rest } = current
          return rest
        })
      } catch (error) {
        if (!active) return
        setErrors((current) => ({
          ...current,
          supportMessages: error instanceof Error ? error.message : 'Could not refresh support conversations.',
        }))
      }
    }
    void refreshSupport()
    const interval = window.setInterval(() => void refreshSupport(), 8000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [authorization])

  const peopleById = useMemo(
    () => new Map(data.users.map((user) => [user.id, user])),
    [data.users],
  )
  const cooks = data.users.filter((user) => user.role === 'cook')
  const customers = data.users.filter((user) => user.role === 'customer')
  const deliveryPartners = data.users.filter((user) => user.role === 'delivery')
  const openIssues = data.issues.filter((issue) => issue.status === 'open')
  const supportThreads = useMemo(() => {
    const threads = new Map<string, Row[]>()
    for (const message of data.supportMessages) {
      const threadId = text(message.threadId, message.id)
      const thread = threads.get(threadId) ?? []
      thread.push(message)
      threads.set(threadId, thread)
    }
    return Array.from(threads.entries())
      .map(([threadId, messages]) => ({
        threadId,
        messages: messages.sort((a, b) => dateNumber(a.createdAt) - dateNumber(b.createdAt)),
      }))
      .sort((a, b) => dateNumber(b.messages[b.messages.length - 1]?.createdAt) - dateNumber(a.messages[a.messages.length - 1]?.createdAt))
  }, [data.supportMessages])
  const supportAwaitingReply = supportThreads.filter((thread) =>
    thread.messages[thread.messages.length - 1]?.senderRole === 'customer'
  ).length
  const fssaiRecords = cooks.filter((cook) => cook.fssaiNumber || cook.fssaiUrl)
  const pendingFssai = fssaiRecords.filter((cook) => cook.verificationStatus === 'pending')
  const lateOrders = data.orders.filter((order) => {
    const deadline = typeof order.etaDeadlineAt === 'number' ? order.etaDeadlineAt : 0
    return deadline > 0 && Date.now() >= deadline + 15 * 60_000
      && !['completed', 'cancelled'].includes(String(order.status))
  })

  const filteredRows = (rows: Row[]) => {
    const needle = search.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter((row) => Object.values(row).some((value) => {
      if (typeof value === 'string') return value.toLowerCase().includes(needle)
      return false
    }))
  }

  function readWarning(collectionName: Dataset) {
    const error = errors[collectionName]
    if (!error) return null
    return (
      <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-50 px-4 py-3 font-body text-[12px] text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Could not load {collectionName} from the admin service.
          <span className="mt-1 block break-all text-[10px] text-amber-900/70">{error}</span>
        </span>
      </div>
    )
  }

  function exportCsv() {
    const rows = section === 'verification' ? fssaiRecords : section === 'delays' ? lateOrders
      : section === 'customers' ? customers : section === 'cooks' ? cooks : section === 'delivery' ? deliveryPartners
        : section === 'analytics' ? data.orders : section === 'overview' ? data.orders
          : section === 'support' ? data.supportMessages
          : data[section as Dataset]
    if (!rows?.length) return
    const keys = Array.from(new Set(rows.flatMap((row) => Object.keys(row))))
    const cell = (value: unknown) => {
      let normalized = value && typeof value === 'object' && 'toDate' in value
        ? dateLabel(value)
        : typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')
      if (/^[=+\-@]/.test(normalized)) normalized = `'${normalized}`
      return `"${normalized.replace(/"/g, '""')}"`
    }
    const csv = [keys.map(cell).join(','), ...rows.map((row) => keys.map((key) => cell(row[key])).join(','))].join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `kana-${section}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const cardClass = 'rounded-2xl border border-charcoal-900/8 bg-white p-5 shadow-sm'

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-charcoal-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto bg-[#111827] px-4 py-5 text-white lg:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-400 text-charcoal-900"><ChefHat className="h-6 w-6" /></div>
          <div><p className="font-display text-lg font-semibold">KANA Admin</p><p className="font-body text-xs text-white/50">Platform management</p></div>
        </div>
        <p className="mb-2 px-3 font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-white/35">Workspace</p>
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {(Object.keys(SECTION_LABELS) as AdminSection[]).filter((key) => key !== 'delays').map((key) => {
            const Icon = SECTION_ICONS[key]
            return <button key={key} type="button" onClick={() => { setSection(key); setSearch('') }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left font-body text-[13px] font-medium transition ${section === key ? 'bg-white/10 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white'}`}>
              <Icon className={`h-4 w-4 ${section === key ? 'text-gold-400' : ''}`} />{SECTION_LABELS[key]}
              {key === 'verification' && (summary?.pendingVerifications ?? pendingFssai.length) > 0 && <span className="ml-auto rounded-full bg-chili-500 px-2 py-0.5 font-mono text-[9px] text-white">{summary?.pendingVerifications ?? pendingFssai.length}</span>}
              {key === 'issues' && openIssues.length > 0 && <span className="ml-auto rounded-full bg-chili-500 px-2 py-0.5 font-mono text-[9px] text-white">{openIssues.length}</span>}
              {key === 'support' && supportAwaitingReply > 0 && <span className="ml-auto rounded-full bg-chili-500 px-2 py-0.5 font-mono text-[9px] text-white">{supportAwaitingReply}</span>}
            </button>
          })}
        </nav>
        <div className="sticky bottom-0 mt-4 border-t border-white/10 bg-[#111827] pt-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/5 p-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gold-400/15 font-display font-semibold text-gold-300">{profile.name.slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0"><p className="truncate font-body text-xs font-semibold">{profile.name}</p><p className="font-body text-[10px] text-white/45">Administrator</p></div>
          </div>
          <button type="button" onClick={onLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-body text-[13px] text-white/60 hover:bg-white/5 hover:text-white"><LogOut className="h-4 w-4" /> Sign out</button>
        </div>
      </aside>

      <div className="lg:pl-64">
      <header className="sticky top-0 z-20 border-b border-charcoal-900/8 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-400 text-charcoal-900"><ChefHat className="h-5 w-5" /></div>
            <div><p className="font-display font-semibold">KANA Admin</p><p className="font-body text-[10px] text-charcoal-900/50">Platform management</p></div>
          </div>
          <div className="hidden text-xs text-charcoal-900/45 lg:block">Admin workspace <span className="mx-2">/</span><span className="font-semibold text-charcoal-900">{SECTION_LABELS[section]}</span></div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-right sm:block"><span className="block font-body text-xs font-semibold">{profile.name}</span><span className="block font-body text-[10px] text-charcoal-900/45">Administrator</span></span>
            <button type="button" onClick={() => void load()} disabled={loading || authorization !== 'allowed'} className="flex items-center gap-2 rounded-xl border border-charcoal-900/10 bg-white px-3 py-2 font-body text-xs font-semibold text-charcoal-900/70 hover:bg-cream-50 disabled:opacity-50">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={onLogout} className="flex items-center gap-2 rounded-xl bg-charcoal-900 px-3 py-2 font-body text-xs font-semibold text-white lg:hidden"><LogOut className="h-3.5 w-3.5" /> Logout</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-5 py-7 sm:px-8">
        <nav className="mb-5 flex gap-2 overflow-x-auto pb-1 lg:hidden">
          {(Object.keys(SECTION_LABELS) as AdminSection[]).filter((key) => key !== 'delays').map((key) => {
            const Icon = SECTION_ICONS[key]
            return <button key={key} type="button" onClick={() => { setSection(key); setSearch('') }} className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 font-body text-xs font-semibold ${section === key ? 'bg-charcoal-900 text-white' : 'border border-charcoal-900/10 bg-white text-charcoal-900/65'}`}><Icon className="h-3.5 w-3.5" />{SECTION_LABELS[key]}{key === 'support' && supportAwaitingReply > 0 && <span className="rounded-full bg-chili-500 px-1.5 py-0.5 text-[9px] text-white">{supportAwaitingReply}</span>}</button>
          })}
        </nav>
        {authorization !== 'allowed' ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-charcoal-900/10 bg-white p-8 text-center">
            {authorization === 'checking' ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-charcoal-900/50" /> : <AlertTriangle className="mx-auto h-6 w-6 text-chili-500" />}
            <h1 className="mt-3 font-display text-xl font-semibold">{authorization === 'checking' ? 'Verifying admin access' : 'Admin access required'}</h1>
            {authorizationError && <p className="mt-2 font-body text-sm text-charcoal-900/60">{authorizationError}</p>}
          </div>
        ) : (
          <>
        {section === 'overview' && <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div><p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-chili-600">Platform control room</p><h1 className="mt-1 font-display text-3xl font-semibold text-charcoal-900">Good day, {profile.name.split(' ')[0]}</h1><p className="mt-1 font-body text-sm text-charcoal-900/55">A live view of your customers, kitchens, orders, and delivery network.</p></div>
          <span className="rounded-full border border-green-700/15 bg-green-50 px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-green-800">Admin access verified</span>
        </div>}

        {loading && (
          <div className="mb-5 flex items-center gap-2 font-body text-sm text-charcoal-900/50"><Loader2 className="h-4 w-4 animate-spin" /> Loading platform records…</div>
        )}

        {section === 'overview' && (
          <>
            <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
              {[
                { label: 'Total customers', value: summary?.customers ?? customers.length, Icon: Users },
                { label: 'Total cooks', value: summary?.cooks ?? cooks.length, Icon: ChefHat },
                { label: 'Total orders', value: summary?.orders ?? data.orders.length, Icon: ClipboardList },
                { label: 'Active delivery partners', value: summary?.deliveryPartners ?? deliveryPartners.filter((user) => user.accountStatus !== 'suspended').length, Icon: Bike },
                { label: 'Pending cook verifications', value: summary?.pendingVerifications ?? pendingFssai.length, Icon: BadgeCheck },
                { label: 'Total revenue', value: price(summary?.revenue ?? 0), Icon: Store },
              ].map(({ label, value, Icon }) => (
                <div key={label} className={`${cardClass} transition hover:-translate-y-0.5 hover:shadow-md`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="max-w-[150px] font-body text-xs font-medium leading-relaxed text-charcoal-900/55">{label}</p>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cream-100"><Icon className="h-4 w-4 text-charcoal-900/70" /></span>
                  </div>
                  <p className="mt-4 font-display text-3xl font-semibold text-charcoal-900">{value}</p>
                </div>
              ))}
            </div>
            {summaryError && <div className="mb-4 rounded-xl border border-amber-500/25 bg-amber-50 px-4 py-3 font-body text-xs text-amber-900">Could not retrieve exact platform totals: {summaryError}</div>}
            {(Object.keys(errors) as Dataset[]).map(readWarning)}
            <div className="mb-5 grid gap-5 xl:grid-cols-2">
              <section className={cardClass}>
                <h2 className="mb-4 font-display text-lg font-semibold">Orders · last 7 days</h2>
                <WeeklyOrdersChart orders={data.orders} />
              </section>
              <section className={cardClass}>
                <h2 className="mb-4 font-display text-lg font-semibold">Customer rating distribution</h2>
                <RatingChart reviews={data.reviews} />
              </section>
            </div>
            <section className={`${cardClass} mt-5 border-l-4 ${lateOrders.length ? 'border-l-chili-500' : 'border-l-green-600'}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="font-display text-lg font-semibold">Delivery exceptions</h2><p className="font-body text-xs text-charcoal-900/50">Incomplete orders at least 15 minutes past their initial delivery estimate. Review before taking action.</p></div>
                <button type="button" onClick={() => setSection('delays')} className="rounded-lg border border-charcoal-900/10 px-3 py-2 font-body text-xs font-semibold">Review queue ({lateOrders.length})</button>
              </div>
              {lateOrders.length ? <LateOrderList rows={lateOrders.slice(0, 4)} people={peopleById} onChange={() => void load()} /> : <Empty>No orders currently meet the late-order threshold.</Empty>}
            </section>
            <div className="grid gap-5 xl:grid-cols-2">
              <section className={cardClass}>
                <h2 className="mb-3 font-display text-lg font-semibold">Latest orders</h2>
                <OrderList rows={[...data.orders].sort((a, b) => dateNumber(b.createdAt) - dateNumber(a.createdAt)).slice(0, 6)} people={peopleById} dishes={data.dishes} />
              </section>
              <section className={cardClass}>
                <h2 className="mb-3 font-display text-lg font-semibold">FSSAI records to review</h2>
                <FssaiList cooks={pendingFssai.slice(0, 6)} onChange={() => void load()} />
              </section>
            </div>
          </>
        )}

        {section !== 'overview' && (
          <section className={cardClass}>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-semibold">{SECTION_LABELS[section]}</h1>
                <p className="mt-1 font-body text-xs text-charcoal-900/50">
                  {section === 'support' ? 'Read customer messages and reply directly in each conversation.' : 'All platform records · search across profiles, statuses, and order details'}
                </p>
              </div>
              <div className="flex w-full max-w-md items-center gap-2">
              {section !== 'verification' && section !== 'analytics' && (
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search records"
                  className="min-w-0 flex-1 rounded-xl border border-charcoal-900/10 bg-cream-50 px-3 py-2 font-body text-sm outline-none focus:border-chili-500/40" />
              )}
              <button type="button" onClick={exportCsv} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-charcoal-900/10 bg-white px-3 py-2 font-body text-xs font-semibold text-charcoal-900/70"><Download className="h-3.5 w-3.5" /> Export CSV</button>
              </div>
            </div>
            {section === 'customers' && <>{readWarning('users')}<CustomerList rows={filteredRows(customers)} orders={data.orders} onChange={() => void load()} /></>}
            {section === 'cooks' && <>{readWarning('users')}<CookManagementList cooks={filteredRows(cooks)} dishes={data.dishes} orders={data.orders} reviews={data.reviews} onChange={() => void load()} /></>}
            {section === 'delivery' && <>{readWarning('users')}<DeliveryPartnerList partners={filteredRows(deliveryPartners)} orders={data.orders} onChange={() => void load()} /></>}
            {section === 'orders' && <>{readWarning('orders')}<OrderList rows={filteredRows(data.orders)} people={peopleById} dishes={data.dishes} /></>}
            {section === 'reviews' && <>{readWarning('reviews')}<ReviewList rows={filteredRows(data.reviews)} people={peopleById} /></>}
            {section === 'issues' && <>{readWarning('issues')}<IssueList rows={filteredRows(data.issues)} people={peopleById} onChange={() => void load()} /></>}
            {section === 'support' && <>{readWarning('supportMessages')}<SupportMessageList threads={supportThreads} search={search} onChange={() => void load()} /></>}
            {section === 'verification' && <>{readWarning('users')}<FssaiList cooks={fssaiRecords} onChange={() => void load()} /></>}
            {section === 'analytics' && <AnalyticsPanel orders={data.orders} dishes={data.dishes} cooks={cooks} reviews={data.reviews} summary={summary} />}
            {section === 'delays' && <LateOrderList rows={lateOrders} people={peopleById} onChange={() => void load()} />}
          </section>
        )}
          </>
        )}
      </main>
      </div>
    </div>
  )
}

function dateNumber(value: unknown): number {
  if (!value || typeof value !== 'object') return 0
  const timestamp = value as { toDate?: () => Date; seconds?: number }
  return timestamp.seconds ?? (timestamp.toDate?.().getTime() ?? 0) / 1000
}

function Empty({ children }: { children: string }) {
  return <p className="rounded-xl border border-dashed border-charcoal-900/15 px-4 py-8 text-center font-body text-sm text-charcoal-900/45">{children}</p>
}

function CustomerList({ rows, orders, onChange }: { rows: Row[]; orders: Row[]; onChange: () => void }) {
  if (!rows.length) return <Empty>No customers found.</Empty>
  return <div className="space-y-3">{rows.map((customer) => {
    const history = orders.filter((order) => order.customerId === customer.id)
      .sort((a, b) => dateNumber(b.createdAt) - dateNumber(a.createdAt))
    return <CustomerRecord key={customer.id} customer={customer} orders={history} onChange={onChange} />
  })}</div>
}

function CustomerRecord({ customer, orders, onChange }: { customer: Row; orders: Row[]; onChange: () => void }) {
  const [expanded, setExpanded] = useState(false)
  return <article className="rounded-xl border border-charcoal-900/8 bg-white px-4 py-2">
    <PersonCard user={customer} onChange={onChange} />
    <div className="flex items-center justify-between border-t border-charcoal-900/5 py-2">
      <span className="font-body text-xs text-charcoal-900/55">{orders.length} order{orders.length === 1 ? '' : 's'} · Account {text(customer.accountStatus, 'active')}</span>
      <button type="button" onClick={() => setExpanded((value) => !value)} className="rounded-lg border border-charcoal-900/10 px-3 py-1.5 font-body text-xs font-semibold">{expanded ? 'Hide history' : 'Order history'}</button>
    </div>
    {expanded && <div className="space-y-2 border-t border-charcoal-900/5 py-3">
      {orders.length ? orders.map((order) => <article key={order.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-cream-50 px-3 py-2">
        <div><p className="font-body text-xs font-semibold">Order {order.id}</p><p className="font-body text-[11px] text-charcoal-900/50">{dateLabel(order.createdAt)} · {text(order.paymentStatus, text(order.paymentMethod))}</p></div>
        <div className="flex items-center gap-2"><Status value={order.status} /><span className="font-body text-xs font-semibold">{price(order.total)}</span></div>
      </article>) : <p className="font-body text-xs text-charcoal-900/50">No orders found in the latest order records.</p>}
    </div>}
  </article>
}

function PersonCard({ user, onChange }: { user: Row; onChange: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const blocked = user.accountStatus === 'suspended'
  const canRestore = user.role !== 'cook'
    || (user.fssaiVerified === true && user.verificationStatus === 'verified')

  async function setBlocked(nextBlocked: boolean) {
    if (busy) return
    if (!nextBlocked && !reason.trim()) {
      setError('Enter a reason before blocking this account.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await adminPost(`/api/admin/users/${encodeURIComponent(user.id)}/status`, { blocked: nextBlocked, reason })
      onChange()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update account access.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="space-y-3 py-3">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-body text-sm font-semibold">{text(user.name, 'Unnamed account')}</p>
        <p className="break-all font-body text-xs text-charcoal-900/50">{text(user.email)} · {text(user.phone)}</p>
        {blocked && <p className="mt-1 font-body text-xs text-chili-600">Suspended: {text(user.accountStatusReason, 'No reason recorded')}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Status value={user.role} />
        {user.role === 'cook' && <Status value={user.fssaiVerified ? 'FSSAI verified' : 'FSSAI unverified'} />}
      </div>
    </div>
    {user.role !== 'admin' && (
      <div className="border-t border-charcoal-900/5 pt-3">
        {!blocked && (
          <input
            aria-label={`Reason for blocking ${text(user.name, 'account')}`}
            value={reason}
            onChange={(event) => { setReason(event.target.value); setError(null) }}
            placeholder="Reason for blocking this account"
            className="mb-2 w-full rounded-lg border border-charcoal-900/15 px-3 py-2 font-body text-xs"
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || (blocked && !canRestore)}
            onClick={() => void setBlocked(!blocked)}
            onMouseEnter={(event) => { event.currentTarget.style.backgroundColor = blocked ? '#166534' : '#991b1b' }}
            onMouseLeave={(event) => { event.currentTarget.style.backgroundColor = blocked ? '#15803d' : '#b91c1c' }}
            style={{ backgroundColor: blocked ? '#15803d' : '#b91c1c' }}
            className="inline-flex min-h-11 min-w-36 items-center justify-center gap-2 rounded-lg border-2 border-transparent px-5 py-2.5 font-body text-sm font-bold text-white shadow-md transition-colors hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {blocked ? <ShieldCheck className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
            {busy ? 'Saving…' : blocked ? 'Restore account' : 'Block account'}
          </button>
        </div>
        {blocked && user.role === 'cook' && !canRestore && <p className="mt-2 font-body text-[11px] text-charcoal-900/50">Approve FSSAI before restoring cook access.</p>}
        {error && <p role="alert" className="mt-2 font-body text-xs text-chili-600">{error}</p>}
      </div>
    )}
  </div>
}

function availabilityLabel(user: Row): string {
  if (typeof user.isOnline === 'boolean') return user.isOnline ? 'Online' : 'Offline'
  if (typeof user.isAvailable === 'boolean') return user.isAvailable ? 'Available' : 'Unavailable'
  if (typeof user.availability === 'string') return user.availability
  return 'Not reported'
}

function CookManagementList({ cooks, dishes, orders, reviews, onChange }: {
  cooks: Row[]
  dishes: Row[]
  orders: Row[]
  reviews: Row[]
  onChange: () => void
}) {
  if (!cooks.length) return <Empty>No cook profiles found.</Empty>
  return <div className="space-y-3">{cooks.map((cook) => {
    const menu = dishes.filter((dish) => dish.cookId === cook.id)
    const cookOrders = orders.filter((order) => order.cookId === cook.id)
    const cookReviews = reviews.filter((review) => review.cookId === cook.id)
    const average = cookReviews.length
      ? cookReviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0) / cookReviews.length
      : null
    return <article key={cook.id} className="rounded-xl border border-charcoal-900/8 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><p className="font-body text-sm font-semibold">{text(cook.kitchenName, text(cook.name, 'Kitchen'))}</p><p className="mt-1 font-body text-xs text-charcoal-900/50">{text(cook.name)} · {text(cook.email)} · {text(cook.kitchenLocation, 'Kitchen location not set')}</p><p className="mt-1 font-body text-xs text-charcoal-900/55">Cuisines: {Array.isArray(cook.cuisines) && cook.cuisines.length ? cook.cuisines.join(', ') : 'Not specified'}</p></div>
        <div className="flex flex-wrap items-center gap-2"><Status value={cook.fssaiVerified ? 'verified' : text(cook.verificationStatus, 'not submitted')} /><Status value={availabilityLabel(cook)} /></div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <SmallStat label="Menu items" value={`${menu.filter((dish) => dish.isAvailable === true).length} available / ${menu.length}`} />
        <SmallStat label="Orders" value={cookOrders.length} />
        <SmallStat label="Completed" value={cookOrders.filter((order) => order.status === 'completed').length} />
        <SmallStat label="Rating" value={average == null ? 'No reviews' : `${average.toFixed(1)} / 5 (${cookReviews.length})`} />
      </div>
      {menu.length > 0 && <div className="mt-3 border-t border-charcoal-900/5 pt-3"><p className="mb-2 font-mono text-[9px] font-semibold uppercase tracking-wider text-charcoal-900/45">Kitchen menu</p><div className="flex flex-wrap gap-2">{menu.slice(0, 12).map((dish) => <span key={dish.id} className="rounded-lg bg-cream-50 px-2.5 py-1.5 font-body text-[11px]">{text(dish.name)} · {price(dish.price)} · {dish.isAvailable === true ? 'Live' : 'Hidden'}</span>)}</div></div>}
      <div className="mt-2"><PersonCard user={cook} onChange={onChange} /></div>
    </article>
  })}</div>
}

function DeliveryPartnerList({ partners, orders, onChange }: { partners: Row[]; orders: Row[]; onChange: () => void }) {
  if (!partners.length) return <Empty>No delivery partner profiles found.</Empty>
  return <div className="space-y-3">{partners.map((partner) => {
    const assigned = orders.filter((order) => order.deliveryPartnerId === partner.id)
    const active = assigned.filter((order) => !['completed', 'cancelled'].includes(String(order.status)))
    const completed = assigned.filter((order) => order.status === 'completed')
    return <article key={partner.id} className="rounded-xl border border-charcoal-900/8 bg-white px-4 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-body text-sm font-semibold">{text(partner.name, 'Delivery partner')}</p><p className="font-body text-xs text-charcoal-900/50">{text(partner.email)} · {text(partner.phone)}</p><p className="mt-1 font-body text-xs text-charcoal-900/55">Location: {text(partner.deliveryLocation, 'Not set')}</p></div><div className="flex gap-2"><Status value={availabilityLabel(partner)} /><Status value={text(partner.accountStatus, 'active')} /></div></div>
      <div className="mt-2 grid grid-cols-3 gap-2"><SmallStat label="Active orders" value={active.length} /><SmallStat label="Assigned" value={assigned.length} /><SmallStat label="Completed deliveries" value={completed.length} /></div>
      <PersonCard user={partner} onChange={onChange} />
    </article>
  })}</div>
}

function SmallStat({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg bg-cream-50 px-3 py-2"><p className="font-body text-[10px] text-charcoal-900/45">{label}</p><p className="mt-1 font-body text-xs font-semibold text-charcoal-900">{value}</p></div>
}

function AnalyticsPanel({ orders, dishes, cooks, reviews, summary }: {
  orders: Row[]
  dishes: Row[]
  cooks: Row[]
  reviews: Row[]
  summary: Summary | null
}) {
  const completed = orders.filter((order) => order.status === 'completed').length
  const cancelled = orders.filter((order) => order.status === 'cancelled').length
  const sales = new Map<string, number>()
  orders.forEach((order) => {
    if (!Array.isArray(order.cartLines)) return
    for (const line of order.cartLines as Array<Record<string, unknown>>) {
      if (typeof line.dishId === 'string') sales.set(line.dishId, (sales.get(line.dishId) ?? 0) + (typeof line.quantity === 'number' ? line.quantity : 1))
    }
  })
  const popularDishes = [...dishes].sort((a, b) => (sales.get(String(b.id)) ?? 0) - (sales.get(String(a.id)) ?? 0)).slice(0, 8)
  const performances = cooks.map((cook) => ({
    cook,
    completed: orders.filter((order) => order.cookId === cook.id && order.status === 'completed').length,
    rating: reviews.filter((review) => review.cookId === cook.id),
  })).sort((a, b) => b.completed - a.completed).slice(0, 8)
  const card = 'rounded-2xl border border-charcoal-900/8 bg-white p-5 shadow-sm'
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <SmallStat label="Completed orders" value={completed} />
      <SmallStat label="Cancelled orders" value={cancelled} />
      <SmallStat label="All-time completed revenue" value={price(summary?.revenue ?? 0)} />
      <SmallStat label="Average customer rating" value={reviews.length ? `${(reviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0) / reviews.length).toFixed(1)} / 5` : 'No reviews yet'} />
    </div>
    <div className="grid gap-5 xl:grid-cols-2">
      <section className={card}><h2 className="mb-4 font-display text-lg font-semibold">Order trends · latest 7 days</h2><WeeklyOrdersChart orders={orders} /></section>
      <section className={card}><h2 className="mb-4 font-display text-lg font-semibold">Customer rating distribution</h2><RatingChart reviews={reviews} /></section>
      <section className={card}><h2 className="mb-3 font-display text-lg font-semibold">Popular dishes</h2>
        {popularDishes.length ? <div className="space-y-2">{popularDishes.map((dish) => <div key={dish.id} className="flex items-center justify-between rounded-lg bg-cream-50 px-3 py-2"><div><p className="font-body text-xs font-semibold">{text(dish.name, 'Dish')}</p><p className="font-body text-[10px] text-charcoal-900/50">Cook {text(dish.cookId)}</p></div><span className="font-mono text-xs font-semibold">{sales.get(String(dish.id)) ?? 0} sold</span></div>)}</div> : <Empty>No dish sales available in recent order records.</Empty>}
      </section>
      <section className={card}><h2 className="mb-3 font-display text-lg font-semibold">Cook performance · completed orders</h2>
        {performances.length ? <div className="space-y-2">{performances.map(({ cook, completed: completedCount, rating }) => <div key={cook.id} className="flex items-center justify-between rounded-lg bg-cream-50 px-3 py-2"><div><p className="font-body text-xs font-semibold">{text(cook.kitchenName, text(cook.name, 'Cook'))}</p><p className="font-body text-[10px] text-charcoal-900/50">{rating.length ? `${(rating.reduce((sum, review) => sum + (Number(review.rating) || 0), 0) / rating.length).toFixed(1)} ★ · ${rating.length} reviews` : 'No customer reviews'}</p></div><span className="font-mono text-xs font-semibold">{completedCount} completed</span></div>)}</div> : <Empty>No cook performance data yet.</Empty>}
      </section>
    </div>
  </div>
}

function OrderList({ rows, people, dishes }: { rows: Row[]; people: Map<string, Row>; dishes: Row[] }) {
  if (!rows.length) return <Empty>No order records found.</Empty>
  const dishesById = new Map(dishes.map((dish) => [dish.id, dish]))
  return <div className="space-y-2">
    {rows.map((order) => <OrderRecord key={order.id} order={order} people={people} dishes={dishesById} />)}
  </div>
}

function OrderRecord({ order, people, dishes }: { order: Row; people: Map<string, Row>; dishes: Map<string, Row> }) {
  const [expanded, setExpanded] = useState(false)
  const customer = people.get(String(order.customerId))
  const cook = people.get(String(order.cookId))
  const courier = people.get(String(order.deliveryPartnerId))
  const lineItems = Array.isArray(order.cartLines) ? order.cartLines as Array<Record<string, unknown>> : []
  return <article className="rounded-xl border border-charcoal-900/8 bg-cream-50/60 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><p className="font-body text-sm font-semibold">{text(customer?.name, text(order.customerName, 'Customer'))} <span className="font-normal text-charcoal-900/40">→</span> {text(cook?.kitchenName, text(cook?.name, 'Kitchen'))}</p><p className="mt-1 font-body text-xs text-charcoal-900/50">{dateLabel(order.createdAt)} · Order {order.id}</p></div>
      <div className="flex items-center gap-2"><Status value={order.status} /><span className="font-body text-sm font-semibold">{price(order.total)}</span></div>
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p className="font-body text-xs text-charcoal-900/55">Payment: {text(order.paymentMethod)} / {text(order.paymentStatus, 'unknown')} · Fulfilment: {text(order.fulfillmentMode, text(order.fulfillmentChoice, 'delivery'))} · Partner: {text(courier?.name, order.deliveryPartnerId ? String(order.deliveryPartnerId) : 'Not assigned')}</p>
      <button type="button" onClick={() => setExpanded((value) => !value)} className="rounded-lg border border-charcoal-900/10 bg-white px-3 py-1.5 font-body text-xs font-semibold">{expanded ? 'Hide details' : 'Order details'}</button>
    </div>
    {expanded && <div className="mt-3 grid gap-3 border-t border-charcoal-900/8 pt-3 md:grid-cols-2">
      <div><p className="font-mono text-[9px] font-semibold uppercase tracking-wider text-charcoal-900/45">Items</p>{lineItems.length ? lineItems.map((line, index) => {
        const dish = typeof line.dishId === 'string' ? dishes.get(line.dishId) : undefined
        return <p key={`${String(line.dishId)}-${index}`} className="mt-1 font-body text-xs">{text(dish?.name, `Dish ${text(line.dishId)}`)} × {text(line.quantity, '1')}</p>
      }) : <p className="mt-1 font-body text-xs text-charcoal-900/50">No item details on record.</p>}</div>
      <div><p className="font-mono text-[9px] font-semibold uppercase tracking-wider text-charcoal-900/45">Fulfilment & payment</p><p className="mt-1 font-body text-xs">Preparation: {text(order.status)} · Payment: {text(order.paymentStatus, text(order.paymentMethod))} · Refund: {text(order.refundStatus, 'none')}</p><p className="mt-1 font-body text-xs text-charcoal-900/60">Customer: {text(customer?.email)} · Partner: {text(courier?.phone)}</p><p className="mt-1 font-body text-xs text-charcoal-900/60">Address: {text(order.deliveryAddress, 'Self pickup')}</p></div>
    </div>}
  </article>
}

function LateOrderList({ rows, people, onChange }: { rows: Row[]; people: Map<string, Row>; onChange: () => void }) {
  if (!rows.length) return <Empty>No orders currently meet the late-order threshold.</Empty>
  return <div className="space-y-3">
    {rows.map((order) => {
      const customer = people.get(String(order.customerId))
      const cook = people.get(String(order.cookId))
      const courier = people.get(String(order.deliveryPartnerId))
      const deadline = typeof order.etaDeadlineAt === 'number' ? new Date(order.etaDeadlineAt) : null
      const involved: Array<{ label: string; person?: Row }> = [
        { label: 'Customer', person: customer },
        { label: 'Cook', person: cook },
        { label: 'Delivery partner', person: courier },
      ]
      return <article key={order.id} className="rounded-xl border border-chili-500/15 bg-chili-500/[0.03] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="font-body text-sm font-semibold">Order {order.id}</p><p className="mt-1 font-body text-xs text-charcoal-900/55">Estimated {deadline?.toLocaleString('en-IN') ?? '—'} · {text(order.status)}</p></div>
          <Status value="late > 15 min · review" />
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {involved.map(({ label, person }) => (
            <div key={label} className="rounded-lg border border-charcoal-900/8 bg-white px-3 py-2">
              <p className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-charcoal-900/45">{label}</p>
              {person
                ? <PersonCard user={person} onChange={onChange} />
                : <p className="font-body text-xs text-charcoal-900/60">{label === 'Delivery partner' ? 'Not assigned' : 'Account not found'}</p>}
            </div>
          ))}
        </div>
      </article>
    })}
  </div>
}

function ReviewList({ rows, people }: { rows: Row[]; people: Map<string, Row> }) {
  if (!rows.length) return <Empty>No reviews found.</Empty>
  return <div className="space-y-3">
    {rows.map((review) => {
      const cook = people.get(String(review.cookId))
      return <article key={review.id} className="rounded-xl border border-charcoal-900/8 p-4">
        <div className="flex flex-wrap justify-between gap-2"><p className="font-body text-sm font-semibold">{text(review.customerName, 'Customer')} → {text(cook?.kitchenName, text(cook?.name, 'Kitchen'))}</p><Status value={typeof review.rating === 'number' && Number.isFinite(review.rating) ? `${review.rating} stars` : 'rating not recorded'} /></div>
        <p className="mt-1 font-body text-xs text-charcoal-900/45">{dateLabel(review.createdAt)} · Order {text(review.orderId, review.id)}</p>
        <p className="mt-2 whitespace-pre-wrap font-body text-sm text-charcoal-900/75">{text(review.comment, 'No written comment.')}</p>
        {Array.isArray(review.imageUrls) && review.imageUrls.length > 0 && <div className="mt-3 flex gap-2">{review.imageUrls.map((url) => typeof url === 'string' && <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Customer review" className="h-16 w-16 rounded-lg object-cover" /></a>)}</div>}
        {typeof review.cookReply === 'string' && <p className="mt-2 rounded-lg bg-cream-100 p-2 font-body text-xs">Cook reply: {review.cookReply}</p>}
      </article>
    })}
  </div>
}

function IssueList({ rows, people, onChange }: { rows: Row[]; people: Map<string, Row>; onChange: () => void }) {
  if (!rows.length) return <Empty>No customer reports found.</Empty>
  return <div className="space-y-3">
    {rows.map((issue) => {
      const cook = people.get(String(issue.cookId))
      return <IssueCard key={issue.id} issue={issue} cook={cook} onChange={onChange} />
    })}
  </div>
}

function IssueCard({ issue, cook, onChange }: { issue: Row; cook?: Row; onChange: () => void }) {
  const [response, setResponse] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)
  const isOpen = issue.status === 'open'
  const paymentMethod = issue.paymentMethod === 'razorpay' ? 'razorpay' : 'cod'
  const orderId = text(issue.orderId, issue.id)

  async function retryIssueNotification() {
    setBusy(true)
    setError(null)
    try {
      await adminPost(`/api/admin/issues/${encodeURIComponent(issue.id)}/notification/retry`, {})
      onChange()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not resend the customer email.')
    } finally {
      setBusy(false)
    }
  }

  async function decide(status: Exclude<IssueStatus, 'open'>) {
    if (busy) return
    const message = response.trim() || (
      status === 'refund_approved' && paymentMethod === 'cod'
        ? 'Your cash refund has been approved by KANA support.'
        : status === 'refund_approved' ? 'Your refund has been approved by KANA support.' :
      status === 'rejected' ? 'KANA support reviewed your report and declined the refund.' :
      'KANA support marked your report resolved.'
    )
    if (status === 'refund_approved' && paymentMethod === 'razorpay' &&
      !window.confirm('Approve this report and issue a full refund to the customer’s original payment method?')) return

    setBusy(true)
    setError(null)
    try {
      const result = await adminPost(`/api/admin/issues/${encodeURIComponent(issue.id)}/decision`, { status, message })
      if (status === 'refund_approved' && paymentMethod === 'razorpay') {
        const currentUser = auth.currentUser
        if (!currentUser) throw new Error('Your session expired. Sign in again.')
        const token = await currentUser.getIdToken()
        const response = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/admin/orders/${encodeURIComponent(orderId)}/refund`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        })
        const body = await response.json().catch(() => ({})) as { message?: string }
        if (!response.ok) throw new Error(body.message ?? 'The report was approved, but the online refund could not be issued. Retry it from the order record.')
      }
      if (result.emailSent === false) setError('Decision saved, but the customer email failed. Retry it below.')
      onChange()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the customer report.')
      onChange()
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="rounded-xl border border-charcoal-900/8 p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <p className="font-body text-sm font-semibold">{text(issue.customerName, 'Customer')} → {text(cook?.kitchenName, text(cook?.name, 'Kitchen'))}</p>
        <Status value={ISSUE_STATUS_LABELS[text(issue.status) as keyof typeof ISSUE_STATUS_LABELS] ?? issue.status} />
      </div>
      <p className="mt-1 font-body text-xs text-charcoal-900/45">{ISSUE_TYPE_LABELS[text(issue.type) as keyof typeof ISSUE_TYPE_LABELS] ?? text(issue.type)} · {price(issue.total)} · {paymentMethod === 'razorpay' ? 'Paid online' : 'Cash'} · {dateLabel(issue.createdAt)}</p>
      <p className="mt-2 whitespace-pre-wrap font-body text-sm text-charcoal-900/75">{text(issue.description)}</p>
      {Array.isArray(issue.imageUrls) && issue.imageUrls.length > 0 && (
        <div className="mt-3 flex gap-2">{issue.imageUrls.map((url) => typeof url === 'string' && <button key={url} type="button" onClick={() => setZoom(url)}><img src={url} alt="Customer report" className="h-16 w-16 rounded-lg object-cover" /></button>)}</div>
      )}
      {typeof (issue.adminResponse ?? issue.cookResponse) === 'string' && <p className="mt-2 rounded-lg bg-cream-100 p-2 font-body text-xs">Previous response: {text(issue.adminResponse ?? issue.cookResponse)}</p>}
      {!isOpen && issue.adminNotificationStatus === 'pending' && <button type="button" disabled={busy} onClick={() => void retryIssueNotification()} className="mt-3 rounded-lg border border-amber-700/20 px-3 py-2 font-body text-xs font-semibold text-amber-800 disabled:opacity-50">Retry customer email</button>}
      {isOpen && (
        <div className="mt-3">
          <textarea value={response} onChange={(event) => setResponse(event.target.value.slice(0, 500))} rows={2} placeholder="Reply to the customer (optional)" className="w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-xs outline-none focus:border-chili-500/40" />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void decide('refund_approved')} className="rounded-lg bg-green-700 px-3 py-2 font-body text-xs font-semibold text-white disabled:opacity-50">
              {busy ? 'Saving…' : paymentMethod === 'razorpay' ? 'Approve & refund online' : 'Approve cash refund'}
            </button>
            <button type="button" disabled={busy} onClick={() => void decide('resolved')} className="rounded-lg border border-charcoal-900/15 px-3 py-2 font-body text-xs font-semibold disabled:opacity-50">Mark resolved</button>
            <button type="button" disabled={busy} onClick={() => void decide('rejected')} className="rounded-lg border border-chili-500/25 px-3 py-2 font-body text-xs font-semibold text-chili-600 disabled:opacity-50">Decline</button>
          </div>
          <p className="mt-2 font-body text-[11px] text-charcoal-900/45">
            {paymentMethod === 'razorpay' ? 'Online approval triggers a full refund through the secured KANA backend.' : 'The approval email asks the customer to share payment details. KANA support will complete the cash refund within 2–3 working days.'}
          </p>
          {error && <p className="mt-2 font-body text-xs text-chili-600">{error}</p>}
        </div>
      )}
      {zoom && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4" onClick={() => setZoom(null)}><img src={zoom} alt="Customer report" className="max-h-full max-w-full rounded-xl" /></div>}
    </article>
  )
}

function SupportMessageList({
  threads,
  search,
  onChange,
}: {
  threads: Array<{ threadId: string; messages: Row[] }>
  search: string
  onChange: () => void
}) {
  const needle = search.trim().toLowerCase()
  const visibleThreads = threads.filter(({ messages }) => !needle || messages.some((message) =>
    [message.customerName, message.customerEmail, message.body]
      .some((value) => typeof value === 'string' && value.toLowerCase().includes(needle))
  ))
  if (!visibleThreads.length) return <Empty>No customer conversations found.</Empty>
  return <div className="space-y-4">
    {visibleThreads.map((thread) => <SupportThreadCard key={thread.threadId} thread={thread} onChange={onChange} />)}
  </div>
}

function SupportThreadCard({
  thread,
  onChange,
}: {
  thread: { threadId: string; messages: Row[] }
  onChange: () => void
}) {
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const firstMessage = thread.messages[0]

  async function sendReply(event: FormEvent) {
    event.preventDefault()
    if (!reply.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await adminPost(`/api/admin/support/${encodeURIComponent(thread.threadId)}/reply`, { message: reply.trim() })
      setReply('')
      onChange()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not send the reply.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="overflow-hidden rounded-2xl border border-charcoal-900/8 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-charcoal-900/8 bg-cream-50 px-4 py-3">
        <div>
          <p className="font-body text-sm font-semibold">{text(firstMessage?.customerName, 'Customer')}</p>
          <p className="font-body text-[11px] text-charcoal-900/50">{text(firstMessage?.customerEmail)} · Customer ID: {text(firstMessage?.customerId, thread.threadId)} · {thread.messages.length} message{thread.messages.length === 1 ? '' : 's'}</p>
        </div>
        <span className="font-body text-[10px] text-charcoal-900/45">Latest · {dateLabel(thread.messages[thread.messages.length - 1]?.createdAt)}</span>
      </div>
      <div className="max-h-[360px] space-y-3 overflow-y-auto p-4">
        {thread.messages.map((message) => {
          const fromAdmin = message.senderRole === 'admin'
          return (
            <div key={message.id} className={`flex ${fromAdmin ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[88%] rounded-2xl px-4 py-3 ${fromAdmin ? 'rounded-br-md bg-charcoal-900 text-white' : 'rounded-bl-md bg-cream-100 text-charcoal-900'}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className={`font-body text-[11px] font-semibold ${fromAdmin ? 'text-gold-400' : 'text-chili-600'}`}>{fromAdmin ? text(message.senderName, 'KANA Admin') : 'Customer'}</p>
                  <time className={`font-body text-[10px] ${fromAdmin ? 'text-white/50' : 'text-charcoal-900/40'}`}>{dateLabel(message.createdAt)}</time>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words font-body text-[13px] leading-relaxed">{text(message.body)}</p>
              </div>
            </div>
          )
        })}
      </div>
      <form onSubmit={(event) => void sendReply(event)} className="border-t border-charcoal-900/8 bg-white p-4">
        <div className="flex items-end gap-2">
          <textarea
            value={reply}
            onChange={(event) => setReply(event.target.value.slice(0, 2000))}
            rows={2}
            placeholder="Write a reply to this customer…"
            className="min-h-[64px] flex-1 resize-y rounded-xl border border-charcoal-900/10 bg-cream-50 px-3 py-2.5 font-body text-sm outline-none focus:border-chili-500/40"
          />
          <button type="submit" disabled={busy || !reply.trim()} className="rounded-xl bg-chili-500 px-4 py-3 font-body text-xs font-semibold text-white transition hover:bg-chili-600 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? 'Sending…' : 'Reply'}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 font-body text-xs text-chili-600">{error}</p>}
      </form>
    </article>
  )
}

function FssaiList({ cooks, onChange }: { cooks: Row[]; onChange: () => void }) {
  if (!cooks.length) return <Empty>No cook accounts with an FSSAI number or document.</Empty>
  return <div className="space-y-2">
    {cooks.map((cook) => (
      <FssaiCard key={cook.id} cook={cook} onChange={onChange} />
    ))}
  </div>
}

function FssaiCard({ cook, onChange }: { cook: Row; onChange: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(decision: FssaiDecision) {
    if (busy) return
    if (decision === 'rejected' && !note.trim()) {
      setError('Add a short reason so the cook knows what to correct.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await adminPost(`/api/admin/cooks/${encodeURIComponent(cook.id)}/fssai`, { decision, note: note.trim() })
      onChange()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the FSSAI decision.')
    } finally {
      setBusy(false)
    }
  }

  const adminApproved = cook.verificationStatus === 'verified' && typeof cook.fssaiReviewedBy === 'string'
  const status = adminApproved
    ? 'verified by admin'
    : cook.verificationStatus === 'verified'
      ? 'legacy format check — admin review required'
      : text(cook.verificationStatus, 'not submitted')
  return (
    <article className="rounded-xl border border-charcoal-900/8 bg-cream-50/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-body text-sm font-semibold">{text(cook.kitchenName, text(cook.name, 'Cook'))}</p>
          <p className="font-body text-xs text-charcoal-900/55">{text(cook.name)} · License: {text(cook.fssaiNumber, 'Not provided')}</p>
          <p className="mt-1 font-body text-[11px] text-charcoal-900/45">Holder: {text(cook.fssaiHolderName, 'Not supplied')} · Status: {status}</p>
          {typeof cook.fssaiReviewNote === 'string' && <p className="mt-1 font-body text-[11px] text-charcoal-900/55">Previous admin note: {cook.fssaiReviewNote}</p>}
        </div>
        {typeof cook.fssaiUrl === 'string' && cook.fssaiUrl && (
          <a href={cook.fssaiUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-charcoal-900/10 bg-white px-3 py-2 font-body text-xs font-semibold text-charcoal-900 hover:border-chili-500/40">
            <FileCheck2 className="h-3.5 w-3.5" /> View certificate
          </a>
        )}
      </div>
      <div className="mt-3">
        <input value={note} onChange={(event) => setNote(event.target.value.slice(0, 300))} placeholder="Review note (required when rejecting)" className="w-full rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-xs outline-none focus:border-chili-500/40" />
        <div className="mt-2 flex gap-2">
          {!adminApproved && (
            <button type="button" disabled={busy} onClick={() => void decide('verified')} className="rounded-lg bg-green-700 px-3 py-2 font-body text-xs font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Approve FSSAI'}</button>
          )}
          <button type="button" disabled={busy} onClick={() => void decide('rejected')} className="rounded-lg border border-chili-500/25 px-3 py-2 font-body text-xs font-semibold text-chili-600 disabled:opacity-50">{cook.verificationStatus === 'verified' ? 'Revoke approval' : 'Reject / request correction'}</button>
        </div>
        {error && <p className="mt-2 font-body text-xs text-chili-600">{error}</p>}
      </div>
    </article>
  )
}

function WeeklyOrdersChart({ orders }: { orders: Row[] }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() - (6 - index))
    return { date, count: 0, total: 0 }
  })
  orders.forEach((order) => {
    const seconds = dateNumber(order.createdAt)
    if (!seconds) return
    const date = new Date(seconds * 1000)
    date.setHours(0, 0, 0, 0)
    const day = days.find((item) => item.date.getTime() === date.getTime())
    if (day) {
      day.count += 1
      day.total += typeof order.total === 'number' ? order.total : 0
    }
  })
  const maxCount = Math.max(1, ...days.map((day) => day.count))
  const maxTotal = Math.max(1, ...days.map((day) => day.total))
  return (
    <>
      <div className="mb-2 flex gap-4 font-body text-[10px] text-charcoal-900/55"><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-chili-500" />Orders</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-gold-400" />Sales value</span></div>
      <div className="flex h-40 items-end gap-2 border-b border-charcoal-900/10 pb-1">
        {days.map((day) => (
          <div key={day.date.toISOString()} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="font-mono text-[10px] text-charcoal-900/55">{day.count}</span>
            <div className="flex h-[80%] w-full max-w-12 items-end justify-center gap-1">
              <div title={`${day.count} orders`} className="w-2/5 rounded-t-md bg-chili-500" style={{ height: `${Math.max(4, day.count / maxCount * 100)}%` }} />
              <div title={`Sales ${price(day.total)}`} className="w-2/5 rounded-t-md bg-gold-400" style={{ height: `${Math.max(4, day.total / maxTotal * 100)}%` }} />
            </div>
            <span className="font-body text-[10px] text-charcoal-900/50">{day.date.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
          </div>
        ))}
      </div>
    </>
  )
}

function RatingChart({ reviews }: { reviews: Row[] }) {
  const counts = [1, 2, 3, 4, 5].map((rating) => reviews.filter((review) => Number(review.rating) === rating).length)
  const maximum = Math.max(1, ...counts)
  return (
    <div className="space-y-2">
      {counts.map((count, index) => {
        const rating = index + 1
        return (
          <div key={rating} className="flex items-center gap-3">
            <span className="w-8 font-mono text-xs text-charcoal-900/60">{rating} ★</span>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-cream-100">
              <div className="h-full rounded-full bg-gold-400" style={{ width: `${count / maximum * 100}%` }} />
            </div>
            <span className="w-7 text-right font-mono text-[11px] text-charcoal-900/55">{count}</span>
          </div>
        )
      })}
    </div>
  )
}
