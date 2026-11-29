import React, { useEffect, useState } from 'react'
import {
  PlaySquare,
  Layers,
  CreditCard,
  Gamepad2,
  Smartphone,
  Shield,
  Briefcase,
  LayoutGrid,
  ArrowRight,
} from 'lucide-react'
import { CATEGORIES_DATA } from '../data/products'

const API_BASE = (import.meta as any).env?.VITE_API_BASE || ''

interface CategoryNavProps {
  selectedCategory: string
  onSelectCategory: (cat: string) => void
  onViewAll?: () => void
}

// Category pills matching the PlayBeat.digital reference design:
// Streaming Products, AI Tools, Software, Games & Credits, Gadgets &
// Devices, Security & VPN, Productivity, All Products
const CATEGORY_PILLS: Array<{
  name: string
  slug: string
  icon: any
}> = [
  { name: 'Streaming Products', slug: 'streaming', icon: PlaySquare },
  { name: 'AI Tools', slug: 'subscriptions', icon: Layers },
  { name: 'Software', slug: 'software', icon: CreditCard },
  { name: 'Games & Credits', slug: 'gaming', icon: Gamepad2 },
  { name: 'Gadgets & Devices', slug: 'smart-projectors', icon: Smartphone },
  { name: 'Security & VPN', slug: 'security-vpn', icon: Shield },
  { name: 'Productivity', slug: 'productivity', icon: Briefcase },
  { name: 'All Products', slug: 'all', icon: LayoutGrid },
]

// Category name → canonical category-page route (real, indexable URLs).
const ROUTE_BY_NAME: Record<string, string> = {
  'Streaming Products': 'streaming',
  'AI Tools': 'subscriptions',
  Software: 'software',
  'Games & Credits': 'gaming',
  'Gadgets & Devices': 'smart-projectors',
  'Security & VPN': 'security-vpn',
  Productivity: 'productivity',
  'All Products': 'all',
}

// Static fallback mirrors CATEGORIES_DATA (the API at /api/categories remains
// the source of truth — counts, copy and ordering come from MongoDB).
const FALLBACK_CATEGORIES = CATEGORIES_DATA.filter((c) => c.slug !== 'all') as Array<{
  name: string
  slug: string
}>

export const CategoryNav: React.FC<CategoryNavProps & { products?: { category: string }[] }> = ({
  selectedCategory,
  onSelectCategory,
  onViewAll,
  products = [],
}) => {
  // DB-driven categories (registry at /api/categories). Static pills are the
  // fallback bootstrap matching the reference design.
  const [registry, setRegistry] = useState<Array<{ name: string; slug: string; count?: number }>>(
    FALLBACK_CATEGORIES
  )
  useEffect(() => {
    let alive = true
    fetch(`${API_BASE}/api/categories`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive || !d?.success || !Array.isArray(d.categories)) return
        const cats = d.categories
          .filter((c: any) => c.slug !== 'all')
          .map((c: any) => ({ name: c.label || c.name, slug: c.slug, count: c.count }))
        if (cats.length) setRegistry(cats)
      })
      .catch(() => { /* keep fallback */ })
    return () => {
      alive = false
    }
  }, [])

  const displayCategories = registry.length ? registry : FALLBACK_CATEGORIES

  return (
    <section id="shop-by-category" className="w-full py-12 bg-blue-surface border-y border-white/[0.04] relative overflow-hidden">
      {/* Ambient premium glow */}
      <div className="absolute -top-24 left-1/4 w-[500px] h-[250px] bg-[radial-gradient(ellipse,_rgba(255,212,61,0.06)_0%,_transparent_70%)] blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-0 right-1/4 w-[420px] h-[200px] bg-[radial-gradient(ellipse,_rgba(59,130,246,0.06)_0%,_transparent_70%)] blur-3xl pointer-events-none"></div>

      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 relative z-10">
        {/* Section Header */}
        <div className="flex items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
              <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-yellow-400/90 font-semibold">
                Collections
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold pb-blue-heading tracking-tight">
              Shop by Category
            </h2>
          </div>

          {onViewAll && (
            <button
              onClick={onViewAll}
              className="group flex items-center gap-2 px-5 py-2.5 rounded-xl border border-blue-500/40 bg-blue-500/5 text-blue-300 text-sm font-semibold hover:bg-blue-500/10 hover:border-blue-400 transition-all shrink-0"
            >
              <span>Browse everything</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          )}
        </div>

        {/* Category pills — rounded pills with icons, matching reference design */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {displayCategories.map((cat) => {
            const isSelected = selectedCategory === cat.name || (selectedCategory === 'all' && cat.slug === 'all')
            const pill = CATEGORY_PILLS.find((p) => p.slug === cat.slug || p.name === cat.name)
            const Icon = pill?.icon || LayoutGrid
            const catHref = `/${ROUTE_BY_NAME[cat.name] || cat.slug || ''}`

            return (
              <a
                key={cat.slug}
                id={`cat-card-${cat.slug.replace(/\s+/g, '-').toLowerCase()}`}
                href={catHref}
                onClick={(e) => {
                  e.preventDefault()
                  onSelectCategory(cat.name || 'all')
                }}
                className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-center transition-all duration-300 border ${
                  isSelected
                    ? 'bg-gradient-to-br from-yellow-500/20 to-yellow-500/5 border-yellow-500/40 text-yellow-300 shadow-[0_0_20px_rgba(255,212,61,0.15)]'
                    : 'bg-blue-card/50 border-white/[0.08] text-slate-300 hover:bg-white/[0.05] hover:border-blue-400/30 hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-xs sm:text-sm font-semibold leading-none">
                  {cat.name}
                </span>
              </a>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export default CategoryNav
