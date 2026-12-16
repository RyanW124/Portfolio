"use client";
/**
 * The beam search as a layered tree: one column per search step, one dot per kept state
 * (best-ranked at the top), coloured by the network's estimate of its distance to solved
 * (one hue, darker = more moves left). Grey dots have not been scored yet. The ink line is the
 * solution path; the yellow ring marks the replay position.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { prepCanvas, useSize } from "@/components/demo/hooks";
import type { TreeLayer } from "./search";

const RAMP = ["#c7d5fb", "#8eaaf3", "#557fea", "#2457e0", "#173a9a"];
const INK = "#1b2440", FAINT = "#c9cedc", MINT = "#3dbe8b", SUN = "#ffc93c";

function rampColour(t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x)), f = x - i;
  const a = RAMP[i], b = RAMP[i + 1];
  const ch = (h: string, k: number) => parseInt(h.slice(1 + 2 * k, 3 + 2 * k), 16);
  return `rgb(${[0, 1, 2].map((k) => Math.round(ch(a, k) + (ch(b, k) - ch(a, k)) * f)).join(",")})`;
}

export type TreeProps = {
  layers: TreeLayer[];
  beam: number;
  maxSteps: number;
  /** Solution, once found: the moves, and the slot/move of the solved child in the last layer. */
  solution: number[] | null;
  solvedFrom?: { slot: number; action: number };
  /** Replay position along the solution (0 = start). */
  k: number;
  moveName: (m: number) => string;
};

type Hit = { t: number; i: number; x: number; y: number };

export function SearchTree({ layers, beam, maxSteps, solution, solvedFrom, k, moveName }: TreeProps) {
  const [boxRef, size] = useSize<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<Hit | null>(null);

  // Node values: layer t is scored at step t + 1 (layers[t].scoredValues holds layer t - 1).
  const values = useMemo(() => {
    const v: (Float32Array | null)[] = [];
    for (let t = 0; t <= layers.length; t++) v.push(t + 1 <= layers.length ? layers[t].scoredValues : null);
    return v; // v[t] = values of layer t; the last layer is never scored
  }, [layers]);

  const range = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    for (const v of values) if (v) for (const x of v) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    return Number.isFinite(lo) ? { lo, hi: Math.max(hi, lo + 1) } : { lo: 0, hi: 1 };
  }, [values]);

  // Solution path as slot indices per layer (layer 0 = start = slot 0).
  const path = useMemo(() => {
    if (!solution || !solvedFrom || layers.length === 0) return null;
    const slots: number[] = [];
    let slot = solvedFrom.slot;
    for (let t = layers.length; t >= 1; t--) {
      slots[t] = slot;
      slot = layers[t - 1].parent[slot];
    }
    slots[0] = 0;
    return slots;
  }, [solution, solvedFrom, layers]);

  // Narrow plots (phones) stack the labels: the step read-out goes under the view switch and
  // the colour legend above the axis note, so the tree needs more room above and below.
  const narrow = size.w > 0 && size.w < 560;
  const geo = useMemo(() => {
    const w = size.w || 1, h = size.h || 1;
    const padL = 28, padR = 22, padT = narrow ? 92 : 74, padB = narrow ? 58 : 46;
    const cols = Math.max(layers.length + 2, Math.min(maxSteps + 2, 14));
    const colW = (w - padL - padR) / Math.max(cols - 1, 1);
    const rows = Math.max(1, Math.min(beam, Math.max(1, ...layers.map((l) => l.parent.length))));
    const rowH = (h - padT - padB) / Math.max(rows, 1);
    const r = Math.max(1.2, Math.min(4.5, rowH * 0.42, colW * 0.22));
    return { w, h, padL, padT, colW, rowH, r, x: (t: number) => padL + t * colW, y: (i: number) => padT + (i + 0.5) * rowH };
  }, [size, layers, beam, maxSteps, narrow]);

  useEffect(() => {
    const ctx = prepCanvas(canvasRef.current, geo.w, geo.h);
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, geo.w, geo.h);
    const { x, y, r } = geo;

    // Edges, faint.
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(27,36,64,0.13)";
    ctx.beginPath();
    layers.forEach((layer, t) => {
      for (let i = 0; i < layer.parent.length; i++) {
        ctx.moveTo(x(t), y(layer.parent[i]));
        ctx.lineTo(x(t + 1), y(i));
      }
    });
    ctx.stroke();

    // Solution path and its moves.
    if (path && solution) {
      const pts = path.map((slot, t) => [x(t), y(slot)] as const);
      const end = [x(layers.length + 1), y(path[layers.length])] as const;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      pts.forEach(([px, py], t) => (t ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.lineTo(end[0], end[1]);
      ctx.stroke();
      if (geo.colW >= 20) {
        ctx.font = `600 10px ${getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "ui-monospace, monospace"}`;
        ctx.textAlign = "center";
        ctx.fillStyle = INK;
        solution.forEach((m, t) => {
          const [ax, ay] = t + 1 <= layers.length ? [x(t + 1), y(path[t + 1])] : end;
          const [bx, by] = pts[t];
          ctx.fillText(moveName(m), (ax + bx) / 2, Math.min(ay, by) - 6);
        });
      }
    }

    // Nodes.
    for (let t = 0; t <= layers.length; t++) {
      const n = t === 0 ? 1 : layers[t - 1].parent.length;
      const v = values[t];
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.arc(x(t), y(i), r, 0, Math.PI * 2);
        ctx.fillStyle = v ? rampColour((v[i] - range.lo) / (range.hi - range.lo)) : FAINT;
        ctx.fill();
      }
    }
    if (path) {
      path.forEach((slot, t) => {
        ctx.beginPath();
        ctx.arc(x(t), y(slot), r + 1.5, 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = INK;
        ctx.stroke();
      });
      // The solved state, one column past the last kept layer.
      const sx = x(layers.length + 1), sy = y(path[layers.length]);
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(r + 2, 5), 0, Math.PI * 2);
      ctx.fillStyle = MINT;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      // Replay position.
      const kt = Math.min(k, layers.length + 1);
      const kx = x(kt), ky = kt <= layers.length ? y(path[kt]) : sy;
      ctx.beginPath();
      ctx.arc(kx, ky, Math.max(r + 4, 7), 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = SUN;
      ctx.stroke();
    }
    if (hover) {
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, Math.max(r + 3, 6), 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
  }, [geo, layers, values, range, path, solution, k, hover, moveName]);

  const onMove = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const t = Math.round((px - geo.padL) / geo.colW);
    if (t < 0 || t > layers.length) return setHover(null);
    const n = t === 0 ? 1 : layers[t - 1].parent.length;
    const i = Math.max(0, Math.min(n - 1, Math.floor((py - geo.padT) / geo.rowH)));
    const hx = geo.x(t), hy = geo.y(i);
    setHover(Math.hypot(px - hx, py - hy) < Math.max(10, geo.r * 3) ? { t, i, x: hx, y: hy } : null);
  };

  const last = layers[layers.length - 1];
  const tip = (() => {
    if (!hover) return null;
    const { t, i } = hover;
    const v = values[t]?.[i];
    const layer = t > 0 ? layers[t - 1] : null;
    const onPath = path?.[t] === i;
    return (
      <div
        className="pointer-events-none absolute z-10 max-w-[15rem] rounded-[6px] border-[2.5px] border-ink bg-paper px-2.5 py-1.5 text-[0.8rem] leading-snug"
        style={{ left: Math.min(hover.x + 12, geo.w - 200), top: Math.max(hover.y - 70, 4) }}
      >
        <p className="font-bold">{t === 0 ? "Start (the scramble)" : `Step ${t}, rank ${i + 1} of ${layer!.parent.length}`}{onPath ? " · on the solution" : ""}</p>
        {layer && <p className="num text-ink-soft">reached by {moveName(layer.action[i])} from rank {layer.parent[i] + 1}</p>}
        <p className="num">{v !== undefined ? `estimate ${v.toFixed(1)} moves to solved` : "not scored: the search ended first"}</p>
        {layer && <p className="num text-ink-soft">rank score {layer.score[i].toFixed(2)}</p>}
      </div>
    );
  })();

  return (
    <div ref={boxRef} className="absolute inset-0" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        role="img"
        aria-label={`Search tree: ${layers.length} steps, up to ${beam} states per step${solution ? `, solution of ${solution.length} moves highlighted` : ""}.`}
      />
      <div
        className={[
          "pointer-events-none absolute text-[0.78rem] leading-tight",
          narrow ? "top-[3.4rem] left-3 right-3 text-left" : "top-3 right-3 text-right",
        ].join(" ")}
      >
        {last ? (
          <p className="num inline-block rounded-full border-[2.5px] border-ink bg-paper px-2.5 py-1">
            {narrow
              ? `step ${last.step}: ${last.generated.toLocaleString("en-US")} → ${last.unique.toLocaleString("en-US")} new → kept ${last.parent.length}`
              : `step ${last.step}: ${last.generated.toLocaleString("en-US")} children → ${last.unique.toLocaleString("en-US")} new → kept ${last.parent.length}`}
          </p>
        ) : (
          <p className="inline-block rounded-full border-[2.5px] border-ink bg-paper px-2.5 py-1 font-bold">Press Solve to grow the tree</p>
        )}
      </div>
      <div className={["pointer-events-none absolute left-3 flex items-center gap-2 text-[0.75rem] text-ink-soft", narrow ? "bottom-7" : "bottom-2"].join(" ")}>
        <span>network&apos;s estimate</span>
        <span className="num">{range.lo.toFixed(0)}</span>
        <span className="h-2.5 w-24 rounded-full border-[1.5px] border-ink" style={{ background: `linear-gradient(90deg, ${RAMP.join(",")})` }} />
        <span className="num">{range.hi.toFixed(0)} moves</span>
      </div>
      <div className={["pointer-events-none absolute bottom-2 text-[0.75rem] text-ink-soft", narrow ? "left-3" : "right-3"].join(" ")}>search step →   rank, best first ↓</div>
      {tip}
    </div>
  );
}
