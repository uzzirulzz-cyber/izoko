// Shared utilities for Vercel serverless functions
// JWT, cookie parsing, auth verification, response helpers

import type { VercelRequest, VercelResponse } from "@vercel/node";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { SESSION_SECRET, ADMIN_EMAIL, ADMIN_USERNAME, ADMIN_PASSWORD } from "./config.js";
import { getDb } from "./mongo.js";

export interface AuthenticatedRequest extends VercelRequest {
  user?: any;
}

// Parse cookies from Cookie header
export function parseCookies(req: VercelRequest): Record<string, string> {
  const cookieHeader = req.headers?.cookie;
  if (!cookieHeader) return {};
  const cookies: Record<string, string> = {};
  cookieHeader.split(";").forEach((pair: string) => {
    const [k, ...rest] = pair.trim().split("=");
    if (k) cookies[k] = decodeURIComponent(rest.join("="));
  });
  return cookies;
}

// Extract bearer token from Authorization header OR cookie
export function getToken(req: VercelRequest, cookieName = "token"): string | null {
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.split(" ")[1];
  }
  const cookies = parseCookies(req);
  return cookies[cookieName] || null;
}

// Verify user JWT
export function verifyUser(req: AuthenticatedRequest): any | null {
  const token = getToken(req, "token");
  if (!token) return null;
  try {
    return jwt.verify(token, SESSION_SECRET);
  } catch {
    return null;
  }
}

// Verify admin JWT (must have role === "admin" (super admin) or "staff" (employee))
export function verifyAdmin(req: AuthenticatedRequest): any | null {
  const token = getToken(req, "adminToken");
  if (!token) return null;
  try {
    const decoded: any = jwt.verify(token, SESSION_SECRET);
    if (decoded.role !== "admin" && decoded.role !== "staff") return null;
    return decoded;
  } catch {
    return null;
  }
}

// Check whether the verified admin token belongs to a SUPER admin (not employee staff)
export function isSuperAdmin(admin: any): boolean {
  return Boolean(admin && admin.role === "admin");
}

/**
 * Middleware-style guard for CUSTOMER routes.
 *
 * ⚠️ ALWAYS `await requireUser(...)` — the guard is asynchronous because it
 * checks the account's session epoch against the database. Calling it without
 * `await` yields a truthy Promise and silently disables the auth check.
 *
 * Verifies the JWT and then checks the account's session epoch against the
 * token's `ver` claim. When a password is reset the epoch is bumped, so every
 * session issued before the reset is rejected with 401 — the customer is
 * signed out everywhere, which is the expected behaviour after a credential
 * change.
 *
 * Tokens minted before this feature existed carry no `ver` claim and are
 * treated as epoch 0, matching the default on the user document.
 */
export async function requireUser(
  req: AuthenticatedRequest,
  res: VercelResponse,
  injectedDb?: any
): Promise<any | null> {
  const user = verifyUser(req);
  if (!user) {
    res.status(401).json({ success: false, error: "Authentication required" });
    return null;
  }
  try {
    if (!ObjectId.isValid(String(user.id))) {
      res.status(401).json({ success: false, error: "Invalid session — please sign in again." });
      return null;
    }
    const db = injectedDb || (await getDb());
    const account = await db
      .collection("users")
      .findOne({ _id: new ObjectId(String(user.id)) }, { projection: { authVersion: 1 } });
    if (!account) {
      res.status(401).json({ success: false, error: "Account no longer exists." });
      return null;
    }
    const currentEpoch = Number(account.authVersion || 0);
    const tokenEpoch = Number(user.ver || 0);
    if (currentEpoch !== tokenEpoch) {
      res.status(401).json({
        success: false,
        error: "Your session has expired — please sign in again.",
        code: "session_revoked",
      });
      return null;
    }
  } catch (err: any) {
    // Fail CLOSED: without the epoch check a revoked session could slip
    // through during a database hiccup.
    console.error("session epoch check failed:", err?.message);
    res.status(503).json({ success: false, error: "Authentication unavailable — please try again." });
    return null;
  }
  req.user = user;
  return user;
}

// Middleware-style: returns 403 if not admin (staff or super admin both allowed)
export function requireAdmin(req: AuthenticatedRequest, res: VercelResponse): any | null {
  const admin = verifyAdmin(req);
  if (!admin) {
    res.status(401).json({ success: false, error: "Admin authentication required" });
    return null;
  }
  req.user = admin;
  return admin;
}

// Middleware-style: returns 403 unless token belongs to the SUPER admin
export function requireSuperAdmin(req: AuthenticatedRequest, res: VercelResponse): any | null {
  const admin = verifyAdmin(req);
  if (!admin) {
    res.status(401).json({ success: false, error: "Admin authentication required" });
    return null;
  }
  if (!isSuperAdmin(admin)) {
    res
      .status(403)
      .json({ success: false, error: "Super administrator privileges required for this action." });
    return null;
  }
  req.user = admin;
  return admin;
}

// Set HTTP-only cookie via Set-Cookie header
export function setCookie(
  res: VercelResponse,
  name: string,
  value: string,
  options: {
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: "strict" | "lax" | "none";
    maxAge?: number; // seconds
    path?: string;
  } = {}
): void {
  const {
    httpOnly = true,
    secure = process.env.NODE_ENV === "production",
    sameSite = "lax",
    maxAge,
    path = "/",
  } = options;

  const parts: string[] = [`${name}=${encodeURIComponent(value)}`];
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  parts.push(`SameSite=${sameSite}`);
  if (typeof maxAge === "number") parts.push(`Max-Age=${maxAge}`);
  parts.push(`Path=${path}`);

  // Append (don't overwrite) so multiple cookies can be set
  const existing = res.getHeader("Set-Cookie");
  if (Array.isArray(existing)) {
    res.setHeader("Set-Cookie", [...existing, parts.join("; ")]);
  } else if (typeof existing === "string") {
    res.setHeader("Set-Cookie", [existing, parts.join("; ")]);
  } else {
    res.setHeader("Set-Cookie", parts.join("; "));
  }
}

export function clearCookie(res: VercelResponse, name: string): void {
  setCookie(res, name, "", { maxAge: 0 });
}

// Hash password
export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Sign user JWT
//
// `ver` is the account's SESSION EPOCH (users.authVersion). It is bumped every
// time the password is changed (including via a password reset), which
// invalidates every JWT minted before the change — a stateless token cannot
// otherwise be revoked.
export function signUserToken(user: {
  id: string;
  email: string;
  role?: string;
  authority?: string;
  permissions?: string[];
  ver?: number;
}): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role || "user",
      authority: user.authority || null,
      permissions: Array.isArray(user.permissions) ? user.permissions : [],
      ver: Number.isFinite(Number(user.ver)) ? Number(user.ver) : 0,
    },
    SESSION_SECRET,
    {
      expiresIn: "30d",
    }
  );
}

// Sign admin JWT
export function signAdminToken(
  admin: { email: string; name: string; authority?: string; permissions?: string[] }
): string {
  return jwt.sign(
    {
      email: admin.email,
      role: "admin",
      name: admin.name,
      authority: admin.authority || null,
      permissions: Array.isArray(admin.permissions) ? admin.permissions : [],
    },
    SESSION_SECRET,
    { expiresIn: "7d" }
  );
}

// Verify admin env credentials
export function isAdminCredentials(identifier: string, password: string): boolean {
  const supplied = identifier.toLowerCase().trim();
  return Boolean(ADMIN_PASSWORD) &&
    (supplied === ADMIN_USERNAME.toLowerCase().trim() || supplied === ADMIN_EMAIL.toLowerCase().trim()) &&
    password === ADMIN_PASSWORD;
}

// ---------------------------------------------------------------------------
// POWER AUTHORITIES — Admin / Manager / Supervisor / IT hierarchy
//
// Stacked on top of the role system:
//   • role "admin"  → super administrator (env credentials)        rank 4
//   • role "staff"  + authority "admin"      → Administrator       rank 3
//   • role "staff"  + authority "manager"    → Manager             rank 2
//   • role "staff"  + authority "supervisor" → Supervisor          rank 1
//   • role "staff"  + authority "it"         → IT — Payment Gateway rank 0
//     (staff accounts created before this field existed default to supervisor)
//
// IT (rank 0) deliberately sits BELOW every other authority: it cannot pass
// any requireAuthority(...) check (supervisor needs rank 1+). Its ONLY extra
// capability is the payment-gateway configuration panel, guarded separately
// by requireGatewayTech() — see api/admin gateway-* routes.
// ---------------------------------------------------------------------------
export type Authority = "supervisor" | "finance" | "manager" | "admin" | "it";

export const AUTHORITY_RANK: Record<string, number> = {
  it: 0,
  supervisor: 1,
  finance: 1,
  manager: 2,
  admin: 3,
};

export const AUTHORITY_LABELS: Record<string, string> = {
  admin: "Administrator",
  manager: "Manager",
  supervisor: "Supervisor",
  finance: "Finance — Payments & Invoices",
  it: "IT — Payment Gateway",
  super_admin: "Super Administrator",
};

/** Effective authority rank of a verified admin token. */
export function authorityRank(admin: any): number {
  if (!admin) return 0;
  if (admin.role === "admin") return 4; // super administrator
  // NB: must not be `|| 1` — IT's rank is legitimately 0 (lowest).
  const r = AUTHORITY_RANK[admin.authority];
  return r === undefined ? 1 : r; // unknown authority → treated as supervisor
}

/** Can this verified admin perform actions at the given minimum level? */
export function hasAuthority(admin: any, min: Authority): boolean {
  return authorityRank(admin) >= AUTHORITY_RANK[min];
}

/** Is this verified admin an IT-scoped account (Payment Gateway panel only)? */
export function isItScoped(admin: any): boolean {
  return Boolean(admin && admin.role !== "admin" && admin.authority === "it");
}

/** Normalize an incoming authority value. */
export function normalizeAuthority(value: any): Authority {
  const v = String(value || "").toLowerCase();
  if (
    v === "admin" ||
    v === "manager" ||
    v === "supervisor" ||
    v === "finance" ||
    v === "it"
  )
    return v as Authority;
  return "supervisor";
}

// ---------------------------------------------------------------------------
// MODULE PERMISSIONS — granular, per-account access control stacked on top of
// the authority hierarchy. A staff account may carry an explicit `permissions`
// array (stored on the users doc + embedded in the JWT); when the array is
// empty the authority's default kit applies. Super administrators (role
// "admin") always pass every permission check.
// ---------------------------------------------------------------------------
export const MODULE_PERMISSIONS = [
  "products",
  "inventory",
  "orders",
  "customers",
  "support",
  "coupons",
  "cms",
  "reviews",
  "analytics",
  "payments",
  "invoices",
  "refunds",
  "staff",
  "audit",
] as const;

export type ModulePermission = (typeof MODULE_PERMISSIONS)[number];

/** Default permission kits per authority tier (RBAC mapping). */
export const DEFAULT_PERMISSIONS: Record<string, string[]> = {
  admin: [
    "products", "inventory", "orders", "customers", "support",
    "coupons", "cms", "reviews", "analytics", "audit",
  ],
  manager: ["products", "inventory", "orders", "coupons"],
  supervisor: ["customers", "support", "reviews"],
  finance: ["payments", "invoices", "refunds", "analytics", "audit"],
  it: [], // gateway config only (requireGatewayTech — separate door)
  super_admin: ["*"],
};

/** All permissions this admin token effectively holds (super admin → ["*"]). */
export function effectivePermissions(admin: any): string[] {
  if (!admin) return [];
  if (admin.role === "admin") return ["*"];
  const explicit = Array.isArray(admin.permissions) ? admin.permissions.filter(Boolean) : [];
  if (explicit.length) return explicit.map(String);
  return DEFAULT_PERMISSIONS[admin.authority] || DEFAULT_PERMISSIONS.supervisor;
}

/** Does this verified admin hold the given module permission? */
export function hasPermission(admin: any, perm: string): boolean {
  if (!admin) return false;
  if (admin.role === "admin") return true; // super administrator — everything
  const perms = effectivePermissions(admin);
  if (perms.includes("*")) return true;
  return perms.includes(String(perm));
}

/**
 * Middleware-style guard for module-scoped admin endpoints. Authenticates the
 * admin token first (401), then checks the module permission (403).
 */
export function requirePermission(
  req: AuthenticatedRequest,
  res: VercelResponse,
  perm: string
): any | null {
  const admin = verifyAdmin(req);
  if (!admin) {
    res.status(401).json({ success: false, error: "Admin authentication required" });
    return null;
  }
  if (!hasPermission(admin, perm)) {
    res.status(403).json({
      success: false,
      error: `The "${perm}" permission is required for this action and your account does not have it.`,
      requiredPermission: perm,
    });
    return null;
  }
  req.user = admin;
  return admin;
}

/**
 * Payment-gateway configuration guard: super administrator, an Administrator-
 * authority staff member, or an IT authority account. IT accounts have rank 0
 * so they fail every OTHER requireAuthority check — this is their only door.
 */
export function canConfigureGateway(admin: any): boolean {
  if (!admin) return false;
  if (admin.role === "admin") return true; // super administrator
  if (admin.authority === "it") return true;
  return authorityRank(admin) >= AUTHORITY_RANK.admin;
}

/** Middleware-style guard for the /api/admin/gateway-* routes. */
export function requireGatewayTech(req: AuthenticatedRequest, res: VercelResponse): any | null {
  const admin = verifyAdmin(req);
  if (!admin) {
    res.status(401).json({ success: false, error: "Admin authentication required" });
    return null;
  }
  if (!canConfigureGateway(admin)) {
    res.status(403).json({
      success: false,
      error: "Payment Gateway access requires IT or Administrator authority.",
    });
    return null;
  }
  req.user = admin;
  return admin;
}

// Middleware-style: requires admin with at least the given authority level.
// Super administrators always pass. Returns 403 with a clear message on failure.
export function requireAuthority(
  req: AuthenticatedRequest,
  res: VercelResponse,
  min: Authority
): any | null {
  const admin = verifyAdmin(req);
  if (!admin) {
    res.status(401).json({ success: false, error: "Admin authentication required" });
    return null;
  }
  if (!hasAuthority(admin, min)) {
    const needed = AUTHORITY_LABELS[min] || min;
    res.status(403).json({
      success: false,
      error: `${needed} authority or higher is required for this action.`,
    });
    return null;
  }
  req.user = admin;
  return admin;
}

/**
 * Staff-management guard: super administrator OR a staff account carrying
 * the "admin" (Administrator) power authority may manage staff accounts.
 */
export function requireStaffAuthority(req: AuthenticatedRequest, res: VercelResponse): any | null {
  const admin = verifyAdmin(req);
  if (!admin) {
    res.status(401).json({ success: false, error: "Admin authentication required" });
    return null;
  }
  if (!isSuperAdmin(admin) && admin.authority !== "admin") {
    res
      .status(403)
      .json({ success: false, error: "Administrator authority is required to manage staff accounts." });
    return null;
  }
  req.user = admin;
  return admin;
}

// CORS + JSON helpers
export function setCorsHeaders(res: VercelResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export function jsonOk(res: VercelResponse, data: any, status = 200) {
  setCorsHeaders(res);
  res.status(status).json(data);
}

export function jsonError(res: VercelResponse, error: string, status = 500) {
  setCorsHeaders(res);
  res.status(status).json({ success: false, error });
}

// Handle OPTIONS preflight
export function handleOptions(req: VercelRequest, res: VercelResponse): boolean {
  if (req.method === "OPTIONS") {
    setCorsHeaders(res);
    res.status(204).end();
    return true;
  }
  return false;
}
