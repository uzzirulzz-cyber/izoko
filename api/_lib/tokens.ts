// Generic one-time token primitives.
//
// Both the password-reset flow and the email-verification flow mint
// single-use links that are handed to the account owner and redeemed once.
//
// The RAW token exists only inside the link. The database stores nothing but
// its SHA-256 digest, so a leaked dump cannot be replayed as a working link.
// Redemption is a conditional findOneAndUpdate on the digest — MongoDB
// guarantees that only one concurrent request can match the document, which
// is what makes the token single-use.

import { createHash, randomBytes } from "crypto";

/** SHA-256 digest of a raw token — the only form we ever persist. */
export function hashToken(raw: string): string {
  return createHash("sha256").update(String(raw)).digest("hex");
}

/** 256 bits of cryptographic randomness, URL-safe. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Shape guard — a malformed token never reaches the database. */
export function isTokenShape(raw: string): boolean {
  return /^[A-Za-z0-9_-]{32,128}$/.test(String(raw || ""));
}

export type TokenLookup =
  | { ok: true; doc: any }
  | { ok: false; reason: "malformed" | "not_found" | "expired" | "used" | "revoked" };

/**
 * Shared storage helpers for a one-time-token collection.
 *
 * `collectionName` keeps password-reset and email-verification tokens in
 * separate collections so one flow can never consume the other's token.
 */
export class OneTimeTokenStore {
  private readonly collectionName: string;
  private indexesReady = false;

  constructor(collectionName: string) {
    this.collectionName = collectionName;
  }

  private col(db: any) {
    return db.collection(this.collectionName);
  }

  private async ensureIndexes(db: any): Promise<void> {
    if (this.indexesReady) return;
    try {
      const col = this.col(db);
      await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      await col.createIndex({ userId: 1 });
      await col.createIndex({ tokenHash: 1 }, { unique: true, sparse: true });
    } catch {
      /* indexes may already exist (or the deployment forbids index creation) */
    }
    this.indexesReady = true;
  }

  /**
   * Mint a token for an account. Any previously issued, unused token for the
   * same account is revoked first, so only the newest link works.
   */
  async issue(
    db: any,
    user: { _id: any; email?: string },
    ttlMinutes: number,
    requestIp?: string
  ): Promise<{ token: string; expiresAt: Date }> {
    await this.ensureIndexes(db);
    const userId = String(user._id);

    await this.col(db).updateMany(
      { userId, usedAt: null, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    const token = generateToken();
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

    await this.col(db).insertOne({
      userId,
      email: String(user.email || "").toLowerCase(),
      tokenHash: hashToken(token),
      createdAt: new Date(),
      expiresAt,
      usedAt: null,
      revokedAt: null,
      requestIp: String(requestIp || ""),
    });

    return { token, expiresAt };
  }

  /** Inspect a token WITHOUT consuming it. */
  async peek(db: any, raw: string): Promise<TokenLookup> {
    if (!isTokenShape(raw)) return { ok: false, reason: "malformed" };
    await this.ensureIndexes(db);
    const doc = await this.col(db).findOne({ tokenHash: hashToken(raw) });
    if (!doc) return { ok: false, reason: "not_found" };
    if (doc.usedAt) return { ok: false, reason: "used" };
    if (doc.revokedAt) return { ok: false, reason: "revoked" };
    if (!doc.expiresAt || new Date(doc.expiresAt).getTime() <= Date.now()) {
      return { ok: false, reason: "expired" };
    }
    return { ok: true, doc };
  }

  /**
   * Redeem a token. The conditional update is the single-use guarantee — only
   * one caller can ever match the document.
   */
  async consume(db: any, raw: string): Promise<TokenLookup> {
    if (!isTokenShape(raw)) return { ok: false, reason: "malformed" };
    await this.ensureIndexes(db);
    const now = new Date();
    const res: any = await this.col(db).findOneAndUpdate(
      {
        tokenHash: hashToken(raw),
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
      const why = await this.peek(db, raw);
      return why.ok ? { ok: false, reason: "used" } : why;
    }
    return { ok: true, doc };
  }
}
