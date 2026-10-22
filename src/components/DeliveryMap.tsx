import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { haversineKm } from '../lib/distance'

// Requires: npm install leaflet react-leaflet
// (and, for TypeScript: npm install -D @types/leaflet)

export interface MapPoint {
  lat: number
  lng: number
}

interface DeliveryMapProps {
  kitchen: MapPoint | null
  customer: MapPoint | null
  partner: MapPoint | null
}

// Emoji pins in a white circle (still divIcon, so no Leaflet image-file
// gotchas with Vite). Ring colors match the old dots: gold = kitchen,
// chili = customer, blue = delivery partner.
function emojiIcon(emoji: string, ring: string, size = 34) {
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:white;border:2px solid ${ring};box-shadow:0 2px 6px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;font-size:${Math.round(size * 0.55)}px;line-height:1">${emoji}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

const KITCHEN_ICON = emojiIcon('🍳', '#d97706') // gold-600
const CUSTOMER_ICON = emojiIcon('🏠', '#dc2626') // chili-600
const PARTNER_ICON = emojiIcon('🛵', '#2563eb', 38) // blue-600

// The partner's position arrives every few seconds (simulation) or ~15 s
// (real GPS), so instead of jumping the scooter glides to each new spot over
// roughly the time since the previous update, clamped to this range.
const MIN_GLIDE_MS = 1500
const MAX_GLIDE_MS = 15000

function MovingMarker({ position, icon }: { position: MapPoint; icon: L.DivIcon }) {
  const markerRef = useRef<L.Marker>(null)
  const startPos = useRef(position).current // Marker's own prop never changes; we move it by hand
  const shown = useRef<MapPoint>(position)
  const lastUpdateAt = useRef(performance.now())

  useEffect(() => {
    const from = { ...shown.current }
    const startedAt = performance.now()
    const glideMs = Math.min(MAX_GLIDE_MS, Math.max(MIN_GLIDE_MS, startedAt - lastUpdateAt.current))
    lastUpdateAt.current = startedAt
    let raf = 0
    const step = (now: number) => {
      const t = Math.min((now - startedAt) / glideMs, 1)
      const lat = from.lat + (position.lat - from.lat) * t
      const lng = from.lng + (position.lng - from.lng) * t
      shown.current = { lat, lng }
      markerRef.current?.setLatLng([lat, lng])
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [position.lat, position.lng])

  return <Marker ref={markerRef} position={[startPos.lat, startPos.lng]} icon={icon} zIndexOffset={1000} />
}

// Real road route from OSRM's free public server (no key, no card — same
// "no card on file" approach as Nominatim in LocationPicker.tsx). Returns
// null on any failure so the caller can fall back to the old straight
// dashed line. Only re-fetches when the start point has moved more than
// ~100 m, so the partner's 15-second updates don't spam the server.
function useRoadRoute(from: MapPoint | null, to: MapPoint | null) {
  const [route, setRoute] = useState<[number, number][] | null>(null)
  const lastFetch = useRef<{ from: MapPoint; to: MapPoint } | null>(null)
  const requestId = useRef(0)

  useEffect(() => {
    if (!from || !to) {
      lastFetch.current = null
      setRoute(null)
      return
    }
    const last = lastFetch.current
    if (
      last &&
      last.to.lat === to.lat &&
      last.to.lng === to.lng &&
      haversineKm(last.from.lat, last.from.lng, from.lat, from.lng) < 0.1
    ) {
      return
    }
    lastFetch.current = { from, to }
    const myId = ++requestId.current
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (myId !== requestId.current) return // a newer request replaced this one
        const coords = data?.routes?.[0]?.geometry?.coordinates as [number, number][] | undefined
        // OSRM returns [lng, lat]; Leaflet wants [lat, lng]
        setRoute(coords ? coords.map(([lng, lat]) => [lat, lng] as [number, number]) : null)
      })
      .catch(() => {
        if (myId === requestId.current) setRoute(null)
      })
  }, [from?.lat, from?.lng, to?.lat, to?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  return route
}

// Fits the view when the map first renders, and again only when a *new*
// point appears (e.g. the partner shares their first position) or the
// kitchen/customer change. It deliberately does NOT refit on every partner
// move, so the customer can pan/zoom without the map snapping back every
// 15 seconds.
function FitBounds({ points }: { points: MapPoint[] }) {
  const map = useMap()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (points.length === 0) return
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], 14)
      return
    }
    map.fitBounds(
      points.map((p) => [p.lat, p.lng] as [number, number]),
      { padding: [30, 30] },
    )
  }, [map, points.length])
  return null
}

export default function DeliveryMap({ kitchen, customer, partner }: DeliveryMapProps) {
  const points = [kitchen, customer, partner].filter((p): p is MapPoint => !!p)

  // Route starts from the partner once they're live, otherwise from the
  // kitchen, and always ends at the customer's door.
  const road = useRoadRoute(partner ?? kitchen, customer)

  if (points.length === 0) {
    return (
      <div className="flex h-40 w-full items-center justify-center rounded-xl bg-charcoal-900/5 font-body text-[12px] text-charcoal-900/40">
        Map unavailable — location not set yet
      </div>
    )
  }

  return (
    <div className="h-48 w-full overflow-hidden rounded-xl">
      <MapContainer
        center={[points[0].lat, points[0].lng]}
        zoom={14}
        scrollWheelZoom={false}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {road ? (
          <Polyline positions={road} pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.85 }} />
        ) : (
          partner &&
          customer && (
            <Polyline
              positions={[
                [partner.lat, partner.lng],
                [customer.lat, customer.lng],
              ]}
              pathOptions={{ color: '#2563eb', dashArray: '6 6', weight: 3 }}
            />
          )
        )}
        {kitchen && <Marker position={[kitchen.lat, kitchen.lng]} icon={KITCHEN_ICON} />}
        {customer && <Marker position={[customer.lat, customer.lng]} icon={CUSTOMER_ICON} />}
        {partner && <MovingMarker position={partner} icon={PARTNER_ICON} />}
        <FitBounds points={points} />
      </MapContainer>
    </div>
  )
}
