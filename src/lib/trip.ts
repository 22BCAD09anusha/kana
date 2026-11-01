import { haversineKm } from './distance'

// Everything about "how long will this delivery take / cost / where is the
// scooter" lives here so orderService, DeliveryOrders and the customer's
// tracking panel all use the same numbers.

export interface LatLng {
  lat: number
  lng: number
}

// to_kitchen: partner is still heading to pick the food up
// to_customer: food picked up, heading to the customer
// arrived: at the customer's door (OTP handoff is still what completes the order)
export type DeliveryPhase = 'to_kitchen' | 'to_customer' | 'arrived'

// Straight-line km understates real road distance; ~1.35 is a decent factor
// for Bengaluru. 25 km/h is an average scooter speed incl. signals/traffic.
export const ROAD_FACTOR = 1.35
export const AVERAGE_SPEED_KMH = 25
export const KITCHEN_HANDOVER_MIN = 3

export function minutesForRoadKm(roadKm: number): number {
  return Math.max(1, Math.round((roadKm / AVERAGE_SPEED_KMH) * 60))
}

export function roadKmBetween(a: LatLng, b: LatLng): number {
  return haversineKm(a.lat, a.lng, b.lat, b.lng) * ROAD_FACTOR
}

// Minutes until the food reaches the customer.
//  - before pickup: partner → kitchen, handover, kitchen → customer
//  - after pickup:  partner → customer
export function tripEtaMinutes(args: {
  partner: LatLng | null
  kitchen: LatLng | null
  customer: LatLng | null
  phase?: DeliveryPhase | null
}): number | null {
  const { partner, kitchen, customer, phase } = args
  if (!customer) return null
  if (phase === 'arrived') return 0
  if (phase === 'to_customer' || !kitchen) {
    const from = partner ?? kitchen
    return from ? minutesForRoadKm(roadKmBetween(from, customer)) : null
  }
  const pickupKm = partner ? roadKmBetween(partner, kitchen) : 0
  const dropKm = roadKmBetween(kitchen, customer)
  return minutesForRoadKm(pickupKm + dropKm) + KITCHEN_HANDOVER_MIN
}

// Delivery charge for a kitchen → customer trip. PLACEHOLDER numbers — tune:
// ₹25 up to 2 km, then +₹8 per extra km, rounded to ₹5, capped at ₹150.
export function deliveryFeeForKm(roadKm: number): number {
  const BASE = 25
  const FREE_KM = 2
  const PER_KM = 8
  const MAX = 150
  const raw = roadKm <= FREE_KM ? BASE : BASE + (roadKm - FREE_KM) * PER_KM
  return Math.min(MAX, Math.round(raw / 5) * 5)
}

// ── Routing + movement simulation ─────────────────────────────────────────
// Road polyline from OSRM's free public server (same one DeliveryMap uses).
// Falls back to a straight 2-point line so callers never have to handle null.
export async function fetchRoute(from: LatLng, to: LatLng): Promise<LatLng[]> {
  try {
    const r = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
    )
    if (r.ok) {
      const data = await r.json()
      const coords = data?.routes?.[0]?.geometry?.coordinates as [number, number][] | undefined
      if (coords && coords.length > 1) return coords.map(([lng, lat]) => ({ lat, lng }))
    }
  } catch {
    // fall through to straight line
  }
  return [from, to]
}

export interface SimStep {
  point: LatLng
  phase: DeliveryPhase
  etaMinutes: number
}

// Splits `path` into `steps` equally spaced positions. kitchenIdx is the
// index in `path` where the kitchen sits (-1 if the partner already has the
// food), used to flip phase from to_kitchen → to_customer.
export function buildSimulation(path: LatLng[], kitchenIdx: number, steps: number): SimStep[] {
  const cum: number[] = [0]
  for (let i = 1; i < path.length; i++) {
    cum.push(cum[i - 1] + haversineKm(path[i - 1].lat, path[i - 1].lng, path[i].lat, path[i].lng))
  }
  const total = cum[cum.length - 1]
  const kitchenKm = kitchenIdx >= 0 ? cum[kitchenIdx] : -1
  const out: SimStep[] = []
  let seg = 1
  for (let s = 1; s <= steps; s++) {
    const d = (s / steps) * total
    while (seg < cum.length - 1 && cum[seg] < d) seg++
    const span = cum[seg] - cum[seg - 1] || 1e-9
    const t = Math.min(1, Math.max(0, (d - cum[seg - 1]) / span))
    const a = path[seg - 1]
    const b = path[seg]
    const arrived = s === steps
    const beforeKitchen = kitchenIdx >= 0 && d < kitchenKm
    out.push({
      point: { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t },
      phase: arrived ? 'arrived' : beforeKitchen ? 'to_kitchen' : 'to_customer',
      etaMinutes: arrived ? 0 : minutesForRoadKm(total - d) + (beforeKitchen ? KITCHEN_HANDOVER_MIN : 0),
    })
  }
  return out
}
