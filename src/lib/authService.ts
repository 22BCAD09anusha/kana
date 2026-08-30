import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
<<<<<<< HEAD
=======
  sendPasswordResetEmail,
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  type User,
} from 'firebase/auth'
import {
  doc,
  setDoc,
  getDoc,
<<<<<<< HEAD
  updateDoc,
=======
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  serverTimestamp,
} from 'firebase/firestore'
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage'
import { auth, db, storage } from './firebase'
import type { UserRole, UserProfile } from '../types'

const googleProvider = new GoogleAuthProvider()

// ── In-memory profile cache ───────────────────────────────────────────────────
<<<<<<< HEAD
// Prevents redundant Firestore reads within the same session.
// After register/login we already have the data — cache it so onAuthChange
// returns instantly without a second network round-trip.
const profileCache = new Map<string, UserProfile>()

=======
const profileCache = new Map<string, UserProfile>()

// ── FSSAI validation ──────────────────────────────────────────────────────────
// This is NOT a real government verification (no free public API exists for
// that). It's a "little bit of authentication": correct number format, a
// real non-empty file of the right type, plus a manual admin-review flag
// (`verificationStatus`) so an admin can eyeball it and mark it verified.
const FSSAI_NUMBER_REGEX = /^\d{14}$/
const MAX_FSSAI_FILE_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_FSSAI_TYPES = ['application/pdf', 'image/jpeg', 'image/png']

export function validateFssaiNumber(value: string): string | null {
  if (!FSSAI_NUMBER_REGEX.test(value.trim())) {
    return 'FSSAI number must be exactly 14 digits.'
  }
  return null
}

export function validateFssaiFile(file: File): string | null {
  if (!ALLOWED_FSSAI_TYPES.includes(file.type)) {
    return 'Certificate must be a PDF, JPG, or PNG file.'
  }
  if (file.size === 0) {
    return 'That file looks empty. Please upload a valid certificate.'
  }
  if (file.size > MAX_FSSAI_FILE_SIZE) {
    return 'Certificate file must be under 5MB.'
  }
  return null
}

function fssaiError(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string }
  err.code = code
  throw err
}

>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
// ── Register ──────────────────────────────────────────────────────────────────
export async function registerUser(
  name: string,
  email: string,
  password: string,
  role: UserRole,
  fssaiFile: File | null,
<<<<<<< HEAD
): Promise<UserProfile> {
  // 1. Create Firebase Auth user (only blocking call)
  const { user } = await createUserWithEmailAndPassword(auth, email, password)

  // 2. Build profile object locally — no extra network call needed
=======
  fssaiNumber?: string,
): Promise<UserProfile> {
  // Validate FSSAI inputs BEFORE creating the auth account, so a bad
  // upload doesn't leave behind a half-registered user.
  if (role === 'cook') {
    if (!fssaiFile) {
      fssaiError('fssai/file-required', 'Please upload your FSSAI certificate.')
    }
    if (!fssaiNumber || !fssaiNumber.trim()) {
      fssaiError('fssai/number-required', 'Please enter your 14-digit FSSAI number.')
    }
    const numberError = validateFssaiNumber(fssaiNumber!)
    if (numberError) fssaiError('fssai/number-invalid', numberError)
    const fileError = validateFssaiFile(fssaiFile!)
    if (fileError) fssaiError('fssai/file-invalid', fileError)
  }

  // 1. Create Firebase Auth user
  const { user } = await createUserWithEmailAndPassword(auth, email, password)

  // 2. Upload the FSSAI certificate BEFORE logout happens (Register.tsx logs
  //    the user out right after this returns — uploading first means we're
  //    still authenticated while Storage rules check who's writing).
  let fssaiUrl: string | null = null
  if (role === 'cook' && fssaiFile) {
    fssaiUrl = await uploadFssaiCertificate(user.uid, fssaiFile)
  }

  // 3. Build + save profile
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  const profile: UserProfile = {
    uid: user.uid,
    name,
    email,
    role,
<<<<<<< HEAD
    fssaiUrl: null,
    fssaiVerified: false,
    createdAt: null,
  }

  // 3. Write to Firestore — fire and forget (don't await)
  setDoc(doc(db, 'users', user.uid), {
    ...profile,
    createdAt: serverTimestamp(),
  }).catch(console.error)

  // 4. Upload FSSAI in the background — don't block login
  if (role === 'cook' && fssaiFile) {
    uploadFssaiBackground(user.uid, fssaiFile)
  }

  // 5. Cache immediately so onAuthChange doesn't make another Firestore fetch
=======
    fssaiUrl,
    fssaiNumber: role === 'cook' ? fssaiNumber!.trim() : null,
    fssaiVerified: false,
    verificationStatus: role === 'cook' ? 'pending' : null,
    createdAt: null,
  }

  await setDoc(doc(db, 'users', user.uid), {
    ...profile,
    createdAt: serverTimestamp(),
  })

>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  profileCache.set(user.uid, profile)
  return profile
}

<<<<<<< HEAD
// Runs entirely in the background after the user is already on the dashboard
async function uploadFssaiBackground(uid: string, file: File) {
  try {
    const fileRef = ref(storage, `fssai/${uid}/${Date.now()}_${file.name}`)
    const snap = await uploadBytes(fileRef, file)
    const fssaiUrl = await getDownloadURL(snap.ref)
    // Update Firestore record with the URL
    await updateDoc(doc(db, 'users', uid), { fssaiUrl })
    // Keep cache consistent
    const cached = profileCache.get(uid)
    if (cached) profileCache.set(uid, { ...cached, fssaiUrl })
  } catch (e) {
    console.error('FSSAI upload failed:', e)
  }
=======
async function uploadFssaiCertificate(uid: string, file: File): Promise<string> {
  const fileRef = ref(storage, `fssai/${uid}/${Date.now()}_${file.name}`)
  const snap = await uploadBytes(fileRef, file)
  return getDownloadURL(snap.ref)
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
}

// ── Login ─────────────────────────────────────────────────────────────────────
export async function loginUser(email: string, password: string): Promise<UserProfile | null> {
  const { user } = await signInWithEmailAndPassword(auth, email, password)
<<<<<<< HEAD
  // Fetch + cache so onAuthChange is instant
  return fetchUserProfile(user.uid)
}

=======
  return fetchUserProfile(user.uid)
}

// ── Forgot password ───────────────────────────────────────────────────────────
export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email)
}

>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
// ── Google Sign-In ────────────────────────────────────────────────────────────
export async function loginWithGoogle(): Promise<UserProfile | null> {
  const { user } = await signInWithPopup(auth, googleProvider)

<<<<<<< HEAD
  // Return from cache if already signed in this session
=======
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  if (profileCache.has(user.uid)) return profileCache.get(user.uid)!

  const snap = await getDoc(doc(db, 'users', user.uid))
  if (!snap.exists()) {
<<<<<<< HEAD
    // First-time Google sign-in — build profile locally
=======
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
    const profile: UserProfile = {
      uid: user.uid,
      name: user.displayName ?? 'KANA User',
      email: user.email ?? '',
      role: 'customer',
      fssaiUrl: null,
<<<<<<< HEAD
      fssaiVerified: false,
=======
      fssaiNumber: null,
      fssaiVerified: false,
      verificationStatus: null,
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
      createdAt: null,
    }
    setDoc(doc(db, 'users', user.uid), {
      ...profile,
      createdAt: serverTimestamp(),
    }).catch(console.error)
    profileCache.set(user.uid, profile)
    return profile
  }

  const profile = snap.data() as UserProfile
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
<<<<<<< HEAD
  // Return immediately if already cached (register / login path)
  if (profileCache.has(uid)) return profileCache.get(uid)!

  // Session restore path (page refresh): one Firestore read, then cached
=======
  if (profileCache.has(uid)) return profileCache.get(uid)!

>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
  const snap = await getDoc(doc(db, 'users', uid))
  if (!snap.exists()) return null
  const profile = snap.data() as UserProfile
  profileCache.set(uid, profile)
  return profile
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
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled.'
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.'
<<<<<<< HEAD
=======
    case 'auth/missing-email':
      return 'Please enter your email address.'
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
    default:
      return 'Something went wrong. Please try again.'
  }
}
