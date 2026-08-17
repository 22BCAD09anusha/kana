import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth'
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage'
import { auth, db, storage } from './firebase'
import type { UserRole, UserProfile } from '../types'

const googleProvider = new GoogleAuthProvider()

// ── In-memory profile cache ───────────────────────────────────────────────────
// Prevents redundant Firestore reads within the same session.
// After register/login we already have the data — cache it so onAuthChange
// returns instantly without a second network round-trip.
const profileCache = new Map<string, UserProfile>()

// ── Register ──────────────────────────────────────────────────────────────────
export async function registerUser(
  name: string,
  email: string,
  password: string,
  role: UserRole,
  fssaiFile: File | null,
): Promise<UserProfile> {
  // 1. Create Firebase Auth user (only blocking call)
  const { user } = await createUserWithEmailAndPassword(auth, email, password)

  // 2. Build profile object locally — no extra network call needed
  const profile: UserProfile = {
    uid: user.uid,
    name,
    email,
    role,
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
  profileCache.set(user.uid, profile)
  return profile
}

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
}

// ── Login ─────────────────────────────────────────────────────────────────────
export async function loginUser(email: string, password: string): Promise<UserProfile | null> {
  const { user } = await signInWithEmailAndPassword(auth, email, password)
  // Fetch + cache so onAuthChange is instant
  return fetchUserProfile(user.uid)
}

// ── Google Sign-In ────────────────────────────────────────────────────────────
export async function loginWithGoogle(): Promise<UserProfile | null> {
  const { user } = await signInWithPopup(auth, googleProvider)

  // Return from cache if already signed in this session
  if (profileCache.has(user.uid)) return profileCache.get(user.uid)!

  const snap = await getDoc(doc(db, 'users', user.uid))
  if (!snap.exists()) {
    // First-time Google sign-in — build profile locally
    const profile: UserProfile = {
      uid: user.uid,
      name: user.displayName ?? 'KANA User',
      email: user.email ?? '',
      role: 'customer',
      fssaiUrl: null,
      fssaiVerified: false,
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
  // Return immediately if already cached (register / login path)
  if (profileCache.has(uid)) return profileCache.get(uid)!

  // Session restore path (page refresh): one Firestore read, then cached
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
    default:
      return 'Something went wrong. Please try again.'
  }
}
