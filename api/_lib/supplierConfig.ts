// Supplier runtime configuration — DB-backed, encrypted at rest.
//
// WHY: the Electronic First Partner API key and webhook signing secret must be
// editable by administrators without a redeploy, while never being exposed to
// the browser or committed to this public repository. The pattern mirrors
// api/_lib/gatewayConfig.ts: AES-256-GCM encrypted with a key derived from
// SESSION_SECRET, masked reads only, env vars as the bootstrap fallback.
//
// Collection: supplier_config (one doc per supplier)
//   { key: "electronic_first", apiKeyEnc, webhookSecretEnc, apiBase,
//     authHeader, authScheme, markupPercent, fxRate, supplierCurrency,
//     enabled, autoSync, endpoints: {...}, updatedBy, updatedAt, createdAt }
//
// Endpoint paths: Electronic First distributes the authoritative Partner API
// reference + Postman collection to approved partners. The defaults below are
// a conventional REST layout and MUST be confirmed in the Partner Hub before
// live ordering. They are configurable per-environment (and from the admin
// panel) so no code change is needed once the approved paths are known.

import crypto from "crypto";
import { getDb } from "./mongo.js";
import { SESSION_SECRET, PUBLIC_SITE_URL } from "./config.js";

const COLL = "supplier_config";
const AUDIT_COLL = "supplier_config_audit";
export const EF_KEY = "electronic_first";
const CACHE_MS = 30_000;

export const DEFAULT_EF_ENDPOINTS = {
  products: "/v1/products",
  order: "/v1/orders",
  orderStatus: "/v1/orders/{id}",
  balance: "/v1/account/balance",
};

export interface EfRuntimeConfig {
  apiKey: string;
  webhookSecret: string;
  apiBase: string;
  authHeader: string;
  authScheme: string;
  markupPercent: number;
  fxRate: number;
  supplierCurrency: string;
  storeCurrency: string;
  enabled: boolean;
  autoSync: boolean;
  autoFulfill: boolean;
  autoDeactivateMissing: boolean;
  maxProducts: number;
  endpoints: typeof DEFAULT_EF_ENDPOINTS;
  webhookUrl: string;
  sources: Record<string, "database" | "environment" | "default">;
  updatedBy?: string | null;
  updatedAt?: Date | null;
}

export interface EfConfigPatch {
  apiKey?: string;
  webhookSecret?: string;
  apiBase?: string;
  authHeader?: string;
  authScheme?: string;
  markupPercent?: number | string;
  fxRate?: number | string;
  supplierCurrency?: string;
  storeCurrency?: string;
  enabled?: boolean;
  autoSync?: boolean;
  autoFulfill?: boolean;
  autoDeactivateMissing?: boolean;
  maxProducts?: number | string;
  endpoints?: Partial<typeof DEFAULT_EF_ENDPOINTS>;
  clear?: string[];
}

// ---------------------------------------------------------------------------
// AES-256-GCM — key derived from SESSION_SECRET (server-side only).
// Payload format: v1.<iv b64>.<authTag b64>.<ciphertext b64>
// ---------------------------------------------------------------------------
function encryptionKey(): Buffer | null {
  if (!SESSION_SECRET) return null; // fail-closed: no key material
  return crypto.createHash("sha256").update(`playbeat:supplier:v1:${SESSION_SECRET}`).digest();
}

function encryptSecret(plain: string): string | null {
  const key = encryptionKey();
  if (!key || !plain) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64")}.${tag.toString("base64")}.${ciphertext.toString("base64")}`;
}

function decryptSecret(payload: any): string {
  const key = encryptionKey();
  if (!key || !payload || typeof payload !== "string") return "";
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return "";
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(parts[1], "base64"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64"));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64")), decipher.final()]).toString("utf8");
  } catch {
    // wrong SESSION_SECRET (rotated?) or corrupted payload — treat as unset
    return "";
  }
}

/** "••••1234" style mask — safe to return to the admin UI. */
export function maskSupplierSecret(value: string): string {
  if (!value) return "";
  const tail = value.slice(-4);
  return `${"•".repeat(Math.min(12, Math.max(4, value.length - 4)))}${tail}`;
}

function envDefaults() {
  return {
    apiKey: process.env.ELECTRONIC_FIRST_API_KEY || "",
    webhookSecret: process.env.ELECTRONIC_FIRST_WEBHOOK_SECRET || "",
    apiBase: (process.env.ELECTRONIC_FIRST_API_BASE || "").replace(/\/+$/, ""),
    authHeader: (process.env.ELECTRONIC_FIRST_AUTH_HEADER || "X-API-Key").trim(),
    authScheme: (process.env.ELECTRONIC_FIRST_AUTH_SCHEME || "").trim(),
    markupPercent: Number(process.env.ELECTRONIC_FIRST_MARKUP_PERCENT || 20),
    fxRate: Number(process.env.ELECTRONIC_FIRST_FX_RATE || 0),
    supplierCurrency: (process.env.ELECTRONIC_FIRST_CURRENCY || "USD").toUpperCase(),
    storeCurrency: (process.env.ELECTRONIC_FIRST_STORE_CURRENCY || "PKR").toUpperCase(),
    maxProducts: Number(process.env.ELECTRONIC_FIRST_MAX_PRODUCTS || 1000),
  };
}

function cleanNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1" || value === 1) return true;
  if (value === "false" || value === "0" || value === 0) return false;
  return fallback;
}

// ---------------------------------------------------------------------------
// Runtime resolution (DB override → env fallback), cached ~30s per instance.
// ---------------------------------------------------------------------------
let cache: { at: number; value: EfRuntimeConfig } | null = null;

export async function getEfConfig(): Promise<EfRuntimeConfig> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;

  const env = envDefaults();
  let dbDoc: any = null;
  try {
    const db = await getDb();
    dbDoc = await db.collection(COLL).findOne({ key: EF_KEY });
  } catch {
    // DB unavailable → env fallback, fail-closed for anything unset
  }

  const pick = (dbVal: string, envVal: string) => (dbVal ? dbVal : envVal);
  const apiKey = pick(decryptSecret(dbDoc?.apiKeyEnc), env.apiKey);
  const webhookSecret = pick(decryptSecret(dbDoc?.webhookSecretEnc), env.webhookSecret);
  const endpoints = { ...DEFAULT_EF_ENDPOINTS, ...(dbDoc?.endpoints || {}) };

  const value: EfRuntimeConfig = {
    apiKey,
    webhookSecret,
    apiBase: pick(dbDoc?.apiBase, env.apiBase),
    authHeader: pick(dbDoc?.authHeader, env.authHeader) || "X-API-Key",
    authScheme: dbDoc?.authScheme !== undefined ? String(dbDoc.authScheme) : env.authScheme,
    markupPercent: cleanNumber(dbDoc?.markupPercent, env.markupPercent, 0, 500),
    fxRate: cleanNumber(dbDoc?.fxRate, env.fxRate, 0, 1_000_000),
    supplierCurrency: (dbDoc?.supplierCurrency || env.supplierCurrency).toUpperCase(),
    storeCurrency: (dbDoc?.storeCurrency || env.storeCurrency).toUpperCase(),
    enabled: cleanBool(dbDoc?.enabled, false),
    autoSync: cleanBool(dbDoc?.autoSync, false),
    autoFulfill: cleanBool(dbDoc?.autoFulfill, true),
    autoDeactivateMissing: cleanBool(dbDoc?.autoDeactivateMissing, false),
    maxProducts: Math.floor(cleanNumber(dbDoc?.maxProducts, env.maxProducts, 1, 5000)),
    endpoints,
    webhookUrl: `${PUBLIC_SITE_URL.replace(/\/+$/, "")}/webhooks/electronic-first`,
    sources: {
      apiKey: dbDoc?.apiKeyEnc ? "database" : env.apiKey ? "environment" : "default",
      webhookSecret: dbDoc?.webhookSecretEnc ? "database" : env.webhookSecret ? "environment" : "default",
      apiBase: dbDoc?.apiBase ? "database" : env.apiBase ? "environment" : "default",
      markupPercent: dbDoc?.markupPercent !== undefined ? "database" : "environment",
      fxRate: dbDoc?.fxRate !== undefined ? "database" : "environment",
      endpoints: dbDoc?.endpoints ? "database" : "default",
    },
    updatedBy: dbDoc?.updatedBy || null,
    updatedAt: dbDoc?.updatedAt || null,
  };

  cache = { at: Date.now(), value };
  return value;
}

/** Masked, UI-safe status snapshot (no plaintext secrets ever). */
export async function describeEfStatus() {
  const cfg = await getEfConfig();
  return {
    supplier: EF_KEY,
    configured: {
      apiKey: Boolean(cfg.apiKey),
      webhookSecret: Boolean(cfg.webhookSecret),
      apiBase: Boolean(cfg.apiBase),
    },
    masked: {
      apiKey: maskSupplierSecret(cfg.apiKey),
      webhookSecret: maskSupplierSecret(cfg.webhookSecret),
    },
    apiBase: cfg.apiBase,
    authHeader: cfg.authHeader,
    authScheme: cfg.authScheme,
    markupPercent: cfg.markupPercent,
    fxRate: cfg.fxRate,
    supplierCurrency: cfg.supplierCurrency,
    storeCurrency: cfg.storeCurrency,
    enabled: cfg.enabled,
    autoSync: cfg.autoSync,
    autoFulfill: cfg.autoFulfill,
    autoDeactivateMissing: cfg.autoDeactivateMissing,
    maxProducts: cfg.maxProducts,
    endpoints: cfg.endpoints,
    webhookUrl: cfg.webhookUrl,
    sources: cfg.sources,
    updatedBy: cfg.updatedBy,
    updatedAt: cfg.updatedAt,
    // Honesty flag surfaced in the admin UI: the Partner Hub reference is the
    // authority for paths/auth. This deployment cannot claim verification
    // until a connection test succeeds against the real API.
    partnerDocsRequired: true,
  };
}

/**
 * Persist a configuration patch. Secrets are encrypted before storage;
 * empty/undefined secret fields keep their current value, `clear` removes them.
 * Every change is appended to supplier_config_audit (who/when/what — never values).
 */
export async function saveEfConfig(patch: EfConfigPatch, updatedBy: string): Promise<void> {
  const db = await getDb();
  const col = db.collection(COLL);

  const set: Record<string, any> = {};
  const unset: Record<string, any> = {};
  const changed: string[] = [];

  const enc = (dbField: string, patchKey: keyof EfConfigPatch) => {
    if (!(patchKey in (patch as any))) return;
    const trimmed = String(((patch as any)[patchKey] ?? "")).trim();
    const encVal = trimmed ? encryptSecret(trimmed) : null;
    if (trimmed && encVal) {
      set[dbField] = encVal;
      changed.push(dbField);
    }
  };
  enc("apiKeyEnc", "apiKey");
  enc("webhookSecretEnc", "webhookSecret");

  for (const field of patch.clear || []) {
    if (field === "apiKey") { unset.apiKeyEnc = ""; changed.push("apiKey (cleared)"); }
    if (field === "webhookSecret") { unset.webhookSecretEnc = ""; changed.push("webhookSecret (cleared)"); }
  }

  if (typeof patch.apiBase === "string") {
    const cleaned = patch.apiBase.trim().replace(/\/+$/, "");
    if (cleaned && /^https:\/\/.+/i.test(cleaned)) {
      set.apiBase = cleaned;
      changed.push("apiBase");
    } else if (!cleaned) {
      unset.apiBase = "";
      changed.push("apiBase (reset to default)");
    }
  }
  if (typeof patch.authHeader === "string") {
    const cleaned = patch.authHeader.trim();
    if (cleaned && /^[A-Za-z0-9-]{2,64}$/.test(cleaned)) {
      set.authHeader = cleaned;
      changed.push("authHeader");
    }
  }
  if (typeof patch.authScheme === "string") {
    const cleaned = patch.authScheme.trim();
    if (!cleaned || /^[A-Za-z]{2,24}$/.test(cleaned)) {
      set.authScheme = cleaned;
      changed.push("authScheme");
    }
  }
  if (patch.markupPercent !== undefined) {
    set.markupPercent = cleanNumber(patch.markupPercent, 20, 0, 500);
    changed.push("markupPercent");
  }
  if (patch.fxRate !== undefined) {
    set.fxRate = cleanNumber(patch.fxRate, 0, 0, 1_000_000);
    changed.push("fxRate");
  }
  if (typeof patch.supplierCurrency === "string" && /^[A-Za-z]{3}$/.test(patch.supplierCurrency.trim())) {
    set.supplierCurrency = patch.supplierCurrency.trim().toUpperCase();
    changed.push("supplierCurrency");
  }
  if (typeof patch.storeCurrency === "string" && /^[A-Za-z]{3}$/.test(patch.storeCurrency.trim())) {
    set.storeCurrency = patch.storeCurrency.trim().toUpperCase();
    changed.push("storeCurrency");
  }
  for (const key of ["enabled", "autoSync", "autoFulfill", "autoDeactivateMissing"] as const) {
    if (patch[key] !== undefined) {
      set[key] = cleanBool(patch[key], false);
      changed.push(key);
    }
  }
  if (patch.maxProducts !== undefined) {
    set.maxProducts = Math.floor(cleanNumber(patch.maxProducts, 1000, 1, 5000));
    changed.push("maxProducts");
  }
  if (patch.endpoints && typeof patch.endpoints === "object") {
    const next: Record<string, string> = {};
    for (const [key, val] of Object.entries(patch.endpoints)) {
      if (!(key in DEFAULT_EF_ENDPOINTS)) continue;
      const path = String(val || "").trim();
      if (!path) continue;
      if (!path.startsWith("/") || path.length > 200) continue;
      next[key] = path;
    }
    if (Object.keys(next).length) {
      set.endpoints = { ...DEFAULT_EF_ENDPOINTS, ...next };
      changed.push("endpoints");
    }
  }

  if (Object.keys(set).length) {
    set.updatedBy = updatedBy;
    set.updatedAt = new Date();
  }
  const update: any = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;

  if (Object.keys(update).length) {
    await col.updateOne(
      { key: EF_KEY },
      { ...update, $setOnInsert: { key: EF_KEY, createdAt: new Date() } },
      { upsert: true }
    );
  }

  try {
    await db.collection(AUDIT_COLL).insertOne({
      supplier: EF_KEY,
      action: "update",
      changed,
      updatedBy,
      at: new Date(),
    });
  } catch {
    /* audit must never block the save */
  }

  cache = null; // invalidate — next read picks up the new values
}

/** Force the next getEfConfig() to re-read (used after background syncs). */
export function invalidateEfConfigCache(): void {
  cache = null;
}
