import { motion } from 'framer-motion'
import { User, ChefHat, Bike, ShieldCheck } from 'lucide-react'
import { UserRole } from '../types'

const ROLES: { id: UserRole; label: string; icon: typeof User }[] = [
  { id: 'customer', label: 'Customer', icon: User },
  { id: 'cook', label: 'Home Cook', icon: ChefHat },
  { id: 'delivery', label: 'Delivery', icon: Bike },
  { id: 'admin', label: 'Admin', icon: ShieldCheck },
]

interface RoleTabsProps {
  value: UserRole
  onChange: (role: UserRole) => void
}

export default function RoleTabs({ value, onChange }: RoleTabsProps) {
  return (
    <div role="tablist" aria-label="Continue as" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {ROLES.map((role) => {
        const active = role.id === value
        const Icon = role.icon
        return (
          <button
            key={role.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(role.id)}
            className="relative overflow-hidden rounded-xl px-2.5 py-2.5 text-left transition"
          >
            {active && (
              <motion.span
                layoutId="role-active-bg"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-xl bg-ink-950 shadow-[0_6px_18px_-6px_rgba(226,153,42,0.55)]"
              />
            )}
            <span
              className={`relative z-10 flex flex-col items-start gap-1.5 ${
                active ? 'text-gold-400' : 'text-charcoal-600'
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={active ? 2.4 : 2} />
              <span className="font-mono text-[10px] uppercase tracking-wide">{role.label}</span>
            </span>
            {!active && <span className="absolute inset-0 rounded-xl bg-cream-100" />}
          </button>
        )
      })}
    </div>
  )
}
