import { useState, useRef, useEffect } from 'react'
<<<<<<< HEAD
import { motion, AnimatePresence } from 'framer-motion'
=======
import { motion } from 'framer-motion'
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
import { Search, ChevronLeft, ChevronRight, Star, Clock, MapPin, SlidersHorizontal, ArrowRight } from 'lucide-react'
import type { UserProfile } from '../types'

interface CustomerDashboardProps {
  profile: UserProfile
}

const CATEGORIES = [
  { id: 'burgers', name: 'Burgers', image: 'https://images.pexels.com/photos/1639557/pexels-photo-1639557.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'biryani', name: 'Biryani', image: 'https://images.pexels.com/photos/1624487/pexels-photo-1624487.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'rolls', name: 'Rolls', image: 'https://images.pexels.com/photos/461198/pexels-photo-461198.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'chinese', name: 'Chinese', image: 'https://images.pexels.com/photos/2347311/pexels-photo-2347311.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'north_indian', name: 'North Indian', image: 'https://images.pexels.com/photos/29148133/pexels-photo-29148133.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'pizza', name: 'Pizza', image: 'https://images.pexels.com/photos/1146760/pexels-photo-1146760.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'desserts', name: 'Desserts', image: 'https://images.pexels.com/photos/376464/pexels-photo-376464.jpeg?auto=compress&cs=tinysrgb&w=600' },
  { id: 'south_indian', name: 'South Indian', image: 'https://images.pexels.com/photos/2403391/pexels-photo-2403391.jpeg?auto=compress&cs=tinysrgb&w=600' },
]

const FILTERS = ['Fast Delivery', 'Rating 4.0+', 'Pure Veg', 'Offers']

const MOCK_KITCHENS = [
  {
    id: 'k1',
    name: "Meher's Authentic Kitchen",
    image: 'https://images.pexels.com/photos/16020573/pexels-photo-16020573.jpeg?auto=compress&cs=tinysrgb&w=800',
    rating: 4.8,
    time: '30-40 mins',
    tags: ['North Indian', 'Biryani'],
    location: '2.5 km away',
    offer: 'Free delivery on first order'
  },
  {
    id: 'k2',
    name: "Rahul's Parotta Point",
    image: 'https://images.pexels.com/photos/12737919/pexels-photo-12737919.jpeg?auto=compress&cs=tinysrgb&w=800',
    rating: 4.5,
    time: '25-30 mins',
    tags: ['South Indian', 'Street Food', 'Pure Veg'],
    location: '1.2 km away',
  },
  {
    id: 'k3',
    name: "Meera's Healthy Bowls",
    image: 'https://images.pexels.com/photos/1640777/pexels-photo-1640777.jpeg?auto=compress&cs=tinysrgb&w=800',
    rating: 4.9,
    time: '35-45 mins',
    tags: ['Healthy', 'Salads', 'Pure Veg'],
    location: '3.0 km away',
    offer: '20% OFF'
  },
  {
    id: 'k4',
    name: "The Rolling Pin",
    image: 'https://images.pexels.com/photos/7138913/pexels-photo-7138913.jpeg?auto=compress&cs=tinysrgb&w=800',
    rating: 4.3,
    time: '20-30 mins',
    tags: ['Chinese', 'Rolls', 'Fast Food'],
    location: '1.8 km away',
  },
  {
    id: 'k5',
    name: "Auntie's Masala Dosa",
    image: 'https://images.pexels.com/photos/12392915/pexels-photo-12392915.jpeg?auto=compress&cs=tinysrgb&w=800',
    rating: 4.7,
    time: '20-25 mins',
    tags: ['South Indian', 'Breakfast', 'Pure Veg'],
    location: '0.8 km away',
    offer: '10% OFF'
  },
  {
    id: 'k6',
    name: "Priya's Punjabi Rasoi",
    image: 'https://images.pexels.com/photos/33430559/pexels-photo-33430559.jpeg?auto=compress&cs=tinysrgb&w=800',
    rating: 4.6,
    time: '40-50 mins',
    tags: ['Punjabi', 'Curries', 'Pure Veg'],
    location: '4.2 km away',
  },
  {
    id: 'k7',
    name: "Nizam's Hyderabadi Hub",
    image: 'https://images.pexels.com/photos/1624487/pexels-photo-1624487.jpeg?auto=compress&cs=tinysrgb&w=800',
    rating: 4.9,
    time: '35-45 mins',
    tags: ['Mughlai', 'Biryani'],
    location: '3.5 km away',
    offer: 'Free Dessert'
  },
  {
    id: 'k8',
    name: "Mumbai Street Chat",
    image: 'https://images.pexels.com/photos/11111603/pexels-photo-11111603.jpeg?auto=compress&cs=tinysrgb&w=800',
    rating: 4.4,
    time: '15-20 mins',
    tags: ['Snacks', 'Chaat', 'Pure Veg'],
    location: '1.0 km away',
  }
]

<<<<<<< HEAD
function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

=======
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
export default function CustomerDashboard({ profile }: CustomerDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilters, setActiveFilters] = useState<string[]>([])
  const [isHoveringSlider, setIsHoveringSlider] = useState(false)
<<<<<<< HEAD
  const [showCategories, setShowCategories] = useState(true)
  const scrollRef = useRef<HTMLDivElement>(null)

  // profile shape isn't fully known here, so fall back gracefully
  const displayName = (profile as { name?: string } | undefined)?.name ?? 'there'

  // Detect scroll position to hide/show "What's on your mind" section
  useEffect(() => {
    const handleScroll = () => {
      // Hide when scrolled down more than 300px, show when closer to top
      setShowCategories(window.scrollY < 300)
    }
    
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Auto-scroll logic for the categories slider
  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval>
    if (!isHoveringSlider && scrollRef.current && showCategories) {
=======
  const scrollRef = useRef<HTMLDivElement>(null)

  // Auto-scroll logic for the categories slider
  useEffect(() => {
    let intervalId: NodeJS.Timeout
    if (!isHoveringSlider && scrollRef.current) {
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
      intervalId = setInterval(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollBy({ left: 1, behavior: 'auto' })
          // Reset to start if reached the end to simulate infinite scroll
          if (scrollRef.current.scrollLeft >= scrollRef.current.scrollWidth - scrollRef.current.clientWidth - 10) {
            scrollRef.current.scrollLeft = 0
          }
        }
      }, 30) // Speed of auto-scroll
    }
    return () => clearInterval(intervalId)
<<<<<<< HEAD
  }, [isHoveringSlider, showCategories])

  function toggleFilter(filter: string) {
    setActiveFilters(prev =>
      prev.includes(filter)
=======
  }, [isHoveringSlider])

  function toggleFilter(filter: string) {
    setActiveFilters(prev => 
      prev.includes(filter) 
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
        ? prev.filter(f => f !== filter)
        : [...prev, filter]
    )
  }

  function scrollCategories(direction: 'left' | 'right') {
    if (scrollRef.current) {
      const scrollAmount = direction === 'left' ? -400 : 400
      scrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' })
    }
  }

  // Filter Kitchens logic
  const filteredKitchens = MOCK_KITCHENS.filter(kitchen => {
    // Search query filter
    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase()
      if (!kitchen.name.toLowerCase().includes(query) && !kitchen.tags.some(t => t.toLowerCase().includes(query))) {
        return false
      }
    }
<<<<<<< HEAD

    // Chip filters
    if (activeFilters.length === 0) return true

=======
    
    // Chip filters
    if (activeFilters.length === 0) return true
    
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
    return activeFilters.every(filter => {
      if (filter === 'Pure Veg') return kitchen.tags.includes('Pure Veg')
      if (filter === 'Offers') return !!kitchen.offer
      if (filter === 'Rating 4.0+') return kitchen.rating >= 4.0
      if (filter === 'Fast Delivery') {
        const maxTime = parseInt(kitchen.time.split('-')[1] || kitchen.time)
        return maxTime <= 30
      }
      return true
    })
  })

<<<<<<< HEAD
  return (
    <div className="w-full px-5 py-5 pb-28 sm:px-8 sm:py-7 md:px-12 lg:px-16 xl:px-20 2xl:px-28">
      {/* ── Location Selector ── */}
      <div className="mb-6">
        <button className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white border border-charcoal-900/15 font-body text-sm font-medium text-charcoal-900 shadow-sm hover:bg-cream-50 transition sm:text-base">
          <MapPin className="h-4 w-4" />
          <span>Bengaluru</span>
          <ChevronRight className="h-3.5 w-3.5 ml-1" />
        </button>
      </div>

      {/* ── Greeting Card ── */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative mb-10 overflow-hidden rounded-3xl bg-gradient-to-br from-chili-500 via-chili-600 to-chili-700 p-8 sm:p-10 shadow-lg"
      >
        {/* Decorative background elements */}
        <div className="absolute -right-20 -top-20 h-40 w-40 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-16 -left-16 h-32 w-32 rounded-full bg-gold-400/10 blur-2xl" />
        
        <div className="relative z-10">
          <p className="font-body text-lg font-semibold text-white/80 sm:text-xl">
            {getGreeting()}, <span className="font-bold text-white">{displayName}</span> 👋
          </p>
          <h1 className="mt-2 font-display text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
            What are you craving today?
          </h1>
          <p className="mt-3 font-body text-base text-white/75 sm:text-lg">
            Order from home kitchens near you
          </p>
        </div>
      </motion.div>

      {/* ── Search Bar (inside greeting card area now) ── */}
      <div className="relative mb-12 max-w-2xl">
        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-5 sm:pl-6">
          <Search className="h-5 w-5 text-charcoal-900/40 sm:h-6 sm:w-6" />
=======
  // Duplicate categories to ensure there's enough content to scroll seamlessly
  const infiniteCategories = [...CATEGORIES, ...CATEGORIES, ...CATEGORIES, ...CATEGORIES]

  return (
    <div className="mx-auto max-w-5xl px-6 py-6 pb-24">
      {/* ── Search Bar ── */}
      <div className="relative mb-10 mt-2 max-w-2xl">
        <div className="absolute inset-y-0 left-0 flex items-center pl-4">
          <Search className="h-5 w-5 text-charcoal-900/40" />
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
<<<<<<< HEAD
          placeholder="Search for 'Biryani', 'Rolls' or a kitchen..."
          className="w-full rounded-2xl border border-charcoal-900/10 bg-white py-4 pl-12 pr-4 font-body text-base text-charcoal-900 shadow-sm transition-all placeholder:text-charcoal-900/30 focus:border-gold-400 focus:outline-none focus:ring-4 focus:ring-gold-400/15 sm:py-5 sm:pl-14 sm:text-lg"
        />
      </div>



      {/* ── What's on your mind (Auto & Manual Slider) ── */}
      <motion.div
        initial={{ opacity: 1, height: 'auto' }}
        animate={{ 
          opacity: showCategories ? 1 : 0, 
          height: showCategories ? 'auto' : 0,
          marginBottom: showCategories ? 48 : 0
        }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
        className="overflow-hidden"
      >
        <div className="mb-6 flex items-end justify-between">
          <h2 className="font-display text-3xl font-black tracking-tight text-charcoal-900 sm:text-4xl">
            What's on your mind?
          </h2>
          <div className="hidden items-center gap-2 md:flex">
            <button
              onClick={() => scrollCategories('left')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-charcoal-900/5 text-charcoal-900/60 transition hover:bg-charcoal-900/10 hover:text-charcoal-900"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              onClick={() => scrollCategories('right')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-charcoal-900/5 text-charcoal-900/60 transition hover:bg-charcoal-900/10 hover:text-charcoal-900"
            >
              <ChevronRight className="h-6 w-6" />
=======
          placeholder="Search for 'Biryani', 'Rolls' or a specific kitchen..."
          className="w-full rounded-2xl border border-charcoal-900/10 bg-white py-4 pl-12 pr-4 font-body text-[15px] text-charcoal-900 shadow-sm transition-all focus:border-gold-400 focus:outline-none focus:ring-4 focus:ring-gold-400/10"
        />
      </div>

      {/* ── What's on your mind (Auto & Manual Slider) ── */}
      <div className="mb-12">
        <div className="mb-6 flex items-end justify-between">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-charcoal-900">
            What's on your mind?
          </h2>
          <div className="hidden items-center gap-2 md:flex">
            <button 
              onClick={() => scrollCategories('left')}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-charcoal-900/5 text-charcoal-900/60 transition hover:bg-charcoal-900/10 hover:text-charcoal-900"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button 
              onClick={() => scrollCategories('right')}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-charcoal-900/5 text-charcoal-900/60 transition hover:bg-charcoal-900/10 hover:text-charcoal-900"
            >
              <ChevronRight className="h-5 w-5" />
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
            </button>
          </div>
        </div>

<<<<<<< HEAD
        <div
          ref={scrollRef}
          onMouseEnter={() => setIsHoveringSlider(true)}
          onMouseLeave={() => setIsHoveringSlider(false)}
          className="no-scrollbar -mx-5 flex items-center gap-5 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:gap-7 sm:px-8 md:-mx-12 md:gap-8 md:px-12"
        >
          {CATEGORIES.map((cat) => (
            <div
              key={cat.id}
              className="group flex w-[100px] shrink-0 cursor-pointer flex-col items-center gap-3 sm:w-[120px] md:w-[135px]"
            >
              <div className="relative h-[100px] w-[100px] overflow-hidden rounded-full border-2 border-charcoal-900/5 bg-cream-100 shadow-md transition-all duration-300 group-hover:scale-110 group-hover:shadow-lg group-hover:border-gold-400/50 sm:h-[120px] sm:w-[120px] md:h-[135px] md:w-[135px]">
                <img
                  src={cat.image}
                  alt={cat.name}
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-125"
                  loading="lazy"
                />
              </div>
              <span className="text-center font-display text-sm font-bold text-charcoal-900 group-hover:text-chili-500 transition-colors sm:text-base md:text-lg">
=======
        <div 
          ref={scrollRef}
          onMouseEnter={() => setIsHoveringSlider(true)}
          onMouseLeave={() => setIsHoveringSlider(false)}
          className="no-scrollbar -mx-6 flex items-center gap-6 overflow-x-auto px-6 pb-4"
        >
          {infiniteCategories.map((cat, i) => (
            <div
              key={`${cat.id}-${i}`}
              className="group flex w-[110px] cursor-pointer flex-col items-center gap-3 shrink-0"
            >
              <div className="relative h-[110px] w-[110px] overflow-hidden rounded-full border border-charcoal-900/5 bg-cream-100 shadow-sm transition-transform duration-300 group-hover:scale-105 group-hover:shadow-md">
                <img 
                  src={cat.image} 
                  alt={cat.name}
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                  loading="lazy"
                />
              </div>
              <span className="font-display text-[15px] font-medium text-charcoal-900/80 group-hover:text-charcoal-900">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                {cat.name}
              </span>
            </div>
          ))}
        </div>
<<<<<<< HEAD
      </motion.div>

      <div className="my-10 h-px w-full bg-charcoal-900/10 sm:my-12" />

      {/* ── Filters & Title ── */}
      <div className="mb-8">
        <h2 className="mb-6 font-display text-3xl font-black tracking-tight text-charcoal-900 sm:text-4xl lg:text-5xl">
          Home Kitchens near you
        </h2>

        <div className="no-scrollbar -mx-5 flex items-center gap-3 overflow-x-auto px-5 pb-2 sm:-mx-8 sm:px-8 md:-mx-12 md:px-12">
          <button className="flex shrink-0 items-center gap-2 rounded-full border border-charcoal-900/15 bg-white px-5 py-3 font-body text-base font-semibold text-charcoal-900 shadow-sm hover:bg-cream-50 sm:text-lg">
            <SlidersHorizontal className="h-5 w-5" />
            Filter
          </button>

=======
      </div>

      <div className="my-10 h-px w-full bg-charcoal-900/10" />

      {/* ── Filters & Title ── */}
      <div className="mb-8">
        <h2 className="mb-5 font-display text-2xl font-semibold tracking-tight text-charcoal-900">
          Home Kitchens near you
        </h2>
        
        <div className="no-scrollbar -mx-6 flex items-center gap-3 overflow-x-auto px-6 pb-2">
          <button className="flex shrink-0 items-center gap-2 rounded-full border border-charcoal-900/15 bg-white px-4 py-2 font-body text-[13px] font-medium text-charcoal-900 shadow-sm hover:bg-cream-50">
            <SlidersHorizontal className="h-4 w-4" />
            Filter
          </button>
          
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
          {FILTERS.map(filter => {
            const isActive = activeFilters.includes(filter)
            return (
              <button
                key={filter}
                onClick={() => toggleFilter(filter)}
<<<<<<< HEAD
                className={`shrink-0 rounded-full border px-5 py-3 font-body text-base font-semibold transition-colors sm:text-lg ${
                  isActive
                    ? 'border-gold-500 bg-gold-50 text-gold-700'
=======
                className={`shrink-0 rounded-full border px-4 py-2 font-body text-[13px] font-medium transition-colors ${
                  isActive 
                    ? 'border-gold-500 bg-gold-50 text-gold-700' 
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                    : 'border-charcoal-900/15 bg-white text-charcoal-900 shadow-sm hover:bg-cream-50'
                }`}
              >
                {filter}
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Kitchen Feed ── */}
      {filteredKitchens.length === 0 ? (
<<<<<<< HEAD
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-charcoal-900/15 bg-cream-100/50 py-24 text-center">
          <p className="font-display text-3xl font-bold text-charcoal-900/50 sm:text-4xl">No kitchens found.</p>
          <p className="mt-3 font-body text-lg text-charcoal-900/40">Try adjusting your filters or search query.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
=======
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-charcoal-900/15 bg-cream-100/50 py-16 text-center">
          <p className="font-display text-xl font-medium text-charcoal-900/50">No kitchens found.</p>
          <p className="mt-2 font-body text-[14px] text-charcoal-900/40">Try adjusting your filters or search query.</p>
        </div>
      ) : (
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
          {filteredKitchens.map((kitchen, i) => (
            <motion.div
              key={kitchen.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05, duration: 0.4, ease: 'easeOut' }}
<<<<<<< HEAD
              className="group cursor-pointer overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-charcoal-900/5 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-cream-100">
                <img
                  src={kitchen.image}
=======
              className="group cursor-pointer"
            >
              <div className="relative mb-3 aspect-[4/3] w-full overflow-hidden rounded-2xl bg-cream-100">
                <img 
                  src={kitchen.image} 
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                  alt={kitchen.name}
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-ink-950/70 via-transparent to-transparent opacity-60 transition-opacity group-hover:opacity-80" />
<<<<<<< HEAD

                <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white/95 px-3 py-1.5 font-bold text-gold-700 shadow-sm">
                  <Star className="h-4 w-4 fill-gold-500 text-gold-500" />
                  <span className="font-body text-base sm:text-lg">{kitchen.rating}</span>
                </div>

                {kitchen.offer && (
                  <div className="absolute bottom-3 left-3 rounded-lg bg-chili-500 px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-widest text-white shadow-md">
=======
                
                {kitchen.offer && (
                  <div className="absolute bottom-3 left-3 rounded-lg bg-chili-500 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-white shadow-md">
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                    {kitchen.offer}
                  </div>
                )}
              </div>

<<<<<<< HEAD
              <div className="p-5 sm:p-6">
                <h3 className="font-display text-lg font-bold tracking-tight text-charcoal-900 transition-colors group-hover:text-chili-500 sm:text-xl">
                  {kitchen.name}
                </h3>
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 font-body text-sm text-charcoal-900/60 sm:text-base">
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-4 w-4" />
                    {kitchen.time}
                  </span>
                  <span>•</span>
                  <span className="truncate">{kitchen.tags.join(', ')}</span>
                </div>
                <div className="mt-3.5 flex items-center gap-1.5 font-body text-sm text-charcoal-900/40 sm:text-base">
                  <MapPin className="h-4 w-4" />
                  {kitchen.location}
=======
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-lg font-semibold tracking-tight text-charcoal-900 group-hover:text-chili-500 transition-colors">
                    {kitchen.name}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 font-body text-[13px] text-charcoal-900/60">
                    <span className="flex items-center gap-1 rounded bg-gold-400/20 px-1.5 py-0.5 font-bold text-gold-700">
                      <Star className="h-3 w-3 fill-gold-500 text-gold-500" />
                      {kitchen.rating}
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {kitchen.time}
                    </span>
                    <span>•</span>
                    <span className="truncate">{kitchen.tags.join(', ')}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-1 font-body text-[12px] text-charcoal-900/40">
                    <MapPin className="h-3 w-3" />
                    {kitchen.location}
                  </div>
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {filteredKitchens.length > 0 && (
        <div className="mt-16 flex justify-center">
<<<<<<< HEAD
          <button className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-charcoal-900/5 px-8 py-4 font-body text-lg font-bold text-charcoal-900 transition hover:bg-charcoal-900/10 sm:w-auto sm:text-xl">
            Load more kitchens
            <ArrowRight className="h-5 w-5" />
=======
          <button className="inline-flex items-center gap-2 rounded-xl bg-charcoal-900/5 px-6 py-3 font-body text-[14px] font-semibold text-charcoal-900 transition hover:bg-charcoal-900/10">
            Load more kitchens
            <ArrowRight className="h-4 w-4" />
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
          </button>
        </div>
      )}
    </div>
  )
<<<<<<< HEAD
}
=======
}
>>>>>>> e458959580edc01998c8a81e1d04064f69f29c44
