// ============================================================
// PLAYBEAT STOREFRONT — PALETTE MIGRATION (legacy navy → #1A2129)
// ------------------------------------------------------------
// The storefront was mid-migration: the newest sections (hero,
// Electronic First, Live TV, subscriptions, business) already use
// the approved #1A2129 dark brief, while the older sections still
// painted themselves with a dozen ad-hoc navy hexes (#0A122E,
// #060B1E, #040814, #172A57, ...). The result was a page where the
// new sections floated above a navy canvas.
//
// This script rewrites those legacy surface hexes into the design
// tokens declared in src/index.css, so the whole storefront resolves
// to one palette:
//
//   --pb-canvas   #1A2129   page background (primary brief colour)
//   --pb-deep     #141b22   voids: hero tails, footer, scrolled nav
//   --pb-surface  #11181f   inset panels, dropdowns, nav bars
//   --pb-card     #202a34   standard cards, chips, list wells
//   --pb-elevated #25303b   raised surfaces / gradient heads
//   --pb-accent   #16233a   blue-leaning accent surfaces
//   --pb-hover    #19232c   hover states
//   --pb-line     #2f3546   blue hairline borders
//
// It is IDEMPOTENT and safe to re-run. Only surface colours are
// touched — brand accents (amber #FFC107, blue #3D8BFF, pink
// #EC4899, text greys) are deliberately left alone.
//
// Admin surfaces are NOT migrated: the admin owns its own theme
// system (Black Dashboard Pro in src/admin/themes.css) and renders
// inside the .pbadmin root.
//
// Usage:
//   node scripts/migrate-storefront-palette.mjs           # apply
//   node scripts/migrate-storefront-palette.mjs --dry-run # report
// ============================================================

import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DRY_RUN = process.argv.includes('--dry-run');

// ---- legacy surface colour → design token -------------------------------
const MAP = {
  // the approved primary background — canonicalise literals to the token
  '1a2129': '--pb-canvas',

  // NOT MIGRATED ON PURPOSE: #000b1d — the hero artwork (hero_header_v3.webp)
  // is one pixel-perfect image whose left/right edges are painted #000b1d.
  // The wrapper behind it must stay that exact colour or the image shows a
  // seam on ultrawide screens. It is an art-locked colour, not a legacy
  // surface tone, so it is deliberately absent from this map.

  // deep tier — voids, hero tails, footer, scrolled nav
  '050814': '--pb-deep',
  '040816': '--pb-deep',
  '040814': '--pb-deep',
  '040711': '--pb-deep',
  '050913': '--pb-deep',
  '040a1c': '--pb-deep',
  '040714': '--pb-deep',
  '070a12': '--pb-deep',
  '17181c': '--pb-deep',
  '070b12': '--pb-deep',
  '030816': '--pb-deep',
  '151c23': '--pb-deep',
  '141b22': '--pb-deep',
  '131a21': '--pb-deep',
  '03060f': '--pb-deep',
  '091026': '--pb-deep',
  '05111b': '--pb-deep',
  '050c22': '--pb-deep',

  // surface tier — inset panels, dropdowns, nav bars
  '060b1e': '--pb-surface',
  '07090e': '--pb-surface',
  '070d22': '--pb-surface',
  '0b1220': '--pb-surface',
  '080e1c': '--pb-surface',
  '070c1f': '--pb-surface',
  '0b1020': '--pb-surface',
  '0a0f22': '--pb-surface',
  '0d1119': '--pb-surface',
  '090d18': '--pb-surface',
  '0b0f19': '--pb-surface',
  '10171e': '--pb-surface',
  '11181f': '--pb-surface',
  '070d1f': '--pb-surface',

  // card tier — standard cards, option chips, list wells
  '0a122e': '--pb-card',
  '0e1322': '--pb-card',
  '0a1534': '--pb-card',
  '0a1634': '--pb-card',
  '0c1120': '--pb-card',
  '0f131d': '--pb-card',
  '121622': '--pb-card',
  '12151f': '--pb-card',
  '0d1322': '--pb-card',
  '081028': '--pb-card',
  '081026': '--pb-card',
  '0c1428': '--pb-card',
  '0a101f': '--pb-card',
  '0d1531': '--pb-card',
  '141b2e': '--pb-card',
  '181d2d': '--pb-card',
  '202a34': '--pb-card',
  '0a1224': '--pb-card',

  // elevated tier
  '25303b': '--pb-elevated',

  // accent tier — blue-leaning surfaces (gradients, CTAs, menus)
  '060d26': '--pb-accent',
  '0b1536': '--pb-accent',
  '0c1734': '--pb-accent',
  '08173e': '--pb-accent',
  '0c2257': '--pb-accent',
  '0e1e4a': '--pb-accent',
  '101b3f': '--pb-accent',
  '1a1038': '--pb-accent',
  '091330': '--pb-accent',
  '0b1b46': '--pb-accent',
  '071329': '--pb-accent',
  '08122d': '--pb-accent',
  '0f1c38': '--pb-accent',
  '1a2340': '--pb-accent',
  '0b132b': '--pb-accent',
  '0b1a35': '--pb-accent',
  '0b183a': '--pb-accent',
  '0c1838': '--pb-accent',
  '0e1a38': '--pb-accent',
  '0a1426': '--pb-accent',
  '0d1830': '--pb-accent',
  '0c1430': '--pb-accent',
  '0a1128': '--pb-accent',
  '122254': '--pb-accent',
  '0d1734': '--pb-accent',

  // hover tier — #13275a was a blue-leaning active/hover surface
  '13275a': '--pb-accent-hover',
  '19232c': '--pb-hover',

  // blue hairline borders
  '172a57': '--pb-line',
  '1b2f63': '--pb-line',
  '2a3c6e': '--pb-line',
  '2a4a9e': '--pb-line',
};

// Admin / CRM surfaces own a separate theme system — never migrate them.
const EXCLUDE_DIRS = ['admin', 'crm'];
const EXCLUDE_FILES = new Set(['AdminInsightsView.tsx', 'AdminLogin.tsx', 'CsvImporterModal.tsx']);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      // Exclude by directory NAME at any depth — src/components/admin and
      // src/components/crm are admin surfaces too, not just src/admin.
      if (EXCLUDE_DIRS.includes(entry)) continue;
      walk(full, out);
    } else if (/\.(tsx|ts)$/.test(entry)) {
      if (EXCLUDE_FILES.has(entry)) continue;
      out.push(full);
    }
  }
  return out;
}

/** Replace `#[hex]` inside arbitrary-value classes with `var(--token)`. */
function migrate(source) {
  let count = 0;
  const next = source.replace(/\[#([0-9a-fA-F]{3,8})\]/g, (match, hex) => {
    const token = MAP[hex.toLowerCase()];
    if (!token) return match;
    count += 1;
    return `[var(${token})]`;
  });
  return { next, count };
}

/**
 * Page roots must resolve to the PRIMARY background (#1A2129), not to a
 * darker surface tier. A root is any element whose class list carries
 * `min-h-screen` or the `pb-store` storefront wrapper. Without this the
 * storefront would render on #141b22 instead of the approved canvas.
 */
function liftPageRootsToCanvas(source) {
  let lifted = 0;
  const next = source.replace(
    /className=(?:"[^"]*"|\{`[^`]*`\}|\{'[^']*'\})/g,
    (attr) => {
      if (!/\bmin-h-screen\b/.test(attr) && !/\bpb-store\b/.test(attr)) return attr;
      return attr.replace(/var\(--pb-(?:deep|surface)\)/g, () => {
        lifted += 1;
        return 'var(--pb-canvas)';
      });
    }
  );
  return { next, lifted };
}

const files = walk(join(ROOT, 'src'));
let total = 0;
let pageRoots = 0;
const touched = [];
const perToken = new Map();

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  if (!source.includes('-[#')) continue;
  const first = migrate(source);
  const { next, lifted } = liftPageRootsToCanvas(first.next);
  if (!first.count && !lifted) continue;
  total += first.count;
  pageRoots += lifted;
  touched.push([relative(ROOT, file), first.count + lifted]);
  for (const m of source.matchAll(/\[#([0-9a-fA-F]{3,8})\]/g)) {
    const token = MAP[m[1].toLowerCase()];
    if (token) perToken.set(token, (perToken.get(token) || 0) + 1);
  }
  if (!DRY_RUN) writeFileSync(file, next, 'utf8');
}

console.log(DRY_RUN ? 'DRY RUN — no files written\n' : 'Applied.\n');
console.log(`files touched   : ${touched.length}`);
console.log(`replacements    : ${total}`);
console.log(`page roots lift : ${pageRoots}\n`);
console.log('per token:');
for (const [token, n] of [...perToken.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${token.padEnd(16)} ${n}`);
}
console.log('\nper file:');
for (const [file, n] of touched.sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(n).padStart(4)}  ${file}`);
}
