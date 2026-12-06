// /api/admin/* — consolidated admin router (verifyAdmin-protected)
// Routes:
//   POST   /api/admin/products                  (create product)
//   PUT    /api/admin/products/:id              (update product)
//   DELETE /api/admin/products/:id              (delete product)
//   POST   /api/admin/products/seed-if-empty    (safe seed)
//   POST   /api/admin/products/check-duplicate  (duplicate detection — variant suggestions)
//   POST   /api/admin/products/:id/variants     (attach a variant to an existing product)
//   GET    /api/admin/stats                     (dashboard KPIs)
//   GET    /api/admin/system-health             (DB ping, latency, collections, last backup)
//   GET    /api/admin/orders                    (recent orders list)
//   GET    /api/admin/orders-log                (full paginated order log w/ search + filters)
//   GET    /api/admin/top-products              (aggregated best sellers)
//   GET    /api/admin/revenue-chart             (daily revenue series)
//   GET    /api/admin/users                     (list all users)
//   GET    /api/admin/staff                     (list staff + super admin)
//   POST   /api/admin/staff/create              (super admin: create employee account)
//   POST   /api/admin/staff/delete              (super admin: remove staff account)
//   POST   /api/admin/staff/update              (super admin: update staff permissions/status)
//   POST   /api/admin/staff/promote             (assign staffId)
//   POST   /api/admin/staff/demote              (revoke staff role)
//   GET|POST /api/admin/backup                  (list restore points | create restore point)
//   POST   /api/admin/backup/restore            (super admin: restore from snapshot)
//   POST   /api/admin/backup/delete             (super admin: delete a restore point)
//   GET|PUT  /api/admin/cms/settings            (site settings read/update)
//   GET    /api/admin/profile                   (signed-in admin's full profile + activity)
//   PUT    /api/admin/profile                   (update own profile identity & preferences)
//   POST   /api/admin/profile/password          (change own password — bcrypt verified)
//   POST   /api/admin/profile/avatar           (upload cropped profile picture — validated)
//   DELETE /api/admin/profile/avatar           (remove profile picture)
//   GET    /api/admin/avatar?email=...         (public avatar image bytes — no secrets)
//   POST   /api/admin/documents/chunk          (vault upload — one base64 chunk)
//   POST   /api/admin/documents/finalize       (vault upload — assemble + validate + store; optional folderId)
//   GET    /api/admin/documents                (vault list + storage stats; ?q=&type=&folder=root|<id>)
//   GET    /api/admin/documents/folders        (vault folder list + per-folder counts)
//   POST   /api/admin/documents/folders        (create a vault folder)
//   PATCH  /api/admin/documents/folders/:id    (rename a vault folder)
//   DELETE /api/admin/documents/folders/:id    (delete a vault folder — optional moveFilesToRoot)
//   POST   /api/admin/documents/:id/move       (move a file between folders)
//   GET    /api/admin/documents/:id/download   (vault binary download — admin auth)
//   DELETE /api/admin/documents/:id            (vault delete — manager+ or uploader)
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { liveDashboardSummary } from '../_lib/playbeatLive.js';
import { ga4Report, adsenseReport } from "../_lib/googleReporting.js";
import { approvedVerifiedReviews, verifiedReviews } from "../_lib/reviewMetrics.js";
import crypto from "crypto";
import { importSupplierLicenses, findLicenseProduct, allocateOrderLicenses, isPlaceholderLicense } from "../_lib/licenses.js";
import { businessOrdersFilter, isTestOrder, PAID_ORDER_FILTER, NET_ORDER_AMOUNT, IS_PAID_ORDER, reportingWindow, LOW_STOCK_FILTER } from "../_lib/reporting.js";
import { ObjectId, GridFSBucket } from "mongodb";
import { getDb } from "../_lib/mongo.js";
import { formatProduct, stripHtmlText } from "../_lib/product.js";
import { slugify } from "../_lib/config.js";
// SEO Live Audit engine (crawls production, MongoDB-backed runs) + providers
import {
  startAudit,
  crawlBatch,
  finalizeAudit,
  getRunStatus,
  crawlOne,
} from "../_lib/seoAuditEngine.js";
import {
  gscSnapshot,
  gscInspectUrl,
  runPageSpeed,
  storePsiResult,
  storeGscSnapshot,
} from "../_lib/seoProviders.js";
import { SEO_SITE, loadRobots, parseHtmlSeo, resolveUrlChain } from "../_lib/seoCrawler.js";

// Live audit crawls and PageSpeed runs need more than the default function
// window — admin routes are authenticated so the raise is safe.
export const maxDuration = 60;
import {
  handleOptions,
  jsonOk,
  jsonError,
  requireAdmin,
  requireSuperAdmin,
  requireAuthority,
  requireStaffAuthority,
  requireGatewayTech,
  verifyAdmin,
  isItScoped,
  normalizeAuthority,
  hasAuthority,
  requirePermission,
  hasPermission,
  effectivePermissions,
  DEFAULT_PERMISSIONS,
  MODULE_PERMISSIONS,
  AuthenticatedRequest,
} from "../_lib/auth.js";
import { writeAudit } from "../_lib/audit.js";
import {
  couponAdminView,
  parseCouponPayload,
} from "../_lib/coupons.js";
import { ADMIN_EMAIL, ADMIN_PASSWORD, MONGODB_DB_NAME, PUBLIC_SITE_URL } from "../_lib/config.js";
import { hashPassword, comparePassword } from "../_lib/auth.js";
import { getRapidConfig, saveRapidConfig, describeGatewayStatus } from "../_lib/gatewayConfig.js";
import {
  createRefund,
  listRefunds,
  getRefund,
  cancelRefund,
  getRefundAccessToken,
} from "../_lib/rapidRefunds.js";
import {
  getTrackingConfig,
  saveTrackingConfig,
  sanitizeTrackingPatch,
} from "../_lib/trackingConfig.js";
import {
  getOAuthStatus,
  saveOAuthOverrides,
  sanitizeOAuthPatch,
} from "../_lib/oauthConfig.js";
import { getMetaCapiStatus } from "../_lib/metaCapi.js";
import { growthStatus } from '../_lib/growthStatus.js';
import { createRapidPayment } from "../_lib/rapidClient.js";
import { CMS_DEFAULTS } from "../cms/index.js";
import { describeEfStatus, saveEfConfig } from "../_lib/supplierConfig.js";
import {
  testEfConnection,
  syncEfProducts,
  efOverview,
  submitSupplierOrderForPaidOrder,
} from "../_lib/electronicFirst.js";
import { sitemapStats } from "../_lib/sitemap.js";
import { getAppRelease, setAppRelease, semverGte, APP_RELEASE_FALLBACK } from "../_lib/appRelease.js";
import {
  getMobileAppsConfig,
  saveMobileAppsConfig,
  sanitizeMobileAppsPatch,
  resolveQrValue,
  MOBILE_APPS_DEFAULTS,
} from "../_lib/mobileApps.js";
import {
  getWhatsAppConfig,
  saveWhatsAppConfig,
  sanitizeWhatsAppPatch,
  maskToken,
  sendWhatsAppMessage,
  normalizeRecipient,
  getNotifications,
  sendOrderNotification,
  defaultNotifications,
  WHATSAPP_EVENT_KEYS,
  type WhatsAppEventKey,
} from "../_lib/whatsapp.js";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Server-side region normalization (region-field upgrade task §29).
 * Mirrors the client editor's isValidRegionValue rules: collapse internal
 * whitespace, then reject values that are blank, control-character-bearing,
 * letter-less or longer than 60 chars by falling back to "Global" — the same
 * default the editor uses. Valid values (legacy regions, canonical countries
 * and admin-created custom regions) pass through EXACTLY as submitted —
 * nothing is renamed or auto-migrated server-side.
 */
function normalizeRegionValue(raw: any): string {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "Global";
  if (text.length < 2 || text.length > 60) return "Global";
  if (/[\u0000-\u001F\u007F]/.test(text)) return "Global";
  if (!/\p{L}/u.test(text)) return "Global";
  return text;
}

/**
 * Automatic duplicate-metadata detection for product saves.
 * Compares the incoming seo.title + effective meta description against every
 * other product in MongoDB. Advisory only — the caller includes the result as
 * `seoWarnings` in the API response; nothing is blocked or overwritten.
 */
async function checkProductSeoDuplicates(
  db: any,
  incoming: { excludeId?: string | null; seoTitle?: string; metaDescription?: string; shortDescription?: string; description?: string }
): Promise<Array<{ type: string; message: string; usedBy: Array<{ id: string; name: string; slug: string; sku: string }> }>> {
  const norm = (s: any) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  const incomingDesc =
    norm(incoming.metaDescription) ||
    norm(stripHtmlText(String(incoming.shortDescription || ""))) ||
    norm(stripHtmlText(String(incoming.description || "")));
  const incomingTitle = norm(incoming.seoTitle);
  if (!incomingTitle && incomingDesc.length < 30) return [];
  const docs = await db
    .collection("products")
    .find(
      incoming.excludeId ? { _id: { $ne: new ObjectId(incoming.excludeId) } } : {},
      { projection: { name: 1, slug: 1, sku: 1, seo: 1, shortDescription: 1, description: 1 } }
    )
    .toArray();
  const warnings: Array<{ type: string; message: string; usedBy: Array<{ id: string; name: string; slug: string; sku: string }> }> = [];
  const view = (d: any) => ({ id: String(d._id), name: d.name || d.sku || String(d._id), slug: d.slug || "", sku: d.sku || "" });
  if (incomingTitle) {
    const usedBy = docs.filter((d: any) => norm(d.seo?.title || "") === incomingTitle).map(view);
    if (usedBy.length) warnings.push({ type: "duplicate-title", message: `Duplicate SEO title detected — already used by ${usedBy.length} product(s).`, usedBy: usedBy.slice(0, 10) });
  }
  if (incomingDesc.length >= 30) {
    const usedBy = docs
      .filter((d: any) => {
        const other = norm(d.seo?.description || "") || norm(stripHtmlText(String(d.shortDescription || ""))) || norm(stripHtmlText(String(d.description || "")));
        return other && other === incomingDesc;
      })
      .map(view);
    if (usedBy.length) warnings.push({ type: "duplicate-description", message: `Duplicate meta description detected — already used by ${usedBy.length} product(s).`, usedBy: usedBy.slice(0, 10) });
  }
  return warnings;
}

// =====================================================================
// Documents vault — shared limits, whitelist and sniffing helpers.
// Vercel serverless caps request bodies at ~4.5MB, so files are uploaded
// in 2MB base64 chunks (POST /documents/chunk, ~2.7MB JSON body) and
// assembled on POST /documents/finalize. Bytes live in the GridFS bucket
// "admin_documents" (no 16MB document limit); metadata lives in the
// "admin_documents" collection, staging chunks in "admin_document_chunks".
// Files can be organized into folders ("admin_document_folders", flat list;
// documents carry denormalized folderId + folderName for cheap filtering).
// =====================================================================
const DOC_MAX_BYTES = 50 * 1024 * 1024; // 50MB per file
const DOC_CHUNK_MAX = 3 * 1024 * 1024; // decoded per-chunk ceiling
const DOC_ALLOWED_EXT: Record<string, { mime: string; group: string }> = {
  pdf: { mime: "application/pdf", group: "pdf" },
  doc: { mime: "application/msword", group: "word" },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    group: "word",
  },
  xls: { mime: "application/vnd.ms-excel", group: "excel" },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    group: "excel",
  },
  ppt: { mime: "application/vnd.ms-powerpoint", group: "slides" },
  pptx: {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    group: "slides",
  },
  apk: { mime: "application/vnd.android.package-archive", group: "apk" },
  zip: { mime: "application/zip", group: "archive" },
  rar: { mime: "application/vnd.rar", group: "archive" },
  "7z": { mime: "application/x-7z-compressed", group: "archive" },
  txt: { mime: "text/plain", group: "text" },
  csv: { mime: "text/csv", group: "text" },
};

/** BSON Binary → Buffer across driver shapes (legacy wrapper vs Uint8Array). */
function binaryToBuffer(stored: any): Buffer {
  if (Buffer.isBuffer(stored)) return stored;
  if (stored && Buffer.isBuffer(stored.buffer)) {
    return stored.buffer.subarray(0, stored.position || stored.buffer.length);
  }
  if (stored instanceof Uint8Array) return Buffer.from(stored);
  return Buffer.from(String(stored || ""), "base64");
}

/** Content sniffing — the declared extension must match the real bytes. */
function sniffDocument(ext: string, b: Buffer): boolean {
  if (b.length < 8) return ext === "txt" || ext === "csv";
  switch (ext) {
    case "pdf":
      return b.subarray(0, 5).toString("ascii") === "%PDF-";
    case "apk":
    case "zip":
    case "docx":
    case "xlsx":
    case "pptx":
      return b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5 || b[2] === 7);
    case "rar":
      return b.subarray(0, 4).toString("latin1") === "Rar!";
    case "7z":
      return (
        b[0] === 0x37 && b[1] === 0x7a && b[2] === 0xbc && b[3] === 0xaf && b[4] === 0x27 && b[5] === 0x1c
      );
    case "doc":
    case "xls":
    case "ppt":
      return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
    default:
      return true; // txt/csv — plain text carries no magic signature
  }
}

// ---------------------------------------------------------------------------
// PRODUCT IMAGE FIELD SANITIZATION (HTTP 413 root-cause wall)
// Image fields in product JSON must contain URLs/paths ONLY — never base64
// data URLs. Embedding base64 images inside product documents blew past the
// Vercel ~4.5MB serverless body cap (HTTP 413) and made Add/Edit Product
// unusable. Images go through POST /api/admin/media first; the product then
// references "/api/media/<id>" URLs.
// ---------------------------------------------------------------------------
const PRODUCT_IMAGE_FIELDS = ["image", "gallery", "galleryImages", "additionalImages"] as const;
const MAX_IMAGE_URLS_PER_FIELD = 12;

function sanitizeProductImageFields(body: any): { ok: boolean; field?: string } {
  if (!body || typeof body !== "object") return { ok: true };
  for (const field of PRODUCT_IMAGE_FIELDS) {
    const v = body[field];
    if (v == null) continue;
    if (typeof v === "string") {
      if (/^\s*data:image/i.test(v)) return { ok: false, field };
      body[field] = v.trim();
      continue;
    }
    if (Array.isArray(v)) {
      if (v.some((s: any) => typeof s === "string" && /^\s*data:image/i.test(s))) {
        return { ok: false, field };
      }
      body[field] = v
        .filter((s: any) => typeof s === "string" && s.trim())
        .map((s: any) => String(s).trim())
        .slice(0, MAX_IMAGE_URLS_PER_FIELD);
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// PER-PRODUCT SEO SANITIZATION — used by BOTH product create and update so the
// full SEO editor (title, description, canonical, robots, OG, X/Twitter,
// focus keyword) persists identically on every path. Default-true robots flags
// are stripped to keep documents lean.
// ---------------------------------------------------------------------------
function sanitizeProductSeo(s: any): any | undefined {
  if (!s || typeof s !== "object" || Array.isArray(s)) return undefined;
  const out: any = {
    title: s.title != null ? String(s.title).slice(0, 120) : undefined,
    description: s.description != null ? String(s.description).slice(0, 300) : undefined,
    canonicalUrl: s.canonicalUrl != null ? String(s.canonicalUrl).trim() : undefined,
    index: s.index === false ? false : true,
    follow: s.follow === false ? false : true,
    ogTitle: s.ogTitle != null ? String(s.ogTitle).slice(0, 120) : undefined,
    ogDescription: s.ogDescription != null ? String(s.ogDescription).slice(0, 300) : undefined,
    ogImage: s.ogImage != null ? String(s.ogImage).slice(0, 500) : undefined,
    twitterTitle: s.twitterTitle != null ? String(s.twitterTitle).slice(0, 120) : undefined,
    twitterDescription: s.twitterDescription != null ? String(s.twitterDescription).slice(0, 300) : undefined,
    twitterImage: s.twitterImage != null ? String(s.twitterImage).slice(0, 500) : undefined,
    focusKeyword: s.focusKeyword != null ? String(s.focusKeyword).slice(0, 120) : undefined,
    secondaryKeywords: Array.isArray(s.secondaryKeywords)
      ? s.secondaryKeywords.slice(0, 15).map((k: any) => String(k).slice(0, 60))
      : undefined,
  };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  if (out.index === true) delete out.index; // default — omitted
  if (out.follow === true) delete out.follow;
  return Object.keys(out).length ? out : undefined;
}

// Per-image alt/title metadata — URLS ONLY (base64 rejected like image fields)
function sanitizeGalleryMeta(v: any): { ok: boolean; value?: any[] } {
  if (v == null) return { ok: true };
  if (!Array.isArray(v)) return { ok: false };
  const out: any[] = [];
  for (const item of v.slice(0, 16)) {
    if (!item || typeof item !== "object") return { ok: false };
    const url = item.url != null ? String(item.url).trim() : "";
    if (!url || /^\s*data:image/i.test(url)) return { ok: false };
    const entry: any = { url: url.slice(0, 500) };
    if (item.alt != null && String(item.alt).trim()) entry.alt = String(item.alt).trim().slice(0, 200);
    if (item.title != null && String(item.title).trim()) entry.title = String(item.title).trim().slice(0, 200);
    out.push(entry);
  }
  return { ok: true, value: out };
}

// ---------------------------------------------------------------------------
// GOOGLE SEARCH CONSOLE — official API only, env-configured only.
// Required env vars (never hardcoded, never accepted from the client):
//   GOOGLE_SEARCH_CONSOLE_PROPERTY       e.g. sc-domain:playbeat.digital
//   GOOGLE_SERVICE_ACCOUNT_EMAIL         service account address (GSC owner)
//   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY   PEM private key
// Indexing CANNOT be forced — only sitemap submission + search analytics are
// implemented (both officially supported for ecommerce properties).
// ---------------------------------------------------------------------------
function gscEnv() {
  const property = process.env.GOOGLE_SEARCH_CONSOLE_PROPERTY || "";
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "";
  const key = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  return { property, email, key, configured: Boolean(property && email && key) };
}

async function gscAccessToken(email: string, key: string): Promise<string> {
  const b64url = (input: Buffer | string) =>
    Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/webmasters",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3300,
      iat: now,
    })
  );
  const signature = b64url(
    crypto.createSign("RSA-SHA256").update(`${header}.${claim}`).sign(key)
  );
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claim}.${signature}`,
    }),
  });
  const tokenData: any = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !tokenData?.access_token) {
    throw new Error(tokenData?.error_description || tokenData?.error || `Google token exchange failed (${tokenRes.status})`);
  }
  return String(tokenData.access_token);
}

export default async function handler(req: AuthenticatedRequest, res: VercelResponse) {
  if (handleOptions(req, res)) return;

  // Extract sub-path from req.url (Vercel rewrites /api/auth/:path* → /api/auth)
  // So we parse the ORIGINAL path from req.url to get the sub-route
  const url = new URL(req.url || '', 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);
  // Drop the first 2 segments ("api", "auth" or "products" etc.)
  const pathSegments = parts.slice(2);
  const route = pathSegments.join("/").toLowerCase();

  // PUBLIC: avatar image bytes — <img> tags cannot send Authorization headers,
  // so this single read-only route is exempt from the admin gate. It only ever
  // returns stored image bytes — no secrets, no user data beyond the picture.
  // GET + HEAD on both public byte routes: crawlers (Google Shopping image
  // precheck) probe with HEAD — the admin gate must not turn it into a 401,
  // which Merchant Center records as an unreachable image.
  const isPublicAvatarGet = route === "avatar" && (req.method === "GET" || req.method === "HEAD");
  // PUBLIC: product media bytes (GET /api/admin/media?id=<assetId>) — same
  // reasoning as the avatar: storefront <img> tags need anonymous access to
  // images uploaded through POST /api/admin/media. Read-only, bytes only.
  const isPublicMediaGet = route === "media" && (req.method === "GET" || req.method === "HEAD");
  if (!isPublicAvatarGet && !isPublicMediaGet && !requireAdmin(req, res)) return;

  // IT-scope enforcement: accounts with the "it" power authority may ONLY use
  // the payment-gateway routes (and their own profile / the public avatar).
  // Every other admin route rejects them server-side — the UI hiding nav is
  // convenience, this is the actual wall.
  {
    const currentAdmin = verifyAdmin(req as any);
    if (
      isItScoped(currentAdmin) &&
      !route.startsWith("gateway") &&
      route !== "profile" &&
      route !== "avatar"
    ) {
      return jsonError(res, "IT accounts are scoped to the Payment Gateway panel only.", 403);
    }
  }

  let db;
  try { db = await getDb(); } catch { return jsonError(res, "Database unavailable. Please retry.", 503); }

  if (route === 'growth-status' && req.method === 'GET') {
    if (!requirePermission(req,res,'inventory')) return;
    try { return jsonOk(res,{success:true,dashboard:await growthStatus(db)}); }
    catch { return jsonError(res,'Growth status could not be loaded.',503); }
  }

  if (route === 'playbeat-live' && req.method === 'GET') {
    if (!requirePermission(req, res, 'inventory')) return;
    try { return jsonOk(res, { success: true, dashboard: await liveDashboardSummary(db, req.query.days) }); }
    catch { return jsonError(res, 'Live dashboard could not be loaded.', 503); }
  }

  // ============ GOOGLE REPORTING (GA4 + AdSense, service-account backed) ============
  // Real Google metrics for the admin Analytics page. Unconfigured or failing
  // integrations return { available: false, reason } — placeholder numbers are
  // never substituted (admin data policy).
  if (route === "google/ga4" && req.method === "GET") {
    if (!requirePermission(req, res, "analytics")) return;
    const q = new URL(req.url || "", "http://localhost").searchParams;
    const days = Math.min(90, Math.max(7, parseInt(String(q.get("days") || "28"), 10) || 28));
    return jsonOk(res, { success: true, ga4: await ga4Report(days) });
  }
  if (route === "google/adsense" && req.method === "GET") {
    if (!requirePermission(req, res, "analytics")) return;
    const q = new URL(req.url || "", "http://localhost").searchParams;
    const days = Math.min(90, Math.max(7, parseInt(String(q.get("days") || "28"), 10) || 28));
    return jsonOk(res, { success: true, adsense: await adsenseReport(days) });
  }

  // Supplier license inventory: persisted keys only; catalog stock is not a key pool.
  if (route === "licenses" && req.method === "GET") {
    if (!requirePermission(req, res, "inventory")) return;
    try {
      const pools = await db.collection("license_inventory").aggregate([
        { $group: { _id: { productId: "$productId", productName: "$productName", variantName: "$variantName" }, available: { $sum: { $cond: [{ $eq: ["$status", "available"] }, 1, 0] } }, assigned: { $sum: { $cond: [{ $eq: ["$status", "assigned"] }, 1, 0] } } } },
        { $sort: { "_id.productName": 1 } },
      ]).toArray();
      const pending = await db.collection("orders").find({ ...businessOrdersFilter(), paymentStatus: "paid", deliveryStatus: "awaiting_supplier_delivery" }).project({ orderNumber: 1, customerName: 1 }).sort({ createdAt: -1 }).limit(100).toArray();
      return jsonOk(res, { success: true, pools: pools.map((p: any) => ({ ...p._id, available: p.available, assigned: p.assigned })), pending: pending.map((o: any) => ({ orderNumber: o.orderNumber, customerName: o.customerName })) });
    } catch (err: any) { return jsonError(res, err.message, 500); }
  }
  if (route === "licenses/import" && req.method === "POST") {
    if (!requirePermission(req, res, "inventory")) return;
    try {
      const product = await findLicenseProduct(db, req.body?.productId);
      if (!product) return jsonError(res, "Product not found.", 404);
      const actor = verifyAdmin(req);
      const result = await importSupplierLicenses(db, product, String(req.body?.variantName || ""), req.body?.keys, actor?.email || "admin");
      await writeAudit(db, { actor, action: "licenses.import", targetType: "product", targetId: String(product._id), detail: `Imported ${result.imported} supplier keys (${result.duplicates} duplicates skipped)` });
      return jsonOk(res, { success: true, ...result });
    } catch (err: any) { return jsonError(res, err.message, 400); }
  }
  if (route === "licenses/assign" && req.method === "POST") {
    if (!requirePermission(req, res, "inventory") || !requirePermission(req, res, "orders")) return;
    try {
      const order = await db.collection("orders").findOne({ orderNumber: String(req.body?.orderNumber || ""), ...businessOrdersFilter() });
      if (!order) return jsonError(res, "Order not found.", 404);
      if (order.paymentStatus !== "paid") return jsonError(res, "Verified payment is required.", 409);
      const result = await allocateOrderLicenses(db, order);
      await writeAudit(db, { actor: verifyAdmin(req), action: "licenses.assign", targetType: "order", targetId: order.orderNumber, detail: `Assigned ${result.assigned} supplier keys; ${result.missing} units awaiting delivery` });
      return jsonOk(res, { success: true, assigned: result.assigned, missing: result.missing });
    } catch (err: any) { return jsonError(res, err.message, 500); }
  }

  // ============ ELECTRONIC FIRST SUPPLIER INTEGRATION ============
  // Supplier credentials are write-only in the UI; reads return masked values.
  // Configuration + connection tests require Administrator authority.
  if (route === "ef/status" && req.method === "GET") {
    if (!requirePermission(req, res, "inventory")) return;
    try {
      const [status, overview] = await Promise.all([describeEfStatus(), efOverview(db)]);
      return jsonOk(res, { success: true, ...status, overview });
    } catch (err: any) {
      return jsonError(res, err?.message || "Electronic First status could not be loaded.", 500);
    }
  }

  if (route === "ef/settings" && req.method === "PUT") {
    const actor = requireAuthority(req, res, "admin");
    if (!actor) return;
    try {
      const body = req.body || {};
      const patch: any = {};
      for (const key of [
        "apiKey", "webhookSecret", "apiBase", "authHeader", "authScheme",
        "markupPercent", "fxRate", "supplierCurrency", "storeCurrency",
        "enabled", "autoSync", "autoFulfill", "autoDeactivateMissing",
        "maxProducts", "endpoints", "clear",
      ]) {
        if (body[key] !== undefined) patch[key] = body[key];
      }
      await saveEfConfig(patch, actor?.email || "admin");
      await writeAudit(db, {
        actor,
        action: "supplier.settings_update",
        targetType: "supplier",
        targetId: "electronic_first",
        detail: "Electronic First connection settings updated",
        meta: { fields: Object.keys(patch).filter((k) => k !== "apiKey" && k !== "webhookSecret") },
      });
      const [status, overview] = await Promise.all([describeEfStatus(), efOverview(db)]);
      return jsonOk(res, { success: true, message: "Electronic First settings saved.", ...status, overview });
    } catch (err: any) {
      return jsonError(res, err?.message || "Settings could not be saved.", 400);
    }
  }

  if (route === "ef/test" && req.method === "POST") {
    const actor = requireAuthority(req, res, "admin");
    if (!actor) return;
    try {
      const result = await testEfConnection(db, actor?.email || "admin");
      return jsonOk(res, { success: Boolean(result.ok), result });
    } catch (err: any) {
      return jsonError(res, err?.message || "Connection test failed.", 500);
    }
  }

  if (route === "ef/sync" && req.method === "POST") {
    const actor = requireAuthority(req, res, "admin");
    if (!actor) return;
    try {
      const mode = req.body?.mode === "quick" ? "quick" : "full";
      const result = await syncEfProducts(db, { mode, actor: actor?.email || "admin" });
      return jsonOk(res, {
        success: result.ok,
        message: result.ok
          ? `Synchronised ${result.fetched} products (${result.created} new, ${result.updated} updated).`
          : result.error || "Synchronisation completed with errors.",
        result,
      });
    } catch (err: any) {
      return jsonError(res, err?.message || "Synchronisation failed.", 500);
    }
  }

  if (route === "ef/products" && req.method === "GET") {
    if (!requirePermission(req, res, "inventory")) return;
    try {
      const q = new URL(req.url || "", "http://localhost").searchParams;
      const page = Math.max(1, parseInt(q.get("page") || "1", 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(q.get("limit") || "25", 10) || 25));
      const search = String(q.get("q") || "").trim().slice(0, 80);
      const filter: any = { supplier: "electronic_first" };
      if (search) {
        const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = [{ name: re }, { sku: re }, { supplierProductId: re }, { supplierSku: re }];
      }
      const [items, total] = await Promise.all([
        db.collection("products")
          .find(filter)
          .project({
            name: 1, slug: 1, sku: 1, price: 1, currency: 1, active: 1, category: 1,
            image: 1, supplierProductId: 1, supplierSku: 1, supplierPrice: 1,
            supplierCurrency: 1, supplierAvailable: 1, supplierStatus: 1,
            supplierUpdatedAt: 1, supplierPricingError: 1, stock: 1, status: 1,
          })
          .sort({ name: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray(),
        db.collection("products").countDocuments(filter),
      ]);
      return jsonOk(res, {
        success: true,
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        products: items.map((p: any) => ({
          id: String(p._id),
          name: p.name,
          slug: p.slug,
          sku: p.sku,
          category: p.category,
          image: p.image,
          price: p.price,
          currency: p.currency,
          active: p.active !== false,
          stock: p.stock,
          status: p.status,
          supplierProductId: p.supplierProductId,
          supplierSku: p.supplierSku,
          supplierPrice: p.supplierPrice,
          supplierCurrency: p.supplierCurrency,
          supplierAvailable: p.supplierAvailable,
          supplierStatus: p.supplierStatus,
          supplierUpdatedAt: p.supplierUpdatedAt,
          supplierPricingError: p.supplierPricingError || null,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err?.message || "Supplier products could not be loaded.", 500);
    }
  }

  if (route === "ef/product-toggle" && req.method === "POST") {
    const actor = requireAuthority(req, res, "admin");
    if (!actor) return;
    try {
      const productId = String(req.body?.productId || "");
      const active = req.body?.active !== false;
      if (!ObjectId.isValid(productId)) return jsonError(res, "Invalid product id.", 400);
      const result = await db.collection("products").updateOne(
        { _id: new ObjectId(productId), supplier: "electronic_first" },
        { $set: { active, updatedAt: new Date() } }
      );
      if (!result.matchedCount) return jsonError(res, "Supplier product not found.", 404);
      await writeAudit(db, {
        actor,
        action: active ? "supplier.product_enable" : "supplier.product_disable",
        targetType: "product",
        targetId: productId,
        detail: `Electronic First product ${active ? "enabled" : "disabled"}`,
      });
      return jsonOk(res, { success: true, active });
    } catch (err: any) {
      return jsonError(res, err?.message || "Product visibility could not be updated.", 500);
    }
  }

  if (route === "ef/orders" && req.method === "GET") {
    if (!requirePermission(req, res, "orders")) return;
    try {
      const q = new URL(req.url || "", "http://localhost").searchParams;
      const page = Math.max(1, parseInt(q.get("page") || "1", 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(q.get("limit") || "25", 10) || 25));
      const status = String(q.get("status") || "").trim();
      const search = String(q.get("q") || "").trim().slice(0, 80);
      const filter: any = { supplier: "electronic_first" };
      if (status && status !== "all") filter.status = status;
      if (search) {
        const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = [{ orderNumber: re }, { supplierOrderId: re }];
      }
      const [rows, total] = await Promise.all([
        db.collection("supplier_orders")
          .find(filter)
          .sort({ updatedAt: -1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray(),
        db.collection("supplier_orders").countDocuments(filter),
      ]);
      const orderNumbers = rows.map((r: any) => r.orderNumber).filter(Boolean);
      const orders = orderNumbers.length
        ? await db.collection("orders")
            .find({ orderNumber: { $in: orderNumbers } })
            .project({ orderNumber: 1, customerName: 1, customerEmail: 1, totalAmount: 1, currency: 1, paymentStatus: 1, status: 1 })
            .toArray()
        : [];
      const byNumber = new Map(orders.map((o: any) => [o.orderNumber, o]));
      return jsonOk(res, {
        success: true,
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        orders: rows.map((r: any) => {
          const order: any = byNumber.get(r.orderNumber) || null;
          return {
            id: String(r._id),
            orderNumber: r.orderNumber,
            supplierOrderId: r.supplierOrderId || null,
            status: r.status,
            supplierStatus: r.supplierStatus || null,
            error: r.error || null,
            items: Array.isArray(r.items) ? r.items : [],
            submittedAt: r.submittedAt || null,
            updatedAt: r.updatedAt || r.createdAt || null,
            customerName: order?.customerName || null,
            customerEmail: order?.customerEmail || null,
            totalAmount: order?.totalAmount ?? null,
            currency: order?.currency || null,
            paymentStatus: order?.paymentStatus || null,
            orderStatus: order?.status || null,
          };
        }),
      });
    } catch (err: any) {
      return jsonError(res, err?.message || "Supplier orders could not be loaded.", 500);
    }
  }

  if (route === "ef/orders/retry" && req.method === "POST") {
    const actor = requireAuthority(req, res, "admin");
    if (!actor) return;
    try {
      const orderNumber = String(req.body?.orderNumber || "").trim();
      if (!orderNumber) return jsonError(res, "orderNumber is required.", 400);
      const order = await db.collection("orders").findOne({ orderNumber });
      if (!order) return jsonError(res, "Order not found.", 404);
      if (order.paymentStatus !== "paid" && order.status !== "completed") {
        return jsonError(res, "Supplier submission requires a verified paid order.", 409);
      }
      const result = await submitSupplierOrderForPaidOrder(db, order, {
        actor: actor?.email || "admin",
        force: true,
      });
      await writeAudit(db, {
        actor,
        action: "supplier.order_retry",
        targetType: "order",
        targetId: orderNumber,
        detail: result.ok ? `Supplier order resubmitted (${result.status})` : `Supplier retry failed: ${result.error}`,
      });
      return jsonOk(res, { success: Boolean(result.ok), result });
    } catch (err: any) {
      return jsonError(res, err?.message || "Supplier retry failed.", 500);
    }
  }

  if (route === "ef/logs" && req.method === "GET") {
    if (!requirePermission(req, res, "audit")) return;
    try {
      const [syncLogs, apiLogs, webhookEvents] = await Promise.all([
        db.collection("supplier_sync_logs").find({ supplier: "electronic_first" }).sort({ at: -1 }).limit(30).toArray(),
        db.collection("supplier_api_logs").find({ supplier: "electronic_first" }).sort({ at: -1 }).limit(50).toArray(),
        db.collection("supplier_webhook_events")
          .find({ supplier: "electronic_first" })
          .project({ rawBody: 0, headers: 0 })
          .sort({ receivedAt: -1 })
          .limit(50)
          .toArray(),
      ]);
      return jsonOk(res, {
        success: true,
        syncLogs: syncLogs.map((l: any) => ({
          id: String(l._id), mode: l.mode, ok: l.ok, fetched: l.fetched, created: l.created,
          updated: l.updated, skipped: l.skipped, deactivated: l.deactivated, errors: l.errors || [],
          error: l.error || null, actor: l.actor, at: l.at || l.startedAt,
        })),
        apiLogs: apiLogs.map((l: any) => ({
          id: String(l._id), action: l.action, ok: l.ok, status: l.status, latencyMs: l.latencyMs,
          path: l.path, error: l.error, actor: l.actor, at: l.at,
        })),
        webhookEvents: webhookEvents.map((e: any) => ({
          id: String(e._id), eventId: e.eventId, eventType: e.eventType, status: e.status,
          signatureOk: e.signatureOk, orderNumber: e.orderNumber || null,
          supplierOrderId: e.supplierOrderId || null, mappedStatus: e.mappedStatus || null,
          keysDelivered: e.keysDelivered || 0, error: e.error || null,
          receivedAt: e.receivedAt, processedAt: e.processedAt || null,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err?.message || "Supplier logs could not be loaded.", 500);
    }
  }

  // ============ GET /api/admin/stats ============
  if (route === "stats" && req.method === "GET") {
    try {
      const productsCol = db.collection("products");
      const ordersCol = db.collection("orders");
      const [totalProducts, activeProducts, totalOrders] = await Promise.all([
        productsCol.countDocuments(),
        productsCol.countDocuments({ active: { $ne: false } }),
        ordersCol.countDocuments(businessOrdersFilter()),
      ]);
      const revenueAgg = await ordersCol
        .aggregate([
          { $match: { ...businessOrdersFilter(), ...PAID_ORDER_FILTER } },
          { $group: { _id: null, total: { $sum: NET_ORDER_AMOUNT } } },
        ])
        .toArray();
      const totalRevenue = revenueAgg[0]?.total || 0;
      // Low stock = stock <= 5
      const lowStock = await productsCol.countDocuments(LOW_STOCK_FILTER);
      // Recent orders count (last 7 days)
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const recentOrders = await ordersCol.countDocuments({ ...businessOrdersFilter(), createdAt: { $gte: sevenDaysAgo } });
      return jsonOk(res, {
        success: true,
        stats: {
          totalProducts, activeProducts,
          totalOrders: totalOrders || 0,
          totalRevenue,
          lowStock,
          recentOrders,
          testOrdersExcluded: await ordersCol.countDocuments({ $nor: [businessOrdersFilter()] }),
          statusCounts: Object.fromEntries((await ordersCol.aggregate([{ $match: businessOrdersFilter() }, { $group: { _id: "$status", count: { $sum: 1 } } }]).toArray()).map((r: any) => [r._id, r.count])),
          database: MONGODB_DB_NAME,
        },
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/seo (URL indexing dashboard) ============
  // Live SEO/indexability overview computed from the real catalog — no
  // fabricated "indexed by Google" claims: actual search indexing status can
  // only come from authorized Google tooling (audit §43).
  if (route === "seo" && req.method === "GET") {
    try {
      const productsCol = db.collection("products");
      const docs = await productsCol
        .find({})
        .project({
          name: 1, title: 1, slug: 1, sku: 1, active: 1, consolidatedParentId: 1,
          description: 1, shortDescription: 1, image: 1, seo: 1, slugHistory: 1, updatedAt: 1,
        })
        .toArray();

      const active = docs.filter((d: any) => d.active !== false);
      const slugs = active.map((d: any) => String(d.slug || "").trim() || slugify(d.name || d.title || d.sku || ""));
      const seoTitles = active.map((d: any) => String(d.seo?.title || "").trim().toLowerCase()).filter(Boolean);

      const slugCounts = new Map<string, number>();
      for (const s of slugs) slugCounts.set(s, (slugCounts.get(s) || 0) + 1);
      const duplicateSlugs = [...slugCounts.entries()].filter(([, n]) => n > 1).map(([s]) => s);

      const titleCounts = new Map<string, number>();
      for (const t of seoTitles) titleCounts.set(t, (titleCounts.get(t) || 0) + 1);
      const duplicateTitles = [...titleCounts.entries()].filter(([, n]) => n > 1).map(([s]) => s);

      const stats = await sitemapStats(db);
      const noindexCount = active.filter((d: any) => d.seo?.index === false).length;
      const missingDescription = active.filter(
        (d: any) => !String(d.shortDescription || d.description || "").trim()
      ).length;
      const missingImage = active.filter((d: any) => !String(d.image || "").trim()).length;
      const withSlugHistory = docs.filter(
        (d: any) => Array.isArray(d.slugHistory) && d.slugHistory.length > 0
      ).length;

      // Per-product SEO rows (SEO Control Center → Products table)
      const productRows = active.slice(0, 500).map((d: any) => ({
        id: String(d._id),
        name: d.name || d.title || d.sku || String(d._id),
        slug: d.slug || "",
        sku: d.sku || "",
        seoTitle: d.seo?.title || "",
        seoDescription: d.seo?.description || "",
        canonical: d.seo?.canonicalUrl || "",
        noindex: d.seo?.index === false,
        image: d.image || "",
        cmsStatus: d.cmsStatus || (d.active !== false ? "published" : "draft"),
        active: d.active !== false,
        updatedAt: d.updatedAt || null,
      }));

      // Duplicate effective meta descriptions (Part 4 — unique metadata)
      const descCounts = new Map<string, number>();
      for (const d of active) {
        const eff = String(d.seo?.description || d.shortDescription || d.description || "")
          .trim()
          .toLowerCase()
          .slice(0, 155);
        if (!eff) continue;
        descCounts.set(eff, (descCounts.get(eff) || 0) + 1);
      }
      const duplicateDescriptions = [...descCounts.entries()]
        .filter(([, n]) => n > 1)
        .map(([d]) => d.slice(0, 80) + "…");

      // Merchant Center readiness summary (real field coverage only)
      const merchant = {
        ready: active.filter(
          (d: any) =>
            String(d.image || "").trim() &&
            String(d.shortDescription || d.description || "").trim() &&
            Number(d.price) > 0 &&
            String(d.sku || "").trim()
        ).length,
        missingImage: active.filter((d: any) => !String(d.image || "").trim()).length,
        missingBrand: active.filter((d: any) => !String(d.brand || "").trim()).length,
        missingDescription,
        missingSku: active.filter((d: any) => !String(d.sku || "").trim()).length,
      };

      return jsonOk(res, {
        success: true,
        seo: {
          publicUrls: stats.pages + stats.categories + stats.products,
          sitemap: stats,
          products: {
            total: docs.length,
            active: active.length,
            inSitemap: stats.products,
            noindex: noindexCount,
            missingDescription,
            missingImage,
            missingSlug: active.length - slugs.filter(Boolean).length,
            duplicateSlugs,
            duplicateSeoTitles: duplicateTitles,
            duplicateDescriptions,
            withSlugHistory,
          },
          productRows,
          merchant,
          notes: [
            "Sitemap is generated live from MongoDB on every request — always current.",
            "Actual Google indexing status is only visible in Google Search Console; this dashboard reports URL/crawlability health.",
          ],
        },
      });
    } catch (err: any) {
      return jsonError(res, err.message || "SEO overview failed", 500);
    }
  }

  // ============ POST /api/admin/seo (audit / broken links / regenerate) ====
  if (route === "seo" && req.method === "POST") {
    try {
      const action = String((req.body || {}).action || "").toLowerCase();

      if (action === "audit") {
        // Indexability audit over every product (real records only)
        const docs = await db.collection("products").find({}).toArray();
        const issues: Array<{ product: string; sku: string; issue: string; severity: string }> = [];
        const active = docs.filter((d: any) => d.active !== false);
        for (const d of active) {
          const label = d.name || d.title || d.sku || String(d._id);
          if (!String(d.slug || "").trim()) {
            issues.push({ product: label, sku: d.sku || "", issue: "Missing URL slug — falls back to slugified name", severity: "warning" });
          }
          if (!String(d.shortDescription || d.description || "").trim()) {
            issues.push({ product: label, sku: d.sku || "", issue: "No description — meta description will be generic", severity: "warning" });
          }
          if (!String(d.image || "").trim()) {
            issues.push({ product: label, sku: d.sku || "", issue: "No product image — OG image will use the default", severity: "warning" });
          }
          if (d.seo?.index === false) {
            issues.push({ product: label, sku: d.sku || "", issue: "Manually set to noindex by an admin", severity: "info" });
          }
          if (d.seo?.canonicalUrl && !/^https:\/\/playbeat\.digital/.test(String(d.seo.canonicalUrl))) {
            issues.push({ product: label, sku: d.sku || "", issue: "Canonical override does not point at playbeat.digital", severity: "error" });
          }
        }
        return jsonOk(res, { success: true, action, checked: active.length, issues: issues.slice(0, 300), issueCount: issues.length });
      }

      if (action === "broken-links") {
        // Resolve every product slug/sku + slugHistory entry against the DB —
        // an SPA route can only 404 when the record behind it is missing.
        const docs = await db
          .collection("products")
          .find({})
          .project({ slug: 1, sku: 1, name: 1, active: 1, slugHistory: 1 })
          .toArray();
        const liveSlugs = new Set<string>();
        for (const d of docs) {
          if (d.active === false) continue;
          if (d.slug) liveSlugs.add(String(d.slug).toLowerCase());
        }
        const broken: Array<{ url: string; problem: string }> = [];
        for (const d of docs) {
          if (d.active !== false) continue;
          if (d.slug) broken.push({ url: `/product/${d.slug}`, problem: "Product disabled — URL 404s (intentional, excluded from sitemap)" });
        }
        const slugSeen = new Map<string, number>();
        for (const s of liveSlugs) slugSeen.set(s, (slugSeen.get(s) || 0) + 1);
        for (const [s, n] of slugSeen) {
          if (n > 1) broken.push({ url: `/product/${s}`, problem: `Duplicate slug across ${n} active products — ambiguous page` });
        }
        return jsonOk(res, {
          success: true,
          action,
          checked: docs.length,
          broken,
          brokenCount: broken.length,
          slugHistoryEntries: docs.reduce((sum: number, d: any) => sum + (Array.isArray(d.slugHistory) ? d.slugHistory.length : 0), 0),
        });
      }

      if (action === "regenerate") {
        // Sitemaps are built live per request; there is no cache to purge.
        // Record the timestamp so the dashboard can show the last verification.
        const stats = await sitemapStats(db);
        await db.collection("seoSettings").updateOne(
          { key: "sitemap" },
          { $set: { key: "sitemap", lastRegeneratedAt: new Date(), urls: stats.pages + stats.categories + stats.products } },
          { upsert: true }
        );
        return jsonOk(res, { success: true, action, sitemap: stats, regeneratedAt: new Date().toISOString() });
      }

      if (action === "redirects-list") {
        const docs = await db
          .collection("seo_redirects")
          .find({})
          .sort({ createdAt: -1 })
          .limit(500)
          .toArray();
        return jsonOk(res, {
          success: true,
          action,
          redirects: docs.map((d: any) => ({
            id: d._id.toString(),
            source: d.source,
            destination: d.destination,
            type: d.type || 301,
            createdAt: d.createdAt || null,
          })),
        });
      }

      if (action === "redirect-add") {
        const source = String(req.body?.source || "").trim();
        const destination = String(req.body?.destination || "").trim();
        if (!source.startsWith("/") || source.length < 2) {
          return jsonError(res, "Source must be a site-relative path starting with /.", 400);
        }
        if (!destination.startsWith("/") && !destination.startsWith("https://")) {
          return jsonError(res, "Destination must start with / or https://.", 400);
        }
        if (source === destination) {
          return jsonError(res, "Redirect loop — source and destination are identical.", 400);
        }
        const col = db.collection("seo_redirects");
        const exists = await col.findOne({ source });
        if (exists) {
          await col.updateOne(
            { _id: exists._id },
            { $set: { destination, type: 301, active: true, updatedAt: new Date() } }
          );
          return jsonOk(res, { success: true, action, id: exists._id.toString(), updated: true });
        }
        const ins = await col.insertOne({
          source,
          destination,
          type: 301,
          active: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        await writeAudit(db, {
          actor: verifyAdmin(req),
          action: "seo.redirect.create",
          targetType: "redirect",
          targetId: source,
          detail: `${source} → ${destination}`,
        });
        return jsonOk(res, { success: true, action, id: ins.insertedId.toString() });
      }

      if (action === "redirect-delete") {
        const rid = String(req.body?.id || "");
        if (!ObjectId.isValid(rid)) return jsonError(res, "Invalid redirect id.", 400);
        const del = await db
          .collection("seo_redirects")
          .deleteOne({ _id: new ObjectId(rid) });
        if (del.deletedCount === 0) return jsonError(res, "Redirect not found.", 404);
        return jsonOk(res, { success: true, action });
      }

      if (action === "gsc-status") {
        const env = gscEnv();
        let stats: any = null;
        let sitemapSubmitted = false;
        let lastSubmittedAt: string | null = null;
        const gscMeta = await db
          .collection("seoSettings")
          .findOne({ key: "gsc" });
        sitemapSubmitted = Boolean(gscMeta?.sitemapSubmitted);
        lastSubmittedAt = gscMeta?.lastSubmittedAt ? new Date(gscMeta.lastSubmittedAt).toISOString() : null;
        if (env.configured) {
          try {
            const token = await gscAccessToken(env.email, env.key);
            // Search analytics — last 28 days (official Search Console API)
            const startDate = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
            const endDate = new Date().toISOString().slice(0, 10);
            const prop = env.property.startsWith("http")
              ? env.property
              : env.property.replace(/^sc-domain:/, "sc-domain:");
            const saRes = await fetch(
              `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(prop)}/searchAnalytics/query`,
              {
                method: "POST",
                headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ startDate, endDate, dimensions: [] }),
              }
            );
            const saData: any = await saRes.json().catch(() => null);
            if (saRes.ok && saData?.rows?.[0]) {
              const r = saData.rows[0];
              stats = {
                clicks: Math.round(r.clicks || 0),
                impressions: Math.round(r.impressions || 0),
                ctr: typeof r.ctr === "number" ? Math.round(r.ctr * 1000) / 10 : null,
                position: typeof r.position === "number" ? Math.round(r.position * 10) / 10 : null,
              };
            } else if (saRes.ok) {
              stats = { clicks: 0, impressions: 0, ctr: 0, position: null };
            }
          } catch {
            // stats stay null — status still reports configuration honestly
          }
        }
        return jsonOk(res, {
          success: true,
          action,
          gsc: {
            configured: env.configured,
            property: env.property,
            sitemapSubmitted,
            lastSubmittedAt,
            stats,
          },
        });
      }

      if (action === "gsc-submit-sitemap") {
        const env = gscEnv();
        if (!env.configured) {
          return jsonError(
            res,
            "Search Console is not configured. Set GOOGLE_SEARCH_CONSOLE_PROPERTY, GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY environment variables, add the service account as a property owner in GSC, then retry.",
            400
          );
        }
        const feedPath = String(req.body?.feedPath || "https://playbeat.digital/sitemap.xml");
        if (!/^https:\/\/playbeat\.digital\//.test(feedPath)) {
          return jsonError(res, "feedPath must be a playbeat.digital sitemap URL.", 400);
        }
        try {
          const token = await gscAccessToken(env.email, env.key);
          const prop = env.property;
          const submitRes = await fetch(
            `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(prop)}/sitemaps/${encodeURIComponent(feedPath)}`,
            { method: "PUT", headers: { Authorization: `Bearer ${token}` } }
          );
          if (!submitRes.ok) {
            const errText = await submitRes.text().catch(() => "");
            return jsonError(res, `Search Console API rejected the submission (${submitRes.status}): ${errText.slice(0, 300)}`, 502);
          }
          await db.collection("seoSettings").updateOne(
            { key: "gsc" },
            { $set: { key: "gsc", sitemapSubmitted: true, lastSubmittedAt: new Date(), feedPath } },
            { upsert: true }
          );
          return jsonOk(res, {
            success: true,
            action,
            message: `Sitemap ${feedPath} submitted to ${prop}. Google processes it asynchronously — check coverage in Search Console.`,
          });
        } catch (err: any) {
          return jsonError(res, err.message || "Search Console submission failed.", 502);
        }
      }

      if (action === "merchant-audit") {
        const docs = await db
          .collection("products")
          .find({ active: { $ne: false } })
          .project({
            name: 1, sku: 1, slug: 1, price: 1, currency: 1, image: 1,
            brand: 1, description: 1, shortDescription: 1, stock: 1, seo: 1,
          })
          .toArray();
        const merchant = {
          ready: docs.filter(
            (d: any) =>
              String(d.image || "").trim() &&
              String(d.shortDescription || d.description || "").trim() &&
              Number(d.price) > 0 &&
              String(d.sku || "").trim()
          ).length,
          missingImage: docs.filter((d: any) => !String(d.image || "").trim()).length,
          missingBrand: docs.filter((d: any) => !String(d.brand || "").trim()).length,
          missingDescription: docs.filter(
            (d: any) => !String(d.shortDescription || d.description || "").trim()
          ).length,
          missingSku: docs.filter((d: any) => !String(d.sku || "").trim()).length,
          checked: docs.length,
        };
        return jsonOk(res, { success: true, action, merchant });
      }

      return jsonError(res, "Unknown action — use audit | broken-links | regenerate | redirects-list | redirect-add | redirect-delete | gsc-status | gsc-submit-sitemap | merchant-audit.", 400);
    } catch (err: any) {
      return jsonError(res, err.message || "SEO action failed", 500);
    }
  }

  // ===========================================================================
  // SEO LIVE AUDIT ENGINE (/api/admin/seo/audit)
  // Crawls real production URLs, stores runs in MongoDB, computes the SEO
  // Health Score from measured results only. Chunked execution keeps each
  // request inside serverless limits; the client drives batches.
  // ===========================================================================
  if (route === "seo/audit" && req.method === "GET") {
    try {
      const runId = (req.query.runId as string) || "";
      const status = await getRunStatus(db, runId || undefined);
      const history = await db
        .collection("seoAuditRuns")
        .find({ mode: { $ne: "page" } }, { projection: { startedAt: 1, completedAt: 1, status: 1, mode: 1, trigger: 1, totalUrls: 1, crawledUrls: 1, score: 1, summary: 1 } })
        .sort({ startedAt: -1 })
        .limit(20)
        .toArray();
      const openFindings = await db
        .collection("seoAuditFindings")
        .find({ resolved: false, ignored: { $ne: true } })
        .sort({ severity: 1, category: 1 })
        .limit(500)
        .toArray();
      const sevRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
      openFindings.sort((a: any, b: any) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9));
      return jsonOk(res, {
        success: true,
        run: status,
        history: history.map((h: any) => ({ ...h, _id: h._id.toString() })),
        findings: openFindings.map((x: any) => ({ ...x, _id: x._id.toString() })),
      });
    } catch (err: any) {
      return jsonError(res, err.message || "SEO audit status failed", 500);
    }
  }

  if (route === "seo/audit" && req.method === "POST") {
    try {
      const action = String((req.body || {}).action || "").toLowerCase();

      // ---- discover + create run ----
      if (action === "start") {
        const mode = (req.body?.mode as "full" | "recheck") === "recheck" ? "recheck" : "full";
        const urlFilter = Array.isArray(req.body?.urlFilter) ? req.body.urlFilter.map(String).slice(0, 500) : undefined;
        const started = await startAudit(db, { mode, trigger: String(req.body?.trigger || "admin"), urlFilter });
        return jsonOk(res, { success: true, ...started });
      }

      // ---- crawl the next batch of URLs ----
      if (action === "crawl-batch") {
        const runId = String(req.body?.runId || "");
        if (!/^[a-f\d]{24}$/i.test(runId)) return jsonError(res, "Valid runId required.", 400);
        const batchSize = Math.max(1, Math.min(parseInt(String(req.body?.batchSize || "10"), 10) || 10, 20));
        const result = await crawlBatch(db, runId, batchSize);
        return jsonOk(res, { success: true, ...result });
      }

      // ---- duplicates + sitemap validation + score + findings ----
      if (action === "finalize") {
        const runId = String(req.body?.runId || "");
        if (!/^[a-f\d]{24}$/i.test(runId)) return jsonError(res, "Valid runId required.", 400);
        const result = await finalizeAudit(db, runId);
        return jsonOk(res, { success: true, ...result });
      }

      // ---- single-URL page audit (Run Page Audit) ----
      if (action === "page-audit") {
        const url = String(req.body?.url || "").trim();
        const full = /^https?:\/\//.test(url) ? url : `${SEO_SITE}${url.startsWith("/") ? url : `/${url}`}`;
        if (!full.startsWith(SEO_SITE)) return jsonError(res, "URL must be on playbeat.digital.", 400);
        const robots = await loadRobots();
        const published = new Set<string>();
        const docs = await db.collection("products").find({ active: { $ne: false } }).project({ slug: 1 }).toArray();
        for (const d of docs) if (d.slug) published.add(String(d.slug));
        const type = full === `${SEO_SITE}/` ? "homepage" : full.includes("/product/") ? "product" : "page";
        const page = await crawlOne({ url: full.replace(/\/$/, "") || `${SEO_SITE}/`, type, source: ["manual"] }, robots, published);
        const runDoc = {
          trigger: "admin", mode: "page", status: "completed",
          startedAt: new Date(), completedAt: new Date(),
          totalUrls: 1, crawledUrls: 1, failedUrls: page.httpStatus >= 400 || page.httpStatus === 0 ? 1 : 0,
          pages: [page], urls: [{ url: page.url, type, source: ["manual"], crawled: true }],
          summary: { counts: { http200: page.httpStatus === 200 ? 1 : 0 }, findingsCount: page.issues.length, severityCounts: { critical: page.issues.filter((i) => i.severity === "critical").length, high: page.issues.filter((i) => i.severity === "high").length, medium: page.issues.filter((i) => i.severity === "medium").length, low: page.issues.filter((i) => i.severity === "low").length, info: 0 } },
          score: { total: page.score, breakdown: page.scoreNotes, partial: true, note: "Single-URL page score (page-level breakdown)." },
        };
        const ins = await db.collection("seoAuditRuns").insertOne(runDoc as any);
        return jsonOk(res, { success: true, runId: ins.insertedId.toString(), page });
      }

      // ---- re-check every URL that failed in a previous run ----
      if (action === "recheck-failed") {
        const refRunId = String(req.body?.runId || "");
        const src = refRunId
          ? await db.collection("seoAuditRuns").findOne({ _id: new ObjectId(refRunId) })
          : await db.collection("seoAuditRuns").findOne({ mode: { $ne: "page" }, status: "completed" }, { sort: { startedAt: -1 } });
        if (!src) return jsonError(res, "No previous audit run found to recheck.", 404);
        const failed = (src.pages || [])
          .filter((p: any) => p.httpStatus === 0 || p.httpStatus >= 400 || p.soft404Suspected || p.redirectLoop)
          .map((p: any) => p.url);
        if (!failed.length) return jsonOk(res, { success: true, message: "No failed URLs in the selected run — nothing to recheck.", failedCount: 0 });
        const started = await startAudit(db, { mode: "recheck", trigger: "admin-recheck", urlFilter: failed });
        return jsonOk(res, { success: true, sourceRun: src._id.toString(), failedCount: failed.length, ...started });
      }

      // ---- export the latest (or given) run as CSV / JSON ----
      if (action === "export") {
        const format = String(req.body?.format || "json").toLowerCase();
        const runId = String(req.body?.runId || "");
        const run = runId
          ? await db.collection("seoAuditRuns").findOne({ _id: new ObjectId(runId) })
          : await db.collection("seoAuditRuns").findOne({ status: "completed", mode: { $ne: "page" } }, { sort: { startedAt: -1 } });
        if (!run) return jsonError(res, "No completed audit run available to export.", 404);
        const stamp = (run.completedAt || run.startedAt || new Date()).toISOString().slice(0, 19).replace(/[:T]/g, "-");
        if (format === "csv") {
          const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
          const cols = ["url", "type", "httpStatus", "indexable", "indexReason", "title", "titleLength", "metaDescriptionLength", "canonical", "h1Count", "wordCount", "imagesTotal", "imagesMissingAlt", "jsonLdTypes", "spaShell", "soft404Suspected", "score"];
          const rows = (run.pages || []).map((p: any) =>
            cols.map((c) => (c === "jsonLdTypes" ? (p.jsonLd || []).flatMap((b: any) => b.types).join("|") : esc(p[c]))).join(",")
          );
          const csv = `${cols.join(",")}\n${rows.join("\n")}\n`;
          res.setHeader("Content-Type", "text/csv; charset=utf-8");
          res.setHeader("Content-Disposition", `attachment; filename="seo-audit-${stamp}.csv"`);
          return res.status(200).send(csv);
        }
        const payload = {
          exportedAt: new Date().toISOString(),
          run: { ...run, _id: run._id.toString() },
        };
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="seo-audit-${stamp}.json"`);
        return res.status(200).send(JSON.stringify(payload, null, 2));
      }

      // ---- findings list (severity-filterable) ----
      if (action === "findings") {
        const severity = String(req.body?.severity || "");
        const q: any = { resolved: false, ignored: { $ne: true } };
        if (severity && ["critical", "high", "medium", "low", "info"].includes(severity)) q.severity = severity;
        const list = await db.collection("seoAuditFindings").find(q).sort({ severity: 1, lastSeenAt: -1 }).limit(500).toArray();
        return jsonOk(res, { success: true, findings: list.map((x: any) => ({ ...x, _id: x._id.toString() })) });
      }

      // ---- ignore a finding (admin decision, never auto-hidden) ----
      if (action === "finding-ignore") {
        const fid = String(req.body?.id || "");
        if (!/^[a-f\d]{24}$/i.test(fid)) return jsonError(res, "Valid finding id required.", 400);
        await db.collection("seoAuditFindings").updateOne({ _id: new ObjectId(fid) }, { $set: { ignored: true, ignoredAt: new Date() } });
        await writeAudit(db, { actor: verifyAdmin(req), action: "seo.finding.ignore", targetType: "seoFinding", targetId: fid, detail: "Finding marked ignored by admin" });
        return jsonOk(res, { success: true });
      }

      // ---- Search Console refresh (official API, env-configured) ----
      if (action === "gsc-refresh") {
        const snap = await gscSnapshot();
        await storeGscSnapshot(snap);
        return jsonOk(res, { success: true, gsc: snap });
      }

      // ---- URL Inspection API for one URL ----
      if (action === "gsc-inspect") {
        const url = String(req.body?.url || "").trim();
        if (!url) return jsonError(res, "url required", 400);
        const inspection = await gscInspectUrl(url);
        return jsonOk(res, { success: true, inspection });
      }

      // ---- Core Web Vitals: fresh live PageSpeed run ----
      // An admin may pass a same-origin target URL (used as a PSI cache-buster
      // when taking repeated measurements of the same page). Anything that is
      // not an https://playbeat.digital URL falls back to the site root —
      // the endpoint must never become a generic PSI proxy.
      if (action === "pagespeed") {
        const strategy = String(req.body?.strategy || "mobile") === "desktop" ? "desktop" : "mobile";
        const requested = String(req.body?.url || "").trim();
        const target = /^https:\/\/playbeat\.digital([/?#]|$)/.test(requested) ? requested : SEO_SITE;
        const result = await runPageSpeed(strategy, target);
        await storePsiResult(result);
        return jsonOk(res, { success: true, pagespeed: result });
      }

      // ---- stored CWV history (only real measurements) ----
      if (action === "cwv-history") {
        const rows = await db
          .collection("seoPerformanceHistory")
          .find({ source: "pagespeed" })
          .sort({ measuredAt: -1 })
          .limit(30)
          .toArray();
        return jsonOk(res, { success: true, history: rows.map((r: any) => ({ ...r, _id: r._id.toString() })) });
      }

      // ---- integrations status (booleans only — never secret values) ----
      if (action === "integrations-status") {
        const gsc = gscEnv();
        const gscSettings = await db.collection("seoSettings").findOne({ key: "gsc" });
        const psiKeyConfigured = Boolean(process.env.PAGESPEED_API_KEY);
        const lastPsi = await db.collection("seoPerformanceHistory").findOne({ source: "pagespeed" }, { sort: { measuredAt: -1 } });
        const lastGscSync = await db.collection("seoPerformanceHistory").findOne({ source: "gsc" }, { sort: { measuredAt: -1 } });
        // merchant feed health — real HTTP check of the public feed endpoint
        let merchant: any = { available: false };
        try {
          const started = Date.now();
          const res2 = await fetch(`${SEO_SITE}/api/products?pbFeed=google&limit=1`, { headers: { "User-Agent": "PlayBeatSEOAudit/1.0" }, signal: AbortSignal.timeout(9000) });
          merchant = { available: res2.ok, status: res2.status, latencyMs: Date.now() - started, note: res2.ok ? "Google Merchant feed endpoint reachable" : `feed responded ${res2.status}` };
        } catch (e: any) {
          merchant = { available: false, note: e?.message || "feed unreachable" };
        }
        return jsonOk(res, {
          success: true,
          integrations: [
            {
              id: "gsc",
              name: "Google Search Console",
              description: "Official Search Console API — search analytics (clicks, impressions, CTR, position) and URL inspection. Service-account credentials are read from server environment variables only.",
              configured: gsc.configured,
              status: gsc.configured ? "Connected" : "Disconnected",
              envVars: ["GOOGLE_SEARCH_CONSOLE_PROPERTY", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY"],
              lastSync: lastGscSync?.measuredAt || gscSettings?.lastSyncAt || null,
            },
            {
              id: "psi",
              name: "Google PageSpeed Insights",
              description: "Live Lighthouse lab tests + Chrome UX field data for Core Web Vitals. Works without an API key (shared quota); set PAGESPEED_API_KEY for higher limits.",
              configured: true,
              status: psiKeyConfigured ? "Connected (API key)" : "Connected (keyless shared quota)",
              envVars: ["PAGESPEED_API_KEY (optional)"],
              lastSync: lastPsi?.measuredAt || null,
            },
            {
              id: "lighthouse",
              name: "Lighthouse",
              description: "Performance audits delivered through the PageSpeed Insights API — no separate credentials required.",
              configured: true,
              status: "Connected (via PageSpeed API)",
              envVars: [],
              lastSync: lastPsi?.measuredAt || null,
            },
            {
              id: "merchant",
              name: "Google Merchant Center",
              description: "Existing Google Merchant feed (pbFeed=google) — the audit checks the public feed endpoint reachability and product readiness from catalog data.",
              configured: true,
              status: merchant.available ? "Connected" : "API Error",
              envVars: [],
              lastSync: merchant.available ? new Date().toISOString() : null,
            },
          ],
          merchant,
        });
      }

      return jsonError(res, "Unknown seo/audit action — use start | crawl-batch | finalize | page-audit | recheck-failed | export | findings | finding-ignore | gsc-refresh | gsc-inspect | pagespeed | cwv-history | integrations-status.", 400);
    } catch (err: any) {
      return jsonError(res, err.message || "SEO audit action failed", 500);
    }
  }

  // ============ GET /api/admin/orders (recent orders list) ============
  if (route === "orders" && req.method === "GET") {
    try {
      const ordersCol = db.collection("orders");
      const limit = Math.min(parseInt((req.query.limit as string) || "20", 10) || 20, 100);
      const recentOrders = await ordersCol
        .find(businessOrdersFilter())
        .sort({ createdAt: -1 })
        .limit(limit)
        .toArray();
      return jsonOk(res, {
        success: true,
        orders: recentOrders.map((o: any) => ({
          id: o._id.toString(),
          orderNumber: o.orderNumber,
          customerName: o.customerName,
          customerEmail: o.customerEmail,
          totalAmount: o.totalAmount,
          currency: o.currency || "PKR",
          status: o.status,
          paymentMethod: o.paymentMethod,
          itemCount: (o.items || []).length,
          items: (o.items || []).map((i: any) => ({
            name: i.name,
            quantity: i.quantity,
            price: i.price,
          })),
          createdAt: o.createdAt,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/top-products (aggregated best sellers) ============
  if (route === "top-products" && req.method === "GET") {
    try {
      const ordersCol = db.collection("orders");
      // Unwind items, group by product name, sum quantity and revenue
      const topProductsAgg = await ordersCol
        .aggregate([
          { $match: { ...businessOrdersFilter(), ...PAID_ORDER_FILTER } },
          { $addFields: { reportNetAmount: NET_ORDER_AMOUNT, reportSubtotal: { $ifNull: ["$subtotalAmount", { $sum: { $map: { input: "$items", as: "item", in: { $multiply: ["$$item.price", "$$item.quantity"] } } } }] } } },
          { $unwind: "$items" },
          {
            $group: {
              _id: "$items.name",
              totalSold: { $sum: "$items.quantity" },
              totalRevenue: { $sum: { $cond: [{ $gt: ["$reportSubtotal", 0] }, { $multiply: ["$items.price", "$items.quantity", { $divide: ["$reportNetAmount", "$reportSubtotal"] }] }, 0] } },
              orderNumbers: { $addToSet: "$orderNumber" },
            },
          },
          { $sort: { totalSold: -1 } },
          { $limit: 10 },
        ])
        .toArray();
      return jsonOk(res, {
        success: true,
        topProducts: topProductsAgg.map((p: any, idx: number) => ({
          rank: idx + 1,
          name: p._id,
          totalSold: p.totalSold,
          totalRevenue: Number(p.totalRevenue.toFixed(2)),
          orderCount: p.orderNumbers.length,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/revenue-chart (14-day daily revenue) ============
  if (route === "revenue-chart" && req.method === "GET") {
    try {
      const ordersCol = db.collection("orders");
      const { days, start: startDate, end, previousStart } = reportingWindow(req.query.days);
      const dailyAgg = await ordersCol
        .aggregate([
          { $match: { ...businessOrdersFilter(), ...PAID_ORDER_FILTER } },
          { $addFields: { reportDate: { $ifNull: ["$paidAt", "$createdAt"] } } },
          { $match: { reportDate: { $gte: previousStart, $lt: end } } },
          {
            $group: {
              _id: {
                $dateToString: { format: "%Y-%m-%d", date: "$reportDate" },
              },
              revenue: { $sum: NET_ORDER_AMOUNT },
              orders: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray();
      // Build complete date series (fill missing days with 0)
      const series: { date: string; revenue: number; orders: number }[] = [];
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(end.getTime() - (i + 1) * 86400000);
        const key = d.toISOString().split("T")[0];
        const found = dailyAgg.find((a: any) => a._id === key);
        series.push({
          date: key,
          revenue: found?.revenue || 0,
          orders: found?.orders || 0,
        });
      }
      const totalRevenue = series.reduce((a, s) => a + s.revenue, 0);
      const totalOrders = series.reduce((a, s) => a + s.orders, 0);
      const previousRevenue = dailyAgg.filter((r: any) => r._id < startDate.toISOString().slice(0, 10)).reduce((sum: number, r: any) => sum + r.revenue, 0);
      const deltaPct = previousRevenue > 0 ? ((totalRevenue - previousRevenue) / previousRevenue) * 100 : null;
      const avgDaily = series.length > 0 ? Math.round(totalRevenue / series.length) : 0;
      const bestDay = series.reduce(
        (best, s) => (s.revenue > best.revenue ? s : best),
        { date: "", revenue: 0, orders: 0 }
      );
      return jsonOk(res, {
        success: true,
        chart: {
          series,
          previousRevenue, deltaPct,
          startsAt: startDate, endsAt: end, timezone: "UTC",
          totalRevenue,
          totalOrders,
          avgDailyRevenue: avgDaily,
          bestDay: bestDay.date ? bestDay : null,
          days,
        },
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/users ============
  if (route === "users" && req.method === "GET") {
    try {
      const usersCol = db.collection("users");
      const users = await usersCol.find({}).project({ password: 0 }).sort({ createdAt: -1 }).limit(200).toArray();
      return jsonOk(res, {
        success: true,
        users: users.map((u: any) => ({
          id: u._id.toString(), name: u.name, email: u.email,
          role: u.role || "user", staffId: u.staffId || null,
          provider: u.provider || "local", createdAt: u.createdAt,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/consolidate-giftcards ============
  // Consolidates multiple denomination products (e.g. "Apple Gift Card 5 USD",
  // "Apple Gift Card 10 USD", ...) into a single parent product with variants.
  // Body: { matchPrefix: "Apple Gift Card", category: "Gift Cards" }
  if (route === "consolidate-giftcards" && req.method === "POST") {
    try {
      const productsCol = db.collection("products");
      const { matchPrefix, category, parentName, parentSlug } = req.body || {};
      if (!matchPrefix || !category) {
        return jsonError(res, "matchPrefix and category are required.", 400);
      }

      // Find all products in this category whose name starts with matchPrefix,
      // sorted by price ascending so variants appear in denomination order.
      const matching = await productsCol
        .find({
          category: { $regex: new RegExp(`^${category}$`, "i") },
          name: { $regex: new RegExp(`^${escapeRegExp(matchPrefix)}\\s+`, "i") },
        })
        .sort({ price: 1 })
        .toArray();

      if (matching.length < 2) {
        return jsonOk(res, {
          success: true,
          message: `Found ${matching.length} product(s) matching "${matchPrefix}". Need at least 2 to consolidate.`,
          consolidated: false,
          matching: matching.length,
        });
      }

      // Build variants from the matching products (excluding any that already
      // have variants themselves — those are already parents)
      const standalone = matching.filter((p: any) => !p.variants || p.variants.length === 0);
      if (standalone.length < 2) {
        return jsonOk(res, {
          success: true,
          message: `Found ${standalone.length} standalone product(s) (others are already parents). Nothing to consolidate.`,
          consolidated: false,
          matching: matching.length,
        });
      }

      const variants = standalone.map((p: any) => ({
        id: `v-${p.sku || p._id.toString()}`,
        name: p.name.replace(new RegExp(`^${escapeRegExp(matchPrefix)}\\s*`, "i"), "").trim() || p.name,
        price: Number(p.price) || 0,
        originalPrice: p.originalPrice ? Number(p.originalPrice) : undefined,
        sku: p.sku,
        badge: (p.tags || []).includes("INSTANT") ? "Instant" : undefined,
      }));

      // Use the cheapest as the parent's display price; use the first match's image
      const parent = standalone[0];
      const finalParentName = parentName || matchPrefix;
      const finalParentSlug = parentSlug || parent.slug || matchPrefix.toLowerCase().replace(/\s+/g, "-");
      const parentPrice = Number(parent.price) || 0;
      const parentOriginalPrice = parent.originalPrice ? Number(parent.originalPrice) : undefined;

      // Collect IDs to deactivate (the standalone children — they're now variants)
      const childIds = standalone.slice(1).map((p: any) => p._id);

      // Update the parent product: set name, slug, variants, and ensure it's active
      await productsCol.updateOne(
        { _id: parent._id },
        {
          $set: {
            name: finalParentName,
            slug: finalParentSlug,
            price: parentPrice,
            originalPrice: parentOriginalPrice,
            variants,
            active: true,
            updatedAt: new Date(),
          },
        }
      );

      // Deactivate the child products (keep them in DB but hide from storefront)
      if (childIds.length > 0) {
        await productsCol.updateMany(
          { _id: { $in: childIds } },
          { $set: { active: false, consolidatedParentId: parent._id.toString(), updatedAt: new Date() } }
        );
      }

      return jsonOk(res, {
        success: true,
        message: `Consolidated ${standalone.length} products into "${finalParentName}" with ${variants.length} variants.`,
        consolidated: true,
        parentId: parent._id.toString(),
        parentName: finalParentName,
        variantsCount: variants.length,
        deactivatedChildren: childIds.length,
        variants,
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/split-variants ============
  // Reverses consolidation: removes variants from a parent product and
  // re-activates its previously-consolidated children.
  // Body: { parentId: "<ObjectId>" }
  if (route === "split-variants" && req.method === "POST") {
    try {
      const productsCol = db.collection("products");
      const { parentId } = req.body || {};
      if (!parentId) {
        return jsonError(res, "parentId is required.", 400);
      }
      const parentFilter: any = ObjectId.isValid(parentId)
        ? { _id: new ObjectId(parentId) }
        : { $or: [{ id: parentId }, { sku: parentId }, { slug: parentId }] };

      const parent = await productsCol.findOne(parentFilter);
      if (!parent) return jsonError(res, "Parent product not found.", 404);

      // Re-activate children
      await productsCol.updateMany(
        { consolidatedParentId: parent._id.toString() },
        { $set: { active: true }, $unset: { consolidatedParentId: "" } }
      );

      // Remove variants from parent + restore original child name (first variant's source)
      await productsCol.updateOne(
        { _id: parent._id },
        { $set: { variants: [], updatedAt: new Date() } }
      );

      return jsonOk(res, {
        success: true,
        message: `Split "${parent.name}" — re-activated all child products and removed variants.`,
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/staff ============
  if (route === "staff" && req.method === "GET") {
    try {
      const usersCol = db.collection("users");
      const staff = await usersCol
        .find({ role: { $in: ["staff", "admin"] } })
        .project({ password: 0 })
        .toArray();
      return jsonOk(res, {
        success: true,
        staff: staff.map((s: any) => ({
          id: s._id.toString(), name: s.name, email: s.email,
          role: s.role, staffId: s.staffId || null,
          authority: s.authority || (s.role === "admin" ? "admin" : "supervisor"),
          permissions: Array.isArray(s.permissions) ? s.permissions : [],
          department: s.department || null,
          active: s.active !== false,
          provider: s.provider || "local", createdAt: s.createdAt,
        })),
        superAdmin: { email: ADMIN_EMAIL, role: "super_admin" },
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/staff/promote ============
  if (route === "staff/promote" && req.method === "POST") {
    try {
      const { userId, staffId } = req.body || {};
      if (!userId || !staffId) return jsonError(res, "userId and staffId are required.", 400);
      const usersCol = db.collection("users");
      const target = await usersCol.findOne({ _id: new ObjectId(userId) });
      if (!target) return jsonError(res, "User not found.", 404);
      if (target.email && target.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        return jsonError(res, "Cannot modify the super administrator account.", 403);
      }
      const existingStaffId = await usersCol.findOne({ staffId: staffId.trim() });
      if (existingStaffId && existingStaffId._id.toString() !== userId) {
        return jsonError(res, "Staff ID is already assigned to another user.", 409);
      }
      await usersCol.updateOne(
        { _id: new ObjectId(userId) },
        { $set: { role: "staff", staffId: staffId.trim(), promotedAt: new Date() } }
      );
      return jsonOk(res, {
        success: true,
        message: `User promoted to staff with Staff ID ${staffId}.`,
        staff: {
          id: userId, name: target.name, email: target.email,
          role: "staff", staffId: staffId.trim(),
        },
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/staff/demote ============
  if (route === "staff/demote" && req.method === "POST") {
    try {
      const { userId } = req.body || {};
      if (!userId) return jsonError(res, "userId is required.", 400);
      const usersCol = db.collection("users");
      const target = await usersCol.findOne({ _id: new ObjectId(userId) });
      if (!target) return jsonError(res, "User not found.", 404);
      if (target.email && target.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        return jsonError(res, "Cannot demote the super administrator account.", 403);
      }
      await usersCol.updateOne(
        { _id: new ObjectId(userId) },
        { $set: { role: "user" }, $unset: { staffId: "" } }
      );
      return jsonOk(res, {
        success: true,
        message: "Staff privileges revoked. User reverted to normal account.",
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/system-health ============
  if (route === "system-health" && req.method === "GET") {
    try {
      const started = Date.now();
      const db = await getDb();
      await db.command({ ping: 1 });
      const dbLatency = Date.now() - started;
      const [productsCount, ordersCount, usersCount, backupsCount, pendingOrders, lowStock] =
        await Promise.all([
          db.collection("products").countDocuments(),
          db.collection("orders").countDocuments(),
          db.collection("users").countDocuments(),
          db.collection("backups").countDocuments(),
          db.collection("orders").countDocuments({ ...businessOrdersFilter(), status: { $in: ["pending", "processing"] } }),
          db.collection("products").countDocuments(LOW_STOCK_FILTER),
        ]);
      const lastBackup = await db
        .collection("backups")
        .find({})
        .sort({ createdAt: -1 })
        .limit(1)
        .toArray();
      const mem = process.memoryUsage();
      return jsonOk(res, {
        success: true,
        health: {
          status: "operational",
          database: {
            connected: true,
            name: MONGODB_DB_NAME,
            latencyMs: dbLatency,
          },
          collections: {
            products: productsCount,
            orders: ordersCount,
            users: usersCount,
            backups: backupsCount,
          },
          alerts: {
            pendingOrders,
            lowStockProducts: lowStock,
          },
          lastBackup: lastBackup[0]
            ? {
                id: lastBackup[0]._id?.toString?.(),
                name: lastBackup[0].name,
                createdAt: lastBackup[0].createdAt,
              }
            : null,
          runtime: {
            uptimeSeconds: Math.round(process.uptime()),
            memoryUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
            memoryTotalMB: Math.round(mem.heapTotal / 1024 / 1024),
            nodeVersion: process.version,
            platform: process.platform,
          },
          checkedAt: new Date().toISOString(),
        },
      });
    } catch (err: any) {
      return jsonOk(res, {
        success: true,
        health: {
          status: "degraded",
          database: { connected: false, error: err.message },
          checkedAt: new Date().toISOString(),
        },
      });
    }
  }

  // ============ GET /api/admin/orders-log (full paginated log) ============
  if (route === "orders-log" && req.method === "GET") {
    try {
      const urlQ = new URL(req.url || "", "http://localhost").searchParams;
      const page = Math.max(1, parseInt(urlQ.get("page") || "1", 10) || 1);
      const limit = Math.min(parseInt(urlQ.get("limit") || "25", 10) || 25, 200);
      const status = (urlQ.get("status") || "all").toLowerCase();
      const search = (urlQ.get("search") || "").trim();
      const ordersCol = db.collection("orders");
      const includeTests = urlQ.get("includeTests") === "true";
      const query: any = includeTests ? {} : businessOrdersFilter();
      if (status !== "all") query.status = status;
      if (search) {
        const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        query.$or = [
          { orderNumber: rx },
          { customerName: rx },
          { customerEmail: rx },
          { paymentMethod: rx },
        ];
      }
      const [items, total] = await Promise.all([
        ordersCol
          .find(query)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray(),
        ordersCol.countDocuments(query),
      ]);
      // Per-customer aggregation for the Customer Orders Log side summary
      const customerAgg = await ordersCol
        .aggregate([
          { $match: businessOrdersFilter() },
          {
            $group: {
              _id: "$customerEmail",
              customerName: { $first: "$customerName" },
              orderCount: { $sum: 1 },
              lifetimeValue: { $sum: { $cond: [IS_PAID_ORDER, NET_ORDER_AMOUNT, 0] } },
              lastOrderAt: { $max: "$createdAt" },
            },
          },
          { $sort: { lastOrderAt: -1 } },
          { $limit: 50 },
        ])
        .toArray();
      return jsonOk(res, {
        success: true,
        page,
        totalPages: Math.ceil(total / limit) || 1,
        total,
        orders: items.map((o: any) => ({
          id: o._id.toString(),
          isTest: isTestOrder(o),
          orderNumber: o.orderNumber,
          customerName: o.customerName,
          customerEmail: o.customerEmail,
          totalAmount: o.totalAmount,
          currency: o.currency || "PKR",
          status: o.status,
          paymentMethod: o.paymentMethod,
          items: (o.items || []).map((i: any) => ({
            name: i.name,
            quantity: i.quantity,
            price: i.price,
            variantName: i.variantName,
            licenseKeys: (i.licenseKeys || []).filter((k: string) => !isPlaceholderLicense(k)),
            placeholderKeysOmitted: (i.licenseKeys || []).filter(isPlaceholderLicense).length,
          })),
          licenseKeysDelivered: (o.licenseKeysDelivered || []).filter((k: string) => !isPlaceholderLicense(k)),
          createdAt: o.createdAt,
        })),
        customers: customerAgg.map((c: any) => ({
          email: c._id,
          name: c.customerName,
          orderCount: c.orderCount,
          lifetimeValue: c.lifetimeValue,
          lastOrderAt: c.lastOrderAt,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/staff/create (super admin or Administrator authority) ============
  if (route === "staff/create" && req.method === "POST") {
    if (!requireStaffAuthority(req, res)) return;
    try {
      const { name, email, password, staffId, department, permissions, authority } = req.body || {};
      if (!name || !email || !password) {
        return jsonError(res, "Name, email, and password are required.", 400);
      }
      if (String(password).length < 6) {
        return jsonError(res, "Password must be at least 6 characters long.", 400);
      }
      const cleanEmail = String(email).toLowerCase().trim();
      if (cleanEmail === ADMIN_EMAIL.toLowerCase()) {
        return jsonError(res, "This email is reserved for the super administrator.", 409);
      }
      const usersCol = db.collection("users");
      const existing = await usersCol.findOne({ email: cleanEmail });
      if (existing) {
        return jsonError(res, "An account with this email already exists.", 409);
      }
      const finalStaffId = (staffId && String(staffId).trim()) || `EMP-${Date.now().toString().slice(-6)}`;
      const staffIdTaken = await usersCol.findOne({ staffId: finalStaffId });
      if (staffIdTaken) {
        return jsonError(res, `Staff ID ${finalStaffId} is already assigned.`, 409);
      }
      const hashed = await hashPassword(String(password));
      // Power Authority: admin | manager | supervisor | finance (hierarchical control)
      const finalAuthority = normalizeAuthority(authority);
      const newStaff = {
        name: String(name).trim(),
        email: cleanEmail,
        password: hashed,
        role: "staff",
        staffId: finalStaffId,
        department: department ? String(department).trim() : "Operations",
        authority: finalAuthority,
        permissions:
          Array.isArray(permissions) && permissions.length
            ? permissions.map(String).filter((p: string) => (MODULE_PERMISSIONS as readonly string[]).includes(p))
            : [...(DEFAULT_PERMISSIONS[finalAuthority] || DEFAULT_PERMISSIONS.supervisor)],
        provider: "local",
        active: true,
        createdBy: "super_admin",
        createdAt: new Date(),
      };
      const result = await usersCol.insertOne(newStaff);
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "staff.create",
        targetType: "staff",
        targetId: cleanEmail,
        detail: `Employee account created (${finalAuthority})`,
        meta: { staffId: finalStaffId, authority: finalAuthority, permissions: newStaff.permissions },
      });
      return jsonOk(res, {
        success: true,
        message: `Employee account created. Staff ID: ${finalStaffId}`,
        staff: {
          id: result.insertedId.toString(),
          name: newStaff.name,
          email: newStaff.email,
          role: "staff",
          staffId: newStaff.staffId,
          department: newStaff.department,
          authority: newStaff.authority,
          permissions: newStaff.permissions,
        },
      }, 201);
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/staff/delete (super admin only) ============
  if (route === "staff/delete" && req.method === "POST") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const { userId } = req.body || {};
      if (!userId) return jsonError(res, "userId is required.", 400);
      const usersCol = db.collection("users");
      const target = await usersCol.findOne({ _id: new ObjectId(userId) });
      if (!target) return jsonError(res, "Staff account not found.", 404);
      if (target.email && target.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        return jsonError(res, "The super administrator account cannot be deleted.", 403);
      }
      await usersCol.deleteOne({ _id: new ObjectId(userId) });
      return jsonOk(res, { success: true, message: `Staff account ${target.email} deleted.` });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/staff/update (super admin or Administrator authority) ============
  if (route === "staff/update" && req.method === "POST") {
    if (!requireStaffAuthority(req, res)) return;
    try {
      const { userId, name, department, permissions, active, password, authority } = req.body || {};
      if (!userId) return jsonError(res, "userId is required.", 400);
      const usersCol = db.collection("users");
      const target = await usersCol.findOne({ _id: new ObjectId(userId) });
      if (!target) return jsonError(res, "Staff account not found.", 404);
      if (target.email && target.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        return jsonError(res, "The super administrator account cannot be modified here.", 403);
      }
      const update: any = { updatedAt: new Date() };
      if (name) update.name = String(name).trim();
      if (department) update.department = String(department).trim();
      if (Array.isArray(permissions)) update.permissions = permissions;
      // Power Authority changes — an Administrator cannot elevate someone above
      // their own level (managers/supervisors never reach this guard anyway).
      if (authority) update.authority = normalizeAuthority(authority);
      if (typeof active === "boolean") update.active = active;
      if (password) {
        if (String(password).length < 6) {
          return jsonError(res, "Password must be at least 6 characters long.", 400);
        }
        update.password = await hashPassword(String(password));
      }
      await usersCol.updateOne({ _id: new ObjectId(userId) }, { $set: update });
      return jsonOk(res, { success: true, message: "Staff account updated." });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/backup (list restore points) ============
  if (route === "backup" && req.method === "GET") {
    try {
      const backupsCol = db.collection("backups");
      const list = await backupsCol
        .find({}, { projection: { "collections.products": 0, "collections.orders": 0, "collections.users": 0, "collections.site_settings": 0 } })
        .sort({ createdAt: -1 })
        .limit(50)
        .toArray();
      return jsonOk(res, {
        success: true,
        backups: list.map((b: any) => ({
          id: b._id.toString(),
          name: b.name,
          type: b.type || "manual",
          createdBy: b.createdBy,
          counts: b.counts || {},
          sizeKB: b.sizeKB || 0,
          createdAt: b.createdAt,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/backup (create restore point) ============
  if (route === "backup" && req.method === "POST") {
    try {
      const started = Date.now();
      const body = req.body || {};
      const name =
        (body.name && String(body.name).trim()) ||
        `Restore point ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`;
      const [products, orders, users, siteSettings] = await Promise.all([
        db.collection("products").find({}).toArray(),
        db.collection("orders").find({}).toArray(),
        db.collection("users").find({}, { projection: { password: 0 } }).toArray(),
        db.collection("site_settings").find({}).toArray(),
      ]);
      const snapshot = {
        products,
        orders,
        users,
        site_settings: siteSettings,
      };
      const sizeKB = Math.round(JSON.stringify(snapshot).length / 1024);
      const doc = {
        name,
        type: "manual",
        createdBy: "admin_panel",
        collections: snapshot,
        counts: {
          products: products.length,
          orders: orders.length,
          users: users.length,
          site_settings: siteSettings.length,
        },
        sizeKB,
        createdAt: new Date(),
      };
      const result = await db.collection("backups").insertOne(doc);
      return jsonOk(res, {
        success: true,
        message: `Restore point created (${products.length} products, ${orders.length} orders, ${users.length} users) in ${Date.now() - started}ms.`,
        backup: {
          id: result.insertedId.toString(),
          name,
          counts: doc.counts,
          sizeKB,
          createdAt: doc.createdAt,
        },
      }, 201);
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/backup/restore (super admin only) ============
  if (route === "backup/restore" && req.method === "POST") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const { backupId } = req.body || {};
      if (!backupId) return jsonError(res, "backupId is required.", 400);
      const backupsCol = db.collection("backups");
      const snap = await backupsCol.findOne({ _id: new ObjectId(backupId) });
      if (!snap) return jsonError(res, "Restore point not found.", 404);

      // Safety: snapshot current state before overwriting (so restore is reversible)
      const [curProducts, curOrders, curUsers] = await Promise.all([
        db.collection("products").find({}).toArray(),
        db.collection("orders").find({}).toArray(),
        db.collection("users").find({}).toArray(),
      ]);
      await backupsCol.insertOne({
        name: `Auto-backup before restore (${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC)`,
        type: "auto_pre_restore",
        createdBy: "system:restore",
        collections: { products: curProducts, orders: curOrders, users: curUsers },
        counts: { products: curProducts.length, orders: curOrders.length, users: curUsers.length },
        createdAt: new Date(),
      });

      const restore = async (colName: string, docs: any[], dropPassword = false) => {
        if (!Array.isArray(docs)) return 0;
        const col = db.collection(colName);
        await col.deleteMany({});
        if (docs.length === 0) return 0;
        const clean = docs.map((d: any) => {
          if (d._id) delete d._id;
          return d;
        });
        const r = await col.insertMany(clean);
        return r.insertedCount;
      };
      const [p, o, u] = await Promise.all([
        restore("products", snap.collections?.products || []),
        restore("orders", snap.collections?.orders || []),
        restore("users", snap.collections?.users || []),
      ]);
      let s = 0;
      if (Array.isArray(snap.collections?.site_settings)) {
        s = await restore("site_settings", snap.collections.site_settings);
      }
      return jsonOk(res, {
        success: true,
        message: `Database restored from "${snap.name}" — ${p} products, ${o} orders, ${u} users, ${s} settings.`,
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/backup/delete (super admin only) ============
  if (route === "backup/delete" && req.method === "POST") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const { backupId } = req.body || {};
      if (!backupId) return jsonError(res, "backupId is required.", 400);
      const r = await db
        .collection("backups")
        .deleteOne({ _id: new ObjectId(backupId) });
      if (r.deletedCount === 0) return jsonError(res, "Restore point not found.", 404);
      return jsonOk(res, { success: true, message: "Restore point deleted." });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET/PUT /api/admin/cms/settings (Website Builder CMS) ============
  if (route === "cms/settings" && req.method === "GET") {
    try {
      const doc = await db.collection("site_settings").findOne({ key: "site" });
      const settings = { ...CMS_DEFAULTS, ...(doc?.settings || {}) };
      for (const k of Object.keys(CMS_DEFAULTS)) {
        settings[k] = { ...(CMS_DEFAULTS as any)[k], ...((doc?.settings || {})[k] || {}) };
      }
      return jsonOk(res, { success: true, settings, updatedAt: doc?.updatedAt || null });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }
  if (route === "cms/settings" && req.method === "PUT") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const body = req.body || {};
      const settings = body.settings || body;
      const cleanSettings: any = {};
      for (const k of Object.keys(CMS_DEFAULTS)) {
        if (settings[k] && typeof settings[k] === "object") {
          cleanSettings[k] = { ...(CMS_DEFAULTS as any)[k], ...settings[k] };
        }
      }
      await db.collection("site_settings").updateOne(
        { key: "site" },
        { $set: { key: "site", settings: cleanSettings, updatedAt: new Date() } },
        { upsert: true }
      );
      return jsonOk(res, { success: true, message: "Website content published to the live storefront.", settings: cleanSettings });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/products/check-duplicate ============
  if (route === "products/check-duplicate" && req.method === "POST") {
    try {
      const { products: incoming } = req.body || {};
      if (!Array.isArray(incoming)) return jsonError(res, "products array is required.", 400);
      const col = db.collection("products");
      const existing = await col.find({}).project({ name: 1, sku: 1, slug: 1, variants: 1, price: 1, image: 1 }).toArray();
      const normalize = (s: string) => (s || "").toString().toLowerCase().replace(/\s+/g, " ").replace(/[^a-z0-9 ]/g, "").trim();
      const bySlug = new Map<string, any>();
      const bySku = new Map<string, any>();
      const byName = new Map<string, any>();
      existing.forEach((d: any) => {
        if (d.slug) bySlug.set(String(d.slug).toLowerCase(), d);
        if (d.sku) bySku.set(String(d.sku).toLowerCase(), d);
        if (d.name) byName.set(normalize(d.name), d);
      });
      const results = incoming.map((p: any) => {
        const name = (p.name || "").toString();
        const slug = slugify(p.slug || name);
        const sku = (p.sku || "").toString().trim();
        const match = bySku.get(sku.toLowerCase()) || bySlug.get(slug.toLowerCase()) || byName.get(normalize(name));
        if (!match) return { name, match: null };
        return {
          name,
          match: {
            id: match._id.toString(),
            name: match.name,
            sku: match.sku,
            price: match.price,
            image: match.image,
            variantCount: Array.isArray(match.variants) ? match.variants.length : 0,
            suggestedVariantName: p.region || p.variantName || "Standard",
          },
        };
      });
      const matchCount = results.filter((r: any) => r.match).length;
      return jsonOk(res, {
        success: true,
        results,
        matchCount,
        newCount: incoming.length - matchCount,
        message: `${matchCount} of ${incoming.length} items already exist in the catalog and will be attached as variants instead of duplicated.`,
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/products/seed-if-empty ============
  if (route === "products/seed-if-empty" && req.method === "POST") {
    try {
      const col = db.collection("products");
      const count = await col.countDocuments();
      if (count > 0) {
        return jsonOk(res, {
          success: true,
          message: `MongoDB already contains ${count} existing products. Preserved existing database records.`,
          count,
        });
      }
      const { products } = req.body || {};
      if (!Array.isArray(products) || products.length === 0) {
        return jsonError(res, "No products provided to seed.", 400);
      }
      const docs = products.map((p: any) => ({
        ...p,
        slug: p.slug || slugify(p.name),
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
      const result = await col.insertMany(docs);
      return jsonOk(res, {
        success: true,
        message: `Successfully seeded ${result.insertedCount} products into empty MongoDB catalog.`,
        count: result.insertedCount,
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/products/check-seo-duplicates ============
  // Pre-publish duplicate metadata check (title + effective meta description).
  // Non-destructive: returns the REAL products already using the same values.
  if (route === "products/check-seo-duplicates" && req.method === "POST") {
    try {
      const body = req.body || {};
      if (!String(body.seoTitle || "").trim() && !String(body.metaDescription || "").trim()) {
        return jsonError(res, "Provide seoTitle and/or metaDescription to check.", 400);
      }
      const warnings = await checkProductSeoDuplicates(db, {
        excludeId: body.excludeId ? String(body.excludeId) : null,
        seoTitle: String(body.seoTitle || ""),
        metaDescription: String(body.metaDescription || ""),
        shortDescription: String(body.shortDescription || ""),
        description: String(body.description || ""),
      });
      const checked = await db.collection("products").countDocuments();
      return jsonOk(res, { success: true, warnings, checked });
    } catch (err: any) {
      return jsonError(res, err.message || "Duplicate check failed", 500);
    }
  }

  // ============ POST /api/admin/products (create) ============
  if (route === "products" && req.method === "POST") {
    // Power authority gate: creating catalog products requires Manager or higher.
    if (!requireAuthority(req, res, "manager")) return;
    try {
      const col = db.collection("products");
      const body = req.body || {};
      // Base64 images are rejected with a structured, actionable error —
      // they must be uploaded via POST /api/admin/media first.
      const imgCheck = sanitizeProductImageFields(body);
      if (!imgCheck.ok) {
        return jsonError(
          res,
          `Image field "${imgCheck.field}" contains embedded base64 image data which makes the request too large. Upload images via POST /api/admin/media and save the returned URL instead.`,
          413
        );
      }
      if (!body.name || (body.price == null && body.cmsStatus !== "draft")) {
        // Drafts may be saved without pricing; published products need both
        return jsonError(
          res,
          body.cmsStatus === "draft"
            ? "Product name is required."
            : "Product name and price are required.",
          400
        );
      }
      const name = body.name.trim();
      const slug = body.slug ? slugify(body.slug) : slugify(name);
      const sku = body.sku ? body.sku.trim() : `PB-${Date.now().toString().slice(-6)}`;

      // SMART DUPLICATE DETECTION — the same product must NEVER be posted as a
      // new entry. If an existing product matches (slug / sku / normalized name),
      // instruct the caller to attach it as a VARIANT instead.
      const normalize = (s: string) =>
        (s || "").toString().toLowerCase().replace(/\s+/g, " ").replace(/[^a-z0-9 ]/g, "").trim();
      const duplicate = await col.findOne({
        $or: [{ slug }, { sku }, { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }],
      });
      if (duplicate && !body.forceNew) {
        return res.status(409).json({
          success: false,
          error: `"${duplicate.name}" already exists in the catalog (SKU ${duplicate.sku}). Attach this item as a VARIANT of it instead of creating a duplicate product.`,
          duplicateOf: {
            id: duplicate._id.toString(),
            name: duplicate.name,
            sku: duplicate.sku,
            variantCount: Array.isArray(duplicate.variants) ? duplicate.variants.length : 0,
          },
        });
      }

      const existing = await col.findOne({ $or: [{ slug }, { sku }] });
      const finalSlug = existing ? `${slug}-${Math.floor(100 + Math.random() * 900)}` : slug;

      const newProductDoc: any = {
        sku, name, slug: finalSlug,
        category: body.category || "Digital Products",
        productType: body.productType || (body.digital !== false ? "digital" : "physical"),
        description: body.description || "",
        shortDescription: body.shortDescription || (body.description ? stripHtmlText(body.description).slice(0, 140) : ""),
        detailedDescription: body.detailedDescription || body.description || "",
        price: Number(body.price) || 0,
        originalPrice: body.originalPrice ? Number(body.originalPrice) : undefined,
        compareAtPrice: body.compareAtPrice ? Number(body.compareAtPrice) : body.originalPrice ? Number(body.originalPrice) : undefined,
        currency: body.currency || "PKR",
        discountPercent: Number(body.discountPercent) || 0,
        image: body.image || "/playbeat-logo.png",
        gallery: Array.isArray(body.gallery) ? body.gallery : [body.image || "/playbeat-logo.png"],
        galleryImages: Array.isArray(body.galleryImages) ? body.galleryImages : [],
        additionalImages: Array.isArray(body.additionalImages) ? body.additionalImages : [],
        galleryMeta: sanitizeGalleryMeta(body.galleryMeta).value,
        tags: Array.isArray(body.tags) ? body.tags : ["Verified", "Digital"],
        digital: body.digital !== undefined ? Boolean(body.digital) : true,
        stock: Math.max(0, Number(body.stock) || 0),
        stockMode: body.stockMode === "finite" || body.stockMode === "unlimited" ? body.stockMode : undefined,
        lowStockThreshold: body.lowStockThreshold != null && !isNaN(Number(body.lowStockThreshold)) ? Number(body.lowStockThreshold) : undefined,
        downloadUrl: body.downloadUrl ? String(body.downloadUrl).trim().slice(0, 500) : undefined,
        activationNotes: body.activationNotes ? String(body.activationNotes).slice(0, 2000) : undefined,
        plans: Array.isArray(body.plans) ? body.plans : undefined,
        status: body.status || "in_stock",
        rating: 0,
        reviewCount: 0,
        isHot: Boolean(body.isHot),
        isFeatured: Boolean(body.isFeatured || body.featured),
        featured: Boolean(body.featured || body.isFeatured),
        active:
          body.active !== undefined
            ? Boolean(body.active)
            : !(body.cmsStatus === "draft" || body.cmsStatus === "archived"),
        // Product CMS status — Draft/Published/Archived (drives visibility + sitemap)
        cmsStatus: ["draft", "published", "archived"].includes(body.cmsStatus)
          ? body.cmsStatus
          : body.active === false
            ? "draft"
            : "published",
        variants: Array.isArray(body.variants) ? body.variants : [],
        projectorSpec: body.projectorSpec,
        deliveryType: body.deliveryType || "Instant Auto-Email",
        deliveryInfo: body.deliveryInfo || "Instant 15-Second Key Delivery",
        deliveryEstimate: body.deliveryEstimate ? String(body.deliveryEstimate).trim().slice(0, 200) : undefined,
        // Region (region-field upgrade task §29): server-side normalization —
        // collapse whitespace and reject obviously malformed values (blank,
        // control chars, no letter, >60 chars) by falling back to "Global",
        // mirroring the client editor's isValidRegionValue. Legacy stored
        // values (USA/Europe/…) pass through UNCHANGED — nothing is renamed
        // server-side; normalization only applies to values being written.
        region: normalizeRegionValue(body.region),
        features: Array.isArray(body.features) ? body.features : [],
        // Product CMS enrichment (Pricing/Advanced) — additive fields
        costPrice: body.costPrice != null && !isNaN(Number(body.costPrice)) ? Number(body.costPrice) : undefined,
        saleStartsAt: body.saleStartsAt ? String(body.saleStartsAt).slice(0, 40) : undefined,
        saleEndsAt: body.saleEndsAt ? String(body.saleEndsAt).slice(0, 40) : undefined,
        brand: body.brand ? String(body.brand).trim().slice(0, 120) : undefined,
        subcategory: body.subcategory ? String(body.subcategory).trim().slice(0, 120) : undefined,
        productKind: body.productKind ? String(body.productKind).trim().slice(0, 60) : undefined,
        backorder: body.backorder === "allow" ? "allow" : "deny",
        // Full SEO editor (title/desc/canonical/robots/OG/X/keywords)
        seo: sanitizeProductSeo(body.seo),
        slugHistory: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      // undefined values would be serialized as null by the driver — drop them
      for (const k of Object.keys(newProductDoc)) {
        if (newProductDoc[k] === undefined) delete newProductDoc[k];
      }

      const insertResult = await col.insertOne(newProductDoc);
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "product.create",
        targetType: "product",
        targetId: finalSlug,
        detail: `Product "${newProductDoc.name}" created (PKR ${newProductDoc.price})`,
      });
      // Automatic duplicate detection (spec: warn before publish, never block silently)
      const seoWarnings = await checkProductSeoDuplicates(db, {
        excludeId: String(insertResult.insertedId),
        seoTitle: newProductDoc.seo?.title || "",
        metaDescription: newProductDoc.seo?.description || "",
        shortDescription: newProductDoc.shortDescription || "",
        description: newProductDoc.description || "",
      });
      return jsonOk(res, {
        success: true,
        message: "Product created successfully in MongoDB",
        product: formatProduct({ _id: insertResult.insertedId, ...newProductDoc }),
        ...(seoWarnings.length ? { seoWarnings } : {}),
      }, 201);
    } catch (err: any) {
      console.error("POST /api/admin/products error:", err);
      return jsonError(res, err.message || "Failed to create product", 500);
    }
  }

  // ============ PUT/DELETE /api/admin/products/:id ============
  // Match "products/<id>" where <id> is not "seed-if-empty" (already handled above)
  if (pathSegments[0] === "products" && pathSegments[1] && pathSegments[1] !== "seed-if-empty") {
    // Power authority gate: editing/removing catalog products requires Manager or higher.
    if (!requireAuthority(req, res, "manager")) return;
    const id = pathSegments[1];
    const col = db.collection("products");
    const filter: any = ObjectId.isValid(id)
      ? { _id: new ObjectId(id) }
      : { $or: [{ id }, { sku: id }, { slug: id }] };

    if (req.method === "POST" && pathSegments[2] === "variants") {
      // POST /api/admin/products/:id/variants — attach a variant to an existing product
      try {
        const body = req.body || {};
        const vName = body.name ? String(body.name).trim() : "";
        if (!vName) return jsonError(res, "Variant name is required.", 400);
        const product = await col.findOne(filter);
        if (!product) return jsonError(res, "Product not found.", 404);
        const existingVariants: any[] = Array.isArray(product.variants) ? product.variants : [];
        if (existingVariants.some((v: any) => String(v.name).toLowerCase() === vName.toLowerCase())) {
          return jsonError(res, `Variant "${vName}" already exists on this product.`, 409);
        }
        const variantDoc = {
          id: `var-${Date.now().toString(36)}-${Math.floor(Math.random() * 900 + 100)}`,
          name: vName,
          price: Number(body.price) || product.price || 0,
          originalPrice: body.originalPrice ? Number(body.originalPrice) : undefined,
          sku: body.sku ? String(body.sku).trim() : undefined,
          badge: body.badge || undefined,
        };
        await col.updateOne(filter, {
          $push: { variants: variantDoc } as any,
          $set: { updatedAt: new Date() },
        });
        return jsonOk(res, {
          success: true,
          message: `Variant "${vName}" attached to ${product.name}.`,
          variant: variantDoc,
        });
      } catch (err: any) {
        return jsonError(res, err.message, 500);
      }
    }

    if (req.method === "DELETE" && pathSegments[2] === "variants" && pathSegments[3]) {
      // DELETE /api/admin/products/:id/variants/:variantId
      try {
        const variantId = pathSegments[3];
        const product = await col.findOne(filter);
        if (!product) return jsonError(res, "Product not found.", 404);
        const remaining = (product.variants || []).filter((v: any) => v.id !== variantId);
        await col.updateOne(filter, { $set: { variants: remaining, updatedAt: new Date() } });
        return jsonOk(res, { success: true, message: "Variant removed." });
      } catch (err: any) {
        return jsonError(res, err.message, 500);
      }
    }

    if (req.method === "PUT") {
      try {
        const body = { ...req.body };
        delete body._id;
        delete body.id;
        delete body.rating;
        delete body.reviewCount;
        // Base64 images are rejected with a structured, actionable error —
        // they must be uploaded via POST /api/admin/media first.
        const imgCheck = sanitizeProductImageFields(body);
        if (!imgCheck.ok) {
          return jsonError(
            res,
            `Image field "${imgCheck.field}" contains embedded base64 image data which makes the request too large. Upload images via POST /api/admin/media and save the returned URL instead.`,
            413
          );
        }
        const gmCheck = sanitizeGalleryMeta(body.galleryMeta);
        if (!gmCheck.ok) {
          return jsonError(res, "galleryMeta contains invalid image data — URLs only.", 400);
        }
        if (gmCheck.value !== undefined) body.galleryMeta = gmCheck.value;
        if (body.name && !body.slug) body.slug = slugify(body.name);
        body.updatedAt = new Date();

        // ---- SEO field sanitization (audit §25) — the shared sanitizer now
        // covers robots follow/nofollow, X/Twitter overrides and the focus
        // keyword, identical to the create path ----
        if (body.seo !== undefined) {
          const cleanSeo = sanitizeProductSeo(body.seo);
          if (cleanSeo === undefined) delete body.seo;
          else body.seo = cleanSeo;
        }
        if (body.slug != null && String(body.slug).trim()) body.slug = slugify(String(body.slug));
        else if (body.slug !== undefined) delete body.slug; // empty string would nuke the URL
        // Region (region-field upgrade task §29): same server-side guard as
        // create — whitespace collapse + malformed-value fallback. Legacy and
        // alias values (UK/UAE/…) pass through verbatim.
        if (body.region !== undefined) body.region = normalizeRegionValue(body.region);

        // ---- Slug history (audit §26): renaming a product preserves the old
        // slug so /product/<old-slug> permanently redirects to the new URL ----
        const existingDoc = await col.findOne(filter, { projection: { slug: 1, slugHistory: 1 } });
        const newSlug = body.slug != null ? String(body.slug) : null;
        if (existingDoc?.slug && newSlug && newSlug !== existingDoc.slug) {
          const hist = new Set([
            ...(Array.isArray(existingDoc.slugHistory) ? existingDoc.slugHistory : []),
            String(existingDoc.slug),
          ]);
          body.slugHistory = [...hist];
        }

        const updateResult = await col.findOneAndUpdate(filter, { $set: body }, { returnDocument: "after" });
        if (!updateResult) return jsonError(res, "Product not found to update.", 404);
        await writeAudit(db, {
          actor: verifyAdmin(req),
          action: "product.update",
          targetType: "product",
          targetId: id,
          detail: `Product updated (${Object.keys(body || {}).slice(0, 8).join(", ")})`,
        });
        // Automatic duplicate detection on save (never blocks — advisory)
        const seoWarnings = await checkProductSeoDuplicates(db, {
          excludeId: String(updateResult._id),
          seoTitle: updateResult.seo?.title || "",
          metaDescription: updateResult.seo?.description || "",
          shortDescription: updateResult.shortDescription || "",
          description: updateResult.description || "",
        });
        return jsonOk(res, {
          success: true,
          message: "Product updated successfully",
          product: formatProduct(updateResult),
          ...(seoWarnings.length ? { seoWarnings } : {}),
        });
      } catch (err: any) {
        console.error("PUT /api/admin/products/:id error:", err);
        return jsonError(res, err.message, 500);
      }
    }
    if (req.method === "DELETE") {
      try {
        const deleteResult = await col.deleteOne(filter);
        if (deleteResult.deletedCount === 0) {
          return jsonError(res, "Product not found to delete.", 404);
        }
        await writeAudit(db, {
          actor: verifyAdmin(req),
          action: "product.delete",
          targetType: "product",
          targetId: id,
          detail: "Product permanently removed from catalog",
        });
        return jsonOk(res, {
          success: true,
          message: "Product permanently removed from MongoDB catalog.",
        });
      } catch (err: any) {
        console.error("DELETE /api/admin/products/:id error:", err);
        return jsonError(res, err.message, 500);
      }
    }
  }

  // ===========================================================================
  // ADMIN PROFILE SETTINGS (own account — available to super admin AND staff)
  // ===========================================================================

  // Super-admin identity is env-credential based, so personalisation overrides
  // (display name, avatar color, phone, preferences, optional password override)
  // live in the dedicated `admin_profiles` collection keyed by email.
  // Staff/employee identities are real `users` documents and are updated in place.

  // ============ GET /api/admin/profile ============
  if (route === "profile" && req.method === "GET") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const usersCol = db.collection("users");
      const profilesCol = db.collection("admin_profiles");
      const activityCol = db.collection("admin_activity");

      let profile: any = null;
      let source: "super_admin_env" | "staff_account" = "super_admin_env";

      if (admin.role === "staff" && admin.id) {
        const staffUser = await usersCol.findOne({ _id: new ObjectId(admin.id) });
        if (!staffUser) return jsonError(res, "Staff account not found.", 404);
        source = "staff_account";
        profile = {
          id: staffUser._id.toString(),
          name: staffUser.name,
          email: staffUser.email,
          role: staffUser.role,
          staffId: staffUser.staffId || null,
          department: staffUser.department || null,
          permissions: staffUser.permissions || [],
          phone: staffUser.phone || "",
          jobTitle: staffUser.jobTitle || "",
          timezone: staffUser.timezone || "Asia/Karachi",
          bio: staffUser.bio || "",
          avatarColor: staffUser.avatarColor || "amber",
          notificationPrefs: staffUser.notificationPrefs || null,
          preferences: staffUser.preferences || null,
          provider: staffUser.provider || "local",
          active: staffUser.active !== false,
          createdAt: staffUser.createdAt || null,
          lastLoginAt: staffUser.lastLoginAt || null,
        };
      } else {
        const doc = await profilesCol.findOne({
          email: String(admin.email || ADMIN_EMAIL).toLowerCase(),
        });
        profile = {
          id: null,
          name: doc?.name || admin.name || "PlayBeat Super Administrator",
          email: String(admin.email || ADMIN_EMAIL).toLowerCase(),
          role: "admin",
          staffId: null,
          department: doc?.department || "Executive",
          permissions: ["all"],
          phone: doc?.phone || "",
          jobTitle: doc?.jobTitle || "Super Administrator",
          timezone: doc?.timezone || "Asia/Karachi",
          bio: doc?.bio || "",
          avatarColor: doc?.avatarColor || "amber",
          notificationPrefs: doc?.notificationPrefs || null,
          preferences: doc?.preferences || null,
          provider: "env-credentials",
          active: true,
          createdAt: doc?.createdAt || null,
          lastLoginAt: doc?.lastLoginAt || null,
          hasPasswordOverride: Boolean(doc?.passwordOverride),
        };
      }

      // Avatar metadata (image bytes live in the `admin_avatars` collection)
      const avatarDoc = await db
        .collection("admin_avatars")
        .findOne({ _id: profile.email as any });
      profile.avatar = {
        has: Boolean(avatarDoc),
        version: avatarDoc?.updatedAt ? new Date(avatarDoc.updatedAt).getTime() : 0,
      };

      // Live request context — powers the Account & Session panel
      profile.session = {
        ip: String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown",
        userAgent: String(req.headers["user-agent"] || "").slice(0, 300),
        serverTime: new Date().toISOString(),
      };

      const activities = await activityCol
        .find({ adminEmail: profile.email })
        .sort({ createdAt: -1 })
        .limit(15)
        .toArray();

      return jsonOk(res, {
        success: true,
        profile,
        source,
        activity: activities.map((a: any) => ({
          id: a._id?.toString(),
          type: a.type,
          detail: a.detail,
          meta: a.meta || null,
          createdAt: a.createdAt,
        })),
      });
    } catch (err: any) {
      console.error("GET /api/admin/profile error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ PUT /api/admin/profile ============
  if (route === "profile" && req.method === "PUT") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const {
        name,
        email,
        phone,
        jobTitle,
        department,
        timezone,
        bio,
        avatarColor,
        notificationPrefs,
        preferences,
      } = req.body || {};

      const usersCol = db.collection("users");
      const profilesCol = db.collection("admin_profiles");
      const activityCol = db.collection("admin_activity");

      if (name !== undefined && !String(name).trim()) {
        return jsonError(res, "Display name cannot be empty.", 400);
      }
      const allowedColors = ["amber", "blue", "emerald", "purple", "rose", "cyan"];
      if (avatarColor !== undefined && !allowedColors.includes(String(avatarColor))) {
        return jsonError(res, `avatarColor must be one of: ${allowedColors.join(", ")}.`, 400);
      }
      if (notificationPrefs !== undefined && (typeof notificationPrefs !== "object" || notificationPrefs === null || Array.isArray(notificationPrefs))) {
        return jsonError(res, "notificationPrefs must be an object of boolean flags.", 400);
      }
      if (preferences !== undefined && (typeof preferences !== "object" || preferences === null || Array.isArray(preferences))) {
        return jsonError(res, "preferences must be an object.", 400);
      }
      // Whitelist preference keys — theme/mode/custom builder/density/dashboard widget layout only.
      let cleanPreferences: any;
      if (preferences !== undefined) {
        cleanPreferences = {};
        if (typeof (preferences as any).theme === "string") cleanPreferences.theme = String((preferences as any).theme).slice(0, 40);
        if (typeof (preferences as any).density === "string") cleanPreferences.density = String((preferences as any).density).slice(0, 20);
        if (typeof (preferences as any).mode === "string" && ["light", "dark", "auto"].includes((preferences as any).mode)) {
          cleanPreferences.mode = (preferences as any).mode;
        }
        if ((preferences as any).widgets && typeof (preferences as any).widgets === "object" && !Array.isArray((preferences as any).widgets)) {
          cleanPreferences.widgets = {};
          for (const [k, v] of Object.entries((preferences as any).widgets)) {
            if (typeof v === "boolean") cleanPreferences.widgets[String(k).slice(0, 40)] = v;
          }
        }
        // Custom Theme Studio spec — 12 hex colors + bounded layout options.
        const rawCustom = (preferences as any).custom;
        if (rawCustom && typeof rawCustom === "object" && !Array.isArray(rawCustom)) {
          const isHex = (v: any) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
          const colorKeys = ["primary", "secondary", "background", "surface", "sidebar", "text", "muted", "border", "success", "warning", "danger", "info"];
          const rc = rawCustom.colors;
          if (rc && typeof rc === "object" && !Array.isArray(rc) && colorKeys.every((k) => isHex(rc[k]))) {
            const num = (v: any, lo: number, hi: number, dflt: number) => {
              const n = Math.round(Number(v));
              return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
            };
            cleanPreferences.custom = {
              colors: Object.fromEntries(colorKeys.map((k) => [k, rc[k]])),
              radius: num(rawCustom.radius, 0, 24, 12),
              shadow: [0, 1, 2].includes(rawCustom.shadow) ? rawCustom.shadow : 1,
              sideW: num(rawCustom.sideW, 208, 320, 256),
              bgStyle: ["solid", "gradient", "mesh", "glow"].includes(rawCustom.bgStyle) ? rawCustom.bgStyle : "gradient",
            };
          }
        }
      }

      let updatedName: string;

      if (admin.role === "staff" && admin.id) {
        // ---- Staff: update the real users document ----
        const staffUser = await usersCol.findOne({ _id: new ObjectId(admin.id) });
        if (!staffUser) return jsonError(res, "Staff account not found.", 404);
        const update: any = { updatedAt: new Date() };
        if (name !== undefined) update.name = String(name).trim();
        if (phone !== undefined) update.phone = String(phone).trim().slice(0, 40);
        if (jobTitle !== undefined) update.jobTitle = String(jobTitle).trim().slice(0, 80);
        if (timezone !== undefined) update.timezone = String(timezone).trim().slice(0, 60);
        if (bio !== undefined) update.bio = String(bio).trim().slice(0, 400);
        if (avatarColor !== undefined) update.avatarColor = String(avatarColor);
        if (notificationPrefs !== undefined) update.notificationPrefs = notificationPrefs;
        if (cleanPreferences !== undefined) update.preferences = cleanPreferences;
        if (email !== undefined) {
          const cleanEmail = String(email).toLowerCase().trim();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
            return jsonError(res, "Please provide a valid email address.", 400);
          }
          if (cleanEmail !== staffUser.email.toLowerCase()) {
            if (cleanEmail === ADMIN_EMAIL.toLowerCase()) {
              return jsonError(res, "This email is reserved for the super administrator.", 409);
            }
            const taken = await usersCol.findOne({ email: cleanEmail });
            if (taken) return jsonError(res, "An account with this email already exists.", 409);
            update.email = cleanEmail;
          }
        }
        await usersCol.updateOne({ _id: staffUser._id }, { $set: update });
        updatedName = update.name || staffUser.name;
      } else {
        // ---- Super admin: personalisation overrides in admin_profiles ----
        // Login email is the env credential and stays read-only by design.
        if (email !== undefined && String(email).toLowerCase().trim() !== String(admin.email || ADMIN_EMAIL).toLowerCase()) {
          return jsonError(
            res,
            "The super administrator login email is tied to platform credentials and cannot be changed here.",
            403
          );
        }
        const keyEmail = String(admin.email || ADMIN_EMAIL).toLowerCase();
        const existing = await profilesCol.findOne({ email: keyEmail });
        const set: any = { email: keyEmail, updatedAt: new Date() };
        if (name !== undefined) set.name = String(name).trim();
        if (phone !== undefined) set.phone = String(phone).trim().slice(0, 40);
        if (jobTitle !== undefined) set.jobTitle = String(jobTitle).trim().slice(0, 80);
        if (department !== undefined) set.department = String(department).trim().slice(0, 80);
        if (timezone !== undefined) set.timezone = String(timezone).trim().slice(0, 60);
        if (bio !== undefined) set.bio = String(bio).trim().slice(0, 400);
        if (avatarColor !== undefined) set.avatarColor = String(avatarColor);
        if (notificationPrefs !== undefined) set.notificationPrefs = notificationPrefs;
        if (cleanPreferences !== undefined) set.preferences = cleanPreferences;
        if (!existing) set.createdAt = new Date();
        await profilesCol.updateOne({ email: keyEmail }, { $set: set }, { upsert: true });
        updatedName = set.name || existing?.name || admin.name || "PlayBeat Super Administrator";
      }

      await activityCol.insertOne({
        type: "profile_update",
        adminEmail: String(admin.email || "").toLowerCase(),
        adminName: updatedName,
        role: admin.role,
        detail: "Profile settings updated",
        createdAt: new Date(),
      });

      return jsonOk(res, {
        success: true,
        message: "Profile updated successfully.",
        name: updatedName,
      });
    } catch (err: any) {
      console.error("PUT /api/admin/profile error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/profile/password ============
  if (route === "profile/password" && req.method === "POST") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const { currentPassword, newPassword } = req.body || {};
      if (!currentPassword || !newPassword) {
        return jsonError(res, "Current and new password are required.", 400);
      }
      if (String(newPassword).length < 8) {
        return jsonError(res, "New password must be at least 8 characters long.", 400);
      }
      if (String(newPassword) === String(currentPassword)) {
        return jsonError(res, "New password must be different from the current password.", 400);
      }

      const usersCol = db.collection("users");
      const profilesCol = db.collection("admin_profiles");
      const activityCol = db.collection("admin_activity");

      if (admin.role === "staff" && admin.id) {
        const staffUser = await usersCol.findOne({ _id: new ObjectId(admin.id) });
        if (!staffUser) return jsonError(res, "Staff account not found.", 404);
        if (!staffUser.password) return jsonError(res, "This account has no local password set.", 400);
        const ok = await comparePassword(String(currentPassword), staffUser.password);
        if (!ok) return jsonError(res, "Current password is incorrect.", 401);
        await usersCol.updateOne(
          { _id: staffUser._id },
          { $set: { password: await hashPassword(String(newPassword)), passwordChangedAt: new Date(), updatedAt: new Date() } }
        );
      } else {
        const keyEmail = String(admin.email || ADMIN_EMAIL).toLowerCase();
        const doc = await profilesCol.findOne({ email: keyEmail });
        // Verify against the DB password override when one exists, otherwise the env credential.
        if (doc?.passwordOverride) {
          const ok = await comparePassword(String(currentPassword), doc.passwordOverride);
          if (!ok) return jsonError(res, "Current password is incorrect.", 401);
        } else if (String(currentPassword) !== ADMIN_PASSWORD) {
          return jsonError(res, "Current password is incorrect.", 401);
        }
        await profilesCol.updateOne(
          { email: keyEmail },
          {
            $set: {
              email: keyEmail,
              passwordOverride: await hashPassword(String(newPassword)),
              passwordChangedAt: new Date(),
              updatedAt: new Date(),
            },
            $setOnInsert: { createdAt: new Date() },
          },
          { upsert: true }
        );
      }

      await activityCol.insertOne({
        type: "password_change",
        adminEmail: String(admin.email || "").toLowerCase(),
        adminName: admin.name || "",
        role: admin.role,
        detail: "Account password changed",
        createdAt: new Date(),
      });

      return jsonOk(res, { success: true, message: "Password changed successfully." });
    } catch (err: any) {
      console.error("POST /api/admin/profile/password error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/profile/avatar ============
  // Accepts a cropped square image as a data URL (client resizes to 256x256),
  // validates magic bytes + size, stores raw bytes in `admin_avatars`.
  if (route === "profile/avatar" && req.method === "POST") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const dataUrl = String((req.body || {}).dataUrl || "");
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!m) {
        return jsonError(res, "Invalid image payload — expected a base64 data URL (jpeg/png/webp).", 400);
      }
      const mime = m[1];
      const bytes = Buffer.from(m[2], "base64");
      if (bytes.length < 64) return jsonError(res, "Image payload is too small to be valid.", 400);
      if (bytes.length > 400 * 1024) {
        return jsonError(res, "Image is too large after cropping (max 400 KB).", 400);
      }
      // Magic-byte sniffing — never trust the declared mime type
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      const isPng =
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isWebP =
        bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
        bytes.subarray(8, 12).toString("ascii") === "WEBP";
      const sniffed = isJpeg ? "image/jpeg" : isPng ? "image/png" : isWebP ? "image/webp" : null;
      if (!sniffed || sniffed !== mime) {
        return jsonError(res, "File content does not match an allowed image format (jpeg/png/webp).", 400);
      }

      const email = String(admin.email || ADMIN_EMAIL).toLowerCase();
      const avatarsCol = db.collection("admin_avatars");
      const now = new Date();
      await avatarsCol.updateOne(
        { _id: email as any },
        { $set: { email, mime: sniffed, bytes, size: bytes.length, updatedAt: now } },
        { upsert: true }
      );
      await db.collection("admin_activity").insertOne({
        adminEmail: email,
        type: "avatar_update",
        detail: "Profile picture updated",
        meta: { size: bytes.length, mime: sniffed },
        createdAt: now,
      });
      return jsonOk(res, {
        success: true,
        message: "Profile picture updated.",
        avatar: { has: true, version: now.getTime() },
      });
    } catch (err: any) {
      console.error("POST /api/admin/profile/avatar error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ DELETE /api/admin/profile/avatar ============
  if (route === "profile/avatar" && req.method === "DELETE") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const email = String(admin.email || ADMIN_EMAIL).toLowerCase();
      const removed = await db.collection("admin_avatars").deleteOne({ _id: email as any });
      if (removed.deletedCount > 0) {
        await db.collection("admin_activity").insertOne({
          adminEmail: email,
          type: "avatar_remove",
          detail: "Profile picture removed",
          meta: null,
          createdAt: new Date(),
        });
      }
      return jsonOk(res, {
        success: true,
        message: "Profile picture removed.",
        avatar: { has: false, version: 0 },
      });
    } catch (err: any) {
      console.error("DELETE /api/admin/profile/avatar error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/avatar?email=... ============
  // PUBLIC image endpoint — serves stored avatar bytes for the admin dashboard
  // (top bar, sidebar, dropdown, messaging, activity) and customer-facing
  // support chat. Only ever returns image bytes — no secrets.
  if (route === "avatar" && (req.method === "GET" || req.method === "HEAD")) {
    const url = new URL(req.url || "", "http://localhost");
    const email = String(url.searchParams.get("email") || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError(res, "A valid email query parameter is required.", 400);
    }
    const doc = await db.collection("admin_avatars").findOne({ _id: email as any });
    if (!doc || !doc.bytes) {
      return jsonError(res, "No profile picture found.", 404);
    }
    // The driver stores Node Buffers as BSON Binary. Depending on the bson
    // version, Binary is either a Uint8Array subclass OR a legacy wrapper
    // { buffer, sub_type, position }. Cover every shape explicitly.
    const stored: any = doc.bytes;
    let bytes: Buffer;
    if (Buffer.isBuffer(stored)) {
      bytes = stored;
    } else if (stored && Buffer.isBuffer(stored.buffer)) {
      bytes = stored.buffer.subarray(0, stored.position || stored.buffer.length);
    } else if (stored && stored.buffer instanceof ArrayBuffer) {
      bytes = Buffer.from(new Uint8Array(stored.buffer, 0, stored.position || stored.buffer.byteLength));
    } else if (stored instanceof Uint8Array) {
      bytes = Buffer.from(stored);
    } else {
      bytes = Buffer.from(String(stored || ""), "base64");
    }
    if (!bytes || bytes.length === 0) {
      return jsonError(res, "Stored picture is unreadable — please re-upload.", 500);
    }
    // Use the raw Node response API — the VercelResponse.send() helper does not
    // reliably transmit binary bodies in this runtime.
    res.writeHead(200, {
      "Content-Type": String(doc.mime || "image/jpeg"),
      // no-store: an uploaded picture must be visible immediately everywhere,
      // and a REMOVED picture must never be resurrected from browser cache
      // (avatars are tiny — correctness beats caching here).
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(bytes.length),
    });
    if (req.method === "HEAD") return res.end();
    res.end(bytes);
    return;
  }

  // ============ GET /api/admin/media?id=<assetId> (PUBLIC image bytes) ============
  // Serves one stored asset from `media_assets` for <img> tags across the
  // storefront and admin. Kept INSIDE this consolidated router because the
  // Hobby plan caps deployments at 12 serverless functions — a standalone
  // api/media/[id].ts would be the 13th and break every deploy.
  if (isPublicMediaGet) {
    const mediaUrl = new URL(req.url || "", "http://localhost");
    const mediaId = String(mediaUrl.searchParams.get("id") || "").trim();
    // ?t=1 — the ≤600px product-card variant (perf task §7). Falls back to
    // the original bytes when the asset predates thumbnails.
    const wantThumb = mediaUrl.searchParams.get("t") === "1";
    if (!ObjectId.isValid(mediaId)) {
      return jsonError(res, "Media not found.", 404);
    }
    try {
      const mediaDoc = await db
        .collection("media_assets")
        .findOne({ _id: new ObjectId(mediaId) });
      if (!mediaDoc) return jsonError(res, "Media not found.", 404);
      const pickBytes = (stored: any): Buffer => {
        if (Buffer.isBuffer(stored)) return stored;
        if (stored && Buffer.isBuffer(stored.buffer)) {
          return stored.buffer.subarray(0, stored.position || stored.buffer.length);
        }
        if (stored && stored.buffer instanceof ArrayBuffer) {
          return Buffer.from(new Uint8Array(stored.buffer, 0, stored.position || stored.buffer.byteLength));
        }
        if (stored instanceof Uint8Array) return Buffer.from(stored);
        return Buffer.from(String(stored || ""), "base64");
      };
      const thumbStored: any = (mediaDoc as any).thumbBytes;
      const hasThumb =
        wantThumb &&
        !!thumbStored &&
        (() => {
          try {
            return pickBytes(thumbStored).length > 0;
          } catch {
            return false;
          }
        })();
      const mediaBytes = hasThumb ? pickBytes(thumbStored) : pickBytes(mediaDoc.bytes);
      if (!mediaBytes || mediaBytes.length === 0) {
        return jsonError(res, "Stored media is unreadable.", 500);
      }
      // Raw Node response API — the VercelResponse helper does not reliably
      // transmit binary bodies in this runtime (see avatar endpoint note).
      res.writeHead(200, {
        "Content-Type": String(hasThumb ? (mediaDoc as any).thumbMime || (mediaDoc as any).mime : mediaDoc.mime || "application/octet-stream"),
        // Assets are immutable: re-uploads create new ids, so a year of
        // immutable caching is safe for the storefront.
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(mediaBytes.length),
      });
      if (req.method === "HEAD") return res.end();
      res.end(mediaBytes);
    } catch (err: any) {
      console.error("GET /api/admin/media error:", err);
      return jsonError(res, "Failed to serve media.", 500);
    }
    return;
  }

  // ============ POST /api/admin/media (product image upload) ============
  // Stores ONE compressed image (base64 data URL) into the `media_assets`
  // collection and returns its public URL "/api/admin/media?id=<id>".
  // Product save payloads must only ever reference these URLs — embedding
  // base64 image data inside product JSON blew past Vercel's ~4.5MB
  // serverless body cap (HTTP 413) and made Add/Edit Product unusable.
  if (route === "media" && req.method === "POST") {
    if (!requireAuthority(req, res, "manager")) return;
    try {
      const body = req.body || {};
      const dataUrl = String(body.dataUrl || "");
      const filename =
        String(body.filename || "product-image")
          .slice(0, 120)
          .replace(/[^\w.\- ]+/g, "_") || "product-image";
      const m = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(dataUrl);
      if (!m) {
        return jsonError(res, "Invalid image payload — expected a base64 data URL (jpeg/png/webp/gif).", 400);
      }
      const declared = m[1] === "image/jpg" ? "image/jpeg" : m[1];
      const bytes = Buffer.from(m[2], "base64");
      if (bytes.length < 64) return jsonError(res, "Image payload is too small to be valid.", 400);
      // The client compresses before upload (max 1600px, JPEG ~0.85) —
      // 600KB decoded is a generous ceiling, far below any body limit.
      if (bytes.length > 600 * 1024) {
        return jsonError(res, "Image is too large after compression (max 600 KB). Use a smaller image.", 400);
      }
      // Magic-byte sniffing — never trust the declared mime type
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      const isPng =
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isWebP =
        bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
        bytes.subarray(8, 12).toString("ascii") === "WEBP";
      const isGif = bytes.subarray(0, 3).toString("ascii") === "GIF";
      const sniffed = isJpeg
        ? "image/jpeg"
        : isPng
        ? "image/png"
        : isWebP
        ? "image/webp"
        : isGif
        ? "image/gif"
        : null;
      if (!sniffed || sniffed !== declared) {
        return jsonError(res, "File content does not match an allowed image format (jpeg/png/webp/gif).", 400);
      }

      const admin = verifyAdmin(req);
      const now = new Date();
      // Perf (task §7): optional ≤600px product-card thumbnail uploaded in the
      // SAME request — stored on the SAME asset doc so Media Manager metadata
      // (filename/uploader/purpose) stays single-sourced. Served via ?t=1.
      let thumbBytes: Buffer | null = null;
      let thumbMime: string | null = null;
      const thumbDataUrl = String(body.thumbDataUrl || "");
      if (thumbDataUrl) {
        const tm = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(thumbDataUrl);
        if (tm) {
          const tDeclared = tm[1] === "image/jpg" ? "image/jpeg" : tm[1];
          const tBuf = Buffer.from(tm[2], "base64");
          const tWebp = tBuf.subarray(0, 4).toString("ascii") === "RIFF" && tBuf.subarray(8, 12).toString("ascii") === "WEBP";
          const tJpeg = tBuf[0] === 0xff && tBuf[1] === 0xd8 && tBuf[2] === 0xff;
          const tPng = tBuf[0] === 0x89 && tBuf[1] === 0x50 && tBuf[2] === 0x4e && tBuf[3] === 0x47;
          const tSniffed = tWebp ? "image/webp" : tJpeg ? "image/jpeg" : tPng ? "image/png" : null;
          // Best-effort: an invalid/oversized thumbnail never fails the upload —
          // ?t=1 then falls back to the main bytes.
          if (tSniffed && tSniffed === tDeclared && tBuf.length >= 64 && tBuf.length <= 200 * 1024) {
            thumbBytes = tBuf;
            thumbMime = tSniffed;
          }
        }
      }
      const insertResult = await db.collection("media_assets").insertOne({
        filename,
        mime: sniffed,
        bytes,
        size: bytes.length,
        thumbBytes,
        thumbMime,
        thumbSize: thumbBytes ? thumbBytes.length : null,
        uploader: String(admin?.email || "admin"),
        purpose: String(body.purpose || "product").slice(0, 40),
        createdAt: now,
      });
      await writeAudit(db, {
        actor: admin,
        action: "media.upload",
        targetType: "media",
        targetId: insertResult.insertedId.toString(),
        detail: `Image "${filename}" uploaded (${sniffed}, ${(bytes.length / 1024).toFixed(0)} KB${thumbBytes ? `, thumb ${(thumbBytes.length / 1024).toFixed(0)} KB` : ""})`,
      });
      return jsonOk(res, {
        success: true,
        message: "Image uploaded successfully",
        url: `/api/admin/media?id=${insertResult.insertedId.toString()}`,
        thumbUrl: `/api/admin/media?id=${insertResult.insertedId.toString()}&t=1`,
        publicId: insertResult.insertedId.toString(),
        size: bytes.length,
        thumbSize: thumbBytes ? thumbBytes.length : null,
        mime: sniffed,
      }, 201);
    } catch (err: any) {
      console.error("POST /api/admin/media error:", err);
      return jsonError(res, err.message || "Failed to store image.", 500);
    }
  }

  // ============ GET /api/admin/app/version (Playbeat Admin Android app release) ============
  // Reads the live `app_release` doc (editable by super admin) with constant fallback.
  if (route === "app/version" && req.method === "GET") {
    const release = await getAppRelease();
    return jsonOk(res, {
      success: true,
      app: {
        name: "Playbeat Admin",
        platform: "Android",
        version: release.version,
        versionCode: release.versionCode,
        apkUrl: release.apkUrl,
        aabUrl: release.aabUrl || "",
        sizeBytes: release.sizeBytes,
        sha256: release.sha256,
        minSupportedVersion: release.minSupportedVersion,
        forceUpdate: Boolean(release.forceUpdate),
        buildDate: release.buildDate,
        updatedAt: (release as any).updatedAt || release.buildDate,
        minAndroid: release.minAndroid,
        targetAndroid: release.targetAndroid,
        changelog: release.releaseNotes,
      },
    });
  }

  // ============ PUT /api/admin/app/release (super admin: manage app release) ============
  // Editable fields: minSupportedVersion, forceUpdate, version, versionCode,
  // apkUrl, aabUrl, sizeBytes, sha256, buildDate, releaseNotes.
  if (route === "app/release" && (req.method === "PUT" || req.method === "POST")) {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const body = typeof req.body === "object" && req.body !== null ? req.body : {};
      if (body.minSupportedVersion !== undefined) {
        const v = String(body.minSupportedVersion).trim();
        if (!/^\d+\.\d+\.\d+$/.test(v)) {
          return jsonError(res, "minSupportedVersion must be semver (e.g. 1.0.0)", 400);
        }
      }
      if (body.version !== undefined && !/^\d+\.\d+\.\d+$/.test(String(body.version).trim())) {
        return jsonError(res, "version must be semver (e.g. 2.0.0)", 400);
      }
      const release = await setAppRelease(body);
      const admin = req.user as any;
      await db.collection("admin_activity").insertOne({
        type: "app_release_update",
        adminEmail: String(admin.email || "").toLowerCase(),
        adminName: admin.name || "",
        role: admin.role,
        detail: `Updated Android app release config (version ${release.version}, min ${release.minSupportedVersion}, forceUpdate ${release.forceUpdate ? "ON" : "OFF"})`,
        createdAt: new Date(),
      });
      return jsonOk(res, { success: true, release });
    } catch (err: any) {
      console.error("PUT /api/admin/app/release error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/app/storefront-config (super admin) ============
  // Full customer-app configuration for the Mobile Apps panel.
  if (route === "app/storefront-config" && req.method === "GET") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const { config, source } = await getMobileAppsConfig(true);
      const audit = await db
        .collection("mobile_apps_config_audit")
        .find({})
        .sort({ at: -1 })
        .limit(10)
        .toArray();
      const pushCount = await db.collection("push_tokens").countDocuments({ revoked: { $ne: true } });
      return jsonOk(res, {
        success: true,
        config,
        source,
        defaults: MOBILE_APPS_DEFAULTS,
        qrValue: resolveQrValue(config, PUBLIC_SITE_URL),
        pushTokens: pushCount,
        audit: audit.map((a) => ({ at: a.at, actor: a.actor, keys: a.keys })),
      });
    } catch (err: any) {
      console.error("GET /api/admin/app/storefront-config error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ PUT /api/admin/app/storefront-config (super admin) ============
  // Sanitized upsert of the customer-app config; storefront picks it up
  // within 30s — no redeploy needed.
  if (route === "app/storefront-config" && (req.method === "PUT" || req.method === "POST")) {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const body = typeof req.body === "object" && req.body !== null ? req.body : {};
      const patch = sanitizeMobileAppsPatch(body);
      if (Object.keys(patch).length === 0) {
        return jsonError(res, "No valid fields to update", 400);
      }
      const admin = req.user as any;
      const { config } = await saveMobileAppsConfig(patch, String(admin.email || "admin"));
      await db.collection("admin_activity").insertOne({
        type: "mobile_apps_config_update",
        adminEmail: String(admin.email || "").toLowerCase(),
        adminName: admin.name || "",
        role: admin.role,
        detail: `Updated customer mobile app config (android=${
          config.android.available ? "available" : "hidden"
        }, ios=${config.ios.available ? "available" : "hidden"})`,
        createdAt: new Date(),
      });
      return jsonOk(res, { success: true, config });
    } catch (err: any) {
      console.error("PUT /api/admin/app/storefront-config error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ===== POST /api/admin/app/storefront-config/reset (super admin) =====
  // Wipes the DB override document so the customer-app config falls back to
  // env vars → safe defaults (honest "pending deployment" state). Audit-logged.
  if (route === "app/storefront-config/reset" && req.method === "POST") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const admin = req.user as any;
      await db.collection("mobile_apps_config").deleteOne({ _id: "customer" as any });
      await db.collection("mobile_apps_config_audit").insertOne({
        at: new Date(),
        actor: String(admin.email || "admin"),
        keys: ["__reset_to_defaults__"],
        patch: {},
      });
      await db.collection("admin_activity").insertOne({
        type: "mobile_apps_config_reset",
        adminEmail: String(admin.email || "").toLowerCase(),
        adminName: admin.name || "",
        role: admin.role,
        detail: "Reset customer mobile app config to defaults (pending launch state)",
        createdAt: new Date(),
      });
      const { config, source } = await getMobileAppsConfig(true);
      return jsonOk(res, { success: true, reset: true, config, source });
    } catch (err: any) {
      console.error("POST /api/admin/app/storefront-config/reset error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/app/push/send (super admin) ============
  // Sends an Expo push notification to registered customer devices.
  // body: { title, body, data?, userId? } — userId omitted = broadcast.
  if (route === "app/push/send" && req.method === "POST") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const body = typeof req.body === "object" && req.body !== null ? req.body : {};
      const title = String(body.title || "").trim().slice(0, 80);
      const text = String(body.body || "").trim().slice(0, 200);
      if (!title || !text) return jsonError(res, "title and body are required", 400);
      const targetUserId = String(body.userId || "").trim();
      const filter: any = { revoked: { $ne: true } };
      if (targetUserId) filter.userId = targetUserId;
      const tokens = await db
        .collection("push_tokens")
        .find(filter)
        .sort({ lastSeenAt: -1 })
        .limit(2000)
        .toArray();
      if (tokens.length === 0) {
        return jsonError(res, "No registered push tokens yet — devices register on app login", 404);
      }
      // Expo push API — chunks of 100 messages max
      const messages = tokens.map((t) => ({
        to: t.token,
        title,
        body: text,
        sound: "default",
        data: typeof body.data === "object" && body.data ? body.data : {},
      }));
      let delivered = 0;
      let failed = 0;
      const badTokens: string[] = [];
      for (let i = 0; i < messages.length; i += 100) {
        const chunk = messages.slice(i, i + 100);
        const r = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(chunk),
        });
        const j: any = await r.json().catch(() => null);
        for (const ticket of j?.data || []) {
          if (ticket?.status === "ok") delivered++;
          else {
            failed++;
            if (ticket?.details?.error === "DeviceNotRegistered" && ticket?.id) badTokens.push(ticket.id);
          }
        }
      }
      // Auto-revoke dead tokens
      for (const t of badTokens) {
        await db.collection("push_tokens").updateOne({ token: t }, { $set: { revoked: true } });
      }
      const admin = req.user as any;
      await db.collection("admin_activity").insertOne({
        type: "mobile_push_sent",
        adminEmail: String(admin.email || "").toLowerCase(),
        adminName: admin.name || "",
        role: admin.role,
        detail: `Push "${title}" → ${delivered} delivered, ${failed} failed${targetUserId ? ` (user ${targetUserId})` : ""}`,
        createdAt: new Date(),
      });
      return jsonOk(res, { success: true, delivered, failed, revokedTokens: badTokens.length });
    } catch (err: any) {
      console.error("POST /api/admin/app/push/send error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/app/notifications (mobile notification feed) ============
  // Aggregated admin-relevant events: recent activity, pending orders,
  // new customers, security events. Powers the native notification center.
  if (route === "app/notifications" && req.method === "GET") {
    try {
      const activityCol = db.collection("admin_activity");
      const ordersCol = db.collection("orders");
      const usersCol = db.collection("users");
      const since = new Date(Date.now() - 72 * 60 * 60 * 1000);
      const [activity, pendingOrders, recentOrders, newUsers, devicesOnline] = await Promise.all([
        activityCol.find({ createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(20).toArray(),
        ordersCol.countDocuments({ status: "pending" }),
        ordersCol.find({ createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(10).toArray(),
        usersCol.countDocuments({ createdAt: { $gte: since }, role: { $exists: false } }),
        db
          .collection("admin_app_devices")
          .countDocuments({ lastSeenAt: { $gte: new Date(Date.now() - 5 * 60 * 1000) }, revoked: { $ne: true } }),
      ]);
      const items: any[] = [];
      for (const o of recentOrders) {
        const isPending = o.status === "pending";
        items.push({
          id: `order-${o._id}`, category: "order", title: isPending ? "New order received" : "Order updated",
          body: `${o.customerName || o.customerEmail || "Customer"} — ${o.totalAmount ?? ""} ${o.currency || "PKR"}`.trim(),
          deepLink: "orders", createdAt: o.createdAt, read: !isPending,
        });
      }
      for (const a of activity) {
        if (a.type === "login") continue;
        const security = a.type === "app_device_control" || a.type === "password_change";
        items.push({
          id: `act-${a._id}`, category: security ? "security" : "admin", title: security ? "Security event" : "Admin activity",
          body: a.detail || a.type, deepLink: security ? "mobileapp" : null,
          createdAt: a.createdAt, read: true,
        });
      }
      items.push({
        id: "users-72h", category: "user", title: `${newUsers} new customer${newUsers === 1 ? "" : "s"} in 72h`,
        body: "Customer registrations from the storefront", deepLink: "customers", createdAt: new Date(), read: true,
      });
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return jsonOk(res, {
        success: true,
        summary: { pendingOrders, newUsers, devicesOnline },
        notifications: items.slice(0, 30),
      });
    } catch (err: any) {
      console.error("GET /api/admin/app/notifications error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/app/heartbeat (Android app live status ping) ============
  // Called every 60s by the Playbeat Admin Android app while signed in.
  // Only super admin / staff tokens pass the global requireAdmin gate above.
  if (route === "app/heartbeat" && req.method === "POST") {
    try {
      const body = typeof req.body === "object" && req.body !== null ? req.body : {};
      const deviceId = String(body.deviceId || "").trim().slice(0, 80);
      if (!deviceId) return jsonError(res, "deviceId is required", 400);
      const admin = req.user as any;
      const devicesCol = db.collection("admin_app_devices");
      const existing = await devicesCol.findOne({ deviceId });
      if (existing?.revoked) {
        return jsonError(res, "This device has been revoked by a super administrator.", 403);
      }
      const now = new Date();
      await devicesCol.updateOne(
        { deviceId },
        {
          $set: {
            adminEmail: String(admin.email || "").toLowerCase(),
            adminName: admin.name || "",
            adminRole: admin.role === "staff" ? "staff" : "admin",
            deviceModel: String(body.deviceModel || "Unknown device").slice(0, 80),
            androidVersion: String(body.androidVersion || "").slice(0, 20),
            appVersion: String(body.appVersion || APP_RELEASE.version).slice(0, 20),
            lastSeenAt: now,
            lastIp:
              (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
              req.socket?.remoteAddress ||
              "",
          },
          $setOnInsert: { firstSeenAt: now, revoked: false },
        },
        { upsert: true }
      );
      const [onlineNow, pendingOrders, ordersToday, unreadMessages] = await Promise.all([
        devicesCol.countDocuments({
          lastSeenAt: { $gte: new Date(Date.now() - 5 * 60 * 1000) },
          revoked: { $ne: true },
        }),
        db.collection("orders").countDocuments({ status: "pending" }),
        db.collection("orders").countDocuments({
          createdAt: { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
        }),
        db
          .collection("contact_messages")
          .countDocuments({ status: { $in: ["new", "unread", null] }, resolved: { $ne: true } }),
      ]);
      return jsonOk(res, {
        success: true,
        serverTime: now.toISOString(),
        onlineNow,
        ops: { pendingOrders, ordersToday, unreadMessages },
      });
    } catch (err: any) {
      console.error("POST /api/admin/app/heartbeat error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/app/devices (live device list for the panel) ============
  if (route === "app/devices" && req.method === "GET") {
    try {
      const devicesCol = db.collection("admin_app_devices");
      const docs = await devicesCol
        .find({})
        .sort({ lastSeenAt: -1 })
        .limit(100)
        .toArray();
      const now = Date.now();
      const devices = docs.map((d: any) => ({
        deviceId: d.deviceId,
        adminEmail: d.adminEmail,
        adminName: d.adminName || "",
        adminRole: d.adminRole === "staff" ? "staff" : "admin",
        deviceModel: d.deviceModel || "Unknown device",
        androidVersion: d.androidVersion || "",
        appVersion: d.appVersion || "",
        firstSeenAt: d.firstSeenAt,
        lastSeenAt: d.lastSeenAt,
        revoked: Boolean(d.revoked),
        lastIp: d.lastIp || "",
        status: d.revoked
          ? "revoked"
          : now - new Date(d.lastSeenAt || 0).getTime() < 5 * 60 * 1000
            ? "online"
            : now - new Date(d.lastSeenAt || 0).getTime() < 30 * 60 * 1000
              ? "idle"
              : "offline",
      }));
      return jsonOk(res, {
        success: true,
        stats: {
          total: devices.length,
          onlineNow: devices.filter((d) => d.status === "online").length,
          revoked: devices.filter((d) => d.revoked).length,
        },
        devices,
      });
    } catch (err: any) {
      console.error("GET /api/admin/app/devices error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/app/devices/revoke (super admin device control) ============
  if (route === "app/devices/revoke" && req.method === "POST") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const body = typeof req.body === "object" && req.body !== null ? req.body : {};
      const deviceId = String(body.deviceId || "").trim().slice(0, 80);
      const revoked = Boolean(body.revoked);
      if (!deviceId) return jsonError(res, "deviceId is required", 400);
      const devicesCol = db.collection("admin_app_devices");
      const result = await devicesCol.updateOne({ deviceId }, { $set: { revoked } });
      if (result.matchedCount === 0) return jsonError(res, "Device not found", 404);
      const activityCol = db.collection("admin_activity");
      const admin = req.user as any;
      await activityCol.insertOne({
        type: "app_device_control",
        adminEmail: String(admin.email || "").toLowerCase(),
        adminName: admin.name || "",
        role: admin.role,
        detail: `${revoked ? "Revoked" : "Restored"} Android app device ${deviceId}`,
        createdAt: new Date(),
      });
      return jsonOk(res, { success: true, deviceId, revoked });
    } catch (err: any) {
      console.error("POST /api/admin/app/devices/revoke error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/campaigns (live marketing campaigns) ============
  if (route === "campaigns" && req.method === "GET") {
    try {
      const docs = await db
        .collection("marketing_campaigns")
        .find({})
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray();
      return jsonOk(res, { success: true, campaigns: docs });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/campaigns (create campaign draft) ============
  if (route === "campaigns" && req.method === "POST") {
    try {
      const { name, channel, headline, audience } = req.body || {};
      if (!name || !String(name).trim()) return jsonError(res, "Campaign name is required.", 400);
      const doc = {
        name: String(name).trim(),
        channel: channel || "Email",
        headline: headline ? String(headline).trim() : "",
        status: "Draft",
        audience: Number(audience) || 0,
        sent: 0,
        opened: 0,
        clicked: 0,
        revenue: 0,
        createdAt: new Date(),
        dispatchedAt: null,
        completedAt: null,
      };
      const r = await db.collection("marketing_campaigns").insertOne(doc);
      return jsonOk(res, { success: true, campaign: { ...doc, _id: r.insertedId } }, 201);
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ PUT /api/admin/campaigns/:id (status transitions) ============
  if (route.startsWith("campaigns/") && req.method === "PUT") {
    try {
      const id = route.slice("campaigns/".length);
      if (!ObjectId.isValid(id)) return jsonError(res, "Invalid campaign id.", 400);
      const { status } = req.body || {};
      if (!["Draft", "Active", "Completed"].includes(status)) {
        return jsonError(res, "Status must be Draft, Active or Completed.", 400);
      }
      const patch: any = { status, updatedAt: new Date() };
      if (status === "Active") patch.activatedAt = new Date();
      if (status === "Completed") patch.completedAt = new Date();
      const r = await db
        .collection("marketing_campaigns")
        .findOneAndUpdate({ _id: new ObjectId(id) }, { $set: patch }, { returnDocument: "after" });
      if (!r) return jsonError(res, "Campaign not found.", 404);
      return jsonOk(res, { success: true, campaign: r });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ DELETE /api/admin/campaigns/:id ============
  if (route.startsWith("campaigns/") && req.method === "DELETE") {
    try {
      const id = route.slice("campaigns/".length);
      if (!ObjectId.isValid(id)) return jsonError(res, "Invalid campaign id.", 400);
      const r = await db.collection("marketing_campaigns").deleteOne({ _id: new ObjectId(id) });
      if (r.deletedCount === 0) return jsonError(res, "Campaign not found.", 404);
      return jsonOk(res, { success: true, deleted: id });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/support-messages (live contact form inbox) ============
  if (route === "support-messages" && req.method === "GET") {
    try {
      const col = db.collection("contact_messages");
      const statusQ = (req.query.status as string) || "";
      const filter: any = {};
      if (statusQ && statusQ !== "all") filter.status = statusQ;
      const docs = await col
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray();
      const counts = {
        all: await col.countDocuments(),
        new: await col.countDocuments({ status: "new" }),
        pending: await col.countDocuments({ status: "pending" }),
        resolved: await col.countDocuments({ status: "resolved" }),
      };
      return jsonOk(res, { success: true, messages: docs, counts });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ PUT /api/admin/support-messages/:id (update ticket status) ============
  if (route.startsWith("support-messages/") && req.method === "PUT") {
    try {
      const id = route.slice("support-messages/".length);
      if (!ObjectId.isValid(id)) return jsonError(res, "Invalid message id.", 400);
      const { status } = req.body || {};
      if (!["new", "pending", "resolved"].includes(status)) {
        return jsonError(res, "Status must be new, pending or resolved.", 400);
      }
      const col = db.collection("contact_messages");
      const r = await col.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: { status, updatedAt: new Date() } },
        { returnDocument: "after" }
      );
      if (!r) return jsonError(res, "Message not found.", 404);
      return jsonOk(res, { success: true, message: r });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // =====================================================================
  // DOCUMENTS VAULT — secure admin file storage (PDF / Word / Excel /
  // PowerPoint / APK / ZIP / RAR / 7Z / TXT / CSV), GridFS-backed.
  // =====================================================================

  // ============ POST /api/admin/documents/chunk ============
  // One base64-encoded chunk of an in-progress upload. The client drives
  // sequencing; the server just stages bytes until finalize.
  if (route === "documents/chunk" && req.method === "POST") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const { sessionId, seq, data } = (req.body || {}) as any;
      if (typeof sessionId !== "string" || !/^[a-zA-Z0-9_-]{8,64}$/.test(sessionId)) {
        return jsonError(res, "Invalid upload session id.", 400);
      }
      const idx = Number(seq);
      if (!Number.isInteger(idx) || idx < 0 || idx > 2048) {
        return jsonError(res, "Invalid chunk index.", 400);
      }
      if (typeof data !== "string" || data.length === 0) {
        return jsonError(res, "Missing chunk payload.", 400);
      }
      const bytes = Buffer.from(data, "base64");
      if (bytes.length === 0) return jsonError(res, "Empty chunk payload.", 400);
      if (bytes.length > DOC_CHUNK_MAX) {
        return jsonError(res, "Chunk too large (max 3 MB of raw data per chunk).", 413);
      }
      const col = db.collection("admin_document_chunks");
      if (idx === 0) {
        // first chunk of a session → opportunistic housekeeping: expired
        // staging chunks (abandoned uploads) and the uniqueness index
        try {
          await col.deleteMany({ createdAt: { $lt: new Date(Date.now() - 24 * 3600 * 1000) } });
          await col.createIndex({ sessionId: 1, seq: 1 }, { unique: true });
        } catch { /* non-fatal */ }
      }
      await col.updateOne(
        { sessionId, seq: idx },
        {
          $set: { bytes, size: bytes.length, updatedAt: new Date() },
          $setOnInsert: { createdAt: new Date() },
        },
        { upsert: true }
      );
      return jsonOk(res, { success: true, received: bytes.length });
    } catch (err: any) {
      console.error("POST /api/admin/documents/chunk error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/documents/finalize ============
  // Assembles the staged chunks, validates size + real content type, stores
  // the bytes in GridFS and creates the vault metadata document.
  if (route === "documents/finalize" && req.method === "POST") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const { sessionId, name, size, mime } = (req.body || {}) as any;
      if (typeof sessionId !== "string" || !/^[a-zA-Z0-9_-]{8,64}$/.test(sessionId)) {
        return jsonError(res, "Invalid upload session id.", 400);
      }
      // optional destination folder — must exist before we assemble bytes
      const rawFolderId = (req.body || {}).folderId;
      let destFolder: { id: ObjectId; name: string } | null = null;
      if (rawFolderId !== null && rawFolderId !== undefined && rawFolderId !== "") {
        if (typeof rawFolderId !== "string" || !ObjectId.isValid(rawFolderId)) {
          return jsonError(res, "Invalid target folder id.", 400);
        }
        const folder = await db.collection("admin_document_folders").findOne({ _id: new ObjectId(rawFolderId) });
        if (!folder) return jsonError(res, "Target folder not found.", 404);
        destFolder = { id: folder._id, name: folder.name };
      }
      // sanitize the filename — basename only, no control characters
      const rawName = String(name || "")
        .replace(/[\\/]+/g, "_")
        .replace(/[\x00-\x1f\x7f]/g, "")
        .trim();
      const dot = rawName.lastIndexOf(".");
      const ext = dot >= 0 ? rawName.slice(dot + 1).toLowerCase() : "";
      const allowed = DOC_ALLOWED_EXT[ext];
      if (!rawName || !allowed) {
        return jsonError(
          res,
          "Unsupported file type. Allowed: pdf, doc, docx, xls, xlsx, ppt, pptx, apk, zip, rar, 7z, txt, csv.",
          400
        );
      }
      const safeName = rawName.slice(0, 120);
      const chunksCol = db.collection("admin_document_chunks");
      const parts = await chunksCol.find({ sessionId }).sort({ seq: 1 }).toArray();
      if (parts.length === 0) {
        return jsonError(res, "Upload session not found — please restart the upload.", 404);
      }
      const bytes = Buffer.concat(parts.map((p: any) => binaryToBuffer(p.bytes)));
      const declared = Number(size);
      if (Number.isFinite(declared) && declared > 0 && bytes.length !== declared) {
        await chunksCol.deleteMany({ sessionId });
        return jsonError(res, "Uploaded size does not match the selected file — upload aborted.", 400);
      }
      if (bytes.length > DOC_MAX_BYTES) {
        await chunksCol.deleteMany({ sessionId });
        return jsonError(res, "File exceeds the 50 MB vault limit.", 413);
      }
      // magic-byte sniffing — never trust the client-declared extension/mime
      if (!sniffDocument(ext, bytes)) {
        await chunksCol.deleteMany({ sessionId });
        return jsonError(res, `File content does not match its .${ext} type.`, 400);
      }
      const bucket = new GridFSBucket(db, { bucketName: "admin_documents" });
      const uploaderEmail = String(admin.email || ADMIN_EMAIL).toLowerCase();
      const now = new Date();
      const fileId = await new Promise<ObjectId>((resolve, reject) => {
        const ws = bucket.openUploadStream(safeName, {
          metadata: { uploadedBy: uploaderEmail, contentType: allowed.mime },
        });
        ws.on("error", reject);
        ws.on("finish", () => resolve(ws.id as ObjectId));
        ws.end(bytes);
      });
      const meta = {
        name: safeName,
        ext,
        group: allowed.group,
        mime: typeof mime === "string" && mime ? mime : allowed.mime,
        size: bytes.length,
        fileId,
        folderId: destFolder ? destFolder.id : null,
        folderName: destFolder ? destFolder.name : null,
        uploadedBy: { email: uploaderEmail, name: String(admin.name || "Administrator") },
        uploadedAt: now,
        downloads: 0,
      };
      const ins = await db.collection("admin_documents").insertOne(meta as any);
      await chunksCol.deleteMany({ sessionId });
      await db.collection("admin_activity").insertOne({
        adminEmail: uploaderEmail,
        type: "document_upload",
        detail: destFolder ? `Uploaded ${safeName} to folder ${destFolder.name}` : `Uploaded document: ${safeName}`,
        meta: { size: bytes.length, ext, folderId: destFolder ? String(destFolder.id) : null },
        createdAt: now,
      });
      return jsonOk(res, {
        success: true,
        message: destFolder ? `File uploaded to the vault (${destFolder.name}).` : "File uploaded to the vault.",
        document: {
          id: ins.insertedId.toString(),
          name: meta.name,
          ext: meta.ext,
          group: meta.group,
          mime: meta.mime,
          size: meta.size,
          folderId: meta.folderId ? String(meta.folderId) : null,
          folderName: meta.folderName,
          uploadedBy: meta.uploadedBy,
          uploadedAt: now.toISOString(),
          downloads: 0,
        },
      });
    } catch (err: any) {
      console.error("POST /api/admin/documents/finalize error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/documents/folders (create folder) ============
  if (route === "documents/folders" && req.method === "POST") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const rawName = String((req.body || {}).name || "")
        .replace(/[\\/]+/g, " ")
        .replace(/[\x00-\x1f\x7f]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!rawName) return jsonError(res, "Folder name is required.", 400);
      if (rawName.length > 60) return jsonError(res, "Folder name is too long (max 60 characters).", 400);
      const foldersCol = db.collection("admin_document_folders");
      const dup = await foldersCol.findOne({
        name: { $regex: `^${escapeRegExp(rawName)}$`, $options: "i" },
      });
      if (dup) return jsonError(res, `A folder named "${dup.name}" already exists.`, 409);
      const now = new Date();
      const ins = await foldersCol.insertOne({
        name: rawName,
        createdBy: { email: String(admin.email || ADMIN_EMAIL).toLowerCase(), name: String(admin.name || "Administrator") },
        createdAt: now,
      });
      await db.collection("admin_activity").insertOne({
        adminEmail: String(admin.email || ADMIN_EMAIL).toLowerCase(),
        type: "folder_create",
        detail: `Created vault folder: ${rawName}`,
        meta: { folderId: ins.insertedId.toString() },
        createdAt: now,
      });
      return jsonOk(
        res,
        {
          success: true,
          message: "Folder created.",
          folder: {
            id: ins.insertedId.toString(),
            name: rawName,
            createdBy: { email: String(admin.email || ADMIN_EMAIL).toLowerCase(), name: String(admin.name || "Administrator") },
            createdAt: now.toISOString(),
            fileCount: 0,
            totalBytes: 0,
          },
        },
        201
      );
    } catch (err: any) {
      console.error("POST /api/admin/documents/folders error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/documents/folders (list + per-folder stats) ============
  if (route === "documents/folders" && req.method === "GET") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const [folders, agg] = await Promise.all([
        db.collection("admin_document_folders").find({}).sort({ createdAt: 1 }).toArray(),
        db
          .collection("admin_documents")
          .aggregate([
            { $match: { folderId: { $ne: null } } },
            { $group: { _id: "$folderId", count: { $sum: 1 }, bytes: { $sum: "$size" } } },
          ])
          .toArray(),
      ]);
      const statsByFolder = new Map<string, { count: number; bytes: number }>();
      for (const row of agg) {
        if (row._id) statsByFolder.set(String(row._id), { count: row.count, bytes: row.bytes });
      }
      return jsonOk(res, {
        success: true,
        folders: folders.map((f: any) => ({
          id: f._id.toString(),
          name: f.name,
          createdBy: f.createdBy,
          createdAt: f.createdAt,
          fileCount: statsByFolder.get(f._id.toString())?.count || 0,
          totalBytes: statsByFolder.get(f._id.toString())?.bytes || 0,
        })),
      });
    } catch (err: any) {
      console.error("GET /api/admin/documents/folders error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ PATCH /api/admin/documents/folders/:id (rename) ============
  if (route.startsWith("documents/folders/") && req.method === "PATCH") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const id = route.slice("documents/folders/".length);
      if (!ObjectId.isValid(id)) return jsonError(res, "Invalid folder id.", 400);
      const rawName = String((req.body || {}).name || "")
        .replace(/[\\/]+/g, " ")
        .replace(/[\x00-\x1f\x7f]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!rawName) return jsonError(res, "Folder name is required.", 400);
      if (rawName.length > 60) return jsonError(res, "Folder name is too long (max 60 characters).", 400);
      const foldersCol = db.collection("admin_document_folders");
      const folder = await foldersCol.findOne({ _id: new ObjectId(id) });
      if (!folder) return jsonError(res, "Folder not found.", 404);
      const dup = await foldersCol.findOne({
        _id: { $ne: folder._id },
        name: { $regex: `^${escapeRegExp(rawName)}$`, $options: "i" },
      });
      if (dup) return jsonError(res, `A folder named "${dup.name}" already exists.`, 409);
      await foldersCol.updateOne({ _id: folder._id }, { $set: { name: rawName } });
      // keep the denormalized copy on the files in sync
      await db.collection("admin_documents").updateMany({ folderId: folder._id }, { $set: { folderName: rawName } });
      await db.collection("admin_activity").insertOne({
        adminEmail: String(admin.email || ADMIN_EMAIL).toLowerCase(),
        type: "folder_rename",
        detail: `Renamed vault folder: ${folder.name} → ${rawName}`,
        meta: { folderId: id },
        createdAt: new Date(),
      });
      return jsonOk(res, { success: true, message: "Folder renamed.", folder: { id, name: rawName } });
    } catch (err: any) {
      console.error("PATCH /api/admin/documents/folders/:id error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ DELETE /api/admin/documents/folders/:id ============
  // Empty folders delete outright. Non-empty folders return 400 unless the
  // caller opts into { moveFilesToRoot: true }, which pulls every file back
  // to "All Files" — files are never destroyed by a folder delete.
  if (route.startsWith("documents/folders/") && req.method === "DELETE") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const id = route.slice("documents/folders/".length);
      if (!ObjectId.isValid(id)) return jsonError(res, "Invalid folder id.", 400);
      const foldersCol = db.collection("admin_document_folders");
      const folder = await foldersCol.findOne({ _id: new ObjectId(id) });
      if (!folder) return jsonError(res, "Folder not found.", 404);
      const docsCol = db.collection("admin_documents");
      const fileCount = await docsCol.countDocuments({ folderId: folder._id });
      if (fileCount > 0 && !(req.body || {}).moveFilesToRoot) {
        return jsonError(
          res,
          `"${folder.name}" still contains ${fileCount} file${fileCount === 1 ? "" : "s"}. Move or delete them first, or choose to move them back to All Files.`,
          400
        );
      }
      if (fileCount > 0) {
        await docsCol.updateMany(
          { folderId: folder._id },
          { $set: { folderId: null, folderName: null } }
        );
      }
      await foldersCol.deleteOne({ _id: folder._id });
      await db.collection("admin_activity").insertOne({
        adminEmail: String(admin.email || ADMIN_EMAIL).toLowerCase(),
        type: "folder_delete",
        detail: `Deleted vault folder: ${folder.name}`,
        meta: { folderId: id, filesMovedToRoot: fileCount },
        createdAt: new Date(),
      });
      return jsonOk(res, {
        success: true,
        message:
          fileCount > 0
            ? `Folder deleted — ${fileCount} file${fileCount === 1 ? "" : "s"} moved back to All Files.`
            : "Folder deleted.",
      });
    } catch (err: any) {
      console.error("DELETE /api/admin/documents/folders/:id error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/documents/:id/move (move between folders) ============
  if (route.startsWith("documents/") && route.endsWith("/move") && req.method === "POST") {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const id = route.slice("documents/".length, -"/move".length);
      if (!ObjectId.isValid(id)) return jsonError(res, "Invalid document id.", 400);
      const doc = await db.collection("admin_documents").findOne({ _id: new ObjectId(id) });
      if (!doc) return jsonError(res, "Document not found.", 404);
      const rawFolderId = (req.body || {}).folderId;
      let folderId: ObjectId | null = null;
      let folderName: string | null = null;
      if (rawFolderId !== null && rawFolderId !== undefined && rawFolderId !== "" && rawFolderId !== "root") {
        if (typeof rawFolderId !== "string" || !ObjectId.isValid(rawFolderId)) {
          return jsonError(res, "Invalid target folder id.", 400);
        }
        const folder = await db.collection("admin_document_folders").findOne({ _id: new ObjectId(rawFolderId) });
        if (!folder) return jsonError(res, "Target folder not found.", 404);
        if (doc.folderId && String(doc.folderId) === String(folder._id)) {
          return jsonOk(res, { success: true, message: "File is already in that folder.", folder: { id: rawFolderId, name: folder.name } });
        }
        folderId = folder._id;
        folderName = folder.name;
      }
      if (doc.folderId && folderId && String(doc.folderId) === String(folderId)) {
        return jsonOk(res, { success: true, message: "File is already in that folder.", folder: { id: String(folderId), name: folderName } });
      }
      await db
        .collection("admin_documents")
        .updateOne({ _id: doc._id }, { $set: { folderId, folderName } });
      const label = folderName ? folderName : "All Files";
      await db.collection("admin_activity").insertOne({
        adminEmail: String(admin.email || ADMIN_EMAIL).toLowerCase(),
        type: "document_move",
        detail: `Moved ${doc.name} to ${label}`,
        meta: { documentId: id, folderId: folderId ? String(folderId) : null },
        createdAt: new Date(),
      });
      return jsonOk(res, { success: true, message: `Moved to ${label}.`, folder: { id: folderId ? String(folderId) : null, name: folderName } });
    } catch (err: any) {
      console.error("POST /api/admin/documents/:id/move error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/documents (list + storage stats) ============
  if (route === "documents" && req.method === "GET") {
    try {
      const urlQ = new URL(req.url || "", "http://localhost").searchParams;
      const q = String(urlQ.get("q") || "").trim();
      const type = String(urlQ.get("type") || "").trim().toLowerCase();
      const folder = String(urlQ.get("folder") || "").trim();
      const filter: any = {};
      if (q) filter.name = { $regex: escapeRegExp(q), $options: "i" };
      if (type && type !== "all") filter.group = type;
      // folder scoping: "root" = files not in any folder, else the ObjectId.
      // When the param is absent (search / type filter) results span the
      // whole vault so nothing can hide inside a folder.
      if (folder === "root") {
        filter.$or = [{ folderId: null }, { folderId: { $exists: false } }];
      } else if (folder && ObjectId.isValid(folder)) {
        filter.folderId = new ObjectId(folder);
      }
      const col = db.collection("admin_documents");
      const [docs, agg] = await Promise.all([
        col.find(filter).sort({ uploadedAt: -1 }).limit(300).toArray(),
        col
          .aggregate([{ $group: { _id: "$group", count: { $sum: 1 }, bytes: { $sum: "$size" } } }])
          .toArray(),
      ]);
      const byGroup: Record<string, { count: number; bytes: number }> = {};
      let totalBytes = 0;
      let totalCount = 0;
      for (const row of agg) {
        byGroup[String(row._id)] = { count: row.count, bytes: row.bytes };
        totalBytes += row.bytes;
        totalCount += row.count;
      }
      return jsonOk(res, {
        success: true,
        documents: docs.map((d: any) => ({
          id: d._id.toString(),
          name: d.name,
          ext: d.ext,
          group: d.group,
          mime: d.mime,
          size: d.size,
          folderId: d.folderId ? String(d.folderId) : null,
          folderName: d.folderName || null,
          uploadedBy: d.uploadedBy,
          uploadedAt: d.uploadedAt,
          downloads: d.downloads || 0,
        })),
        stats: { count: totalCount, totalBytes, byGroup },
      });
    } catch (err: any) {
      console.error("GET /api/admin/documents error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ GET /api/admin/documents/:id/download ============
  if (route.startsWith("documents/") && route.endsWith("/download") && req.method === "GET") {
    try {
      const id = route.slice("documents/".length, -"/download".length);
      if (!ObjectId.isValid(id)) return jsonError(res, "Invalid document id.", 400);
      const meta = await db.collection("admin_documents").findOne({ _id: new ObjectId(id) });
      if (!meta) return jsonError(res, "Document not found.", 404);
      const bucket = new GridFSBucket(db, { bucketName: "admin_documents" });
      const bytes = await new Promise<Buffer>((resolve, reject) => {
        const parts: Buffer[] = [];
        const ds = bucket.openDownloadStream(meta.fileId);
        ds.on("data", (c: any) => parts.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        ds.on("end", () => resolve(Buffer.concat(parts)));
        ds.on("error", reject);
      });
      await db
        .collection("admin_documents")
        .updateOne({ _id: meta._id }, { $inc: { downloads: 1 }, $set: { lastDownloadAt: new Date() } });
      const asciiName = String(meta.name || "document").replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
      const utf8Name = encodeURIComponent(String(meta.name || "document"));
      res.writeHead(200, {
        "Content-Type": String(meta.mime || "application/octet-stream"),
        "Content-Length": String(bytes.length),
        "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(bytes);
      return;
    } catch (err: any) {
      console.error("GET /api/admin/documents/:id/download error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ============ DELETE /api/admin/documents/:id ============
  if (route.startsWith("documents/") && req.method === "DELETE" && !route.endsWith("/download")) {
    try {
      const admin = verifyAdmin(req);
      if (!admin) return jsonError(res, "Admin authentication required", 401);
      const id = route.slice("documents/".length);
      if (!ObjectId.isValid(id)) return jsonError(res, "Invalid document id.", 400);
      const meta = await db.collection("admin_documents").findOne({ _id: new ObjectId(id) });
      if (!meta) return jsonError(res, "Document not found.", 404);
      // manager authority or the original uploader may delete
      const isMgr = hasAuthority(admin, "manager");
      const isOwner =
        String(meta.uploadedBy?.email || "") === String(admin.email || "").toLowerCase();
      if (!isMgr && !isOwner) {
        return jsonError(res, "Only managers (or the uploader) can delete vault files.", 403);
      }
      const bucket = new GridFSBucket(db, { bucketName: "admin_documents" });
      try {
        await bucket.delete(meta.fileId);
      } catch { /* GridFS file already gone — metadata cleanup still applies */ }
      await db.collection("admin_documents").deleteOne({ _id: meta._id });
      await db.collection("admin_activity").insertOne({
        adminEmail: String(admin.email || ADMIN_EMAIL).toLowerCase(),
        type: "document_delete",
        detail: `Deleted document: ${meta.name}`,
        meta: { size: meta.size, ext: meta.ext },
        createdAt: new Date(),
      });
      return jsonOk(res, { success: true, message: "Document deleted from the vault." });
    } catch (err: any) {
      console.error("DELETE /api/admin/documents/:id error:", err);
      return jsonError(res, err.message, 500);
    }
  }

  // ===========================================================================
  // WHATSAPP CLOUD API — configuration, status, templates and sending.
  // Guard: admin gate (global) for read/send; config save is super-admin only
  // because the access token is a credential. Token is never returned
  // unmasked — the panel shows a masked preview only.
  // ===========================================================================

  // ============ GET /api/admin/whatsapp-config ============
  if (route === "whatsapp-config" && req.method === "GET") {
    try {
      const { config, source } = await getWhatsAppConfig();
      const db = await getDb();
      const audits = await db
        .collection("whatsapp_config_audit")
        .find({})
        .sort({ at: -1 })
        .limit(5)
        .toArray();
      const recent = await db
        .collection("whatsapp_messages")
        .find({})
        .sort({ at: -1 })
        .limit(12)
        .toArray();
      const notifications = await getNotifications(db);
      return jsonOk(res, {
        success: true,
        config: {
          phoneNumberId: config.phoneNumberId,
          wabaId: config.wabaId,
          graphVersion: config.graphVersion,
          hasToken: Boolean(config.accessToken),
          tokenPreview: maskToken(config.accessToken),
        },
        source,
        notifications,
        audits: audits.map((a: any) => ({ at: a.at, actor: a.actor, keys: a.keys })),
        recent: recent.map((m: any) => ({
          at: m.at,
          to: m.to,
          kind: m.kind,
          templateName: m.templateName || null,
          trigger: m.trigger || null,
          orderNumber: m.orderNumber || null,
          ok: m.ok,
          error: m.error || null,
          wamid: m.wamid || null,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not load WhatsApp configuration.", 500);
    }
  }

  // ============ POST /api/admin/whatsapp-config (super admin) ============
  // Body: { phoneNumberId?, wabaId?, accessToken?, graphVersion? }
  // Empty string clears a field; omitted keys stay unchanged.
  if (route === "whatsapp-config" && req.method === "POST") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const actor = String((req as any).admin?.email || (req as any).user?.email || "admin");
      const patch = sanitizeWhatsAppPatch(req.body || {});
      if (Object.keys(patch).length === 0) {
        return jsonError(res, "Nothing to update — provide at least one WhatsApp field.", 400);
      }
      const { config, source } = await saveWhatsAppConfig(patch, actor);
      return jsonOk(res, {
        success: true,
        message: "WhatsApp configuration saved.",
        config: {
          phoneNumberId: config.phoneNumberId,
          wabaId: config.wabaId,
          graphVersion: config.graphVersion,
          hasToken: Boolean(config.accessToken),
          tokenPreview: maskToken(config.accessToken),
        },
        source,
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not save the WhatsApp configuration.", 400);
    }
  }

  // ============ POST /api/admin/whatsapp-notify-test (super admin) ============
  // Dry-run an order notification against a sample order (or a real one by
  // orderNumber) WITHOUT enabling the event. Uses force=true so the event
  // toggle does not need to be on yet. Body: { trigger, to?, orderNumber? }
  if (route === "whatsapp-notify-test" && req.method === "POST") {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const trigger = String(req.body?.trigger || "");
      if (!WHATSAPP_EVENT_KEYS.includes(trigger as WhatsAppEventKey)) {
        return jsonError(res, `trigger must be one of: ${WHATSAPP_EVENT_KEYS.join(", ")}`, 400);
      }
      const db = await getDb();
      let order: any = null;
      const orderNumber = String(req.body?.orderNumber || "").trim();
      if (orderNumber) {
        order = await db.collection("orders").findOne({ orderNumber });
        if (!order) return jsonError(res, `Order ${orderNumber} not found.`, 404);
      } else {
        order = {
          orderNumber: "PB-000000-TEST",
          customerName: "Test Customer",
          customerEmail: "test@playbeat.digital",
          customerPhone: "",
          items: [
            { name: "Netflix Premium 1 Month", quantity: 1, price: 1250 },
            { name: "Spotify Premium", quantity: 2, price: 600 },
          ],
          totalAmount: 2450,
          currency: "PKR",
          status: "processing",
          paymentStatus: "paid",
          paymentMethod: "Rapid Gateway",
          createdAt: new Date(),
        };
      }
      const result = await sendOrderNotification(trigger as WhatsAppEventKey, db, order, {
        force: true,
        overrideTo: String(req.body?.to || "").trim() || undefined,
      });
      if (result.skipped) {
        return jsonError(res, `Notification skipped: ${result.skipped}.`, 409);
      }
      if (result.sent && !result.ok) {
        return jsonError(res, result.error || "WhatsApp send failed.", 502);
      }
      return jsonOk(res, { success: true, result });
    } catch (err: any) {
      return jsonError(res, err.message || "Notification test failed.", 500);
    }
  }

  // ============ GET /api/admin/whatsapp-status ============
  // Live check against the Graph API — phone number identity + quality rating.
  if (route === "whatsapp-status" && req.method === "GET") {
    try {
      const { config } = await getWhatsAppConfig(true);
      if (!config.phoneNumberId || !config.accessToken) {
        return jsonError(res, "WhatsApp is not configured — save Phone Number ID and access token first.", 400);
      }
      const url = `https://graph.facebook.com/${config.graphVersion || "v25.0"}/${config.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,code_verification_status`;
      const apiRes = await fetch(url, { headers: { Authorization: `Bearer ${config.accessToken}` } });
      const body = await apiRes.json().catch(() => null);
      if (!apiRes.ok) {
        const msg = body?.error?.error_data?.details || body?.error?.message || `Graph API HTTP ${apiRes.status}`;
        return jsonError(res, msg, 502);
      }
      return jsonOk(res, { success: true, status: body });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not reach the Graph API.", 502);
    }
  }

  // ============ GET /api/admin/whatsapp-templates ============
  if (route === "whatsapp-templates" && req.method === "GET") {
    try {
      const { config } = await getWhatsAppConfig(true);
      if (!config.wabaId || !config.accessToken) {
        return jsonError(res, "WhatsApp is not configured — save WABA ID and access token first.", 400);
      }
      const url = `https://graph.facebook.com/${config.graphVersion || "v25.0"}/${config.wabaId}/message_templates?limit=50`;
      const apiRes = await fetch(url, { headers: { Authorization: `Bearer ${config.accessToken}` } });
      const body = await apiRes.json().catch(() => null);
      if (!apiRes.ok) {
        const msg = body?.error?.message || `Graph API HTTP ${apiRes.status}`;
        return jsonError(res, msg, 502);
      }
      const templates = (body?.data || []).map((t: any) => ({
        name: t.name,
        status: t.status,
        category: t.category,
        language: t.language,
        components: (t.components || []).map((c: any) => ({
          type: c.type,
          text: c.text || null,
          example: c.example || null,
        })),
      }));
      return jsonOk(res, { success: true, templates });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not load templates.", 502);
    }
  }

  // ============ POST /api/admin/whatsapp-send ============
  // Body: { to, kind: "text" | "template", text?, templateName?, languageCode?, params?: string[] }
  // Every send is logged to the whatsapp_messages collection for the panel feed.
  if (route === "whatsapp-send" && req.method === "POST") {
    try {
      const { config } = await getWhatsAppConfig(true);
      if (!config.phoneNumberId || !config.accessToken) {
        return jsonError(res, "WhatsApp is not configured — save Phone Number ID and access token first.", 400);
      }
      const body = req.body || {};
      const to = normalizeRecipient(String(body.to || ""));
      if (!to || to.length < 8) return jsonError(res, "Provide a valid recipient phone number.", 400);

      const kind = body.kind === "template" ? "template" : "text";
      let payload: Record<string, any>;
      if (kind === "text") {
        const text = String(body.text || "").trim();
        if (!text) return jsonError(res, "Provide a message body for text sends.", 400);
        payload = { messaging_product: "whatsapp", to, type: "text", text: { body: text } };
      } else {
        const templateName = String(body.templateName || "").trim();
        if (!templateName) return jsonError(res, "Provide a template name for template sends.", 400);
        const params = Array.isArray(body.params) ? body.params.map((p: any) => String(p)) : [];
        const languageCode = String(body.languageCode || "en_US").trim();
        const component: any = { type: "body", parameters: params.map((text) => ({ type: "text", text })) };
        payload = {
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: { name: templateName, language: { code: languageCode }, components: [component] },
        };
      }

      const result = await sendWhatsAppMessage(config, payload);
      const wamid = result.body?.messages?.[0]?.id || null;
      const errDetail = result.ok ? null : (result.body?.error?.error_data?.details || result.body?.error?.message || `HTTP ${result.status}`);
      // log (best effort)
      try {
        const db = await getDb();
        await db.collection("whatsapp_messages").insertOne({
          at: new Date(),
          to,
          kind,
          templateName: kind === "template" ? String(body.templateName) : null,
          ok: result.ok,
          wamid,
          error: errDetail,
          actor: String((req as any).admin?.email || "admin"),
        });
      } catch { /* logging must never block */ }
      if (!result.ok) return jsonError(res, errDetail || "WhatsApp send failed.", 502);
      return jsonOk(res, { success: true, messageId: wamid, response: result.body });
    } catch (err: any) {
      return jsonError(res, err.message || "WhatsApp send failed.", 502);
    }
  }

  // ===========================================================================
  // PAYMENT GATEWAY (Rapid) — configuration, testing and diagnostics.
  // Guard: super admin OR Administrator-authority staff OR IT authority.
  // IT accounts reach this block through the central IT-scope guard above;
  // every route here re-checks with requireGatewayTech (defense in depth).
  // ===========================================================================

  // ============ GET /api/admin/tracking-config ============
  // Google business tracking (GA4 / GTM / AdSense / Ads) status + public IDs
  // + storefront heartbeat. These IDs are public — safe to return in full.
  if (route === "tracking-config" && req.method === "GET") {
    try {
      const { config, source } = await getTrackingConfig();
      const heartbeat = await db.collection("tracking_heartbeat").findOne({ key: "storefront" });
      const audits = await db
        .collection("tracking_config_audit")
        .find({})
        .sort({ at: -1 })
        .limit(10)
        .toArray();
      return jsonOk(res, {
        success: true,
        config: {
          ga4MeasurementId: config.ga4MeasurementId,
          gtmContainerId: config.gtmContainerId,
          adsenseClientId: config.adsenseClientId,
          googleAdsConversionId: config.googleAdsConversionId,
          googleAdsPurchaseLabel: config.googleAdsPurchaseLabel,
          adsEnabled: config.adsEnabled,
        },
        source,
        heartbeat: heartbeat
          ? {
              lastAt: heartbeat.lastAt,
              ga4Loaded: Boolean(heartbeat.ga4Loaded),
              gtmLoaded: Boolean(heartbeat.gtmLoaded),
              adsenseLoaded: Boolean(heartbeat.adsenseLoaded),
              userAgent: String(heartbeat.userAgent || "").slice(0, 120),
            }
          : null,
        audits: audits.map((a: any) => ({ at: a.at, actor: a.actor, keys: a.keys })),
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not load tracking configuration.", 500);
    }
  }

  // ============ POST /api/admin/tracking-config ============
  // Body: { ga4MeasurementId?, gtmContainerId?, adsenseClientId?,
  //         googleAdsConversionId?, googleAdsPurchaseLabel?, adsEnabled? }
  // Empty string clears a value; omitted keys are left unchanged. IDs are
  // format-validated server-side. Secrets are NOT accepted here.
  if (route === "tracking-config" && req.method === "POST") {
    try {
      const body = req.body || {};
      if (typeof body.secretKey === "string" || typeof body.clientSecret === "string") {
        return jsonError(res, "Secrets are not accepted in tracking configuration.", 400);
      }
      const actor = String((req as any).admin?.email || (req as any).user?.email || "admin");
      const patch = sanitizeTrackingPatch(body);
      if (Object.keys(patch).length === 0) {
        return jsonError(res, "Nothing to update — provide at least one tracking field.", 400);
      }
      const { config, source } = await saveTrackingConfig(patch, actor);
      return jsonOk(res, {
        success: true,
        message: "Tracking configuration saved.",
        config,
        source,
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not save the tracking configuration.", 400);
    }
  }

  // ============ GET /api/admin/oauth-config ============
  // Social sign-in provider status — SECRETS ARE MASKED, never returned raw.
  if (route === "oauth-config" && req.method === "GET") {
    try {
      const status = await getOAuthStatus();
      const audits = await db
        .collection("oauth_config_audit")
        .find({})
        .sort({ at: -1 })
        .limit(10)
        .toArray();
      return jsonOk(res, {
        success: true,
        providers: status,
        redirectUris: {
          google: `${PUBLIC_SITE_URL.replace(/\/$/, "")}/api/auth/oauth/google/callback`,
          facebook: `${PUBLIC_SITE_URL.replace(/\/$/, "")}/api/auth/oauth/facebook/callback`,
          instagram: `${PUBLIC_SITE_URL.replace(/\/$/, "")}/api/auth/oauth/instagram/callback`,
        },
        audits: audits.map((a: any) => ({ at: a.at, actor: a.actor, providers: a.providers })),
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not load OAuth configuration.", 500);
    }
  }

  // ============ POST /api/admin/oauth-config ============
  // Body: { google?: { clientId, clientSecret, apiKey? }, facebook?: {...},
  //         instagram?: {...} } — empty object clears that provider.
  // Takes effect immediately (30s cache), NO redeploy needed.
  if (route === "oauth-config" && req.method === "POST") {
    try {
      const actor = String((req as any).admin?.email || (req as any).user?.email || "admin");
      const patch = sanitizeOAuthPatch(req.body || {});
      await saveOAuthOverrides(patch, actor);
      const status = await getOAuthStatus();
      return jsonOk(res, {
        success: true,
        message: "OAuth configuration saved — live without redeploy.",
        providers: status,
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not save the OAuth configuration.", 400);
    }
  }

  // ============ GET /api/admin/meta-capi-status ============
  // Conversions API runtime status — masked token info + recent delivery log.
  if (route === "meta-capi-status" && req.method === "GET") {
    try {
      const status = await getMetaCapiStatus();
      const log = await db
        .collection("meta_capi_log")
        .find({})
        .sort({ at: -1 })
        .limit(10)
        .toArray();
      return jsonOk(res, {
        success: true,
        capi: status,
        deliveries: log.map((l: any) => ({
          at: l.at,
          event: l.event,
          eventId: l.eventId,
          source: l.source,
          ok: l.ok,
          status: l.status,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not load Meta CAPI status.", 500);
    }
  }

  // ============ GET /api/admin/gateway-config ============
  if (route === "gateway-config" && req.method === "GET") {
    if (!requireGatewayTech(req, res)) return;
    try {
      const status = await describeGatewayStatus();
      return jsonOk(res, { success: true, ...status });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/gateway-config ============
  // Body: { secretKey?, webhookSalt?, webhookSaltPrev?, apiBase?, methods?, clear?: string[] }
  // Secrets are write-only: stored AES-256-GCM encrypted, returned masked.
  if (route === "gateway-config" && req.method === "POST") {
    if (!requireGatewayTech(req, res)) return;
    try {
      const body = req.body || {};
      const actor = String((req as any).admin?.email || (req as any).user?.email || "admin");
      await saveRapidConfig(
        {
          secretKey: typeof body.secretKey === "string" ? body.secretKey : undefined,
          webhookSalt: typeof body.webhookSalt === "string" ? body.webhookSalt : undefined,
          webhookSaltPrev: typeof body.webhookSaltPrev === "string" ? body.webhookSaltPrev : undefined,
          apiBase: typeof body.apiBase === "string" ? body.apiBase : undefined,
          merchantId: typeof body.merchantId === "string" ? body.merchantId : undefined,
          clientId: typeof body.clientId === "string" ? body.clientId : undefined,
          methods: typeof body.methods === "string" ? body.methods : undefined,
          clear: Array.isArray(body.clear) ? body.clear.map(String) : [],
        },
        actor
      );
      const status = await describeGatewayStatus();
      return jsonOk(res, { success: true, message: "Gateway configuration saved.", ...status });
    } catch (err: any) {
      console.error("POST /api/admin/gateway-config error:", err);
      return jsonError(res, err.message || "Could not save the gateway configuration.", 500);
    }
  }

  // ============ GET /api/admin/gateway-logs ============
  // Recent webhook deliveries + flagged (needs review) orders + IT test orders.
  if (route === "gateway-logs" && req.method === "GET") {
    if (!requireGatewayTech(req, res)) return;
    try {
      const [deliveries, flagged, testOrders] = await Promise.all([
        db
          .collection("rapid_webhook_log")
          .find({})
          .sort({ receivedAt: -1 })
          .limit(60)
          .project({
            receivedAt: 1,
            verified: 1,
            verifiedVia: 1,
            eventId: 1,
            eventType: 1,
            orderNumber: 1,
            merchantTransactionId: 1,
            gatewayTxnRef: 1,
            status: 1,
            amount: 1,
            currency: 1,
            environment: 1,
            action: 1,
            rejectReason: 1,
            appliedPaymentStatus: 1,
            appliedOrderStatus: 1,
            expectedAmount: 1,
          })
          .toArray(),
        db
          .collection("orders")
          .find({ paymentFlag: { $type: "string", $ne: "reviewed" } })
          .sort({ createdAt: -1 })
          .limit(20)
          .project({
            orderNumber: 1,
            customerName: 1,
            customerEmail: 1,
            totalAmount: 1,
            currency: 1,
            status: 1,
            paymentStatus: 1,
            paymentFlag: 1,
            paymentFlagDetail: 1,
            createdAt: 1,
          })
          .toArray(),
        db
          .collection("orders")
          .find({ isGatewayTest: true })
          .sort({ createdAt: -1 })
          .limit(15)
          .project({
            orderNumber: 1,
            totalAmount: 1,
            currency: 1,
            status: 1,
            paymentStatus: 1,
            checkoutUrl: 1,
            rapidPaymentId: 1,
            createdAt: 1,
          })
          .toArray(),
      ]);
      const status = await describeGatewayStatus();
      return jsonOk(res, {
        success: true,
        deliveries,
        flagged,
        testOrders,
        config: status,
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ============ POST /api/admin/gateway-test ============
  // Body: { action: "connectivity" | "webhook-selftest" | "test-payment", amount? }
  if (route === "gateway-test" && req.method === "POST") {
    if (!requireGatewayTech(req, res)) return;
    const action = String((req.body || {}).action || "");
    const actor = String((req as any).admin?.email || (req as any).user?.email || "admin");
    try {
      // ---- connectivity: is the Rapid API base reachable (no credentials sent) ----
      if (action === "connectivity") {
        const cfg = await getRapidConfig(true);
        const started = Date.now();
        try {
          const res2 = await fetch(cfg.apiBase, { method: "GET", signal: AbortSignal.timeout(8000) });
          return jsonOk(res, {
            success: true,
            action,
            reachable: true,
            httpStatus: res2.status,
            latencyMs: Date.now() - started,
            apiBase: cfg.apiBase,
            secretKeyPresent: Boolean(cfg.secretKey),
          });
        } catch (e: any) {
          return jsonOk(res, {
            success: true,
            action,
            reachable: false,
            error: e?.message || "Unreachable",
            latencyMs: Date.now() - started,
            apiBase: cfg.apiBase,
            secretKeyPresent: Boolean(cfg.secretKey),
          });
        }
      }

      // ---- webhook-selftest: sign a webhook.test event with the configured
      // salt and post it to our own public webhook endpoint — exercises the
      // full HMAC verification + logging pipeline end-to-end.
      if (action === "webhook-selftest") {
        const cfg = await getRapidConfig(true);
        if (!cfg.webhookSalt && !cfg.webhookSaltPrev) {
          return jsonError(res, "Configure the webhook signing salt first.", 400);
        }
        const crypto = await import("crypto");
        const eventId = `selftest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const rawBody = JSON.stringify({
          eventId,
          eventType: "webhook.test",
          environment: "ADMIN-SELFTEST",
          occurredAt: new Date().toISOString(),
        });
        const ts = Math.floor(Date.now() / 1000);
        const sig = crypto
          .createHmac("sha256", cfg.webhookSalt || cfg.webhookSaltPrev)
          .update(`${ts}.${rawBody}`)
          .digest("hex")
          .toUpperCase();
        const started = Date.now();
        const res2 = await fetch(cfg.webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-RapidGateway-Signature": sig,
            "X-RapidGateway-Timestamp": String(ts),
            "X-RapidGateway-Event": "webhook.test",
            "X-RapidGateway-Delivery": eventId,
          },
          body: rawBody,
          signal: AbortSignal.timeout(10000),
        });
        const data = await res2.json().catch(() => null);
        return jsonOk(res, {
          success: true,
          action,
          httpStatus: res2.status,
          latencyMs: Date.now() - started,
          verified: res2.ok && data?.success === true,
          response: data,
        });
      }

      // ---- test-payment: create a clearly-labelled PENDING test order and
      // ask Rapid for a hosted checkout URL. The order is NEVER marked paid
      // except by a verified webhook — exactly like production traffic.
      if (action === "test-payment") {
        const cfg = await getRapidConfig(true);
        if (!cfg.secretKey) {
          return jsonError(res, "Configure the Rapid secret key first.", 400);
        }
        const amount = Math.min(Math.max(Number((req.body || {}).amount) || 100, 10), 5000);
        // Optional bankCode probe — ROUTE_NOT_CONFIGURED is bankCode-specific,
        // so IT staff can discover which provider routes the merchant has
        // active without a redeploy. Defaults to 1.
        const bankCodeIn = Number((req.body || {}).bankCode);
        const bankCode = Number.isFinite(bankCodeIn) && bankCodeIn > 0 ? Math.floor(bankCodeIn) : 1;
        const environment = String((req.body || {}).environment || "").trim();
        const orderNumber = `PB-GWTEST-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
        const ordersCol = db.collection("orders");
        await ordersCol.insertOne({
          orderNumber,
          userId: `gateway-test:${actor}`,
          customerName: "Gateway Test (IT)",
          customerEmail: actor,
          items: [
            {
              id: "gateway-test-item",
              productId: "gateway-test-item",
              name: "Gateway Integration Test",
              price: amount,
              quantity: 1,
              licenseKeys: [],
              deliveryType: "Instant Auto-Email",
            },
          ],
          totalAmount: amount,
          currency: "PKR",
          status: "pending",
          paymentMethod: "Rapid Gateway",
          paymentStatus: "pending",
          paymentProvider: "rapid",
          isGatewayTest: true,
          licenseKeysDelivered: [],
          createdAt: new Date(),
        });
        const result = await createRapidPayment({
          orderNumber,
          amount,
          currency: "PKR",
          customerEmail: actor,
          customerIp:
            (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
            (req.headers["x-real-ip"] as string) ||
            "0.0.0.0",
          bankCode,
          ...(environment ? { environment } : {}),
          returnUrl: `${PUBLIC_SITE_URL.replace(/\/+$/, "")}/order/${encodeURIComponent(orderNumber)}`,
        });
        await ordersCol.updateOne(
          { orderNumber },
          {
            $set: {
              rapidPaymentId: result.paymentId || "",
              rapidSessionId: result.sessionId || "",
              paymentInitiatedAt: new Date(),
              ...(result.ok ? {} : { testPaymentError: String(result.error || "") }),
            },
          }
        );
        try {
          await db.collection("gateway_config_audit").insertOne({
            gateway: "rapid",
            action: "test-payment",
            orderNumber,
            amount,
            ok: Boolean(result.ok),
            updatedBy: actor,
            at: new Date(),
          });
        } catch { /* audit best-effort */ }
        return jsonOk(res, {
          success: true,
          action,
          orderNumber,
          amount,
          bankCode,
          ...(environment ? { environment } : {}),
          sessionId: result.sessionId || null,
          clientSecret: result.clientSecret || null,
          embeddedUrl: result.embeddedUrl || null,
          ok: Boolean(result.ok),
          error: result.error || null,
          raw: result.raw ? JSON.stringify(result.raw).slice(0, 600) : null,
        });
      }

      // ---- routes-probe: authenticated GET sweep of candidate route/bank
      // catalog paths on the gateway. ROUTE_NOT_CONFIGURED is bankCode-keyed
      // and the gateway has no public catalog — this discovers (or rules out)
      // a route-listing endpoint without guess-deploys. Read-only.
      if (action === "routes-probe") {
        const cfg = await getRapidConfig(true);
        if (!cfg.secretKey) {
          return jsonError(res, "Configure the Rapid secret key first.", 400);
        }
        let token: string;
        try {
          token = await getRefundAccessToken(true);
        } catch (e: any) {
          return jsonError(res, `token request failed: ${e?.message || "unknown"}`, 502);
        }
        const paths = [
          "/api/v1/payments/routes",
          "/api/v1/payments/banks",
          "/api/v1/payments/methods",
          "/api/v1/payments/providers",
          "/api/v1/payments/config",
          "/api/v1/payments/settings",
          "/api/v1/merchants",
          "/api/v1/merchant/routes",
          "/api/v1/merchants/current",
          "/api/v1/merchants/me",
        ];
        const results: Array<{ path: string; status: number | string; body: string }> = [];
        for (const p of paths) {
          try {
            const r = await fetch(`${cfg.apiBase}${p}`, {
              method: "GET",
              headers: { Authorization: `Bearer ${token}` },
              signal: AbortSignal.timeout(8000),
            });
            const txt = (await r.text()).slice(0, 400);
            results.push({ path: p, status: r.status, body: txt });
          } catch (e: any) {
            results.push({ path: p, status: "ERR", body: String(e?.message || "failed") });
          }
        }
        return jsonOk(res, { success: true, action, apiBase: cfg.apiBase, results });
      }

      // ---- refunds-token: prove the Refunds API OAuth2 path end-to-end
      // (client_credentials token against the secure host — no side effects).
      if (action === "refunds-token") {
        const started = Date.now();
        try {
          const token = await getRefundAccessToken(true);
          return jsonOk(res, {
            success: true,
            action,
            ok: Boolean(token),
            latencyMs: Date.now() - started,
            tokenMasked: token ? `${token.slice(0, 8)}…${token.slice(-4)}` : null,
          });
        } catch (e: any) {
          return jsonOk(res, {
            success: true,
            action,
            ok: false,
            latencyMs: Date.now() - started,
            error: e?.message || "token request failed",
          });
        }
      }

      return jsonError(res, "Unknown test action. Use connectivity | webhook-selftest | test-payment | refunds-token.", 400);
    } catch (err: any) {
      console.error("POST /api/admin/gateway-test error:", err);
      return jsonError(res, err.message || "Gateway test failed.", 500);
    }
  }

  // ============ POST /api/admin/gateway-refund ============
  // Body: { orderNumber, amount?, reasonCode, reasonNote? }
  // amount omitted → FULL refund of the remaining balance; any amount ≤
  // remaining → partial refund (repeatable until zero). Idempotency-Key is
  // generated server-side per attempt; the ledger row (rapid_refunds) gives
  // the panel immediate state even before webhooks arrive.
  if (route === "gateway-refund" && req.method === "POST") {
    if (!requireGatewayTech(req, res)) return;
    try {
      const body = req.body || {};
      const orderNumber = String(body.orderNumber || "").trim();
      const reasonCode = String(body.reasonCode || "CUSTOMER_REQUEST").toUpperCase();
      const reasonNote = typeof body.reasonNote === "string" ? body.reasonNote.trim() : undefined;
      const rawAmount = body.amount;
      const amount =
        rawAmount == null || rawAmount === "" ? undefined : Number(rawAmount);
      if (!orderNumber) return jsonError(res, "orderNumber is required.", 400);
      if (amount != null && (!Number.isFinite(amount) || amount <= 0)) {
        return jsonError(res, "amount must be a positive number.", 400);
      }
      const actor = String((req as any).admin?.email || (req as any).user?.email || "admin");

      const order = await db.collection("orders").findOne({ orderNumber });
      if (!order) return jsonError(res, "No such order.", 404);
      const isRapid =
        String(order.paymentProvider || "") === "rapid" ||
        /rapid/i.test(String(order.paymentMethod || ""));
      if (!isRapid) {
        return jsonError(res, "Refunds are only available for Rapid Gateway orders.", 409);
      }
      if (String(order.status) === "refunded") {
        return jsonError(res, "This order is already fully refunded.", 409);
      }

      const result = await createRefund({
        basketId: orderNumber,
        amount,
        reasonCode,
        reasonNote: reasonNote || undefined,
      });

      // Ledger + audit (best-effort — never blocks the gateway response).
      if (result.ok && result.refund?.refundRef) {
        try {
          await db.collection("rapid_refunds").updateOne(
            { refundRef: result.refund.refundRef },
            {
              $set: {
                refundRef: result.refund.refundRef,
                basketId: orderNumber,
                refundAmount: result.refund.refundAmount,
                remainingRefundableAmount: result.refund.remainingRefundableAmount,
                transactionAmount: result.refund.transactionAmount,
                currency: result.refund.currency || order.currency || "PKR",
                status: result.refund.status || (result.httpStatus === 202 ? "PENDING_APPROVAL" : "SUCCEEDED"),
                requiresApproval: result.refund.requiresApproval ?? result.httpStatus === 202,
                reasonCode,
                reasonNote: reasonNote || null,
                lastEvent: "admin_created",
                createdBy: actor,
                updatedAt: new Date(),
              },
              $setOnInsert: { createdAt: new Date() },
            },
            { upsert: true }
          );
        } catch { /* ledger best-effort */ }
      }
      try {
        await db.collection("gateway_config_audit").insertOne({
          gateway: "rapid",
          action: "refund",
          orderNumber,
          amount: amount ?? "full",
          ok: Boolean(result.ok),
          error: result.error || null,
          updatedBy: actor,
          at: new Date(),
        });
      } catch { /* audit best-effort */ }

      return jsonOk(res, {
        success: Boolean(result.ok),
        httpStatus: result.httpStatus ?? null,
        idempotentReplay: result.idempotentReplay ?? false,
        refund: result.refund || null,
        error: result.error || null,
        errorDetail: result.errorDetail || null,
      });
    } catch (err: any) {
      console.error("POST /api/admin/gateway-refund error:", err);
      return jsonError(res, err.message || "Refund request failed.", 500);
    }
  }

  // ============ GET /api/admin/gateway-refunds?basketId=&status=&page=&size= ======
  // Live list from the gateway; the local rapid_refunds ledger rides along so
  // the panel still shows recent activity if the gateway list is unavailable
  // (e.g. refunds not yet enabled → MERCHANT_NOT_ELIGIBLE).
  if (route === "gateway-refunds" && req.method === "GET") {
    if (!requireGatewayTech(req, res)) return;
    try {
      const q = new URL(req.url || "", "http://localhost").searchParams;
      const basketId = q.get("basketId") || undefined;
      const status = q.get("status") || undefined;
      const page = q.get("page") != null ? Number(q.get("page")) : undefined;
      const size = q.get("size") != null ? Number(q.get("size")) : undefined;
      const result = await listRefunds({ basketId, status, page, size });
      const ledger = await db
        .collection("rapid_refunds")
        .find(basketId ? { basketId } : {})
        .sort({ updatedAt: -1 })
        .limit(100)
        .toArray();
      return jsonOk(res, {
        success: true,
        ok: Boolean(result.ok),
        refunds: result.items || [],
        ledger,
        error: result.error || null,
        errorDetail: result.errorDetail || null,
      });
    } catch (err: any) {
      console.error("GET /api/admin/gateway-refunds error:", err);
      return jsonError(res, err.message || "Could not list refunds.", 500);
    }
  }

  // ============ GET /api/admin/gateway-refund-status?ref= ============
  if (route === "gateway-refund-status" && req.method === "GET") {
    if (!requireGatewayTech(req, res)) return;
    try {
      const ref = new URL(req.url || "", "http://localhost").searchParams.get("ref") || "";
      if (!ref) return jsonError(res, "ref (refundRef) is required.", 400);
      const result = await getRefund(ref);
      return jsonOk(res, {
        success: Boolean(result.ok),
        refund: result.refund || null,
        httpStatus: result.httpStatus ?? null,
        error: result.error || null,
        errorDetail: result.errorDetail || null,
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not fetch the refund.", 500);
    }
  }

  // ============ POST /api/admin/gateway-refund-cancel ============
  // Body: { refundRef } — only while the refund is PENDING_APPROVAL.
  if (route === "gateway-refund-cancel" && req.method === "POST") {
    if (!requireGatewayTech(req, res)) return;
    try {
      const refundRef = String((req.body || {}).refundRef || "").trim();
      if (!refundRef) return jsonError(res, "refundRef is required.", 400);
      const actor = String((req as any).admin?.email || (req as any).user?.email || "admin");
      const result = await cancelRefund(refundRef);
      if (result.ok) {
        try {
          await db.collection("rapid_refunds").updateOne(
            { refundRef },
            { $set: { status: "CANCELLED", lastEvent: "admin_cancelled", cancelledBy: actor, updatedAt: new Date() } }
          );
        } catch { /* ledger best-effort */ }
      }
      return jsonOk(res, {
        success: Boolean(result.ok),
        refund: result.refund || null,
        httpStatus: result.httpStatus ?? null,
        error: result.error || null,
        errorDetail: result.errorDetail || null,
      });
    } catch (err: any) {
      return jsonError(res, err.message || "Could not cancel the refund.", 500);
    }
  }

  // ============ POST /api/admin/gateway-resolve ============
  // Body: { orderNumber, action: "mark-reviewed" | "delete-test-order", note? }
  if (route === "gateway-resolve" && req.method === "POST") {
    if (!requireGatewayTech(req, res)) return;
    try {
      const { orderNumber, action, note } = req.body || {};
      if (!orderNumber || !action) return jsonError(res, "orderNumber and action are required.", 400);
      const actor = String((req as any).admin?.email || (req as any).user?.email || "admin");
      const ordersCol = db.collection("orders");

      if (action === "mark-reviewed") {
        const r = await ordersCol.updateOne(
          { orderNumber: String(orderNumber), paymentFlag: { $type: "string" } },
          {
            $set: {
              paymentFlag: "reviewed",
              "paymentFlagDetail.resolvedBy": actor,
              "paymentFlagDetail.resolvedAt": new Date(),
              "paymentFlagDetail.resolutionNote": String(note || "Reviewed by IT"),
            },
          }
        );
        if (!r.matchedCount) return jsonError(res, "Flagged order not found (or already reviewed).", 404);
        return jsonOk(res, { success: true, message: `Order ${orderNumber} marked as reviewed.` });
      }

      if (action === "delete-test-order") {
        // Safety: only gateway test orders (PB-GWTEST- prefix) can be deleted.
        if (!String(orderNumber).startsWith("PB-GWTEST-")) {
          return jsonError(res, "Only PB-GWTEST-* test orders can be deleted here.", 400);
        }
        const r = await ordersCol.deleteOne({ orderNumber: String(orderNumber), isGatewayTest: true });
        if (!r.deletedCount) return jsonError(res, "Test order not found.", 404);
        return jsonOk(res, { success: true, message: `Test order ${orderNumber} deleted.` });
      }

      return jsonError(res, "Unknown resolve action.", 400);
    } catch (err: any) {
      return jsonError(res, err.message || "Resolve failed.", 500);
    }
  }

  // ===========================================================================
  // COUPONS — admin CRUD (permission: coupons)
  // ===========================================================================
  if (route === "coupons" && req.method === "GET") {
    if (!requirePermission(req, res, "coupons")) return;
    try {
      const docs = await db.collection("coupons").find({}).sort({ createdAt: -1 }).limit(200).toArray();
      return jsonOk(res, { success: true, coupons: docs.map(couponAdminView) });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "coupons" && req.method === "POST") {
    if (!requirePermission(req, res, "coupons")) return;
    try {
      const parsed = parseCouponPayload(req.body || {});
      if (!parsed.ok) return jsonError(res, parsed.error, 400);
      const col = db.collection("coupons");
      const now = new Date();
      const existing = await col.findOne({ code: parsed.value.code });
      if (existing) {
        // Update path — usedCount is preserved (never reset by an edit)
        await col.updateOne(
          { code: parsed.value.code },
          { $set: { ...parsed.value, updatedAt: now } }
        );
        await writeAudit(db, {
          actor: verifyAdmin(req),
          action: "coupon.update",
          targetType: "coupon",
          targetId: parsed.value.code!,
          detail: `Coupon ${parsed.value.code} updated (${parsed.value.type} ${parsed.value.value})`,
        });
        const fresh = await col.findOne({ code: parsed.value.code });
        return jsonOk(res, { success: true, message: `Coupon ${parsed.value.code} updated.`, coupon: couponAdminView(fresh) });
      }
      await col.insertOne({ ...parsed.value, usedCount: 0, createdAt: now } as any);
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "coupon.create",
        targetType: "coupon",
        targetId: parsed.value.code!,
        detail: `Coupon ${parsed.value.code} created (${parsed.value.type} ${parsed.value.value})`,
      });
      return jsonOk(res, { success: true, message: `Coupon ${parsed.value.code} created.` }, 201);
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "coupons/delete" && req.method === "POST") {
    if (!requirePermission(req, res, "coupons")) return;
    try {
      const code = String(req.body?.code || "").trim().toUpperCase().slice(0, 40);
      if (!code) return jsonError(res, "code is required.", 400);
      const r = await db.collection("coupons").deleteOne({ code });
      if (!r.deletedCount) return jsonError(res, "Coupon not found.", 404);
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "coupon.delete",
        targetType: "coupon",
        targetId: code,
        detail: `Coupon ${code} deleted`,
      });
      return jsonOk(res, { success: true, message: `Coupon ${code} deleted.` });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ===========================================================================
  // INVENTORY — stock list + adjustments (permission: inventory)
  // ===========================================================================
  if (route === "inventory" && req.method === "GET") {
    if (!requirePermission(req, res, "inventory")) return;
    try {
      const col = db.collection("products");
      const docs = await col
        .find({ active: { $ne: false } })
        .project({ name: 1, slug: 1, sku: 1, category: 1, stock: 1, stockMode: 1, lowStockThreshold: 1, digital: 1, productType: 1, image: 1 })
        .sort({ name: 1 })
        .limit(500)
        .toArray();
      const items = docs.map((d: any) => {
        const mode = d.stockMode === "unlimited" ? "unlimited" : d.stockMode === "finite" ? "finite" : (d.productType === "physical" || d.digital === false) ? "finite" : "unlimited";
        const threshold = typeof d.lowStockThreshold === "number" ? d.lowStockThreshold : 5;
        const stock = typeof d.stock === "number" ? d.stock : Number(d.stock) || 0;
        return {
          id: String(d._id),
          name: d.name,
          slug: d.slug,
          sku: d.sku,
          category: d.category,
          image: d.image || null,
          stockMode: mode,
          stock: mode === "unlimited" ? null : stock,
          lowStockThreshold: threshold,
          lowStock: mode === "finite" && stock <= threshold,
          outOfStock: mode === "finite" && stock <= 0,
        };
      });
      const movements = await db.collection("stock_movements").find({}).sort({ at: -1 }).limit(50).toArray();
      return jsonOk(res, {
        success: true,
        items,
        summary: {
          finite: items.filter((i) => i.stockMode === "finite").length,
          unlimited: items.filter((i) => i.stockMode === "unlimited").length,
          lowStock: items.filter((i) => i.lowStock).length,
          outOfStock: items.filter((i) => i.outOfStock).length,
        },
        movements: movements.map((m: any) => ({
          id: String(m._id), productId: m.productId, productName: m.productName,
          delta: m.delta, reason: m.reason, actor: m.actor, at: m.at,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "inventory/adjust" && req.method === "POST") {
    if (!requirePermission(req, res, "inventory")) return;
    try {
      const { productId, mode = "add", amount, reason } = req.body || {};
      const amt = Number(amount);
      if (!productId || !Number.isSafeInteger(amt) || (mode === "set" && amt < 0) || !["set", "add"].includes(mode)) return jsonError(res, "productId and numeric amount are required.", 400);
      const col = db.collection("products");
      const filter: any = ObjectId.isValid(String(productId))
        ? { _id: new ObjectId(String(productId)) }
        : { $or: [{ id: String(productId) }, { sku: String(productId) }, { slug: String(productId) }] };
      const doc = await col.findOne(filter);
      if (!doc) return jsonError(res, "Product not found.", 404);
      // Same mode resolution as GET /api/admin/inventory — legacy docs without
      // an explicit stockMode default by product type (digital → unlimited).
      const stockMode =
        doc.stockMode === "unlimited"
          ? "unlimited"
          : doc.stockMode === "finite"
            ? "finite"
            : doc.productType === "physical" || doc.digital === false
              ? "finite"
              : "unlimited";
      if (stockMode === "unlimited") {
        return jsonError(res, "This product is on Unlimited stock mode (digital) — switch it to finite before tracking stock.", 409);
      }
      const delta = mode === "set" ? amt - (Number(doc.stock) || 0) : amt;
      if ((Number(doc.stock) || 0) + delta < 0) return jsonError(res, "Adjustment would drive stock below zero.", 409);
      const updated = await col.findOneAndUpdate(
        { $and: [filter, { stock: doc.stock === undefined ? { $exists: false } : doc.stock }] },
        { $set: { stock: (Number(doc.stock) || 0) + delta, updatedAt: new Date() } },
        { returnDocument: "after" }
      );
      if (!updated) return jsonError(res, "Stock changed during this adjustment. Refresh and retry.", 409);
      const actor = verifyAdmin(req);
      await db.collection("stock_movements").insertOne({
        productId: String(doc._id),
        productName: doc.name,
        delta,
        resultingStock: Number(updated?.stock ?? 0),
        reason: String(reason || "manual adjustment").slice(0, 200),
        actor: actor?.email || "admin",
        at: new Date(),
      });
      await writeAudit(db, {
        actor,
        action: "inventory.adjust",
        targetType: "product",
        targetId: String(doc._id),
        detail: `Stock ${delta >= 0 ? "+" : ""}${delta} → ${updated?.stock} (${reason || "manual"})`,
      });
      return jsonOk(res, { success: true, stock: updated?.stock, delta });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ===========================================================================
  // REVIEWS — moderation (permission: reviews)
  // ===========================================================================
  if (route === "reviews" && req.method === "GET") {
    if (!requirePermission(req, res, "reviews")) return;
    try {
      const urlQ = new URL(req.url || "", "http://localhost").searchParams;
      const status = urlQ.get("status");
      const filter: any = {};
      if (status && ["pending", "approved", "hidden"].includes(status)) filter.status = status;
      const docs = await db.collection("reviews").find(filter).sort({ createdAt: -1 }).limit(200).toArray();
      const allCounts = await Promise.all(["pending", "approved", "hidden"].map(status => db.collection("reviews").countDocuments({ status })));
      const featuredCount = await db.collection("reviews").countDocuments({ featured: true });
      return jsonOk(res, {
        success: true,
        reviews: docs.map((r: any) => ({
          id: String(r._id),
          productId: r.productId,
          productSlug: r.productSlug || "",
          userName: r.userName,
          userEmail: r.userEmail || null,
          orderNumber: r.orderNumber,
          rating: r.rating,
          title: r.title || "",
          body: r.body,
          status: r.status,
          featured: Boolean(r.featured),
          createdAt: r.createdAt,
        })),
        counts: {
          pending: allCounts[0],
          approved: allCounts[1],
          hidden: allCounts[2],
          featured: featuredCount,
        },
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "reviews/update" && req.method === "POST") {
    if (!requirePermission(req, res, "reviews")) return;
    try {
      const { id, action } = req.body || {};
      if (!id || !ObjectId.isValid(String(id))) return jsonError(res, "Valid review id is required.", 400);
      const allowed = new Set(["approve", "hide", "feature", "unfeature", "delete"]);
      if (!allowed.has(String(action))) return jsonError(res, `action must be one of: ${[...allowed].join(", ")}`, 400);
      const col = db.collection("reviews");
      const review = await col.findOne({ _id: new ObjectId(String(id)) });
      if (!review) return jsonError(res, "Review not found.", 404);
      const actor = verifyAdmin(req);
      const reviewProduct = ObjectId.isValid(String(review.productId)) ? await db.collection("products").findOne({ _id: new ObjectId(String(review.productId)) }) : null;
      if (["approve", "feature"].includes(action) && (!reviewProduct || !(await verifiedReviews(db, [review], [reviewProduct])).length)) return jsonError(res, "A real paid purchase by this reviewer is required before approval.", 409);

      if (action === "delete") {
        await col.deleteOne({ _id: review._id });
      } else {
        const patch: any = { moderatedAt: new Date(), moderatedBy: actor?.email || "admin" };
        if (action === "approve") patch.status = "approved";
        if (action === "hide") patch.status = "hidden";
        if (action === "feature") { patch.featured = true; patch.status = "approved"; }
        if (action === "unfeature") patch.featured = false;
        await col.updateOne({ _id: review._id }, { $set: patch });
      }

      // Recompute the product's public rating aggregates from APPROVED reviews
      const approved = reviewProduct ? await approvedVerifiedReviews(db, [reviewProduct]) : [];
      const count = approved.length;
      const avg = count ? approved.reduce((s: number, r: any) => s + Number(r.rating || 0), 0) / count : 0;
      try {
        await db.collection("products").updateOne(
          { _id: new ObjectId(String(review.productId)) },
          { $set: { rating: Number(avg.toFixed(2)), reviewCount: count } }
        );
      } catch { /* product may have been removed — aggregates are best-effort */ }

      await writeAudit(db, {
        actor,
        action: `review.${action}`,
        targetType: "review",
        targetId: String(id),
        detail: `Review by ${review.userName} on product ${review.productSlug || review.productId} → ${action}`,
      });
      return jsonOk(res, { success: true, message: `Review ${action}d.`, summary: { avg: Number(avg.toFixed(2)), count } });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ===========================================================================
  // CMS HOMEPAGE BUILDER — sections CRUD (permission: cms)
  // ===========================================================================
  const SECTION_TYPES = new Set(["hero", "banner", "featured", "faq", "testimonial"]);

  if (route === "cms/homepage" && req.method === "GET") {
    if (!requirePermission(req, res, "cms")) return;
    try {
      const docs = await db.collection("homepage_sections").find({}).sort({ order: 1 }).limit(100).toArray();
      return jsonOk(res, {
        success: true,
        sections: docs.map((d: any) => ({ ...d, id: String(d._id) })),
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "cms/homepage" && req.method === "POST") {
    if (!requirePermission(req, res, "cms")) return;
    try {
      const body = req.body || {};
      if (!SECTION_TYPES.has(String(body.type))) {
        return jsonError(res, `type must be one of: ${[...SECTION_TYPES].join(", ")}`, 400);
      }
      const col = db.collection("homepage_sections");
      const maxOrder = await col.find({}).sort({ order: -1 }).limit(1).next();
      const doc = {
        type: String(body.type),
        enabled: body.enabled !== false,
        order: Number.isFinite(Number(body.order)) ? Number(body.order) : Number(maxOrder?.order ?? 0) + 1,
        title: String(body.title || "").slice(0, 200),
        subtitle: String(body.subtitle || "").slice(0, 400),
        body: String(body.body || "").slice(0, 2000),
        image: body.image ? String(body.image).slice(0, 500) : null,
        link: body.link ? String(body.link).slice(0, 500) : null,
        linkLabel: body.linkLabel ? String(body.linkLabel).slice(0, 100) : null,
        badge: body.badge ? String(body.badge).slice(0, 60) : null,
        items: Array.isArray(body.items)
          ? body.items.slice(0, 30).map((i: any) => ({
              title: String(i?.title || "").slice(0, 200),
              body: String(i?.body || "").slice(0, 1000),
              author: i?.author ? String(i.author).slice(0, 80) : undefined,
              rating: Number(i?.rating) || undefined,
              image: i?.image ? String(i.image).slice(0, 500) : undefined,
              link: i?.link ? String(i.link).slice(0, 500) : undefined,
            }))
          : [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const ins = await col.insertOne(doc);
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "cms.section.create",
        targetType: "homepage_section",
        targetId: String(ins.insertedId),
        detail: `Homepage ${doc.type} section "${doc.title || "untitled"}" created`,
      });
      return jsonOk(res, { success: true, id: String(ins.insertedId), message: "Section created." }, 201);
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "cms/homepage/update" && req.method === "POST") {
    if (!requirePermission(req, res, "cms")) return;
    try {
      const { id, ...patch } = req.body || {};
      if (!id || !ObjectId.isValid(String(id))) return jsonError(res, "Valid section id is required.", 400);
      const clean: any = { updatedAt: new Date() };
      for (const k of ["title", "subtitle", "body", "linkLabel", "badge"]) {
        if (patch[k] !== undefined) clean[k] = String(patch[k]).slice(0, 2000);
      }
      for (const k of ["image", "link"]) {
        if (patch[k] !== undefined) clean[k] = patch[k] ? String(patch[k]).slice(0, 500) : null;
      }
      if (patch.type !== undefined) {
        if (!SECTION_TYPES.has(String(patch.type))) return jsonError(res, "Invalid section type.", 400);
        clean.type = String(patch.type);
      }
      if (patch.enabled !== undefined) clean.enabled = Boolean(patch.enabled);
      if (patch.order !== undefined) clean.order = Number(patch.order) || 0;
      if (Array.isArray(patch.items)) {
        clean.items = patch.items.slice(0, 30).map((i: any) => ({
          title: String(i?.title || "").slice(0, 200),
          body: String(i?.body || "").slice(0, 1000),
          author: i?.author ? String(i.author).slice(0, 80) : undefined,
          rating: Number(i?.rating) || undefined,
          image: i?.image ? String(i.image).slice(0, 500) : undefined,
          link: i?.link ? String(i.link).slice(0, 500) : undefined,
        }));
      }
      const r = await db.collection("homepage_sections").findOneAndUpdate(
        { _id: new ObjectId(String(id)) },
        { $set: clean },
        { returnDocument: "after" }
      );
      if (!r) return jsonError(res, "Section not found.", 404);
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "cms.section.update",
        targetType: "homepage_section",
        targetId: String(id),
        detail: `Homepage section "${r.title || r.type}" updated`,
      });
      return jsonOk(res, { success: true, section: { ...r, id: String(r._id) } });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "cms/homepage/delete" && req.method === "POST") {
    if (!requirePermission(req, res, "cms")) return;
    try {
      const id = String(req.body?.id || "");
      if (!ObjectId.isValid(id)) return jsonError(res, "Valid section id is required.", 400);
      const r = await db.collection("homepage_sections").deleteOne({ _id: new ObjectId(id) });
      if (!r.deletedCount) return jsonError(res, "Section not found.", 404);
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "cms.section.delete",
        targetType: "homepage_section",
        targetId: id,
        detail: "Homepage section deleted",
      });
      return jsonOk(res, { success: true, message: "Section deleted." });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "cms/homepage/reorder" && req.method === "POST") {
    if (!requirePermission(req, res, "cms")) return;
    try {
      const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 60) : [];
      if (!ids.length) return jsonError(res, "ids array is required.", 400);
      const col = db.collection("homepage_sections");
      for (let i = 0; i < ids.length; i++) {
        if (!ObjectId.isValid(String(ids[i]))) continue;
        await col.updateOne({ _id: new ObjectId(String(ids[i])) }, { $set: { order: i + 1, updatedAt: new Date() } });
      }
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "cms.section.reorder",
        targetType: "homepage_section",
        detail: `Homepage sections reordered (${ids.length})`,
      });
      return jsonOk(res, { success: true, message: "Sections reordered." });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ===========================================================================
  // AUDIT LOG — read feed (permission: audit)
  // ===========================================================================
  if (route === "audit-logs" && req.method === "GET") {
    if (!requirePermission(req, res, "audit")) return;
    try {
      const urlQ = new URL(req.url || "", "http://localhost").searchParams;
      const action = urlQ.get("action");
      const limit = Math.min(200, Math.max(1, parseInt(urlQ.get("limit") || "100", 10) || 100));
      const filter: any = {};
      if (action) filter.action = { $regex: `^${String(action).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, $options: "i" };
      const docs = await db.collection("audit_logs").find(filter).sort({ at: -1 }).limit(limit).toArray();
      return jsonOk(res, {
        success: true,
        entries: docs.map((d: any) => ({
          id: String(d._id),
          actorEmail: d.actorEmail,
          actorName: d.actorName,
          actorRole: d.actorRole,
          action: d.action,
          targetType: d.targetType,
          targetId: d.targetId,
          detail: d.detail,
          source: d.source,
          at: d.at,
        })),
      });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ===========================================================================
  // ORDER STATUS — admin fulfillment transitions (permission: orders)
  // Red lines: paymentStatus is NEVER settable here (only a verified gateway
  // webhook may mark an order paid/refunded) and "completed" cannot be set
  // manually (it would fake a paid order — orders/mine treats completed as
  // paid for non-pending payment states).
  // ===========================================================================
  if (route === "orders/status" && req.method === "POST") {
    if (!requirePermission(req, res, "orders")) return;
    try {
      const { orderNumber, status, note } = req.body || {};
      const ADMIN_ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];
      if (!orderNumber) return jsonError(res, "orderNumber is required.", 400);
      if (!ADMIN_ORDER_STATUSES.includes(String(status))) {
        return jsonError(res, `status must be one of: ${ADMIN_ORDER_STATUSES.join(", ")} (payment states are gateway-owned)`, 400);
      }
      const ordersCol = db.collection("orders");
      const order = await ordersCol.findOne({ orderNumber: String(orderNumber) });
      if (!order) return jsonError(res, "Order not found.", 404);
      if (["completed", "refunded", "payment_failed"].includes(String(order.status)) && String(status) === "pending") {
        return jsonError(res, "Payment-terminal orders cannot be reset to pending.", 409);
      }
      if (String(order.status) === "completed") {
        return jsonError(res, "Paid orders are fulfillment-terminal — use refunds via the gateway instead.", 409);
      }
      const actor = verifyAdmin(req);
      await ordersCol.updateOne(
        { _id: order._id },
        {
          $set: {
            status: String(status),
            statusUpdatedAt: new Date(),
            statusUpdatedBy: actor?.email || "admin",
            ...(note ? { statusNote: String(note).slice(0, 300) } : {}),
          },
        }
      );
      // ---- Automated WhatsApp status update (shipped / delivered only).
      // Best-effort — a WhatsApp failure never blocks the admin transition. ----
      let whatsappResult: any = null;
      if (status === "shipped" || status === "delivered") {
        try {
          whatsappResult = await sendOrderNotification(
            status === "shipped" ? "order_shipped" : "order_delivered",
            db,
            { ...order, status }
          );
        } catch (waErr: any) {
          whatsappResult = { sent: false, error: waErr?.message || "notification failed" };
        }
      }
      await writeAudit(db, {
        actor,
        action: "order.status_change",
        targetType: "order",
        targetId: String(orderNumber),
        detail: `Order ${orderNumber}: ${order.status} → ${status}`,
        meta: { note: String(note || ""), whatsapp: whatsappResult ? JSON.stringify(whatsappResult).slice(0, 200) : null },
      });
      return jsonOk(res, { success: true, message: `Order ${orderNumber} → ${status}.`, ...(whatsappResult ? { whatsapp: whatsappResult } : {}) });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ===========================================================================
  // CATEGORY REGISTRY — read/update (permission: products)
  // ===========================================================================
  if (route === "categories" && req.method === "GET") {
    if (!requirePermission(req, res, "products")) return;
    try {
      const docs = await db.collection("categories").find({}).sort({ order: 1 }).limit(50).toArray();
      return jsonOk(res, { success: true, categories: docs.map((d: any) => ({ ...d, id: String(d._id) })) });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  if (route === "categories/update" && req.method === "POST") {
    if (!requirePermission(req, res, "products")) return;
    try {
      const { key, ...patch } = req.body || {};
      const cleanKey = String(key || "").toLowerCase().trim();
      if (!cleanKey) return jsonError(res, "key is required.", 400);
      const allowed: any = {};
      for (const k of ["label", "description", "image", "accentColor", "glowColor", "badgeText"]) {
        if (patch[k] !== undefined) allowed[k] = String(patch[k]).slice(0, 300);
      }
      if (patch.enabled !== undefined) allowed.enabled = Boolean(patch.enabled);
      if (patch.order !== undefined) allowed.order = Number(patch.order) || 0;
      if (Array.isArray(patch.aliases)) allowed.aliases = patch.aliases.slice(0, 12).map((a: any) => String(a).toLowerCase().trim()).filter(Boolean);
      if (Array.isArray(patch.productCategories)) allowed.productCategories = patch.productCategories.slice(0, 12).map((c: any) => String(c).trim()).filter(Boolean);
      if (patch.tagRegex !== undefined) allowed.tagRegex = patch.tagRegex ? String(patch.tagRegex).slice(0, 200) : null;
      if (patch.subRoutes !== undefined) {
        allowed.subRoutes = Array.isArray(patch.subRoutes)
          ? patch.subRoutes.slice(0, 8).map((s: any) => ({ slug: String(s?.slug || "").toLowerCase(), label: String(s?.label || "").slice(0, 80) }))
          : [];
      }
      const r = await db.collection("categories").findOneAndUpdate({ key: cleanKey }, { $set: { ...allowed, updatedAt: new Date() } }, { returnDocument: "after" });
      if (!r) return jsonError(res, "Category key not found.", 404);
      await writeAudit(db, {
        actor: verifyAdmin(req),
        action: "category.update",
        targetType: "category",
        targetId: cleanKey,
        detail: `Category registry entry ${cleanKey} updated (${Object.keys(allowed).join(", ")})`,
      });
      return jsonOk(res, { success: true, category: { ...r, id: String(r._id) } });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // =========================================================================
  // SERVICES / BUSINESS SOLUTIONS — CMS + request pipeline (brief rules 23-26)
  // Admin-only: full documents incl. internal notes & quotes (never public).
  // =========================================================================
  const admin = verifyAdmin(req as any);

  // ---- GET /api/admin/services (full list incl. unpublished) ----
  if (route === "services" && req.method === "GET") {
    try {
      const db = await getDb();
      const docs = await db.collection("services").find({}).sort({ displayOrder: 1, title: 1 }).limit(200).toArray();
      return jsonOk(res, { success: true, services: docs.map((d: any) => ({ ...d, _id: String(d._id) })) });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ---- POST /api/admin/services (create) ----
  if (route === "services" && req.method === "POST") {
    try {
      const db = await getDb();
      const { sanitizeServiceDoc } = await import("../_lib/servicesStore.js");
      const clean = sanitizeServiceDoc(req.body || {});
      const dup = await db.collection("services").findOne({ slug: clean.slug });
      if (dup) return jsonError(res, `Slug "${clean.slug}" is already in use.`, 409);
      const now = new Date();
      const doc = { ...clean, createdAt: now, updatedAt: now };
      const r = await db.collection("services").insertOne(doc as any);
      await writeAudit(db, { actor: admin, action: "service.create", targetType: "service", targetId: clean.slug, detail: `Service ${clean.title} created` });
      return jsonOk(res, { success: true, service: { ...doc, _id: String(r.insertedId) } });
    } catch (err: any) {
      return jsonError(res, err.message, 400);
    }
  }

  // ---- PATCH /api/admin/services/:id (update) ----
  if (route.startsWith("services/") && req.method === "PATCH") {
    try {
      const db = await getDb();
      const id = route.split("/")[1];
      const { sanitizeServiceDoc, oid } = await import("../_lib/servicesStore.js");
      const existing = await db.collection("services").findOne({ _id: oid(id) });
      if (!existing) return jsonError(res, "Service not found.", 404);
      const clean = sanitizeServiceDoc({ ...existing, ...(req.body || {}) }, existing as any);
      if (clean.slug !== existing.slug) {
        const dup = await db.collection("services").findOne({ slug: clean.slug });
        if (dup) return jsonError(res, `Slug "${clean.slug}" is already in use.`, 409);
      }
      await db.collection("services").updateOne({ _id: existing._id }, { $set: { ...clean, updatedAt: new Date() } });
      await writeAudit(db, { actor: admin, action: "service.update", targetType: "service", targetId: clean.slug, detail: `Service ${clean.title} updated (${Object.keys(req.body || {}).join(", ")})` });
      return jsonOk(res, { success: true, message: "Service saved." });
    } catch (err: any) {
      return jsonError(res, err.message, 400);
    }
  }

  // ---- DELETE /api/admin/services/:id ----
  if (route.startsWith("services/") && req.method === "DELETE") {
    try {
      const db = await getDb();
      const id = route.split("/")[1];
      const { oid } = await import("../_lib/servicesStore.js");
      const r = await db.collection("services").deleteOne({ _id: oid(id) });
      if (!r.deletedCount) return jsonError(res, "Service not found.", 404);
      await writeAudit(db, { actor: admin, action: "service.delete", targetType: "service", targetId: id, detail: "Service deleted" });
      return jsonOk(res, { success: true, message: "Service deleted." });
    } catch (err: any) {
      return jsonError(res, err.message, 400);
    }
  }

  // ---- GET /api/admin/service-requests (list | ?stats=1 aggregates) ----
  if (route === "service-requests" && req.method === "GET") {
    try {
      const db = await getDb();
      const urlQ = new URL(req.url || "", "http://localhost").searchParams;
      if (urlQ.get("stats") === "1") {
        const col = db.collection("service_requests");
        const [total, byStatus] = await Promise.all([
          col.countDocuments({}),
          col.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]).toArray(),
        ]);
        const counts: Record<string, number> = {};
        for (const b of byStatus) counts[String(b._id)] = b.n;
        return jsonOk(res, {
          success: true,
          stats: {
            total,
            new: counts["new"] || 0,
            active: ["contacted", "requirements_review", "proposal_draft", "in_progress", "waiting_customer", "negotiation"].reduce((s, k) => s + (counts[k] || 0), 0),
            proposalSent: (counts["proposal_sent"] || 0) + (counts["proposal_draft"] || 0),
            approved: (counts["approved"] || 0) + (counts["in_progress"] || 0),
            completed: counts["completed"] || 0,
            byStatus: counts,
          },
        });
      }
      const status = urlQ.get("status");
      const q = (urlQ.get("q") || "").trim().toLowerCase();
      const filter: any = {};
      if (status && status !== "all") filter.status = status;
      if (q) {
        filter.$or = [
          { requestId: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
          { fullName: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
          { businessName: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
          { email: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
        ];
      }
      const docs = await db
        .collection("service_requests")
        .find(filter, { projection: { attachments: 0, description: 0, notes: 0, internalNotes: 0 } })
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray();
      return jsonOk(res, { success: true, requests: docs.map((d: any) => ({ ...d, _id: String(d._id) })) });
    } catch (err: any) {
      return jsonError(res, err.message, 500);
    }
  }

  // ---- GET /api/admin/service-requests/:id (full detail) ----
  if (route.startsWith("service-requests/") && req.method === "GET") {
    try {
      const db = await getDb();
      const id = route.split("/")[1];
      const { oid } = await import("../_lib/servicesStore.js");
      const doc = /^[0-9a-fA-F]{24}$/.test(id)
        ? await db.collection("service_requests").findOne({ _id: oid(id) })
        : await db.collection("service_requests").findOne({ requestId: id.toUpperCase() });
      if (!doc) return jsonError(res, "Request not found.", 404);
      return jsonOk(res, { success: true, request: { ...doc, _id: String(doc._id) } });
    } catch (err: any) {
      return jsonError(res, err.message, 400);
    }
  }

  // ---- PATCH /api/admin/service-requests/:id (status / assign / notes / quotes) ----
  if (route.startsWith("service-requests/") && req.method === "PATCH") {
    try {
      const db = await getDb();
      const id = route.split("/")[1];
      const { oid, SERVICE_STATUSES } = await import("../_lib/servicesStore.js");
      const doc = /^[0-9a-fA-F]{24}$/.test(id)
        ? await db.collection("service_requests").findOne({ _id: oid(id) })
        : await db.collection("service_requests").findOne({ requestId: id.toUpperCase() });
      if (!doc) return jsonError(res, "Request not found.", 404);
      const body = req.body || {};
      const set: any = { updatedAt: new Date() };
      const hist: any[] = [];
      if (body.status !== undefined) {
        if (!SERVICE_STATUSES.includes(body.status)) return jsonError(res, "Invalid status.", 400);
        set.status = body.status;
        hist.push({ status: body.status, at: new Date(), by: admin?.email || "admin" });
      }
      if (body.assignedTo !== undefined) set.assignedTo = String(body.assignedTo || "").slice(0, 160) || null;
      if (body.estimatedQuote !== undefined) set.estimatedQuote = String(body.estimatedQuote || "").slice(0, 120) || null;
      if (body.finalQuote !== undefined) set.finalQuote = String(body.finalQuote || "").slice(0, 120) || null;
      if (Array.isArray(body.proposalFiles)) {
        set.proposalFiles = body.proposalFiles.slice(0, 10).map((p: any) => ({
          name: String(p?.name || "").slice(0, 160),
          url: String(p?.url || "").slice(0, 400),
        }));
      }
      if (typeof body.note === "string" && body.note.trim()) {
        const note = { text: body.note.trim().slice(0, 2000), author: admin?.email || "admin", at: new Date() };
        await db.collection("service_requests").updateOne({ _id: doc._id }, { $push: { internalNotes: note } as any });
      }
      if (Object.keys(set).length) {
        if (hist.length) set.statusHistory = [...(doc.statusHistory || []), ...hist];
        await db.collection("service_requests").updateOne({ _id: doc._id }, { $set: set });
      }
      await writeAudit(db, { actor: admin, action: "service_request.update", targetType: "service_request", targetId: doc.requestId, detail: `Updated (${Object.keys(body).join(", ")})` });
      const fresh = await db.collection("service_requests").findOne({ _id: doc._id });
      return jsonOk(res, { success: true, request: { ...fresh, _id: String(fresh._id) } });
    } catch (err: any) {
      return jsonError(res, err.message, 400);
    }
  }

  // ---- Portfolio CMS: GET/POST /api/admin/services-portfolio ----
  if (route === "services-portfolio" && (req.method === "GET" || req.method === "POST")) {
    try {
      const db = await getDb();
      if (req.method === "GET") {
        const docs = await db.collection("service_portfolio").find({}).sort({ featured: -1, createdAt: -1 }).limit(120).toArray();
        return jsonOk(res, { success: true, portfolio: docs.map((d: any) => ({ ...d, _id: String(d._id) })) });
      }
      const { sanitizePortfolioDoc } = await import("../_lib/servicesStore.js");
      const clean = sanitizePortfolioDoc(req.body || {});
      const dup = await db.collection("service_portfolio").findOne({ slug: clean.slug });
      if (dup) return jsonError(res, `Slug "${clean.slug}" is already in use.`, 409);
      const now = new Date();
      const doc = { ...clean, createdAt: now, updatedAt: now };
      const r = await db.collection("service_portfolio").insertOne(doc as any);
      await writeAudit(db, { actor: admin, action: "portfolio.create", targetType: "portfolio", targetId: clean.slug, detail: `Portfolio item ${clean.title} created` });
      return jsonOk(res, { success: true, item: { ...doc, _id: String(r.insertedId) } });
    } catch (err: any) {
      return jsonError(res, err.message, 400);
    }
  }

  // ---- Portfolio CMS: PATCH/DELETE /api/admin/services-portfolio/:id ----
  if (route.startsWith("services-portfolio/") && (req.method === "PATCH" || req.method === "DELETE")) {
    try {
      const db = await getDb();
      const id = route.split("/")[1];
      const { sanitizePortfolioDoc, oid } = await import("../_lib/servicesStore.js");
      if (req.method === "DELETE") {
        const r = await db.collection("service_portfolio").deleteOne({ _id: oid(id) });
        if (!r.deletedCount) return jsonError(res, "Portfolio item not found.", 404);
        await writeAudit(db, { actor: admin, action: "portfolio.delete", targetType: "portfolio", targetId: id, detail: "Portfolio item deleted" });
        return jsonOk(res, { success: true, message: "Portfolio item deleted." });
      }
      const existing = await db.collection("service_portfolio").findOne({ _id: oid(id) });
      if (!existing) return jsonError(res, "Portfolio item not found.", 404);
      const clean = sanitizePortfolioDoc({ ...existing, ...(req.body || {}) }, existing as any);
      await db.collection("service_portfolio").updateOne({ _id: existing._id }, { $set: { ...clean, updatedAt: new Date() } });
      await writeAudit(db, { actor: admin, action: "portfolio.update", targetType: "portfolio", targetId: clean.slug, detail: `Portfolio item ${clean.title} updated` });
      return jsonOk(res, { success: true, message: "Portfolio item saved." });
    } catch (err: any) {
      return jsonError(res, err.message, 400);
    }
  }

  return jsonError(res, `Admin route not found: ${route}`, 404);
}

// Playbeat Admin Android app release metadata (updated when a new APK is shipped)
const APP_RELEASE = {
  version: "1.0.0",
  versionCode: 1,
  apkUrl: "/downloads/playbeat-admin-v1.0.0.apk",
  sizeBytes: 116097,
  sha256: "294325bcb0c913902baef9f7cd7a9f717ec434cef3951fb629231d8a9decf9c3",
  updatedAt: "2026-09-01T00:00:00.000Z",
  changelog: [
    "Initial release — full admin dashboard in your pocket",
    "Same super admin / staff login as the web panel",
    "Live device heartbeat (60s) with admin-panel status monitoring",
    "Role-restricted access identical to the web experience",
  ],
};
