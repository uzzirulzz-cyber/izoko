// Email-verification tokens — single-use, expiring, and hashed at rest.
//
// Same guarantees as the password-reset flow (see api/_lib/tokens.ts): the raw
// token lives only in the link, MongoDB stores only its SHA-256 digest, and
// redemption is a conditional update so exactly one request can win.
//
// Verification links live longer than reset links (24 hours vs 30 minutes)
// because the customer may not see the email immediately.
//
// NOTE: verification is deliberately NOT a hard gate. Unverified accounts keep
// full access — the platform only reports the status honestly so the customer
// (and support) can see it. Locking an existing customer out of their account
// would be a regression, not a security win.

import { OneTimeTokenStore } from "./tokens.js";

export const VERIFICATION_TOKEN_TTL_MINUTES = 60 * 24;

export const VERIFICATION_TOKEN_COLLECTION = "email_verification_tokens";

const store = new OneTimeTokenStore(VERIFICATION_TOKEN_COLLECTION);

export interface IssuedVerificationToken {
  token: string;
  expiresAt: Date;
}

/** Mint a verification token for an account (revoking any earlier one). */
export async function issueVerificationToken(
  db: any,
  user: { _id: any; email?: string },
  requestIp?: string
): Promise<IssuedVerificationToken> {
  return store.issue(db, user, VERIFICATION_TOKEN_TTL_MINUTES, requestIp);
}

export type VerificationTokenLookup =
  | { ok: true; doc: any }
  | { ok: false; reason: "malformed" | "not_found" | "expired" | "used" | "revoked" };

/** Inspect a verification token WITHOUT consuming it. */
export async function peekVerificationToken(db: any, raw: string): Promise<VerificationTokenLookup> {
  return store.peek(db, raw);
}

/** Redeem a verification token — single-use by construction. */
export async function consumeVerificationToken(
  db: any,
  raw: string
): Promise<VerificationTokenLookup> {
  return store.consume(db, raw);
}
