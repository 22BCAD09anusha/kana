export type UserRole = 'customer' | 'cook' | 'delivery' | 'admin'

export interface RoleOption {
  id: UserRole
  label: string
}

export const ROLE_OPTIONS: RoleOption[] = [
  { id: 'customer', label: 'Customer' },
  { id: 'cook', label: 'Home Cook' },
  { id: 'delivery', label: 'Delivery Partner' },
  { id: 'admin', label: 'Admin' },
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
  fssaiUrl: string | null
  fssaiVerified: boolean
  createdAt: unknown // Firestore Timestamp
}
