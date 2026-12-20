"use client";
/**
 * Shared pieces for the looped-transformer demos: the frame, a map of answer centroids and a
 * chart of one measurement over depth that doubles as a scrubber.
 */
import { useRef } from "react";
import { ink } from "@/lib/colors";
import { useSize } from "@/components/demo/hooks";

/** Plot inks that pass contrast on paper (see docs/DESIGN.md). */
export const PLOT = { cobalt: ink.classA, red: ink.classB, mint: "#1f9a6a", sun: "#c98f00" } as const;
/** Red for small text on paper: the plot red is only 4:1 there. */
export const RED_TEXT = "#c2321f";

/** A content area that keeps its natural height, then the control bar and a live status line. */
export function Frame({ title, status, controls, children }: { title: string; status: string; controls: React.ReactNode; children: React.ReactNode }) {
  return (
    <figure aria-label={title} className="flex h-full min-h-0 flex-col bg-paper">
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 border-t-[3px] border-ink bg-board px-3 py-3 sm:px-4">{controls}</div>
      <p className="sr-only" aria-live="polite">{status}</p>
    </figure>
  );
}

/** Lets a wide segmented control scroll sideways on a phone instead of overflowing the bar. */
export function Scroll({ children }: { children: React.ReactNode }) {
  return <div className="-m-1 max-w-full overflow-x-auto p-1">{children}</div>;
}

/** Label positions pushed apart until no two rings overlap. The dots stay where the data puts them. */
function spread(p: number[][], r: number, size: number): number[][] {
  const q = p.map(([x, y]) => [x, y]);
  const min = 2 * r + 1, lo = r + 2, hi = size - r - 2;
  for (let pass = 0; pass < 80; pass++) {
    let moved = false;
    for (let i = 0; i < q.length; i++)
      for (let j = i + 1; j < q.length; j++) {
        let dx = q[j][0] - q[i][0], dy = q[j][1] - q[i][1], d = Math.hypot(dx, dy);
        if (d >= min) continue;
        if (d < 1e-6) {
          dx = Math.cos(i * 2.4 + j);
          dy = Math.sin(i * 2.4 + j);
          d = 1;
        }
        const push = (min - d) / 2 + 0.01;
        q[i][0] -= (dx / d) * push;
        q[i][1] -= (dy / d) * push;
        q[j][0] += (dx / d) * push;
        q[j][1] += (dy / d) * push;
        moved = true;
      }
    for (const c of q) {
      c[0] = Math.min(hi, Math.max(lo, c[0]));
      c[1] = Math.min(hi, Math.max(lo, c[1]));
    }
    if (!moved) break;
  }
  return q;
}

/**
 * Answer centroids in two dimensions, joined in task order. `xy` is in thousandths at unit RMS
 * radius; `extent` is the half-width of the view in the same units, fixed by the caller so the
 * view does not rescale while scrubbing. A dot marks each centroid and a ring next to it carries
 * its label; rings are pushed apart where centroids crowd, with a short line back to the dot.
 * A dashed line closes the loop for cyclic tasks.
 */
export function CentroidMap({
  xy,
  labels,
  closed,
  extent,
  title,
  className,
  size = 300,
}: {
  xy: number[][];
  labels: string[];
  closed: boolean;
  extent: number;
  title: string;
  className?: string;
  /** Side of the viewBox: the widest the map is drawn, so its type is not scaled down much. */
  size?: number;
}) {
  const S = size, pad = 26;
  const long = labels[0].length > 1;
  const r = long ? 17 : labels.length > 7 ? 11.5 : 13;
  const fs = long ? 11.5 : 13;
  const p = xy.map(([x, y]) => [S / 2 + (x / extent) * (S / 2 - pad), S / 2 - (y / extent) * (S / 2 - pad)]);
  const q = spread(p, r, S);
  const first = p[0], last = p[p.length - 1];
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className={className} role="img" aria-label={title}>
      <polyline points={p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke={ink.ink} strokeWidth={2.5} strokeLinejoin="round" />
      {closed && <line x1={last[0]} y1={last[1]} x2={first[0]} y2={first[1]} stroke={PLOT.red} strokeWidth={2.5} strokeDasharray="6 5" />}
      {p.map(([x, y], i) => (Math.hypot(q[i][0] - x, q[i][1] - y) > 1 ? <line key={labels[i]} x1={x} y1={y} x2={q[i][0]} y2={q[i][1]} stroke={ink.ink} strokeWidth={1.25} /> : null))}
      {p.map(([x, y], i) => (
        <g key={labels[i]}>
          <circle cx={x} cy={y} r={3} fill={ink.ink} />
          <circle cx={q[i][0]} cy={q[i][1]} r={r} fill={ink.paper} stroke={ink.ink} strokeWidth={2.5} />
          <text x={q[i][0]} y={q[i][1] + fs * 0.36} textAnchor="middle" fontSize={fs} fontWeight={700} fill={ink.ink}>
            {labels[i]}
          </text>
        </g>
      ))}
    </svg>
  );
}

export type Series = { name: string; values: number[]; color: string; dashed?: boolean };

function niceStep(raw: number) {
  const e = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((m) => m * e).find((s) => s >= raw) ?? 10 * e;
}

const fmtTick = (v: number) => String(Number(v.toPrecision(3)));

/**
 * One or two measurements at every recorded depth. Loops are drawn as alternating bands.
 * Pressing or dragging on the chart calls `onScrub` with the nearest step (on a touch screen, a
 * tap or a sideways drag, so scrolling the page past the chart does not move it); keyboard users
 * get the same control from the slider the demos put under it.
 */
export function DepthChart({
  series,
  loops,
  perLoop,
  cursor,
  onScrub,
  marks,
  sample,
  domain,
  log,
  refLine,
  from = 0,
  ticks,
  xLabel,
  height = 150,
  label,
}: {
  series: Series[];
  /** Number of loops, or 0 for a model without loops. */
  loops: number;
  perLoop: number;
  cursor?: number;
  onScrub?: (step: number) => void;
  /** Steps to dot on the first series (loop ends). */
  marks?: number[];
  /** A sparse reading: these steps are joined by a thick line and labelled, and the full curve fades. */
  sample?: { steps: number[]; digits: number };
  domain?: [number, number];
  log?: boolean;
  refLine?: { y: number; label: string };
  /** First step drawn (earlier ones are skipped). */
  from?: number;
  /** Steps to label on the x axis, in place of the defaults. */
  ticks?: number[];
  /** What the x axis counts, when the ticks alone do not say. */
  xLabel?: string;
  height?: number;
  label: string;
}) {
  const [ref, { w }] = useSize<HTMLDivElement>();
  const pending = useRef<{ id: number; x: number } | null>(null);
  const n = series[0].values.length;
  const L = 40, R = 14, T = loops > 0 && loops <= 4 ? 20 : 10, B = 22;
  const W = Math.max(w, 220), H = height;
  const shown = series.flatMap((s) => s.values.slice(from));
  const lo = domain?.[0] ?? (log ? Math.min(...shown.filter((v) => v > 0)) : 0);
  const step = niceStep(((domain?.[1] ?? Math.max(...shown)) - lo) / 3);
  const hi = domain?.[1] ?? Math.ceil(Math.max(...shown) / step - 1e-9) * step;
  const ty = (v: number) => (log ? Math.log10(Math.max(v, lo)) : v);
  const span = ty(hi) - ty(lo) || 1;
  const X = (i: number) => L + ((i - from) / Math.max(n - 1 - from, 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (ty(Math.min(v, hi)) - ty(lo)) / span) * (H - T - B);
  const yTicks: number[] = [];
  if (log) for (let v = hi; v >= lo * 0.999; v /= 10) yTicks.push(Number(v.toPrecision(3)));
  else for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) yTicks.push(Number(v.toPrecision(6)));

  const xTicks: { i: number; text: string }[] = [];
  if (ticks) for (const i of ticks) xTicks.push({ i, text: String(i + 1) });
  else if (loops > 4) for (const k of [1, 8, 16, 24, 32].filter((k) => k <= loops)) xTicks.push({ i: k * perLoop - 1, text: String(k) });
  else if (loops === 0)
    for (const q of [0, 0.25, 0.5, 0.75, 1]) {
      const i = Math.round(from + q * (n - 1 - from));
      xTicks.push({ i, text: String(i + 1) });
    }

  const at = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    const f = (e.clientX - box.left - L) / (W - L - R);
    return Math.min(n - 1, Math.max(from, Math.round(from + f * (n - 1 - from))));
  };
  const line = (s: Series) => s.values.map((v, i) => (i < from ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).filter(Boolean).join(" ");

  return (
    <div ref={ref} className="w-full">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        // Drawn at a placeholder width until the box is measured.
        style={{ visibility: w ? undefined : "hidden" }}
        className={`block max-w-full select-none ${onScrub ? "cursor-ew-resize touch-pan-y" : ""}`}
        role="img"
        aria-label={label}
        onPointerDown={
          onScrub
            ? (e) => {
                if (e.pointerType === "mouse" && e.button !== 0) return;
                if (e.pointerType === "touch") {
                  pending.current = { id: e.pointerId, x: e.clientX };
                  return;
                }
                e.currentTarget.setPointerCapture(e.pointerId);
                onScrub(at(e));
              }
            : undefined
        }
        onPointerMove={
          onScrub
            ? (e) => {
                const p = pending.current;
                if (p && p.id === e.pointerId) {
                  if (Math.abs(e.clientX - p.x) < 6) return;
                  pending.current = null;
                  e.currentTarget.setPointerCapture(e.pointerId);
                }
                if (e.currentTarget.hasPointerCapture(e.pointerId)) onScrub(at(e));
              }
            : undefined
        }
        onPointerUp={
          onScrub
            ? (e) => {
                const p = pending.current;
                if (p && p.id === e.pointerId) {
                  pending.current = null;
                  onScrub(at(e));
                }
              }
            : undefined
        }
        onPointerCancel={() => {
          pending.current = null;
        }}
      >
        {loops > 0 &&
          Array.from({ length: loops }, (_, k) => {
            const x0 = Math.max(L, X(k * perLoop - 0.5)), x1 = Math.min(W - R, X((k + 1) * perLoop - 0.5));
            return (
              <g key={k}>
                {k % 2 === 0 && <rect x={x0} y={T} width={Math.max(x1 - x0, 0)} height={H - T - B} fill={ink.faint} opacity={0.28} />}
                {loops <= 4 && (
                  <text x={(x0 + x1) / 2} y={13} textAnchor="middle" fontSize={11.5} fontWeight={700} fill={ink.soft}>
                    Loop {k + 1}
                  </text>
                )}
              </g>
            );
          })}
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={ink.faint} strokeWidth={1} />
            <text x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize={11.5} fill={ink.soft} fontFamily="var(--font-jetbrains)">
              {fmtTick(v)}
            </text>
          </g>
        ))}
        {refLine && (
          <g>
            <line x1={L} x2={W - R} y1={Y(refLine.y)} y2={Y(refLine.y)} stroke={ink.soft} strokeWidth={1.5} strokeDasharray="5 4" />
            <text x={W - R - 4} y={Y(refLine.y) - 5} textAnchor="end" fontSize={11.5} fill={ink.soft}>
              {refLine.label}
            </text>
          </g>
        )}
        {xTicks.map((t) => (
          <text key={t.i} x={X(t.i)} y={H - 6} textAnchor="middle" fontSize={11.5} fill={ink.soft} fontFamily="var(--font-jetbrains)">
            {t.text}
          </text>
        ))}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke={ink.ink} strokeWidth={2} />
        {series.map((s) => (
          <polyline key={s.name} points={line(s)} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinejoin="round" strokeDasharray={s.dashed ? "6 4" : undefined} opacity={sample ? 0.7 : 1} />
        ))}
        {!sample && marks?.map((i) => <circle key={i} cx={X(i)} cy={Y(series[0].values[i])} r={4.5} fill={ink.sun} stroke={ink.ink} strokeWidth={1.5} />)}
        {sample && (
          <g>
            <polyline points={sample.steps.map((i) => `${X(i).toFixed(1)},${Y(series[0].values[i]).toFixed(1)}`).join(" ")} fill="none" stroke={ink.ink} strokeWidth={3} strokeLinejoin="round" />
            {sample.steps.map((i) => {
              const v = series[0].values[i];
              return (
                <g key={i}>
                  <circle cx={X(i)} cy={Y(v)} r={6} fill={ink.sun} stroke={ink.ink} strokeWidth={2.5} />
                  <text x={X(i) - 9} y={Y(v) - 9} textAnchor="end" fontSize={12.5} fontWeight={700} fill={ink.ink} fontFamily="var(--font-jetbrains)" stroke={ink.paper} strokeWidth={4} paintOrder="stroke">
                    {v.toFixed(sample.digits)}
                  </text>
                </g>
              );
            })}
          </g>
        )}
        {cursor !== undefined && cursor >= from && (
          <g>
            <line x1={X(cursor)} x2={X(cursor)} y1={T} y2={H - B} stroke={ink.ink} strokeWidth={1.5} />
            {series.map((s) => (
              <circle key={s.name} cx={X(cursor)} cy={Y(s.values[cursor])} r={4.5} fill={s.color} stroke={ink.paper} strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {xLabel && <p className="num text-center text-[0.72rem] text-ink-soft">{xLabel}</p>}
    </div>
  );
}

/** A legend row for the chart: a short line in each series' ink, then its name. */
export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[0.82rem] font-bold">
      {series.map((s) => (
        <li key={s.name} className="m-0 flex items-center gap-1.5">
          <svg width={22} height={8} aria-hidden="true">
            <line x1={0} x2={22} y1={4} y2={4} stroke={s.color} strokeWidth={3} strokeDasharray={s.dashed ? "6 4" : undefined} />
          </svg>
          {s.name}
        </li>
      ))}
    </ul>
  );
}
