import { useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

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

// Plain CSS dot markers instead of Leaflet's default pin images — the
// default icon needs image files wired up through your bundler (a very
// common Leaflet + Vite/webpack gotcha), and this app doesn't need anything
// fancier than "a coloured dot" here anyway. Colors roughly match the app's
// existing gold/chili/blue palette used elsewhere for kitchen/customer/
// delivery-partner UI (see DeliveryOrders.tsx, OrderHistoryPanel.tsx).
function dotIcon(color: string) {
  return L.divIcon({
    className: '',
    html: `<div style="width:16px;height:16px;border-radius:9999px;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,0.35);background:${color}"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  })
}

const KITCHEN_ICON = dotIcon('#d97706') // gold-600
const CUSTOMER_ICON = dotIcon('#dc2626') // chili-600
const PARTNER_ICON = dotIcon('#2563eb') // blue-600

// react-leaflet only fits the view once, on first mount — this re-fits
// whenever the set of points we actually have changes (e.g. the partner's
// live position arrives after the map first renders with just kitchen +
// customer).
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
  }, [map, JSON.stringify(points)])
  return null
}

export default function DeliveryMap({ kitchen, customer, partner }: DeliveryMapProps) {
  const points = [kitchen, customer, partner].filter((p): p is MapPoint => !!p)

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
        {kitchen && <Marker position={[kitchen.lat, kitchen.lng]} icon={KITCHEN_ICON} />}
        {customer && <Marker position={[customer.lat, customer.lng]} icon={CUSTOMER_ICON} />}
        {partner && <Marker position={[partner.lat, partner.lng]} icon={PARTNER_ICON} />}
        {partner && customer && (
          <Polyline
            positions={[
              [partner.lat, partner.lng],
              [customer.lat, customer.lng],
            ]}
            pathOptions={{ color: '#2563eb', dashArray: '6 6', weight: 3 }}
          />
        )}
        <FitBounds points={points} />
      </MapContainer>
    </div>
  )
}
