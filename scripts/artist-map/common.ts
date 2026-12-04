// Shared plumbing for the artist-map pipeline (docs/ARTIST_MAP.md). Runs in Node 22+
// (TypeScript is stripped natively), from GitHub Actions or locally.
//
// Env: SUPABASE_URL (defaults to the production URL in web/.env.production)
//      SUPABASE_SERVICE_ROLE_KEY (required: the pipeline writes tables nobody else can)
import { readFileSync } from 'node:fs';

const envFile = (() => { try { return readFileSync(new URL('../../web/.env.production', import.meta.url), 'utf8'); } catch { return ''; } })();
export const SUPABASE_URL = process.env.SUPABASE_URL ?? /VITE_SUPABASE_URL=(.+)/.exec(envFile)?.[1]?.trim() ?? '';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
export const UA = 'WrappedTogether/1.0 ( https://wrapped-together.pages.dev )';
export const LIST_YEAR = 2026;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

function headers(extra: Record<string, string> = {}) {
  if (!SUPABASE_URL || !KEY) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  // New-style secret keys go in apikey only; legacy JWT keys also as a bearer token.
  return { apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}), 'Content-Type': 'application/json', ...extra };
}

/** GET every row of a REST query, 1000 at a time. */
export async function selectAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: headers({ Range: `${from}-${from + 999}`, 'Range-Unit': 'items' }) });
    if (!r.ok) throw new Error(`select ${path}: ${r.status} ${await r.text()}`);
    const rows = (await r.json()) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

/** Upsert rows in batches. */
export async function upsert(table: string, rows: object[], onConflict: string, batch = 500) {
  for (let i = 0; i < rows.length; i += batch) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?on_conflict=${onConflict}`, {
      method: 'POST',
      headers: headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(rows.slice(i, i + batch)),
    });
    if (!r.ok) throw new Error(`upsert ${table}: ${r.status} ${await r.text()}`);
  }
}

export async function remove(table: string, filter: string) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, { method: 'DELETE', headers: headers({ Prefer: 'return=minimal' }) });
  if (!r.ok) throw new Error(`delete ${table}: ${r.status} ${await r.text()}`);
}

export async function insertReturning<T>(table: string, row: object): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, { method: 'POST', headers: headers({ Prefer: 'return=representation' }), body: JSON.stringify(row) });
  if (!r.ok) throw new Error(`insert ${table}: ${r.status} ${await r.text()}`);
  return ((await r.json()) as T[])[0]!;
}

export async function update(table: string, filter: string, patch: object) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, { method: 'PATCH', headers: headers({ Prefer: 'return=minimal' }), body: JSON.stringify(patch) });
  if (!r.ok) throw new Error(`update ${table}: ${r.status} ${await r.text()}`);
}

/** MusicBrainz: identifying User-Agent, at most ~1 request a second, retry when busy. */
let lastMb = 0;
export async function mb(path: string): Promise<any | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = lastMb + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastMb = Date.now();
    const r = await fetch(`https://musicbrainz.org/ws/2/${path}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (r.status === 503 || r.status === 429) { await sleep(2000 * (attempt + 1)); continue; }
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`musicbrainz ${path}: ${r.status}`);
    return r.json();
  }
  return null;
}

/** First-billed artist of a credit: "Clipse, Pusha T & Malice" -> "Clipse"; "Black Country, New Road" stays whole. */
export const primary = (a: string) => (/&/.test(a) ? a.split(/\s*(?:,|&)\s*/) : a.split(/\s+(?:feat\.?|featuring|with|x)\s+/i))[0]!.trim();
/** The site's artist key (web/src/lib/world.ts#artistKeyOf). */
export const siteKey = (name: string) => name.trim().toLowerCase();

/** A PostgREST in.(…) list, quoted and URL-encoded, safe for names with commas, quotes or &. */
export const inList = (values: string[]) => encodeURIComponent(`(${values.map((v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`);
