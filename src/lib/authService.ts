import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  type User,
} from 'firebase/auth'
import {
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage'
import { auth, db, storage } from './firebase'
import type { UserRole, UserProfile } from '../types'

const googleProvider = new GoogleAuthProvider()

// ── In-memory profile cache ───────────────────────────────────────────────────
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

// ── Register ──────────────────────────────────────────────────────────────────
export async function registerUser(
  name: string,
  email: string,
  password: string,
  role: UserRole,
  fssaiFile: File | null,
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
  const profile: UserProfile = {
    uid: user.uid,
    name,
    email,
    role,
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

  profileCache.set(user.uid, profile)
  return profile
}

async function uploadFssaiCertificate(uid: string, file: File): Promise<string> {
  const fileRef = ref(storage, `fssai/${uid}/${Date.now()}_${file.name}`)
  const snap = await uploadBytes(fileRef, file)
  return getDownloadURL(snap.ref)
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

  if (profileCache.has(user.uid)) return profileCache.get(user.uid)!

  const snap = await getDoc(doc(db, 'users', user.uid))
  if (!snap.exists()) {
    const profile: UserProfile = {
      uid: user.uid,
      name: user.displayName ?? 'KANA User',
      email: user.email ?? '',
      role: 'customer',
      fssaiUrl: null,
      fssaiNumber: null,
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
  if (profileCache.has(uid)) return profileCache.get(uid)!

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
    case 'auth/missing-email':
      return 'Please enter your email address.'
    default:
      return 'Something went wrong. Please try again.'
  }
}
