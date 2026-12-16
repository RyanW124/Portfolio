/**
 * Shared look of the bandit demo: arm colours, marker shapes, learner styles and the true
 * best-arm outline. Used by the Play view (BanditDemo) and the "How it works" explainer.
 */
import { K, argmax, trueMeans, type LearnerId } from "@/lib/ml/bandit";
import { isoSegments } from "@/lib/ml/contour";
import { ink } from "@/lib/colors";

/** A colour mixed toward white by `t` (0 = the colour, 1 = white), as RGB. */
export function towardWhite(hex: string, t: number): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  const ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  return ch.map((c) => Math.round(c + (255 - c) * t)) as [number, number, number];
}
export const rgb = (c: readonly number[]) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

/**
 * Not in the kit: a dark violet for the fourth arm. The arms differ in lightness as well as hue
 * (light sun, light mint, mid cobalt, dark violet), so they stay apart under red-green
 * colour blindness; each also has its own marker shape and a number on the plane.
 */
export const VIOLET = "#3a2178";

export type Shape = "circle" | "square" | "triangle" | "diamond";

/** Arm colors: `stroke` for points, `fill` (the stroke toward white) for regions. */
export const ARMS: readonly { name: string; where: string; stroke: string; fill: [number, number, number]; shape: Shape }[] = [
  { name: "Arm 1", where: "centre", stroke: ink.classA, fill: towardWhite(ink.classA, 0.55), shape: "circle" },
  { name: "Arm 2", where: "two corners", stroke: ink.sun, fill: towardWhite(ink.sun, 0.35), shape: "square" },
  { name: "Arm 3", where: "other corners", stroke: VIOLET, fill: towardWhite(VIOLET, 0.35), shape: "triangle" },
  { name: "Arm 4", where: "top strip", stroke: ink.mint, fill: towardWhite(ink.mint, 0.4), shape: "diamond" },
];

/** Traces an arm's marker; `r` is about the radius of a circle of the same visual weight. */
export function markerPath(ctx: CanvasRenderingContext2D, shape: Shape, x: number, y: number, r: number) {
  ctx.beginPath();
  if (shape === "circle") ctx.arc(x, y, r, 0, Math.PI * 2);
  else if (shape === "square") { const h = r * 0.9; ctx.rect(x - h, y - h, 2 * h, 2 * h); }
  else if (shape === "triangle") {
    const h = r * 1.3;
    ctx.moveTo(x, y - h);
    ctx.lineTo(x + h * 0.95, y + h * 0.65);
    ctx.lineTo(x - h * 0.95, y + h * 0.65);
    ctx.closePath();
  } else {
    const h = r * 1.25;
    ctx.moveTo(x, y - h);
    ctx.lineTo(x + h, y);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x - h, y);
    ctx.closePath();
  }
}

/** The same marker as an SVG shape, for the keys (12×12 box centred at 6,6). */
export function MarkerSvg({ arm, hollow = false, size = 14 }: { arm: number; hollow?: boolean; size?: number }) {
  const a = ARMS[arm];
  const common = hollow
    ? { fill: ink.paper, stroke: ink.ink, strokeWidth: 1.6 }
    : { fill: a.stroke, stroke: ink.ink, strokeWidth: 1.4 };
  const shape =
    a.shape === "circle" ? <circle cx={7} cy={7} r={5} {...common} />
    : a.shape === "square" ? <rect x={2.5} y={2.5} width={9} height={9} {...common} />
    : a.shape === "triangle" ? <polygon points="7,1.2 12.6,11.2 1.4,11.2" {...common} strokeLinejoin="round" />
    : <polygon points="7,1 13,7 7,13 1,7" {...common} strokeLinejoin="round" />;
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true" className="shrink-0">
      {shape}
    </svg>
  );
}

/** Sun darkened to 3.9:1 on paper, so the LinUCB line passes the 3:1 minimum for graphics. */
export const LINUCB_INK = "#a87700";

export const LEARNER_META: Record<LearnerId, { name: string; color: string; dash?: boolean }> = {
  greedy: { name: "Greedy", color: ink.soft, dash: true },
  linucb: { name: "LinUCB", color: LINUCB_INK },
  neuralucb: { name: "NeuralUCB", color: ink.ink },
};

/** Resolution of the true-region outline (static, computed once). */
export const TRUE_GRID = 90;

/** Outline of the true best-arm regions, as marching-squares segments in grid units. */
export function trueOutline(n: number) {
  const best = new Uint8Array(n * n);
  const mu = new Float64Array(K);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    best[j * n + i] = argmax(trueMeans(-1 + (2 * i) / (n - 1), 1 - (2 * j) / (n - 1), mu));
  }
  const segs: [number, number, number, number][] = [];
  for (let k = 0; k < K; k++) {
    const f = new Float32Array(n * n);
    for (let q = 0; q < n * n; q++) f[q] = best[q] === k ? 1 : 0;
    segs.push(...isoSegments(f, n, n, 0.5));
  }
  return segs;
}

/** Where to print an arm's number: one spot per connected region, in grid cells. */
export type Label = { arm: number; i: number; j: number };

/** Connected regions of a best-arm map, each labelled at its cell nearest the centroid. */
export function regionLabels(best: Uint8Array, n: number): Label[] {
  const seen = new Uint8Array(n * n);
  const stack: number[] = [];
  const cells: number[] = [];
  const labels: Label[] = [];
  const minCells = Math.max(10, Math.round(n * n * 0.02));
  for (let q0 = 0; q0 < n * n; q0++) {
    if (seen[q0]) continue;
    const arm = best[q0];
    cells.length = 0;
    stack.push(q0);
    seen[q0] = 1;
    while (stack.length) {
      const q = stack.pop()!;
      cells.push(q);
      const i = q % n, j = (q / n) | 0;
      if (i > 0 && !seen[q - 1] && best[q - 1] === arm) { seen[q - 1] = 1; stack.push(q - 1); }
      if (i < n - 1 && !seen[q + 1] && best[q + 1] === arm) { seen[q + 1] = 1; stack.push(q + 1); }
      if (j > 0 && !seen[q - n] && best[q - n] === arm) { seen[q - n] = 1; stack.push(q - n); }
      if (j < n - 1 && !seen[q + n] && best[q + n] === arm) { seen[q + n] = 1; stack.push(q + n); }
    }
    if (cells.length < minCells) continue;
    let ci = 0, cj = 0;
    for (const q of cells) { ci += q % n; cj += (q / n) | 0; }
    ci /= cells.length; cj /= cells.length;
    let bq = cells[0], bd = Infinity;
    for (const q of cells) {
      const d = (q % n - ci) ** 2 + (((q / n) | 0) - cj) ** 2;
      if (d < bd) { bd = d; bq = q; }
    }
    labels.push({ arm, i: bq % n, j: (bq / n) | 0 });
  }
  return labels;
}

/** Honest label on the plot itself, so the toy is never read as a research result. */
export function ToyChip() {
  return (
    <span className="inline-flex h-6 shrink-0 items-center rounded-full border-2 border-ink bg-paper px-2 text-[0.72rem] font-bold">
      Toy illustration
    </span>
  );
}
