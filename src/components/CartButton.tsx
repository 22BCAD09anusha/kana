import { ShoppingCart } from 'lucide-react'

interface CartButtonProps {
  count: number
  onClick: () => void
}

export default function CartButton({ count, onClick }: CartButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Open cart, ${count} ${count === 1 ? 'item' : 'items'}`}
      className="relative flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      <ShoppingCart className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold-400 px-1 font-mono text-[11px] font-bold text-charcoal-900">
          {count}
        </span>
      )}
    </button>
  )
}