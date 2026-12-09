import React from 'react'
import { ArrowRight, BadgeCheck, KeyRound, Truck, Zap } from 'lucide-react'
import { Product, CurrencyCode } from '../types'
import { ProductCard } from './ProductCard'

/* =========================================================
   ELECTRONIC FIRST — SUPPLIER COLLECTION
   Real, synced catalogue only. Renders nothing when the
   supplier feed has produced no visible products, so the
   storefront can never show invented supplier inventory.
   Palette: #1A2129 surface per the approved dark brief.
   ========================================================= */

interface ElectronicFirstShowcaseProps {
  products: Product[]
  currency: CurrencyCode
  onAddToCart: (product: Product) => void
  onQuickView: (product: Product) => void
  onToggleWishlist: (product: Product) => void
  isWishlisted: (id: string) => boolean
  onInstantBuy: (product: Product) => void
  onViewAll: () => void
}

const ASSURANCES = [
  { icon: BadgeCheck, label: 'Genuine supplier keys' },
  { icon: Zap, label: 'Instant automated delivery' },
  { icon: KeyRound, label: 'Delivered to your account' },
  { icon: Truck, label: 'Direct Electronic First fulfilment' },
]

export const ElectronicFirstShowcase: React.FC<ElectronicFirstShowcaseProps> = ({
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
      id="electronic-first-collection"
      className="w-full py-8 bg-[#1A2129] border-y border-white/[0.06]"
    >
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
          <div>
            <span className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.18em] text-amber-300/90">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_currentColor]" />
              Digital Products · Electronic First
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1.5 text-white">
              Genuine <span className="pb-blue-heading">Digital Products</span>
            </h2>
            <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
              Game keys, gift cards, gaming subscriptions and security software sourced directly from
              Electronic First — synced live, priced in PKR, and delivered automatically after payment.
            </p>
          </div>
          <button
            onClick={onViewAll}
            className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-amber-300 hover:text-amber-200 transition group shrink-0"
          >
            <span>Browse the collection</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
          {products.map((product) => (
            <ProductCard
              key={`ef-${product.id}`}
              product={product}
              currency={currency}
              onAddToCart={onAddToCart}
              onQuickView={onQuickView}
              onToggleWishlist={onToggleWishlist}
              isWishlisted={isWishlisted(product.id)}
              onInstantBuy={onInstantBuy}
            />
          ))}
        </div>

        <ul className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {ASSURANCES.map((item) => (
            <li
              key={item.label}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]"
            >
              <item.icon className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-[11px] sm:text-xs font-semibold text-white/85">{item.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default ElectronicFirstShowcase
