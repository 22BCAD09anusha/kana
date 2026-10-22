import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  deleteUser,
  type User,
} from 'firebase/auth'
import {
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import type { UserRole, UserProfile } from '../types'

const googleProvider = new GoogleAuthProvider()

// ── In-memory profile cache ───────────────────────────────────────────────────
const profileCache = new Map<string, UserProfile>()

function normalizeFssaiReview(profile: UserProfile): UserProfile {
  // Earlier versions treated a 14-digit format match as verification. Do not
  // keep showing that legacy client-side check as an admin approval.
  if (profile.fssaiVerified && !profile.fssaiReviewedBy) {
    return { ...profile, fssaiVerified: false, verificationStatus: 'pending' }
  }
  return profile
}

// ── FSSAI validation ──────────────────────────────────────────────────────────
// This is NOT a real government verification (no free public API exists for
// that). The number check is deliberately lightweight: a correctly formatted
// 14-digit license number is enough to mark a cook as verified, simulated
// with a short spinner-then-tick in the UI — no holder-name match, no expiry
// date, no manual admin review. The certificate photo/PDF is a separate,
// optional attachment stored in Firebase Storage; it doesn't gate the
// verified badge, it's just proof a customer (or admin) can look at.
const FSSAI_NUMBER_REGEX = /^\d{14}$/
const MAX_FSSAI_FILE_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_FSSAI_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

// ── Cloudinary config ──────────────────────────────────────────────────────
// Free tier, unsigned upload preset — no backend/signing needed, no card on
// file. Swapped in place of Firebase Storage, which requires the paid Blaze
// plan just to provision a bucket.
const CLOUDINARY_CLOUD_NAME = 'zehigxx4'
const CLOUDINARY_UPLOAD_PRESET = 'abcdefg'
// PDFs must go through the /raw/upload endpoint; images (including the
// compressed-to-jpeg output below) go through /image/upload.
const CLOUDINARY_UPLOAD_URL = (resourceType: 'image' | 'raw') =>
  `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`

export function validateFssaiNumber(value: string): string | null {
  if (!FSSAI_NUMBER_REGEX.test(value.trim())) {
    return 'FSSAI number must be exactly 14 digits.'
  }
  return null
}

export function validateFssaiFile(file: File): string | null {
  if (file.size === 0) {
    return 'That file looks empty. Please choose a real file.'
  }
  if (file.size > MAX_FSSAI_FILE_SIZE) {
    return 'File must be under 5MB.'
  }
  if (!ALLOWED_FSSAI_FILE_TYPES.includes(file.type)) {
    return 'Please upload a JPG, PNG, WEBP, or PDF file.'
  }
  return null
}

// ── Profile photo / phone number (any role) ───────────────────────────────
const MAX_PROFILE_PHOTO_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_PROFILE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
// Indian mobile numbers: 10 digits, optionally with a +91/91/0 prefix.
const PHONE_REGEX = /^(?:\+?91|0)?[6-9]\d{9}$/

export function validateProfilePhoto(file: File): string | null {
  if (file.size === 0) return 'That file looks empty. Please choose a real file.'
  if (file.size > MAX_PROFILE_PHOTO_SIZE) return 'Image must be under 5MB.'
  if (!ALLOWED_PROFILE_PHOTO_TYPES.includes(file.type)) return 'Please upload a JPG, PNG, or WEBP image.'
  return null
}

export function validatePhoneNumber(phone: string): string | null {
  const trimmed = phone.trim()
  if (trimmed.length === 0) return 'Please enter a phone number.'
  if (!PHONE_REGEX.test(trimmed.replace(/[\s-]/g, ''))) {
    return 'Enter a valid 10-digit Indian mobile number.'
  }
  return null
}

// Phone camera photos are routinely 3-5MB, which is the real reason uploads
// feel slow — it's not the code path, it's the bytes going over the network.
// Downscale + re-encode images client-side before uploading; PDFs pass
// through untouched (compressing them well needs a heavier library).
async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file
  try {
    const bitmap = await createImageBitmap(file)
    const maxDim = 1600
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
    const targetWidth = Math.round(bitmap.width * scale)
    const targetHeight = Math.round(bitmap.height * scale)

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight)

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
    if (!blob || blob.size >= file.size) return file // only use it if it's actually smaller

    return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })
  } catch {
    return file // compression is a nice-to-have, never block the upload on it
  }
}

async function uploadFssaiFile(uid: string, file: File): Promise<string> {
  const uploadable = await compressImageIfNeeded(file)
  const resourceType: 'image' | 'raw' = uploadable.type.startsWith('image/') ? 'image' : 'raw'

  const formData = new FormData()
  formData.append('file', uploadable)
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET)
  // Namespaces certificates by user, mirroring the old Storage path layout.
  formData.append('folder', `fssai-certificates/${uid}`)

  const response = await fetch(CLOUDINARY_UPLOAD_URL(resourceType), {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new Error(`Cloudinary upload failed (${response.status}): ${body}`)
  }

  const data = await response.json()
  return data.secure_url as string
}

function fssaiError(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string }
  err.code = code
  throw err
}

// ── Register ──────────────────────────────────────────────────────────────────
// Cooks must submit their license number and certificate. The backend disables
// their Auth account until an administrator approves those documents.
export async function registerUser(
  name: string,
  email: string,
  password: string,
  role: UserRole,
  fssaiNumber?: string,
  fssaiFile?: File | null,
  kitchenName?: string,
  kitchenLocation?: string,
): Promise<UserProfile> {
  const hasFssaiNumber = role === 'cook' && !!fssaiNumber && fssaiNumber.trim().length > 0
  if (role === 'cook' && !hasFssaiNumber) {
    fssaiError('fssai/number-required', 'Cooks must submit their FSSAI license number.')
  }
  if (role === 'cook' && !fssaiFile) {
    fssaiError('fssai/file-required', 'Cooks must upload their FSSAI certificate before applying.')
  }
  if (hasFssaiNumber) {
    const numberError = validateFssaiNumber(fssaiNumber!)
    if (numberError) fssaiError('fssai/number-invalid', numberError)
  }
  if (fssaiFile) {
    const fileError = validateFssaiFile(fssaiFile)
    if (fileError) fssaiError('fssai/file-invalid', fileError)
  }

  // 1. Create Firebase Auth user
  const { user } = await createUserWithEmailAndPassword(auth, email, password)

  let profileSaved = false
  try {
  const fssaiUrl = fssaiFile ? await uploadFssaiFile(user.uid, fssaiFile) : null
  const profile: UserProfile = {
    uid: user.uid,
    name,
    email,
    role,
    photoUrl: null,
    phone: null,
    kitchenName: role === 'cook' ? (kitchenName?.trim() || null) : null,
    kitchenLocation: role === 'cook' ? (kitchenLocation?.trim() || null) : null,
    kitchenLat: null,
    kitchenLng: null,
    cuisines: [],
    budgetForTwo: null,
    rating: null,
    reviewCount: null,
    savedLocation: null,
    savedLat: null,
    savedLng: null,
    deliveryLocation: null,
    deliveryLat: null,
    deliveryLng: null,
    fssaiUrl,
    fssaiNumber: hasFssaiNumber ? fssaiNumber!.trim() : null,
    fssaiHolderName: null,
    fssaiExpiryDate: null,
    fssaiVerified: false,
    verificationStatus: role === 'cook' ? 'pending' : null,
    fssaiReviewedBy: null,
    fssaiReviewedAt: null,
    fssaiReviewNote: null,
    createdAt: null,
  }

  await setDoc(doc(db, 'users', user.uid), {
    ...profile,
    createdAt: serverTimestamp(),
  })
  profileSaved = true

  if (role === 'cook') {
    const token = await user.getIdToken()
    const response = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/cooks/submit-for-review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const result = await response.json().catch(() => ({})) as { message?: string }
    if (!response.ok) {
      throw new Error(result.message ?? 'Your application could not be submitted. Please contact KANA support.')
    }
  }

  profileCache.set(user.uid, profile)
  return profile
  } catch (error) {
    profileCache.delete(user.uid)
    await signOut(auth)
    if (!profileSaved) {
      try {
        await deleteUser(user)
      } catch (cleanupError) {
        console.error('Could not clean up incomplete registration:', cleanupError)
      }
    }
    throw error
  }
}

// ── Submit FSSAI number for admin review ──────────────────────────────────────
export async function verifyFssaiNumber(
  uid: string,
  fssaiNumber: string,
): Promise<UserProfile> {
  const numberError = validateFssaiNumber(fssaiNumber)
  if (numberError) fssaiError('fssai/number-invalid', numberError)

  const updates = {
    fssaiNumber: fssaiNumber.trim(),
    fssaiVerified: false,
    verificationStatus: 'pending' as const,
    fssaiReviewedBy: null,
    fssaiReviewedAt: null,
    fssaiReviewNote: null,
  }
  await updateDoc(doc(db, 'users', uid), updates)

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, ...updates } : ({ uid, ...updates } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

// ── Add / replace FSSAI certificate file from the dashboard ───────────────────
// Uploading a new certificate queues the cook's documents for admin review.
export async function uploadFssaiCertificate(uid: string, file: File): Promise<UserProfile> {
  const fileError = validateFssaiFile(file)
  if (fileError) fssaiError('fssai/file-invalid', fileError)

  const fssaiUrl = await uploadFssaiFile(uid, file)
  const updates = {
    fssaiUrl,
    fssaiVerified: false,
    verificationStatus: 'pending' as const,
    fssaiReviewedBy: null,
    fssaiReviewedAt: null,
    fssaiReviewNote: null,
  }
  await updateDoc(doc(db, 'users', uid), updates)

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, ...updates } : ({ uid, ...updates } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

export async function resubmitCookApplication(
  uid: string,
  fssaiNumber: string,
  file: File,
): Promise<UserProfile> {
  const numberError = validateFssaiNumber(fssaiNumber)
  if (numberError) fssaiError('fssai/number-invalid', numberError)
  const fileError = validateFssaiFile(file)
  if (fileError) fssaiError('fssai/file-invalid', fileError)

  const user = auth.currentUser
  if (!user || user.uid !== uid) throw new Error('Sign in to resubmit your cook application.')
  const fssaiUrl = await uploadFssaiFile(uid, file)
  const updates = {
    fssaiNumber: fssaiNumber.trim(),
    fssaiUrl,
    fssaiVerified: false,
    verificationStatus: 'pending' as const,
    fssaiReviewedBy: null,
    fssaiReviewedAt: null,
    fssaiReviewNote: null,
  }
  await updateDoc(doc(db, 'users', uid), updates)

  const token = await user.getIdToken()
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/cooks/submit-for-review`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
  const result = await response.json().catch(() => ({})) as { message?: string }
  if (!response.ok) {
    throw new Error(result.message ?? 'Your documents were updated, but the application could not be resubmitted.')
  }

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, ...updates } : ({ uid, ...updates } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

// ── Fetch all cooks (for the customer-facing kitchen listing) ─────────────────
// Real cook accounts only — customers browsing kitchens need to see actual
// registered cooks and their real fssaiVerified status, not mock data.
export async function fetchCooks(): Promise<UserProfile[]> {
  const q = query(collection(db, 'users'), where('role', '==', 'cook'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => normalizeFssaiReview(d.data() as UserProfile))
}

// ── Save / edit customer's location ───────────────────────────────────────────
// Called both right after the browser's geolocation grant (reverse-geocoded
// to a readable string by the caller) and later from a profile "edit
// location" action — same function either way. coords is only passed when
// the location came from geolocation; a manually-typed address has no
// coordinates to geocode, so savedLat/savedLng are left untouched in that
// case (updateDoc only touches the fields you give it, so an existing
// GPS-captured coordinate pair survives a later manual text edit).
export async function updateCustomerLocation(
  uid: string,
  location: string,
  coords?: { lat: number; lng: number },
): Promise<UserProfile> {
  const trimmed = location.trim()
  const updates: Record<string, unknown> = { savedLocation: trimmed || null }
  if (coords) {
    updates.savedLat = coords.lat
    updates.savedLng = coords.lng
  }
  await updateDoc(doc(db, 'users', uid), updates)

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, ...updates } : ({ uid, ...updates } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

// ── Save / edit cook's kitchen location ───────────────────────────────────────
// Cook-side counterpart to updateCustomerLocation above — same
// geolocation-only coordinate rule applies. This is what makes real
// distance-based delivery/self-pickup routing possible; without it, an
// order's distanceKm just stays null and it falls back to the normal
// delivery flow (see ensureOrderFulfillmentMode in orderService.ts).
export async function updateKitchenLocation(
  uid: string,
  location: string,
  coords?: { lat: number; lng: number },
): Promise<UserProfile> {
  const trimmed = location.trim()
  const updates: Record<string, unknown> = { kitchenLocation: trimmed || null }
  if (coords) {
    updates.kitchenLat = coords.lat
    updates.kitchenLng = coords.lng
  }
  await updateDoc(doc(db, 'users', uid), updates)

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, ...updates } : ({ uid, ...updates } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

// ── Fetch all delivery partners (for nearby-offer matching) ───────────────────
// Mirrors fetchCooks above. No "available/online" flag exists yet — every
// registered delivery partner with a saved location is a candidate; distance
// filtering happens in notifyNearbyDeliveryPartners (orderService.ts).
export async function fetchDeliveryPartners(): Promise<UserProfile[]> {
  const q = query(collection(db, 'users'), where('role', '==', 'delivery'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => d.data() as UserProfile)
}

// ── Save / edit delivery partner's own location ────────────────────────────────
// Same geolocation-only coordinate rule as updateCustomerLocation/
// updateKitchenLocation above. This is what lets a new delivery order only
// notify partners actually near the kitchen — without it, a partner never
// shows up as "nearby" and gets no delivery offers.
export async function updateDeliveryLocation(
  uid: string,
  location: string,
  coords?: { lat: number; lng: number },
): Promise<UserProfile> {
  const trimmed = location.trim()
  const updates: Record<string, unknown> = { deliveryLocation: trimmed || null }
  if (coords) {
    updates.deliveryLat = coords.lat
    updates.deliveryLng = coords.lng
  }
  await updateDoc(doc(db, 'users', uid), updates)

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, ...updates } : ({ uid, ...updates } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

// ── Save / edit cook's kitchen profile (cuisines, budget for two, rating) ─────
// Called from the cook's own dashboard. Rating/reviewCount are cook-entered
// for now — see the note on UserProfile in types.ts — so this does no more
// validation than "is it a sane number"; it does not attempt to verify a
// cook isn't just typing in a flattering number.
export async function updateKitchenProfile(
  uid: string,
  data: {
    cuisines: string[]
    budgetForTwo: number | null
    rating: number | null
    reviewCount: number | null
  },
): Promise<UserProfile> {
  if (data.budgetForTwo !== null && (Number.isNaN(data.budgetForTwo) || data.budgetForTwo <= 0)) {
    throw new Error('Enter a valid budget for two.')
  }
  if (data.rating !== null && (Number.isNaN(data.rating) || data.rating < 0 || data.rating > 5)) {
    throw new Error('Rating should be between 0 and 5.')
  }
  if (data.reviewCount !== null && (Number.isNaN(data.reviewCount) || data.reviewCount < 0)) {
    throw new Error('Enter a valid review count.')
  }

  const updates = {
    cuisines: data.cuisines,
    budgetForTwo: data.budgetForTwo,
    rating: data.rating,
    reviewCount: data.reviewCount,
  }
  await updateDoc(doc(db, 'users', uid), updates)

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, ...updates } : ({ uid, ...updates } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

// ── Update profile photo (any role) ───────────────────────────────────────
// Reuses the same compress-then-Cloudinary-upload approach as FSSAI/dish
// images — downscale client-side, upload unsigned, store the secure URL.
export async function updateProfilePhoto(uid: string, file: File): Promise<UserProfile> {
  const fileError = validateProfilePhoto(file)
  if (fileError) throw new Error(fileError)

  const uploadable = await compressImageIfNeeded(file)
  const formData = new FormData()
  formData.append('file', uploadable)
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET)
  formData.append('folder', `profile-photos/${uid}`)

  const response = await fetch(CLOUDINARY_UPLOAD_URL('image'), { method: 'POST', body: formData })
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new Error(`Photo upload failed (${response.status}): ${body}`)
  }
  const data = await response.json()
  const photoUrl = data.secure_url as string

  await updateDoc(doc(db, 'users', uid), { photoUrl })

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, photoUrl } : ({ uid, photoUrl } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

// ── Update basic profile details: name + phone (any role) ────────────────
export async function updateProfileDetails(
  uid: string,
  data: { name?: string; phone?: string | null },
): Promise<UserProfile> {
  const updates: Record<string, unknown> = {}

  if (data.name !== undefined) {
    const trimmed = data.name.trim()
    if (trimmed.length === 0) throw new Error('Name cannot be empty.')
    updates.name = trimmed
  }

  if (data.phone !== undefined) {
    if (data.phone === null || data.phone.trim() === '') {
      updates.phone = null
    } else {
      const phoneError = validatePhoneNumber(data.phone)
      if (phoneError) throw new Error(phoneError)
      updates.phone = data.phone.trim()
    }
  }

  await updateDoc(doc(db, 'users', uid), updates)

  const cached = profileCache.get(uid)
  const updatedProfile = cached ? { ...cached, ...updates } : ({ uid, ...updates } as UserProfile)
  profileCache.set(uid, updatedProfile)
  return updatedProfile
}

// ── Login ─────────────────────────────────────────────────────────────────────
export async function loginUser(email: string, password: string): Promise<UserProfile | null> {
  const { user } = await signInWithEmailAndPassword(auth, email, password)
  return fetchUserProfile(user.uid)
}

// ── Forgot password ───────────────────────────────────────────────────────────
export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email)
}

// ── Google Sign-In ────────────────────────────────────────────────────────────
export async function loginWithGoogle(): Promise<UserProfile | null> {
  const { user } = await signInWithPopup(auth, googleProvider)

  if (profileCache.has(user.uid)) {
    return profileCache.get(user.uid)!
  }

  const snap = await getDoc(doc(db, 'users', user.uid))
  if (!snap.exists()) {
    const profile: UserProfile = {
      uid: user.uid,
      name: user.displayName ?? 'KANA User',
      email: user.email ?? '',
      role: 'customer',
      // Google actually provides this — use it instead of leaving it blank.
      photoUrl: user.photoURL ?? null,
      phone: user.phoneNumber ?? null,
      kitchenName: null,
      kitchenLocation: null,
      kitchenLat: null,
      kitchenLng: null,
      cuisines: [],
      budgetForTwo: null,
      rating: null,
      reviewCount: null,
      savedLocation: null,
      savedLat: null,
      savedLng: null,
      deliveryLocation: null,
      deliveryLat: null,
      deliveryLng: null,
      fssaiUrl: null,
      fssaiNumber: null,
      fssaiHolderName: null,
      fssaiExpiryDate: null,
      fssaiVerified: false,
      verificationStatus: null,
      createdAt: null,
    }
    setDoc(doc(db, 'users', user.uid), {
      ...profile,
      createdAt: serverTimestamp(),
    }).catch(console.error)
    profileCache.set(user.uid, profile)
    return profile
  }

  const profile = normalizeFssaiReview(snap.data() as UserProfile)
  profileCache.set(user.uid, profile)
  return profile
}

// ── Logout ────────────────────────────────────────────────────────────────────
export function logoutUser(): Promise<void> {
  profileCache.clear()
  return signOut(auth)
}

// ── Fetch profile (cache-first) ───────────────────────────────────────────────
export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  if (profileCache.has(uid)) return profileCache.get(uid)!

  const snap = await getDoc(doc(db, 'users', uid))
  if (!snap.exists()) return null
  const profile = normalizeFssaiReview(snap.data() as UserProfile)
  profileCache.set(uid, profile)
  return profile
}

export function subscribeToUserProfile(
  uid: string,
  callback: (profile: UserProfile | null) => void,
): () => void {
  return onSnapshot(doc(db, 'users', uid), (snapshot) => {
    if (!snapshot.exists()) {
      profileCache.delete(uid)
      callback(null)
      return
    }
    const profile = normalizeFssaiReview(snapshot.data() as UserProfile)
    profileCache.set(uid, profile)
    callback(profile)
  }, (error) => {
    console.error('Could not listen for account status changes:', error)
  })
}

// ── Auth state listener ───────────────────────────────────────────────────────
export function onAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback)
}

// ── Firebase error → human readable ──────────────────────────────────────────
export function firebaseErrorMessage(code: string): string {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'This email is already registered. Try logging in.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.'
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Please try again later.'
    case 'auth/user-disabled':
      return 'Sign-in is disabled for this account. Ask a KANA Admin to refresh the user list to restore status access.'
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled.'
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.'
    case 'auth/missing-email':
      return 'Please enter your email address.'
    default:
      return 'Something went wrong. Please try again.'
  }
}