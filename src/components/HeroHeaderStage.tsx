import React, { forwardRef, useEffect, useState } from 'react'
import {
  Search,
  Heart,
  ShoppingCart,
  User,
  Home,
  Gift,
  Gamepad2,
  Monitor,
  Shield,
  Tv,
  Tag,
  LayoutGrid,
  Flame,
  BadgePercent,
  ArrowRight,
  Zap,
} from 'lucide-react'

/**
 * HeroHeaderStage v2 — real-DOM header + hero (2026-12-10 restructure).
 *
 * The previous hero was ONE baked artwork (hero_header_v3.webp) with
 * invisible hotspots — projector, IPTV and business-services pills were
 * painted into the pixels and could not be removed without regenerating
 * the art. Per the owner's 3-section directive the stage is now genuine
 * markup: approved nav pills only (digital products categories, pricing,
 * live streaming global), functional search/cart controls and CSS glow
 * artwork. The hydration-replica LCP flow is unchanged —
 * scripts/generate-hero-replica.tsx renders THIS component at build time.
 */

interface HeroHeaderStageProps {
  searchQuery: string
  onSearchChange: (q: string) => void
  onNavigate: (path: string) => void
  onNavigateHome: () => void
  onSelectCategory: (category: string) => void
  onOpenCart: () => void
  onOpenWishlist: () => void
  onOpenAuth: () => void
  onOpenAccountTab: (tab: 'profile' | 'orders' | 'subscriptions' | 'library' | 'wishlist' | 'settings') => void
  user: { name: string; email: string } | null
  onOpenOffers: () => void
  onOpenTrending: () => void
  onOpenBestValue: () => void
  onSearchSubmit: () => void
  onExploreProducts: () => void
  onBrowseCategories: () => void
  cartCount: number
  wishlistCount: number
  /** sr-only H1 timing for the hydrated-replica path (single-H1 SEO rule). */
  deferSrH1?: boolean
}

const CATEGORY_OPTIONS: { value: string; label: string; path?: string }[] = [
  { value: '', label: 'All Categories' },
  { value: 'gift-cards', label: 'Gift Cards', path: '/gift-cards' },
  { value: 'gaming', label: 'Gaming', path: '/gaming' },
  { value: 'pc-games', label: 'PC Games', path: '/pc-games' },
  { value: 'vpn-security', label: 'VPN & Security', path: '/vpn-security' },
]

export const HeroHeaderStage = forwardRef<HTMLDivElement, HeroHeaderStageProps>(
  (
    {
      searchQuery,
      onSearchChange,
      onNavigate,
      onNavigateHome,
      onSelectCategory,
      onOpenCart,
      onOpenWishlist,
      onOpenAuth,
      onOpenAccountTab,
      user,
      onOpenOffers,
      onOpenTrending,
      onOpenBestValue,
      onSearchSubmit,
      onExploreProducts,
      onBrowseCategories,
      cartCount,
      wishlistCount,
      deferSrH1 = false,
    },
    stageRef
  ) => {
    const [category, setCategory] = useState('')
    const [showSrH1, setShowSrH1] = useState(!deferSrH1)
    useEffect(() => {
      if (deferSrH1) setShowSrH1(true)
    }, [deferSrH1])

    const pills: { label: string; icon: React.ReactNode; go: () => void }[] = [
      { label: 'Home', icon: <Home className="h-3.5 w-3.5" />, go: onNavigateHome },
      { label: 'Gift Cards', icon: <Gift className="h-3.5 w-3.5" />, go: () => onNavigate('/gift-cards') },
      { label: 'Gaming', icon: <Gamepad2 className="h-3.5 w-3.5" />, go: () => onNavigate('/gaming') },
      { label: 'PC Games', icon: <Monitor className="h-3.5 w-3.5" />, go: () => onNavigate('/pc-games') },
      { label: 'VPN & Security', icon: <Shield className="h-3.5 w-3.5" />, go: () => onNavigate('/vpn-security') },
      { label: 'Live Streaming Global', icon: <Tv className="h-3.5 w-3.5" />, go: () => onNavigate('/live-tv') },
      { label: 'Pricing', icon: <Tag className="h-3.5 w-3.5" />, go: () => onNavigate('/pricing') },
      { label: 'All Products', icon: <LayoutGrid className="h-3.5 w-3.5" />, go: () => onSelectCategory('all') },
      { label: 'Trending', icon: <Flame className="h-3.5 w-3.5" />, go: onOpenTrending },
      { label: 'Deals', icon: <BadgePercent className="h-3.5 w-3.5" />, go: onOpenOffers },
      { label: 'Best Value', icon: <ArrowRight className="h-3.5 w-3.5" />, go: onOpenBestValue },
    ]

    const submitSearch = (e?: React.FormEvent) => {
      e?.preventDefault()
      onSearchSubmit()
    }
    const selectedCategory = CATEGORY_OPTIONS.find((o) => o.value === category)

    const pillCls =
      'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-amber-300/40 hover:bg-white/[0.09] hover:text-white'

    return (
      <div className="pbhs-scroll relative w-full overflow-x-auto bg-[#000b1d] [scrollbar-width:none]">
        <main
          ref={stageRef}
          className="pbhs-stage relative w-full overflow-hidden bg-gradient-to-b from-[#020817] via-[#04102b] to-[#000b1d]"
        >
          {/* ambient glow artwork (pure CSS — no baked product imagery) */}
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute -top-28 left-[6%] h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />
            <div className="absolute top-4 right-[4%] h-96 w-96 rounded-full bg-sky-500/10 blur-3xl" />
            <div className="absolute bottom-[-40px] left-[38%] h-72 w-72 rounded-full bg-blue-600/10 blur-3xl" />
          </div>

          {showSrH1 && <h1 className="sr-only">PlayBeat Digital — Your World of Digital Possibilities</h1>}

          {/* ===== Utility bar ===== */}
          <div className="relative z-20 mx-auto flex max-w-[1600px] flex-wrap items-center justify-end gap-x-4 gap-y-1 px-4 pt-2.5 text-[11px] font-medium text-slate-400 sm:px-6">
            <button type="button" onClick={() => onNavigate('/contact')} className="transition hover:text-amber-300">Help Center</button>
            <button type="button" onClick={() => onOpenAccountTab('orders')} className="transition hover:text-amber-300">Track Order</button>
            <button type="button" onClick={() => onNavigate('/contact')} className="transition hover:text-amber-300">Contact</button>
            <span className="text-slate-600">|</span>
            <span>PKR</span>
            <span>English</span>
          </div>

          {/* ===== Header main row: brand · search · actions ===== */}
          <div className="relative z-20 mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6">
            <button
              type="button"
              onClick={onNavigateHome}
              aria-label="PlayBeat Digital home"
              className="flex shrink-0 items-center gap-2.5"
            >
              <img src="/playbeat-logo-800.webp" alt="PlayBeat Digital logo" className="h-10 w-10 object-contain" />
              <span className="hidden text-lg font-extrabold tracking-tight text-white sm:block">
                Playbeat<span className="text-amber-400">Digital</span>
              </span>
            </button>

            <form role="search" onSubmit={submitSearch} className="flex min-w-0 flex-1 items-stretch">
              <div className="pbhs-s">
                <input
                  id="header-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search game keys, gift cards, subscriptions…"
                  aria-label="Search products"
                  autoComplete="off"
                />
              </div>
              <label className="pbhs-c relative hidden shrink-0 items-center md:flex">
                <select
                  aria-label="Category"
                  value={category}
                  onChange={(e) => {
                    const v = e.target.value
                    setCategory(v)
                    const opt = CATEGORY_OPTIONS.find((o) => o.value === v)
                    if (opt?.path) onNavigate(opt.path)
                    else if (v === '') onSelectCategory('all')
                  }}
                  className="h-[42px] w-[150px] appearance-none rounded-none border-y-1 border-r-1 border-slate-400/25 bg-[#0A122E] px-3 text-xs font-semibold text-slate-200 outline-none transition hover:border-slate-300/40"
                >
                  {CATEGORY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {category !== '' && (
                  <span className="pointer-events-none absolute left-3 text-xs font-semibold text-white">{selectedCategory?.label}</span>
                )}
              </label>
              <button
                type="submit"
                aria-label="Search"
                className="grid w-12 shrink-0 place-items-center rounded-r-xl bg-amber-400 text-slate-950 transition hover:bg-amber-300"
              >
                <Search className="h-4 w-4" strokeWidth={2.4} />
              </button>
            </form>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={onOpenWishlist}
                aria-label="Wishlist"
                className="relative grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition hover:text-amber-300"
              >
                <Heart className="h-4.5 w-4.5" />
                {wishlistCount > 0 && (
                  <span className="pbhs-badge" aria-label={`${wishlistCount} items in wishlist`}>
                    {wishlistCount > 99 ? '99+' : wishlistCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => (user ? onOpenAccountTab('profile') : onOpenAuth())}
                className="flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-slate-200 transition hover:border-amber-300/40 hover:text-white"
              >
                <User className="h-4 w-4" />
                <span className="hidden sm:inline">{user ? user.name.split(' ')[0] || 'Account' : 'Sign In'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenCart}
                aria-label="Cart"
                className="relative grid h-10 w-10 place-items-center rounded-xl bg-amber-400/15 text-amber-300 transition hover:bg-amber-400/25"
              >
                <ShoppingCart className="h-4.5 w-4.5" />
                {cartCount > 0 && (
                  <span className="pbhs-badge" aria-label={`${cartCount} items in cart`}>
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* ===== Nav pill strip — approved sections only ===== */}
          <nav
            aria-label="Store sections"
            className="relative z-20 mx-auto flex max-w-[1600px] items-center gap-2 overflow-x-auto px-4 pb-2 sm:px-6 [scrollbar-width:none]"
          >
            {pills.map((p) => (
              <button key={p.label} type="button" className={pillCls} onClick={p.go}>
                {p.icon}
                <span>{p.label}</span>
              </button>
            ))}
          </nav>

          {/* ===== Hero copy + CTAs ===== */}
          <div className="relative z-20 mx-auto grid max-w-[1600px] items-center gap-6 px-4 pb-9 pt-4 sm:px-6 lg:grid-cols-[1.5fr_1fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300">
                <Zap className="h-3 w-3" />
                Electronic First · Direct supplier
              </span>
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                Premium digital products,{' '}
                <span className="bg-gradient-to-r from-amber-300 to-sky-400 bg-clip-text text-transparent">
                  delivered instantly
                </span>
              </h2>
              <p className="mt-3 max-w-xl text-sm text-slate-400 sm:text-base">
                Game keys, gift cards, gaming subscriptions and security software — sourced
                directly from Electronic First and delivered to your inbox in seconds.
                Genuine products, worldwide support, PKR-friendly pricing.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onExploreProducts}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(255,193,7,0.35)] transition hover:from-amber-300 hover:to-amber-400"
                >
                  Shop Now
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onBrowseCategories}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-6 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-sky-400/40 hover:text-white"
                >
                  Explore Categories
                </button>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-500">
                <span>Instant delivery</span>
                <span className="text-slate-700">·</span>
                <span>Secure payments</span>
                <span className="text-slate-700">·</span>
                <span>Worldwide keys</span>
                <span className="text-slate-700">·</span>
                <span>Warranty on every order</span>
              </div>
            </div>

            {/* ===== Technology ecosystem card ===== */}
            <div className="hidden justify-end lg:flex">
              <div
                aria-label="Technology ecosystem: Amazon Web Services, Amazon Bedrock and OpenAI"
                className="flex items-center gap-2.5 rounded-2xl border border-amber-300/25 bg-[#071329]/90 px-4 py-3 shadow-[0_8px_30px_rgba(0,0,0,0.4)] backdrop-blur-md"
              >
                <span className="pr-1 text-[8px] font-bold uppercase tracking-[0.16em] text-amber-200/80">Powered by technology</span>
                <a href="https://aws.amazon.com/" target="_blank" rel="noopener noreferrer" aria-label="Amazon Web Services official website" title="Amazon Web Services" className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-white/10">
                  <img src="https://cdn.simpleicons.org/amazonaws/FF9900" alt="" className="h-4 w-4 object-contain" loading="lazy" />
                  <span className="text-[10px] font-extrabold tracking-tight text-white">AWS</span>
                </a>
                <span className="h-5 w-px bg-white/15" />
                <a href="https://aws.amazon.com/bedrock/" target="_blank" rel="noopener noreferrer" aria-label="Amazon Bedrock official website" title="Amazon Bedrock" className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-white/10">
                  <span className="grid h-4 w-4 place-items-center rounded bg-amber-400/15 text-[10px] font-black text-amber-300">B</span>
                  <span className="text-[10px] font-bold text-white">Bedrock</span>
                </a>
                <span className="h-5 w-px bg-white/15" />
                <a href="https://openai.com/" target="_blank" rel="noopener noreferrer" aria-label="OpenAI official website" title="OpenAI" className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-white/10">
                  <img src="https://cdn.simpleicons.org/openai/FFFFFF" alt="" className="h-4 w-4 object-contain" loading="lazy" />
                  <span className="text-[10px] font-bold text-white">OpenAI</span>
                </a>
              </div>
            </div>
          </div>
        </main>
      </div>
    )
  }
)

HeroHeaderStage.displayName = 'HeroHeaderStage'
