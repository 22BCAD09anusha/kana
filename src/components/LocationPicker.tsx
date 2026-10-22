import { useState } from 'react'
import { MapPin, LocateFixed, Loader2, Pencil, AlertCircle } from 'lucide-react'
import { updateCustomerLocation } from '../lib/authService'
import { draftFromSavedLocation, mergeFreeTextIntoDraft, serializeAddress, shortAddressLabel } from '../lib/address'
import type { UserProfile } from '../types'

// ── Reverse geocoding ─────────────────────────────────────────────────────
// OpenStreetMap's Nominatim is free and needs no API key, which fits this
// project's "no card on file" approach to third-party services (mirrors the
// Cloudinary choice in authService/dishService). Good enough for a readable
// "Indiranagar, Bengaluru"-style label — not meant for precise routing.
// Forward geocoding — the reverse of reverseGeocode below: turns typed
// address text into coordinates, using the same free Nominatim service.
// This is what lets a manually-typed address (customer OR cook) still
// produce real, distinct coordinates for distance-based routing, instead
// of only working when someone taps "Use current location". Returns null
// (never throws) if the address can't be resolved — callers just fall
// back to leaving lat/lng unset, same as before this existed.
const geocodeCache = new Map<string, { lat: number; lng: number }>()
let lastGeocodeAt = 0

// minRank rejects coarse matches. Nominatim's place_rank is ~16 for a whole
// city, ~20 for a suburb/neighbourhood, 26+ for a road or building. A wrong
// pin is worse than no pin: it silently feeds wrong distances into
// self-pickup-vs-delivery, partner matching and ETAs.
const MIN_PLACE_RANK = 18

async function nominatimSearch(q: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`,
      { headers: { Accept: 'application/json' } },
    )
    if (!res.ok) return null
    const data = await res.json()
    if (!Array.isArray(data) || data.length === 0) return null
    if ((data[0].place_rank ?? 99) < MIN_PLACE_RANK) return null
    const lat = parseFloat(data[0].lat)
    const lng = parseFloat(data[0].lon)
    if (Number.isNaN(lat) || Number.isNaN(lng)) return null
    return { lat, lng }
  } catch {
    return null
  }
}

// A full typed address ("12/3, 4th Cross, Landmark, Nellore 524001") is
// often too specific for the free Nominatim service and returns nothing.
// So this tries the full text first, then progressively simpler versions
// (without the house no., just the last 3 / 2 parts, just the pincode)
// until one resolves. Waits ~1.1 s between tries to respect Nominatim's
// 1-request-per-second rule, and remembers successes so the same address
// is never looked up twice. Returns null (never throws) if nothing works.
export async function geocodeAddress(query: string): Promise<{ lat: number; lng: number } | null> {
  const trimmed = query.trim()
  if (!trimmed) return null
  const cached = geocodeCache.get(trimmed)
  if (cached) return cached

  const parts = trimmed.split(',').map((s) => s.trim()).filter(Boolean)
  const attempts = Array.from(
    new Set(
      [
        trimmed,
        parts.slice(1).join(', '),
        parts.slice(-3).join(', '),
        // No "last 2 parts" / "pincode only" attempts any more: those resolve
        // to a city or postcode centroid, which can be several km off.
      ].filter(Boolean),
    ),
  )

  for (const q of attempts) {
    const wait = 1100 - (Date.now() - lastGeocodeAt)
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastGeocodeAt = Date.now()
    const hit = await nominatimSearch(q)
    if (hit) {
      geocodeCache.set(trimmed, hit)
      return hit
    }
  }
  return null
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
    { headers: { Accept: 'application/json' } },
  )
  if (!res.ok) throw new Error('Could not determine your address.')
  const data = await res.json()
  const addr = (data.address ?? {}) as Record<string, string>
  const area = addr.suburb || addr.neighbourhood || addr.residential || addr.road
  const city = addr.city || addr.town || addr.village || addr.county
  const parts = [area, city].filter(Boolean)
  if (parts.length > 0) return parts.join(', ')
  return (data.display_name as string | undefined)?.split(',').slice(0, 2).join(',').trim() ?? 'Current location'
}

interface LocationPickerProps {
  profile: UserProfile
  onUpdated: (profile: UserProfile) => void
  /** 'bar': compact pill for the dashboard header. 'inline': full-width block for the profile panel. */
  variant?: 'bar' | 'inline'
}

export default function LocationPicker({ profile, onUpdated, variant = 'bar' }: LocationPickerProps) {
  // This only ever collects/shows a rough "area, city" label — see
  // shortAddressLabel — but it reads and writes through the same
  // ../lib/address format OrderingPage's checkout form uses, so saving here
  // never wipes out a house no./landmark/pincode already saved at checkout,
  // and vice versa.
  const displayLabel = shortAddressLabel(draftFromSavedLocation(profile.savedLocation))

  const [editing, setEditing] = useState(!profile.savedLocation)
  const [manualValue, setManualValue] = useState(displayLabel)
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // coords is only passed from useCurrentLocation below — manually typed
  // text has no coordinates behind it, so this doesn't touch
  // savedLat/savedLng in that case (see updateCustomerLocation).
  async function persist(value: string, coords?: { lat: number; lng: number }) {
    const trimmed = value.trim()
    if (!trimmed) {
      setError('Please enter a location.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      // Merge into whatever's already saved rather than overwriting it, so
      // a house no./landmark/pincode collected at checkout survives an
      // "area, city" update made here.
      const existingDraft = draftFromSavedLocation(profile.savedLocation)
      const merged = mergeFreeTextIntoDraft(existingDraft, trimmed)
      // coords is only set when this came from "Use current location" — for
      // a manually typed address, try to geocode it so distance-based
      // routing still has something to work with. Falls back to leaving
      // lat/lng untouched if geocoding doesn't resolve anything.
      const resolvedCoords = coords ?? (await geocodeAddress(trimmed)) ?? undefined
      const updated = await updateCustomerLocation(profile.uid, serializeAddress(merged), resolvedCoords)
      onUpdated(updated)
      setEditing(false)
    } catch {
      setError('Could not save your location. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  function useCurrentLocation() {
    setError(null)
    if (!navigator.geolocation) {
      setError('Location services are not available in this browser. Please enter your address.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const address = await reverseGeocode(pos.coords.latitude, pos.coords.longitude)
          setManualValue(address)
          await persist(address, { lat: pos.coords.latitude, lng: pos.coords.longitude })
        } catch {
          setError('Could not detect your address. Please enter it manually.')
        } finally {
          setLocating(false)
        }
      },
      () => {
        setError('Location permission was denied. Please enter your address manually.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  // ── Compact display pill (not editing) ──────────────────────────────────
  if (!editing) {
    if (variant === 'inline') {
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-charcoal-900/10 bg-white p-4">
          <div className="flex min-w-0 items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-gold-500" />
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-wide text-charcoal-900/40">Delivery location</p>
              <p className="mt-0.5 truncate font-body text-[14px] font-medium text-charcoal-900">
                {displayLabel}
              </p>
            </div>
          </div>
          <button
            onClick={() => setEditing(true)}
            className="flex flex-shrink-0 items-center gap-1 rounded-full border border-charcoal-900/15 px-3 py-1.5 font-body text-[12px] font-semibold text-charcoal-900 transition hover:bg-cream-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
        </div>
      )
    }
    return (
      <button
        onClick={() => setEditing(true)}
        className="flex min-w-0 items-center gap-1.5 rounded-full py-1.5 pr-2 text-left transition hover:opacity-70"
      >
        <MapPin className="h-4 w-4 flex-shrink-0 text-chili-500" />
        <span className="max-w-[220px] truncate font-body text-[14px] font-semibold text-charcoal-900 sm:max-w-xs">
          {displayLabel}
        </span>
        <Pencil className="h-3 w-3 flex-shrink-0 text-charcoal-900/40" />
      </button>
    )
  }

  // ── Editing form (also doubles as the first-time "grant location" prompt) ──
  return (
    <div
      className={
        variant === 'inline'
          ? 'rounded-2xl border border-dashed border-gold-500/40 bg-cream-100 p-4'
          : 'w-full max-w-md rounded-2xl border border-dashed border-gold-500/40 bg-white p-4 shadow-sm'
      }
    >
      <div className="flex items-center gap-2">
        <MapPin className="h-4 w-4 text-gold-500" />
        <p className="font-body text-[13px] font-semibold text-charcoal-900">
          {profile.savedLocation ? 'Update your delivery location' : 'Where should we deliver to?'}
        </p>
      </div>
      <p className="mt-1 font-body text-[12px] text-charcoal-900/50">
        We use this to show you home kitchens nearby.
      </p>

      <button
        onClick={useCurrentLocation}
        disabled={locating || saving}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-charcoal-900 py-2.5 font-body text-[13px] font-semibold text-white transition hover:bg-charcoal-800 disabled:opacity-50"
      >
        {locating ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Getting your location…
          </>
        ) : (
          <>
            <LocateFixed className="h-4 w-4" />
            Use current location
          </>
        )}
      </button>

      <div className="mt-3 flex items-center gap-2">
        <input
          type="text"
          value={manualValue}
          onChange={(e) => setManualValue(e.target.value)}
          placeholder="e.g. Indiranagar, Bengaluru"
          className="min-w-0 flex-1 rounded-lg border border-charcoal-900/15 bg-white px-3 py-2 font-body text-[13px] text-charcoal-900 outline-none focus:border-gold-500/50"
        />
        <button
          onClick={() => persist(manualValue)}
          disabled={saving || locating || manualValue.trim().length === 0}
          className="flex-shrink-0 rounded-lg border border-charcoal-900/15 px-3 py-2 font-body text-[13px] font-semibold text-charcoal-900 transition hover:bg-cream-50 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
        </button>
      </div>

      {profile.savedLocation && (
        <button
          onClick={() => { setEditing(false); setError(null); setManualValue(displayLabel) }}
          className="mt-2 font-body text-[12px] text-charcoal-900/40 hover:text-charcoal-900/70"
        >
          Cancel
        </button>
      )}

      {error && (
        <div className="mt-2 flex items-start gap-1.5">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-chili-500" />
          <p className="font-body text-[12px] text-chili-500">{error}</p>
        </div>
      )}
    </div>
  )
}
