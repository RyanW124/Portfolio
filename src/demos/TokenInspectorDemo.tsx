"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { DemoFrame } from "@/components/demo/DemoFrame";
import { KitButton } from "@/components/demo/controls";
import { prepCanvas, useInView, useSize } from "@/components/demo/hooks";
import { CLS, CNAME, COL, entryFor, FNAME, faceOf, heat, TYPE, type ArchData } from "@/lib/arch/animation";
import { loadArchData } from "./ArchitectureDemo";
import type { DemoProps } from "./registry";

const INK = "#1b2440";

/** Pick any token of the scrambled 3x3x3: its 192 numbers as the sum of three learned parts,
 *  and the attention bias every other token gets from it (average over the 8 heads). */
export default function TokenInspectorDemo({ compact }: DemoProps) {
  const [plotRef, size] = useSize<HTMLDivElement>();
  const inView = useInView(plotRef);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<ArchData | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const e = data ? entryFor(data, 3) : null;
  const k = pick ?? e?.src ?? 0;

  useEffect(() => {
    if (inView && !data) loadArchData().then(setData, () => undefined);
  }, [inView, data]);

  // Cube net (left) and move tokens (below), coloured by the picked token's bias row.
  const geo = useMemo(() => {
    const w = size.w || 1, h = size.h || 1;
    const q = Math.min(w / 12.6, (h - 56) / 10.2), ox = (w - 12 * q) / 2, oy = 10;
    const offs: Record<string, number[]> = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
    const cells: { x: number; y: number; s: number; k: number; round: boolean }[] = [];
    for (let i = 0; i < 54; i++) {
      const f = faceOf(i, 3), j = i % 9;
      cells.push({ x: ox + (offs[f][0] * 3 + (j % 3)) * q, y: oy + (offs[f][1] * 3 + Math.floor(j / 3)) * q, s: q, k: i, round: false });
    }
    const my = oy + 9 * q + q * 0.5, mq = Math.min(q, (w - 8) / 18);
    for (let m = 0; m < 18; m++) cells.push({ x: (w - 18 * mq) / 2 + m * mq, y: my, s: mq, k: 54 + m, round: true });
    return { w, h, cells, my, mq };
  }, [size]);

  useEffect(() => {
    const ctx = prepCanvas(canvasRef.current, geo.w, geo.h);
    if (!ctx || !e) return;
    const row = (j: number) => e.bias.a[k * e.T + j];
    for (const c of geo.cells) {
      ctx.fillStyle = c.k === k ? INK : heat(row(c.k), e.bias.lim);
      if (c.round) {
        ctx.beginPath();
        ctx.arc(c.x + c.s / 2, c.y + c.s / 2, c.s * 0.42, 0, 7);
        ctx.fill();
      } else {
        ctx.fillRect(c.x + 1, c.y + 1, c.s - 2, c.s - 2);
        ctx.fillStyle = COL[e.letters[c.k]];
        ctx.beginPath();
        ctx.arc(c.x + c.s * 0.8, c.y + c.s * 0.2, c.s * 0.1, 0, 7);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }
    }
    ctx.fillStyle = "#4a5372";
    ctx.font = `600 12px ${getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif"}`;
    ctx.textAlign = "center";
    ctx.fillText("move tokens · dot = the sticker's actual colour", geo.w / 2, geo.my + geo.mq + 16);
  }, [geo, e, k]);

  const onClick = (ev: React.MouseEvent) => {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    const hit = geo.cells.find((c) => x >= c.x && x < c.x + c.s && y >= c.y && y < c.y + c.s);
    if (hit) setPick(hit.k);
  };

  const parts = useMemo(() => {
    if (!e) return null;
    const P = [0, 1, 2].map((p) => Array.from({ length: 192 }, (_, j) => e.parts.a[(p * e.T + k) * 192 + j]));
    return [P[0], P[1].map((v, j) => v - P[0][j]), P[2].map((v, j) => v - P[1][j]), P[2]];
  }, [e, k]);

  const isMove = e ? k >= e.S : false;
  const title = !e ? "Token" : isMove ? `Move token ${k - e.S + 1}: ${CLS[e.mcls[k - e.S]]} layer` : `Sticker ${k + 1}: ${TYPE[e.ptype[k]][0]} on the ${FNAME[faceOf(k, 3)]} face`;
  const sub = !e ? "" : isMove
    ? `Turns one ${CLS[e.mcls[k - e.S]]} layer. In the end it scores its own move.`
    : `Its colour here is ${CNAME[e.letters[k]]}, but the token itself never sees that.`;
  const names = isMove ? ["layer kind", "+ parity bit", "+ side", "= token vector"] : ["piece type", "+ layer parity bits", "+ colour stem (relations only)", "= token vector"];

  return (
    <DemoFrame
      title="Inspect one token of a scrambled 3x3: its vector and its attention bias"
      compact={compact}
      status={title}
      plot={
        <div ref={plotRef} className="absolute inset-0">
          <canvas
            ref={canvasRef}
            className="block h-full w-full cursor-pointer"
            onClick={onClick}
            tabIndex={0}
            role="img"
            aria-label={`Cube net coloured by the attention bias from ${title}. Red: pushed to attend more; blue: less. Click a sticker or a move token to inspect it; arrow keys step through tokens.`}
            onKeyDown={(ev) => {
              if (ev.key === "ArrowRight") setPick((k + 1) % 72);
              if (ev.key === "ArrowLeft") setPick((k + 71) % 72);
            }}
          />
          {!data && <div className="absolute inset-0 grid place-items-center text-ink-soft">Loading the network&apos;s activations…</div>}
        </div>
      }
      side={
        <>
          <div>
            <h3 className="font-display text-[1.1rem] leading-tight font-extrabold">{title}</h3>
            <p className="mt-1 text-[0.85rem] leading-snug text-ink-soft">{sub}</p>
          </div>
          <div className="flex flex-col gap-2">
            {parts && e && names.map((nm, i) => (
              <div key={nm}>
                <p className="text-[0.8rem] font-bold">{nm} <span className="font-normal text-ink-soft">· 192 numbers</span></p>
                <div className="mt-0.5 flex h-4 overflow-hidden rounded-[4px] border-[1.5px] border-ink" aria-hidden="true">
                  {parts[i].map((v, j) => <span key={j} className="h-full flex-1" style={{ background: heat(v, e.parts.lim) }} />)}
                </div>
              </div>
            ))}
            <p className="text-[0.75rem] text-ink-soft">blue negative · grey 0 · red positive</p>
          </div>
        </>
      }
      controls={
        <>
          <KitButton icon="stepBack" onClick={() => setPick((k + 71) % 72)} disabled={!e}>Previous token</KitButton>
          <KitButton icon="step" onClick={() => setPick((k + 1) % 72)} disabled={!e}>Next token</KitButton>
          <span className="ml-auto text-[0.85rem] text-ink-soft">Click any sticker or move token. Red: attends more; blue: less.</span>
        </>
      }
    />
  );
}
