// Force layout + canvas renderer for the graph page (ARCHITECTURE §9).
//
// People are pulled together by who knows whom: invites and connections pull the
// same, less for a tie to someone with many ties (see socialPull). With taste on,
// every pair who share picks or related artists is also joined by a spring whose
// pull is proportional to their similarity. Taste springs only pull: a weak match never pushes two people
// apart (see pullOnly). Nodes can be dragged; the simulation reheats and settles again.
//
// Spectral start: the first layout starts from positions worked out from the ties
// (spectral.ts), so groups begin apart instead of getting stuck in a ring.
//
// Phased forces: each layout starts with collision off and the heat held, so nodes
// pass through each other and groups gather instead of getting stuck behind someone
// on the wrong side. Collision then fades in and the layout cools as usual.
import {
  forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY,
  type Simulation, type SimulationLinkDatum, type SimulationNodeDatum,
} from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { labToLch, oklchToHex, rgbToOklab } from './colors';
import { groundColor, role } from './theme.svelte';
import { spectralLayout } from './spectral';

export type GNode = SimulationNodeDatum & { id: string; handle: string; tile: HTMLCanvasElement | null; dist: number };
/** weight: overlap normalised to 0..1 (1 = the most similar pair in the group). */
export type GLink = SimulationLinkDatum<GNode> & { kind: 'invite' | 'connection' | 'taste'; weight: number; shared: number };

// The graph sits on light paper (clarity first), so palette colours are darkened
// enough to read on it: some palettes' edge colours are pale, chosen for a dark ground.
function onPaper(hex: string, maxL = 0.5): string {
  const n = parseInt(hex.slice(1), 16);
  const { l, c, h } = labToLch(rgbToOklab((n >> 16) & 255, (n >> 8) & 255, n & 255));
  return oklchToHex({ l: Math.min(l, maxL), c: Math.max(c, 0.06), h });
}

const COL = {
  get ground() { return groundColor('paper-50'); },
  taste: oklchToHex({ l: 0.7, c: 0.11, h: 62 }),
  get label() { return groundColor('paper-ink'); },
  get halo() { return groundColor('paper-50'); },
  get dim() { return groundColor('paper-300'); },
  get invite() { return onPaper(role('edgeInvite')); },
  get mark() { return onPaper(role('edgeTaste')); },
};

// Tuned on synthetic group graphs: about 30% fewer crossing lines than collision
// from the start. Turning charge down too made it worse (everything clumped).
const START_HEAT = 0.9;
const GHOST_TICKS = 100; // collision off, heat held at START_HEAT
const SOLID_RAMP = 30; // ticks for collision to fade back in

// A social tie's pull before dividing by √ of the busier end's tie count: 0.9 between
// two people with one tie each, 0.3 for a tie to someone with nine.
const TIE_PULL = 0.9;
// Taste springs' pull at the most similar pair (plus a 0.02 floor). Keep it at or below
// a typical tie so who-knows-whom shapes the map and taste only nudges it. Everyone
// with any overlap gets a spring, so even a weak pull adds up.
const TASTE_PULL = 0.25;

const DRAG_SLOP = 4;

/**
 * Springs that only pull. Like d3's forceLink, but a pair already closer than its rest
 * length is left alone. Taste rest lengths grow as similarity falls, so with ordinary
 * springs a weak match pushed people out of the group their friends hold them in.
 * Also resolves each link's source and target to nodes (the renderer relies on it).
 */
function pullOnly(links: GLink[], length: (l: GLink) => number, strength: (l: GLink) => number) {
  let springs: { s: GNode; t: GNode; len: number; k: number }[] = [];
  const force = (alpha: number) => {
    for (const { s, t, len, k } of springs) {
      const dx = t.x! + t.vx! - s.x! - s.vx!, dy = t.y! + t.vy! - s.y! - s.vy!;
      const d = Math.hypot(dx, dy);
      if (d <= len) continue;
      const f = ((d - len) / d) * alpha * k * 0.5;
      t.vx! -= dx * f; t.vy! -= dy * f;
      s.vx! += dx * f; s.vy! += dy * f;
    }
  };
  force.initialize = (nodes: GNode[]) => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const node = (e: string | number | GNode) => (typeof e === 'object' ? e : byId.get(String(e)));
    springs = [];
    for (const l of links) {
      const s = node(l.source), t = node(l.target);
      if (!s || !t) continue;
      l.source = s; l.target = t;
      const k = strength(l);
      if (k > 0) springs.push({ s, t, len: length(l), k });
    }
  };
  return force;
} // px of movement before a press counts as a drag, not a tap

export class GraphView {
  private ctx: CanvasRenderingContext2D;
  private sim: Simulation<GNode, GLink>;
  private zoomer: ZoomBehavior<HTMLCanvasElement, unknown>;
  private transform: ZoomTransform = zoomIdentity;
  private w = 0;
  private h = 0;
  private ticks = Infinity; // since the last relayout; Infinity = solid (no layout yet)
  private drag: { node: GNode; id: number; x0: number; y0: number; moved: boolean } | null = null;
  nodes: GNode[] = [];
  links: GLink[] = [];
  /** Taste springs pull only when this is on (they're never drawn). */
  useTaste = true;
  /** Nodes drawn with an outline: on /me, the people you're connected to. */
  marked = new Set<string>();
  /** Style matches (the closest 10% of member pairs), by pair key a|b with a < b: drawn as thin solid lines. */
  styleMatches = new Set<string>();
  /** The selected member's nearest members, closest first: drawn bold, fading with rank. */
  focus: string[] = [];
  center = '';
  radius = 1; // highlighted hops; Infinity = everyone
  hover: GNode | null = null;
  onpick: (n: GNode) => void = () => {};
  onhover: (n: GNode | null) => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.sim = forceSimulation<GNode, GLink>().on('tick', () => {
      if (++this.ticks < GHOST_TICKS) this.sim.alpha(START_HEAT);
      this.draw();
    });

    // Pan/zoom on the background only; presses on a node start a drag instead.
    this.zoomer = zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.3, 4])
      .filter((e: Event) => {
        if (e.type === 'wheel' || e.type === 'dblclick') return true;
        const p = this.eventPoint(e);
        return !p || !this.hit(p[0], p[1]);
      })
      .on('zoom', (e) => {
        this.transform = e.transform;
        this.draw();
      });
    select(canvas).call(this.zoomer);

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
  }

  private eventPoint(e: Event): [number, number] | null {
    const r = this.canvas.getBoundingClientRect();
    const t = (e as TouchEvent).touches?.[0];
    if (t) return [t.clientX - r.left, t.clientY - r.top];
    const m = e as MouseEvent;
    return typeof m.clientX === 'number' ? [m.clientX - r.left, m.clientY - r.top] : null;
  }

  private onDown = (e: PointerEvent) => {
    const node = this.hit(e.offsetX, e.offsetY);
    if (!node) return;
    e.preventDefault();
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = { node, id: e.pointerId, x0: e.offsetX, y0: e.offsetY, moved: false };
  };

  private onMove = (e: PointerEvent) => {
    if (this.drag && e.pointerId === this.drag.id) {
      const d = this.drag;
      if (!d.moved && Math.hypot(e.offsetX - d.x0, e.offsetY - d.y0) < DRAG_SLOP) return;
      if (!d.moved) {
        d.moved = true;
        this.sim.alphaTarget(0.3).restart();
      }
      const [x, y] = this.transform.invert([e.offsetX, e.offsetY]);
      d.node.fx = x;
      d.node.fy = y;
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    const n = this.hit(e.offsetX, e.offsetY);
    if (n !== this.hover) {
      this.hover = n;
      this.canvas.style.cursor = n ? 'pointer' : 'grab';
      this.onhover(n);
      this.draw();
    }
  };

  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (d.moved) {
      d.node.fx = null;
      d.node.fy = null;
      this.sim.alphaTarget(0);
      this.canvas.style.cursor = 'pointer';
    } else if (e.type === 'pointerup') {
      this.onpick(d.node);
    }
  };

  resize(w: number, h: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.relayout();
  }

  /**
   * Replace data. Keeps positions of nodes that already exist. With `settle: false`
   * nothing moves: new lines are drawn where people already are (the People tab on
   * /me, so a tap doesn't send everyone sliding).
   */
  setData(nodes: GNode[], links: GLink[], center: string, settle = true) {
    const old = new Map(this.nodes.map((n) => [n.id, n]));
    this.nodes = nodes.map((n) => Object.assign(n, { x: old.get(n.id)?.x, y: old.get(n.id)?.y }));
    this.center = center;
    if (settle || this.nodes.some((n) => n.x == null)) {
      this.links = links;
      this.relayout();
      return;
    }
    const byId = new Map(this.nodes.map((n) => [n.id, n]));
    const end = (e: string | number | GNode) => (typeof e === 'object' ? byId.get(e.id) : byId.get(String(e)));
    this.links = links.flatMap((l) => {
      const s = end(l.source), t = end(l.target);
      return s && t ? [{ ...l, source: s, target: t }] : [];
    });
    this.draw();
  }

  /** Fit everyone into view: undoes any zoom and pan, centred on the group. */
  recenter() {
    const pts = this.nodes.filter((n) => n.x != null);
    if (!pts.length || !this.w) return;
    const xs = pts.map((n) => n.x!), ys = pts.map((n) => n.y!);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const pad = 56; // room for the tiles and their labels
    const k = Math.max(0.3, Math.min(2, (this.w - pad * 2) / Math.max(1, x1 - x0), (this.h - pad * 2) / Math.max(1, y1 - y0)));
    const t = zoomIdentity.translate(this.w / 2 - k * (x0 + x1) / 2, this.h / 2 - k * (y0 + y1) / 2).scale(k);
    select(this.canvas).call(this.zoomer.transform, t);
  }

  setTaste(on: boolean) {
    if (on === this.useTaste) return;
    this.useTaste = on;
    this.relayout();
  }

  setRadius(r: number) {
    this.radius = r;
    this.draw();
  }

  private relayout() {
    if (!this.w) return;
    const cx = this.w / 2, cy = this.h / 2;
    const span = Math.min(this.w, this.h);
    const collide = forceCollide<GNode>(18);
    const phasedCollide = Object.assign(
      (alpha: number) => {
        const solid = Math.min(1, Math.max(0, (this.ticks - GHOST_TICKS) / SOLID_RAMP));
        if (solid > 0) collide.strength(solid)(alpha);
      },
      { initialize: (nodes: GNode[], random: () => number) => collide.initialize?.(nodes, random) },
    );

    const social = this.links.filter((l) => l.kind !== 'taste');
    const taste = this.links.filter((l) => l.kind === 'taste');
    // Every tie (invite or connection) pulls the same, divided by √ of the busier
    // person's tie count, so someone tied to everyone doesn't hold them all at one
    // distance in a ring, and the ties among those people can sort them into groups.
    const endId = (e: string | number | GNode) => (typeof e === 'object' ? e.id : String(e));
    const ties = new Map<string, number>();
    for (const l of social) for (const id of [endId(l.source), endId(l.target)]) ties.set(id, (ties.get(id) ?? 0) + 1);
    const socialPull = (l: GLink) =>
      TIE_PULL / Math.sqrt(Math.max(ties.get(endId(l.source)) ?? 1, ties.get(endId(l.target)) ?? 1));
    this.placeNew(social, socialPull, cx, cy, span); // before sim.nodes(), which fills in d3's default spots
    this.sim.nodes(this.nodes).force('collide', phasedCollide);
    this.sim
      .force('charge', forceManyBody<GNode>().strength(-260).distanceMax(span))
      .force('x', forceX<GNode>(cx).strength(0.03))
      .force('y', forceY<GNode>(cy).strength(0.05))
      .force('link', forceLink<GNode, GLink>(social).id((n) => n.id)
        .strength(socialPull)
        .distance(span * 0.2))
      .force('taste', pullOnly(taste,
        (l) => span * (0.1 + 0.45 * (1 - l.weight)),
        (l) => (this.useTaste ? 0.02 + TASTE_PULL * l.weight : 0)));
    this.ticks = 0;
    this.sim.alpha(START_HEAT).restart();
  }

  /**
   * Starting positions for people who have none. On the first layout everyone starts
   * from the spectral layout of who-knows-whom (spectral.ts), so groups start apart.
   * Someone new to an existing layout starts at the middle of the people they're tied
   * to (or d3's default spot if none are placed), so nobody else moves.
   */
  private placeNew(social: GLink[], pull: (l: GLink) => number, cx: number, cy: number, span: number) {
    const fresh = this.nodes.filter((n) => n.x == null || n.y == null);
    if (!fresh.length) return;
    const endId = (e: string | number | GNode) => (typeof e === 'object' ? e.id : String(e));
    if (fresh.length === this.nodes.length) {
      const ids = this.nodes.map((n) => n.id);
      const pos = spectralLayout(ids, social.map((l) => ({ a: endId(l.source), b: endId(l.target), w: pull(l) })), span * 0.3);
      // A pixel of spread so people with identical ties don't start on the same spot.
      this.nodes.forEach((n, i) => {
        const p = pos.get(n.id)!;
        n.x = cx + p.x + Math.cos(i * 2.4);
        n.y = cy + p.y + Math.sin(i * 2.4);
      });
      return;
    }
    const byId = new Map(this.nodes.map((n) => [n.id, n]));
    for (const n of fresh) {
      const placed = social
        .flatMap((l) => (endId(l.source) === n.id ? [endId(l.target)] : endId(l.target) === n.id ? [endId(l.source)] : []))
        .map((id) => byId.get(id))
        .filter((m): m is GNode => m != null && m.x != null && m.y != null);
      if (!placed.length) continue;
      n.x = placed.reduce((s, m) => s + m.x!, 0) / placed.length + 10 * Math.cos(n.id.length);
      n.y = placed.reduce((s, m) => s + m.y!, 0) / placed.length + 10 * Math.sin(n.id.length);
    }
  }

  private inCircle(n: GNode) {
    return n.dist <= this.radius;
  }

  private hit(px: number, py: number): GNode | null {
    const [x, y] = this.transform.invert([px, py]);
    let best: GNode | null = null;
    let bestD = 16 / this.transform.k + 4;
    for (const n of this.nodes) {
      const d = Math.hypot((n.x ?? 0) - x, (n.y ?? 0) - y);
      if (d < bestD) (best = n), (bestD = d);
    }
    return best;
  }

  draw() {
    const { ctx, w, h } = this;
    if (!w) return;
    const k = this.transform.k;
    ctx.save();
    ctx.fillStyle = COL.ground;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(this.transform.x, this.transform.y);
    ctx.scale(k, k);

    // Style matches: thin solid lines in the taste colour, under everything else.
    const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    ctx.lineCap = 'round';
    for (const l of this.links) {
      if (l.kind !== 'taste') continue;
      const s = l.source as GNode, t = l.target as GNode;
      if (s.x == null || t.x == null || !this.styleMatches.has(pair(s.id, t.id))) continue;
      ctx.globalAlpha = this.inCircle(s) && this.inCircle(t) ? 0.7 : 0.2;
      ctx.strokeStyle = COL.mark;
      ctx.lineWidth = 1.5 / k;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y!);
      ctx.lineTo(t.x, t.y!);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Invites and connections: solid lines in the invite colour, invites heavier.
    for (const l of this.links) {
      if (l.kind === 'taste') continue;
      const s = l.source as GNode, t = l.target as GNode;
      if (s.x == null || t.x == null) continue;
      const on = this.inCircle(s) && this.inCircle(t);
      ctx.globalAlpha = on ? 0.8 : 0.2;
      ctx.strokeStyle = COL.invite;
      ctx.lineWidth = (l.kind === 'invite' ? 2.5 : 1.25) / k;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y!);
      ctx.lineTo(t.x, t.y!);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // The selected member's nearest members: bold round dots, fading from the closest to the third.
    const centre = this.nodes.find((n) => n.id === this.center);
    if (centre?.x != null) {
      ctx.setLineDash([0.01, 8 / k]);
      ctx.lineCap = 'round';
      this.focus.slice(0, 3).forEach((id, i) => {
        const n = this.nodes.find((m) => m.id === id);
        if (n?.x == null) return;
        ctx.globalAlpha = [0.9, 0.6, 0.35][i]!;
        ctx.strokeStyle = COL.mark;
        ctx.lineWidth = 4 / k;
        ctx.beginPath();
        ctx.moveTo(centre.x!, centre.y!);
        ctx.lineTo(n.x!, n.y!);
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // Nodes: the member's #1 as a 6×6 mosaic square
    ctx.imageSmoothingEnabled = false;
    for (const n of this.nodes) {
      if (n.x == null) continue;
      const isCenter = n.id === this.center;
      const size = isCenter ? 36 : 24;
      ctx.globalAlpha = this.inCircle(n) ? 1 : 0.25;
      // Same look as the avatar on profiles: corners rounded by 1/8 of the size.
      const x = n.x - size / 2, y = n.y! - size / 2, r = size / 8;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, size, size, r);
      ctx.clip();
      if (n.tile) ctx.drawImage(n.tile, x, y, size, size);
      else {
        ctx.fillStyle = COL.dim;
        ctx.fillRect(x, y, size, size);
      }
      ctx.restore();
      if (isCenter || this.marked.has(n.id) || n === this.hover || n === this.drag?.node) {
        ctx.strokeStyle = COL.label;
        ctx.lineWidth = 1.5 / k;
        ctx.beginPath();
        ctx.roundRect(x - 3, y - 3, size + 6, size + 6, r + 3);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Labels: centre, hovered, and everyone in small circles
    const inCount = this.nodes.filter((n) => this.inCircle(n)).length;
    ctx.font = `500 ${12 / k}px "Schibsted Grotesk", sans-serif`;
    ctx.textAlign = 'center';
    for (const n of this.nodes) {
      if (n.x == null) continue;
      const show = n.id === this.center || n === this.hover || (this.inCircle(n) && inCount <= 24);
      if (!show) continue;
      const size = n.id === this.center ? 36 : 24;
      // A paper-coloured halo keeps labels readable where they cross lines.
      ctx.lineWidth = 3 / k;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = COL.halo;
      ctx.strokeText(`@${n.handle}`, n.x, n.y! + size / 2 + 16 / k);
      ctx.fillStyle = COL.label;
      ctx.fillText(`@${n.handle}`, n.x, n.y! + size / 2 + 16 / k);
    }
    ctx.restore();
  }

  destroy() {
    this.sim.stop();
    select(this.canvas).on('.zoom', null);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
  }
}
