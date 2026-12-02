// Force layout + canvas renderer for the graph page (ARCHITECTURE §9).
// Nodes are pulled onto rings by hop distance from the centre person, so the
// rings drawn behind them mean something: ring k = k hops away.
import { forceCollide, forceLink, forceManyBody, forceRadial, forceSimulation, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomTransform } from 'd3-zoom';
import { oklchToHex } from './colors';

export type GNode = SimulationNodeDatum & { id: string; handle: string; tile: HTMLCanvasElement | null; dist: number };
export type GLink = SimulationLinkDatum<GNode> & { kind: 'invite' | 'taste'; weight: number };

const COL = {
  ground: oklchToHex({ l: 0.25, c: 0.03, h: 118 }),
  ring: oklchToHex({ l: 0.34, c: 0.038, h: 116 }),
  ringOn: oklchToHex({ l: 0.47, c: 0.052, h: 114 }),
  invite: oklchToHex({ l: 0.74, c: 0.04, h: 114 }),
  taste: oklchToHex({ l: 0.7, c: 0.11, h: 62 }),
  label: oklchToHex({ l: 0.88, c: 0.03, h: 112 }),
  dim: oklchToHex({ l: 0.47, c: 0.052, h: 114 }),
};

export class GraphView {
  private ctx: CanvasRenderingContext2D;
  private sim: Simulation<GNode, GLink>;
  private transform: ZoomTransform = zoomIdentity;
  private w = 0;
  private h = 0;
  private ringStep = 80;
  nodes: GNode[] = [];
  links: GLink[] = [];
  center = '';
  radius = 1; // highlighted hops; Infinity = everyone
  hover: GNode | null = null;
  onpick: (n: GNode) => void = () => {};
  onhover: (n: GNode | null) => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.sim = forceSimulation<GNode, GLink>()
      .force('charge', forceManyBody<GNode>().strength(-60))
      .force('collide', forceCollide<GNode>(16))
      .on('tick', () => this.draw());
    const z = zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.3, 4])
      .on('zoom', (e) => {
        this.transform = e.transform;
        this.draw();
      });
    select(canvas).call(z);
    canvas.addEventListener('pointermove', (e) => {
      const n = this.hit(e.offsetX, e.offsetY);
      if (n !== this.hover) {
        this.hover = n;
        canvas.style.cursor = n ? 'pointer' : 'grab';
        this.onhover(n);
        this.draw();
      }
    });
    canvas.addEventListener('click', (e) => {
      const n = this.hit(e.offsetX, e.offsetY);
      if (n) this.onpick(n);
    });
  }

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

  setRadius(r: number) {
    this.radius = r;
    this.draw();
  }

  private maxDist() {
    return Math.max(1, ...this.nodes.map((n) => (Number.isFinite(n.dist) ? n.dist : 0)));
  }

  private relayout() {
    if (!this.w) return;
    const maxD = this.maxDist();
    this.ringStep = (Math.min(this.w, this.h) / 2 - 28) / (maxD + 1);
    const ringOf = (n: GNode) => (Number.isFinite(n.dist) ? n.dist : maxD + 1) * this.ringStep;
    this.sim
      .nodes(this.nodes)
      .force('radial', forceRadial<GNode>(ringOf, this.w / 2, this.h / 2).strength(1))
      .force(
        'link',
        forceLink<GNode, GLink>(this.links)
          .id((n) => n.id)
          // Weak links: the radial force (hop rings) must win, or the rings stop meaning anything.
          .strength((l) => (l.kind === 'invite' ? 0.04 : 0.004 * l.weight))
          .distance(this.ringStep * 0.9),
      )
      .alpha(0.9)
      .restart();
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
    ctx.save();
    ctx.fillStyle = COL.ground;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(this.transform.x, this.transform.y);
    ctx.scale(this.transform.k, this.transform.k);

    // Hop rings
    const maxD = this.maxDist();
    for (let k = 1; k <= maxD; k++) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, k * this.ringStep, 0, Math.PI * 2);
      ctx.strokeStyle = k <= this.radius ? COL.ringOn : COL.ring;
      ctx.lineWidth = (k <= this.radius ? 1.5 : 1) / this.transform.k;
      ctx.stroke();
    }

    // Links
    for (const l of this.links) {
      const s = l.source as GNode, t = l.target as GNode;
      if (s.x == null || t.x == null) continue;
      const on = this.inCircle(s) && this.inCircle(t);
      ctx.globalAlpha = (on ? 1 : 0.25) * (l.kind === 'invite' ? 0.7 : Math.min(0.9, 0.2 + l.weight / 4));
      ctx.strokeStyle = l.kind === 'invite' ? COL.invite : COL.taste;
      ctx.lineWidth = (l.kind === 'invite' ? 1.5 : 1 + l.weight / 2) / this.transform.k;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y!);
      ctx.lineTo(t.x, t.y!);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Nodes: the member's #1 as a 6×6 mosaic square
    ctx.imageSmoothingEnabled = false;
    for (const n of this.nodes) {
      if (n.x == null) continue;
      const isCenter = n.id === this.center;
      const size = isCenter ? 36 : 24;
      ctx.globalAlpha = this.inCircle(n) ? 1 : 0.25;
      if (n.tile) ctx.drawImage(n.tile, n.x - size / 2, n.y! - size / 2, size, size);
      else {
        ctx.fillStyle = COL.dim;
        ctx.fillRect(n.x - size / 2, n.y! - size / 2, size, size);
      }
      if (isCenter || n === this.hover) {
        ctx.strokeStyle = COL.taste;
        ctx.lineWidth = 2 / this.transform.k;
        ctx.strokeRect(n.x - size / 2 - 3, n.y! - size / 2 - 3, size + 6, size + 6);
      }
    }
    ctx.globalAlpha = 1;

    // Labels: centre, hovered, and everyone in small circles
    const inCount = this.nodes.filter((n) => this.inCircle(n)).length;
    ctx.font = `500 ${12 / this.transform.k}px "Schibsted Grotesk", sans-serif`;
    ctx.textAlign = 'center';
    for (const n of this.nodes) {
      if (n.x == null) continue;
      const show = n.id === this.center || n === this.hover || (this.inCircle(n) && inCount <= 24);
      if (!show) continue;
      const size = n.id === this.center ? 36 : 24;
      ctx.fillStyle = COL.label;
      ctx.fillText(`@${n.handle}`, n.x, n.y! + size / 2 + 16 / this.transform.k);
    }
    ctx.restore();
  }

  destroy() {
    this.sim.stop();
    select(this.canvas).on('.zoom', null);
  }
}
