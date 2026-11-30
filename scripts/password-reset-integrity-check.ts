// Password-reset integrity checks.
//
// Exercises the REAL reset-token library and the REAL session-epoch guard
// against an in-memory Mongo double. No production credentials, network calls
// or customer records are involved.
//
// What is proven here:
//   1. the raw token is never persisted — only a SHA-256 digest is,
//   2. a reset token is single-use (a second redemption is rejected),
//   3. an expired token cannot be redeemed,
//   4. issuing a new token revokes the previous one,
//   5. a malformed / unknown token is rejected,
//   6. the session epoch invalidates sessions minted before a password reset.

import assert from 'node:assert/strict';
import { Query } from 'mingo';
import jwt from 'jsonwebtoken';

process.env.SESSION_SECRET = 'local-password-reset-test-only';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/password-reset-test';
// Email is deliberately NOT configured in this test: the in-app notification
// is the honest fallback channel when RESEND_API_KEY is absent.
delete process.env.RESEND_API_KEY;

const {
  issueResetToken,
  peekResetToken,
  consumeResetToken,
  hashResetToken,
  generateResetToken,
  isResetTokenShape,
  RESET_TOKEN_TTL_MINUTES,
} = await import('../api/_lib/passwordReset.js');
const { signUserToken, requireUser } = await import('../api/_lib/auth.js');

// ---------------------------------------------------------------------------
// Minimal Mongo double — only the surface the reset library touches.
// ---------------------------------------------------------------------------
class TestCollection {
  docs: any[];
  constructor(docs: any[] = []) { this.docs = structuredClone(docs); }
  async createIndex() {}
  async insertOne(doc: any) {
    const candidate = { _id: `test-${this.docs.length + 1}`, ...structuredClone(doc) };
    this.docs.push(candidate);
    return { insertedId: candidate._id };
  }
  async findOne(query: any = {}) {
    const row = this.docs.find((d) => new Query(query).test(d));
    return row ? structuredClone(row) : null;
  }
  async updateMany(query: any, update: any) {
    let n = 0;
    for (const row of this.docs) {
      if (!new Query(query).test(row)) continue;
      Object.assign(row, structuredClone(update.$set || {}));
      n++;
    }
    return { modifiedCount: n };
  }
  async findOneAndUpdate(query: any, update: any, _options: any = {}) {
    const row = this.docs.find((d) => new Query(query).test(d));
    if (!row) return null;
    Object.assign(row, structuredClone(update.$set || {}));
    return structuredClone(row);
  }
}
class TestDb {
  collections = new Map<string, TestCollection>();
  collection(name: string) {
    if (!this.collections.has(name)) this.collections.set(name, new TestCollection());
    return this.collections.get(name)!;
  }
}
const db = new TestDb();

// ---------------------------------------------------------------------------
// 1 — token shape, randomness and hashing
// ---------------------------------------------------------------------------
const raw = generateResetToken();
assert.equal(isResetTokenShape(raw), true);
assert.equal(raw.length >= 43, true, 'token must carry at least 256 bits of entropy');
assert.notEqual(generateResetToken(), raw, 'tokens must not repeat');
assert.equal(isResetTokenShape('short'), false);
assert.equal(isResetTokenShape('a'.repeat(200)), false);
assert.equal(hashResetToken(raw).length, 64, 'digest must be a hex sha256');
assert.equal(hashResetToken(raw), hashResetToken(raw), 'hashing must be deterministic');
assert.notEqual(hashResetToken(raw), raw, 'the digest must differ from the token');

// ---------------------------------------------------------------------------
// 2 — issuance stores only the digest, never the raw token
// ---------------------------------------------------------------------------
const account = { _id: 'user-1', email: 'buyer@example.org', name: 'Buyer' };
const issued = await issueResetToken(db as any, account, '203.0.113.9');
const stored = db.collection('password_reset_tokens').docs[0];
assert.ok(stored, 'a reset token document must be persisted');
assert.equal(stored.tokenHash, hashResetToken(issued.token));
assert.equal(JSON.stringify(stored).includes(issued.token), false, 'raw token must never be stored');
assert.equal(stored.userId, 'user-1');
assert.equal(stored.usedAt, null);
assert.equal(stored.revokedAt, null);
assert.ok(stored.expiresAt.getTime() > Date.now(), 'token must not be born expired');
assert.ok(
  stored.expiresAt.getTime() <= Date.now() + (RESET_TOKEN_TTL_MINUTES + 1) * 60_000,
  'token must expire within the documented TTL'
);

// ---------------------------------------------------------------------------
// 3 — peeking does not consume the token
// ---------------------------------------------------------------------------
const peeked = await peekResetToken(db as any, issued.token);
assert.equal(peeked.ok, true, 'a freshly issued token must validate');
const peekedAgain = await peekResetToken(db as any, issued.token);
assert.equal(peekedAgain.ok, true, 'peeking must not consume the token');

// ---------------------------------------------------------------------------
// 4 — redemption is single-use
// ---------------------------------------------------------------------------
const redeemed = await consumeResetToken(db as any, issued.token);
assert.equal(redeemed.ok, true, 'the first redemption must succeed');
assert.equal(redeemed.doc.userId, 'user-1');
const second = await consumeResetToken(db as any, issued.token);
assert.equal(second.ok, false, 'a reset token must not be redeemable twice');
assert.equal(second.reason, 'used');

// ---------------------------------------------------------------------------
// 5 — unknown and malformed tokens are rejected
// ---------------------------------------------------------------------------
const unknown = await consumeResetToken(db as any, generateResetToken());
assert.equal(unknown.ok, false);
assert.equal(unknown.reason, 'not_found');
const malformed = await consumeResetToken(db as any, 'not-a-token');
assert.equal(malformed.ok, false);
assert.equal(malformed.reason, 'malformed');

// ---------------------------------------------------------------------------
// 6 — an expired token cannot be redeemed
// ---------------------------------------------------------------------------
const expiring = await issueResetToken(db as any, account, '203.0.113.9');
db.collection('password_reset_tokens').docs
  .filter((d: any) => d.tokenHash === hashResetToken(expiring.token))
  .forEach((d: any) => { d.expiresAt = new Date(Date.now() - 1000); });
const expired = await consumeResetToken(db as any, expiring.token);
assert.equal(expired.ok, false, 'an expired token must be rejected');
assert.equal(expired.reason, 'expired');

// ---------------------------------------------------------------------------
// 7 — issuing a new token revokes the previous one
// ---------------------------------------------------------------------------
const first = await issueResetToken(db as any, account, '203.0.113.9');
const second2 = await issueResetToken(db as any, account, '203.0.113.9');
const revoked = await consumeResetToken(db as any, first.token);
assert.equal(revoked.ok, false, 'the previous link must stop working');
assert.equal(revoked.reason, 'revoked');
const latest = await consumeResetToken(db as any, second2.token);
assert.equal(latest.ok, true, 'only the newest link may be used');

// ---------------------------------------------------------------------------
// 8 — session epoch: a password reset invalidates older sessions
// ---------------------------------------------------------------------------
const userId = '507f1f77bcf86cd799439011';
const users = db.collection('users');
users.docs.push({ _id: userId, email: 'buyer@example.org', password: 'x', authVersion: 0 });
const { ObjectId } = await import('mongodb');
// The fake collection stores string ids, so mirror that in the guard's lookup.
users.findOne = async (query: any = {}) => {
  const id = query._id instanceof ObjectId ? query._id.toHexString() : query._id;
  const row = users.docs.find((d: any) => d._id === id);
  return row ? structuredClone(row) : null;
};

function fakeRes() {
  let status = 200;
  let payload: any;
  const res: any = {
    status: (n: number) => { status = n; return res; },
    setHeader: () => {},
    json: (data: any) => { payload = data; return res; },
    end: () => {},
  };
  return { res, read: () => ({ status, payload }) };
}

const oldToken = signUserToken({ id: userId, email: 'buyer@example.org', role: 'user', ver: 0 });
const oldReq: any = { headers: { authorization: `Bearer ${oldToken}` } };
const oldCheck = fakeRes();
const oldGuard = await requireUser(oldReq, oldCheck.res, db as any);
assert.ok(oldGuard, 'a session on the current epoch must be accepted');
assert.equal(oldCheck.read().status, 200);

// The reset bumps authVersion → the old token no longer matches.
users.docs[0].authVersion = 1;
const staleCheck = fakeRes();
const staleGuard = await requireUser(oldReq, staleCheck.res, db as any);
assert.equal(staleGuard, null, 'a session from before the reset must be rejected');
assert.equal(staleCheck.read().status, 401);
assert.equal(staleCheck.read().payload.code, 'session_revoked');

// The freshly minted session on the new epoch works.
const newToken = signUserToken({ id: userId, email: 'buyer@example.org', role: 'user', ver: 1 });
const newReq: any = { headers: { authorization: `Bearer ${newToken}` } };
const newCheck = fakeRes();
const newGuard = await requireUser(newReq, newCheck.res, db as any);
assert.ok(newGuard, 'the session minted after the reset must work');
assert.equal(newCheck.read().status, 200);

// An unauthenticated request is rejected outright.
const anonCheck = fakeRes();
const anonGuard = await requireUser({ headers: {} } as any, anonCheck.res, db as any);
assert.equal(anonGuard, null);
assert.equal(anonCheck.read().status, 401);

// ---------------------------------------------------------------------------
// 9 — email verification tokens live in their own collection and cannot be
//     confused with password-reset tokens
// ---------------------------------------------------------------------------
const {
  issueVerificationToken,
  consumeVerificationToken,
  VERIFICATION_TOKEN_TTL_MINUTES,
} = await import('../api/_lib/emailVerification.js');

const verification = await issueVerificationToken(db as any, account, '203.0.113.9');
const verificationStored = db.collection('email_verification_tokens').docs[0];
assert.ok(verificationStored, 'a verification token document must be persisted');
assert.equal(verificationStored.tokenHash, hashResetToken(verification.token));
assert.equal(
  JSON.stringify(verificationStored).includes(verification.token),
  false,
  'the raw verification token must never be stored'
);
assert.ok(
  verificationStored.expiresAt.getTime() <= Date.now() + (VERIFICATION_TOKEN_TTL_MINUTES + 1) * 60_000,
  'verification links must expire within the documented TTL'
);

// A verification token must NOT redeem a password reset (separate stores).
const crossed = await consumeResetToken(db as any, verification.token);
assert.equal(crossed.ok, false, 'a verification token must not redeem a password reset');
assert.equal(crossed.reason, 'not_found');

const verified = await consumeVerificationToken(db as any, verification.token);
assert.equal(verified.ok, true, 'the verification link must redeem once');
const verifiedTwice = await consumeVerificationToken(db as any, verification.token);
assert.equal(verifiedTwice.ok, false, 'a verification link must not redeem twice');
assert.equal(verifiedTwice.reason, 'used');

// Issuing a new verification link revokes the previous one.
const vFirst = await issueVerificationToken(db as any, account, '203.0.113.9');
const vSecond = await issueVerificationToken(db as any, account, '203.0.113.9');
const vRevoked = await consumeVerificationToken(db as any, vFirst.token);
assert.equal(vRevoked.ok, false, 'the previous confirmation link must stop working');
assert.equal(vRevoked.reason, 'revoked');
assert.equal((await consumeVerificationToken(db as any, vSecond.token)).ok, true);

console.log(
  'Password-reset integrity checks passed: hashed-at-rest tokens, single use, expiry, revocation, email-verification token isolation, and session-epoch invalidation.'
);
