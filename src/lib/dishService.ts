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
const CLOUDINARY_CLOUD_NAME = 'zehigxx4'
const CLOUDINARY_UPLOAD_PRESET = 'abcdefg'
const CLOUDINARY_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`

const MAX_DISH_IMAGE_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_DISH_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

// ── Types ────────────────────────────────────────────────────────────────────

export type FoodType = 'Veg' | 'Non-Veg' | 'Egg'

export interface Dish {
  id: string
  cookId: string

  // Basic dish information
  name: string
  price: number

  // Quantity / serving information
  quantity: number
  quantityUnit: string

  // Available portions / stock
  stock: number

  // Additional information
  preparationTime: string
  foodType: FoodType

  description: string | null

  // A dish can belong to several categories (e.g. Lunch and Dinner).
  // `category` is kept as the first entry for older code that reads it.
  categories: string[]
  category: string | null

  imageUrl: string | null

  // Availability
  isAvailable: boolean

  // Timestamps
  createdAt: Timestamp | null
  updatedAt: Timestamp | null
}

export interface DishInput {
  name: string
  price: number

  // Quantity / serving
  quantity: number
  quantityUnit: string

  // Stock
  stock: number

  // Extra information
  preparationTime: string
  foodType: FoodType

  description?: string
  categories?: string[]

  // Allows CookMenu to control availability automatically
  isAvailable?: boolean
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

  if (trimmed.length === 0) {
    return 'Dish name is required.'
  }

  if (trimmed.length > 60) {
    return 'Keep the name under 60 characters.'
  }

  return null
}

export function validateDishPrice(price: number): string | null {
  if (Number.isNaN(price) || price <= 0) {
    return 'Enter a price greater than ₹0.'
  }

  if (price > 50000) {
    return 'That price looks too high — double check it.'
  }

  return null
}

export function validateDishQuantity(quantity: number): string | null {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return 'Please enter a valid quantity or serving size.'
  }

  return null
}

export function validateDishStock(stock: number): string | null {
  if (!Number.isInteger(stock) || stock < 0) {
    return 'Available stock must be 0 or more.'
  }

  return null
}

export function validateDishImage(file: File): string | null {
  if (file.size === 0) {
    return 'That file looks empty. Please choose a real file.'
  }

  if (file.size > MAX_DISH_IMAGE_SIZE) {
    return 'Image must be under 5MB.'
  }

  if (!ALLOWED_DISH_IMAGE_TYPES.includes(file.type)) {
    return 'Please upload a JPG, PNG, or WEBP image.'
  }

  return null
}

// ── Categories ───────────────────────────────────────────────────────────────

// Cleans up a list of category labels: trims spaces, removes blanks and
// duplicates (ignoring case), and keeps the first spelling the cook used.
export function normalizeCategories(input: string[] | undefined | null): string[] {
  if (!input) return []
  const seen = new Map<string, string>()
  for (const raw of input) {
    const label = raw.trim().replace(/\s+/g, ' ')
    if (!label) continue
    const key = label.toLowerCase()
    if (!seen.has(key)) seen.set(key, label)
  }
  return Array.from(seen.values())
}

// ── Image compression ────────────────────────────────────────────────────────

async function compressDishImage(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)

    const maxDim = 1200

    const scale = Math.min(
      1,
      maxDim / Math.max(bitmap.width, bitmap.height),
    )

    const targetWidth = Math.round(bitmap.width * scale)
    const targetHeight = Math.round(bitmap.height * scale)

    const canvas = document.createElement('canvas')

    canvas.width = targetWidth
    canvas.height = targetHeight

    const ctx = canvas.getContext('2d')

    if (!ctx) return file

    ctx.drawImage(
      bitmap,
      0,
      0,
      targetWidth,
      targetHeight,
    )

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82),
    )

    // Keep the original image if compression did not help
    if (!blob || blob.size >= file.size) {
      return file
    }

    return new File(
      [blob],
      file.name.replace(/\.\w+$/, '.jpg'),
      {
        type: 'image/jpeg',
      },
    )
  } catch {
    return file
  }
}

// ── Upload image to Cloudinary ────────────────────────────────────────────────

async function uploadDishImage(
  cookId: string,
  file: File,
): Promise<string> {
  const uploadable = await compressDishImage(file)

  const formData = new FormData()

  formData.append('file', uploadable)
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET)
  formData.append('folder', `dishes/${cookId}`)

  const response = await fetch(
    CLOUDINARY_UPLOAD_URL,
    {
      method: 'POST',
      body: formData,
    },
  )

  if (!response.ok) {
    const body = await response.text().catch(() => '')

    throw new Error(
      `Image upload failed (${response.status}): ${body}`,
    )
  }

  const data = await response.json()

  return data.secure_url as string
}

// ── Create Dish ──────────────────────────────────────────────────────────────

export async function createDish(
  cookId: string,
  input: DishInput,
  imageFile: File,
): Promise<Dish> {
  // Validate name
  const nameError = validateDishName(input.name)

  if (nameError) {
    throw new Error(nameError)
  }

  // Validate price
  const priceError = validateDishPrice(input.price)

  if (priceError) {
    throw new Error(priceError)
  }

  // Validate quantity
  const quantityError = validateDishQuantity(input.quantity)

  if (quantityError) {
    throw new Error(quantityError)
  }

  // Validate stock
  const stockError = validateDishStock(input.stock)

  if (stockError) {
    throw new Error(stockError)
  }

  // Validate image
  const imageError = validateDishImage(imageFile)

  if (imageError) {
    throw new Error(imageError)
  }

  // Clean up categories (at least one is required by the form)
  const categories = normalizeCategories(input.categories)

  if (categories.length === 0) {
    throw new Error('Please choose at least one category.')
  }

  // Create a new Firestore document reference
  const dishRef = doc(collection(db, 'dishes'))

  // Upload dish image
  const imageUrl = await uploadDishImage(
    cookId,
    imageFile,
  )

  const dish = {
    id: dishRef.id,
    cookId,

    // Basic information
    name: input.name.trim(),
    price: input.price,

    // Quantity / serving
    quantity: input.quantity,
    quantityUnit: input.quantityUnit,

    // Stock
    stock: input.stock,

    // Extra information
    preparationTime: input.preparationTime,
    foodType: input.foodType,

    // Existing information
    description: input.description?.trim() || null,
    categories,
    category: categories[0] ?? null,
    imageUrl,

    // Automatically unavailable when stock is 0
    isAvailable:
      input.isAvailable !== undefined
        ? input.isAvailable
        : input.stock > 0,
  }

  await setDoc(dishRef, {
    ...dish,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return {
    ...dish,
    createdAt: null,
    updatedAt: null,
  }
}

// ── Update Dish ──────────────────────────────────────────────────────────────

export async function updateDish(
  dishId: string,
  cookId: string,
  updates: Partial<DishInput>,
  imageFile?: File | null,
): Promise<void> {
  // Validate name if being updated
  if (updates.name !== undefined) {
    const nameError = validateDishName(updates.name)

    if (nameError) {
      throw new Error(nameError)
    }
  }

  // Validate price if being updated
  if (updates.price !== undefined) {
    const priceError = validateDishPrice(updates.price)

    if (priceError) {
      throw new Error(priceError)
    }
  }

  // Validate quantity if being updated
  if (updates.quantity !== undefined) {
    const quantityError = validateDishQuantity(
      updates.quantity,
    )

    if (quantityError) {
      throw new Error(quantityError)
    }
  }

  // Validate stock if being updated
  if (updates.stock !== undefined) {
    const stockError = validateDishStock(
      updates.stock,
    )

    if (stockError) {
      throw new Error(stockError)
    }
  }

  // Create Firestore update object
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  }

  // Basic fields
  if (updates.name !== undefined) {
    patch.name = updates.name.trim()
  }

  if (updates.price !== undefined) {
    patch.price = updates.price
  }

  // Quantity fields
  if (updates.quantity !== undefined) {
    patch.quantity = updates.quantity
  }

  if (updates.quantityUnit !== undefined) {
    patch.quantityUnit = updates.quantityUnit
  }

  // Stock
  if (updates.stock !== undefined) {
    patch.stock = updates.stock

    // Automatically mark unavailable if stock becomes 0
    patch.isAvailable = updates.stock > 0
  }

  // Preparation time
  if (updates.preparationTime !== undefined) {
    patch.preparationTime = updates.preparationTime
  }

  // Food type
  if (updates.foodType !== undefined) {
    patch.foodType = updates.foodType
  }

  // Description
  if (updates.description !== undefined) {
    patch.description =
      updates.description.trim() || null
  }

  // Categories (a dish can belong to several)
  if (updates.categories !== undefined) {
    const categories = normalizeCategories(updates.categories)

    if (categories.length === 0) {
      throw new Error('Please choose at least one category.')
    }

    patch.categories = categories
    patch.category = categories[0] ?? null
  }

  // Manual availability update
  if (updates.isAvailable !== undefined) {
    patch.isAvailable = updates.isAvailable
  }

  // Replace image if a new one was selected
  if (imageFile) {
    const imageError = validateDishImage(imageFile)

    if (imageError) {
      throw new Error(imageError)
    }

    patch.imageUrl = await uploadDishImage(
      cookId,
      imageFile,
    )
  }

  await updateDoc(
    doc(db, 'dishes', dishId),
    patch,
  )
}

// ── Set Dish Availability ────────────────────────────────────────────────────

export async function setDishAvailability(
  dishId: string,
  isAvailable: boolean,
): Promise<void> {
  await updateDoc(
    doc(db, 'dishes', dishId),
    {
      isAvailable,
      updatedAt: serverTimestamp(),
    },
  )
}

// ── Delete Dish ──────────────────────────────────────────────────────────────

export async function deleteDish(
  dishId: string,
): Promise<void> {
  await deleteDoc(
    doc(db, 'dishes', dishId),
  )
}

// ── Fetch Cook's Dishes ──────────────────────────────────────────────────────

export async function fetchDishesByCook(
  cookId: string,
): Promise<Dish[]> {
  const q = query(
    collection(db, 'dishes'),
    where('cookId', '==', cookId),
  )

  const snap = await getDocs(q)

  const dishes = snap.docs.map((d) => {
    const data = d.data()

    // Older dishes only have a single `category` string; turn it into a list.
    const categories: string[] = Array.isArray(data.categories)
      ? data.categories
      : data.category
        ? [data.category]
        : []

    return {
      ...data,
      id: d.id,

      // Defaults help older dishes created before
      // the new fields were added.
      quantity: data.quantity ?? 1,
      quantityUnit: data.quantityUnit ?? 'Plate',
      stock: data.stock ?? 0,
      preparationTime: data.preparationTime ?? '',
      foodType: data.foodType ?? 'Veg',
      description: data.description ?? null,
      categories,
      category: categories[0] ?? null,
      imageUrl: data.imageUrl ?? null,
      isAvailable: data.isAvailable ?? false,
      createdAt: data.createdAt ?? null,
      updatedAt: data.updatedAt ?? null,
    } as Dish
  })

  // Newest dishes first
  return dishes.sort(
    (a, b) =>
      (b.createdAt?.seconds ?? 0) -
      (a.createdAt?.seconds ?? 0),
  )
}

// ── Fetch Cook Earnings ──────────────────────────────────────────────────────

export async function fetchCookEarnings(
  cookId: string,
): Promise<CookEarnings> {
  const q = query(
    collection(db, 'orders'),
    where('cookId', '==', cookId),
  )

  const snap = await getDocs(q)

  const orders = snap.docs.map((d) =>
    d.data() as {
      total?: number
      status?: string
    },
  )

  const completed = orders.filter(
    (o) => o.status === 'completed',
  )

  const pending = orders.filter(
    (o) =>
      o.status === 'pending' ||
      o.status === 'preparing',
  )

  const totalEarnings = completed.reduce(
    (sum, order) =>
      sum + (order.total ?? 0),
    0,
  )

  return {
    totalEarnings,
    totalOrders: orders.length,
    completedOrders: completed.length,
    pendingOrders: pending.length,
    avgOrderValue:
      completed.length > 0
        ? totalEarnings / completed.length
        : 0,
  }
}