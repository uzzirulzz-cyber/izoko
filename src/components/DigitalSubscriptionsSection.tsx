import React from 'react'
import { Zap, RefreshCw, ShieldCheck, Link, Users, CreditCard } from 'lucide-react'

/* =========================================================
   DIGITAL SUBSCRIPTIONS — HOMEPAGE SHOWCASE SECTION
   Premium #1A2129 dark aesthetic. Surfaces subscription
   products (streaming, software, AI tools) from the catalog.
   ========================================================= */

interface DigitalSubscriptionsSectionProps {
  products: any[]
  currency: string
  onAddToCart: (product: any) => void
  onQuickView: (product: any) => void
  onToggleWishlist: (product: any) => void
  isWishlisted: (id: string) => boolean
  onInstantBuy: (product: any) => void
  onViewAll: () => void
}

const SUBSCRIPTION_CATEGORIES = [
  { label: 'Streaming', icon: <svg className="w-5 h-5 text-blue-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 00-2-2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2z"/><polyline points="12 17 16 12 8 12"/></svg> },
  { label: 'Software', icon: <svg className="w-5 h-5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg> },
  { label: 'AI Tools', icon: <svg className="w-5 h-5 text-purple-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg> },
]

export const DigitalSubscriptionsSection: React.FC<DigitalSubscriptionsSectionProps> = ({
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
      id="digital-subscriptions"
      className="w-full py-12 bg-[var(--pb-card)] border-y border-white/[0.04]"
    >
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 mb-3">
              <Zap className="w-4 h-4 text-blue-400" />
              <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.2em] text-blue-400/90">
                Digital Subscriptions
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Premium Subscriptions
            </h2>
            <p className="text-sm text-slate-400 mt-2 max-w-xl">
              Streaming services, AI tools, productivity software and premium
              digital memberships — instant activation, delivered to your account.
            </p>
          </div>
          <button
            onClick={onViewAll}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-blue-500/30 bg-blue-500/5 text-blue-300 text-sm font-semibold hover:bg-blue-500/10 hover:border-blue-500/50 transition-all shrink-0"
          >
            <span>Browse All Subscriptions</span>
            <Link className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>

        {/* Category pills */}
        <div className="flex flex-wrap gap-2 mb-6">
          {SUBSCRIPTION_CATEGORIES.map((cat) => (
            <button
              key={cat.label}
              onClick={() => {
                // Navigate handled by parent via onViewAll or category filter
              }}
              className="px-4 py-2 rounded-full text-xs font-semibold bg-[var(--pb-surface)] border border-slate-400/15 text-slate-300 hover:text-white hover:border-blue-500/50 transition-all"
            >
              {cat.icon} {cat.label}
            </button>
          ))}
        </div>

        {/* Product grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {products.slice(0, 12).map((product) => (
            <div
              key={`sub-${product.id}`}
              className="group relative rounded-xl bg-[var(--pb-surface)] border border-slate-400/15 overflow-hidden hover:border-blue-500/40 hover:shadow-[0_12px_40px_-12px_rgba(0,0,0,0.6)] transition-all cursor-pointer"
              onClick={() => onQuickView(product)}
            >
              <div className="aspect-[4/5] bg-[var(--pb-deep)] relative overflow-hidden">
                <img
                  src={product.image || '/playbeat-logo.png'}
                  alt={product.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute top-2 left-2 px-2 py-0.5 rounded text-[9px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  Subscription
                </div>
                <div className="absolute bottom-2 left-2 right-2 flex justify-between items-end">
                  <span className="px-2 py-1 rounded bg-black/60 backdrop-blur text-[10px] font-bold text-white">
                    {product.deliveryType?.includes('Instant') ? 'Instant' : 'Auto'}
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
                <h4 className="font-semibold text-sm text-white line-clamp-1 group-hover:text-blue-400 transition-colors">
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

        {/* Assurances bar */}
        <div className="mt-8 grid grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { icon: ShieldCheck, label: 'Genuine licenses' },
            { icon: RefreshCw, label: 'Auto-renewal options' },
            { icon: Users, label: 'Family plans available' },
          ].map((item, i) => (
            <div key={i} className="flex items-center gap-2.5 p-3 rounded-xl bg-[var(--pb-surface)] border border-slate-400/10">
              <item.icon className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="text-sm text-slate-300 font-medium">{item.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default DigitalSubscriptionsSection
