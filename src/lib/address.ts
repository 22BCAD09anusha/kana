// ── Shared delivery-address format ──────────────────────────────────────
// Both LocationPicker.tsx (rough "area, city" locator used for browsing
// kitchens) and OrderingPage.tsx (precise checkout address) read and write
// `profile.savedLocation`. They used to use two different formats — plain
// text vs. JSON — so saving from one place would blow away fields the other
// had collected. Everything now goes through this single shape and these
// helpers so a save from either screen merges into, rather than clobbers,
// whatever was already saved.

export interface AddressDraft {
  houseNo: string
  area: string
  landmark: string
  city: string
  pincode: string
}

export const EMPTY_ADDRESS: AddressDraft = { houseNo: '', area: '', landmark: '', city: '', pincode: '' }

// customer.savedLocation stores this whole struct as JSON so a
// previously-saved address (with pincode etc.) reloads complete next time —
// otherwise the customer would have to re-type the whole form every visit.
// Older accounts may still have a legacy free-text string (e.g. "Jakkur,
// Bangalore") saved from before this shared format existed; for those we
// can't safely split it into house no. / area / city, so it goes into
// "area" as a starting point and the customer fills in the rest once.
export function draftFromSavedLocation(saved: string | null | undefined): AddressDraft {
  if (!saved || !saved.trim()) return EMPTY_ADDRESS
  try {
    const parsed = JSON.parse(saved)
    if (parsed && typeof parsed === 'object' && 'pincode' in parsed) {
      return {
        houseNo: String(parsed.houseNo ?? ''),
        area: String(parsed.area ?? ''),
        landmark: String(parsed.landmark ?? ''),
        city: String(parsed.city ?? ''),
        pincode: String(parsed.pincode ?? ''),
      }
    }
  } catch {
    // Not JSON — legacy plain-text location, fall through below.
  }
  return { ...EMPTY_ADDRESS, area: saved.trim() }
}

export function isAddressComplete(a: AddressDraft): boolean {
  return !!(a.houseNo.trim() && a.area.trim() && a.city.trim() && a.pincode.trim())
}

export function formatAddress(a: AddressDraft): string {
  return [a.houseNo, a.area, a.landmark, `${a.city} ${a.pincode}`.trim()]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(', ')
}

// A short label for places that just want to *show* the saved location
// (e.g. the LocationPicker pill) rather than the full checkout-formatted
// string — falls back gracefully for legacy/incomplete addresses that only
// have an area/city.
export function shortAddressLabel(a: AddressDraft): string {
  const parts = [a.area, a.city].map((s) => s.trim()).filter(Boolean)
  if (parts.length > 0) return parts.join(', ')
  return formatAddress(a) || 'Add a delivery address'
}

export function serializeAddress(a: AddressDraft): string {
  return JSON.stringify(a)
}

// LocationPicker only ever collects a rough "area, city" string (typed
// manually, or produced by reverse-geocoding), never house no./landmark/
// pincode. This merges that free text into whatever structured address is
// already saved — preserving house no./landmark/pincode that OrderingPage
// collected — instead of overwriting the whole record and losing them.
// "Area, City" splits on the first comma; a bare string with no comma is
// treated as just the area.
export function mergeFreeTextIntoDraft(existing: AddressDraft, freeText: string): AddressDraft {
  const parts = freeText.split(',').map((s) => s.trim()).filter(Boolean)
  // Anything longer than "area, city" isn't the rough locator this function
  // is meant for — most likely a full reverse-geocoded street address that
  // already bakes in a house number and pincode. Splitting that on commas
  // and dumping the leftover into `city` used to duplicate content this
  // draft may already hold in houseNo/landmark/pincode (see the checkout
  // address showing "1175, 1175, ... 560077 560077"). Safer to leave the
  // existing structured address untouched than guess wrong and corrupt it.
  if (parts.length === 0 || parts.length > 2) return existing
  const [area, city] = parts
  return {
    ...existing,
    area: area || existing.area,
    city: city || existing.city,
  }
}
