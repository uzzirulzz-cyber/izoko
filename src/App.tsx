import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react'
import { Header } from './components/Header'
import { HeroHeaderStage } from './components/HeroHeaderStage'
import { CategoryNav } from './components/CategoryNav'
import { ProductCard } from './components/ProductCard'
import { LayoutGrid } from 'lucide-react'
import { QuickViewModal } from './components/QuickViewModal'
import { CartDrawer } from './components/CartDrawer'
import { Footer } from './components/Footer'

/* ============================================================
 * PERFORMANCE — route-level & component-level code splitting
 * (production performance task §2/§3/§4)
 *
 * The storefront must only download what the active page needs.
 * Everything below is loaded on demand:
 *   • /admin + /crm gates   → their own chunks (AdminInsightsView was
 *     already lazy; the login gates join it)
 *   • full-page routes      → checkout, account, order, invoice,
 *     download, policy/contact/about, 404, services pages, CRM,
 *     compare/spec-matrix
 *   • below-the-fold home   → projector showcase, CMS sections, FAQ,
 *     trust/why-choose/CTA/sections, app-download section — also
 *     mounted only when scrolled near (DeferredMount), so their
 *     render + data work never competes with the hero LCP
 *   • hidden overlays       → auth modal, wishlist/account drawers,
 *     support widget, PWA chip, consent banner, ad slot — code
 *     arrives during idle time, invisible null fallback
 *
 * Kept EAGER on purpose (LCP/purchase path must never wait):
 * Header, HeroHeaderStage, CategoryNav, ProductCard, QuickViewModal
 * (product detail = funnel), CartDrawer, Footer.
 *
 * SEO safety: route metadata is applied by App's own route effect
 * (applyRouteSeo below) and every public URL is server-prerendered,
 * so lazy route components cannot affect indexability.
 * ============================================================ */
const AdminInsightsView = lazy(() =>
  import('./components/AdminInsightsView').then((m) => ({ default: m.AdminInsightsView }))
)
const AdminLoginPage = lazy(() =>
  import('./components/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
)
const AdminLogin = lazy(() =>
  import('./components/AdminLogin').then((m) => ({ default: m.AdminLogin }))
)
const PolicyPage = lazy(() =>
  import('./components/PolicyPage').then((m) => ({ default: m.PolicyPage }))
)
const ContactPage = lazy(() =>
  import('./components/ContactPage').then((m) => ({ default: m.ContactPage }))
)
const AboutPage = lazy(() =>
  import('./components/AboutPage').then((m) => ({ default: m.AboutPage }))
)
const NotFound = lazy(() =>
  import('./components/NotFound').then((m) => ({ default: m.NotFound }))
)
const ResetPasswordPage = lazy(() =>
  import('./components/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
)
const VerifyEmailPage = lazy(() =>
  import('./components/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage }))
)
const OrderResultPage = lazy(() =>
  import('./components/OrderResultPage').then((m) => ({ default: m.OrderResultPage }))
)
const AccountPage = lazy(() =>
  import('./components/AccountPage').then((m) => ({ default: m.AccountPage }))
)
const CheckoutPage = lazy(() =>
  import('./components/CheckoutPage').then((m) => ({ default: m.CheckoutPage }))
)
const InvoicePage = lazy(() =>
  import('./components/InvoicePage').then((m) => ({ default: m.InvoicePage }))
)
const DownloadPage = lazy(() =>
  import('./components/app/DownloadPage').then((m) => ({ default: m.DownloadPage }))
)
const CRMApp = lazy(() =>
  import('./components/crm/CRMApp').then((m) => ({ default: m.CRMApp }))
)
const ServicesPage = lazy(() =>
  import('./components/services/ServicesPage').then((m) => ({ default: m.ServicesPage }))
)
const LiveTVPage = lazy(() =>
  import('./components/LiveTVPage').then((m) => ({ default: m.LiveTVPage }))
)
const ServiceDetailPage = lazy(() =>
  import('./components/services/ServiceDetailPage').then((m) => ({ default: m.ServiceDetailPage }))
)
const ServiceRequestPage = lazy(() =>
  import('./components/services/ServiceRequestPage').then((m) => ({ default: m.ServiceRequestPage }))
)
const ServicesPortfolioPage = lazy(() =>
  import('./components/services/ServicesPortfolioPage').then((m) => ({ default: m.ServicesPortfolioPage }))
)
const ProjectorSpecMatrix = lazy(() =>
  import('./components/ProjectorSpecMatrix').then((m) => ({ default: m.ProjectorSpecMatrix }))
)
// --- below-the-fold homepage sections (lazy code + deferred mount) ---
const SmartProjectorShowcase = lazy(() =>
  import('./components/SmartProjectorShowcase').then((m) => ({ default: m.SmartProjectorShowcase }))
)
const CmsHomepageSections = lazy(() =>
  import('./components/CmsHomepageSections').then((m) => ({ default: m.CmsHomepageSections }))
)
const FAQSection = lazy(() =>
  import('./components/FAQSection').then((m) => ({ default: m.FAQSection }))
)
const TrustFeatures = lazy(() =>
  import('./components/TrustFeatures').then((m) => ({ default: m.TrustFeatures }))
)
const AppDownloadSection = lazy(() =>
  import('./components/app/AppDownloadSection').then((m) => ({ default: m.AppDownloadSection }))
)
const PremiumAccessBanner = lazy(() =>
  import('./components/StorefrontShowcaseSections').then((m) => ({ default: m.PremiumAccessBanner }))
)
const StatsBar = lazy(() =>
  import('./components/StorefrontShowcaseSections').then((m) => ({ default: m.StatsBar }))
)
const WhyChoosePlayBeat = lazy(() =>
  import('./components/StorefrontShowcaseSections').then((m) => ({ default: m.WhyChoosePlayBeat }))
)
const LevelUpCta = lazy(() =>
  import('./components/StorefrontShowcaseSections').then((m) => ({ default: m.LevelUpCta }))
)

const ElectronicFirstShowcase = lazy(() =>
  import('./components/ElectronicFirstShowcase').then((m) => ({ default: m.ElectronicFirstShowcase }))
)
const DigitalSubscriptionsSection = lazy(() =>
  import('./components/DigitalSubscriptionsSection').then((m) => ({ default: m.DigitalSubscriptionsSection }))
)
const BusinessProductsSection = lazy(() =>
  import('./components/BusinessProductsSection').then((m) => ({ default: m.BusinessProductsSection }))
)
const LiveTVSection = lazy(() =>
  import('./components/LiveTVSection').then((m) => ({ default: m.LiveTVSection }))
)
const FlashDealsBanner = lazy(() =>
  import('./components/FlashDealsBanner').then((m) => ({ default: m.FlashDealsBanner }))
)
// --- hidden overlays / floating widgets (code-split, null fallback) ---
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
)
const WishlistDrawer = lazy(() =>
  import('./components/WishlistDrawer').then((m) => ({ default: m.WishlistDrawer }))
)
const AccountDrawer = lazy(() =>
  import('./components/AccountDrawer').then((m) => ({ default: m.AccountDrawer }))
)
const LiveSupportWidget = lazy(() =>
  import('./components/LiveSupportWidget').then((m) => ({ default: m.LiveSupportWidget }))
)
const InstallPwaChip = lazy(() =>
  import('./components/app/InstallPwaChip').then((m) => ({ default: m.InstallPwaChip }))
)
const ConsentBanner = lazy(() =>
  import('./components/ConsentBanner').then((m) => ({ default: m.ConsentBanner }))
)
const AdSlot = lazy(() =>
  import('./components/AdSlot').then((m) => ({ default: m.AdSlot }))
)

// Full-page Suspense fallback — same dark spinner language the admin console
// already uses, so route loads look intentional and identical in style.
const ROUTE_FALLBACK = (
  <div className="min-h-screen flex items-center justify-center bg-[var(--pb-canvas)] text-zinc-300">
    <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
  </div>
)

/**
 * DeferredMount — renders `children` only when the placeholder is within
 * 500px of the viewport (IntersectionObserver). Below-the-fold homepage
 * sections therefore cost ZERO render/main-thread work (and AppDownload's
 * background video zero bytes) until the visitor actually scrolls toward
 * them, which is what makes the hero paint fast on mobile. The wrapper is
 * a plain block-level div so the surrounding layout (e.g. `space-y-8` on
 * <main>) is untouched, and sections mount BEFORE they can be seen, so no
 * visible layout shift is introduced.
 */
function DeferredMount({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near) return
    const el = hostRef.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: '500px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [near])
  return (
    <div ref={hostRef} className={className}>
      {near ? children : null}
    </div>
  )
}

// Below-the-fold lazy section = deferred mount + null Suspense (invisible
// while its chunk loads, because the placeholder is off-screen anyway).
// Used ONLY for sections with real deferred cost: image-heavy showcase,
// CMS sections (their own API fetch) and the app section (background video).
function DeferredSection({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <DeferredMount className={className}>
      <Suspense fallback={null}>{children}</Suspense>
    </DeferredMount>
  )
}

// Lightweight below-the-fold sections: code arrives via its own tiny lazy
// chunk but mounts immediately after load — page height stabilises early,
// no pop-in, and the growth happens below the fold so CLS is unaffected.
function LazySection({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <Suspense fallback={null}>{children}</Suspense>
    </div>
  )
}
import { PRODUCTS_CATALOG as INITIAL_PRODUCTS } from './data/products'
import { Product, CurrencyCode, CartItem, ProductVariant } from './types'
import { ensureProductSlug } from './lib/slug'
import { stripHtmlToText } from './lib/description'

// Client-side slugify for the breadcrumb category URL (kept tiny — full
// slugify lives in lib/slug.ts for product slugs)
const breadcrumbSlugify = (t: string) =>
  t.toLowerCase().trim().replace(/\s+/g, '-').replace(/&/g, 'and').replace(/[^\w-]+/g, '')
const slugify = (t: string) => breadcrumbSlugify(t || '')
import { applyRouteSeo } from './lib/seo'
import { applyProductJsonLd, applyBreadcrumbJsonLd } from './lib/seo'
import { SEO_PRESETS } from './lib/seo'
import { setHeroState, setHeroHandlers, getHeroStageEl, heroReplicaPresent } from './heroBridge'
import { initGoogleTracking, trackAddToCart, trackSearch, trackViewItem } from './lib/googleTag'
// NOTE: ConsentBanner, AdSlot, DownloadPage, AppDownloadSection,
// InstallPwaChip, InvoicePage, CmsHomepageSections, CRMApp and the four
// services pages are CODE-SPLIT via React.lazy above — no static imports.

// Route → SEO preset lookup (admin routes noindex themselves)
const SEO_PRESET_BY_ROUTE: Record<string, (typeof SEO_PRESETS)[string]> = {
  storefront: SEO_PRESETS.storefront,
  streaming: SEO_PRESETS.streaming,
  subscriptions: SEO_PRESETS.subscriptions,
  giftcards: SEO_PRESETS.giftcards,
  'gift-cards': SEO_PRESETS['gift-cards'],
  gaming: SEO_PRESETS.gaming,
  software: SEO_PRESETS.software,
  'digital-services': SEO_PRESETS.services,
  'social-media': SEO_PRESETS['social-media'],
  'web-hosting': SEO_PRESETS['web-hosting'],
  'digital-marketing': SEO_PRESETS['digital-marketing'],
  web3: SEO_PRESETS.web3,
  'live-tv': SEO_PRESETS['live-tv'],
  'smart-projectors': SEO_PRESETS['smart-projectors'],
  'smart-4k-projectors': SEO_PRESETS['smart-4k-projectors'],
  'ai-subscriptions': SEO_PRESETS['ai-subscriptions'],
  'steam-game-keys': SEO_PRESETS['steam-game-keys'],
  'windows-office': SEO_PRESETS['windows-office'],
  'creative-software': SEO_PRESETS['creative-software'],
  compare: SEO_PRESETS.compare,
  download: SEO_PRESETS.download,
  warranty: SEO_PRESETS.warranty,
  privacy: SEO_PRESETS.privacy,
  terms: SEO_PRESETS.terms,
  'refund-policy': SEO_PRESETS['refund-policy'],
  'shipping-policy': SEO_PRESETS['shipping-policy'],
  contact: SEO_PRESETS.contact,
  about: SEO_PRESETS.about,
  invoice: SEO_PRESETS.invoice,
  admin: SEO_PRESETS.admin,
  'admin-login': SEO_PRESETS['admin-login'],
  checkout: SEO_PRESETS.checkout,
  account: SEO_PRESETS.account,
  order: SEO_PRESETS.order,
  'reset-password': SEO_PRESETS['reset-password'],
  'verify-email': SEO_PRESETS['verify-email'],
  notfound: SEO_PRESETS.notfound,
}
import { Search, ArrowUpDown, CheckCircle, ArrowRight, Sparkles } from 'lucide-react'

const API_BASE = (import.meta as any).env?.VITE_API_BASE || ''

// Admin token helper — used for product CRUD sync to MongoDB
const getAdminToken = () => localStorage.getItem('playbeat_admin_token')

// ---------------------------------------------------------------------------
// ADMIN PRODUCT CRUD — explicit-confirmation writes. MongoDB is the single
// source of truth: a save either reaches the database (UI may then update
// from the returned canonical product) or the admin sees a real failure and
// retries. There is deliberately NO local-persistence fallback and NO
// automatic retry queue for product saves — the earlier queue masked
// failures (e.g. HTTP 413 from oversized base64 payloads) and silently
// discarded changes on the next catalog hydrate.
// ---------------------------------------------------------------------------

// Persist a product to MongoDB (create or update). Returns the canonical product
// from the server so the local catalog can adopt the database _id.
async function syncProductToMongo(
  product: Product,
  isNew: boolean
): Promise<{ ok: boolean; error?: string; status?: number; saved?: Product; seoWarnings?: Array<{ type: string; message: string; usedBy: Array<{ id: string; name: string; slug: string; sku: string }> }> }> {
  try {
    const token = getAdminToken()
    if (!token) {
      return {
        ok: false,
        status: 0,
        error: 'No admin session — sign in as admin to save products',
      }
    }
    const url = isNew
      ? `${API_BASE}/api/admin/products`
      : `${API_BASE}/api/admin/products/${encodeURIComponent(product._id || product.id || product.sku)}`
    const res = await fetch(url, {
      method: isNew ? 'POST' : 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      credentials: 'include',
      body: JSON.stringify(product),
    })
    const data = await res.json().catch(() => null)
    if (res.ok && data?.success) {
      return { ok: true, saved: data.product, ...(Array.isArray(data.seoWarnings) && data.seoWarnings.length ? { seoWarnings: data.seoWarnings } : {}) }
    }
    if (res.status === 401) {
      return {
        ok: false,
        status: 401,
        error: 'Admin session expired — sign in again and retry the save',
      }
    }
    return { ok: false, status: res.status, error: data?.error || `Save failed (${res.status})` }
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Backend unreachable — the product was NOT saved. Check your connection and retry.',
    }
  }
}

// Delete a product from MongoDB
async function deleteProductFromMongo(productId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = getAdminToken()
    if (!token) {
      return { ok: false, error: 'No admin session — sign in as admin to sync deletions' }
    }
    const res = await fetch(
      `${API_BASE}/api/admin/products/${encodeURIComponent(productId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      }
    )
    const data = await res.json().catch(() => null)
    if (res.ok && data?.success) return { ok: true }
    if (res.status === 401) {
      return { ok: false, error: 'Admin session expired — sign in again, then delete again' }
    }
    return { ok: false, error: data?.error || `Delete failed (${res.status})` }
  } catch {
    return { ok: false, error: 'Backend unreachable — product removed locally only' }
  }
}

type Route =
  | 'storefront'
  | 'admin-login'
  | 'admin'
  | 'crm'
  | 'privacy'
  | 'terms'
  | 'refund-policy'
  | 'shipping-policy'
  | 'warranty'
  | 'contact'
  | 'about'
  | 'streaming'
  | 'subscriptions'
  | 'giftcards'
  | 'gaming'
  | 'software'
  | 'smart-projectors'
  | 'smart-4k-projectors'
  | 'ai-subscriptions'
  | 'steam-game-keys'
  | 'windows-office'
  | 'creative-software'
  | 'compare'
  | 'download'
  | 'order'
  | 'checkout'
  | 'account'
  | 'product'
  | 'category'
  | 'invoice'
  | 'gift-cards'
  | 'services'
  | 'service-detail'
  | 'service-request'
  | 'services-portfolio'
  | 'service-package'
  | 'service-demo'
  | 'service-demos'
  | 'service-build'
  | 'service-company'
  | 'digital-services'
  | 'social-media'
  | 'web-hosting'
  | 'digital-marketing'
  | 'web3'
  | 'live-tv'
  | 'reset-password'
  | 'verify-email'
  | 'notfound'

const POLICY_ROUTES: Route[] = ['privacy', 'terms', 'refund-policy', 'shipping-policy', 'warranty', 'contact', 'compare', 'about']

// Category routes — each maps a URL slug to a product category name.
// `gift-cards` is the canonical DB-registry slug (/giftcards stays as an alias).
const CATEGORY_ROUTES: Record<string, string> = {
  'streaming': 'Streaming',
  'subscriptions': 'Subscriptions',
  'giftcards': 'Gift Cards',
  'gift-cards': 'Gift Cards',
  'gaming': 'Gaming',
  'software': 'Software',
  'smart-projectors': 'Smart Projectors',
}
const CATEGORY_ROUTE_KEYS = Object.keys(CATEGORY_ROUTES) as Route[]

// Reverse mapping: category name → URL slug
const CATEGORY_TO_SLUG: Record<string, string> = Object.entries(CATEGORY_ROUTES).reduce(
  (acc, [slug, name]) => { acc[name] = slug; return acc },
  {} as Record<string, string>
)
// Section 3 target categories live in SUBCATEGORY_ROUTES — make them
// navigable from the category cards too (real indexable URLs)
Object.assign(CATEGORY_TO_SLUG, {
  'Services': 'digital-services',
  'Social Media': 'social-media',
  'Web Hosting': 'web-hosting',
  'Digital Marketing': 'digital-marketing',
  'Web3': 'web3',
})

// /category/:slug deep links (legacy + API-style slugs) → category name.
// Covers both the site route slugs (giftcards) and slugified names (gift-cards).
const CATEGORY_URL_SLUG_TO_NAME: Record<string, string> = {
  streaming: 'Streaming',
  subscriptions: 'Subscriptions',
  'gift-cards': 'Gift Cards',
  giftcards: 'Gift Cards',
  gaming: 'Gaming',
  software: 'Software',
  'smart-projectors': 'Smart Projectors',
  services: 'all', // registry-matched below via SUBCATEGORY_ROUTES overlay
  'social-media': 'all',
  'web-hosting': 'all',
  'digital-marketing': 'all',
  web3: 'all',
  all: 'all',
}

// ---------------------------------------------------------------------------
// Curated subcategory collections — real, indexable URLs that filter the
// catalog across categories (e.g. "AI Subscriptions" spans Subscriptions +
// AI & Productivity; "Steam & Game Keys" spans Gaming + Gift Cards).
// ---------------------------------------------------------------------------
const SUBCATEGORY_ROUTES: Record<
  string,
  { label: string; match: (p: Product) => boolean }
> = {
  'smart-4k-projectors': {
    label: 'Smart 4K Projectors',
    match: (p) =>
      p.category === 'Smart Projectors' &&
      (/4k/i.test(p.name) ||
        /4k/i.test(p.projectorSpec?.nativeResolution || '') ||
        (p.tags || []).some((t) => /4k/i.test(t)) ||
        /4k/i.test(p.description || '')),
  },
  'ai-subscriptions': {
    label: 'AI Subscriptions',
    match: (p) =>
      /chatgpt|gpt-?5|perplexity|leonardo|elevenlabs|eleven ?labs|google ?veo|hailio|grammarly|quillbot|turnitin|helium ?10|copilot|midjourney|claude|gemini|\bai\b/i.test(
        `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
      ),
  },
  'steam-game-keys': {
    label: 'Steam & Game Keys',
    match: (p) =>
      /steam|game ?pass|game ?key|xbox|playstation|psn|razer gold|nintendo|gta|valorant/i.test(
        `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
      ),
  },
  'windows-office': {
    label: 'Windows & Office',
    match: (p) =>
      /windows|office|microsoft 365|microsoft365/i.test(`${p.name} ${(p.tags || []).join(' ')}`),
  },
  'creative-software': {
    label: 'Creative Software',
    match: (p) =>
      /adobe|creative cloud|photoshop|illustrator|premiere|capcut|freepik|canva|envato/i.test(
        `${p.name} ${(p.tags || []).join(' ')} ${p.description || ''}`
      ),
  },
  // ---- Section 3 core decision: the new target categories --------------
  // DB-registry keys (see api/categories.ts) mirrored client-side so the
  // catalog renders them instantly; the API remains the source of truth for
  // counts and copy. Old routes (/ai-subscriptions, /subscriptions) keep
  // working — /services overlays them as sub-collections.
  // Digital Services catalog collection (moved off /services — now the
  // Business Solutions hub) — same matcher, new indexable URL.
  'digital-services': {
    label: 'Digital Services',
    match: (p) =>
      ['Subscriptions', 'IPTV & Services', 'AI & Productivity', 'Bundles'].includes(p.category) ||
      /iptv|subscription|managed service|ai|chatgpt|perplexity|grammarly/i.test(
        `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
      ),
  },
  'social-media': {
    label: 'Social Media',
    match: (p) =>
      p.category === 'Social Media' ||
      /social media|instagram|tiktok|facebook page|followers|youtube shorts/i.test(
        `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
      ),
  },
  'web-hosting': {
    label: 'Web Hosting',
    match: (p) =>
      p.category === 'Web Hosting' ||
      /hosting|domain|vps|ssl|cpanel|web server/i.test(
        `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
      ),
  },
  'digital-marketing': {
    label: 'Digital Marketing',
    match: (p) =>
      p.category === 'Digital Marketing' ||
      /digital marketing|seo|semrush|ahrefs|marketing/i.test(
        `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
      ),
  },
  'web3': {
    label: 'Web3',
    match: (p) =>
      p.category === 'Web3' ||
      /web3|crypto|usdt|binance|nft|wallet connect/i.test(
        `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
      ),
  },
}
const SUBCATEGORY_ROUTE_KEYS = Object.keys(SUBCATEGORY_ROUTES) as Route[]

// Pathname-based router (works on Vercel via vercel.json SPA rewrites).
// Also falls back to legacy hash routing so old bookmarks still work.
function parseRoute(): Route {
  if (typeof window === 'undefined') return 'storefront'
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '').replace(/^\//, '')
  // Root path (/) is the homepage — same as storefront
  if (path === '') return 'storefront'
  if (path === 'storefront') return 'storefront' // legacy /storefront still works
  if (path === 'admin/login' || path.startsWith('admin/login/')) return 'admin-login'
  if (path === 'admin' || path.startsWith('admin/')) return 'admin'
  if (path === 'crm' || path.startsWith('crm/')) return 'crm'
  if (path === 'account' || path.startsWith('account/')) return 'account'
  if (path === 'checkout') return 'checkout'
  if (path === 'download' || path.startsWith('download/')) return 'download'
  if (path === 'order' || path.startsWith('order/')) return 'order'
  // Invoice deep link — /invoice/:orderNumber (owner-only printable invoice)
  if (path.startsWith('invoice/') && path.split('/').length >= 2) return 'invoice'
  // Product deep links — /product/:slug opens the storefront catalog with that
  // product's quick view (every product has its own unique, indexable slug URL)
  if (path.startsWith('product/') && path.split('/').length >= 2) return 'product'
  // SEO-friendly category-based product URLs: /streaming/netflix-1-month, /software/windows-11, etc.
  // These are 2-segment paths where the first segment is a known category slug
  // and the second segment is the product slug.
  const pathParts = path.split('/')
  if (pathParts.length === 2) {
    const catSlug = pathParts[0]
    const prodSlug = pathParts[1]
    const CATEGORY_SLUGS_SET = new Set(['streaming', 'subscriptions', 'gift-cards', 'gaming', 'software', 'smart-projectors'])
    if (CATEGORY_SLUGS_SET.has(catSlug) && prodSlug) {
      // Treat as a product deep link — the storefront will match the slug
      return 'product'
    }
  }
  // /category/:slug renders the storefront filtered to that category
  if (path.startsWith('category/') && path.split('/').length >= 2) return 'category'
  // /policy is a friendly alias of /privacy — renders the privacy policy while
  // the /policy URL stays in the address bar (canonical link still points to /privacy)
  if (path === 'policy') return 'privacy'
  // ---- Business Solutions — /services is the public services hub (brief rule
  // 48: /services must ALWAYS show the public services page). The old product
  // "Digital Services" collection now lives at /digital-services.
  if (path === 'services/request' || path.startsWith('services/request/')) return 'service-request'
  if (path === 'services/portfolio' || path.startsWith('services/portfolio/')) return 'services-portfolio'
  if (path === 'services') return 'services'
  if (path === 'live-tv' || path.startsWith('live-tv/')) return 'live-tv'
  // Password-reset landing page — the emailed link points at
  // /reset-password?token=… (the token is read from the query string).
  if (path === 'reset-password' || path.startsWith('reset-password/')) return 'reset-password'
  // Email-confirmation landing page — the emailed link points at
  // /verify-email?token=… (the token is read from the query string).
  if (path === 'verify-email' || path.startsWith('verify-email/')) return 'verify-email'
  if (path === 'services/build' || path.startsWith('services/build/')) return 'service-build'
  if (path === 'services/demos') return 'service-demos'
  if (path === 'services/company') return 'service-company'
  if (path.startsWith('services/package/')) return 'service-package'
  if (path.startsWith('services/demo/')) return 'service-demo'
  if (path.startsWith('services/') && path.split('/').length === 2) return 'service-detail'
  if (POLICY_ROUTES.includes(path as Route)) return path as Route
  if (CATEGORY_ROUTE_KEYS.includes(path as Route)) return path as Route
  if (SUBCATEGORY_ROUTE_KEYS.includes(path as Route)) return path as Route
  // Legacy hash support: #/admin/login, #/admin
  const hash = window.location.hash.toLowerCase().replace(/^#\/?/, '').trim()
  if (hash.startsWith('admin/login')) return 'admin-login'
  if (hash.startsWith('admin')) return 'admin'
  // Unknown URL → dedicated 404 page (previously fell back to the homepage,
  // which is exactly the SPA-fallback issue the audit flagged)
  return 'notfound'
}

function routeToPath(route: Route): string {
  if (route === 'admin') {
    // Preserve deep admin sub-paths (/admin/products/new, /admin/products/:id/edit)
    // — the editor URLs must survive the route→URL sync effect
    const p = typeof window !== 'undefined' ? window.location.pathname : '/admin'
    return p.toLowerCase().startsWith('/admin') ? p : '/admin'
  }
  if (route === 'crm') return '/crm'
  if (route === 'admin-login') return '/admin/login'
  if (route === 'storefront') return '/'
  // Order result page keeps its /order/:orderNumber URL — the number is read
  // from the address bar, so never rewrite it
  if (route === 'order') return window.location.pathname || '/order'
  // Invoice keeps its /invoice/:orderNumber URL
  if (route === 'invoice') return window.location.pathname || '/invoice'
  // Product URLs keep their /product/:slug address — the slug is read from it
  if (route === 'product') return window.location.pathname || '/product'
  // Service detail keeps its /services/:slug address — the slug is read from it
  if (route === 'service-detail') return window.location.pathname || '/services'
  if (route === 'service-request') return '/services/request'
  if (route === 'services-portfolio') return '/services/portfolio'
  if (route === 'service-build') return '/services/build'
  if (route === 'service-demos') return '/services/demos'
  if (route === 'service-company') return '/services/company'
  if (route === 'service-package') return window.location.pathname || '/services'
  if (route === 'service-demo') return window.location.pathname || '/services'
  if (route === 'services') return '/services'
  if (route === 'live-tv') return '/live-tv'
  if (route === 'reset-password') return '/reset-password'
  if (route === 'verify-email') return '/verify-email'
  // Category slug URLs keep their /category/:slug address
  if (route === 'category') return window.location.pathname || '/category'
  if (route === 'account') return '/account'
  if (route === 'checkout') return '/checkout'
  if (route === 'download') return '/download'
  // 404 keeps the original (unknown) URL in the address bar — never rewrite it
  if (route === 'notfound') return window.location.pathname || '/404'
  if (POLICY_ROUTES.includes(route)) return `/${route}`
  if (CATEGORY_ROUTE_KEYS.includes(route)) return `/${route}`
  if (SUBCATEGORY_ROUTE_KEYS.includes(route)) return `/${route}`
  return '/'
}

function navigate(route: Route, replace = false) {
  const path = routeToPath(route)
  if (window.location.pathname !== path) {
    if (replace) {
      window.history.replaceState({}, '', path)
    } else {
      window.history.pushState({}, '', path)
    }
    // Dispatch a popstate so the route listener picks it up
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
}

// Navigate to a raw storefront path (e.g. "/smart-4k-projectors", "/contact")
// used by BrowseNow / Header / Footer links that map 1:1 to SPA routes.
function navigatePath(path: string) {
  const target = path && path !== '/' ? path.replace(/\/+$/, '') : '/'
  if (window.location.pathname !== target) {
    window.history.pushState({}, '', target)
    window.dispatchEvent(new PopStateEvent('popstate'))
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

// Verify persisted admin token against backend
async function verifyAdminSession(): Promise<boolean> {
  const token = localStorage.getItem('playbeat_admin_token')
  if (!token) return false
  try {
    const res = await fetch(`${API_BASE}/api/auth/admin/me`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    })
    return res.ok
  } catch {
    return false
  }
}

function clearAdminSession() {
  localStorage.removeItem('playbeat_admin_token')
  localStorage.removeItem('playbeat_admin_session')
}

export function App() {
  // ============================================
  // ROUTING: pathname-based (with hash fallback for legacy bookmarks)
  // ============================================
  const [route, setRoute] = useState<Route>(() => parseRoute())

  // /admin sub-path (e.g. "/products/new", "/products/<id>/edit") — read from
  // the address bar so dedicated product-editor URLs survive reloads
  const readAdminSubPath = () => {
    if (typeof window === 'undefined') return ''
    const p = window.location.pathname
    return p.toLowerCase().startsWith('/admin') ? p.slice('/admin'.length) || '/' : ''
  }
  const [adminSubPath, setAdminSubPath] = useState<string>(readAdminSubPath)

  // Admin auth state — only true after explicit login. NEVER auto-login.
  const [adminAuthed, setAdminAuthed] = useState<boolean>(false)
  const [adminChecking, setAdminChecking] = useState<boolean>(false)

  useEffect(() => {
    const onPop = () => {
      setRoute(parseRoute())
      setAdminSubPath(readAdminSubPath())
      const p = window.location.pathname
      setOrderNumberParam(
        p.toLowerCase().startsWith('/order/') ? decodeURIComponent(p.split('/')[2] || '') : ''
      )
      setProductSlugParam(
        (() => {
          if (p.toLowerCase().startsWith('/product/')) return decodeURIComponent(p.split('/')[2] || '')
          const parts = p.toLowerCase().replace(/^\/+|\/+$/g, '').split('/')
          if (parts.length === 2) {
            const catSlugs = new Set(['streaming', 'subscriptions', 'gift-cards', 'gaming', 'software', 'smart-projectors'])
            if (catSlugs.has(parts[0])) return decodeURIComponent(parts[1] || '')
          }
          return ''
        })()
      )
      setCategorySlugParam(
        p.toLowerCase().startsWith('/category/') ? decodeURIComponent(p.split('/')[2] || '') : ''
      )
      setInvoiceNumberParam(
        p.toLowerCase().startsWith('/invoice/') ? decodeURIComponent(p.split('/')[2] || '') : ''
      )
      setServiceSlugParam(
        (() => {
          const parts = p.toLowerCase().replace(/^\/+|\/+$/g, '').split('/')
          if (parts.length === 2 && parts[0] === 'services' && !['request', 'portfolio', 'build', 'demos', 'company'].includes(parts[1])) {
            return decodeURIComponent(parts[1] || '')
          }
          return ''
        })()
      )
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('hashchange', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('hashchange', onPop)
    }
  }, [])

  // Keep URL in sync with route state (replace, not push, to avoid double history entries)
  // IMPORTANT: preserve query strings (e.g. ?social_success=Facebook from OAuth callbacks)
  useEffect(() => {
    const expectedPath = routeToPath(route)
    if (window.location.pathname !== expectedPath) {
      const query = window.location.search // preserve ?social_success= etc.
      window.history.replaceState({}, '', expectedPath + query)
    }
  }, [route])

  // Sync selectedCategory with the route — category pages like /streaming
  // automatically filter to that category. Homepage shows all products.
  const initialRouteRef = useRef(true)
  useEffect(() => {
    if (CATEGORY_ROUTE_KEYS.includes(route)) {
      setSelectedCategory(CATEGORY_ROUTES[route as string] || 'all')
    } else if (route === 'storefront' && !initialRouteRef.current) {
      // Returning to the homepage (browser back / popstate / logo) — restore
      // the unfiltered home. Before this fix a back-navigation from a
      // category page left '/' stuck in the category filter: no hero, no
      // home sections (measured on production, pre-existing bug).
      setSelectedCategory('all')
    }
    initialRouteRef.current = false
  }, [route])

  // /category/:slug deep links — map the URL slug to the category name and
  // filter the catalog (works for reloads and shared links). Registry-matched
  // slugs (services/social-media/web-hosting/digital-marketing/web3) overlay
  // their subcategory matcher via categorySlugParam in filteredProducts.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const p = window.location.pathname.toLowerCase()
    if (!p.startsWith('/category/')) return
    const slug = decodeURIComponent(p.split('/')[2] || '')
    const cat = CATEGORY_URL_SLUG_TO_NAME[slug]
    if (cat) setSelectedCategory(cat)
  }, [route])

  // Per-route SEO — every indexed URL gets its own title/description/canonical.
  useEffect(() => {
    const preset = SEO_PRESET_BY_ROUTE[route]
    if (preset) applyRouteSeo(preset)
  }, [route])

  // Check if the current route should render the storefront (homepage, a
  // category page, a curated subcategory collection page, or a product page)
  const isStorefrontRoute =
    route === 'storefront' ||
    route === 'product' ||
    route === 'category' ||
    CATEGORY_ROUTE_KEYS.includes(route) ||
    SUBCATEGORY_ROUTE_KEYS.includes(route)

  // Home hero: the image-based header+hero stage (design v2) owns the top of
  // the storefront — header nav slides in fixed once the stage scrolls away.
  // (isStorefrontHome + the scroll effect are defined below, after
  // selectedCategory is declared.)
  const heroStageRef = useRef<HTMLDivElement>(null)
  const [showFloatedHeader, setShowFloatedHeader] = useState(false)
  // Perf (task §5): when the served document shipped the static hero replica
  // (homepage only), the hero + announcement bar are OWNED by the hydrated
  // surface in #hero-root (see heroBridge.tsx) — React adopts the server
  // nodes instead of re-creating them, which is what kept mobile LCP at
  // 9.8-13.2s under PSI throttling (measured: LCP = React commit time).
  // main.tsx clears #hero-root before this component renders on non-home
  // routes, so this flag is stable for the whole session.
  const heroReplica = useMemo(() => heroReplicaPresent(), [])

  // When navigating to admin, check if a stored admin session is still valid.
  // If valid, let them in. If not, redirect to admin-login. NO auto-login of users.
  useEffect(() => {
    let cancelled = false
    if (route === 'admin' && !adminAuthed) {
      setAdminChecking(true)
      verifyAdminSession()
        .then((ok) => {
          if (cancelled) return
          if (ok) {
            setAdminAuthed(true)
          } else {
            // Not signed in — /admin itself is the login landing page now
            clearAdminSession()
          }
        })
        .finally(() => {
          if (!cancelled) setAdminChecking(false)
        })
    }
    return () => {
      cancelled = true
    }
  }, [route, adminAuthed])

  // User State — NO auto-login. User must explicitly sign in.
  const [user, setUser] = useState<{
    name: string
    email: string
    phone?: string
    profile?: { phone?: string; city?: string; address?: string }
  } | null>(null)
  // Order number for /order/:orderNumber — read from the address bar so the
  // payment result page survives reloads and gateway return redirects
  const [orderNumberParam, setOrderNumberParam] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    const p = window.location.pathname
    return p.toLowerCase().startsWith('/order/') ? decodeURIComponent(p.split('/')[2] || '') : ''
  })

  // Service detail slug — /services/:slug (Business Solutions detail pages).
  const [serviceSlugParam, setServiceSlugParam] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    const parts = window.location.pathname.toLowerCase().replace(/^\/+|\/+$/g, '').split('/')
    if (parts.length === 2 && parts[0] === 'services' && !['request', 'portfolio', 'build', 'demos', 'company'].includes(parts[1])) {
      return decodeURIComponent(parts[1] || '')
    }
    return ''
  })

  // Product deep-link slug — /product/:slug OR /{category}/:slug (SEO-friendly).
  // Read from the address bar so the URL survives reloads and is shareable.
  const [productSlugParam, setProductSlugParam] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    const p = window.location.pathname
    // /product/:slug format
    if (p.toLowerCase().startsWith('/product/')) return decodeURIComponent(p.split('/')[2] || '')
    // /{category}/:slug format (SEO-friendly: /streaming/netflix-1-month)
    const parts = p.toLowerCase().replace(/^\/+|\/+$/g, '').split('/')
    if (parts.length === 2) {
      const catSlugs = new Set(['streaming', 'subscriptions', 'gift-cards', 'gaming', 'software', 'smart-projectors'])
      if (catSlugs.has(parts[0])) return decodeURIComponent(parts[1] || '')
    }
    return ''
  })

  // /category/:slug deep-link slug + /invoice/:orderNumber param — read from
  // the address bar the same way (shareable, reload-safe URLs)
  const [categorySlugParam, setCategorySlugParam] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    const p = window.location.pathname
    return p.toLowerCase().startsWith('/category/') ? decodeURIComponent(p.split('/')[2] || '') : ''
  })
  const [invoiceNumberParam, setInvoiceNumberParam] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    const p = window.location.pathname
    return p.toLowerCase().startsWith('/invoice/') ? decodeURIComponent(p.split('/')[2] || '') : ''
  })
  // Where to return when the product quick view closes (deep links default to /)
  const lastStorefrontPathRef = useRef<string>('/')

  // Website Builder CMS settings — live from MongoDB via /api/cms
  const [cmsSettings, setCmsSettings] = useState<any>(null)
  useEffect(() => {
    fetch(`${API_BASE}/api/cms`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d?.settings) setCmsSettings(d.settings)
      })
      .catch(() => setCmsSettings(null))
  }, [])

  // Analytics — real page_view tracking (one event per route change per session)
  useEffect(() => {
    if (/^\/(?:admin|crm)(?:[/?#]|$)/i.test(routeToPath(route))) return
    const sessionKey = 'playbeat_analytics_session'
    let sessionId = sessionStorage.getItem(sessionKey)
    if (!sessionId) {
      sessionId = `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
      sessionStorage.setItem(sessionKey, sessionId)
    }
    const lastPath = sessionStorage.getItem('playbeat_last_view') || ''
    if (route === lastPath) return
    sessionStorage.setItem('playbeat_last_view', route)
    try {
      fetch(`${API_BASE}/api/analytics`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'page_view',
          path: routeToPath(route),
          sessionId,
          referrer: document.referrer || '',
        }),
        keepalive: true,
      }).catch(() => {})
    } catch {
      /* analytics must never break the app */
    }
  }, [route])

  // Google business tracking (GA4 / GTM / AdSense / Ads) — boot once on mount.
  // Consent-aware: tags only load per the public config + stored consent.
  // Perf (task §9/§14): the auto-boot is deferred until the page has loaded
  // and the browser is idle (3s cap) — Lighthouse measured the GTM/GA4 work
  // as ~0.9s of main-thread long tasks during the critical window. The
  // consent-driven path (ConsentBanner) still calls initGoogleTracking()
  // IMMEDIATELY — the shared promise means whichever happens first wins, so
  // Consent Mode v2 defaults are always installed before any consent update.
  useEffect(() => {
    let cancelled = false
    const boot = () => { if (!cancelled) initGoogleTracking().catch(() => {}) }
    const idle: number = (window as any).requestIdleCallback
      ? (window as any).requestIdleCallback(boot, { timeout: 3000 })
      : (window.setTimeout(boot, 1200) as unknown as number)
    return () => {
      cancelled = true
      if ((window as any).cancelIdleCallback && idle && typeof idle === 'number') {
        (window as any).cancelIdleCallback(idle)
      } else if (typeof idle === 'number') {
        window.clearTimeout(idle)
      }
    }
  }, [])


  // Track product_view events when a customer opens a product's quick view.
  // Also syncs the address bar to the product's own unique slug URL
  // (/product/:slug) so every product view has a real, shareable, indexable URL.
  const handleQuickViewWithTracking = (p: Product) => {
    // GA4 ecommerce — view_item (fire-and-forget, consent-gated inside the loader)
    try {
      trackViewItem({
        id: String(p._id || p.id || p.name),
        name: p.name,
        category: p.category,
        price: p.price,
      })
    } catch {
      /* tracking must never break the UI */
    }
    // Address bar → /product/:slug (remember where to come back to)
    try {
      const target = `/product/${ensureProductSlug(p)}`
      if (window.location.pathname !== target) {
        if (!window.location.pathname.startsWith('/product/')) {
          lastStorefrontPathRef.current = window.location.pathname || '/'
        }
        navigatePath(target)
      }
    } catch {
      /* URL sync must never break the modal */
    }
    try {
      const sessionId = sessionStorage.getItem('playbeat_analytics_session') || 'anon'
      fetch(`${API_BASE}/api/analytics`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'product_view',
          path: window.location.pathname,
          productId: p._id || p.id,
          productName: p.name,
          sessionId,
        }),
        keepalive: true,
      }).catch(() => {})
    } catch {
      /* ignore */
    }
    setQuickViewProduct(p)
  }

  // Close the product quick view and restore the address bar to the storefront
  // path the customer came from (deep links default back to /)
  const handleCloseQuickView = () => {
    setQuickViewProduct(null)
    try {
      if (window.location.pathname.startsWith('/product/')) {
        const back = lastStorefrontPathRef.current || '/'
        window.history.replaceState({}, '', back)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }
    } catch {
      /* URL restore must never break the modal */
    }
  }

  // Social OAuth callback results (?social_success= / ?social_error=)
  // Admin OAuth (?admin_oauth=Google): the callback set the httpOnly adminToken
  // cookie — exchange it for a Bearer-capable session via /api/auth/admin/me,
  // which echoes the token when the request was cookie-authenticated.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const adminOauth = params.get('admin_oauth')
    const ok = params.get('social_success')
    const err = params.get('social_error')
    if (adminOauth) {
      fetch(`${API_BASE}/api/auth/admin/me`, { credentials: 'include' })
        .then((r) => r.json())
        .then((d) => {
          if (d?.success && d?.admin) {
            if (d.token) localStorage.setItem('playbeat_admin_token', d.token)
            localStorage.setItem(
              'playbeat_admin_session',
              JSON.stringify({ email: d.admin.email, name: d.admin.name, ts: Date.now() })
            )
            setAdminAuthed(true)
            navigate('admin')
            showToast(`Welcome back, ${d.admin.name} — signed in via ${adminOauth}.`)
          } else {
            showToast('Google sign-in could not be verified for admin access — use the admin password login.')
          }
        })
        .catch(() => showToast('Google admin sign-in failed — network error.'))
      window.history.replaceState({}, '', '/')
      return
    }
    if (ok) {
      // The OAuth callback already set the session cookie — fetch the profile
      fetch(`${API_BASE}/api/auth/me`, { credentials: 'include' })
        .then((r) => r.json())
        .then((d) => {
          if (d?.success && d?.user) {
            const u = { name: d.user.name, email: d.user.email }
            if (d.token) localStorage.setItem('playbeat_user_token', d.token)
            localStorage.setItem('playbeat_user', JSON.stringify(u))
            setUser(u)
            showToast(`Welcome to PlayBeat, ${d.user.name}! Signed up via ${ok}.`)
          } else {
            showToast(`Signed up via ${ok} — session activation may require a refresh.`)
          }
        })
        .catch(() => showToast(`Signed up via ${ok}.`))
      window.history.replaceState({}, '', '/')
    } else if (err) {
      showToast(`Social sign-in notice: ${err}`)
      window.history.replaceState({}, '', '/')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // On mount, verify a stored user token against backend. If invalid, drop it.
  useEffect(() => {
    const savedToken = localStorage.getItem('playbeat_user_token')
    const savedUser = localStorage.getItem('playbeat_user')
    if (savedToken && savedUser) {
      try {
        const parsed = JSON.parse(savedUser)
        // Quick backend verify
        fetch(`${API_BASE}/api/auth/me`, {
          headers: { Authorization: `Bearer ${savedToken}` },
          credentials: 'include',
        })
          .then((r) => r.json())
          .then((data) => {
            if (data?.success && data?.user) {
              setUser({
                name: data.user.name,
                email: data.user.email,
                phone: data.user.phone,
                profile: data.user.profile,
              })
            } else {
              localStorage.removeItem('playbeat_user_token')
              localStorage.removeItem('playbeat_user')
            }
          })
          .catch(() => {
            // network error — keep local copy but don't trust it implicitly
            setUser(parsed)
          })
      } catch {
        localStorage.removeItem('playbeat_user_token')
        localStorage.removeItem('playbeat_user')
      }
    }
    // If no token, user stays null — must explicitly sign in.
  }, [])

  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'live' | 'unavailable'>('loading')
  // Core Product Catalog State
  const [products, setProducts] = useState<Product[]>(() => {
    const saved = localStorage.getItem('playbeat_products_catalog_v7')
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        const seen = new Set<string>()
        const unique = parsed.filter((item: Product) => {
          if (!item || !item.id || seen.has(item.id)) return false
          seen.add(item.id)
          return true
        })
        return (unique.length > 0 ? unique : INITIAL_PRODUCTS).map(p => ({ ...p, rating: 0, reviewCount: 0 }))
      } catch {
        return INITIAL_PRODUCTS.map(p => ({ ...p, rating: 0, reviewCount: 0 }))
      }
    }
    return INITIAL_PRODUCTS.map(p => ({ ...p, rating: 0, reviewCount: 0 }))
  })

  // Selected Currency (Default PKR as shown in screenshot)
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(() => {
    const saved = localStorage.getItem('playbeat_currency')
    return (saved as CurrencyCode) || 'PKR'
  })

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('')

  // GA4 search events — debounced so live-filter typing produces ONE event.
  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 3) return
    const t = setTimeout(() => {
      try {
        trackSearch(q)
      } catch {
        /* noop */
      }
    }, 1200)
    return () => clearTimeout(t)
  }, [searchQuery])
  const [selectedCategory, setSelectedCategory] = useState('all')

  // Home hero flag — after selectedCategory is declared (stage scroll effect below reads it)
  const isStorefrontHome = route === 'storefront' && selectedCategory === 'all'

  // Business Solutions v2 — full-viewport engine pages with their own chrome
  const isServicesSectionRoute = [
    'services',
    'service-package',
    'service-demo',
    'service-demos',
    'service-build',
    'service-company',
  ].includes(route as string)

  // Slide the fixed header in once the image stage has scrolled past the viewport top
  useEffect(() => {
    if (!isStorefrontHome) {
      setShowFloatedHeader(false)
      return
    }
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        // With the static hero replica the <main> lives in #hero-root (outside
        // this component) — measure the adopted node via the bridge.
        const el = heroReplica ? getHeroStageEl() : heroStageRef.current
        if (!el) return
        setShowFloatedHeader(el.getBoundingClientRect().bottom < 72)
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [isStorefrontHome])
  const [priceFilter, setPriceFilter] = useState<'all' | 'under1000' | '1000to5000' | 'above5000'>('all')
  const [sortBy, setSortBy] = useState<'featured' | 'price-low' | 'price-high' | 'rating' | 'discount'>('featured')

  // Shopping Cart & Wishlist
  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('playbeat_cart')
    if (saved) {
      try {
        return JSON.parse(saved)
      } catch {
        return []
      }
    }
    return []
  })

  const [wishlist, setWishlist] = useState<Product[]>(() => {
    const saved = localStorage.getItem('playbeat_wishlist')
    if (saved) {
      try {
        return JSON.parse(saved)
      } catch {
        return []
      }
    }
    return []
  })

  // Modals & Drawers
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null)

  // Product structured data — inject/remove JSON-LD as the quick-view modal
  // opens and closes so crawlers see accurate product + offer info (audit §11)
  useEffect(() => {
    if (quickViewProduct) {
      const p = quickViewProduct as any
      applyProductJsonLd({
        name: quickViewProduct.name,
        description: quickViewProduct.description,
        image: quickViewProduct.image,
        additionalImages: quickViewProduct.galleryImages || [],
        price: quickViewProduct.price,
        currency: p.currency,
        inStock: quickViewProduct.stock !== 0,
        sku: quickViewProduct.sku,
        url: `/product/${ensureProductSlug(quickViewProduct)}`,
        brand: p.brand,
        rating: quickViewProduct.rating,
        reviewCount: quickViewProduct.reviewCount,
        saleEndsAt: p.saleEndsAt,
        variants: Array.isArray(quickViewProduct.variants) ? quickViewProduct.variants : [],
      })
    } else {
      applyProductJsonLd(null)
    }
  }, [quickViewProduct])

  // /product/:slug deep link — open the product quick view once the catalog is
  // available. Falls back to the API when the product is not in the local list
  // (e.g. DB-only products), and 404s to the NotFound page for unknown slugs.
  useEffect(() => {
    if (route !== 'product' || !productSlugParam) return
    if (quickViewProduct) return
    const wanted = productSlugParam.toLowerCase()
    const found = products.find(
      (p) =>
        (p.slug || '').toLowerCase() === wanted ||
        (p.sku || '').toLowerCase() === wanted ||
        p.id === productSlugParam
    )
    if (found) {
      setQuickViewProduct(found)
      return
    }
    // Not in the loaded catalog — query the API directly (hydration may still
    // be in flight; the small delay avoids a premature 404)
    let alive = true
    const t = setTimeout(() => {
      if (!alive) return
      fetch(`${API_BASE}/api/products/${encodeURIComponent(productSlugParam)}`, {
        credentials: 'include',
      })
        .then((r) => r.json().catch(() => null))
        .then((d) => {
          if (!alive) return
          // Slug-history permanent redirect (audit §26): the product was
          // renamed — send the visitor (and crawlers that render JS) to the
          // canonical /product/:slug URL via a real client-side 301 replace.
          if (d?.redirectTo) {
            window.location.replace(d.redirectTo)
            return
          }
          // API shape: { success: boolean, product: {...} } — product sits at
          // the TOP level (d.success is a boolean, so d.success.product is
          // undefined — that regression 404'd deep links for DB-only products).
          const fetched = d?.product ?? (d as any)?.success?.product
          if (fetched) setQuickViewProduct(fetched)
          else setRoute('notfound') // URL stays as-is; direct set (navigate() would re-parse back to 'product')
        })
        .catch(() => {
          if (alive) setRoute('notfound')
        })
    }, 600)
    return () => {
      alive = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, productSlugParam, products, quickViewProduct])

  // Leaving the product URL (Back button / close) clears the quick view so the
  // storefront is not stuck with a modal open
  useEffect(() => {
    if (!quickViewProduct) return
    if (route === 'product') return
    if (!isStorefrontRoute) return // admin/order/checkout keep their own flows
    if (window.location.pathname.startsWith('/product/')) return
    setQuickViewProduct(null)
  }, [route, isStorefrontRoute, quickViewProduct])

  // Product deep-link SEO — /product/:slug gets its own title, description,
  // canonical and OG tags derived from the product itself. Admin-managed SEO
  // fields (seo.title / seo.description / seo.index / seo.canonicalUrl /
  // ogTitle / ogDescription / ogImage) override the generated defaults.
  useEffect(() => {
    if (route !== 'product' || !quickViewProduct) return
    const p = quickViewProduct as any
    const seo = p.seo || {}
    const slugPath = `/product/${ensureProductSlug(quickViewProduct)}`
    const ogImage = seo.ogImage || (p.image?.startsWith('http') ? undefined : p.image)
    applyRouteSeo({
      title: seo.title || p.name,
      description: (
        seo.description ||
        p.shortDescription ||
        stripHtmlToText(p.description || '').slice(0, 155) ||
        `${p.name} — instant delivery from PlayBeat Digital.`
      ).slice(0, 155),
      path: slugPath,
      image: ogImage,
      ogType: 'product',
      noindex: seo.index === false || p.active === false,
      canonicalUrl: seo.canonicalUrl,
      twitterTitle: seo.twitterTitle || seo.ogTitle,
      twitterDescription: seo.twitterDescription || seo.ogDescription,
      twitterImage: seo.twitterImage,
    })
    // Real crawlable hierarchy: Home > Category > Product (matches the visible
    // breadcrumb the storefront renders — categories are real <a href> pages)
    const categoryName = String(p.category || '')
    const categorySlug = (
      categoryName === 'Gift Cards' ? 'gift-cards' : slugify(categoryName)
    )
    applyBreadcrumbJsonLd([
      { name: 'Home', item: 'https://playbeat.digital/' },
      ...(categoryName && categorySlug
        ? [{ name: categoryName, item: `https://playbeat.digital/${categorySlug}` }]
        : []),
      { name: p.name, item: `https://playbeat.digital${slugPath}` },
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, quickViewProduct])

  // 404 → managed-redirect consultation: before rendering the 404 page, ask the
  // admin redirect manager (seo_redirects collection) whether this URL was
  // permanently moved. A match performs a real client-side 301 via
  // location.replace (visitors + JS-rendering crawlers both follow it).
  useEffect(() => {
    if (route !== 'notfound') return
    const path = window.location.pathname
    if (!path || path === '/') return
    let alive = true
    fetch(`${API_BASE}/api/products?pbRedirect=${encodeURIComponent(path)}`, {
      credentials: 'include',
    })
      .then((r) => r.json().catch(() => null))
      .then((d) => {
        if (!alive) return
        if (d?.redirectTo) window.location.replace(d.redirectTo)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [route])

  const [isCartOpen, setIsCartOpen] = useState(false)
  const [isWishlistOpen, setIsWishlistOpen] = useState(false)
  const [isAuthOpen, setIsAuthOpen] = useState(false)
  const [isAccountOpen, setIsAccountOpen] = useState(false)
  // Post-signup profile setup — when true, /account auto-opens the Profile
  // Details editor so new customers set & add their details right away.
  const [accountSetup, setAccountSetup] = useState(false)
  const [accountTab, setAccountTab] = useState<
    'profile' | 'orders' | 'subscriptions' | 'library' | 'messages' | 'wishlist' | 'settings'
  >('profile')
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Persist Products Catalog (wrapped in try-catch — localStorage quota can
  // be exceeded on some browsers, which would crash the entire app)
  useEffect(() => {
    try {
      localStorage.removeItem('playbeat_products_catalog_v4')
      localStorage.removeItem('playbeat_products_catalog_v5')
      localStorage.removeItem('playbeat_products_catalog_v6')
      localStorage.setItem('playbeat_products_catalog_v7', JSON.stringify(products))
    } catch (e) {
      // QuotaExceededError — clear old catalog and skip caching
      console.warn('Could not persist product catalog to localStorage:', e)
      try { localStorage.removeItem('playbeat_products_catalog_v7') } catch {}
    }
  }, [products])

  // The public catalog can start from cache; the admin shows whether it was verified.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const response = await fetch(`${API_BASE}/api/products?limit=200`, { credentials: 'include' })
        const data = await response.json()
        if (!response.ok || !data.success || !Array.isArray(data.products)) throw new Error('Catalog unavailable')
        if (!cancelled) {
          const liveProducts = data.products.filter((p: Product) => p.active !== false)
          // A valid but empty MongoDB collection must not blank the public store.
          // Keep the curated bundled catalogue visible until the live catalogue is populated.
          setProducts(liveProducts.length ? liveProducts : INITIAL_PRODUCTS.map(p => ({ ...p, rating: 0, reviewCount: 0 })))
          setCatalogStatus(liveProducts.length ? 'live' : 'unavailable')
        }
      } catch { if (!cancelled) setCatalogStatus('unavailable') }
    })()
    return () => { cancelled = true }
  }, [])

  // Persist Currency
  useEffect(() => {
    localStorage.setItem('playbeat_currency', selectedCurrency)
  }, [selectedCurrency])

  // Persist Cart
  useEffect(() => {
    localStorage.setItem('playbeat_cart', JSON.stringify(cart))
  }, [cart])

  // ------------------------------------------------------------------
  // SERVER CART SYNC (Section 4.1 — MongoDB cart persistence)
  // The cart survives devices/browsers: on sign-in the local cart is pushed
  // to the server (local wins); an empty local cart adopts the server cart.
  // After that, every change is pushed (debounced). Prices shown are always
  // re-verified server-side at order time — the sync never carries totals.
  // ------------------------------------------------------------------
  const adoptingServerCartRef = useRef(false)
  const signedInUser = user // readability

  // Adopt the server cart when the signed-in user has a saved cart and the
  // local one is empty (e.g. first visit from another device)
  useEffect(() => {
    if (!signedInUser) return
    const token = localStorage.getItem('playbeat_user_token')
    if (!token) return
    let alive = true
    fetch(`${API_BASE}/api/orders/cart`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d?.success || !Array.isArray(d.cart?.items)) return
        // Local cart non-empty → the push effect below overwrites the server
        if (cart.length > 0) return
        if (d.cart.items.length === 0) return
        adoptingServerCartRef.current = true
        const adopted: CartItem[] = d.cart.items.map((it: any) => ({
          product: {
            id: it.id || it.productId,
            _id: it.productId,
            sku: it.sku || '',
            name: it.name,
            slug: it.slug,
            category: it.category || 'Digital Products',
            description: '',
            price: it.unitPrice,
            image: it.image || '/playbeat-logo.png',
            tags: [],
            digital: it.digital !== false,
            stock: typeof it.available === 'number' ? it.available : 50,
            rating: 4.8,
            reviewCount: 0,
          } as Product,
          selectedVariant:
            it.variantName || it.variantId
              ? { id: it.variantId || it.variantName, name: it.variantName || it.variantId!, price: it.unitPrice }
              : undefined,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
        }))
        setCart(adopted)
        setTimeout(() => {
          adoptingServerCartRef.current = false
        }, 1200)
      })
      .catch(() => {
        /* server cart is an enhancement — offline keeps working */
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedInUser?.email])

  // Push cart changes to the server (debounced; signed-in only)
  useEffect(() => {
    if (!signedInUser) return
    if (adoptingServerCartRef.current) return
    const token = localStorage.getItem('playbeat_user_token')
    if (!token) return
    const t = setTimeout(() => {
      fetch(`${API_BASE}/api/orders/cart`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        credentials: 'include',
        body: JSON.stringify({
          items: cart.map((ci) => ({
            productId: ci.product._id || ci.product.id,
            quantity: ci.quantity,
            ...(ci.selectedVariant?.id || ci.selectedVariant?.name
              ? { variantId: ci.selectedVariant?.id, variantName: ci.selectedVariant?.name }
              : {}),
          })),
        }),
      }).catch(() => {
        /* push retries on the next cart change — order creation revalidates */
      })
    }, 900)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, signedInUser?.email])

  // Persist Wishlist
  useEffect(() => {
    localStorage.setItem('playbeat_wishlist', JSON.stringify(wishlist))
  }, [wishlist])

  // Persist User
  useEffect(() => {
    if (user) {
      localStorage.setItem('playbeat_user', JSON.stringify(user))
    } else {
      localStorage.removeItem('playbeat_user')
    }
  }, [user])

  // Toast Helper (errors pass a longer duration so the reason stays readable)
  const showToast = (msg: string, ms: number = 2800) => {
    setToastMessage(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null)
    }, ms)
  }

  // ---------------------------------------------------------------------------
  // Save (create/update) a product from the Admin Console.
  // Explicit-confirmation write: the UI only reports success when MongoDB
  // acknowledged the write. On failure the editor stays open with the exact
  // server reason and the admin can retry — nothing is faked or queued.
  // ---------------------------------------------------------------------------
  const handleSaveProduct = async (
    product: Product,
    isNew: boolean
  ): Promise<{ ok: boolean; error?: string; saved?: Product; seoWarnings?: Array<{ type: string; message: string; usedBy: Array<{ id: string; name: string; slug: string; sku: string }> }> }> => {
    // Defense-in-depth: refuse to send base64 image data (the 413 cause).
    const productJson = JSON.stringify(product)
    if (/"data:image\//i.test(productJson)) {
      const msg = 'Product still contains embedded base64 image data. Re-pick the image (it now uploads to the media library automatically) and save again.'
      showToast(`Product could not be saved. ${msg}`, 7000)
      return { ok: false, error: msg }
    }
    if (productJson.length > 3.5 * 1024 * 1024) {
      const msg = 'Product payload is unexpectedly large. Remove oversized images/description and try again.'
      showToast(`Product could not be saved. ${msg}`, 7000)
      return { ok: false, error: msg }
    }

    const sync = await syncProductToMongo(product, isNew)

    if (sync.ok) {
      const canonical = sync.saved || product
      // UI updates from the RETURNED database product — not from local state
      setProducts((prev) => {
        // Drafts/archived must NEVER enter the shared catalog state — the same
        // array feeds the public storefront, so an unpublished (often
        // price-less) product would render publicly until the next page load.
        // The admin catalog surfaces drafts via its own active=all fetch.
        if (canonical.active === false) {
          return prev.filter((p) => p.id !== product.id && p._id !== canonical._id)
        }
        if (isNew) {
          const withoutDup = prev.filter((p) => p.id !== product.id && p._id !== canonical._id)
          return [canonical, ...withoutDup]
        }
        // Publish from the deep-linked editor: a draft loaded straight from
        // the API was never in the storefront feed, so upsert it here or it
        // would vanish from the admin list until the next reload.
        const exists = prev.some((p) => p.id === product.id || p._id === product._id)
        if (!exists) return [canonical, ...prev]
        return prev.map((p) => (p.id === product.id || p._id === product._id ? { ...p, ...canonical } : p))
      })
      showToast(
        isNew
          ? `Product "${product.name}" saved to database successfully`
          : `Product "${product.name}" updated successfully`
      )
      const warnings = sync.seoWarnings
      return { ok: true, saved: canonical, ...(Array.isArray(warnings) && warnings.length ? { seoWarnings: warnings } : {}) }
    }

    // REAL failure — say so plainly, keep the form open with its contents.
    const reason = sync.error || 'Unknown error'
    showToast(`Product could not be saved. Please retry. (${reason})`, 7000)
    return { ok: false, error: reason }
  }

  // Delete a product from the Admin Console
  const handleDeleteProduct = async (
    productId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const target = products.find((p) => p.id === productId || p._id === productId)
    setProducts((prev) => prev.filter((p) => p.id !== productId && p._id !== productId))
    // Also remove from wishlist/cart references
    setWishlist((prev) => prev.filter((p) => p.id !== productId && p._id !== productId))

    // Prefer the MongoDB _id when available; the API also matches local ids/skus
    const sync = await deleteProductFromMongo(target?._id || productId)
    if (sync.ok) {
      showToast(
        target
          ? `Product "${target.name}" permanently deleted`
          : 'Product permanently deleted'
      )
      return { ok: true }
    }
    // If the delete failed the product still exists in MongoDB and will
    // reappear on the next catalog hydrate — say so plainly.
    const reason = sync.error || 'Unknown error'
    showToast(`Product could not be deleted. Please retry. (${reason})`, 7000)
    return { ok: false, error: reason }
  }

  // Stock update from Admin Console
  const handleUpdateProductStock = async (id: string, newStock: number): Promise<{ ok: boolean; error?: string }> => {
    try {
      const response = await fetch(`${API_BASE}/api/admin/inventory/adjust`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('playbeat_admin_token') || ''}` },
        body: JSON.stringify({ productId: id, mode: 'set', amount: newStock, reason: 'Catalog stock editor' }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) return { ok: false, error: data.error || 'Stock could not be saved.' }
      setProducts(prev => prev.map(p => String(p._id || p.id) === id || p.id === id ? { ...p, stock: data.stock } : p))
      return { ok: true }
    } catch { return { ok: false, error: 'Network error. Stock could not be saved.' } }
  }

  // Import products from CSV / MongoDB Cloud
  const handleImportProducts = (
    newProducts: Product[],
    mode: 'merge' | 'replace'
  ) => {
    if (mode === 'replace') {
      setProducts(newProducts)
    } else {
      setProducts((prev) => {
        const map = new Map<string, Product>()
        prev.forEach((p) => map.set(p.sku || p.id, p))
        newProducts.forEach((p) => map.set(p.sku || p.id, p))
        return Array.from(map.values())
      })
    }
    showToast(`Catalog updated with ${newProducts.length} imported products`)
  }

  // Add to Cart Handler — REQUIRES signed-in user (no guest cart)
  const handleAddToCart = (product: Product, variant?: ProductVariant) => {
    if (!user) {
      setIsAuthOpen(true)
      showToast('Please sign in or create an account to add items to your cart')
      return
    }
    setCart((prev) => {
      const variantKey = variant ? variant.id : 'default'
      const existingIndex = prev.findIndex(
        (item) =>
          item.product.id === product.id &&
          (item.selectedVariant?.id || 'default') === variantKey
      )

      if (existingIndex > -1) {
        const updated = [...prev]
        updated[existingIndex].quantity += 1
        return updated
      } else {
        const unitPrice = variant ? variant.price : product.price
        return [...prev, { product, selectedVariant: variant, quantity: 1, unitPrice }]
      }
    })

    const title = variant ? `${product.name} (${variant.name})` : product.name
    showToast(`Added to cart successfully! ${title}`)
    // GA4 ecommerce — add_to_cart (uses the same price the cart will charge)
    try {
      trackAddToCart({
        id: String(product._id || product.id || product.name),
        name: product.name,
        category: product.category,
        price: variant ? variant.price : product.price,
        quantity: 1,
      })
    } catch {
      /* tracking must never break the UI */
    }
  }

  // Instant Direct Checkout (buy now) — REQUIRES signed-in user
  const handleInstantBuy = (product: Product, variant?: ProductVariant) => {
    if (!user) {
      setIsAuthOpen(true)
      showToast('Please sign in or create an account to buy now')
      return
    }
    handleAddToCart(product, variant)
    setIsCartOpen(true)
  }

  // Update Cart Item Quantity
  const handleUpdateQty = (productId: string, variantId: string | undefined, newQty: number) => {
    if (newQty <= 0) {
      handleRemoveFromCart(productId, variantId)
      return
    }

    setCart((prev) =>
      prev.map((item) => {
        if (
          item.product.id === productId &&
          (item.selectedVariant?.id || undefined) === variantId
        ) {
          return { ...item, quantity: newQty }
        }
        return item
      })
    )
  }

  // Remove Item from Cart
  const handleRemoveFromCart = (productId: string, variantId: string | undefined) => {
    setCart((prev) =>
      prev.filter(
        (item) =>
          !(
            item.product.id === productId &&
            (item.selectedVariant?.id || undefined) === variantId
          )
      )
    )
    showToast('Item removed from cart')
  }

  // Clear Cart
  const handleClearCart = () => {
    setCart([])
  }

  // Wishlist Toggle — REQUIRES signed-in user
  const handleToggleWishlist = (product: Product) => {
    if (!user) {
      setIsAuthOpen(true)
      showToast('Please sign in or create an account to save items to your wishlist')
      return
    }
    setWishlist((prev) => {
      const exists = prev.some((p) => p.id === product.id)
      if (exists) {
        showToast(`Removed "${product.name}" from wishlist`)
        return prev.filter((p) => p.id !== product.id)
      } else {
        showToast(`Saved "${product.name}" to wishlist`)
        return [...prev, product]
      }
    })
  }

  const isWishlisted = (productId: string) => {
    return wishlist.some((p) => p.id === productId)
  }

  // Storefront-visible products (consolidated variant children stay hidden here,
  // while the admin catalog view still receives the full document set)
  const visibleProducts = useMemo(() => products.filter((p) => p.active !== false), [products])

  // Top 8 Popular Products (tiled across stretched storefront)
  const popularProducts = useMemo(() => {
    // Curated mix: hot items first, then featured, then a round-robin spread across categories
    const hot = visibleProducts.filter((p) => p.isHot)
    const featured = visibleProducts.filter((p) => p.isFeatured && !p.isHot)
    const rest = visibleProducts.filter((p) => !p.isHot && !p.isFeatured)
    const byCat: Record<string, Product[]> = {}
    rest.forEach((p) => {
      ;(byCat[p.category] = byCat[p.category] || []).push(p)
    })
    const spread: Product[] = []
    let added = true
    while (added) {
      added = false
      for (const cat of Object.keys(byCat)) {
        const next = byCat[cat].shift()
        if (next) {
          spread.push(next)
          added = true
        }
      }
    }
    return [...hot, ...featured, ...spread].slice(0, 8)
  }, [visibleProducts])

  // Filtered & Sorted Products
  const filteredProducts = useMemo(() => {
    // Curated subcategory collections (e.g. /ai-subscriptions) overlay an
    // additional catalog-wide filter on top of search/category/price filters.
    // /category/:slug deep links overlay the same matcher when the slug is a
    // registry-matched collection (services, social-media, web-hosting,
    // digital-marketing, web3).
    const subMatcher = SUBCATEGORY_ROUTE_KEYS.includes(route)
      ? SUBCATEGORY_ROUTES[route as string]?.match
      : route === 'category' &&
          categorySlugParam &&
          SUBCATEGORY_ROUTE_KEYS.includes(categorySlugParam.toLowerCase() as Route)
        ? SUBCATEGORY_ROUTES[categorySlugParam.toLowerCase()]?.match
        : null
    return visibleProducts
      .filter((p) => {
        // Curated subcategory filter
        if (subMatcher && !subMatcher(p)) return false

        // Search Filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase()
          const matchesName = p.name.toLowerCase().includes(q)
          const matchesCat = p.category.toLowerCase().includes(q)
          const matchesSku = p.sku.toLowerCase().includes(q)
          const matchesDesc = p.description.toLowerCase().includes(q)
          // Region (region-field upgrade task §27): the internal search must
          // surface the same region values the editor stores — searching
          // "france" finds a France-region product exactly as stored.
          const matchesRegion = (p.region || 'Global').toLowerCase().includes(q)
          if (!matchesName && !matchesCat && !matchesSku && !matchesDesc && !matchesRegion) {
            return false
          }
        }

        // Category Filter
        if (selectedCategory !== 'all') {
          if (p.category !== selectedCategory) {
            return false
          }
        }

        // Price Filter
        if (priceFilter === 'under1000' && p.price >= 1000) return false
        if (priceFilter === '1000to5000' && (p.price < 1000 || p.price > 5000)) return false
        if (priceFilter === 'above5000' && p.price <= 5000) return false

        return true
      })
      .sort((a, b) => {
        if (sortBy === 'price-low') return a.price - b.price
        if (sortBy === 'price-high') return b.price - a.price
        if (sortBy === 'rating') return b.rating - a.rating
        if (sortBy === 'discount') return (b.discountPercent || 0) - (a.discountPercent || 0)
        // Default Featured
        if (a.isHot && !b.isHot) return -1
        if (!a.isHot && b.isHot) return 1
        return 0
      })
  }, [visibleProducts, searchQuery, selectedCategory, priceFilter, sortBy, route])

  // Projectors for Spec Matrix
  const projectorProducts = useMemo(() => {
    const list = visibleProducts.filter((p) => p.category === 'Smart Projectors')
    const isStand = (p: Product) => /stand/i.test(p.name)
    return [...list.filter((p) => !isStand(p)), ...list.filter(isStand)]
  }, [visibleProducts])

  // Electronic First collection — only real synced supplier products.
  const electronicFirstProducts = useMemo(
    () => visibleProducts.filter((p) => p.supplier === 'electronic_first').slice(0, 12),
    [visibleProducts]
  )

  // Cart Subtotal & Total Count
  const cartTotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0)
  }, [cart])

  const cartCount = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.quantity, 0)
  }, [cart])

  // Sign out helper — clears user token + state
  const handleUserSignOut = () => {
    localStorage.removeItem('playbeat_user_token')
    localStorage.removeItem('playbeat_user')
    setUser(null)
    setIsAccountOpen(false)
    showToast('Signed out of PlayBeat')
  }

  const handleOpenAccountTab = (
    tab: 'profile' | 'orders' | 'subscriptions' | 'library' | 'messages' | 'wishlist' | 'settings'
  ) => {
    if (!user) {
      setIsAuthOpen(true)
      return
    }
    if (tab === 'wishlist') {
      setIsWishlistOpen(true)
    } else {
      setAccountTab(tab)
      setIsAccountOpen(true)
    }
  }

  // Category selection — sets the filter AND navigates to the category page URL
  // (e.g., clicking "Streaming" goes to /streaming)
  const handleSelectCategory = (cat: string) => {
    setSelectedCategory(cat)
    if (cat === 'all') {
      navigate('storefront')
    } else if (CATEGORY_TO_SLUG[cat]) {
      navigate(CATEGORY_TO_SLUG[cat] as Route)
    }
  }

  // Hero stage hotspot handlers (mirror the Header's wiring; real URLs)
  const onStageNavigate = (path: string) => {
    if (path === '/') {
      setSearchQuery('')
      setSelectedCategory('all')
      navigate('storefront')
      return
    }
    const slug = path.replace(/^\//, '')
    if (
      POLICY_ROUTES.includes(slug as Route) ||
      CATEGORY_ROUTE_KEYS.includes(slug as Route) ||
      SUBCATEGORY_ROUTE_KEYS.includes(slug as Route)
    ) {
      navigate(slug as Route)
    } else {
      navigatePath(path)
    }
  }
  const onStageOffers = () => {
    setSortBy('discount')
    setSelectedCategory('all')
    setSearchQuery('')
    document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
    showToast('Showing the biggest discounts first — Offers')
  }
  const onStageBestValue = () => {
    setSortBy('rating')
    setSelectedCategory('all')
    setSearchQuery('')
    document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
    showToast('Showing top-rated products first — Best Value')
  }

  // Cart open must require auth (no guest checkout)
  const handleOpenCart = () => {
    if (!user) {
      setIsAuthOpen(true)
      showToast('Please sign in to access your cart and checkout')
      return
    }
    setIsCartOpen(true)
  }

  // Proceed-to-checkout requires auth — delegates to handleAddToCart which
  // now enforces sign-in before adding anything to the cart.
  const handleAddToCartAuth = (product: Product, variant?: ProductVariant) => {
    handleAddToCart(product, variant)
  }

  // Path navigation used by the bot, account dashboard and payment result
  // page. Special-cases the cart (a drawer, not a URL) — everything else goes
  // through the SPA path router.
  const handleNavigatePath = (path: string) => {
    const p = (path || '/').replace(/\/+$/, '') || '/'
    if (p === '/cart') {
      if (user) {
        setIsCartOpen(true)
      } else {
        setIsAuthOpen(true)
        showToast('Please sign in to access your cart and checkout')
      }
      return
    }
    navigatePath(p)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // ---- Perf (task §5): hydrated hero surface sync (see heroBridge.tsx). ----
  // Stage callbacks — same bodies as the in-app hero's inline props (the
  // fallback path below still uses those), extracted so the bridge can bind
  // identical behavior to the adopted hero.
  const handleStageNavigateHome = () => {
    setSearchQuery('')
    setSelectedCategory('all')
    setPriceFilter('all')
    navigate('storefront')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const handleStageWishlistOpen = () => {
    if (!user) {
      setIsAuthOpen(true)
      showToast('Please sign in to view your wishlist')
      return
    }
    setIsWishlistOpen(true)
  }
  const handleStageScrollToProducts = () => {
    document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
  }
  const handleStageScrollToCategories = () => {
    document.getElementById('shop-by-category')?.scrollIntoView({ behavior: 'smooth' })
  }
  // Handlers refresh every render (silent — never re-renders the hero);
  // render-affecting state diffs inside setHeroState and only notify on
  // actual changes.
  useEffect(() => {
    if (!heroReplica) return
    setHeroHandlers({
      onSearchChange: setSearchQuery,
      onNavigate: onStageNavigate,
      onNavigateHome: handleStageNavigateHome,
      onSelectCategory: handleSelectCategory,
      onOpenCart: handleOpenCart,
      onOpenWishlist: handleStageWishlistOpen,
      onOpenAuth: () => setIsAuthOpen(true),
      onOpenAccountTab: handleOpenAccountTab,
      onOpenOffers: onStageOffers,
      onOpenTrending: handleStageScrollToProducts,
      onOpenBestValue: onStageBestValue,
      onSearchSubmit: handleStageScrollToProducts,
      onExploreProducts: handleStageScrollToProducts,
      onBrowseCategories: handleStageScrollToCategories,
    })
    setHeroState({
      visible: isStorefrontHome,
      // Only propagate the announcement once the CMS settings have actually
      // loaded — until then the bridge keeps the build-time snapshot, which
      // is pixel-identical and avoids the announce-bar flash (the old
      // behavior was: replica bar → blank → bar again when CMS arrived).
      ...(cmsSettings ? { announcement: cmsSettings.announcement ?? null } : {}),
      user,
      cartCount,
      wishlistCount: wishlist.length,
      searchQuery,
    })
  })

  return (
    <div className="pb-store min-h-screen bg-[var(--pb-canvas)] text-[#F5F7FA] font-sans selection:bg-yellow-400 selection:text-slate-950 flex flex-col relative overflow-x-hidden">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[var(--pb-accent)] border border-yellow-400/50 shadow-2xl text-xs font-semibold text-white animate-in slide-in-from-bottom-5">
          <div className="w-5 h-5 rounded-full bg-yellow-400/20 text-yellow-400 flex items-center justify-center">
            <CheckCircle className="w-3.5 h-3.5 stroke-[2.5]" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ============================================
          ROUTING — separate /admin and /storefront
          ============================================ */}
      {route === 'admin' && adminAuthed && (
        <Suspense fallback={
          <div className="min-h-screen flex items-center justify-center bg-[var(--pb-canvas)] text-zinc-300">
            <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
          </div>
        }>
        <AdminInsightsView
          products={products}
          selectedCurrency={selectedCurrency}
          adminSubPath={adminSubPath}
          onAdminNavigate={(path) => {
            const target = path || '/admin'
            try {
              if (window.location.pathname + window.location.hash !== target) {
                window.history.pushState({}, '', target)
              }
              window.dispatchEvent(new PopStateEvent('popstate'))
              window.dispatchEvent(new HashChangeEvent('hashchange'))
            } catch {
              /* navigation must never break the admin */
            }
          }}
          onBackToStorefront={() => {
            setAdminAuthed(false) // require re-auth next visit (no auto-login)
            clearAdminSession()
            navigate('storefront')
          }}
          onSignOut={() => {
            // Full admin sign-out: terminate session and return to the admin login screen
            setAdminAuthed(false)
            clearAdminSession()
            navigate('admin-login')
          }}
          onQuickViewProduct={(p) => setQuickViewProduct(p)}
          catalogStatus={catalogStatus}
          onUpdateProductStock={handleUpdateProductStock}
          onImportProducts={handleImportProducts}
          onSaveProduct={handleSaveProduct}
          onDeleteProduct={handleDeleteProduct}
        />
        </Suspense>
      )}

      {route === 'admin' && !adminAuthed && (
        // Verifying session, or showing the admin login landing page (design:
        // "PlayBeat Digital — Admin Login") — obtain username + password to enter
        adminChecking ? (
          <div className="min-h-screen flex items-center justify-center bg-[var(--pb-canvas)] text-zinc-300">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-mono">Verifying administrative session…</span>
            </div>
          </div>
        ) : (
          <Suspense fallback={ROUTE_FALLBACK}>
            <AdminLogin
              onSuccess={() => {
                setAdminAuthed(true)
              }}
              onCancel={() => navigate('storefront')}
            />
          </Suspense>
        )
      )}

      {route === 'admin-login' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <AdminLogin
            onSuccess={() => {
              setAdminAuthed(true)
              navigate('admin')
            }}
            onCancel={() => navigate('storefront')}
          />
        </Suspense>
      )}

      {/* ============================================
          CRM — Communication Center (/crm)
          Requires admin auth (same session as admin)
          ============================================ */}
      {route === 'crm' && adminAuthed && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <CRMApp
            onExit={() => navigate('storefront')}
          />
        </Suspense>
      )}
      {route === 'crm' && !adminAuthed && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <AdminLogin
            onSuccess={() => {
              setAdminAuthed(true)
              navigate('crm')
            }}
            onCancel={() => navigate('storefront')}
          />
        </Suspense>
      )}

      {/* POLICY & CONTACT PAGES — full standalone routes (incl. /warranty) */}
      {(route === 'privacy' ||
        route === 'terms' ||
        route === 'refund-policy' ||
        route === 'shipping-policy' ||
        route === 'warranty') && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <PolicyPage
            type={route as 'privacy' | 'terms' | 'refund-policy' | 'shipping-policy' | 'warranty'}
            contact={cmsSettings?.contact}
          />
        </Suspense>
      )}

      {route === 'contact' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <ContactPage contact={cmsSettings?.contact} social={cmsSettings?.social} />
        </Suspense>
      )}

      {/* ABOUT & BUSINESS MODEL — compliance page: business model, customer
          journey, payment gateway use-case, PKR pricing disclosure */}
      {route === 'about' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <AboutPage currency={selectedCurrency} />
        </Suspense>
      )}

      {/* ============================================
          BUSINESS SOLUTIONS — /services hub + detail + request + portfolio
          Public pages; each manages its own SEO (title/canonical/OG/JSON-LD).
          ============================================ */}
      {isServicesSectionRoute && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <ServicesPage />
        </Suspense>
      )}
      {route === 'live-tv' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <LiveTVPage />
        </Suspense>
      )}
      {route === 'service-detail' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <ServiceDetailPage slug={serviceSlugParam} />
        </Suspense>
      )}
      {route === 'service-request' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <ServiceRequestPage />
        </Suspense>
      )}
      {route === 'services-portfolio' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <ServicesPortfolioPage />
        </Suspense>
      )}

      {/* ============================================
          MOBILE APP DOWNLOAD PAGE — /download
          Device-aware, premium landing for the Android/iOS
          apps + PWA distinction. Standalone like /contact.
          ============================================ */}
      {route === 'download' && (
        <>
          <Suspense fallback={ROUTE_FALLBACK}>
            <DownloadPage />
          </Suspense>
          <Suspense fallback={null}>
            <LiveSupportWidget user={user} onNavigate={handleNavigatePath} />
          </Suspense>
          <Suspense fallback={null}>
            <InstallPwaChip />
          </Suspense>
        </>
      )}

      {/* PASSWORD RESET — destination of the emailed reset link
          (/reset-password?token=…). The token is validated and redeemed by
          the backend; the page never handles the credential itself. */}
      {route === 'reset-password' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <ResetPasswordPage
            onNavigate={(path) => {
              if (path === '/') {
                navigate('storefront')
                window.scrollTo({ top: 0, behavior: 'smooth' })
              } else if (path === '/account') {
                navigate('account')
                window.scrollTo({ top: 0, behavior: 'smooth' })
              } else {
                navigatePath(path)
              }
            }}
          />
        </Suspense>
      )}

      {/* EMAIL CONFIRMATION — destination of the confirmation link
          (/verify-email?token=…). The token is validated and redeemed by the
          backend; verification is reported honestly and never gates access. */}
      {route === 'verify-email' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <VerifyEmailPage
            onNavigate={(path) => {
              if (path === '/') {
                navigate('storefront')
                window.scrollTo({ top: 0, behavior: 'smooth' })
              } else if (path === '/account') {
                navigate('account')
                window.scrollTo({ top: 0, behavior: 'smooth' })
              } else {
                navigatePath(path)
              }
            }}
          />
        </Suspense>
      )}

      {/* DEDICATED 404 — any URL that doesn't match a known route */}
      {route === 'notfound' && (
        <Suspense fallback={ROUTE_FALLBACK}>
        <NotFound
          onNavigate={(path) => {
            if (path === '/') {
              navigate('storefront')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            } else {
              const slug = path.replace(/^\//, '')
              if (
                POLICY_ROUTES.includes(slug as Route) ||
                CATEGORY_ROUTE_KEYS.includes(slug as Route) ||
                SUBCATEGORY_ROUTE_KEYS.includes(slug as Route)
              ) {
                navigate(slug as Route)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              } else {
                navigatePath(path)
              }
            }
          }}
          onShopProducts={() => {
            navigate('storefront', true)
            setSelectedCategory('all')
            setSearchQuery('')
            setTimeout(() => {
              document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
            }, 80)
          }}
        />
        </Suspense>
      )}

      {/* ============================================
          ORDER RESULT PAGE — /order/:orderNumber
          Landing point after the Rapid Gateway hosted
          checkout return redirect (payment truth = webhook)
          ============================================ */}
      {route === 'order' && (
        <>
          <Suspense fallback={ROUTE_FALLBACK}>
            <OrderResultPage
              orderNumber={orderNumberParam}
              user={user}
              onRequireAuth={() => setIsAuthOpen(true)}
              onNavigate={handleNavigatePath}
              onClearCart={handleClearCart}
            />
          </Suspense>
          <Suspense fallback={null}>
            <LiveSupportWidget user={user} onNavigate={handleNavigatePath} />
          </Suspense>
        </>
      )}

      {/* ============================================
          INVOICE PAGE — /invoice/:orderNumber
          Owner-only branded invoice with PDF export
          (browser print → Save as PDF). Payment truth
          still comes exclusively from the verified webhook.
          ============================================ */}
      {route === 'invoice' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <InvoicePage
            orderNumber={invoiceNumberParam}
            user={user}
            onRequireAuth={() => setIsAuthOpen(true)}
            onNavigate={handleNavigatePath}
          />
        </Suspense>
      )}

      {/* ============================================
          CHECKOUT PAGE — /checkout (full-page, light UI)
          Two-stage checkout fed by the cart drawer.
          ============================================ */}
      {route === 'checkout' && (
        <Suspense fallback={ROUTE_FALLBACK}>
          <CheckoutPage
            cart={cart}
            currency={selectedCurrency}
            user={user}
            onRequireAuth={() => setIsAuthOpen(true)}
            onNavigate={handleNavigatePath}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveFromCart}
            onClearCart={handleClearCart}
          />
        </Suspense>
        // NOTE: no LiveSupportWidget here — its floating bubble overlaps the
        // sticky mobile pay button (support is one tap away on any other page)
      )}

      {/* ============================================
          CUSTOMER ACCOUNT DASHBOARD — /account
          Profile, orders, payment history, logout
          ============================================ */}
      {route === 'account' && (
        <>
          <Suspense fallback={ROUTE_FALLBACK}>
            <AccountPage
              user={user}
              autoOpenProfile={accountSetup}
              onRequireAuth={() => setIsAuthOpen(true)}
              onLogout={handleUserSignOut}
              onNavigate={(p) => {
                setAccountSetup(false)
                handleNavigatePath(p)
              }}
              onUserUpdate={(u) =>
                setUser((prev) => {
                  const merged = { ...(prev || { name: u.name, email: u.email }), ...u }
                  try {
                    localStorage.setItem('playbeat_user', JSON.stringify(merged))
                  } catch { /* quota — non-fatal */ }
                  return merged
                })
              }
            />
          </Suspense>
          <Suspense fallback={null}>
            <LiveSupportWidget user={user} onNavigate={handleNavigatePath} />
          </Suspense>
        </>
      )}

      {/* COMPARE PAGE — dedicated projector comparison (not on main storefront) */}
      {route === 'compare' && (
        <div className="pb-store min-h-screen bg-[var(--pb-canvas)] text-[#F5F7FA] font-sans">
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[var(--pb-card)] border border-cyan-400/30 flex items-center justify-center shrink-0">
                  <LayoutGrid className="w-5 h-5 text-cyan-400" />
                </div>
                <div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                    Hardware Specification Matrix
                  </h1>
                  <p className="text-xs text-slate-400 font-sans mt-0.5">
                    Side-by-side comparison of every PlayBeat smart projector.
                  </p>
                </div>
              </div>
              <button
                onClick={() => navigate('storefront')}
                className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--pb-card)] border border-slate-400/20 text-xs font-semibold text-slate-200 hover:text-yellow-300 hover:border-yellow-400/40 transition"
              >
                <ArrowRight className="w-3.5 h-3.5 rotate-180" />
                Back to Storefront
              </button>
            </div>
            <div className="rounded-[26px] overflow-hidden border border-slate-400/10">
              <Suspense fallback={ROUTE_FALLBACK}>
                <ProjectorSpecMatrix
                  projectors={projectorProducts}
                  currency={selectedCurrency}
                  onAddToCart={(p) => {
                    navigate('storefront')
                    setTimeout(() => handleAddToCart(p), 120)
                  }}
                  onQuickView={(p) => {
                    navigate('storefront')
                    setTimeout(() => handleQuickViewWithTracking(p), 120)
                  }}
                />
              </Suspense>
            </div>
          </div>
        </div>
      )}
      {/* STOREFRONT (homepage + category pages) — completely separate from admin */}
      {isStorefrontRoute && (
        <>
          {/* CMS Announcement Bar — editable via Website Builder CMS.
              With the static hero replica (homepage), the hydrated surface
              in #hero-root owns the bar — App skips it here to avoid a
              duplicate (bridge state is synced from the same cmsSettings). */}
          {cmsSettings?.announcement?.enabled && cmsSettings.announcement.text && !isServicesSectionRoute && !(heroReplica && isStorefrontHome) && (
            <div
              className="w-full bg-gradient-to-r from-amber-400/15 via-[var(--pb-card)] to-amber-400/15 border-b border-amber-400/25 text-center py-2 px-4 cursor-pointer group"
              onClick={() => {
                if (cmsSettings.announcement.link) {
                  window.location.href = cmsSettings.announcement.link
                }
              }}
            >
              <span className="text-[11px] sm:text-xs font-semibold text-amber-300 group-hover:text-amber-200 transition font-mono">
                {cmsSettings.announcement.text}
              </span>
            </div>
          )}

          {/* HERO HEADER STAGE — "PlayBeat Digital — Hero Header (2)" design:
              the whole header + hero as one pixel-perfect artwork with real
              search / category / hotspot interactions. Home only — the CSS
              Header below floats in (fixed) once the stage scrolls away.
              With the static hero replica this in-app render is SKIPPED —
              #hero-root owns it (perf §5, see heroBridge.tsx). */}
          {isStorefrontHome && !heroReplica && (
            <HeroHeaderStage
              ref={heroStageRef}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onNavigate={onStageNavigate}
              onNavigateHome={() => {
                setSearchQuery('')
                setSelectedCategory('all')
                setPriceFilter('all')
                navigate('storefront')
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              onSelectCategory={handleSelectCategory}
              onOpenCart={handleOpenCart}
              onOpenWishlist={() => {
                if (!user) {
                  setIsAuthOpen(true)
                  showToast('Please sign in to view your wishlist')
                  return
                }
                setIsWishlistOpen(true)
              }}
              onOpenAuth={() => setIsAuthOpen(true)}
              onOpenAccountTab={handleOpenAccountTab}
              user={user}
              onOpenOffers={onStageOffers}
              onOpenTrending={() => {
                document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
              }}
              onOpenBestValue={onStageBestValue}
              onSearchSubmit={() => {
                document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
              }}
              onExploreProducts={() => {
                document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
              }}
              onBrowseCategories={() => {
                document.getElementById('shop-by-category')?.scrollIntoView({ behavior: 'smooth' })
              }}
              cartCount={cartCount}
              wishlistCount={wishlist.length}
            />
          )}

          {/* Main App Header — NO admin link exposed to public users */}
          <Header
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedCurrency={selectedCurrency}
            onCurrencyChange={setSelectedCurrency}
            cartCount={cartCount}
            cartTotal={cartTotal}
            onOpenCart={handleOpenCart}
            wishlistCount={wishlist.length}
            onOpenWishlist={() => {
              if (!user) {
                setIsAuthOpen(true)
                showToast('Please sign in to view your wishlist')
                return
              }
              setIsWishlistOpen(true)
            }}
            onSelectCategory={handleSelectCategory}
            selectedCategory={selectedCategory}
            onOpenAuth={() => setIsAuthOpen(true)}
            onOpenAccountTab={handleOpenAccountTab}
            user={user}
            onSignOut={handleUserSignOut}
            onNavigateHome={() => {
              setSearchQuery('')
              setSelectedCategory('all')
              setPriceFilter('all')
              navigate('storefront')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            onOpenBrowseCategories={() => {
              document.getElementById('browse-categories')?.scrollIntoView({ behavior: 'smooth' })
            }}
            onOpenOffers={() => {
              setSortBy('discount')
              setSelectedCategory('all')
              setSearchQuery('')
              document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
              showToast('Showing the biggest discounts first — Offers')
            }}
            onSearchSubmit={() => {
              document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
            }}
            onOpenTrending={() => {
              document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
            }}
            onOpenBestValue={() => {
              setSortBy('rating')
              setSelectedCategory('all')
              setSearchQuery('')
              document.getElementById('popular-products-section')?.scrollIntoView({ behavior: 'smooth' })
              showToast('Showing top-rated products first — Best Value')
            }}
            floating={isStorefrontHome}
            floatedVisible={showFloatedHeader}
            onNavigate={(path) => {
              // Header links use real indexable URLs; map them to SPA routes
              if (path === '/') {
                setSearchQuery('')
                setSelectedCategory('all')
                navigate('storefront')
                return
              }
              const slug = path.replace(/^\//, '')
              if (
                POLICY_ROUTES.includes(slug as Route) ||
                CATEGORY_ROUTE_KEYS.includes(slug as Route) ||
                SUBCATEGORY_ROUTE_KEYS.includes(slug as Route)
              ) {
                navigate(slug as Route)
              } else {
                navigatePath(path)
              }
            }}
          />

          {/* Hero Section — replaced by the HeroHeaderStage (design v2) on home */}

          {/* Browse Top Categories (Matching Screenshot 1) */}
          {selectedCategory === 'all' && !searchQuery && (
            <CategoryNav
              selectedCategory={selectedCategory}
              onSelectCategory={handleSelectCategory}
              onViewAll={() => setSelectedCategory('all')}
              products={visibleProducts}
            />
          )}

          {/* Smart Projector Showcase Section (right under Browse Top Categories)
              — below the fold: code-split + deferred mount (perf §4) */}
          {selectedCategory === 'all' && !searchQuery && (
            <DeferredSection>
              <SmartProjectorShowcase
                projectors={projectorProducts}
                currency={selectedCurrency}
                onAddToCart={handleAddToCart}
                onQuickView={handleQuickViewWithTracking}
                onExploreAll={() => setSelectedCategory('Smart Projectors')}
              />
            </DeferredSection>
          )}

          {/* Popular Products Row (Matching Screenshot 3 & 2) */}
          {selectedCategory === 'all' && !searchQuery && (
            <section id="popular-products-section" className="w-full py-8 bg-[var(--pb-deep)]">
              <div className="max-w-[1600px] mx-auto px-4 sm:px-6">
                <div className="flex items-center justify-between gap-4 mb-2">
                  <div>
                    <span className="pb-eyebrow">Featured Products</span>
                    <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1 text-white">
                      Top Picks <span className="pb-blue-heading">for You</span>
                    </h2>
                    <p className="text-sm text-slate-400 mt-1.5">
                      The most loved digital products. Trusted by millions worldwide.
                    </p>
                  </div>

                  <button
                    onClick={() => setSelectedCategory('all')}
                    className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-sky-300 hover:text-sky-200 transition group"
                  >
                    <span>View All Products</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>

                {/* 8 Popular Cards in Row — tiled denser for stretched layout */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8 gap-3 sm:gap-4">
                  {popularProducts.map((prod) => (
                    <ProductCard
                      key={`popular-${prod.id}`}
                      product={prod}
                      currency={selectedCurrency}
                      onAddToCart={handleAddToCart}
                      onQuickView={handleQuickViewWithTracking}
                      onToggleWishlist={handleToggleWishlist}
                      isWishlisted={isWishlisted(prod.id)}
                      onInstantBuy={handleInstantBuy}
                    />
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Electronic First supplier collection — real synced products only */}
          {selectedCategory === 'all' && !searchQuery && electronicFirstProducts.length > 0 && (
            <DeferredSection>
              <ElectronicFirstShowcase
                products={electronicFirstProducts}
                currency={selectedCurrency}
                onAddToCart={handleAddToCart}
                onQuickView={handleQuickViewWithTracking}
                onToggleWishlist={handleToggleWishlist}
                isWishlisted={isWishlisted}
                onInstantBuy={handleInstantBuy}
                onViewAll={() => {
                  const el = document.getElementById('electronic-first-collection')
                  el?.scrollIntoView({ behavior: 'smooth' })
                }}
              />
            </DeferredSection>
          )}

          {/* Special Offers & Promotions — Flash Deals */}
          {selectedCategory === 'all' && !searchQuery && (
            <LazySection>
              <FlashDealsBanner
                products={visibleProducts}
                currency={selectedCurrency}
                onQuickView={handleQuickViewWithTracking}
                onAddToCart={handleAddToCart}
              />
            </LazySection>
          )}

          {/* Digital Subscriptions section */}
          {selectedCategory === 'all' && !searchQuery && (
            <LazySection>
              <DigitalSubscriptionsSection
                products={visibleProducts.filter((p) =>
                  ['Streaming', 'Subscriptions', 'AI & Productivity'].includes(p.category) ||
                  /netflix|spotify|chatgpt|perplexity|grammarly|adobe|canva|nordvpn|expressvpn|disney|prime|hulu|apple|xbox|playstation|steam/i.test(
                    `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
                  )
                ).slice(0, 12)}
                currency={selectedCurrency}
                onAddToCart={handleAddToCart}
                onQuickView={handleQuickViewWithTracking}
                onToggleWishlist={handleToggleWishlist}
                isWishlisted={isWishlisted}
                onInstantBuy={handleInstantBuy}
                onViewAll={() => {
                  setSelectedCategory('Subscriptions')
                  const el = document.getElementById('subscriptions')
                  el?.scrollIntoView({ behavior: 'smooth' })
                }}
              />
            </LazySection>
          )}

          {/* Business Products section */}
          {selectedCategory === 'all' && !searchQuery && (
            <LazySection>
              <BusinessProductsSection
                products={visibleProducts.filter((p) =>
                  p.category === 'Software' ||
                  p.category === 'Business' ||
                  /microsoft|office|adobe|creative|cloud|vps|hosting|domain|ssl|cpanel/i.test(
                    `${p.name} ${(p.tags || []).join(' ')} ${p.category}`
                  )
                ).slice(0, 12)}
                currency={selectedCurrency}
                onAddToCart={handleAddToCart}
                onQuickView={handleQuickViewWithTracking}
                onToggleWishlist={handleToggleWishlist}
                isWishlisted={isWishlisted}
                onInstantBuy={handleInstantBuy}
                onViewAll={() => {
                  setSelectedCategory('Software')
                  const el = document.getElementById('business-products')
                  el?.scrollIntoView({ behavior: 'smooth' })
                }}
              />
            </LazySection>
          )}

          {/* PlayBeat Live TV section */}
          {selectedCategory === 'all' && !searchQuery && (
            <LazySection>
              <LiveTVSection
                onWatchNow={() => {
                  navigate('live-tv')
                }}
              />
            </LazySection>
          )}

          {/* Premium Access banner + Stats bar (design PDF sections) — below fold */}
          {selectedCategory === 'all' && !searchQuery && (
            <LazySection className="w-full max-w-[1600px] mx-auto px-4 sm:px-6">
              <PremiumAccessBanner onCta={() => {
                const el = document.getElementById('popular-products-section')
                el?.scrollIntoView({ behavior: 'smooth' })
              }} />
              <StatsBar />
            </LazySection>
          )}

          {/* Main Full Catalog View */}
          <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-6 space-y-8">
            {/* Catalog Header & Controls Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-400/10">
              <div className="flex items-center gap-2.5">
                <div>
                  <span className="pb-eyebrow">Browse the Catalog</span>
                  <h2 className="text-lg sm:text-xl font-bold pb-blue-heading tracking-tight mt-0.5">
                    {SUBCATEGORY_ROUTE_KEYS.includes(route)
                      ? SUBCATEGORY_ROUTES[route as string]?.label || 'Curated Collection'
                      : route === 'category' &&
                        categorySlugParam &&
                        SUBCATEGORY_ROUTE_KEYS.includes(categorySlugParam.toLowerCase() as Route)
                      ? SUBCATEGORY_ROUTES[categorySlugParam.toLowerCase()]?.label || 'Curated Collection'
                      : selectedCategory === 'all'
                      ? 'Complete Catalog — Every Product'
                      : selectedCategory}
                  </h2>
                </div>
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-mono font-semibold text-yellow-300 bg-[var(--pb-card)] border border-yellow-400/25">
                  {filteredProducts.length} items
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                {/* Price Filter */}
                <div className="flex items-center bg-[var(--pb-card)] p-1 rounded-xl border border-slate-400/15">
                  <button
                    onClick={() => setPriceFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs transition font-mono ${
                      priceFilter === 'all'
                        ? 'btn-gold-gradient text-slate-950 font-bold shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All
                  </button>
                  <button
                    onClick={() => setPriceFilter('under1000')}
                    className={`px-3 py-1.5 rounded-lg text-xs transition font-mono ${
                      priceFilter === 'under1000'
                        ? 'btn-gold-gradient text-slate-950 font-bold shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    &lt; 1k
                  </button>
                  <button
                    onClick={() => setPriceFilter('1000to5000')}
                    className={`px-3 py-1.5 rounded-lg text-xs transition font-mono ${
                      priceFilter === '1000to5000'
                        ? 'btn-gold-gradient text-slate-950 font-bold shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    1k - 5k
                  </button>
                  <button
                    onClick={() => setPriceFilter('above5000')}
                    className={`px-3 py-1.5 rounded-lg text-xs transition font-mono ${
                      priceFilter === 'above5000'
                        ? 'btn-gold-gradient text-slate-950 font-bold shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Hardware (5k+)
                  </button>
                </div>

                {/* Sort Dropdown */}
                <div className="flex items-center gap-1.5 bg-[var(--pb-card)] px-3 py-1.5 rounded-xl border border-slate-400/15 text-slate-300">
                  <ArrowUpDown className="w-3.5 h-3.5 text-yellow-400" />
                  <span className="text-slate-400 text-[11px] font-mono">Sort:</span>
                  <select
                    id="sort-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="bg-transparent text-white text-xs font-mono focus:outline-none cursor-pointer pr-1"
                  >
                    <option value="featured" className="bg-[var(--pb-card)] text-white">Featured</option>
                    <option value="price-low" className="bg-[var(--pb-card)] text-white">Price: Low to High</option>
                    <option value="price-high" className="bg-[var(--pb-card)] text-white">Price: High to Low</option>
                    <option value="rating" className="bg-[var(--pb-card)] text-white">Top Rated</option>
                    <option value="discount" className="bg-[var(--pb-card)] text-white">Biggest Discount</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Product Grid */}
            {filteredProducts.length === 0 ? (
              <div className="py-16 text-center flex flex-col items-center justify-center rounded-[22px] bg-[var(--pb-card)] border border-slate-400/15 p-8">
                <Search className="w-10 h-10 text-slate-500 mb-3" />
                <h3 className="text-base font-bold text-white mb-1">No matching items found</h3>
                <p className="text-xs text-slate-400 max-w-sm mb-4 font-sans">
                  Try adjusting your search keywords, exploring other category filters, or resetting price thresholds.
                </p>
                <button
                  onClick={() => {
                    setSearchQuery('')
                    setSelectedCategory('all')
                    setPriceFilter('all')
                  }}
                  className="px-4 py-2 rounded-xl btn-gold-gradient text-slate-950 font-bold text-xs transition font-mono"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3 sm:gap-4">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={`catalog-${product.id}`}
                    product={product}
                    currency={selectedCurrency}
                    onAddToCart={handleAddToCart}
                    onQuickView={handleQuickViewWithTracking}
                    onToggleWishlist={handleToggleWishlist}
                    isWishlisted={isWishlisted(product.id)}
                    onInstantBuy={handleInstantBuy}
                  />
                ))}
              </div>
            )}

            {/* DB-driven homepage builder sections (banners/testimonials/FAQ)
                — renders nothing until sections are configured in Admin → CMS
                — below the fold: code-split + deferred mount (perf §4) */}
            {selectedCategory === 'all' && !searchQuery && (
              <DeferredSection>
                <CmsHomepageSections />
              </DeferredSection>
            )}

            {/* FAQ — grounded in the live policies, with FAQPage JSON-LD */}
            {selectedCategory === 'all' && !searchQuery && (
              <LazySection>
                <FAQSection onNavigate={(path) => {
                  const slug = path.replace(/^\//, '')
                  if (
                    POLICY_ROUTES.includes(slug as Route) ||
                    CATEGORY_ROUTE_KEYS.includes(slug as Route) ||
                    SUBCATEGORY_ROUTE_KEYS.includes(slug as Route)
                  ) {
                    navigate(slug as Route)
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  } else {
                    navigatePath(path)
                  }
                }} />
              </LazySection>
            )}

            {/* Why Choose PlayBeat + Level-up CTA (design PDF sections) */}
            {selectedCategory === 'all' && !searchQuery && (
              <>
                <LazySection>
                  <WhyChoosePlayBeat onExploreCategories={() => {
                    const el = document.getElementById('shop-by-category')
                    el?.scrollIntoView({ behavior: 'smooth' })
                  }} />
                </LazySection>
                <LazySection>
                  <LevelUpCta onCta={() => {
                    const el = document.getElementById('popular-products-section')
                    el?.scrollIntoView({ behavior: 'smooth' })
                  }} />
                </LazySection>
              </>
            )}

            {/* Bottom Trust Features Bar (Matching Screenshot 3) — below fold */}
            <LazySection>
              <TrustFeatures />
            </LazySection>
          </main>

          {/* Get the App section — homepage only (admin visibility-controlled) */}
          {selectedCategory === 'all' && !searchQuery && (
            <DeferredSection>
              <AppDownloadSection />
            </DeferredSection>
          )}

          {/* Footer ad + Footer */}
          <Suspense fallback={null}>
            <AdSlot slotKey="pb-footer-leaderboard" className="max-w-5xl mx-auto px-4 mb-6" minHeight={110} />
          </Suspense>
          <Footer cms={cmsSettings} />

          {/* PWA install chip — storefront only (never on checkout/admin) */}
          <Suspense fallback={null}>
            <InstallPwaChip />
          </Suspense>

          {/* Google Consent Mode v2 banner — storefront surfaces only */}
          <Suspense fallback={null}>
            <ConsentBanner />
          </Suspense>

          {/* Quick View Modal — storefront only */}
          <QuickViewModal
            product={quickViewProduct}
            currency={selectedCurrency}
            isOpen={!!quickViewProduct}
            onClose={handleCloseQuickView}
            onAddToCart={handleAddToCart}
            onInstantBuy={handleInstantBuy}
            isWishlisted={quickViewProduct ? isWishlisted(quickViewProduct.id) : false}
            onToggleWishlist={handleToggleWishlist}
          />

          {/* Cart Drawer — requires signed-in user (no guest checkout).
              CTA hands off to the full-page /checkout experience. */}
          <CartDrawer
            isOpen={isCartOpen}
            onClose={() => setIsCartOpen(false)}
            cart={cart}
            currency={selectedCurrency}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveFromCart}
            onClearCart={handleClearCart}
            user={user}
            onRequireAuth={() => {
              setIsCartOpen(false)
              setIsAuthOpen(true)
              showToast('Please sign in to complete checkout')
            }}
            onProceedToCheckout={() => {
              setIsCartOpen(false)
              handleNavigatePath('/checkout')
            }}
          />

          {/* Wishlist Drawer */}
          <Suspense fallback={null}>
            <WishlistDrawer
              isOpen={isWishlistOpen}
              onClose={() => setIsWishlistOpen(false)}
              wishlist={wishlist}
              currency={selectedCurrency}
              onAddToCart={handleAddToCart}
              onRemoveWishlist={handleToggleWishlist}
            />
          </Suspense>

          {/* Sign Up / Sign In Modal — wired to backend /api/auth/* */}
          <Suspense fallback={null}>
            <AuthModal
              isOpen={isAuthOpen}
              onClose={() => setIsAuthOpen(false)}
              onSuccess={(u, token, meta) => {
                if (token) localStorage.setItem('playbeat_user_token', token)
                localStorage.setItem('playbeat_user', JSON.stringify(u))
                setUser(u)
                if (meta?.mode === 'signup') {
                  // New customer → straight into profile setup on /account
                  setAccountSetup(true)
                  showToast(`Welcome to PlayBeat, ${u.name}! Add your details for faster checkout.`)
                  navigate('account')
                } else {
                  showToast(`Welcome to PlayBeat, ${u.name}!`)
                }
              }}
            />
          </Suspense>

          {/* Account Profile Drawer — only when signed in */}
          {user && (
            <Suspense fallback={null}>
              <AccountDrawer
                isOpen={isAccountOpen}
                onClose={() => setIsAccountOpen(false)}
                activeTab={accountTab}
                onSelectTab={setAccountTab}
                user={user}
                currency={selectedCurrency}
                onSignOut={handleUserSignOut}
                onEditProfile={() => {
                  setIsAccountOpen(false)
                  setAccountSetup(true)
                  handleNavigatePath('/account')
                }}
                onOpenWishlist={() => {
                  setIsAccountOpen(false)
                  setIsWishlistOpen(true)
                }}
              />
            </Suspense>
          )}

          {/* Live Support bubble — storefront customers chat with the admin team */}
          <Suspense fallback={null}>
            <LiveSupportWidget user={user} onNavigate={handleNavigatePath} />
          </Suspense>
        </>
      )}
    </div>
  )
}
export default App
