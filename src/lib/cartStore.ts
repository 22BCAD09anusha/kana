import { useSyncExternalStore } from 'react'
import type { Dish } from './dishService'

export interface CartLine {
  dish: Dish
  quantity: number
}

export interface CartState {
  kitchenId: string | null
  kitchenName: string | null
  lines: CartLine[]
}

export type AddToCartResult =
  | { ok: true }
  | { ok: false; reason: 'different-kitchen'; currentKitchenName: string }

const STORAGE_KEY = 'kana:cart:v1'
const EMPTY: CartState = { kitchenId: null, kitchenName: null, lines: [] }

function readFromStorage(): CartState {
  if (typeof window === 'undefined') return EMPTY
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as CartState
    if (!parsed || !Array.isArray(parsed.lines)) return EMPTY
    return parsed
  } catch {
    return EMPTY
  }
}

let state: CartState = readFromStorage()
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

function setState(next: CartState) {
  state = next
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Storage can be full or blocked. The cart still works for this session.
  }
  emit()
}

// Keep multiple open tabs in sync.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      state = readFromStorage()
      emit()
    }
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return state
}

// ── Actions ──

export function addToCart(
  kitchen: { id: string; name: string },
  dish: Dish,
): AddToCartResult {
  const current = state

  if (current.kitchenId && current.kitchenId !== kitchen.id) {
    return {
      ok: false,
      reason: 'different-kitchen',
      currentKitchenName: current.kitchenName ?? 'another kitchen',
    }
  }

  const existing = current.lines.find((line) => line.dish.id === dish.id)
  const lines = existing
    ? current.lines.map((line) =>
        line.dish.id === dish.id ? { ...line, quantity: line.quantity + 1 } : line,
      )
    : [...current.lines, { dish, quantity: 1 }]

  setState({ kitchenId: kitchen.id, kitchenName: kitchen.name, lines })
  return { ok: true }
}

// Use after the user confirms "start a new cart with this kitchen".
export function replaceCartWith(kitchen: { id: string; name: string }, dish: Dish) {
  setState({
    kitchenId: kitchen.id,
    kitchenName: kitchen.name,
    lines: [{ dish, quantity: 1 }],
  })
}

export function updateQuantity(dishId: string, quantity: number) {
  const lines = state.lines
    .map((line) => (line.dish.id === dishId ? { ...line, quantity } : line))
    .filter((line) => line.quantity > 0)

  if (lines.length === 0) {
    setState(EMPTY)
    return
  }
  setState({ ...state, lines })
}

// Call this only after an order is successfully placed.
// Do NOT call it on logout.
export function clearCart() {
  setState(EMPTY)
}

// ── Hook ──

export function useCart() {
  const cart = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const count = cart.lines.reduce((sum, line) => sum + line.quantity, 0)
  const subtotal = cart.lines.reduce((sum, line) => sum + line.dish.price * line.quantity, 0)

  return {
    ...cart,
    count,
    subtotal,
    isEmpty: cart.lines.length === 0,
    addToCart,
    replaceCartWith,
    updateQuantity,
    clearCart,
  }
}