import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore'
import { db } from './firebase'

// ── Cloudinary config ────────────────────────────────────────────────────────
// Same free unsigned-upload setup used for FSSAI certificates in authService.ts.
// If you ever move cloud name/preset to env vars, update both files together.
const CLOUDINARY_CLOUD_NAME = 'zehigxx4'
const CLOUDINARY_UPLOAD_PRESET = 'abcdefg'
const CLOUDINARY_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`

const MAX_DISH_IMAGE_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_DISH_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// ── Types ────────────────────────────────────────────────────────────────────
// If your project keeps shared types in ../types, feel free to move this
// interface there — it's kept local here so this file works standalone.
export interface Dish {
  id: string
  cookId: string
  name: string
  price: number
  description: string | null
  category: string | null
  imageUrl: string | null
  isAvailable: boolean
  createdAt: Timestamp | null
  updatedAt: Timestamp | null
}

export interface DishInput {
  name: string
  price: number
  description?: string
  category?: string
}

export interface CookEarnings {
  totalEarnings: number
  totalOrders: number
  completedOrders: number
  pendingOrders: number
  avgOrderValue: number
}

// ── Validation ───────────────────────────────────────────────────────────────
export function validateDishName(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed.length === 0) return 'Dish name is required.'
  if (trimmed.length > 60) return 'Keep the name under 60 characters.'
  return null
}

export function validateDishPrice(price: number): string | null {
  if (Number.isNaN(price) || price <= 0) return 'Enter a price greater than ₹0.'
  if (price > 50000) return "That price looks too high — double check it."
  return null
}

export function validateDishImage(file: File): string | null {
  if (file.size === 0) return 'That file looks empty. Please choose a real file.'
  if (file.size > MAX_DISH_IMAGE_SIZE) return 'Image must be under 5MB.'
  if (!ALLOWED_DISH_IMAGE_TYPES.includes(file.type)) return 'Please upload a JPG, PNG, or WEBP image.'
  return null
}

// ── Image compression (same approach as FSSAI certificates) ──────────────────
async function compressDishImage(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const maxDim = 1200
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
    const targetWidth = Math.round(bitmap.width * scale)
    const targetHeight = Math.round(bitmap.height * scale)

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight)

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82))
    if (!blob || blob.size >= file.size) return file

    return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })
  } catch {
    return file
  }
}

async function uploadDishImage(cookId: string, file: File): Promise<string> {
  const uploadable = await compressDishImage(file)

  const formData = new FormData()
  formData.append('file', uploadable)
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET)
  formData.append('folder', `dishes/${cookId}`)

  const response = await fetch(CLOUDINARY_UPLOAD_URL, { method: 'POST', body: formData })
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new Error(`Image upload failed (${response.status}): ${body}`)
  }
  const data = await response.json()
  return data.secure_url as string
}

// ── Create ───────────────────────────────────────────────────────────────────
export async function createDish(
  cookId: string,
  input: DishInput,
  imageFile: File,
): Promise<Dish> {
  const nameError = validateDishName(input.name)
  if (nameError) throw new Error(nameError)
  const priceError = validateDishPrice(input.price)
  if (priceError) throw new Error(priceError)
  const imageError = validateDishImage(imageFile)
  if (imageError) throw new Error(imageError)

  const dishRef = doc(collection(db, 'dishes'))
  const imageUrl = await uploadDishImage(cookId, imageFile)

  const dish = {
    id: dishRef.id,
    cookId,
    name: input.name.trim(),
    price: input.price,
    description: input.description?.trim() || null,
    category: input.category?.trim() || null,
    imageUrl,
    isAvailable: true,
  }

  await setDoc(dishRef, { ...dish, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })

  return { ...dish, createdAt: null, updatedAt: null }
}

// ── Update (details and/or a replacement photo) ───────────────────────────────
export async function updateDish(
  dishId: string,
  cookId: string,
  updates: Partial<DishInput>,
  imageFile?: File | null,
): Promise<void> {
  if (updates.name !== undefined) {
    const nameError = validateDishName(updates.name)
    if (nameError) throw new Error(nameError)
  }
  if (updates.price !== undefined) {
    const priceError = validateDishPrice(updates.price)
    if (priceError) throw new Error(priceError)
  }

  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() }
  if (updates.name !== undefined) patch.name = updates.name.trim()
  if (updates.price !== undefined) patch.price = updates.price
  if (updates.description !== undefined) patch.description = updates.description.trim() || null
  if (updates.category !== undefined) patch.category = updates.category.trim() || null

  if (imageFile) {
    const imageError = validateDishImage(imageFile)
    if (imageError) throw new Error(imageError)
    patch.imageUrl = await uploadDishImage(cookId, imageFile)
  }

  await updateDoc(doc(db, 'dishes', dishId), patch)
}

// ── Availability toggle (86 a dish without deleting it) ───────────────────────
export async function setDishAvailability(dishId: string, isAvailable: boolean): Promise<void> {
  await updateDoc(doc(db, 'dishes', dishId), { isAvailable, updatedAt: serverTimestamp() })
}

// ── Delete ───────────────────────────────────────────────────────────────────
export async function deleteDish(dishId: string): Promise<void> {
  await deleteDoc(doc(db, 'dishes', dishId))
}

// ── Fetch a cook's own menu ───────────────────────────────────────────────────
export async function fetchDishesByCook(cookId: string): Promise<Dish[]> {
  const q = query(collection(db, 'dishes'), where('cookId', '==', cookId))
  const snap = await getDocs(q)
  const dishes = snap.docs.map((d) => d.data() as Dish)
  return dishes.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
}

// ── Earnings ─────────────────────────────────────────────────────────────────
// Reads real numbers from an `orders` collection — nothing here is simulated.
// Assumes each order doc has: cookId (string), total (number), status
// ('pending' | 'preparing' | 'completed' | 'cancelled'). If your order flow
// isn't built yet, this will correctly return all zeros rather than fake data.
// Adjust the field names below once your actual order schema exists.
export async function fetchCookEarnings(cookId: string): Promise<CookEarnings> {
  const q = query(collection(db, 'orders'), where('cookId', '==', cookId))
  const snap = await getDocs(q)
  const orders = snap.docs.map((d) => d.data() as { total?: number; status?: string })

  const completed = orders.filter((o) => o.status === 'completed')
  const pending = orders.filter((o) => o.status === 'pending' || o.status === 'preparing')
  const totalEarnings = completed.reduce((sum, o) => sum + (o.total ?? 0), 0)

  return {
    totalEarnings,
    totalOrders: orders.length,
    completedOrders: completed.length,
    pendingOrders: pending.length,
    avgOrderValue: completed.length ? totalEarnings / completed.length : 0,
  }
}
