// Offline sitemap integrity checks.
//
// The live checker (scripts/sitemap_integrity_check.mjs) validates a DEPLOYED
// site. This one validates the sitemap GENERATOR against an in-memory Mongo
// double, so a regression in the XML shape is caught without a deployment.
//
// Asserted:
//   • /sitemap.xml is a <sitemapindex> that references all four child maps,
//   • /sitemap-products.xml emits the canonical /product/:slug form,
//   • inactive products never appear,
//   • /sitemap-pages.xml emits the public static pages,
//   • utility pages (e.g. /reset-password) are NOT advertised.

import assert from 'node:assert/strict';
import { Query } from 'mingo';

process.env.SESSION_SECRET = 'local-sitemap-integrity-only';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/sitemap-integrity-test';

class TestCollection {
  docs: any[];
  constructor(docs: any[] = []) { this.docs = structuredClone(docs); }
  async createIndex() {}
  find(query: any = {}) {
    let docs = this.docs.filter((d) => new Query(query).test(d));
    const cursor = {
      sort: (s: any) => { docs = [...docs].sort((a, b) => (a[s] > b[s] ? 1 : -1)); return cursor; },
      project: (_p: any) => cursor,
      skip: (n: number) => { docs = docs.slice(n); return cursor; },
      limit: (n: number) => { docs = docs.slice(0, n); return cursor; },
      toArray: async () => structuredClone(docs),
    };
    return cursor;
  }
  async findOne(query: any = {}) {
    const row = this.docs.find((d) => new Query(query).test(d));
    return row ? structuredClone(row) : null;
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
db.collection('products').docs.push(
  { slug: 'netflix-1-month', name: 'Netflix 1 Month', active: true, price: 500, category: 'Streaming', createdAt: new Date('2026-01-01') },
  { slug: 'windows-11-pro', name: 'Windows 11 Pro', active: true, price: 9000, category: 'Software', createdAt: new Date('2026-01-02') },
  { slug: 'archived-product', name: 'Archived', active: false, price: 100, category: 'Streaming', createdAt: new Date('2026-01-03') },
);

const { handleSitemapRequest } = await import('../api/_lib/sitemap.js');

async function grab(map: string): Promise<string> {
  let status = 200;
  let body = '';
  const res: any = {
    status: (n: number) => { status = n; return res; },
    setHeader: () => {},
    json: (d: any) => { body = JSON.stringify(d); return res; },
    send: (s: any) => { body = String(s); return res; },
    write: (s: any) => { body += String(s); return res; },
    end: (s?: any) => { if (s) body = String(s); return res; },
  };
  const handled = await handleSitemapRequest(res, map, db);
  assert.equal(handled, true, `${map} must be handled by the sitemap generator`);
  assert.equal(status, 200);
  assert.equal(body.includes('Sitemap generation failed'), false, `${map} must not fail to generate`);
  return body;
}

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

// ---- index -----------------------------------------------------------------
const indexXml = await grab('sitemap.xml');
assert.match(indexXml, /<sitemapindex/, 'sitemap.xml must be a sitemapindex');
for (const child of ['sitemap-pages.xml', 'sitemap-categories.xml', 'sitemap-products.xml', 'sitemap-services.xml']) {
  assert.ok(indexXml.includes(child), `sitemap.xml must reference ${child}`);
}

// ---- products --------------------------------------------------------------
const productsXml = await grab('sitemap-products.xml');
assert.match(productsXml, /<urlset/, 'sitemap-products.xml must be a urlset');
const productLocs = locs(productsXml);
assert.equal(productLocs.length, 2, 'only active products may be listed');
assert.ok(productLocs.includes('https://playbeat.digital/product/netflix-1-month'));
assert.ok(productLocs.includes('https://playbeat.digital/product/windows-11-pro'));
assert.equal(
  productLocs.some((l) => l.includes('archived-product')),
  false,
  'archived products must never be advertised'
);
assert.equal(
  productLocs.every((l) => l.startsWith('https://playbeat.digital/product/')),
  true,
  'product URLs must use the canonical /product/:slug form'
);

// ---- pages -----------------------------------------------------------------
const pagesXml = await grab('sitemap-pages.xml');
assert.match(pagesXml, /<urlset/, 'sitemap-pages.xml must be a urlset');
const pageLocs = locs(pagesXml);
assert.ok(pageLocs.includes('https://playbeat.digital/'));
assert.ok(pageLocs.includes('https://playbeat.digital/download'));
assert.ok(pageLocs.includes('https://playbeat.digital/privacy'));
assert.ok(pageLocs.includes('https://playbeat.digital/terms'));
assert.equal(
  pageLocs.some((l) => l.includes('/reset-password')),
  false,
  'the password-reset page is a private utility page and must never be advertised'
);
assert.equal(
  pageLocs.some((l) => l.includes('/checkout') || l.includes('/account')),
  false,
  'session-scoped pages must never be advertised'
);

console.log(
  'Offline sitemap integrity checks passed: sitemapindex shape, canonical product URLs, active-only listing and no utility pages.'
);
