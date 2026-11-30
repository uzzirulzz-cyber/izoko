import React from 'react'
import { Briefcase, CreditCard, Zap, ShieldCheck, Link } from 'lucide-react'

/* =========================================================
   BUSINESS PRODUCTS — HOMEPAGE SHOWCASE SECTION
   Premium #1A2129 dark aesthetic. Surfaces business-grade
   digital products (software licenses, SaaS, enterprise tools).
   ========================================================= */

interface BusinessProductsSectionProps {
  products: any[]
  currency: string
  onAddToCart: (product: any) => void
  onQuickView: (product: any) => void
  onToggleWishlist: (product: any) => void
  isWishlisted: (id: string) => boolean
  onInstantBuy: (product: any) => void
  onViewAll: () => void
}

const BUSINESS_BADGES = [
  { label: 'Business Licenses', color: 'blue-400' },
  { label: 'SaaS Subscriptions', color: 'emerald-400' },
  { label: 'Enterprise Tools', color: 'purple-400' },
]

export const BusinessProductsSection: React.FC<BusinessProductsSectionProps> = ({
  products,
  currency,
  onAddToCart,
  onQuickView,
  onToggleWishlist,
  isWishlisted,
  onInstantBuy,
  onViewAll,
}) => {
  if (!products.length) return null

  return (
    <section
      id="business-products"
      className="w-full py-12 bg-[var(--pb-canvas)] border-y border-white/[0.06] relative overflow-hidden"
    >
      {/* Ambient glow */}
      <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[300px] bg-blue-500/8 blur-[120px] rounded-full -z-10" />

      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 mb-3">
              <Briefcase className="w-4 h-4 text-amber-400" />
              <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.2em] text-amber-400/90">
                Business Products
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Business &amp; Enterprise
            </h2>
            <p className="text-sm text-slate-400 mt-2 max-w-xl">
              Professional software licenses, SaaS subscriptions and enterprise
              digital tools for teams and businesses. Volume pricing available.
            </p>
          </div>
          <button
            onClick={onViewAll}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 text-amber-300 text-sm font-semibold hover:bg-amber-500/10 hover:border-amber-500/50 transition-all shrink-0"
          >
            <span>Explore Business Catalog</span>
            <Link className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>

        {/* Business category badges */}
        <div className="flex flex-wrap gap-2 mb-6">
          {BUSINESS_BADGES.map((badge) => (
            <button
              key={badge.label}
              className={`px-4 py-2 rounded-full text-xs font-semibold bg-[var(--pb-surface)] border border-slate-400/15 text-slate-300 hover:text-white hover:border-${badge.color}/50 transition-all`}
            >
              {badge.label}
            </button>
          ))}
        </div>

        {/* Product grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {products.slice(0, 12).map((product) => (
            <div
              key={`biz-${product.id}`}
              className="group relative rounded-xl bg-[var(--pb-surface)] border border-slate-400/15 overflow-hidden hover:border-amber-500/40 hover:shadow-[0_12px_40px_-12px_rgba(0,0,0,0.6)] transition-all cursor-pointer"
              onClick={() => onQuickView(product)}
            >
              <div className="aspect-[4/5] bg-[var(--pb-deep)] relative overflow-hidden">
                <img
                  src={product.image || '/playbeat-logo.png'}
                  alt={product.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute top-2 left-2 px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  Business
                </div>
                <div className="absolute bottom-2 left-2 right-2 flex justify-between items-end">
                  <span className="px-2 py-1 rounded bg-black/60 backdrop-blur text-[10px] font-bold text-white">
                    Commercial
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      onAddToCart(product)
                    }}
                    className="w-8 h-8 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity hover:scale-110 shadow-lg"
                    aria-label="Add to cart"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="px-3 py-3">
                <h4 className="font-semibold text-sm text-white line-clamp-1 group-hover:text-amber-400 transition-colors">
                  {product.name}
                </h4>
                <p className="text-[10px] text-slate-500 mt-1 line-clamp-2">{product.shortDescription || product.category}</p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-bold text-sm text-white">
                    {typeof product.price === 'number' ? product.price.toLocaleString() : product.price}
                  </span>
                  {product.originalPrice && Number(product.originalPrice) > Number(product.price) ? (
                    <span className="text-[10px] text-slate-500 line-through">
                      {product.originalPrice.toLocaleString()}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Business assurances */}
        <div className="mt-8 flex flex-wrap gap-4 md:gap-8 text-sm">
          {[
            { icon: ShieldCheck, label: 'Commercial licensing' },
            { icon: CreditCard, label: 'Volume pricing' },
            { icon: Zap, label: 'Instant delivery' },
          ].map((item, i) => (
            <div key={i} className="flex items-center gap-2">
              <item.icon className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-slate-300 font-medium">{item.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default BusinessProductsSection
