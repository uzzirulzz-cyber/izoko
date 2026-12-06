// googleReporting.ts — real GA4 + AdSense reporting for the admin console.
//
// All data is fetched server-side with the same service-account mechanism the
// SEO tools use (GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY).
// Secrets never leave the server: responses carry metrics only.
//
//   GA4     — env GA4_PROPERTY_ID (numeric property id, e.g. "123456789")
//             Google Analytics Data API v1beta (runReport). The service account
//             must be added as a Viewer on the GA4 property.
//   AdSense — env ADSENSE_ACCOUNT_ID (e.g. "ca-pub-0000000000000000" or "pub-…").
//             AdSense Management API v2 (accounts.reports.generate). The service
//             account must be added as a user on the AdSense account.
//             When ADSENSE_ACCOUNT_ID is omitted the accounts list is probed once
//             and the first (only) account is used, mirroring the AdSense UI.
//   PAGESPEED_API_KEY is consumed by seoProviders.ts (plain API key — the only
//   Google integration that accepts a bare key).
//
// Failures are ALWAYS reported as { available: false, reason } — placeholder or
// estimated data is never substituted, matching the admin data policy.

import crypto from "crypto";

export interface GoogleReportFailure {
  available: false;
  reason: string;
  syncedAt: string;
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function serviceAccountEnv() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "";
  const key = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  return { email, key, configured: Boolean(email && key) };
}

async function serviceAccountToken(email: string, key: string, scope: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({ iss: email, scope, aud: "https://oauth2.googleapis.com/token", exp: now + 3300, iat: now })
  );
  const signature = b64url(crypto.createSign("RSA-SHA256").update(`${header}.${claim}`).sign(key));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claim}.${signature}` }),
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.error || `Google token exchange failed (${res.status})`);
  }
  return String(data.access_token);
}

function isoDaysAgo(n: number): string {
  return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function fail(reason: string): GoogleReportFailure {
  return { available: false, reason, syncedAt: new Date().toISOString() };
}

// ---------------------------------------------------------------------------
// GA4 — Google Analytics Data API v1beta
// ---------------------------------------------------------------------------

export interface Ga4Report {
  available: true;
  property: string;
  days: number;
  syncedAt: string;
  totals: { activeUsers: number; sessions: number; screenPageViews: number; bounceRate: number | null; avgSessionSeconds: number | null; conversions: number | null };
  series: { date: string; activeUsers: number; sessions: number; views: number }[];
  topPages: { path: string; views: number; activeUsers?: number }[];
  sources: { source: string; activeUsers: number; sessions?: number }[];
  devices: { device: string; activeUsers: number }[];
}

const GA4_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const GA4_ENDPOINT = "https://analyticsdata.googleapis.com/v1beta";
const GA4_ADMIN_ENDPOINT = "https://analyticsadmin.googleapis.com/v1beta";

// Lists every GA4 property the service account can see (Analytics Admin API).
// Used to auto-select the property when GA4_PROPERTY_ID is not set.
export async function ga4AccountSummaries(): Promise<{ accountSummaries: any[] }> {
  const { email, key, configured } = serviceAccountEnv();
  if (!configured) throw new Error("Google service account is not configured.");
  const token = await serviceAccountToken(email, key, GA4_SCOPE);
  const res = await fetch(`${GA4_ADMIN_ENDPOINT}/accountSummaries?pageSize=200`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message || `GA4 Admin API ${res.status}`);
  return { accountSummaries: data?.accountSummaries ?? [] };
}

function ga4PropertiesFromSummaries(summaries: any[]): { id: string; displayName: string; account: string }[] {
  const out: { id: string; displayName: string; account: string }[] = [];
  for (const acc of summaries) {
    for (const prop of acc.propertySummaries ?? []) {
      if (prop?.property) {
        out.push({
          id: String(prop.property).replace(/^properties\//, ""),
          displayName: String(prop.displayName ?? prop.property),
          account: String(acc.displayName ?? acc.account ?? ""),
        });
      }
    }
  }
  return out;
}

type Ga4Cell = string | number | null;

async function ga4Run(token: string, property: string, body: Record<string, unknown>): Promise<any> {
  const res = await fetch(`${GA4_ENDPOINT}/properties/${encodeURIComponent(property)}:runReport`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message || `GA4 Data API ${res.status}`);
  return data;
}

function metricValue(row: any, headers: any[], name: string): number {
  const idx = headers.findIndex((h) => h.name === name);
  const raw = idx >= 0 ? row.metricValues?.[idx]?.value : undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export async function ga4Report(days: number): Promise<Ga4Report | GoogleReportFailure> {
  const syncedAt = new Date().toISOString();
  let property = (process.env.GA4_PROPERTY_ID || "").replace(/^properties\//, "").trim();
  const { email, key, configured } = serviceAccountEnv();
  if (!configured) return fail("Google service account is not configured — set GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY, then grant the service account Viewer access on the GA4 property.");
  try {
    const token = await serviceAccountToken(email, key, GA4_SCOPE);

    // Auto-discovery: when no property is pinned, ask the Admin API which GA4
    // properties the service account can see. One property → use it; several →
    // surface the list so the owner can pin one; none → say exactly that.
    if (!property) {
      try {
        const { accountSummaries } = await ga4AccountSummaries();
        const props = ga4PropertiesFromSummaries(accountSummaries);
        if (props.length === 1) {
          property = props[0].id;
        } else if (props.length === 0) {
          return fail("No GA4 property is visible to the service account — add it as a Viewer in GA4 (Admin → Property access management), or set GA4_PROPERTY_ID.");
        } else {
          const list = props.slice(0, 20).map((p) => `${p.id} (${p.displayName})`).join(", ");
          return fail(`Multiple GA4 properties visible — set GA4_PROPERTY_ID to one of: ${list}.`);
        }
      } catch (discErr: any) {
        return fail(`GA4 property is not set and auto-discovery failed: ${discErr?.message || "unknown error"}`);
      }
    }
    const dateRange = { startDate: isoDaysAgo(days), endDate: todayIso() };

    const [daily, pages, sources, devices] = await Promise.all([
      ga4Run(token, property, {
        dateRanges: [dateRange],
        dimensions: [{ name: "date" }],
        metrics: [
          { name: "activeUsers" }, { name: "sessions" }, { name: "screenPageViews" },
          { name: "bounceRate" }, { name: "averageSessionDuration" }, { name: "conversions" },
        ],
        orderBys: [{ dimension: { dimensionName: "date" } }],
        limit: 100,
      }),
      ga4Run(token, property, {
        dateRanges: [dateRange],
        dimensions: [{ name: "pagePath" }],
        metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }],
        orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        limit: 8,
      }),
      ga4Run(token, property, {
        dateRanges: [dateRange],
        dimensions: [{ name: "sessionSource" }],
        metrics: [{ name: "activeUsers" }, { name: "sessions" }],
        orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
        limit: 8,
      }),
      ga4Run(token, property, {
        dateRanges: [dateRange],
        dimensions: [{ name: "deviceCategory" }],
        metrics: [{ name: "activeUsers" }],
        orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
        limit: 5,
      }),
    ]);

    // Totals rows carry metricValues aligned with report.metricHeaders.
    const totalsRow = daily.totals?.[0] ?? null;
    const tMetrics = totalsRow
      ? (["activeUsers", "sessions", "screenPageViews", "bounceRate", "averageSessionDuration", "conversions"] as const).map((name) =>
          metricValue({ metricValues: totalsRow.metricValues }, daily.metricHeaders ?? [], name)
        )
      : [];

    const bounce = tMetrics[3];
    const avgSec = tMetrics[4];

    const series = (daily.rows ?? []).map((row: any) => ({
      date: String(row.dimensionValues?.[0]?.value ?? ""),
      activeUsers: metricValue(row, daily.metricHeaders ?? [], "activeUsers"),
      sessions: metricValue(row, daily.metricHeaders ?? [], "sessions"),
      views: metricValue(row, daily.metricHeaders ?? [], "screenPageViews"),
    }));

    return {
      available: true,
      property,
      days,
      syncedAt,
      totals: {
        activeUsers: tMetrics[0] ?? 0,
        sessions: tMetrics[1] ?? 0,
        screenPageViews: tMetrics[2] ?? 0,
        bounceRate: Number.isFinite(bounce) ? bounce : null,
        avgSessionSeconds: Number.isFinite(avgSec) ? avgSec : null,
        conversions: Number.isFinite(tMetrics[5]) ? tMetrics[5] : null,
      },
      series,
      topPages: (pages.rows ?? []).map((row: any) => ({
        path: String(row.dimensionValues?.[0]?.value ?? "/"),
        views: metricValue(row, pages.metricHeaders ?? [], "screenPageViews"),
        activeUsers: metricValue(row, pages.metricHeaders ?? [], "activeUsers"),
      })),
      sources: (sources.rows ?? []).map((row: any) => ({
        source: String(row.dimensionValues?.[0]?.value ?? "(direct)"),
        activeUsers: metricValue(row, sources.metricHeaders ?? [], "activeUsers"),
        sessions: metricValue(row, sources.metricHeaders ?? [], "sessions"),
      })),
      devices: (devices.rows ?? []).map((row: any) => ({
        device: String(row.dimensionValues?.[0]?.value ?? "unknown"),
        activeUsers: metricValue(row, devices.metricHeaders ?? [], "activeUsers"),
      })),
    };
  } catch (err: any) {
    return fail(err?.message || "GA4 report failed.");
  }
}

// ---------------------------------------------------------------------------
// AdSense — Management API v2
// ---------------------------------------------------------------------------

export interface AdSenseReport {
  available: true;
  account: string;
  days: number;
  currency: string;
  syncedAt: string;
  totals: { earnings: number; impressions: number; clicks: number; ctr: number | null; rpm: number | null; pageViews: number | null };
  series: { date: string; earnings: number; impressions: number; clicks: number }[];
}

const ADSENSE_SCOPE = "https://www.googleapis.com/auth/adsense.readonly";
const ADSENSE_ENDPOINT = "https://adsense.googleapis.com/v2";

function normalizeAdSenseAccount(id: string): string {
  return id.replace(/^accounts\//, "").trim();
}

export async function adsenseReport(days: number): Promise<AdSenseReport | GoogleReportFailure> {
  const syncedAt = new Date().toISOString();
  const { email, key, configured } = serviceAccountEnv();
  if (!configured) return fail("Google service account is not configured — set GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY, then add the service account as a user in the AdSense account.");

  try {
    const token = await serviceAccountToken(email, key, ADSENSE_SCOPE);
    let accountId = normalizeAdSenseAccount(process.env.ADSENSE_ACCOUNT_ID || "");
    if (!accountId) {
      const listRes = await fetch(`${ADSENSE_ENDPOINT}/accounts`, { headers: { Authorization: `Bearer ${token}` } });
      const list: any = await listRes.json().catch(() => null);
      if (!listRes.ok) throw new Error(list?.error?.message || `AdSense accounts list failed (${listRes.status})`);
      const first = list?.accounts?.[0]?.name;
      if (!first) return fail("No AdSense account is visible to the service account — add it as a user in AdSense (Settings → Access and authorization) or set ADSENSE_ACCOUNT_ID.");
      accountId = normalizeAdSenseAccount(String(first).replace(/^accounts\//, ""));
    }

    const url = new URL(`${ADSENSE_ENDPOINT}/accounts/${encodeURIComponent(accountId)}/reports:generate`);
    url.searchParams.set("startDate", isoDaysAgo(days));
    url.searchParams.set("endDate", todayIso());
    url.searchParams.set("metrics", "ESTIMATED_EARNINGS,IMPRESSIONS,CLICKS,PAGE_VIEWS_RPM");
    url.searchParams.set("dimensions", "DATE");
    url.searchParams.set("orderBy", "+DATE");
    url.searchParams.set("pageSize", "100");

    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
    const data: any = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error?.message || `AdSense API ${res.status}`);

    const headers: string[] = (data.headers ?? []).map((h: any) => String(h.name ?? ""));
    const rows: any[] = data.rows ?? [];
    const currency = String(data.headers?.find((h: any) => h.name === "ESTIMATED_EARNINGS")?.currency || "USD");
    const col = (name: string) => headers.indexOf(name);
    const num = (row: any, name: string): number => {
      const idx = col(name);
      const raw = idx >= 0 ? row.cells?.[idx]?.value : undefined;
      const n = Number(raw);
      return Number.isFinite(n) ? n : 0;
    };

    const series = rows.map((row) => ({
      date: String(col("DATE") >= 0 ? row.cells?.[col("DATE")]?.value ?? "" : ""),
      earnings: num(row, "ESTIMATED_EARNINGS"),
      impressions: num(row, "IMPRESSIONS"),
      clicks: num(row, "CLICKS"),
    }));

    const totalsRow: any = data.totals?.[0] ?? null;
    const totals = totalsRow
      ? {
          earnings: num(totalsRow, "ESTIMATED_EARNINGS"),
          impressions: num(totalsRow, "IMPRESSIONS"),
          clicks: num(totalsRow, "CLICKS"),
          ctr: null as number | null,
          rpm: num(totalsRow, "PAGE_VIEWS_RPM"),
          pageViews: null as number | null,
        }
      : { earnings: 0, impressions: 0, clicks: 0, ctr: null, rpm: null, pageViews: null };
    totals.ctr = totals.impressions > 0 ? totals.clicks / totals.impressions : null;

    return { available: true, account: accountId, days, currency, syncedAt, totals, series };
  } catch (err: any) {
    return fail(err?.message || "AdSense report failed.");
  }
}
