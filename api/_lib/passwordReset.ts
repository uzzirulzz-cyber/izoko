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
//
// The shared one-time-token primitives live in api/_lib/tokens.ts.

import { OneTimeTokenStore, hashToken, generateToken, isTokenShape } from "./tokens.js";

export const RESET_TOKEN_TTL_MINUTES = 30;

export const RESET_TOKEN_COLLECTION = "password_reset_tokens";

const store = new OneTimeTokenStore(RESET_TOKEN_COLLECTION);

/** SHA-256 digest of the raw token — the only form we ever persist. */
export function hashResetToken(raw: string): string {
  return hashToken(raw);
}

/** 256 bits of cryptographic randomness, URL-safe. */
export function generateResetToken(): string {
  return generateToken();
}

/** Shape guard — a malformed token never reaches the database. */
export function isResetTokenShape(raw: string): boolean {
  return isTokenShape(raw);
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
  return store.issue(db, user, RESET_TOKEN_TTL_MINUTES, requestIp);
}

export type ResetTokenLookup =
  | { ok: true; doc: any }
  | { ok: false; reason: "malformed" | "not_found" | "expired" | "used" | "revoked" };

/**
 * Inspect a reset token WITHOUT consuming it — used by the reset page so it can
 * tell the customer whether the link is still usable.
 */
export async function peekResetToken(db: any, raw: string): Promise<ResetTokenLookup> {
  return store.peek(db, raw);
}

/**
 * Redeem a reset token. The conditional update is the single-use guarantee —
 * only one concurrent request can ever match the document.
 */
export async function consumeResetToken(db: any, raw: string): Promise<ResetTokenLookup> {
  return store.consume(db, raw);
}
