/**
 * "How a cube becomes tokens": a ten-stage canvas animation of CubeNet reading a scrambled cube,
 * from stickers to tokens, relations, vectors, attention bias, three shared passes and the
 * answer. Every matrix drawn is the trained network's own activation (public/models/cubenet/
 * arch.json, checkpoint "main" at step 410,000). Ported from Rubiks/portfolio/tokenization.
 */

export type ArchMatrix = { shape: number[]; scale: number; lim: number; b64: string };
export type ArchSize = {
  N: number;
  T: number;
  letters: string;
  ptype: number[];
  move_class: number[];
  move_sign: number[];
  parts: ArchMatrix;
  bias: ArchMatrix;
  hidden: ArchMatrix;
  logits: number[];
  counts: number[];
  value: number;
  best: number;
  best_name: string;
  moved: number[];
  scramble_len: number;
};
export type ArchData = { model: { d_model: number; heads: number; blocks: number; loops: number; params: number; step: number }; sizes: Record<string, ArchSize> };

/** Face letter -> colour, matching the 3D cube (U white, D yellow, F green, B blue, R red, L orange). */
export const COL: Record<string, string> = { U: "#fbfaf4", D: "#ffc93c", F: "#3dbe8b", B: "#2457e0", R: "#ff5a47", L: "#ff9a3c" };
export const CNAME: Record<string, string> = { U: "white", D: "yellow", F: "green", B: "blue", R: "red", L: "orange" };
export const FNAME: Record<string, string> = { U: "up", D: "down", F: "front", B: "back", R: "right", L: "left" };
const OPP: Record<string, string> = { U: "D", D: "U", F: "B", B: "F", R: "L", L: "R" };
const FACES = "URFDLB";
export const TYPE: [string, string, string][] = [
  ["corner", "C", "#334155"], ["edge", "E", "#0f766e"], ["wing", "W", "#7c3aed"], ["wing", "W", "#a78bfa"],
  ["x-centre", "X", "#be185d"], ["t-centre", "T", "#f472b6"], ["oblique", "Ob", "#0891b2"], ["centre", "•", "#6b7280"],
];
const MOVECOL = ["#4a5372", "#8f97ad", "#c9cedc"];
export const CLS = ["outer", "middle", "inner"];
const INK = "#1b2440", MUTE = "#4a5372", LINE = "#c9cedc", ACC = "#2457e0";
/** The site's font stacks (next/font registers them under generated names, so read the CSS variables). */
function fontStack(v: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || fallback;
}
let DISPLAY = "ui-sans-serif, system-ui, sans-serif";
let BODY = "ui-sans-serif, system-ui, sans-serif";

export type Entry = {
  n: number; S: number; M: number; T: number; letters: string; ptype: number[]; mcls: number[];
  parts: { a: Float32Array; lim: number }; bias: { a: Float32Array; lim: number }; hid: { a: Float32Array; lim: number };
  logits: number[]; counts: number[]; value: number; best: number; bestName: string; moved: Set<number>; prob: number[]; src: number;
};

/** [title, text, headline number, its label, seconds to animate] per stage. */
export const STAGES: [string, string, (e: Entry) => number, string, number][] = [
  ["A scrambled cube", "Six faces of N×N stickers. This is all the network gets.", (e) => e.S, "stickers", 1.4],
  ["Unfold it", "Every face is laid flat. Only which sticker sits where is kept.", (e) => e.S, "stickers", 1.6],
  ["One token per sticker", "Each sticker becomes one token, face by face.", (e) => e.S, "sticker tokens", 1.6],
  ["Keep the role, drop the colour", "A token knows what kind of piece it sits on (corner, edge, centre…) but never its own colour, so the network cannot depend on which colour is which.", (e) => e.S, "sticker tokens", 1.6],
  ["Add one token per move", "Every layer, turned either way, gets a token of its own: 6N of them. Each knows only its layer kind (darkest outer, then middle, lightest inner) and side. At the end, these tokens will answer.", (e) => e.T, "tokens", 1.6],
  ["Colour as relations", "Lined up as one sequence, the tokens still carry no colour. Colour enters only between pairs: here, every token with the same colour as the outlined one (arcs above) or the opposite face colour (arcs below). A small learned stem pools these relations into each sticker token.", () => 16, "learned pooling patterns", 2.2],
  ["Each token becomes a vector", "Each token grows into 192 numbers by adding three learned parts: its piece type, the parity bits of its layers and its colour-relation features (a move token: layer kind, parity, side). No position is added.", () => 192, "numbers per token", 3.2],
  ["Geometry goes into attention", "Where tokens sit never enters the vectors. Instead every pair of tokens gets a learned attention bias from how they relate under rotation, their piece types and colours. Row by row: how strongly each token is pushed to look at every other.", (e) => e.T * e.T, "token pairs biased", 2.6],
  ["Three passes, same blocks", "The same 4 transformer blocks run 3 times, re-adding the token vectors before each pass. Watch the 192 numbers of every token being rewritten as it gathers information from the others.", () => 3, "passes through 4 shared blocks", 4.8],
  ["The move tokens answer", "Each move token scores its own move and outputs a turn count. The best score is the network's chosen move; the turn counts add up to its estimate of the distance to solved.", (e) => e.value, "estimated moves to solved", 2.8],
];

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function mix(c1: string, c2: string, x: number) {
  const a = hex(c1), b = hex(c2);
  return "rgb(" + a.map((v, i) => Math.round(lerp(v, b[i], x))).join(",") + ")";
}
const NEU = [238, 240, 245], NEG = [36, 87, 224], POS = [232, 68, 47];
export function heatRGB(v: number, lim: number): number[] {
  const z = clamp(v / lim, -1, 1), t = Math.abs(z), c = z < 0 ? NEG : POS;
  return [lerp(NEU[0], c[0], t), lerp(NEU[1], c[1], t), lerp(NEU[2], c[2], t)];
}
export const heat = (v: number, lim: number) => "rgb(" + heatRGB(v, lim).map(Math.round).join(",") + ")";
function dec(o: ArchMatrix) {
  const s = atob(o.b64), a = new Float32Array(s.length);
  for (let i = 0; i < s.length; i++) {
    let v = s.charCodeAt(i);
    if (v > 127) v -= 256;
    a[i] = v * o.scale;
  }
  return { a, lim: o.lim };
}

const cache = new WeakMap<ArchData, Map<number, Entry>>();
export function entryFor(D: ArchData, n: number): Entry {
  let m = cache.get(D);
  if (!m) cache.set(D, (m = new Map()));
  const hit = m.get(n);
  if (hit) return hit;
  const s = D.sizes[String(n)], S = 6 * n * n, M = 6 * n, T = S + M;
  const mx = Math.max(...s.logits), ex = s.logits.map((v) => Math.exp(v - mx)), z = ex.reduce((a, b) => a + b, 0);
  const e: Entry = {
    n, S, M, T, letters: s.letters, ptype: s.ptype, mcls: s.move_class,
    parts: dec(s.parts), bias: dec(s.bias), hid: dec(s.hidden),
    logits: s.logits, counts: s.counts, value: s.value, best: s.best, bestName: s.best_name, moved: new Set(s.moved),
    prob: ex.map((v) => v / z),
    src: 2 * n * n + Math.floor(n / 2), // top-middle sticker of the front face
  };
  m.set(n, e);
  return e;
}

export const faceOf = (k: number, n: number) => FACES[Math.floor(k / (n * n))];
type Pt = [number, number];
type Quad = Pt[];

export class ArchAnimation {
  private ctx: CanvasRenderingContext2D;
  private off = document.createElement("canvas");
  private octx = this.off.getContext("2d")!;
  private W = 0;
  private H = 0;
  private dpr = 1;
  private raf = 0;
  private last = 0;
  private hold = 0;
  private running = false;
  stage = 0;
  t = 1;
  playing = true;
  n = 3;

  constructor(private canvas: HTMLCanvasElement, private D: ArchData, private onStage: (stage: number) => void, private reduced: boolean) {
    this.ctx = canvas.getContext("2d")!;
    this.playing = !reduced;
    DISPLAY = fontStack("--font-display", DISPLAY);
    BODY = fontStack("--font-sans", BODY);
  }

  private get e() {
    return entryFor(this.D, this.n);
  }

  resize() {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = this.canvas.clientWidth;
    this.H = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.draw();
  }

  go(i: number) {
    this.stage = (i + STAGES.length) % STAGES.length;
    this.t = this.reduced ? 1 : 0;
    this.hold = 0;
    this.onStage(this.stage);
    this.draw();
    this.kick();
  }

  setSize(n: number) {
    this.n = n;
    this.t = this.reduced ? 1 : 0;
    this.onStage(this.stage);
    this.draw();
    this.kick();
  }

  setPlaying(p: boolean) {
    this.playing = p;
    this.kick();
  }

  /** Runs frames while something animates or autoplay counts down; stops when idle. */
  private kick() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const frame = (ts: number) => {
      const dt = Math.min(0.05, (ts - this.last) / 1000 || 0);
      this.last = ts;
      if (this.t < 1) {
        this.t = Math.min(1, this.t + dt / STAGES[this.stage][4]);
        this.draw();
      } else if (this.playing) {
        this.hold += dt;
        if (this.hold > (this.stage === STAGES.length - 1 ? 5 : 2.4)) this.go(this.stage + 1);
      } else {
        this.running = false;
        return;
      }
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.running = false;
  }

  // ---------- geometry ----------
  private pad() {
    return Math.max(14, this.W * 0.04);
  }
  private quad3(f: string, r: number, c: number, n: number): number[][] {
    const a = r / n, b = (r + 1) / n, u = c / n, v = (c + 1) / n;
    const P = {
      U: (rr: number, cc: number) => [cc, 1, rr], F: (rr: number, cc: number) => [cc, 1 - rr, 1], R: (rr: number, cc: number) => [1, 1 - rr, 1 - cc],
      D: (rr: number, cc: number) => [cc, 0, 1 - rr], L: (rr: number, cc: number) => [0, 1 - rr, cc], B: (rr: number, cc: number) => [1 - cc, 1 - rr, 0],
    }[f as "U"]!;
    return [P(a, u), P(a, v), P(b, v), P(b, u)];
  }
  private iso(p: number[], cx: number, cy: number, s: number): Pt {
    return [cx + (p[0] - p[2]) * s * 0.866, cy + (p[0] + p[2]) * s * 0.5 - p[1] * s];
  }
  private visible3(k: number, n: number) {
    return "URF".includes(faceOf(k, n));
  }
  private isoQuad(k: number, n: number, cx: number, cy: number, s: number): Quad {
    const f = faceOf(k, n), i = k % (n * n);
    return this.quad3(f, Math.floor(i / n), i % n, n).map((p) => this.iso([p[0] - 0.5, p[1] - 0.5, p[2] - 0.5], cx, cy, s));
  }
  private rq(x: number, y: number, w: number, h: number): Quad {
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  }
  private L_iso(e: Entry, k: number) {
    const s = Math.min(this.W * 0.3, this.H * 0.42);
    return k < e.S ? this.isoQuad(k, e.n, this.W * 0.5, this.H * 0.5 - s * 0.05, s) : null;
  }
  private L_net(e: Entry, k: number) {
    if (k >= e.S) return null;
    const n = e.n, p = this.pad(), q = Math.min((this.W - 2 * p) / (4 * n), (this.H - 2 * p) / (3 * n));
    const nx = (this.W - 4 * n * q) / 2, ny = (this.H - 3 * n * q) / 2;
    const off = ({ U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] } as Record<string, number[]>)[faceOf(k, n)], i = k % (n * n);
    return this.rq(nx + (off[0] * n + (i % n)) * q, ny + (off[1] * n + Math.floor(i / n)) * q, q, q);
  }
  private gridGeo(e: Entry) {
    const n = e.n, p = this.pad(), cols = 6 * n, rows = n + 1;
    const cw = Math.min((this.W - 2 * p) / cols, (this.H * 0.62) / rows);
    return { cw, gx: (this.W - cols * cw) / 2, gy: (this.H - rows * cw - cw * 0.5) / 2 };
  }
  private L_grid(e: Entry, k: number) {
    const g = this.gridGeo(e), cols = 6 * e.n, gap = Math.max(1.5, g.cw * 0.08);
    if (k < e.S) {
      const r = Math.floor(k / cols), c = k % cols;
      return this.rq(g.gx + c * g.cw + gap / 2, g.gy + r * g.cw + gap / 2, g.cw - gap, g.cw - gap);
    }
    const m = k - e.S;
    return this.rq(g.gx + m * g.cw + gap / 2, g.gy + e.n * g.cw + g.cw * 0.5 + gap / 2, g.cw - gap, g.cw - gap);
  }
  private rowGeo(e: Entry, y: number) {
    const p = this.pad(), w = (this.W - 2 * p) / e.T, h = clamp(w * 1.6, 10, 24);
    return { x0: p, w, h, y };
  }
  private L_row(e: Entry, k: number, y: number) {
    const g = this.rowGeo(e, y);
    return this.rq(g.x0 + k * g.w, g.y, g.w, g.h);
  }
  private rowY(st: number) {
    return st === 5 ? this.H * 0.47 : this.H * 0.06;
  }
  private layoutAt(st: number, e: Entry, k: number): Quad | null {
    if (st === 0) return this.L_iso(e, k);
    if (st === 1) return this.L_net(e, k);
    if (st <= 4) return this.L_grid(e, k);
    return this.L_row(e, k, this.rowY(Math.min(st, 8)));
  }

  // ---------- drawing helpers ----------
  private poly(pts: Quad, fill: string, alpha: number) {
    const c = this.ctx;
    c.globalAlpha = alpha;
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.globalAlpha = 1;
  }
  private inset(pts: Quad, f: number): Quad {
    const cx = (pts[0][0] + pts[2][0]) / 2, cy = (pts[0][1] + pts[2][1]) / 2;
    return pts.map((p) => [cx + (p[0] - cx) * f, cy + (p[1] - cy) * f]);
  }
  private text(s: string, x: number, y: number, o: { a?: number; c?: string; f?: string; al?: CanvasTextAlign; bl?: CanvasTextBaseline } = {}) {
    const c = this.ctx;
    c.globalAlpha = o.a ?? 1;
    c.fillStyle = o.c || MUTE;
    c.font = o.f || `600 13px ${BODY}`;
    c.textAlign = o.al || "left";
    c.textBaseline = o.bl || "alphabetic";
    c.fillText(s, x, y);
    c.globalAlpha = 1;
  }
  private blitMatrix(cols: number, rows: number, val: (r: number, c: number) => number[], dx: number, dy: number, dw: number, dh: number, rowsShown = rows) {
    this.off.width = cols;
    this.off.height = rows;
    const img = this.octx.createImageData(cols, rows), d = img.data;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const [R, G, B] = val(r, c), i = (r * cols + c) * 4;
        d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255;
      }
    this.octx.putImageData(img, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    const rs = Math.max(0, Math.min(rows, rowsShown));
    if (rs > 0) this.ctx.drawImage(this.off, 0, 0, cols, rs, dx, dy, dw, (dh * rs) / rows);
  }
  private partVal(e: Entry, p: number, k: number, j: number) {
    return e.parts.a[(p * e.T + k) * 192 + j];
  }
  private hidVal(e: Entry, l: number, k: number, j: number) {
    return e.hid.a[(l * e.T + k) * 192 + j];
  }
  private lerpQuad(a: Quad, b: Quad, x: number): Quad {
    return a.map((p, i) => [lerp(p[0], b[i][0], x), lerp(p[1], b[i][1], x)]);
  }

  // ---------- frame ----------
  draw() {
    const c = this.ctx, e = this.e, n = e.n, x = ease(clamp(this.t, 0, 1)), stage = this.stage, W = this.W, H = this.H;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const from = Math.max(0, stage - 1);
    const Q = (k: number) => {
      const a = this.layoutAt(from, e, k), b = this.layoutAt(stage, e, k);
      if (!b) return null;
      if (!a) return b;
      return this.lerpQuad(a, b, x);
    };
    // stickers
    const drain = stage < 3 ? 0 : stage === 3 ? x : 1;
    const fadeSt = stage === 9 ? 1 - x : 1;
    const order = [...Array(e.S).keys()].sort((a, b) => Number(this.visible3(a, n)) - Number(this.visible3(b, n)));
    for (const k of order) {
      let alpha = fadeSt;
      if (stage === 0 && !this.visible3(k, n)) alpha = 0;
      if (stage === 1 && !this.visible3(k, n)) alpha = x;
      const pts = Q(k)!, tp = TYPE[e.ptype[k]], base = COL[e.letters[k]];
      if (stage <= 1) this.poly(pts, INK, alpha);
      this.poly(stage <= 1 ? this.inset(pts, 0.88) : pts, drain > 0 ? mix(base, tp[2], drain) : base, alpha);
      const w = pts[2][0] - pts[0][0];
      if (stage >= 3 && stage <= 4 && w > 15) this.text(tp[1], (pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2 + 1, { c: "#fff", f: `700 ${Math.max(9, w * 0.38)}px ${BODY}`, al: "center", bl: "middle", a: drain });
    }
    // move tokens
    if (stage >= 4) {
      const xa = stage === 4 ? x : 1;
      for (let m = 0; m < e.M; m++) {
        const k = e.S + m, pts = stage === 9 ? this.answerQuad(e, m, x) : Q(k)!;
        const w = pts[2][0] - pts[0][0], h = pts[2][1] - pts[0][1], cx = (pts[0][0] + pts[2][0]) / 2, cy = (pts[0][1] + pts[2][1]) / 2;
        c.globalAlpha = xa;
        c.fillStyle = MOVECOL[e.mcls[m]];
        if (stage <= 4) {
          const r = w / 2;
          c.beginPath();
          c.arc(cx, cy, r, 0, 7);
          c.fill();
          c.strokeStyle = "#fff";
          c.lineWidth = Math.max(1.2, r * 0.16);
          const dir = m % 2 ? -1 : 1;
          c.beginPath();
          c.arc(cx, cy, r * 0.52, -0.4 * Math.PI * dir, 1.1 * Math.PI * dir, dir < 0);
          c.stroke();
        } else {
          c.beginPath();
          c.roundRect(pts[0][0] + 0.5, pts[0][1], Math.max(1, w - 1), Math.max(0, h), Math.max(0, Math.min(4, w / 3)));
          c.fill();
        }
        c.globalAlpha = 1;
      }
    }
    if (stage >= 2 && stage <= 4) {
      const g = this.gridGeo(e);
      this.text(`sticker tokens 1–${e.S}, face by face`, g.gx, g.gy - 6);
      if (stage === 4) this.text(`${e.M} move tokens`, g.gx, g.gy + (e.n + 1) * g.cw + g.cw * 0.5 + 16, { a: x });
    }
    if (stage < 5) return;
    if (stage === 5) this.relations(e, x);
    if (stage === 6) this.vectors(e, x);
    if (stage === 7) this.attention(e, x);
    if (stage === 8) this.passes(e, x);
    if (stage === 9) this.answer(e, x);
  }

  private rowCenter(e: Entry, k: number, y: number): Pt {
    const g = this.rowGeo(e, y);
    return [g.x0 + (k + 0.5) * g.w, g.y + g.h / 2];
  }
  private relations(e: Entry, x: number) {
    const c = this.ctx, H = this.H, W = this.W;
    const y = this.rowY(5), g = this.rowGeo(e, y), a = clamp(x * 1.8 - 0.8, 0, 1), L = e.letters[e.src], [sx] = this.rowCenter(e, e.src, y);
    for (let k = 0; k < e.S; k++) {
      if (k === e.src) continue;
      const l = e.letters[k], same = l === L, opp = OPP[L] === l;
      if (!same && !opp) continue;
      const [tx] = this.rowCenter(e, k, y), dy = Math.min(H * 0.36, Math.abs(tx - sx) * 0.45 + 12) * (same ? -1 : 1), yy = same ? g.y - 2 : g.y + g.h + 2;
      c.globalAlpha = 0.8 * a;
      c.strokeStyle = INK;
      c.lineWidth = same ? 1.8 : 1.3;
      c.setLineDash(same ? [] : [4, 3]);
      c.beginPath();
      c.moveTo(sx, yy);
      c.bezierCurveTo(sx, yy + dy, tx, yy + dy, tx, yy);
      c.stroke();
    }
    c.setLineDash([]);
    c.globalAlpha = 1;
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    c.strokeRect(g.x0 + e.src * g.w - 1.5, g.y - 1.5, g.w + 3, g.h + 3);
    this.text("same colour", g.x0, y - H * 0.3, { a });
    this.text("opposite face colour", g.x0, y + g.h + H * 0.33, { a });
    this.text(`outlined: a ${CNAME[L]} sticker on the front face`, W - this.pad(), y - H * 0.3, { a, al: "right" });
  }
  private colsBox(e: Entry, y: number, bottom: number) {
    const g = this.rowGeo(e, y);
    return { x: g.x0, y: g.y + g.h + 3, w: g.w * e.T, h: bottom - (g.y + g.h + 3) };
  }
  private vectors(e: Entry, x: number) {
    const H = this.H, W = this.W;
    const y = this.rowY(6), b = this.colsBox(e, y, H * 0.86), grow = clamp(x * 2.2, 0, 1), ph = clamp((x - 0.25) / 0.75, 0, 1) * 2, p0 = Math.min(1, Math.floor(ph)), f = ph - p0;
    this.blitMatrix(e.T, 192, (j, k) => {
      const v = lerp(this.partVal(e, p0, k, j), this.partVal(e, Math.min(2, p0 + 1), k, j), p0 >= 2 ? 0 : f);
      return heatRGB(v, e.parts.lim);
    }, b.x, b.y, b.w, b.h * grow, 192);
    const lab = ph < 0.5 ? "piece type  (move token: layer kind)" : ph < 1.5 ? "+ layer parity bits" : "+ colour-relation stem  (move token: side)  =  token vector";
    this.text(lab, b.x, H * 0.94, { c: INK, f: `700 14px ${BODY}` });
    this.text("192 numbers", W - this.pad(), H * 0.94, { al: "right" });
  }
  private attention(e: Entry, x: number) {
    const c = this.ctx, H = this.H;
    const y = this.rowY(7), band = lerp(H * 0.86, H * 0.3, clamp(x * 2.5, 0, 1)), b = this.colsBox(e, y, band);
    this.blitMatrix(e.T, 192, (j, k) => heatRGB(this.partVal(e, 2, k, j), e.parts.lim), b.x, b.y, b.w, b.h);
    const my = band + H * 0.05, mh = H * 0.92 - my, shown = Math.round(e.T * clamp((x - 0.3) / 0.7, 0, 1));
    if (shown > 0) {
      this.blitMatrix(e.T, e.T, (i, j) => heatRGB(e.bias.a[i * e.T + j], e.bias.lim), b.x, my, b.w, mh, shown);
      const ry = my + (mh * e.src) / e.T, rh = Math.max(2, mh / e.T);
      if (shown > e.src) {
        c.strokeStyle = INK;
        c.lineWidth = 2;
        c.strokeRect(b.x - 2, ry - 1, b.w + 4, rh + 2);
        const [sx] = this.rowCenter(e, e.src, y);
        c.beginPath();
        c.moveTo(sx, b.y + b.h);
        c.lineTo(sx, ry);
        c.setLineDash([3, 3]);
        c.stroke();
        c.setLineDash([]);
      }
      this.text("attention bias: one row per token, one column per token", b.x, my - 6);
    }
  }
  private passes(e: Entry, x: number) {
    const c = this.ctx, H = this.H, W = this.W;
    const y = this.rowY(8), b = this.colsBox(e, y, H * 0.8), P = clamp(x, 0, 1) * 3, pass = Math.min(2, Math.floor(P)), f = P - pass;
    const st = (l: number): [(k: number, j: number) => number, number] =>
      l < 0 ? [(k, j) => this.partVal(e, 2, k, j), e.parts.lim] : [(k, j) => this.hidVal(e, l, k, j), e.hid.lim];
    const [fa, la] = st(pass - 1), [fb, lb] = st(pass), ff = clamp(f * 1.25, 0, 1);
    this.blitMatrix(e.T, 192, (j, k) => {
      const A = heatRGB(fa(k, j), la), B = heatRGB(fb(k, j), lb);
      return [lerp(A[0], B[0], ff), lerp(A[1], B[1], ff), lerp(A[2], B[2], ff)];
    }, b.x, b.y, b.w, b.h);
    const p = this.pad(), rw = (W - 2 * p - 110) / 4, ry = H * 0.84, rh = H * 0.1, act = this.t >= 1 ? -1 : Math.min(3, Math.floor(f * 4));
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i === act ? ACC : LINE;
      c.beginPath();
      c.roundRect(p + i * rw + 3, ry, Math.max(0, rw - 6), Math.max(0, rh), Math.max(0, Math.min(6, (rw - 6) / 2, rh / 2)));
      c.fill();
      this.text(`block ${i + 1}`, p + i * rw + rw / 2, ry + rh / 2 + 1, { c: i === act ? "#fff" : INK, f: `700 13px ${BODY}`, al: "center", bl: "middle" });
    }
    this.text(`pass ${Math.min(3, pass + 1)} of 3`, W - p, ry + rh / 2 + 1, { c: INK, f: `800 16px ${DISPLAY}`, al: "right", bl: "middle" });
  }
  private answerQuad(e: Entry, m: number, x: number): Quad {
    const a = this.L_row(e, e.S + m, this.rowY(8)), p = this.pad(), w = (this.W - 2 * p) / e.M, h = Math.min(26, w * 0.8);
    const b = this.rq(p + m * w + w * 0.12, this.H * 0.86, w * 0.76, h);
    return this.lerpQuad(a, b, x);
  }
  private answer(e: Entry, x: number) {
    const c = this.ctx, H = this.H, W = this.W;
    const a = clamp(x * 1.6 - 0.6, 0, 1), p = this.pad(), w = (W - 2 * p) / e.M, base = H * 0.86, top = H * 0.56, mp = Math.max(...e.prob);
    if (x < 1) {
      const b = this.colsBox(e, this.rowY(8), H * 0.8);
      c.globalAlpha = 1 - x;
      this.blitMatrix(e.T, 192, (j, k) => heatRGB(this.hidVal(e, 2, k, j), e.hid.lim), b.x, b.y, b.w, b.h);
      c.globalAlpha = 1;
    }
    for (let m = 0; m < e.M; m++) {
      const hgt = (((base - top - 6) * e.prob[m]) / mp) * a, bx = p + m * w + w * 0.12;
      c.fillStyle = m === e.best ? ACC : LINE;
      c.fillRect(bx, base - 4 - hgt, w * 0.76, hgt);
      if (w > 16) this.text(e.counts[m].toFixed(1), bx + w * 0.38, base + Math.min(26, w * 0.8) + 15, { a, al: "center", f: `600 12px ${BODY}` });
    }
    this.text("bars: each move's score   ·   numbers: its turn count", p, top - 8, { a });
    const s = Math.min(W * 0.13, H * 0.2), cx = p + s * 1.05, cy = H * 0.27;
    for (let k = 0; k < e.S; k++) {
      if (!this.visible3(k, e.n)) continue;
      const q = this.isoQuad(k, e.n, cx, cy, s), on = e.moved.has(k);
      this.poly(q, INK, a);
      this.poly(this.inset(q, 0.86), COL[e.letters[k]], a * (on ? 1 : 0.28));
    }
    const tx = cx + s * 1.4;
    this.text("the network's move", tx, cy - s * 0.55, { a });
    this.text(e.bestName, tx, cy - s * 0.05, { a, c: ACC, f: `800 40px ${DISPLAY}`, bl: "middle" });
    this.text(`estimated ${e.value.toFixed(1)} moves to solved`, tx, cy + s * 0.45, { a, c: INK, f: `700 16px ${BODY}` });
    this.text(`= sum of the ${e.M} turn counts`, tx, cy + s * 0.45 + 22, { a });
  }
}
