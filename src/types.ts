export type UserRole = 'customer' | 'cook' | 'delivery' | 'admin'

export interface RoleOption {
  id: UserRole
  label: string
}

export const ROLE_OPTIONS: RoleOption[] = [
  { id: 'customer', label: 'Customer' },
  { id: 'cook', label: 'Home Cook' },
  { id: 'delivery', label: 'Delivery Partner' },
]

export interface LoginFormState {
  identifier: string
  password: string
  role: UserRole
}

export interface RegisterFormState {
  name: string
  identifier: string
  password: string
  confirmPassword: string
  role: UserRole
  fssaiFile: File | null
  agreedToTerms: boolean
}

export interface UserProfile {
  uid: string
  name: string
  email: string
  role: UserRole
  // Any role: profile photo shown in the header/greeting, and a contact
  // phone number. Null until the person sets one from their profile panel.
  photoUrl: string | null
  phone: string | null
  // Cook-only: the public-facing kitchen name/area customers see instead of
  // the cook's personal name, and a free-text neighborhood used for a rough
  // "near you" match against a customer's saved location. Null for non-cooks.
  kitchenName: string | null
  kitchenLocation: string | null
  // Cook-only: cuisines the cook has tagged their kitchen with, and the
  // typical cost for two people, both set by the cook from their own
  // dashboard. Null/empty until the cook fills in a kitchen profile.
  cuisines: string[]
  budgetForTwo: number | null
  // Cook-only, self-reported for now (see Dashboard.tsx). Once real orders
  // and reviews exist, these should be replaced by an aggregate computed
  // from actual customer reviews rather than a cook-entered number.
  rating: number | null
  reviewCount: number | null
  // Customer-only: their saved delivery location (free-text, reverse-geocoded
  // from the browser's geolocation or entered manually). Null until they add one.
  savedLocation: string | null
  // Customer-only: coordinates behind savedLocation, captured only when the
  // location came from "Use current location" (geolocation). Null when the
  // customer typed their address by hand instead — there's no geocoding
  // step for manual entry, so no coordinates exist to store. Used to
  // compute cook↔customer distance for delivery-vs-self-pickup routing.
  savedLat: number | null
  savedLng: number | null
  // Cook-only: coordinates behind kitchenLocation, set the same
  // geolocation-only way as savedLat/savedLng above. Null until the cook
  // sets their kitchen location via "Use current location".
  kitchenLat: number | null
  kitchenLng: number | null
  // Delivery-partner-only: their own saved location + coordinates, same
  // geolocation-only coordinate rule as savedLocation/kitchenLocation above.
  // Used to work out which delivery partners are "nearby" a kitchen so only
  // they get notified about a new delivery (see notifyNearbyDeliveryPartners
  // in orderService.ts). Null for non-delivery roles, and null until a
  // delivery partner sets it via "Use current location" or manual entry.
  deliveryLocation: string | null
  deliveryLat: number | null
  deliveryLng: number | null
  fssaiUrl: string | null
  fssaiNumber: string | null
  fssaiHolderName: string | null
  fssaiExpiryDate: string | null
  fssaiVerified: boolean
  verificationStatus: 'pending' | 'verified' | 'rejected' | 'upload_failed' | null
  fssaiReviewedBy?: string | null
  fssaiReviewedAt?: unknown
  fssaiReviewNote?: string | null
  accountStatus?: 'active' | 'suspended' | null
  accountStatusReason?: string | null
  accountStatusChangedAt?: unknown
  accountStatusChangedBy?: string | null
  createdAt: unknown // Firestore Timestamp
}