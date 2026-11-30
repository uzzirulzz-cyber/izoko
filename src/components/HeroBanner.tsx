import React, { useRef, useState } from 'react'
import { ShieldCheck, Zap, Award, Headphones, ShoppingCart, ChevronRight, LayoutGrid, Play, Tv, ArrowRight } from 'lucide-react'

interface HeroBannerProps {
  onExploreProducts: () => void
  onExploreSubscriptions: () => void
  onBrowseCategories?: () => void
}

/**
 * HeroBanner — matches the PlayBeat.digital reference storefront design.
 * Deep blue glowing globe/network background, headline "Your World of
 * Digital Possibilities", trust badges row, yellow CTA buttons, and the
 * large PlayBeat logo on the right side.
 */
export const HeroBanner: React.FC<HeroBannerProps> = ({
  onExploreProducts,
  onBrowseCategories,
}) => {
  const stageRef = useRef<HTMLDivElement>(null)
  const [tilt, setTilt] = useState('')

  const handleTilt = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = stageRef.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = el.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width - 0.5
    const y = (e.clientY - rect.top) / rect.height - 0.5
    setTilt(`rotateY(${(x * 8).toFixed(2)}deg) rotateX(${-y * 6}.toFixed(2)}deg)`)
  }

  return (
    <section className="relative overflow-hidden bg-[var(--pb-deep)] border-b border-blue-500/10">
      {/* Deep blue glowing globe / network background — reference design */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-0 left-0 w-full h-full opacity-40" style={{ backgroundImage: 'radial-gradient(circle at 50% 0%, rgba(59,130,246,0.15), transparent 60%)' }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-blue-600/20 blur-[120px] rounded-full -z-10" />
        <div className="absolute top-1/4 right-1/4 w-[500px] h-[300px] bg-indigo-500/15 blur-[100px] rounded-full -z-10" />
        <div className="absolute bottom-0 left-1/3 w-[600px] h-[300px] bg-blue-500/10 blur-[120px] rounded-full -z-10" />
      </div>

      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-12 lg:py-16 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-10 items-center">
          {/* ============ Left — narrative ============ */}
          <div>
            {/* Eyebrow */}
            <div className="flex items-center gap-3 mb-4">
              <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-yellow-400/90 font-semibold">
                PREMIUM DIGITAL PRODUCTS &amp; SUBSCRIPTIONS
              </span>
            </div>

            {/* H1 */}
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.05] mb-6">
              Your World of
              <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-orange-400 to-pink-500">
                Digital Possibilities
              </span>
            </h1>

            {/* Category tagline */}
            <p className="text-sm sm:text-base text-slate-300 font-medium mb-8 flex flex-wrap items-center gap-x-3 gap-y-2">
              {[ 'Movies', 'Streaming', 'Software', 'Games', 'Gadgets' ].map((c, i) => (
                <React.Fragment key={c}>
                  {i > 0 && <span className="text-blue-400/60 not-italic">•</span>}
                  <span className="text-white">{c}</span>
                </React.Fragment>
              ))}
            </p>

            {/* Trust badges */}
            <div className="flex flex-wrap gap-6 mb-10">
              {[
                { icon: ShieldCheck, label: 'Genuine Products', color: 'text-blue-400' },
                { icon: Zap, label: 'Instant Delivery', color: 'text-yellow-400' },
                { icon: Award, label: 'Best Rates', color: 'text-emerald-400' },
                { icon: Headphones, label: '24/7 Support', color: 'text-purple-400' },
              ].map((t, i) => (
                <div key={i} className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-lg bg-black/40 border border-white/10 flex items-center justify-center ${t.color}`}>
                    <t.icon className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-semibold text-white">
                    {t.label}
                  </span>
                </div>
              ))}
            </div>

            {/* CTAs */}
            <div className="flex flex-wrap gap-4">
              <button
                id="hero-explore-products-btn"
                onClick={onExploreProducts}
                className="group flex items-center gap-2 px-8 py-4 rounded-xl bg-gradient-to-b from-[#FFD43D] to-[#F6A700] text-slate-950 font-extrabold text-sm shadow-[0_10px_30px_rgba(255,212,61,0.35)] hover:-translate-y-0.5 active:scale-[0.98] transition-all"
              >
                <ShoppingCart className="w-5 h-5" />
                Explore Products
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
              <button
                id="hero-browse-categories-btn"
                onClick={onBrowseCategories}
                className="flex items-center gap-2 px-8 py-4 rounded-xl border border-blue-500/50 bg-blue-500/10 text-blue-300 font-bold text-sm hover:bg-blue-500/20 hover:border-blue-400 transition-all"
              >
                <LayoutGrid className="w-5 h-5" />
                Browse Categories
              </button>
            </div>
          </div>

          {/* ============ Right — PlayBeat logo + devices ============ */}
          <div className="relative flex justify-center items-center">
            <div
              ref={stageRef}
              className="relative w-full max-w-[520px] aspect-[1/1] flex items-center justify-center"
              style={tilt ? { transform: tilt } : undefined}
              onMouseMove={handleTilt}
              onMouseLeave={() => setTilt('')}
            >
              {/* PlayBeat logo — large central mark */}
              <div className="relative z-10 flex items-center justify-center">
                <div className="w-40 h-40 sm:w-56 sm:h-56 relative">
                  <div className="absolute inset-0 bg-gradient-to-tr from-blue-500 to-indigo-600 rounded-3xl blur-2xl opacity-60 animate-pulse" />
                  <div className="relative w-full h-full flex items-center justify-center">
                    <div className="w-24 h-24 sm:w-32 sm:h-32 bg-gradient-to-tr from-blue-400 to-indigo-600 rounded-2xl shadow-[0_0_40px_rgba(59,130,246,0.6)] flex items-center justify-center border border-white/20">
                      <Play className="w-12 h-12 text-white ml-1" />
                    </div>
                  </div>
                </div>
                <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-center">
                  <span className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-white to-blue-400 tracking-tighter">
                    PLAYBEAT
                  </span>
                  <span className="text-xs font-mono text-blue-400/70 tracking-widest mt-1">
                    DIGITAL
                  </span>
                </div>
              </div>

              {/* Device accents around logo */}
              <div className="absolute -bottom-8 right-0 w-48 h-32 bg-blue-900/30 border border-blue-500/20 rounded-2xl blur-md shadow-[0_0_50px_rgba(59,130,246,0.3)]" />
              <div className="absolute top-0 left-0 w-40 h-24 bg-indigo-900/30 border border-blue-500/20 rounded-2xl blur-md" />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default HeroBanner
