// Electronic First Partner API integration.
//
// This module is the ONLY place that talks to the supplier. It covers:
//   • runtime-authenticated REST client (API key never leaves the server)
//   • product synchronisation into the local catalogue (dedupe + markup + FX)
//   • automated order submission after a verified payment
//   • signed, idempotent webhook processing (fulfilment + key delivery)
//   • API / sync / webhook logging for the admin monitoring panels
//
// IMPORTANT — endpoint verification:
//   Electronic First publishes the authoritative Partner API reference and a
//   Postman collection to approved partners inside the Partner Hub. The path
//   defaults in supplierConfig.ts are conventional REST paths; every path is
//   overridable from Admin → Electronic First → Connection, and the connection
//   test reports the real HTTP outcome. Nothing here claims the integration is
//   verified until a real test/sync succeeds.

import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getEfConfig, EfRuntimeConfig, DEFAULT_EF_ENDPOINTS } from "./supplierConfig.js";
import { slugify } from "./config.js";
import { writeAudit } from "./audit.js";

export const EF_SUPPLIER = "electronic_first";
const MAX_LOG_BODY = 4000;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function asString(value: unknown, max = 2000): string {
  if (value === null || value === undefined) return "";
  return String(value).slice(0, max).trim();
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asBool(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || value === "true" || value === "yes") return true;
  if (value === 0 || value === "0" || value === "false" || value === "no") return false;
  return null;
}

/**
 * Return the first non-empty string value among `keys`.
 * `max` caps the returned length — supplier payloads are untrusted, so a
 * description must never be persisted at an unbounded size.
 */
function firstString(obj: any, keys: string[], max = 2000): string {
  for (const key of keys) {
    const value = obj?.[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, max);
    if (typeof value === "number") return String(value).slice(0, max);
  }
  return "";
}

function firstNumber(obj: any, keys: string[]): number | null {
  for (const key of keys) {
    const n = asNumber(obj?.[key]);
    if (n !== null) return n;
  }
  return null;
}

function pickList(payload: any): any[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of ["products", "items", "data", "results", "records", "catalog"]) {
    if (Array.isArray(payload[key])) return payload[key];
    if (payload[key] && typeof payload[key] === "object") {
      const nested = pickList(payload[key]);
      if (nested.length) return nested;
    }
  }
  return [];
}

function safeJson(value: unknown, max = MAX_LOG_BODY): string {
  try {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return String(text || "").slice(0, max);
  } catch {
    return "";
  }
}

function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    out[key] = /authorization|api[-_]?key|secret|token/i.test(key) ? "***" : value;
  }
  return out;
}

function joinUrl(base: string, path: string): string {
  if (!base) return path;
  if (/^https?:\/\//i.test(path)) return path;
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

/** Run an async worker over items with bounded concurrency (sync throughput). */
async function mapLimit<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      await worker(items[current]);
    }
  });
  await Promise.all(runners);
}

function endpointPath(cfg: EfRuntimeConfig, key: keyof typeof DEFAULT_EF_ENDPOINTS): string {
  return cfg.endpoints[key] || DEFAULT_EF_ENDPOINTS[key];
}

function authHeaders(cfg: EfRuntimeConfig): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "User-Agent": "PlayBeat-Digital/1.0 (+https://playbeat.digital)",
  };
  if (!cfg.apiKey) return headers;
  const value = cfg.authScheme ? `${cfg.authScheme} ${cfg.apiKey}` : cfg.apiKey;
  headers[cfg.authHeader || "X-API-Key"] = value;
  // Many partner APIs accept Bearer tokens as well. Sending a second header
  // would leak the key twice, so only add it when the configured header is
  // not already an Authorization header.
  if ((cfg.authHeader || "").toLowerCase() !== "authorization") {
    headers.Authorization = cfg.authScheme ? `${cfg.authScheme} ${cfg.apiKey}` : `Bearer ${cfg.apiKey}`;
  }
  return headers;
}

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------
export async function logSupplierApi(
  db: any,
  entry: {
    action: string;
    ok: boolean;
    status?: number;
    latencyMs?: number;
    path?: string;
    request?: unknown;
    response?: unknown;
    error?: string;
    actor?: string;
  }
): Promise<void> {
  try {
    await db.collection("supplier_api_logs").insertOne({
      supplier: EF_SUPPLIER,
      action: entry.action,
      ok: Boolean(entry.ok),
      status: entry.status ?? null,
      latencyMs: entry.latencyMs ?? null,
      path: entry.path ? String(entry.path).slice(0, 300) : null,
      request: entry.request ? safeJson(entry.request) : null,
      response: entry.response ? safeJson(entry.response) : null,
      error: entry.error ? String(entry.error).slice(0, 1000) : null,
      actor: entry.actor || "system",
      at: new Date(),
    });
  } catch {
    /* logging must never break a sync or an order */
  }
}

// ---------------------------------------------------------------------------
// REST client
// ---------------------------------------------------------------------------
export interface EfRequestResult {
  ok: boolean;
  status: number;
  data: any;
  error?: string;
  latencyMs: number;
}

export async function efRequest(
  cfg: EfRuntimeConfig,
  path: string,
  opts: { method?: string; body?: unknown; query?: Record<string, string | number | undefined>; timeoutMs?: number } = {}
): Promise<EfRequestResult> {
  const started = Date.now();
  if (!cfg.apiBase) {
    return { ok: false, status: 0, data: null, error: "API base URL is not configured.", latencyMs: 0 };
  }
  if (!cfg.apiKey) {
    return { ok: false, status: 0, data: null, error: "API key is not configured.", latencyMs: 0 };
  }

  const url = new URL(joinUrl(cfg.apiBase, path));
  for (const [key, value] of Object.entries(opts.query || {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 20_000);
  try {
    const res = await fetch(url.toString(), {
      method: opts.method || "GET",
      headers: authHeaders(cfg),
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: controller.signal,
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text.slice(0, MAX_LOG_BODY) };
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: res.ok ? undefined : `${res.status} ${res.statusText || "request failed"}`,
      latencyMs: Date.now() - started,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err?.name === "AbortError" ? "Request timed out." : err?.message || "Network request failed.",
      latencyMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Connection test — read-only, never creates an order. */
export async function testEfConnection(db: any, actor: string) {
  const cfg = await getEfConfig();
  if (!cfg.apiBase) {
    return { ok: false, error: "Enter the API base URL from your Electronic First Partner Hub.", configured: false };
  }
  if (!cfg.apiKey) {
    return { ok: false, error: "Enter the Partner API key first.", configured: false };
  }
  const path = endpointPath(cfg, "products");
  const result = await efRequest(cfg, path, { query: { limit: 1, page: 1 } });
  await logSupplierApi(db, {
    action: "connection_test",
    ok: result.ok,
    status: result.status,
    latencyMs: result.latencyMs,
    path,
    request: { method: "GET", query: { limit: 1 } },
    response: result.ok ? { sampleCount: pickList(result.data).length } : result.data,
    error: result.error,
    actor,
  });
  return {
    ok: result.ok,
    configured: true,
    status: result.status,
    latencyMs: result.latencyMs,
    endpoint: path,
    sampleCount: result.ok ? pickList(result.data).length : 0,
    error: result.error,
  };
}

// ---------------------------------------------------------------------------
// Product normalisation
// ---------------------------------------------------------------------------
export interface NormalizedEfProduct {
  supplierProductId: string;
  supplierSku: string;
  name: string;
  description: string;
  shortDescription: string;
  image: string;
  gallery: string[];
  category: string;
  rawCategory: string;
  supplierPrice: number | null;
  supplierCurrency: string;
  supplierStock: number | null;
  available: boolean;
  supplierStatus: string;
  brand: string;
  platform: string;
  region: string;
  raw: any;
}

/** Map supplier category text onto PlayBeat's storefront categories. */
export function mapEfCategory(raw: string): string {
  const value = String(raw || "").toLowerCase();
  if (/gift\s*card|voucher|wallet|top[\s-]?up|credit/.test(value)) return "Gift Cards";
  if (/game|gaming|steam|xbox|playstation|nintendo|epic/.test(value)) return "Gaming";
  if (/software|license|licence|windows|office|adobe|antivirus|security|productivity/.test(value)) return "Software";
  if (/subscription|membership|plan|plus|premium|annual|monthly/.test(value)) return "Subscriptions";
  if (/stream|tv|entertainment|music|movie|video/.test(value)) return "Streaming";
  return "Digital Products";
}

export function normalizeEfProduct(raw: any, cfg: EfRuntimeConfig): NormalizedEfProduct | null {
  if (!raw || typeof raw !== "object") return null;
  const supplierProductId = firstString(raw, [
    "id", "product_id", "productId", "sku", "code", "product_code",
  ]);
  const name = firstString(raw, ["name", "title", "product_name", "productName"]);
  if (!supplierProductId || !name) return null;

  const rawCategory = firstString(raw, [
    "category", "category_name", "categoryName", "platform", "type", "group",
  ]);
  if (!rawCategory && raw.category && typeof raw.category === "object") {
    // category object: { id, name }
  }
  const categoryName = rawCategory || asString(raw?.category?.name || raw?.category?.title, 120);

  const price =
    firstNumber(raw, ["price", "cost", "unit_price", "unitPrice", "sale_price", "salePrice", "wholesale_price", "wholesalePrice"]) ??
    firstNumber(raw?.pricing, ["price", "cost", "amount"]);
  const currency = (firstString(raw, ["currency", "currency_code", "currencyCode"]) || cfg.supplierCurrency || "USD").toUpperCase();

  const stock = firstNumber(raw, ["stock", "quantity", "available_stock", "availableStock", "qty", "inventory"]);
  const boolAvailable = asBool(raw?.available) ?? asBool(raw?.in_stock) ?? asBool(raw?.inStock);
  const statusText = firstString(raw, ["status", "availability", "stock_status", "stockStatus"]).toLowerCase();
  const available =
    boolAvailable !== null
      ? boolAvailable
      : stock !== null
        ? stock > 0
        : statusText
          ? !/out|unavailable|disabled|inactive|sold/.test(statusText)
          : true;

  const description = firstString(raw, ["description", "long_description", "longDescription", "details", "overview"], 20_000);
  const shortDescription = firstString(raw, ["short_description", "shortDescription", "summary", "excerpt"], 300);

  const images: string[] = [];
  const pushImage = (value: unknown) => {
    const url = asString(value, 2000);
    if (!url) return;
    const absolute = /^https?:\/\//i.test(url) ? url : joinUrl(cfg.apiBase, url);
    if (!images.includes(absolute)) images.push(absolute);
  };
  pushImage(raw.image);
  pushImage(raw.image_url);
  pushImage(raw.imageUrl);
  pushImage(raw.thumbnail);
  pushImage(raw.cover);
  for (const key of ["images", "gallery", "screenshots"]) {
    if (Array.isArray(raw[key])) {
      for (const item of raw[key]) {
        if (typeof item === "string") pushImage(item);
        else if (item && typeof item === "object") pushImage(item.url || item.src || item.image);
      }
    }
  }
  const image = images[0] || "/playbeat-logo.png";

  return {
    supplierProductId,
    supplierSku: firstString(raw, ["sku", "product_code", "productCode", "code", "id"]) || supplierProductId,
    name: name.slice(0, 200),
    description,
    shortDescription: shortDescription || (description ? description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) : ""),
    image,
    gallery: images.slice(0, 8),
    category: mapEfCategory(categoryName),
    rawCategory: categoryName,
    supplierPrice: price,
    supplierCurrency: currency,
    supplierStock: stock,
    available,
    supplierStatus: statusText || (available ? "available" : "unavailable"),
    brand: firstString(raw, ["brand", "publisher", "developer", "manufacturer"]),
    platform: firstString(raw, ["platform", "console", "system"]),
    region: firstString(raw, ["region", "territory", "country"]),
    raw,
  };
}

/** Convert the supplier price into the store price (FX + markup). */
export function computeStorePrice(
  supplierPrice: number | null,
  supplierCurrency: string,
  cfg: EfRuntimeConfig
): { price: number; fxUsed: number; error?: string } {
  if (supplierPrice === null || !Number.isFinite(supplierPrice) || supplierPrice < 0) {
    return { price: 0, fxUsed: 0, error: "supplier_price_missing" };
  }
  const sameCurrency = String(supplierCurrency || "").toUpperCase() === String(cfg.storeCurrency || "").toUpperCase();
  const fx = sameCurrency ? 1 : cfg.fxRate;
  if (!fx || fx <= 0) {
    return { price: 0, fxUsed: 0, error: "fx_rate_not_configured" };
  }
  const withMarkup = supplierPrice * fx * (1 + cfg.markupPercent / 100);
  return { price: Math.max(0, Math.round(withMarkup * 100) / 100), fxUsed: fx };
}

// ---------------------------------------------------------------------------
// Product synchronisation
// ---------------------------------------------------------------------------
export interface SyncResult {
  ok: boolean;
  mode: "full" | "quick";
  fetched: number;
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  deactivated: number;
  pages: number;
  errors: string[];
  startedAt: Date;
  finishedAt: Date;
  error?: string;
}

async function ensureSupplierIndexes(db: any): Promise<void> {
  try {
    await db.collection("products").createIndex(
      { supplier: 1, supplierProductId: 1 },
      { unique: true, partialFilterExpression: { supplier: EF_SUPPLIER } }
    );
  } catch {
    /* index may already exist with a different definition */
  }
  try {
    await db.collection("supplier_products").createIndex(
      { supplier: 1, supplierProductId: 1 },
      { unique: true }
    );
  } catch {
    /* ignore */
  }
  try {
    await db.collection("supplier_orders").createIndex(
      { supplier: 1, orderNumber: 1 },
      { unique: true }
    );
  } catch {
    /* ignore */
  }
  try {
    await db.collection("supplier_webhook_events").createIndex({ eventId: 1 }, { unique: true });
  } catch {
    /* ignore */
  }
}

async function uniqueSlug(db: any, base: string, supplierProductId: string): Promise<string> {
  const root = slugify(base || `ef-${supplierProductId}`).slice(0, 90) || `ef-${supplierProductId}`;
  let candidate = root;
  for (let i = 0; i < 25; i++) {
    const existing = await db.collection("products").findOne(
      { slug: candidate },
      { projection: { supplier: 1, supplierProductId: 1 } }
    );
    if (!existing) return candidate;
    if (existing.supplier === EF_SUPPLIER && String(existing.supplierProductId) === String(supplierProductId)) {
      return candidate;
    }
    candidate = `${root}-ef-${String(supplierProductId).slice(-4).toLowerCase()}${i ? `-${i}` : ""}`;
  }
  return `${root}-ef-${crypto.randomBytes(3).toString("hex")}`;
}

async function uniqueSku(db: any, desired: string, supplierProductId: string): Promise<string> {
  const root = (desired || `EF-${supplierProductId}`).toUpperCase().replace(/[^A-Z0-9_-]/g, "-").slice(0, 60);
  let candidate = root;
  for (let i = 0; i < 25; i++) {
    const existing = await db.collection("products").findOne(
      { sku: candidate },
      { projection: { supplier: 1, supplierProductId: 1 } }
    );
    if (!existing) return candidate;
    if (existing.supplier === EF_SUPPLIER && String(existing.supplierProductId) === String(supplierProductId)) {
      return candidate;
    }
    candidate = `${root}-${i + 1}`;
  }
  return `${root}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

/**
 * Synchronise Electronic First products into the local catalogue.
 * Dedupe key: (supplier, supplierProductId). Existing admin edits to visibility
 * (active), category, description, images and SEO are preserved unless the
 * product is still supplier-managed and the admin has not locked the field.
 */
export async function syncEfProducts(
  db: any,
  opts: { mode?: "full" | "quick"; actor?: string } = {}
): Promise<SyncResult> {
  const startedAt = new Date();
  const mode = opts.mode === "quick" ? "quick" : "full";
  const cfg = await getEfConfig();
  const result: SyncResult = {
    ok: false,
    mode,
    fetched: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    skipped: 0,
    deactivated: 0,
    pages: 0,
    errors: [],
    startedAt,
    finishedAt: startedAt,
  };

  if (!cfg.apiBase || !cfg.apiKey) {
    result.error = "Electronic First API is not configured (API base + key required).";
    await db.collection("supplier_sync_logs").insertOne({
      supplier: EF_SUPPLIER,
      ...result,
      actor: opts.actor || "system",
      at: new Date(),
    });
    return result;
  }

  await ensureSupplierIndexes(db);
  const productsCol = db.collection("products");
  const supplierProductsCol = db.collection("supplier_products");
  const seen = new Set<string>();
  const pageSize = mode === "quick" ? 25 : 100;
  const maxPages = mode === "quick" ? 1 : Math.max(1, Math.ceil(cfg.maxProducts / pageSize));
  let page = 1;

  try {
    for (; page <= maxPages; page++) {
      const path = endpointPath(cfg, "products");
      const res = await efRequest(cfg, path, { query: { page, limit: pageSize, per_page: pageSize } });
      result.pages = page;
      await logSupplierApi(db, {
        action: "sync_products",
        ok: res.ok,
        status: res.status,
        latencyMs: res.latencyMs,
        path,
        request: { page, limit: pageSize },
        response: res.ok ? { count: pickList(res.data).length } : res.data,
        error: res.error,
        actor: opts.actor,
      });
      if (!res.ok) {
        result.errors.push(`Page ${page}: ${res.error || "request failed"}`);
        break;
      }

      const list = pickList(res.data);
      if (!list.length) break;

      await mapLimit(list, 6, async (raw) => {
        result.fetched++;
        const normalized = normalizeEfProduct(raw, cfg);
        if (!normalized) {
          result.skipped++;
          return;
        }
        if (seen.has(normalized.supplierProductId)) {
          result.skipped++;
          return;
        }
        seen.add(normalized.supplierProductId);

        const pricing = computeStorePrice(normalized.supplierPrice, normalized.supplierCurrency, cfg);
        const now = new Date();
        const supplierDoc = {
          supplier: EF_SUPPLIER,
          supplierProductId: normalized.supplierProductId,
          supplierSku: normalized.supplierSku,
          name: normalized.name,
          category: normalized.category,
          rawCategory: normalized.rawCategory,
          supplierPrice: normalized.supplierPrice,
          supplierCurrency: normalized.supplierCurrency,
          supplierStock: normalized.supplierStock,
          available: normalized.available,
          supplierStatus: normalized.supplierStatus,
          image: normalized.image,
          raw: safeJson(normalized.raw, 50_000),
          updatedAt: now,
        };
        await supplierProductsCol.updateOne(
          { supplier: EF_SUPPLIER, supplierProductId: normalized.supplierProductId },
          { $set: supplierDoc, $setOnInsert: { createdAt: now } },
          { upsert: true }
        );

        const existing = await productsCol.findOne({
          supplier: EF_SUPPLIER,
          supplierProductId: normalized.supplierProductId,
        });

        const pricingLocked = existing?.supplierPricingMode === "manual";
        const priceFields: Record<string, any> = pricingLocked
          ? {}
          : pricing.error
            ? { supplierPricingError: pricing.error }
            : {
                price: pricing.price,
                supplierPricingError: null,
                originalPrice:
                  existing?.originalPrice && Number(existing.originalPrice) > pricing.price
                    ? existing.originalPrice
                    : undefined,
              };

        const common: Record<string, any> = {
          supplier: EF_SUPPLIER,
          supplierProductId: normalized.supplierProductId,
          supplierSku: normalized.supplierSku,
          supplierName: normalized.name,
          supplierCategory: normalized.rawCategory,
          supplierPrice: normalized.supplierPrice,
          supplierCurrency: normalized.supplierCurrency,
          supplierStock: normalized.supplierStock,
          supplierAvailable: normalized.available,
          supplierStatus: normalized.supplierStatus,
          supplierFxRate: pricing.fxUsed,
          supplierMarkupPercent: cfg.markupPercent,
          supplierUpdatedAt: now,
          supplierFulfillment: EF_SUPPLIER,
          digital: true,
          productType: "digital",
          stockMode: "unlimited",
          deliveryType: "Instant Auto-Email",
          deliveryInfo: "Instant supplier delivery to your account",
          updatedAt: now,
          ...priceFields,
        };

        if (existing) {
          const update: Record<string, any> = { ...common };
          // Never overwrite fields an administrator has curated.
          if (existing.supplierManaged !== false) {
            update.name = normalized.name;
            update.description = normalized.description || existing.description || "";
            update.shortDescription = normalized.shortDescription || existing.shortDescription || "";
            update.image = normalized.image || existing.image || "/playbeat-logo.png";
            update.gallery = normalized.gallery.length ? normalized.gallery : existing.gallery || [];
            update.tags = Array.from(
              new Set([...(Array.isArray(existing.tags) ? existing.tags : []), "Electronic First", "Instant Delivery"])
            ).slice(0, 12);
          }
          if (existing.supplierCategoryLocked !== true) update.category = normalized.category;
          if (existing.supplierStatusLocked !== true) {
            update.status = normalized.available ? "in_stock" : "out_of_stock";
            update.stock = normalized.available ? 999 : 0;
          }
          if (cfg.autoDeactivateMissing && existing.active !== false) {
            update.active = normalized.available;
          }
          await productsCol.updateOne({ _id: existing._id }, { $set: update });
          result.updated++;
        } else {
          const slug = await uniqueSlug(db, normalized.name, normalized.supplierProductId);
          const sku = await uniqueSku(db, normalized.supplierSku ? `EF-${normalized.supplierSku}` : "", normalized.supplierProductId);
          const active = normalized.available && !pricing.error;
          const doc: Record<string, any> = {
            ...common,
            id: `ef-${normalized.supplierProductId}`,
            sku,
            slug,
            name: normalized.name,
            description: normalized.description || `${normalized.name} — instant digital delivery from PlayBeat Digital.`,
            shortDescription:
              normalized.shortDescription ||
              `${normalized.name} — genuine Electronic First digital product with instant delivery.`,
            category: normalized.category,
            image: normalized.image,
            gallery: normalized.gallery.length ? normalized.gallery : [normalized.image],
            galleryImages: normalized.gallery,
            tags: ["Electronic First", "Instant Delivery", normalized.category],
            price: pricing.price,
            currency: cfg.storeCurrency,
            stock: normalized.available ? 999 : 0,
            status: normalized.available ? "in_stock" : "out_of_stock",
            active,
            featured: false,
            isFeatured: false,
            rating: 0,
            reviewCount: 0,
            brand: normalized.brand || "Electronic First",
            region: normalized.region || "Global",
            cmsStatus: active ? "published" : "draft",
            supplierManaged: true,
            createdAt: now,
          };
          try {
            await productsCol.insertOne(doc);
            result.created++;
          } catch (err: any) {
            if (err?.code === 11000) {
              // A concurrent sync created it first — treat as updated.
              await productsCol.updateOne(
                { supplier: EF_SUPPLIER, supplierProductId: normalized.supplierProductId },
                { $set: common }
              );
              result.updated++;
            } else {
              result.skipped++;
              result.errors.push(`Insert ${normalized.supplierProductId}: ${err?.message || "failed"}`);
            }
          }
        }
      });

      if (list.length < pageSize) break;
    }

    // Full sync: mark supplier products no longer returned as unavailable.
    if (mode === "full" && seen.size) {
      const missing = await productsCol
        .find({ supplier: EF_SUPPLIER, supplierProductId: { $nin: [...seen] } })
        .project({ _id: 1 })
        .toArray();
      if (missing.length) {
        const ids = missing.map((d: any) => d._id);
        const update: Record<string, any> = {
          $set: {
            supplierAvailable: false,
            supplierStatus: "not_in_feed",
            supplierUpdatedAt: new Date(),
            updatedAt: new Date(),
            status: "out_of_stock",
            stock: 0,
          },
        };
        if (cfg.autoDeactivateMissing) update.$set.active = false;
        await productsCol.updateMany({ _id: { $in: ids } }, update);
        result.deactivated = missing.length;
      }
    }

    result.ok = result.errors.length === 0;
    if (!result.ok && !result.error) result.error = result.errors[0];
  } catch (err: any) {
    result.error = err?.message || "Synchronisation failed.";
    result.errors.push(result.error!);
  }

  result.finishedAt = new Date();
  try {
    await db.collection("supplier_sync_logs").insertOne({
      supplier: EF_SUPPLIER,
      ...result,
      actor: opts.actor || "system",
      at: new Date(),
    });
  } catch {
    /* non-blocking */
  }
  await writeAudit(db, {
    action: "supplier.sync",
    targetType: "supplier",
    targetId: EF_SUPPLIER,
    detail: `Electronic First ${mode} sync: ${result.created} created, ${result.updated} updated, ${result.skipped} skipped, ${result.errors.length} errors`,
    meta: { mode, fetched: result.fetched, created: result.created, updated: result.updated, errors: result.errors.slice(0, 3) },
    actor: { email: opts.actor || "system", name: "Supplier sync" },
    source: "system",
  });

  return result;
}

// ---------------------------------------------------------------------------
// Order submission
// ---------------------------------------------------------------------------
interface SupplierLine {
  productDoc: any;
  item: any;
  quantity: number;
  supplierProductId: string;
  supplierSku: string;
}

async function findOrderSupplierLines(db: any, order: any): Promise<SupplierLine[]> {
  const productsCol = db.collection("products");
  const lines: SupplierLine[] = [];
  for (const item of Array.isArray(order?.items) ? order.items : []) {
    const ref = String(item?.productId || item?.id || item?.slug || item?.sku || "");
    if (!ref) continue;
    let productDoc: any = null;
    try {
      if (/^[0-9a-fA-F]{24}$/.test(ref)) productDoc = await productsCol.findOne({ _id: new ObjectId(ref) });
      if (!productDoc) productDoc = await productsCol.findOne({ id: ref });
      if (!productDoc) productDoc = await productsCol.findOne({ slug: ref });
      if (!productDoc) productDoc = await productsCol.findOne({ sku: ref });
    } catch {
      /* ignore lookup errors */
    }
    if (productDoc?.supplier !== EF_SUPPLIER) continue;
    lines.push({
      productDoc,
      item,
      quantity: Math.max(1, Math.min(99, Number(item?.quantity) || 1)),
      supplierProductId: String(productDoc.supplierProductId || ""),
      supplierSku: String(productDoc.supplierSku || productDoc.sku || ""),
    });
  }
  return lines;
}

function extractSupplierOrderId(data: any): string {
  return firstString(data, ["order_id", "orderId", "id", "reference", "reference_id"]) || firstString(data?.order, ["id", "order_id", "reference"]);
}

function extractSupplierStatus(data: any): string {
  return (
    firstString(data, ["status", "order_status", "state"]) ||
    firstString(data?.order, ["status", "state"]) ||
    "submitted"
  ).toLowerCase();
}

function mapSupplierStatus(status: string): "submitted" | "processing" | "completed" | "failed" | "cancelled" {
  const s = String(status || "").toLowerCase();
  if (/complete|deliver|fulfil|success|sent/.test(s)) return "completed";
  if (/fail|error|reject|declin/.test(s)) return "failed";
  if (/cancel|refund|void/.test(s)) return "cancelled";
  if (/process|pending|progress|accept|paid/.test(s)) return "processing";
  return "submitted";
}

/**
 * Submit every Electronic First line on a paid order to the supplier.
 * Idempotent: a unique (supplier, orderNumber) record prevents double orders.
 * Called from the verified-payment fulfilment path and from the admin retry.
 */
export async function submitSupplierOrderForPaidOrder(
  db: any,
  order: any,
  opts: { actor?: string; force?: boolean } = {}
): Promise<{
  ok: boolean;
  skipped?: boolean;
  status?: string;
  supplierOrderId?: string;
  error?: string;
  alreadySubmitted?: boolean;
}> {
  const orderNumber = asString(order?.orderNumber, 80);
  if (!orderNumber) return { ok: false, error: "Order number missing." };
  if (order.paymentStatus !== "paid" && order.status !== "completed") {
    return { ok: false, skipped: true, error: "Supplier submission requires verified payment." };
  }

  const cfg = await getEfConfig();
  if (!cfg.autoFulfill && !opts.force) {
    return { ok: false, skipped: true, error: "Automatic supplier fulfilment is disabled in settings." };
  }

  const lines = await findOrderSupplierLines(db, order);
  if (!lines.length) return { ok: true, skipped: true, status: "no_supplier_items" };

  const col = db.collection("supplier_orders");
  await ensureSupplierIndexes(db);
  const existing = await col.findOne({ supplier: EF_SUPPLIER, orderNumber });
  if (existing && !opts.force && ["submitted", "processing", "completed"].includes(existing.status)) {
    return {
      ok: true,
      alreadySubmitted: true,
      status: existing.status,
      supplierOrderId: existing.supplierOrderId,
    };
  }

  if (!cfg.apiBase || !cfg.apiKey) {
    const error = "Electronic First API is not configured — supplier order not submitted.";
    await col.updateOne(
      { supplier: EF_SUPPLIER, orderNumber },
      {
        $set: {
          supplier: EF_SUPPLIER,
          orderNumber,
          status: "pending_configuration",
          error,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );
    await db.collection("orders").updateOne(
      { orderNumber },
      { $set: { supplierStatus: "pending_configuration", supplierUpdatedAt: new Date() } }
    );
    await logSupplierApi(db, { action: "order_submit", ok: false, error, actor: opts.actor });
    return { ok: false, error };
  }

  const payload = {
    reference: orderNumber,
    external_reference: orderNumber,
    externalOrderId: orderNumber,
    customer: {
      name: asString(order.customerName, 120),
      email: asString(order.customerEmail, 200),
    },
    currency: cfg.supplierCurrency,
    items: lines.map((line) => ({
      sku: line.supplierSku,
      product_id: line.supplierProductId,
      quantity: line.quantity,
    })),
  };

  const path = endpointPath(cfg, "order");
  const res = await efRequest(cfg, path, { method: "POST", body: payload });
  await logSupplierApi(db, {
    action: "order_submit",
    ok: res.ok,
    status: res.status,
    latencyMs: res.latencyMs,
    path,
    request: { reference: orderNumber, itemCount: payload.items.length },
    response: res.ok ? { supplierOrderId: extractSupplierOrderId(res.data), status: extractSupplierStatus(res.data) } : res.data,
    error: res.error,
    actor: opts.actor,
  });

  if (!res.ok) {
    const error = res.error || "Supplier order submission failed.";
    await col.updateOne(
      { supplier: EF_SUPPLIER, orderNumber },
      {
        $set: {
          supplier: EF_SUPPLIER,
          orderNumber,
          status: "failed",
          error,
          lastResponse: safeJson(res.data),
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );
    await db.collection("orders").updateOne(
      { orderNumber },
      { $set: { supplierStatus: "failed", supplierError: error.slice(0, 300), supplierUpdatedAt: new Date() } }
    );
    return { ok: false, error };
  }

  const supplierOrderId = extractSupplierOrderId(res.data);
  const mapped = mapSupplierStatus(extractSupplierStatus(res.data));
  await col.updateOne(
    { supplier: EF_SUPPLIER, orderNumber },
    {
      $set: {
        supplier: EF_SUPPLIER,
        orderNumber,
        supplierOrderId: supplierOrderId || null,
        status: mapped,
        items: payload.items,
        submittedAt: new Date(),
        updatedAt: new Date(),
        error: null,
        lastResponse: safeJson(res.data),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true }
  );
  await db.collection("orders").updateOne(
    { orderNumber },
    {
      $set: {
        supplier: EF_SUPPLIER,
        supplierOrderId: supplierOrderId || null,
        supplierStatus: mapped,
        supplierSubmittedAt: new Date(),
        supplierUpdatedAt: new Date(),
        supplierError: null,
      },
    }
  );
  await writeAudit(db, {
    action: "supplier.order_submit",
    targetType: "order",
    targetId: orderNumber,
    detail: `Submitted ${payload.items.length} Electronic First line(s) — supplier status ${mapped}${supplierOrderId ? ` (${supplierOrderId})` : ""}`,
    actor: { email: opts.actor || "system", name: "Supplier fulfilment" },
    source: "system",
  });

  return { ok: true, status: mapped, supplierOrderId };
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------
function headerValue(headers: Record<string, any>, names: string[]): string {
  for (const name of names) {
    const value = headers[name] ?? headers[name.toLowerCase()] ?? headers[name.toUpperCase()];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (Array.isArray(value) && value[0]) return String(value[0]).trim();
  }
  return "";
}

export function verifyEfWebhookSignature(
  secret: string,
  rawBody: string,
  headers: Record<string, any>
): { ok: boolean; reason?: string; scheme?: string } {
  if (!secret) return { ok: false, reason: "Webhook secret is not configured." };
  const signature = headerValue(headers, [
    "x-electronicfirst-signature", "x-electronic-first-signature", "x-ef-signature", "x-signature",
  ]);
  if (!signature) return { ok: false, reason: "Missing signature header." };
  const timestamp = headerValue(headers, [
    "x-electronicfirst-timestamp", "x-electronic-first-timestamp", "x-ef-timestamp", "x-timestamp",
  ]);
  const provided = signature.replace(/^sha256=/i, "").trim();

  const candidates: Array<{ scheme: string; message: string }> = [];
  if (timestamp) candidates.push({ scheme: "timestamp.body", message: `${timestamp}.${rawBody}` });
  candidates.push({ scheme: "body", message: rawBody });

  for (const candidate of candidates) {
    const expected = crypto.createHmac("sha256", secret).update(candidate.message).digest("hex");
    const a = Buffer.from(expected.toLowerCase());
    const b = Buffer.from(provided.toLowerCase());
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { ok: true, scheme: candidate.scheme };
    }
  }
  return { ok: false, reason: "Signature mismatch." };
}

function extractWebhookKeys(body: any): Array<{ key: string; sku?: string; productId?: string; index?: number }> {
  const out: Array<{ key: string; sku?: string; productId?: string; index?: number }> = [];
  const seen = new Set<string>();
  const add = (value: unknown, meta: { sku?: string; productId?: string; index?: number } = {}) => {
    const key = asString(value, 1000);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ key, ...meta });
  };

  const scan = (value: any, meta: { sku?: string; productId?: string; index?: number } = {}) => {
    if (!value) return;
    if (typeof value === "string") return add(value, meta);
    if (Array.isArray(value)) {
      value.forEach((entry, index) => {
        if (typeof entry === "string") add(entry, { ...meta, index });
        else if (entry && typeof entry === "object") scan(entry, { ...meta, index });
      });
      return;
    }
    if (typeof value === "object") {
      const sku = firstString(value, ["sku", "product_sku", "productSku", "code_sku"]) || meta.sku;
      const productId = firstString(value, ["product_id", "productId", "id"]) || meta.productId;
      for (const key of ["key", "code", "serial", "license", "licence", "activation_code", "activationCode", "voucher"]) {
        if (value[key] !== undefined) add(value[key], { sku, productId, index: meta.index });
      }
      for (const key of ["keys", "codes", "serials", "licenses", "licences", "items", "deliveries", "products"]) {
        if (value[key] !== undefined) scan(value[key], { sku, productId, index: meta.index });
      }
    }
  };

  scan(body?.keys);
  scan(body?.codes);
  scan(body?.serials);
  scan(body?.data?.keys);
  scan(body?.data?.codes);
  scan(body?.items);
  scan(body?.data?.items);
  scan(body?.order?.items);
  return out;
}

export interface WebhookProcessResult {
  ok: boolean;
  duplicate?: boolean;
  eventId?: string;
  eventType?: string;
  matched?: boolean;
  orderNumber?: string;
  status?: string;
  keysDelivered?: number;
  error?: string;
  httpStatus?: number;
}

/**
 * Process a verified Electronic First webhook. Idempotent via the unique
 * eventId index. Never trusts the payload to change payment status — only the
 * supplier fulfilment state and delivered digital keys.
 */
export async function processEfWebhook(
  db: any,
  rawBody: string,
  headers: Record<string, any>
): Promise<WebhookProcessResult> {
  const cfg = await getEfConfig();
  const verification = verifyEfWebhookSignature(cfg.webhookSecret, rawBody, headers);
  let body: any = null;
  try {
    body = JSON.parse(rawBody || "{}");
  } catch {
    body = null;
  }

  const eventType =
    asString(body?.type || body?.event || body?.event_type || body?.eventType || body?.status, 120) || "unknown";
  const eventId =
    asString(body?.id || body?.event_id || body?.eventId || body?.data?.id, 160) ||
    crypto.createHash("sha256").update(`${eventType}:${rawBody}`).digest("hex");

  const eventsCol = db.collection("supplier_webhook_events");
  try {
    await eventsCol.createIndex({ eventId: 1 }, { unique: true });
  } catch {
    /* ignore */
  }

  const baseRecord = {
    supplier: EF_SUPPLIER,
    eventId,
    eventType,
    signatureOk: verification.ok,
    signatureScheme: verification.scheme || null,
    signatureError: verification.ok ? null : verification.reason || null,
    headers: Object.fromEntries(
      Object.entries(headers || {})
        .filter(([key]) => /^x-|content-type|user-agent/i.test(key))
        .slice(0, 20)
    ),
    rawBody: rawBody.slice(0, 100_000),
    receivedAt: new Date(),
  };

  if (!verification.ok) {
    try {
      await eventsCol.insertOne({ ...baseRecord, status: "rejected", error: verification.reason });
    } catch {
      /* duplicate rejection is fine */
    }
    await logSupplierApi(db, {
      action: "webhook_rejected",
      ok: false,
      error: verification.reason || "signature verification failed",
    });
    return {
      ok: false,
      eventId,
      eventType,
      error: verification.reason || "Signature verification failed.",
      httpStatus: cfg.webhookSecret ? 401 : 503,
    };
  }

  try {
    await eventsCol.insertOne({ ...baseRecord, status: "received" });
  } catch (err: any) {
    if (err?.code === 11000) {
      return { ok: true, duplicate: true, eventId, eventType, httpStatus: 200 };
    }
    return { ok: false, eventId, eventType, error: "Could not record webhook event.", httpStatus: 500 };
  }

  if (!body) {
    await eventsCol.updateOne({ eventId }, { $set: { status: "invalid_payload", error: "Body is not valid JSON." } });
    return { ok: false, eventId, eventType, error: "Body is not valid JSON.", httpStatus: 400 };
  }

  const supplierOrderId = firstString(body, ["order_id", "orderId", "reference_id"]) || firstString(body?.order, ["id", "order_id"]);
  const orderNumber =
    firstString(body, ["reference", "external_reference", "externalOrderId", "merchant_reference"]) ||
    firstString(body?.order, ["reference", "external_reference"]) ||
    firstString(body?.data, ["reference", "external_reference"]);

  const supplierStatus = (
    firstString(body, ["status", "order_status", "state"]) ||
    firstString(body?.order, ["status", "state"]) ||
    eventType
  ).toLowerCase();
  const mapped = mapSupplierStatus(supplierStatus);

  // Locate the supplier order + PlayBeat order (supplier id first, reference second).
  let supplierOrder: any = null;
  if (supplierOrderId) {
    supplierOrder = await db.collection("supplier_orders").findOne({ supplier: EF_SUPPLIER, supplierOrderId });
  }
  if (!supplierOrder && orderNumber) {
    supplierOrder = await db.collection("supplier_orders").findOne({ supplier: EF_SUPPLIER, orderNumber });
  }
  const resolvedOrderNumber = orderNumber || supplierOrder?.orderNumber || "";
  let order: any = null;
  if (resolvedOrderNumber) {
    order = await db.collection("orders").findOne({ orderNumber: resolvedOrderNumber });
  }

  const keys = extractWebhookKeys(body);
  let keysDelivered = 0;
  const now = new Date();

  if (supplierOrder) {
    await db.collection("supplier_orders").updateOne(
      { _id: supplierOrder._id },
      {
        $set: {
          status: mapped,
          supplierStatus,
          supplierOrderId: supplierOrderId || supplierOrder.supplierOrderId || null,
          lastEventId: eventId,
          lastEventType: eventType,
          updatedAt: now,
        },
      }
    );
  } else if (supplierOrderId) {
    // Unknown supplier order — record it for support, do not invent a link.
    await db.collection("supplier_orders").insertOne({
      supplier: EF_SUPPLIER,
      orderNumber: resolvedOrderNumber || null,
      supplierOrderId,
      status: mapped,
      supplierStatus,
      unmatched: true,
      lastEventId: eventId,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (order) {
    const orderUpdate: Record<string, any> = {
      supplierStatus: mapped,
      supplierStatusRaw: supplierStatus,
      supplierUpdatedAt: now,
      ...(supplierOrderId ? { supplierOrderId } : {}),
    };

    if (keys.length) {
      const items = Array.isArray(order.items) ? [...order.items] : [];
      const unassigned: string[] = [];
      for (const entry of keys) {
        let targetIndex = -1;
        if (entry.sku || entry.productId) {
          targetIndex = items.findIndex((it: any) => {
            const candidates = [it?.sku, it?.productId, it?.supplierSku, it?.supplierProductId]
              .filter(Boolean)
              .map((v: any) => String(v).toLowerCase());
            return (
              (entry.sku && candidates.includes(String(entry.sku).toLowerCase())) ||
              (entry.productId && candidates.includes(String(entry.productId).toLowerCase()))
            );
          });
        }
        if (targetIndex < 0 && typeof entry.index === "number" && items[entry.index]) targetIndex = entry.index;
        if (targetIndex < 0) {
          // Single digital line → safe to assign.
          if (items.length === 1) targetIndex = 0;
        }
        if (targetIndex >= 0) {
          const item = { ...items[targetIndex] };
          item.licenseKeys = Array.from(new Set([...(Array.isArray(item.licenseKeys) ? item.licenseKeys : []), entry.key]));
          item.licenseSource = "supplier-api";
          item.deliveryStatus = "keys_assigned";
          items[targetIndex] = item;
          keysDelivered++;
        } else {
          unassigned.push(entry.key);
        }
      }
      orderUpdate.items = items;
      orderUpdate.licenseKeysDelivered = Array.from(
        new Set([...(Array.isArray(order.licenseKeysDelivered) ? order.licenseKeysDelivered : []), ...keys.map((k) => k.key)])
      );
      orderUpdate.deliveryStatus = "keys_assigned";
      if (unassigned.length) orderUpdate.supplierUnassignedKeys = unassigned;
    } else if (mapped === "completed" && !Array.isArray(order.licenseKeysDelivered)) {
      // Completed without keys — never fabricate a key. Flag for support.
      orderUpdate.supplierDeliveryNote = "Supplier reported completion without key payload — support review required.";
    }

    await db.collection("orders").updateOne({ _id: order._id }, { $set: orderUpdate });

    try {
      await db.collection("delivery_events").insertOne({
        orderNumber: order.orderNumber,
        userId: order.userId || null,
        type: "supplier_webhook",
        supplier: EF_SUPPLIER,
        eventId,
        eventType,
        status: mapped,
        keysDelivered,
        at: now,
      });
    } catch {
      /* non-blocking */
    }

    if (keysDelivered > 0) {
      try {
        await db.collection("customer_notifications").insertOne({
          userId: order.userId || null,
          type: "order_delivered",
          orderNumber: order.orderNumber,
          title: `Your order ${order.orderNumber} is ready`,
          body: "Your supplier-delivered digital keys are now available in Account → Orders.",
          read: false,
          createdAt: now,
        });
      } catch {
        /* non-blocking */
      }
    }
  }

  await eventsCol.updateOne(
    { eventId },
    {
      $set: {
        status: order ? "processed" : "unmatched",
        orderNumber: resolvedOrderNumber || null,
        supplierOrderId: supplierOrderId || null,
        mappedStatus: mapped,
        keysDelivered,
        processedAt: new Date(),
      },
    }
  );

  await logSupplierApi(db, {
    action: "webhook_processed",
    ok: true,
    request: { eventId, eventType, orderNumber: resolvedOrderNumber },
    response: { mapped, keysDelivered, matched: Boolean(order) },
  });

  return {
    ok: true,
    eventId,
    eventType,
    matched: Boolean(order),
    orderNumber: resolvedOrderNumber || undefined,
    status: mapped,
    keysDelivered,
    httpStatus: 200,
  };
}

// ---------------------------------------------------------------------------
// Admin read helpers
// ---------------------------------------------------------------------------
export async function efOverview(db: any) {
  const [total, active, outOfStock, synced, lastSync, pendingSupplier, failedSupplier, webhookCount] =
    await Promise.all([
      db.collection("products").countDocuments({ supplier: EF_SUPPLIER }),
      db.collection("products").countDocuments({ supplier: EF_SUPPLIER, active: { $ne: false } }),
      db.collection("products").countDocuments({ supplier: EF_SUPPLIER, supplierAvailable: false }),
      db.collection("supplier_products").countDocuments({ supplier: EF_SUPPLIER }),
      db.collection("supplier_sync_logs").findOne({ supplier: EF_SUPPLIER }, { sort: { at: -1 } }),
      db.collection("supplier_orders").countDocuments({ supplier: EF_SUPPLIER, status: { $in: ["submitted", "processing"] } }),
      db.collection("supplier_orders").countDocuments({ supplier: EF_SUPPLIER, status: "failed" }),
      db.collection("supplier_webhook_events").countDocuments({ supplier: EF_SUPPLIER }),
    ]);
  return {
    totalProducts: total,
    activeProducts: active,
    unavailableProducts: outOfStock,
    syncedProducts: synced,
    pendingSupplierOrders: pendingSupplier,
    failedSupplierOrders: failedSupplier,
    webhookEvents: webhookCount,
    lastSync: lastSync || null,
  };
}
