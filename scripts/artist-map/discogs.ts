// Step 3 (monthly): Discogs data dumps (CC0, data.discogs.com), streamed without touching disk.
//  1. masters: style frequencies across all of Discogs, and per artist of interest their
//     albums (titles, years, styles), used to resolve artists MusicBrainz didn't link.
//  2. releases: per resolved artist, labels and credited people (taste-relevant roles only),
//     plus global counts so big labels and busy people count for little.
// Set DISCOGS_DIR to read already-downloaded files instead (local runs).
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { norm } from '../../supabase/functions/_shared/names.ts';
import { log, primary, selectAll, update, upsert } from './common.ts';

const NOISE = /lacquer|master|design|photo|artwork|art direction|layout|liner|a&r|manage|legal|cut by|pressed|manufactur|copyright|booking|coordinat|executive/i;
const strip = (n: string) => n.replace(/\s+\(\d+\)$/, ''); // "Geese (2)" -> "Geese"
/** "Not On Label" marks self-released records; it isn't a label two artists can share. */
const NOT_A_LABEL = /^(not on label|no label|none|unknown)\b/i;
/** "Engineer [Assistant (Sonic Ranch)]" -> "Engineer"; "Musician [Additional], Synth" -> "Musician". */
const shortRole = (r: string) => r.split(',')[0]!.replace(/\s*\[.*$/, '').trim();
const dec = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
/** Strings cut from a big chunk keep the whole chunk alive in V8: store real copies. */
const own = (s: string) => Buffer.from(s, 'utf8').toString('utf8');

async function dumpUrl(kind: 'masters' | 'releases'): Promise<string> {
  if (process.env.DISCOGS_DIR) return `${process.env.DISCOGS_DIR}/${kind}.xml.gz`;
  const now = new Date();
  for (let back = 0; back < 3; back++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}01`;
    const url = `https://data.discogs.com/?download=data%2F${d.getUTCFullYear()}%2Fdiscogs_${ymd}_${kind}.xml.gz`;
    const r = await fetch(url, { headers: { Range: 'bytes=0-1' } });
    const body = new Uint8Array(await r.arrayBuffer());
    if (r.ok && body[0] === 0x1f && body[1] === 0x8b) return url; // gzip magic bytes
    log(`discogs: ${ymd} ${kind}: HTTP ${r.status} ${r.headers.get('content-type') ?? ''} ${r.headers.get('server') ?? ''} ${r.headers.get('cf-mitigated') ?? ''} "${new TextDecoder().decode(body.slice(0, 120)).replace(/\s+/g, ' ')}"`);
  }
  throw new Error(`no recent Discogs ${kind} dump found`);
}

/** Call onItem with each <tag>…</tag> record of a gzipped dump. */
async function each(kind: 'masters' | 'releases', tag: string, onItem: (x: string) => void): Promise<number> {
  const src = await dumpUrl(kind);
  log(`discogs: reading ${src.replace(/^.*discogs_/, '')}`);
  const input = src.startsWith('http') ? Readable.fromWeb((await fetch(src)).body as any) : createReadStream(src);
  const end = `</${tag}>`;
  let buf = '', n = 0, nextLog = 2_000_000;
  for await (const chunk of input.pipe(createGunzip({ chunkSize: 1 << 22 }))) {
    buf += chunk.toString('utf8');
    const last = buf.lastIndexOf(end);
    if (last < 0) continue;
    const whole = buf.slice(0, last + end.length);
    buf = own(buf.slice(last + end.length));
    let start = 0, i;
    while ((i = whole.indexOf(end, start)) >= 0) { onItem(whole.slice(start, i)); start = i + end.length; n++; }
    if (n >= nextLog) { log(`discogs: ${kind} ${n}`); nextLog += 2_000_000; }
  }
  return n;
}

type Sig = { styles: Record<string, number>; labels: Record<string, number>; people: Record<string, number>; names: Record<string, string> };

export async function discogs(): Promise<number> {
  const ids = await selectAll<{ artist_key: string; name: string; discogs_ids: number[]; match_method: string }>('artist_ids?select=artist_key,name,discogs_ids,match_method');
  const titleRows = await selectAll<{ albums: { title: string; artist: string } | null; tracks: { album_title: string | null; artist: string } | null }>('list_items?select=albums(title,artist),tracks(album_title,artist)');
  const titles = new Map<string, Set<string>>();
  for (const r of titleRows) for (const [a, t] of [[r.albums?.artist, r.albums?.title], [r.tracks?.artist, r.tracks?.album_title]]) {
    if (!a || !t) continue; const k = a.trim().toLowerCase(); (titles.get(k) ?? titles.set(k, new Set()).get(k)!).add(norm(t));
  }
  const byDiscogs = new Map<number, string>(); // Discogs artist id -> our key
  for (const r of ids) for (const d of r.discogs_ids) byDiscogs.set(d, r.artist_key);
  const unresolved = new Map<string, string>(); // norm(primary name) -> our key
  for (const r of ids) if (!r.discogs_ids.length) unresolved.set(norm(primary(r.name)), r.artist_key);
  log(`discogs: ${byDiscogs.size} linked ids, ${unresolved.size} artists to match by name`);

  // ---- 1. masters
  const df = new Map<string, number>(); let N = 0;
  type Cand = { key: string; masters: number; maxYear: number; titles: Set<string> };
  const cands = new Map<number, Cand>();
  const mstyles = new Map<number, Map<string, number>>(); const mcount = new Map<number, number>();
  N = await each('masters', 'master', (raw) => {
    const x = raw.replace(/<videos>[\s\S]*<\/videos>/, '');
    const tags = new Set<string>();
    for (const m of x.matchAll(/<style>([^<]*)<\/style>/g)) tags.add('s:' + dec(m[1]!));
    for (const m of x.matchAll(/<genre>([^<]*)<\/genre>/g)) tags.add('g:' + dec(m[1]!));
    for (const t of tags) df.set(t, (df.get(t) ?? 0) + 1);
    const block = /<artists>([\s\S]*?)<\/artists>/.exec(x)?.[1]; if (!block) return;
    for (const m of block.matchAll(/<id>(\d+)<\/id>\s*<name>([^<]*)<\/name>/g)) {
      const id = +m[1]!;
      let key = byDiscogs.get(id);
      if (!key) {
        const k = unresolved.get(norm(strip(dec(m[2]!)))); if (!k) continue;
        const c = cands.get(id) ?? { key: k, masters: 0, maxYear: 0, titles: new Set<string>() };
        c.masters++; c.maxYear = Math.max(c.maxYear, +(/<year>(\d{4})<\/year>/.exec(x)?.[1] ?? 0));
        if (c.titles.size < 80) c.titles.add(own(norm(dec(/<title>([^<]*)<\/title>/.exec(x)?.[1] ?? ''))));
        cands.set(id, c);
      }
      const st = mstyles.get(id) ?? new Map<string, number>();
      for (const t of tags) st.set(own(t), (st.get(t) ?? 0) + 1);
      mstyles.set(id, st); mcount.set(id, (mcount.get(id) ?? 0) + 1);
    }
  });

  // Resolve name-only artists: an album from our lists decides; else a clearly dominant, recent candidate.
  const thisYear = new Date().getUTCFullYear();
  const newlyResolved: { artist_key: string; discogs_ids: number[]; match_method: string; match_confidence: number }[] = [];
  for (const key of new Set(unresolved.values())) {
    const cs = [...cands].filter(([, c]) => c.key === key);
    const ours = titles.get(key) ?? new Set();
    const conf = cs.filter(([, c]) => [...c.titles].some((t) => ours.has(t)));
    const recent = cs.filter(([, c]) => c.maxYear >= thisYear - 15).sort((a, b) => b[1].masters - a[1].masters);
    let pick: number | null = null, method = 'none', confidence = 0;
    if (conf.length) { pick = conf[0]![0]; method = 'catalogue'; confidence = 0.9; }
    else if (recent.length === 1 || (recent.length > 1 && recent[0]![1].masters >= 3 * recent[1]![1].masters)) { pick = recent[0]![0]; method = 'heuristic'; confidence = 0.5; }
    if (pick != null) { byDiscogs.set(pick, key); newlyResolved.push({ artist_key: key, discogs_ids: [pick], match_method: method, match_confidence: confidence }); }
  }
  for (const r of newlyResolved) {
    const prev = ids.find((x) => x.artist_key === r.artist_key)!;
    await update('artist_ids', `artist_key=eq.${encodeURIComponent(r.artist_key)}`, prev.match_method === 'none' ? r : { discogs_ids: r.discogs_ids });
  }
  log(`discogs: masters ${N}; resolved by name ${newlyResolved.length}`);

  // ---- 2. releases
  const LMAX = 16_000_000, PMAX = 48_000_000;
  const labelCount = new Uint32Array(LMAX), personCount = new Uint32Array(PMAX);
  type Acc = { releases: number; labels: Map<number, number>; people: Map<number, { n: number; role: string }>; styles: Map<string, number> };
  const acc = new Map<string, Acc>();
  const names = new Map<string, string>();
  const total = await each('releases', 'release', (x) => {
    const labs = [...x.matchAll(/<label name="([^"]*)" catno="[^"]*" id="(\d+)"/g)].map((m) => ({ id: +m[2]!, name: m[1]! })).filter((l) => !NOT_A_LABEL.test(dec(l.name)));
    const seenL = new Set<number>();
    for (const l of labs) if (!seenL.has(l.id) && l.id < LMAX) { seenL.add(l.id); labelCount[l.id]!++; }
    const extra = [...x.matchAll(/<extraartists>([\s\S]*?)<\/extraartists>/g)].map((m) => m[1]!).join('');
    const credits = [...extra.matchAll(/<id>(\d+)<\/id>\s*<name>([^<]*)<\/name>[\s\S]*?<role>([^<]*)<\/role>/g)].map((m) => ({ id: +m[1]!, name: m[2]!, role: m[3]! }));
    const seenP = new Set<number>();
    for (const c of credits) if (!seenP.has(c.id) && c.id < PMAX) { seenP.add(c.id); personCount[c.id]!++; }
    const main = /<artists>([\s\S]*?)<\/artists>/.exec(x)?.[1] ?? '';
    const mains = [...main.matchAll(/<id>(\d+)<\/id>/g)].map((m) => +m[1]!);
    for (const id of mains) {
      const key = byDiscogs.get(id); if (!key) continue;
      const a = acc.get(key) ?? { releases: 0, labels: new Map(), people: new Map(), styles: new Map() };
      a.releases++;
      for (const l of seenL) { a.labels.set(l, (a.labels.get(l) ?? 0) + 1); if (!names.has('L' + l)) names.set('L' + l, own(dec(labs.find((z) => z.id === l)!.name))); }
      for (const c of credits) {
        if (mains.includes(c.id) || NOISE.test(c.role)) continue;
        const p = a.people.get(c.id); if (p) p.n++; else a.people.set(c.id, { n: 1, role: own(shortRole(dec(c.role))) });
        if (!names.has('P' + c.id)) names.set('P' + c.id, own(strip(dec(c.name))));
      }
      if (!mcount.get(id)) for (const m of x.matchAll(/<(style|genre)>([^<]*)<\/\1>/g)) { const t = (m[1] === 'style' ? 's:' : 'g:') + dec(m[2]!); a.styles.set(own(t), (a.styles.get(t) ?? 0) + 1); }
      acc.set(key, a);
    }
  });
  log(`discogs: releases ${total}; artists with release data ${acc.size}`);

  // ---- 3. per-artist fingerprints (top 40 of each, to keep rows small)
  const idf = (t: string) => Math.log(N / Math.max(1, df.get(t) ?? 1));
  const top = (m: Map<string, number>, n = 40) => Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v * 1e4) / 1e4]));
  const keyIds = new Map<string, number[]>();
  for (const [id, key] of byDiscogs) (keyIds.get(key) ?? keyIds.set(key, []).get(key)!).push(id);
  const rows: object[] = [];
  for (const [key, dids] of keyIds) {
    const a = acc.get(key);
    // Styles: from masters (albums) where we have them, else from releases.
    const counts = new Map<string, number>(); let base = 0;
    for (const id of dids) { const st = mstyles.get(id); if (st) { base += mcount.get(id)!; for (const [t, c] of st) counts.set(t, (counts.get(t) ?? 0) + c); } }
    if (!base && a) { base = a.releases; for (const [t, c] of a.styles) counts.set(t, c); }
    const styles = new Map([...counts].map(([t, c]) => [t, (c / Math.max(1, base)) * idf(t)]));
    const labels = new Map<string, number>(), people = new Map<string, number>(); const nm: Record<string, string> = {};
    if (a) {
      for (const [l, c] of a.labels) labels.set(String(l), (c / a.releases) * Math.log(total / Math.max(1, labelCount[l]!)));
      for (const [p, q] of a.people) people.set(String(p), (q.n / a.releases) / Math.log(2 + personCount[p]!));
    }
    const S: Sig = { styles: top(styles), labels: top(labels), people: top(people), names: nm };
    for (const l of Object.keys(S.labels)) nm['L' + l] = names.get('L' + l) ?? '';
    for (const p of Object.keys(S.people)) nm['P' + p] = `${names.get('P' + p) ?? ''}|${a?.people.get(+p)?.role ?? ''}`;
    rows.push({ artist_key: key, styles: S.styles, labels: S.labels, people: S.people, names: nm, discogs_fetched_at: new Date().toISOString() });
  }
  await upsert('artist_signals', rows, 'artist_key', 200);
  log(`discogs: fingerprints for ${rows.length} artists`);
  return rows.length;
}
