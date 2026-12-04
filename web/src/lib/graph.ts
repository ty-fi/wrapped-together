// Force layout + canvas renderer for the graph page (ARCHITECTURE §9).
//
// Two layouts:
//  - taste (default): every pair of members who share albums is joined by a
//    spring whose pull is proportional to their overlap, so people with similar
//    lists drift together. Invite links are drawn but barely pull.
//  - rings: nodes are pinned to rings by hop distance from the centre person,
//    so ring k means "k steps away".
// Nodes can be dragged; the simulation reheats and the springs settle again.
import {
  forceCollide, forceLink, forceManyBody, forceRadial, forceSimulation, forceX, forceY,
  type Simulation, type SimulationLinkDatum, type SimulationNodeDatum,
} from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { labToLch, oklchToHex, rgbToOklab } from './colors';
import { groundColor, role } from './theme.svelte';

export type GNode = SimulationNodeDatum & { id: string; handle: string; tile: HTMLCanvasElement | null; dist: number };
/** weight: overlap normalised to 0..1 (1 = the most similar pair in the group). */
export type GLink = SimulationLinkDatum<GNode> & { kind: 'invite' | 'taste'; weight: number; shared: number };
export type Layout = 'taste' | 'rings';

// The graph sits on light paper (clarity first), so palette colours are darkened
// enough to read on it: some palettes' edge colours are pale, chosen for a dark ground.
function onPaper(hex: string, maxL = 0.5): string {
  const n = parseInt(hex.slice(1), 16);
  const { l, c, h } = labToLch(rgbToOklab((n >> 16) & 255, (n >> 8) & 255, n & 255));
  return oklchToHex({ l: Math.min(l, maxL), c: Math.max(c, 0.06), h });
}

const COL = {
  get ground() { return groundColor('paper-50'); },
  get ring() { return groundColor('paper-100'); },
  get ringOn() { return groundColor('paper-300'); },
  taste: oklchToHex({ l: 0.7, c: 0.11, h: 62 }),
  get label() { return groundColor('paper-ink'); },
  get halo() { return groundColor('paper-50'); },
  get dim() { return groundColor('paper-300'); },
  get invite() { return onPaper(role('edgeInvite')); },
  get mark() { return onPaper(role('edgeTaste')); },
};

const DRAG_SLOP = 4; // px of movement before a press counts as a drag, not a tap

export class GraphView {
  private ctx: CanvasRenderingContext2D;
  private sim: Simulation<GNode, GLink>;
  private zoomer: ZoomBehavior<HTMLCanvasElement, unknown>;
  private transform: ZoomTransform = zoomIdentity;
  private w = 0;
  private h = 0;
  private ringStep = 80;
  private drag: { node: GNode; id: number; x0: number; y0: number; moved: boolean } | null = null;
  nodes: GNode[] = [];
  links: GLink[] = [];
  layout: Layout = 'taste';
  showTaste = false; // kept for callers; taste links are never drawn
  /** Style matches (the closest 10% of member pairs), by pair key a|b with a < b: drawn as dotted lines. */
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
    this.sim = forceSimulation<GNode, GLink>().on('tick', () => this.draw());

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

  /** Replace data. Keeps positions of nodes that already exist. */
  setData(nodes: GNode[], links: GLink[], center: string) {
    const old = new Map(this.nodes.map((n) => [n.id, n]));
    this.nodes = nodes.map((n) => Object.assign(n, { x: old.get(n.id)?.x, y: old.get(n.id)?.y }));
    this.links = links;
    this.center = center;
    this.relayout();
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

  setLayout(layout: Layout) {
    if (layout === this.layout) return;
    this.layout = layout;
    this.relayout();
  }

  setRadius(r: number) {
    this.radius = r;
    this.draw();
  }

  private maxDist() {
    return Math.max(1, ...this.nodes.map((n) => (Number.isFinite(n.dist) ? n.dist : 0)));
  }

  private relayout() {
    if (!this.w) return;
    const cx = this.w / 2, cy = this.h / 2;
    const span = Math.min(this.w, this.h);
    this.sim.nodes(this.nodes).force('collide', forceCollide<GNode>(18));

    if (this.layout === 'taste') {
      // Springs: pull ∝ overlap; the most similar pair sits closest.
      this.sim
        .force('radial', null)
        .force('charge', forceManyBody<GNode>().strength(-260).distanceMax(span))
        .force('x', forceX<GNode>(cx).strength(0.03))
        .force('y', forceY<GNode>(cy).strength(0.05))
        .force(
          'link',
          forceLink<GNode, GLink>(this.links)
            .id((n) => n.id)
            .strength((l) => (l.kind === 'invite' ? 0.01 : 0.02 + 0.6 * l.weight))
            .distance((l) => (l.kind === 'invite' ? span * 0.4 : span * (0.1 + 0.45 * (1 - l.weight)))),
        );
    } else {
      const maxD = this.maxDist();
      this.ringStep = (span / 2 - 28) / (maxD + 1);
      const ringOf = (n: GNode) => (Number.isFinite(n.dist) ? n.dist : maxD + 1) * this.ringStep;
      this.sim
        .force('x', null)
        .force('y', null)
        .force('charge', forceManyBody<GNode>().strength(-60))
        .force('radial', forceRadial<GNode>(ringOf, cx, cy).strength(1))
        .force(
          'link',
          forceLink<GNode, GLink>(this.links)
            .id((n) => n.id)
            // Weak links: the radial force must win, or the rings stop meaning anything.
            .strength((l) => (l.kind === 'invite' ? 0.04 : 0.004 * l.weight))
            .distance(this.ringStep * 0.9),
        );
    }
    this.sim.alpha(0.9).restart();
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

    if (this.layout === 'rings') {
      const maxD = this.maxDist();
      for (let r = 1; r <= maxD; r++) {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, r * this.ringStep, 0, Math.PI * 2);
        ctx.strokeStyle = r <= this.radius ? COL.ringOn : COL.ring;
        ctx.lineWidth = (r <= this.radius ? 1.5 : 1) / k;
        ctx.stroke();
      }
    }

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

    // Invites: solid lines.
    for (const l of this.links) {
      if (l.kind !== 'invite') continue;
      const s = l.source as GNode, t = l.target as GNode;
      if (s.x == null || t.x == null) continue;
      const on = this.inCircle(s) && this.inCircle(t);
      ctx.globalAlpha = on ? 0.8 : 0.2;
      ctx.strokeStyle = COL.invite;
      ctx.lineWidth = 1.5 / k;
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
      if (isCenter || n === this.hover || n === this.drag?.node) {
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
