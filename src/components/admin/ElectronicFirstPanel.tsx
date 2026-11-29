import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  FlaskConical,
  Globe,
  KeyRound,
  Loader2,
  Package,
  Percent,
  RefreshCw,
  Save,
  ScrollText,
  Search,
  ShoppingBag,
  Truck,
  Webhook,
  XCircle,
} from 'lucide-react'
import { ViewHeader, KpiTile } from './enterprise'

/* ============================================================================
   ELECTRONIC FIRST — SUPPLIER CONTROL CENTRE
   Connection settings, product synchronisation, supplier orders, webhook and
   API monitoring. Every value shown here comes from the authenticated backend
   (/api/admin/ef/*) — no mock data, no client-side credentials.
   ========================================================================== */

const API_BASE = (import.meta as any).env?.VITE_API_BASE || ''
const getAdminToken = () => localStorage.getItem('playbeat_admin_token')

async function efFetch(path: string, opts: RequestInit = {}) {
  const res = await fetch(`${API_BASE}/api/admin/${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getAdminToken()}`,
      ...(opts.headers || {}),
    },
    credentials: 'include',
  })
  const data = await res.json().catch(() => null)
  return { ok: res.ok, status: res.status, data }
}

const money = (value: number | null | undefined, currency = 'PKR') => {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  try {
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(n)
  } catch {
    return `${currency} ${n.toLocaleString()}`
  }
}

const when = (value: any) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })
}

const statusChip = (ok: boolean, onLabel: string, offLabel: string) => (
  <span
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-mono font-bold border ${
      ok
        ? 'bg-emerald-400/10 border-emerald-400/30 text-emerald-300'
        : 'bg-rose-400/10 border-rose-400/30 text-rose-300'
    }`}
  >
    {ok ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
    {ok ? onLabel : offLabel}
  </span>
)

const supplierOrderTone: Record<string, string> = {
  submitted: 'bg-sky-400/10 text-sky-300 border-sky-400/30',
  processing: 'bg-amber-400/10 text-amber-300 border-amber-400/30',
  completed: 'bg-emerald-400/10 text-emerald-300 border-emerald-400/30',
  failed: 'bg-rose-400/10 text-rose-300 border-rose-400/30',
  cancelled: 'bg-zinc-400/10 text-zinc-300 border-zinc-400/30',
  pending_configuration: 'bg-violet-400/10 text-violet-300 border-violet-400/30',
}

type Tab = 'connection' | 'products' | 'orders' | 'logs'

export const ElectronicFirstPanel: React.FC<{ onToast: (msg: string) => void }> = ({ onToast }) => {
  const [tab, setTab] = useState<Tab>('connection')
  const [status, setStatus] = useState<any>(null)
  const [overview, setOverview] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [testResult, setTestResult] = useState<any>(null)
  const [syncResult, setSyncResult] = useState<any>(null)

  // Write-only secret inputs
  const [apiKey, setApiKey] = useState('')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [form, setForm] = useState({
    apiBase: '',
    authHeader: 'X-API-Key',
    authScheme: '',
    markupPercent: '20',
    fxRate: '',
    supplierCurrency: 'USD',
    storeCurrency: 'PKR',
    enabled: false,
    autoSync: false,
    autoFulfill: true,
    autoDeactivateMissing: false,
    maxProducts: '1000',
    endpoints: {
      products: '/v1/products',
      order: '/v1/orders',
      orderStatus: '/v1/orders/{id}',
      balance: '/v1/account/balance',
    },
  })

  const [products, setProducts] = useState<any[]>([])
  const [productsMeta, setProductsMeta] = useState<any>({ total: 0, page: 1, totalPages: 1 })
  const [productQuery, setProductQuery] = useState('')
  const [productPage, setProductPage] = useState(1)
  const [productsLoading, setProductsLoading] = useState(false)

  const [orders, setOrders] = useState<any[]>([])
  const [ordersMeta, setOrdersMeta] = useState<any>({ total: 0, page: 1, totalPages: 1 })
  const [orderStatus, setOrderStatus] = useState('all')
  const [orderQuery, setOrderQuery] = useState('')
  const [orderPage, setOrderPage] = useState(1)
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [retrying, setRetrying] = useState<string | null>(null)

  const [logs, setLogs] = useState<any>({ syncLogs: [], apiLogs: [], webhookEvents: [] })
  const [logsLoading, setLogsLoading] = useState(false)
  const [logTab, setLogTab] = useState<'sync' | 'api' | 'webhook'>('sync')

  const [copied, setCopied] = useState(false)

  const applyStatus = useCallback((data: any) => {
    if (!data?.success) return
    setStatus(data)
    setOverview(data.overview || null)
    setForm({
      apiBase: data.apiBase || '',
      authHeader: data.authHeader || 'X-API-Key',
      authScheme: data.authScheme || '',
      markupPercent: String(data.markupPercent ?? 20),
      fxRate: data.fxRate ? String(data.fxRate) : '',
      supplierCurrency: data.supplierCurrency || 'USD',
      storeCurrency: data.storeCurrency || 'PKR',
      enabled: Boolean(data.enabled),
      autoSync: Boolean(data.autoSync),
      autoFulfill: data.autoFulfill !== false,
      autoDeactivateMissing: Boolean(data.autoDeactivateMissing),
      maxProducts: String(data.maxProducts ?? 1000),
      endpoints: { ...form.endpoints, ...(data.endpoints || {}) },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadStatus = useCallback(async () => {
    setLoading(true)
    const res = await efFetch('ef/status')
    setLoading(false)
    if (res.data?.success) applyStatus(res.data)
    else onToast(res.data?.error || 'Electronic First status could not be loaded.')
  }, [applyStatus, onToast])

  const loadProducts = useCallback(async (page = productPage, q = productQuery) => {
    setProductsLoading(true)
    const params = new URLSearchParams({ page: String(page), limit: '25' })
    if (q.trim()) params.set('q', q.trim())
    const res = await efFetch(`ef/products?${params.toString()}`)
    setProductsLoading(false)
    if (res.data?.success) {
      setProducts(res.data.products || [])
      setProductsMeta({ total: res.data.total, page: res.data.page, totalPages: res.data.totalPages })
    } else {
      onToast(res.data?.error || 'Supplier products could not be loaded.')
    }
  }, [productPage, productQuery, onToast])

  const loadOrders = useCallback(async (page = orderPage, statusFilter = orderStatus, q = orderQuery) => {
    setOrdersLoading(true)
    const params = new URLSearchParams({ page: String(page), limit: '25' })
    if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter)
    if (q.trim()) params.set('q', q.trim())
    const res = await efFetch(`ef/orders?${params.toString()}`)
    setOrdersLoading(false)
    if (res.data?.success) {
      setOrders(res.data.orders || [])
      setOrdersMeta({ total: res.data.total, page: res.data.page, totalPages: res.data.totalPages })
    } else {
      onToast(res.data?.error || 'Supplier orders could not be loaded.')
    }
  }, [orderPage, orderStatus, orderQuery, onToast])

  const loadLogs = useCallback(async () => {
    setLogsLoading(true)
    const res = await efFetch('ef/logs')
    setLogsLoading(false)
    if (res.data?.success) {
      setLogs({
        syncLogs: res.data.syncLogs || [],
        apiLogs: res.data.apiLogs || [],
        webhookEvents: res.data.webhookEvents || [],
      })
    } else {
      onToast(res.data?.error || 'Supplier logs could not be loaded.')
    }
  }, [onToast])

  useEffect(() => {
    loadStatus()
  }, [loadStatus])

  useEffect(() => {
    if (tab === 'products') loadProducts(productPage, productQuery)
  }, [tab, productPage, loadProducts, productQuery])

  useEffect(() => {
    if (tab === 'orders') loadOrders(orderPage, orderStatus, orderQuery)
  }, [tab, orderPage, orderStatus, orderQuery, loadOrders])

  useEffect(() => {
    if (tab === 'logs') loadLogs()
  }, [tab, loadLogs])

  const saveSettings = async () => {
    setSaving(true)
    setTestResult(null)
    const body: any = {
      apiBase: form.apiBase.trim(),
      authHeader: form.authHeader.trim(),
      authScheme: form.authScheme.trim(),
      markupPercent: Number(form.markupPercent),
      fxRate: form.fxRate === '' ? 0 : Number(form.fxRate),
      supplierCurrency: form.supplierCurrency.trim().toUpperCase(),
      storeCurrency: form.storeCurrency.trim().toUpperCase(),
      enabled: form.enabled,
      autoSync: form.autoSync,
      autoFulfill: form.autoFulfill,
      autoDeactivateMissing: form.autoDeactivateMissing,
      maxProducts: Number(form.maxProducts),
      endpoints: form.endpoints,
    }
    if (apiKey.trim()) body.apiKey = apiKey.trim()
    if (webhookSecret.trim()) body.webhookSecret = webhookSecret.trim()

    const res = await efFetch('ef/settings', { method: 'PUT', body: JSON.stringify(body) })
    setSaving(false)
    if (res.data?.success) {
      setApiKey('')
      setWebhookSecret('')
      applyStatus(res.data)
      onToast('Electronic First settings saved.')
    } else {
      onToast(res.data?.error || 'Settings could not be saved.')
    }
  }

  const runTest = async () => {
    setTesting(true)
    setTestResult(null)
    const res = await efFetch('ef/test', { method: 'POST' })
    setTesting(false)
    setTestResult({ ...(res.data?.result || {}), httpStatus: res.status })
    onToast(res.data?.success ? 'Connection succeeded.' : res.data?.result?.error || 'Connection test failed.')
  }

  const runSync = async (mode: 'quick' | 'full') => {
    setSyncing(true)
    setSyncResult(null)
    const res = await efFetch('ef/sync', { method: 'POST', body: JSON.stringify({ mode }) })
    setSyncing(false)
    setSyncResult(res.data?.result || { ok: false, error: res.data?.error })
    onToast(res.data?.message || res.data?.error || 'Synchronisation finished.')
    loadStatus()
    if (tab === 'products') loadProducts(1, productQuery)
  }

  const toggleProduct = async (product: any) => {
    const res = await efFetch('ef/product-toggle', {
      method: 'POST',
      body: JSON.stringify({ productId: product.id, active: !product.active }),
    })
    if (res.data?.success) {
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, active: res.data.active } : p)))
      onToast(`${product.name} ${res.data.active ? 'enabled' : 'disabled'}.`)
    } else {
      onToast(res.data?.error || 'Visibility update failed.')
    }
  }

  const retryOrder = async (orderNumber: string) => {
    setRetrying(orderNumber)
    const res = await efFetch('ef/orders/retry', {
      method: 'POST',
      body: JSON.stringify({ orderNumber }),
    })
    setRetrying(null)
    if (res.data?.success) {
      onToast(`Supplier order ${orderNumber} resubmitted.`)
      loadOrders()
      loadStatus()
    } else {
      onToast(res.data?.result?.error || res.data?.error || 'Supplier retry failed.')
    }
  }

  const copyWebhook = () => {
    const url = status?.webhookUrl
    if (!url) return
    try {
      navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard unavailable */
    }
  }

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode; count?: number }> = useMemo(
    () => [
      { id: 'connection', label: 'Connection', icon: <Globe className="w-3.5 h-3.5" /> },
      { id: 'products', label: 'Products', icon: <Package className="w-3.5 h-3.5" />, count: overview?.totalProducts },
      { id: 'orders', label: 'Supplier Orders', icon: <Truck className="w-3.5 h-3.5" />, count: overview?.pendingSupplierOrders },
      { id: 'logs', label: 'Logs & Webhooks', icon: <ScrollText className="w-3.5 h-3.5" /> },
    ],
    [overview]
  )

  const field = 'w-full rounded-xl bg-[#0B0F19] border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-400/50 focus:ring-1 focus:ring-sky-400/20'
  const label = 'block text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-1.5'

  return (
    <div className="space-y-5">
      <ViewHeader
        icon={<Truck className="w-5 h-5" />}
        tone="gold"
        chipA="#fcd34d"
        chipB="#f59e0b"
        chipGlow="rgba(245,158,11,0.35)"
        title="Electronic First — Supplier Integration"
        desc="Product sync, automated ordering, signed webhooks and API monitoring."
        actions={
          <>
            <button
              onClick={loadStatus}
              disabled={loading}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#121622] hover:bg-[#181d2d] border border-white/10 text-[11px] font-semibold text-zinc-200 transition disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              onClick={() => runSync('quick')}
              disabled={syncing || !status?.configured?.apiKey}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/30 text-[11px] font-bold text-amber-300 transition disabled:opacity-40"
            >
              {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Quick Sync
            </button>
          </>
        }
      />

      {/* Partner-docs honesty banner */}
      <div className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.04] p-4 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-300 mt-0.5 shrink-0" />
        <div className="text-[11px] leading-relaxed text-amber-100/80">
          <strong className="text-amber-200">Verify against the Partner Hub.</strong> Electronic First distributes the
          authoritative API reference and Postman collection to approved partners. The endpoint paths below are
          configurable defaults — run <em>Test Connection</em> and a <em>Quick Sync</em> before enabling automated
          fulfilment. No credentials are ever returned to this browser.
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiTile
          label="Supplier Products"
          value={overview?.totalProducts ?? '—'}
          sub={<span className="text-zinc-500">{overview?.activeProducts ?? 0} live</span>}
          rail="#fcd34d"
          icon={<Package className="w-4 h-4 text-amber-300" />}
        />
        <KpiTile
          label="Pending Supplier Orders"
          value={overview?.pendingSupplierOrders ?? '—'}
          sub={<span className="text-amber-300">{overview?.failedSupplierOrders ?? 0} failed</span>}
          rail="#38bdf8"
          icon={<Truck className="w-4 h-4 text-sky-300" />}
        />
        <KpiTile
          label="Webhook Events"
          value={overview?.webhookEvents ?? '—'}
          sub={<span className="text-zinc-500">signed deliveries</span>}
          rail="#a78bfa"
          icon={<Webhook className="w-4 h-4 text-violet-300" />}
        />
        <KpiTile
          label="Last Sync"
          value={overview?.lastSync ? `${overview.lastSync.fetched ?? 0}` : '—'}
          sub={<span className="text-zinc-500">{when(overview?.lastSync?.at)}</span>}
          rail="#34d399"
          icon={<RefreshCw className="w-4 h-4 text-emerald-300" />}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/5 pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-[11px] font-semibold transition border ${
              tab === t.id
                ? 'bg-amber-400/10 border-amber-400/30 text-amber-200'
                : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined && t.count !== null && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/5 text-[9px] font-mono text-zinc-300">{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* ================= CONNECTION ================= */}
      {tab === 'connection' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#0B0F19] border border-white/5 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400" /> API Key
                </span>
                {statusChip(Boolean(status?.configured?.apiKey), 'CONFIGURED', 'MISSING')}
              </div>
              <p className="text-xs text-zinc-300 font-mono mt-2 truncate">{status?.masked?.apiKey || '— not set —'}</p>
              <p className="text-[10px] text-zinc-500 mt-1">Source: {status?.sources?.apiKey || '—'}</p>
            </div>
            <div className="rounded-2xl bg-[#0B0F19] border border-white/5 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                  <Webhook className="w-3.5 h-3.5 text-sky-400" /> Webhook Secret
                </span>
                {statusChip(Boolean(status?.configured?.webhookSecret), 'CONFIGURED', 'MISSING')}
              </div>
              <p className="text-xs text-zinc-300 font-mono mt-2 truncate">
                {status?.masked?.webhookSecret || '— not set —'}
              </p>
              <p className="text-[10px] text-zinc-500 mt-1">Source: {status?.sources?.webhookSecret || '—'}</p>
            </div>
            <div className="rounded-2xl bg-[#0B0F19] border border-white/5 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-emerald-400" /> API Base
                </span>
                {statusChip(Boolean(status?.configured?.apiBase), 'SET', 'NOT SET')}
              </div>
              <p className="text-xs text-zinc-300 font-mono mt-2 truncate">{status?.apiBase || '—'}</p>
              <p className="text-[10px] text-zinc-500 mt-1">Auth: {status?.authHeader || 'X-API-Key'}</p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0B0F19] border border-sky-400/20 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-mono uppercase tracking-wider text-sky-300/90 mb-1">
                Register this receiver in the Electronic First Partner Hub
              </p>
              <p className="text-xs text-white font-mono truncate">{status?.webhookUrl || '…'}</p>
            </div>
            <button
              onClick={copyWebhook}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-sky-400/10 border border-sky-400/30 text-sky-300 text-[11px] font-semibold hover:bg-sky-400/20 transition shrink-0"
            >
              {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy URL'}
            </button>
          </div>

          <div className="rounded-2xl bg-[#0B0F19] border border-white/5 p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={label}>API Key {status?.configured?.apiKey && '(leave blank to keep current)'}</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={status?.masked?.apiKey || 'Paste Partner API key'}
                  className={field}
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label className={label}>
                  Webhook Secret {status?.configured?.webhookSecret && '(leave blank to keep current)'}
                </label>
                <input
                  type="password"
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder={status?.masked?.webhookSecret || 'HMAC signing secret'}
                  className={field}
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label className={label}>API Base URL</label>
                <input
                  value={form.apiBase}
                  onChange={(e) => setForm((f) => ({ ...f, apiBase: e.target.value }))}
                  placeholder="https://api.partner-host.example"
                  className={field}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>Auth Header</label>
                  <input
                    value={form.authHeader}
                    onChange={(e) => setForm((f) => ({ ...f, authHeader: e.target.value }))}
                    className={field}
                  />
                </div>
                <div>
                  <label className={label}>Auth Scheme</label>
                  <input
                    value={form.authScheme}
                    onChange={(e) => setForm((f) => ({ ...f, authScheme: e.target.value }))}
                    placeholder="Bearer / blank"
                    className={field}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className={label}>
                  <Percent className="w-3 h-3 inline mr-1" /> Markup %
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={form.markupPercent}
                  onChange={(e) => setForm((f) => ({ ...f, markupPercent: e.target.value }))}
                  className={field}
                />
              </div>
              <div>
                <label className={label}>FX Rate (store per supplier)</label>
                <input
                  type="number"
                  min={0}
                  step="0.0001"
                  value={form.fxRate}
                  onChange={(e) => setForm((f) => ({ ...f, fxRate: e.target.value }))}
                  placeholder="e.g. 278.5"
                  className={field}
                />
              </div>
              <div>
                <label className={label}>Supplier Currency</label>
                <input
                  value={form.supplierCurrency}
                  onChange={(e) => setForm((f) => ({ ...f, supplierCurrency: e.target.value }))}
                  maxLength={3}
                  className={field}
                />
              </div>
              <div>
                <label className={label}>Store Currency</label>
                <input
                  value={form.storeCurrency}
                  onChange={(e) => setForm((f) => ({ ...f, storeCurrency: e.target.value }))}
                  maxLength={3}
                  className={field}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                { key: 'enabled', title: 'Integration enabled', desc: 'Master switch for sync + ordering' },
                { key: 'autoSync', title: 'Automatic product sync', desc: 'Reserved for the scheduled job' },
                { key: 'autoFulfill', title: 'Automated supplier ordering', desc: 'Submit paid orders to Electronic First' },
                { key: 'autoDeactivateMissing', title: 'Auto-hide missing products', desc: 'Disable products absent from a full sync' },
              ].map((row) => (
                <label
                  key={row.key}
                  className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean((form as any)[row.key])}
                    onChange={(e) => setForm((f) => ({ ...f, [row.key]: e.target.checked }))}
                    className="mt-0.5 accent-amber-400"
                  />
                  <span>
                    <span className="block text-xs font-semibold text-white">{row.title}</span>
                    <span className="block text-[10px] text-zinc-500">{row.desc}</span>
                  </span>
                </label>
              ))}
            </div>

            <details className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
              <summary className="text-[11px] font-semibold text-zinc-300 cursor-pointer">
                Endpoint paths (confirm in Partner Hub)
              </summary>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                {Object.entries(form.endpoints).map(([key, value]) => (
                  <div key={key}>
                    <label className={label}>{key}</label>
                    <input
                      value={value}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, endpoints: { ...f.endpoints, [key]: e.target.value } }))
                      }
                      className={field}
                    />
                  </div>
                ))}
              </div>
            </details>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                onClick={saveSettings}
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save Settings
              </button>
              <button
                onClick={runTest}
                disabled={testing}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 transition disabled:opacity-60"
              >
                {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
                Test Connection
              </button>
              <button
                onClick={() => runSync('full')}
                disabled={syncing || !status?.configured?.apiKey}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 transition disabled:opacity-40"
              >
                {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Full Sync
              </button>
            </div>

            {testResult && (
              <div
                className={`rounded-xl border p-3 text-[11px] font-mono ${
                  testResult.ok
                    ? 'border-emerald-400/30 bg-emerald-400/5 text-emerald-200'
                    : 'border-rose-400/30 bg-rose-400/5 text-rose-200'
                }`}
              >
                {testResult.ok
                  ? `OK · HTTP ${testResult.status} · ${testResult.latencyMs}ms · ${testResult.sampleCount} sample product(s) · ${testResult.endpoint}`
                  : `FAILED · ${testResult.error || `HTTP ${testResult.status}`}${testResult.endpoint ? ` · ${testResult.endpoint}` : ''}`}
              </div>
            )}
            {syncResult && (
              <div
                className={`rounded-xl border p-3 text-[11px] font-mono ${
                  syncResult.ok
                    ? 'border-emerald-400/30 bg-emerald-400/5 text-emerald-200'
                    : 'border-amber-400/30 bg-amber-400/5 text-amber-200'
                }`}
              >
                {`fetched ${syncResult.fetched ?? 0} · created ${syncResult.created ?? 0} · updated ${
                  syncResult.updated ?? 0
                } · skipped ${syncResult.skipped ?? 0} · unavailable ${syncResult.deactivated ?? 0}${
                  syncResult.error ? ` · ${syncResult.error}` : ''
                }`}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= PRODUCTS ================= */}
      {tab === 'products' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 bg-[#0B0F19] border border-white/10 rounded-xl px-3 py-2 w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-zinc-500" />
              <input
                value={productQuery}
                onChange={(e) => {
                  setProductQuery(e.target.value)
                  setProductPage(1)
                }}
                placeholder="Search supplier products…"
                className="bg-transparent text-xs text-white placeholder:text-zinc-600 focus:outline-none w-full"
              />
            </div>
            <div className="text-[10px] font-mono text-zinc-500">
              {productsMeta.total} products · page {productsMeta.page}/{productsMeta.totalPages}
            </div>
          </div>

          <div className="rounded-2xl border border-white/5 bg-[#0B0F19] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-white/[0.03] text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-3 py-2.5">Product</th>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5">Cost</th>
                    <th className="px-3 py-2.5">Store Price</th>
                    <th className="px-3 py-2.5">Supplier</th>
                    <th className="px-3 py-2.5">Visible</th>
                    <th className="px-3 py-2.5">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {productsLoading && (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                        <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading supplier products…
                      </td>
                    </tr>
                  )}
                  {!productsLoading && products.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                        No supplier products yet. Run a sync after saving valid credentials.
                      </td>
                    </tr>
                  )}
                  {!productsLoading &&
                    products.map((p) => (
                      <tr key={p.id} className="border-t border-white/5 hover:bg-white/[0.02]">
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={p.image || '/playbeat-logo.png'}
                              alt=""
                              className="w-8 h-8 rounded-lg object-cover bg-white/5 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-white font-semibold truncate max-w-[260px]">{p.name}</div>
                              <div className="text-[9px] font-mono text-zinc-500 truncate">
                                {p.supplierSku || p.sku} · {p.supplierProductId}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-zinc-400">{p.category || '—'}</td>
                        <td className="px-3 py-2.5 font-mono text-zinc-400">
                          {p.supplierPrice != null ? `${p.supplierCurrency} ${Number(p.supplierPrice).toFixed(2)}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-white">
                          {money(p.price, p.currency || 'PKR')}
                          {p.supplierPricingError && (
                            <div className="text-[9px] text-rose-300">{p.supplierPricingError}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[9px] font-mono font-bold ${
                              p.supplierAvailable
                                ? 'bg-emerald-400/10 border-emerald-400/30 text-emerald-300'
                                : 'bg-rose-400/10 border-rose-400/30 text-rose-300'
                            }`}
                          >
                            {p.supplierStatus || (p.supplierAvailable ? 'available' : 'unavailable')}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            onClick={() => toggleProduct(p)}
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                              p.active ? 'bg-emerald-500/70' : 'bg-zinc-700'
                            }`}
                            title={p.active ? 'Disable product' : 'Enable product'}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                                p.active ? 'translate-x-[18px]' : 'translate-x-[3px]'
                              }`}
                            />
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-[10px] font-mono text-zinc-500">{when(p.supplierUpdatedAt)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setProductPage((p) => Math.max(1, p - 1))}
              disabled={productsMeta.page <= 1}
              className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-zinc-300 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => setProductPage((p) => Math.min(productsMeta.totalPages, p + 1))}
              disabled={productsMeta.page >= productsMeta.totalPages}
              className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-zinc-300 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* ================= ORDERS ================= */}
      {tab === 'orders' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-2 bg-[#0B0F19] border border-white/10 rounded-xl px-3 py-2 w-64">
                <Search className="w-3.5 h-3.5 text-zinc-500" />
                <input
                  value={orderQuery}
                  onChange={(e) => {
                    setOrderQuery(e.target.value)
                    setOrderPage(1)
                  }}
                  placeholder="Order number / supplier id"
                  className="bg-transparent text-xs text-white placeholder:text-zinc-600 focus:outline-none w-full"
                />
              </div>
              <select
                value={orderStatus}
                onChange={(e) => {
                  setOrderStatus(e.target.value)
                  setOrderPage(1)
                }}
                className="bg-[#0B0F19] border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-200"
              >
                {['all', 'submitted', 'processing', 'completed', 'failed', 'cancelled', 'pending_configuration'].map(
                  (s) => (
                    <option key={s} value={s}>
                      {s.replace(/_/g, ' ')}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className="text-[10px] font-mono text-zinc-500">
              {ordersMeta.total} supplier orders · page {ordersMeta.page}/{ordersMeta.totalPages}
            </div>
          </div>

          <div className="rounded-2xl border border-white/5 bg-[#0B0F19] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-white/[0.03] text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-3 py-2.5">PlayBeat Order</th>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Total</th>
                    <th className="px-3 py-2.5">Supplier Ref</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Updated</th>
                    <th className="px-3 py-2.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {ordersLoading && (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                        <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading supplier orders…
                      </td>
                    </tr>
                  )}
                  {!ordersLoading && orders.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                        No supplier orders yet. Paid orders containing Electronic First products appear here.
                      </td>
                    </tr>
                  )}
                  {!ordersLoading &&
                    orders.map((o) => (
                      <tr key={o.id} className="border-t border-white/5 hover:bg-white/[0.02]">
                        <td className="px-3 py-2.5 font-mono text-white">{o.orderNumber || '—'}</td>
                        <td className="px-3 py-2.5">
                          <div className="text-zinc-200">{o.customerName || '—'}</div>
                          <div className="text-[9px] text-zinc-500">{o.customerEmail || ''}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-zinc-300">
                          {o.totalAmount != null ? money(o.totalAmount, o.currency || 'PKR') : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[10px] text-zinc-400">{o.supplierOrderId || '—'}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[9px] font-mono font-bold ${
                              supplierOrderTone[o.status] || 'bg-white/5 text-zinc-300 border-white/10'
                            }`}
                          >
                            {String(o.status || 'unknown').replace(/_/g, ' ')}
                          </span>
                          {o.error && <div className="text-[9px] text-rose-300 mt-1 max-w-[200px] truncate">{o.error}</div>}
                        </td>
                        <td className="px-3 py-2.5 text-[10px] font-mono text-zinc-500">{when(o.updatedAt)}</td>
                        <td className="px-3 py-2.5 text-right">
                          {o.orderNumber && o.paymentStatus === 'paid' && o.status !== 'completed' && (
                            <button
                              onClick={() => retryOrder(o.orderNumber)}
                              disabled={retrying === o.orderNumber}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-400/10 border border-amber-400/30 text-amber-300 text-[10px] font-semibold hover:bg-amber-400/20 disabled:opacity-50"
                            >
                              {retrying === o.orderNumber ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3 h-3" />
                              )}
                              Retry
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
              disabled={ordersMeta.page <= 1}
              className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-zinc-300 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => setOrderPage((p) => Math.min(ordersMeta.totalPages, p + 1))}
              disabled={ordersMeta.page >= ordersMeta.totalPages}
              className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-zinc-300 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* ================= LOGS ================= */}
      {tab === 'logs' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'sync' as const, label: `Sync logs (${logs.syncLogs.length})` },
              { id: 'api' as const, label: `API logs (${logs.apiLogs.length})` },
              { id: 'webhook' as const, label: `Webhook events (${logs.webhookEvents.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setLogTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-mono font-semibold border transition ${
                  logTab === t.id
                    ? 'bg-sky-400/10 border-sky-400/30 text-sky-200'
                    : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              onClick={loadLogs}
              className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[10px] text-zinc-300"
            >
              <RefreshCw className={`w-3 h-3 ${logsLoading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>

          <div className="rounded-2xl border border-white/5 bg-[#0B0F19] overflow-hidden">
            <div className="overflow-x-auto">
              {logTab === 'sync' && (
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-white/[0.03] text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                    <tr>
                      <th className="px-3 py-2.5">When</th>
                      <th className="px-3 py-2.5">Mode</th>
                      <th className="px-3 py-2.5">Result</th>
                      <th className="px-3 py-2.5">Fetched</th>
                      <th className="px-3 py-2.5">Created</th>
                      <th className="px-3 py-2.5">Updated</th>
                      <th className="px-3 py-2.5">Errors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.syncLogs.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                          No synchronisation runs recorded yet.
                        </td>
                      </tr>
                    )}
                    {logs.syncLogs.map((l: any) => (
                      <tr key={l.id} className="border-t border-white/5">
                        <td className="px-3 py-2.5 text-[10px] font-mono text-zinc-400">{when(l.at)}</td>
                        <td className="px-3 py-2.5 text-zinc-300">{l.mode}</td>
                        <td className="px-3 py-2.5">
                          {statusChip(Boolean(l.ok), 'OK', 'FAILED')}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-zinc-300">{l.fetched ?? 0}</td>
                        <td className="px-3 py-2.5 font-mono text-emerald-300">{l.created ?? 0}</td>
                        <td className="px-3 py-2.5 font-mono text-sky-300">{l.updated ?? 0}</td>
                        <td className="px-3 py-2.5 text-[10px] text-rose-300 max-w-[260px] truncate">
                          {(l.errors || []).join(' · ') || l.error || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {logTab === 'api' && (
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-white/[0.03] text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                    <tr>
                      <th className="px-3 py-2.5">When</th>
                      <th className="px-3 py-2.5">Action</th>
                      <th className="px-3 py-2.5">Path</th>
                      <th className="px-3 py-2.5">HTTP</th>
                      <th className="px-3 py-2.5">Latency</th>
                      <th className="px-3 py-2.5">Result</th>
                      <th className="px-3 py-2.5">Actor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.apiLogs.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                          No API calls recorded yet.
                        </td>
                      </tr>
                    )}
                    {logs.apiLogs.map((l: any) => (
                      <tr key={l.id} className="border-t border-white/5">
                        <td className="px-3 py-2.5 text-[10px] font-mono text-zinc-400">{when(l.at)}</td>
                        <td className="px-3 py-2.5 text-zinc-300">{l.action}</td>
                        <td className="px-3 py-2.5 font-mono text-[10px] text-zinc-400 max-w-[220px] truncate">
                          {l.path || '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-zinc-300">{l.status ?? '—'}</td>
                        <td className="px-3 py-2.5 font-mono text-zinc-400">{l.latencyMs != null ? `${l.latencyMs}ms` : '—'}</td>
                        <td className="px-3 py-2.5">
                          {statusChip(Boolean(l.ok), 'OK', 'FAILED')}
                          {l.error && <div className="text-[9px] text-rose-300 mt-1 max-w-[220px] truncate">{l.error}</div>}
                        </td>
                        <td className="px-3 py-2.5 text-[10px] font-mono text-zinc-500">{l.actor || 'system'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {logTab === 'webhook' && (
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-white/[0.03] text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                    <tr>
                      <th className="px-3 py-2.5">Received</th>
                      <th className="px-3 py-2.5">Event</th>
                      <th className="px-3 py-2.5">Order</th>
                      <th className="px-3 py-2.5">Signature</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Keys</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.webhookEvents.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-3 py-8 text-center text-zinc-500">
                          No supplier webhook deliveries recorded yet.
                        </td>
                      </tr>
                    )}
                    {logs.webhookEvents.map((e: any) => (
                      <tr key={e.id} className="border-t border-white/5">
                        <td className="px-3 py-2.5 text-[10px] font-mono text-zinc-400">{when(e.receivedAt)}</td>
                        <td className="px-3 py-2.5 font-mono text-[10px] text-zinc-300 max-w-[220px] truncate">
                          {e.eventType}
                          <div className="text-[9px] text-zinc-600">{e.eventId}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-zinc-300">{e.orderNumber || '—'}</td>
                        <td className="px-3 py-2.5">{statusChip(Boolean(e.signatureOk), 'VALID', 'INVALID')}</td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex px-2 py-0.5 rounded border border-white/10 bg-white/5 text-[9px] font-mono text-zinc-300">
                            {e.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-emerald-300">{e.keysDelivered ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default ElectronicFirstPanel
