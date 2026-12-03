// Design directions board: draws real lists from the live site in four styles.
// Standalone (no build step) so it can sit in public/ and be shared as a link.
const SUPABASE = 'https://ydjsuchsmylgwegotwhq.supabase.co';
// The publishable key: public by design, the same one the site ships in its bundle.
const KEY = 'sb_publishable_wKxQKAQV_jWF2SuSnlF88A_UWamtWuF';
const YEAR = 2026;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- colour

const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const THERMAL = [
  [0, '#0b0710'], [0.14, '#2a0f4f'], [0.3, '#6b1d7a'], [0.48, '#b8325e'],
  [0.64, '#e8602c'], [0.79, '#f7a531'], [0.91, '#fbe38a'], [1, '#fffaf0'],
].map(([t, c]) => [t, hexToRgb(c)]);
function thermal(t) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < THERMAL.length; i++) {
    const [t1, c1] = THERMAL[i];
    if (t <= t1) {
      const [t0, c0] = THERMAL[i - 1];
      const k = (t - t0) / (t1 - t0);
      return [0, 1, 2].map((j) => Math.round(c0[j] + (c1[j] - c0[j]) * k));
    }
  }
  return THERMAL[THERMAL.length - 1][1];
}
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const CHAMONIX_INKS = ['#F2C621', '#008FF8', '#E2C2A2', '#E23B0E', '#B6AA0D'];

// ---------------------------------------------------------------- tone

const images = new Map();
function loadImage(url) {
  if (!images.has(url)) {
    images.set(url, new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    }));
  }
  return images.get(url);
}
const artAt = (base, px) => {
  if (!base) return null;
  if (base.includes('coverartarchive.org')) {
    const snap = px <= 250 ? 250 : px <= 500 ? 500 : 1200;
    return base.replace('{w}', String(snap)).replace(/-\{w\}x\{h\}|\{w\}x\{h\}/, String(snap));
  }
  return base.replace('{w}', String(px)).replace('{h}', String(px));
};

/** Luminance grid, cover-fitted with an optional zoom (the oversize crop). */
function toneOf(img, cols, rows, zoom = 1) {
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const s = Math.max(cols / img.naturalWidth, rows / img.naturalHeight) * zoom;
  const w = img.naturalWidth * s, h = img.naturalHeight * s;
  ctx.drawImage(img, (cols - w) / 2, (rows - h) / 2, w, h);
  let data;
  try { data = ctx.getImageData(0, 0, cols, rows).data; } catch { return seeded('x', cols, rows); }
  const out = new Float32Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  return levels(out);
}
function levels(t) {
  const s = Float32Array.from(t).sort();
  const lo = s[Math.floor(s.length * 0.02)], hi = s[Math.floor(s.length * 0.98)];
  const span = Math.max(0.08, hi - lo);
  return t.map((v) => Math.min(1, Math.max(0, (v - lo) / span)));
}
function blur(t, cols, rows, passes = 2) {
  let a = Float32Array.from(t);
  const b = new Float32Array(t.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let s = 0, n = 0;
      for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx >= 0 && xx < cols) { s += a[y * cols + xx]; n++; } }
      b[y * cols + x] = s / n;
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy >= 0 && yy < rows) { s += b[yy * cols + x]; n++; } }
      a[y * cols + x] = s / n;
    }
  }
  return a;
}
/** A soft seeded picture for entries without art. */
function seeded(seed, cols, rows) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0), h / 0xffffffff);
  const L = [0, 1].map(() => ({ x: rnd() * cols, y: rnd() * rows, r: (0.4 + rnd() * 0.5) * cols }));
  const out = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    let t = 0;
    for (const l of L) t += Math.max(0, 1 - Math.hypot(x - l.x, y - l.y) / l.r);
    out[y * cols + x] = Math.min(1, t);
  }
  return out;
}

// ---------------------------------------------------------------- renderers

const BAYER = [
  [0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26], [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25], [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21],
];
const coverage = (t) => 0.04 + 0.76 * Math.min(1, Math.max(0, 0.5 + (t - 0.5) * 1.5));

/** A: two-tone Bayer pins in one ink (the site today). */
function drawDither(ctx, tone, cols, rows, pitch, { ink, ground }) {
  ctx.fillStyle = ground; ctx.fillRect(0, 0, cols * pitch, rows * pitch);
  ctx.fillStyle = ink;
  const pin = Math.max(1, Math.round(pitch * 0.55)), off = (pitch - pin) / 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (coverage(tone[r * cols + c]) * 64 > BAYER[r & 7][c & 7] + 0.5) ctx.fillRect(c * pitch + off, r * pitch + off, pin, pin);
  }
}

/** D: Bayer pins, each coloured by its tone on the thermal ramp. */
function drawThermalDither(ctx, tone, cols, rows, pitch, { ground }) {
  ctx.fillStyle = ground; ctx.fillRect(0, 0, cols * pitch, rows * pitch);
  const pin = Math.max(1, Math.round(pitch * 0.62)), off = (pitch - pin) / 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const t = tone[r * cols + c];
    if (coverage(t) * 64 > BAYER[r & 7][c & 7] + 0.5) {
      ctx.fillStyle = rgb(thermal(0.25 + t * 0.75));
      ctx.fillRect(c * pitch + off, r * pitch + off, pin, pin);
    }
  }
}

/** Bilinear sample of a tone grid at fractional cell coordinates. */
function sample(tone, cols, rows, x, y) {
  x = Math.min(cols - 1.001, Math.max(0, x)); y = Math.min(rows - 1.001, Math.max(0, y));
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * cols + x0;
  return (tone[i] * (1 - fx) + tone[i + 1] * fx) * (1 - fy) + (tone[i + cols] * (1 - fx) + tone[i + cols + 1] * fx) * fy;
}

/** Marching squares: one path per level, linearly interpolated, in canvas pixels. */
function isolines(ctx, tone, cols, rows, sx, sy, level) {
  ctx.beginPath();
  const lerp = (a, b) => (level - a) / (b - a);
  for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) {
    const a = tone[y * cols + x], b = tone[y * cols + x + 1], c = tone[(y + 1) * cols + x + 1], d = tone[(y + 1) * cols + x];
    const idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const T = () => [(x + lerp(a, b)) * sx, y * sy];
    const R = () => [(x + 1) * sx, (y + lerp(b, c)) * sy];
    const B = () => [(x + lerp(d, c)) * sx, (y + 1) * sy];
    const Lf = () => [x * sx, (y + lerp(a, d)) * sy];
    const seg = (p, q) => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
    switch (idx) {
      case 1: case 14: seg(Lf(), B()); break;
      case 2: case 13: seg(B(), R()); break;
      case 3: case 12: seg(Lf(), R()); break;
      case 4: case 11: seg(T(), R()); break;
      case 6: case 9: seg(T(), B()); break;
      case 7: case 8: seg(Lf(), T()); break;
      case 5: seg(Lf(), T()); seg(B(), R()); break;
      case 10: seg(Lf(), B()); seg(T(), R()); break;
    }
  }
  ctx.stroke();
}

/** B: filled thermal bands with dark isolines between them. `phase` drifts the bands. */
function drawThermalContour(ctx, tone, cols, rows, W, H, { bands = 9, phase = 0, lineW = 1 }) {
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const fx = (cols - 1) / W, fy = (rows - 1) / H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = sample(tone, cols, rows, x * fx, y * fy);
    const q = Math.floor(t * bands + phase) - phase; // quantise into bands, shifted by phase
    const c = thermal(0.08 + Math.min(1, Math.max(0, q / bands)) * 0.92);
    const i = (y * W + x) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = 'rgba(11,7,16,0.85)';
  ctx.lineWidth = lineW;
  for (let k = 1; k < bands; k++) isolines(ctx, tone, cols, rows, W / (cols - 1), H / (rows - 1), (k - (phase % 1)) / bands);
}

/** C: isolines only, cycling through the palette's inks, on the olive ground. */
function drawTopo(ctx, tone, cols, rows, W, H, { ground, bands = 12, phase = 0, lineW = 1.1 }) {
  ctx.fillStyle = ground; ctx.fillRect(0, 0, W, H);
  ctx.lineWidth = lineW; ctx.lineJoin = 'round';
  for (let k = 0; k < bands; k++) {
    const level = (k + 0.5 + (phase % 1)) / bands;
    if (level <= 0.02 || level >= 0.98) continue;
    ctx.strokeStyle = CHAMONIX_INKS[k % CHAMONIX_INKS.length];
    ctx.globalAlpha = 0.45 + 0.55 * level;
    isolines(ctx, tone, cols, rows, W / (cols - 1), H / (rows - 1), level);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- styles

const OLIVE = '#23281a';
const NIGHT = '#0b0710';
const STYLES = [
  {
    id: 'A', name: 'Dither, olive', cls: '', ground: OLIVE,
    pitch: 'Today\'s site. Covers become two-tone dot screens, like gig posters, on a muted olive ground with a serif headline.',
    notes: ['<b>Keeps</b> everything as it is now.', '<b>Feels</b> quiet, crafted, a bit bookish.', '<b>Work:</b> none.'],
    draw(ctx, tone, cols, rows, W, H) { drawDither(ctx, tone, cols, rows, W / cols, { ink: '#F2C621', ground: OLIVE }); },
    grid: (W) => Math.round(W / 4.5),
  },
  {
    id: 'B', name: 'Contour, thermal', cls: 'thermal', ground: NIGHT, animated: true, smooth: true,
    pitch: 'Covers become heat maps: smooth contour bands from violet to white-hot, slowly drifting, on near-black, with heavy condensed type.',
    notes: ['<b>Changes</b> the ground, the colour, the type and the cover style.', '<b>Feels</b> loud, warm, closest to this year\'s Wrapped mood.', '<b>Work:</b> a new cover renderer and type; about a day.'],
    draw(ctx, tone, cols, rows, W, H, phase = 0) { drawThermalContour(ctx, tone, cols, rows, W, H, { phase, lineW: W > 200 ? 1.2 : 0.8 }); },
    grid: (W) => Math.round(W / 5),
  },
  {
    id: 'C', name: 'Contour, olive', cls: '', ground: OLIVE, animated: true, smooth: true,
    pitch: 'A middle path. Covers become topographic maps drawn in the park-palette inks on today\'s olive ground and type.',
    notes: ['<b>Keeps</b> the olive ground, palettes and serif type.', '<b>Changes</b> dots to contour lines.', '<b>Work:</b> the new renderer only; about half a day.'],
    draw(ctx, tone, cols, rows, W, H, phase = 0) { drawTopo(ctx, tone, cols, rows, W, H, { ground: OLIVE, phase, bands: W > 200 ? 12 : 7, lineW: W > 200 ? 1.2 : 0.9 }); },
    grid: (W) => Math.round(W / 4),
  },
  {
    id: 'D', name: 'Dither, thermal', cls: 'thermal', ground: NIGHT,
    pitch: 'Keeps the dot screen but colours every dot by heat, on near-black with the heavy condensed type from B.',
    notes: ['<b>Keeps</b> the dither and its loading motion.', '<b>Changes</b> the ground, colour and type.', '<b>Work:</b> colour and type only; a few hours.'],
    draw(ctx, tone, cols, rows, W) { drawThermalDither(ctx, tone, cols, rows, W / cols, { ground: NIGHT }); },
    grid: (W) => Math.round(W / 4.5),
  },
];

// ---------------------------------------------------------------- canvases

const animated = new Set(); // { canvas, style, tone, cols, rows, W, H, ctx }

function sizeCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.max(1, Math.round(canvas.clientWidth * dpr)), H = Math.max(1, Math.round(canvas.clientHeight * dpr));
  canvas.width = W; canvas.height = H;
  return { W, H };
}

async function paint(canvas, style, entry, { zoom = 1, animate = false } = {}) {
  const { W, H } = sizeCanvas(canvas);
  const cols = style.grid(W), rows = Math.max(2, Math.round(cols * (H / W)));
  const img = entry.art ? await loadImage(artAt(entry.art, W > 300 ? 600 : 200)) : null;
  let tone = img ? toneOf(img, cols, rows, zoom) : seeded(entry.title + entry.artist, cols, rows);
  if (style.smooth) tone = blur(tone, cols, rows, 2);
  const ctx = canvas.getContext('2d');
  style.draw(ctx, tone, cols, rows, W, H, 0);
  if (animate && style.animated && !reduceMotion) {
    const item = { canvas, style, tone, cols, rows, W, H, ctx, visible: false };
    animated.add(item);
    io.observe(canvas);
    canvas._anim = item;
  }
}

const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.target._anim) e.target._anim.visible = e.isIntersecting;
});

// Slow drift for the contour styles: about one band every eight seconds, at ~15fps.
let last = 0;
function tick(now) {
  if (now - last > 66) {
    last = now;
    const phase = now / 8000;
    for (const a of animated) if (a.visible && a.canvas.isConnected) a.style.draw(a.ctx, a.tone, a.cols, a.rows, a.W, a.H, phase);
  }
  requestAnimationFrame(tick);
}
if (!reduceMotion) requestAnimationFrame(tick);

// ---------------------------------------------------------------- data

async function rest(path) {
  const r = await fetch(`${SUPABASE}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

async function loadLists() {
  const [profiles, items] = await Promise.all([
    rest('profiles?select=id,handle'),
    rest(`list_items?select=user_id,rank,albums(title,artist,artwork_base)&kind=eq.albums&year=eq.${YEAR}&rank=lte.5&order=user_id,rank`),
  ]);
  const byUser = new Map();
  for (const it of items) {
    if (!it.albums) continue;
    if (!byUser.has(it.user_id)) byUser.set(it.user_id, []);
    byUser.get(it.user_id).push({ rank: it.rank, title: it.albums.title, artist: it.albums.artist, art: it.albums.artwork_base });
  }
  return profiles
    .filter((p) => (byUser.get(p.id) ?? []).length >= 5)
    .map((p) => ({ handle: p.handle, entries: byUser.get(p.id) }))
    .sort((a, b) => a.handle.localeCompare(b.handle));
}

// ---------------------------------------------------------------- render

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v; else if (k === 'html') n.innerHTML = v; else n.setAttribute(k, v);
  }
  for (const k of kids) n.append(k);
  return n;
};

function renderStrip(list) {
  const host = document.getElementById('strip');
  host.replaceChildren();
  const top = list.entries[0];
  for (const s of STYLES) {
    const c = el('canvas', { role: 'img', 'aria-label': `${top.title} by ${top.artist}, drawn in style ${s.id}` });
    host.append(el('figure', {}, c, el('figcaption', { html: `<b>${s.id}</b> · ${s.name}` })));
    requestAnimationFrame(() => paint(c, s, top, { animate: true }));
  }
}

function renderOptions(list) {
  const host = document.getElementById('options');
  for (const a of animated) io.unobserve(a.canvas);
  animated.clear();
  host.replaceChildren();
  for (const s of STYLES) {
    const field = el('canvas', { class: 'field', 'aria-hidden': 'true' });
    const ol = el('ol');
    const thumbs = [];
    for (const e of list.entries) {
      const c = el('canvas', { 'aria-hidden': 'true' });
      thumbs.push([c, e]);
      const meta = el('div', { class: 'meta' }, el('span', { class: 'title' }, e.title), el('span', { class: 'artist' }, e.artist));
      ol.append(el('li', {}, el('span', { class: 'n' }, String(e.rank)), c, meta));
    }
    const phone = el('div', { class: `phone ${s.cls}`, role: 'img', 'aria-label': `Style ${s.id}: @${list.handle}'s top five, ${s.name}` },
      field,
      el('div', { class: 'who' }, el('p', { class: 'handle' }, `@${list.handle}`), el('span', { class: 'sub' }, `My ${YEAR}, wrapped`)),
      ol);
    const card = el('article', { class: 'option', id: `option-${s.id}` },
      el('div', { class: 'tag' }, el('span', { class: 'letter', 'aria-hidden': 'true' }, s.id), el('h3', {}, `${s.id}. ${s.name}`)),
      phone,
      el('p', { class: 'pitch' }, s.pitch),
      el('ul', { class: 'notes', html: s.notes.map((n) => `<li>${n}</li>`).join('') }));
    host.append(card);
    requestAnimationFrame(() => {
      paint(field, s, list.entries[0], { zoom: 1.35, animate: true });
      for (const [c, e] of thumbs) paint(c, s, e);
    });
  }
}

function renderChoices() {
  const host = document.getElementById('choices');
  for (const s of STYLES) {
    host.append(el('label', {}, el('input', { type: 'radio', name: 'fav', value: s.id }), `${s.id}. ${s.name}`));
  }
  host.append(el('label', {}, el('input', { type: 'radio', name: 'fav', value: 'none' }), 'None of these'));
}

// ---------------------------------------------------------------- feedback

function wireForm() {
  const form = document.getElementById('vote');
  const status = document.getElementById('status');
  const button = form.querySelector('button');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fav = form.querySelector('input[name=fav]:checked')?.value;
    const why = document.getElementById('why').value.trim();
    const who = document.getElementById('who').value.trim();
    if (!fav && !why) {
      status.className = 'status err';
      status.textContent = 'Pick a favourite or write a note first.';
      return;
    }
    button.disabled = true;
    status.className = 'status';
    status.textContent = 'Sending…';
    const member = document.getElementById('member').value;
    const body = `[design-options] favourite: ${fav ?? 'none picked'}\n${why}`.trim();
    try {
      const r = await fetch(`${SUPABASE}/rest/v1/rpc/submit_feedback`, {
        method: 'POST',
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_body: body, p_contact: who || null, p_url: `/design/?member=${member}` }),
      });
      if (!r.ok) throw new Error(String(r.status));
      status.textContent = 'Thanks, that\'s in. You can send another if you change your mind.';
      form.reset();
    } catch {
      status.className = 'status err';
      status.textContent = 'That didn\'t send. Check your connection and try again.';
    } finally {
      button.disabled = false;
    }
  });
}

// ---------------------------------------------------------------- boot

async function main() {
  renderChoices();
  wireForm();
  const select = document.getElementById('member');
  let lists;
  try {
    lists = await loadLists();
  } catch {
    select.replaceChildren(el('option', {}, 'Couldn\'t load lists'));
    return;
  }
  if (!lists.length) { select.replaceChildren(el('option', {}, 'No lists yet')); return; }
  const wanted = new URLSearchParams(location.search).get('member');
  select.replaceChildren(...lists.map((l) => el('option', { value: l.handle }, `@${l.handle}`)));
  select.value = lists.some((l) => l.handle === wanted) ? wanted : lists[0].handle;
  select.disabled = false;
  const show = () => {
    const list = lists.find((l) => l.handle === select.value) ?? lists[0];
    renderStrip(list);
    renderOptions(list);
    const u = new URL(location.href);
    u.searchParams.set('member', list.handle);
    history.replaceState(null, '', u);
  };
  select.addEventListener('change', show);
  show();
}
main();
