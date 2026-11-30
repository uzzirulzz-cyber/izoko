// Password-reset tokens — single-use, expiring, and hashed at rest.
//
// Security model
// --------------
//   • The RAW token only ever exists in the reset link we hand to the account
//     owner. MongoDB stores nothing but its SHA-256 digest, so a database dump
//     (or a leaked backup) cannot be replayed as a working reset link.
//   • Tokens are SINGLE-USE. Redemption is a conditional findOneAndUpdate on
//     { tokenHash, usedAt: null, revokedAt: null, expiresAt > now }, so two
//     concurrent requests can never both succeed — Mongo guarantees that only
//     one update matches the document.
//   • Tokens expire after RESET_TOKEN_TTL_MINUTES and are physically removed
//     by a MongoDB TTL index on `expiresAt`.
//   • Issuing a new token revokes every outstanding token for that account, so
//     only the most recent link works.
//   • A successful reset bumps the account's session epoch (authVersion),
//     which invalidates every JWT issued before the reset — see
//     requireUser() in api/_lib/auth.ts.

import { createHash, randomBytes } from "crypto";

export const RESET_TOKEN_TTL_MINUTES = 30;

const RESET_TOKEN_COLLECTION = "password_reset_tokens";

/** SHA-256 digest of the raw token — the only form we ever persist. */
export function hashResetToken(raw: string): string {
  return createHash("sha256").update(String(raw)).digest("hex");
}

/** 256 bits of cryptographic randomness, URL-safe. */
export function generateResetToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Shape guard — a malformed token never reaches the database. */
export function isResetTokenShape(raw: string): boolean {
  return /^[A-Za-z0-9_-]{32,128}$/.test(String(raw || ""));
}

let indexesReady = false;

async function ensureIndexes(db: any): Promise<void> {
  if (indexesReady) return;
  try {
    const col = db.collection(RESET_TOKEN_COLLECTION);
    await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await col.createIndex({ userId: 1 });
    await col.createIndex({ tokenHash: 1 }, { unique: true, sparse: true });
  } catch {
    /* indexes may already exist (or the deployment forbids index creation) */
  }
  indexesReady = true;
}

export interface IssuedResetToken {
  token: string;
  expiresAt: Date;
}

/**
 * Issue a fresh reset token for an account. Any previously issued, unused
 * token for the same account is revoked first.
 */
export async function issueResetToken(
  db: any,
  user: { _id: any; email?: string },
  requestIp?: string
): Promise<IssuedResetToken> {
  await ensureIndexes(db);
  const col = db.collection(RESET_TOKEN_COLLECTION);
  const userId = String(user._id);

  await col.updateMany(
    { userId, usedAt: null, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  const token = generateResetToken();
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60_000);

  await col.insertOne({
    userId,
    email: String(user.email || "").toLowerCase(),
    tokenHash: hashResetToken(token),
    createdAt: new Date(),
    expiresAt,
    usedAt: null,
    revokedAt: null,
    requestIp: String(requestIp || ""),
  });

  return { token, expiresAt };
}

export type ResetTokenLookup =
  | { ok: true; doc: any }
  | { ok: false; reason: "malformed" | "not_found" | "expired" | "used" | "revoked" };

/**
 * Inspect a reset token WITHOUT consuming it — used by the reset page so it can
 * tell the customer whether the link is still usable.
 */
export async function peekResetToken(db: any, raw: string): Promise<ResetTokenLookup> {
  if (!isResetTokenShape(raw)) return { ok: false, reason: "malformed" };
  await ensureIndexes(db);
  const doc = await db.collection(RESET_TOKEN_COLLECTION).findOne({ tokenHash: hashResetToken(raw) });
  if (!doc) return { ok: false, reason: "not_found" };
  if (doc.usedAt) return { ok: false, reason: "used" };
  if (doc.revokedAt) return { ok: false, reason: "revoked" };
  if (!doc.expiresAt || new Date(doc.expiresAt).getTime() <= Date.now()) {
    return { ok: false, reason: "expired" };
  }
  return { ok: true, doc };
}

/**
 * Redeem a reset token. The conditional update is the single-use guarantee —
 * only one caller can ever match the document.
 */
export async function consumeResetToken(db: any, raw: string): Promise<ResetTokenLookup> {
  if (!isResetTokenShape(raw)) return { ok: false, reason: "malformed" };
  await ensureIndexes(db);
  const now = new Date();
  const res: any = await db.collection(RESET_TOKEN_COLLECTION).findOneAndUpdate(
    {
      tokenHash: hashResetToken(raw),
      usedAt: null,
      revokedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
    { returnDocument: "before" }
  );
  const doc = res?.tokenHash ? res : res?.value;
  if (!doc) {
    // Nothing matched — work out WHY so the caller can say something useful.
    const why = await peekResetToken(db, raw);
    return why.ok ? { ok: false, reason: "used" } : why;
  }
  return { ok: true, doc };
}
