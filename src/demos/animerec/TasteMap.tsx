"use client";
/**
 * The taste map: all 6,000 shows at their t-SNE coordinates (a 2-D layout of the two-tower
 * item vectors), coloured by genre group, with the list and the current picks on top.
 * Drag to pan, wheel or pinch to zoom, click a dot for details; arrow keys step through the
 * picks (or the list when there are none). Pick discs that would overlap are nudged apart, with
 * a short leader line back to the show's true position. On narrow screens a one-finger swipe
 * scrolls the page until the map is zoomed in, so the map never traps a reader on a phone.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { AnimeRec, Entry, ModelName, Rec } from "@/lib/animerec/engine";
import { ink } from "@/lib/colors";
import { prepCanvas, useSize } from "@/components/demo/hooks";
import { Icon } from "@/components/Icon";
import { Cover, GROUPS, MODEL_NAME, OTHER, OTHER_GROUP, RoundButton, becauseText, groupOf, metaLine, showGroups } from "./shared";

type View = { k: number; x: number; y: number };
const ID: View = { k: 1, x: 0, y: 0 };
const PAD = 16;
const MAX_K = 40;
/** Pick disc radius (two-digit ranks get a slightly bigger disc) and the gap kept between discs. */
const discR = (k: number) => (k < 9 ? 8 : 9.5);
/** Inset for "Zoom to picks": clear of the control cluster (top right) and the edges. */
const FIT = { top: 56, right: 56, bottom: 32, left: 32 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

let canvasFont = "";
const monoFont = () => (canvasFont ||= getComputedStyle(document.documentElement).getPropertyValue("--font-jetbrains") || "ui-monospace, monospace");

export function TasteMap({
  rec,
  list,
  recs,
  model,
  reduced,
  onOpen,
}: {
  rec: AnimeRec;
  list: Entry[];
  recs: Rec[];
  model: ModelName;
  reduced: boolean;
  onOpen: (i: number) => void;
}) {
  const [boxRef, size] = useSize<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setViewState] = useState<View>(ID);
  const viewRef = useRef(view);
  const [hover, setHover] = useState<number | null>(null);
  // The show the keyboard cursor is on (not its position, which changes when the picks do).
  const [cursorShow, setCursorShow] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [announce, setAnnounce] = useState("");
  const anim = useRef(0);
  const uid = useId();
  const groups = showGroups(rec);
  const N = rec.shows.length;
  const { w: W, h: H } = size;

  // The keyboard steps through the picks, or through the list when there are no picks.
  const stops = useMemo(() => (recs.length ? recs.map((r) => r.i) : list.map((e) => e.i)), [recs, list]);
  const curPos = cursorShow === null ? -1 : stops.indexOf(cursorShow);
  const cur = curPos >= 0 ? curPos : null;

  const clampView = useCallback(
    (v: View): View => {
      const k = clamp(v.k, 1, MAX_K);
      if (k <= 1.0001) return ID;
      return {
        k,
        x: clamp(v.x, W / 2 - (W - PAD) * k, W / 2 - PAD * k),
        y: clamp(v.y, H / 2 - (H - PAD) * k, H / 2 - PAD * k),
      };
    },
    [W, H],
  );
  const setView = useCallback(
    (v: View) => {
      cancelAnimationFrame(anim.current);
      const c = clampView(v);
      viewRef.current = c;
      setViewState(c);
    },
    [clampView],
  );
  /** Eases to a view (instant with reduced motion). */
  const animateTo = useCallback(
    (target: View) => {
      cancelAnimationFrame(anim.current);
      const to = clampView(target);
      if (reduced) {
        viewRef.current = to;
        setViewState(to);
        return;
      }
      const from = viewRef.current;
      const t0 = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / 320);
        const e = 1 - Math.pow(1 - p, 3);
        // Interpolate the zoom geometrically so the motion feels even.
        const k = from.k * Math.pow(to.k / from.k, e);
        const v = { k, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
        viewRef.current = v;
        setViewState(v);
        if (p < 1) anim.current = requestAnimationFrame(tick);
      };
      anim.current = requestAnimationFrame(tick);
    },
    [clampView, reduced],
  );
  useEffect(() => () => cancelAnimationFrame(anim.current), []);
  // The pan offsets are in pixels, so a new canvas size needs the view clamped again.
  useEffect(() => {
    const c = clampView(viewRef.current);
    viewRef.current = c;
    setViewState(c);
  }, [clampView]);

  // Base position (zoom 1) of show i, and its screen position under the current view.
  const bx = useCallback((i: number) => PAD + rec.map[2 * i] * (W - 2 * PAD), [rec, W]);
  const by = useCallback((i: number) => PAD + rec.map[2 * i + 1] * (H - 2 * PAD), [rec, H]);
  const pts = useMemo(() => {
    const p = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      p[2 * i] = bx(i) * view.k + view.x;
      p[2 * i + 1] = by(i) * view.k + view.y;
    }
    return p;
  }, [N, bx, by, view]);

  const listSet = useMemo(() => new Set(list.map((e) => e.i)), [list]);
  const rankOf = useMemo(() => new Map(recs.map((r, k) => [r.i, k])), [recs]);
  const active = hover ?? (focused && cur !== null ? stops[cur] : null);
  const activeRec = active !== null && rankOf.has(active) ? recs[rankOf.get(active)!] : null;

  // Where each pick's disc is drawn: its true position, nudged apart from overlapping discs by a
  // few rounds of pairwise relaxation (deterministic, so discs do not jitter between frames).
  const discs = useMemo(() => {
    const n = recs.length;
    const p = new Float32Array(n * 2);
    recs.forEach((r, k) => {
      p[2 * k] = pts[2 * r.i];
      p[2 * k + 1] = pts[2 * r.i + 1];
    });
    for (let it = 0; it < 12; it++) {
      let moved = false;
      for (let a = 0; a < n; a++) {
        for (let b = a + 1; b < n; b++) {
          const need = discR(a) + discR(b) + 1.5;
          let dx = p[2 * b] - p[2 * a], dy = p[2 * b + 1] - p[2 * a + 1];
          let d = Math.hypot(dx, dy);
          if (d >= need) continue;
          if (d < 0.01) {
            // Same spot: split along a fixed angle per pair.
            const ang = (a * 7 + b * 13) * 0.7;
            dx = Math.cos(ang);
            dy = Math.sin(ang);
            d = 1;
          }
          const push = (need - Math.min(d, need)) / 2;
          const ux = dx / d, uy = dy / d;
          p[2 * a] -= ux * push;
          p[2 * a + 1] -= uy * push;
          p[2 * b] += ux * push;
          p[2 * b + 1] += uy * push;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return p;
  }, [recs, pts]);
  /** Screen position of show i: its disc for a pick, else its dot. */
  const posOf = useCallback(
    (i: number): [number, number] => {
      const r = rankOf.get(i);
      return r !== undefined ? [discs[2 * r], discs[2 * r + 1]] : [pts[2 * i], pts[2 * i + 1]];
    },
    [rankOf, discs, pts],
  );

  // ---- drawing
  useEffect(() => {
    const ctx = prepCanvas(canvasRef.current, W, H);
    if (!ctx) return;
    const r = Math.min(4.5, 2.1 * Math.pow(view.k, 0.33));
    const inView = (x: number, y: number, m: number) => x > -m && x < W + m && y > -m && y < H + m;

    // Every show, one path per genre group; "Other" first so the colours sit on top.
    const order = [OTHER_GROUP, ...GROUPS.map((_, k) => k)];
    for (const g of order) {
      ctx.fillStyle = g === OTHER_GROUP ? OTHER.color : GROUPS[g].color;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        if (groups[i] !== g) continue;
        const x = pts[2 * i], y = pts[2 * i + 1];
        if (!inView(x, y, r)) continue;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // The active pick's link to the list entry it comes from.
    if (activeRec && activeRec.because !== null) {
      const [ax, ay] = posOf(activeRec.i);
      const b = activeRec.because;
      ctx.strokeStyle = ink.ink;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(pts[2 * b], pts[2 * b + 1]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // List shows: hollow ink rings (dashed when dropped), drawn under the picks so every rank
    // number stays readable; a ring is wider than a disc, so it still shows around one.
    for (const e of list) {
      const x = pts[2 * e.i], y = pts[2 * e.i + 1];
      if (!inView(x, y, 14)) continue;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.lineWidth = 6;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = ink.ink;
      if (e.status === "dropped") ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = ink.ink;
      ctx.fill();
    }

    // Picks: sun discs with their rank, best on top. A disc nudged off its show gets a short
    // leader line back to a small ink dot at the true position.
    for (let k = recs.length - 1; k >= 0; k--) {
      const i = recs[k].i;
      const tx = pts[2 * i], ty = pts[2 * i + 1];
      const x = discs[2 * k], y = discs[2 * k + 1];
      if (!inView(x, y, 12) && !inView(tx, ty, 12)) continue;
      if (Math.hypot(x - tx, y - ty) > discR(k) * 0.6) {
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(x, y);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = ink.ink;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tx, ty, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = ink.ink;
        ctx.fill();
      }
    }
    ctx.font = `700 10px ${monoFont()}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let k = recs.length - 1; k >= 0; k--) {
      const x = discs[2 * k], y = discs[2 * k + 1];
      if (!inView(x, y, 12)) continue;
      ctx.beginPath();
      ctx.arc(x, y, discR(k), 0, Math.PI * 2);
      ctx.fillStyle = ink.sun;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink.ink;
      ctx.stroke();
      ctx.fillStyle = ink.ink;
      ctx.fillText(String(k + 1), x, y + 0.5);
    }

    // Hover / keyboard ring.
    if (active !== null) {
      const [x, y] = posOf(active);
      ctx.beginPath();
      ctx.arc(x, y, listSet.has(active) ? 15 : rankOf.has(active) ? 13 : 8, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = ink.classA;
      ctx.stroke();
    }
  }, [W, H, N, pts, discs, posOf, groups, list, recs, view.k, active, activeRec, rankOf, listSet]);

  // ---- hit testing: picks and list first (bigger targets), then any show.
  const hitTest = useCallback(
    (x: number, y: number): number | null => {
      let best: number | null = null;
      let bd = 13 * 13;
      for (const i of [...rankOf.keys(), ...listSet]) {
        const [px, py] = posOf(i);
        const d = (px - x) ** 2 + (py - y) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best !== null) return best;
      bd = 9 * 9;
      for (let i = 0; i < N; i++) {
        const d = (pts[2 * i] - x) ** 2 + (pts[2 * i + 1] - y) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      return best;
    },
    [pts, N, rankOf, listSet, posOf],
  );

  // ---- pointer: drag to pan, two fingers to pinch, click to open.
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; v: View; moved: boolean; d?: number; mx?: number; my?: number } | null>(null);
  const local = (e: React.PointerEvent | WheelEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const startPinch = () => {
    const [a, b] = [...ptrs.current.values()];
    gesture.current = { x: 0, y: 0, v: viewRef.current, moved: true, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    ptrs.current.set(e.pointerId, p);
    if (ptrs.current.size === 1) gesture.current = { x: p.x, y: p.y, v: viewRef.current, moved: false };
    else if (ptrs.current.size === 2) startPinch();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = local(e);
    const g = gesture.current;
    if (!ptrs.current.has(e.pointerId) || !g) {
      if (e.pointerType === "mouse") setHover(hitTest(p.x, p.y));
      return;
    }
    ptrs.current.set(e.pointerId, p);
    if (ptrs.current.size >= 2 && g.d) {
      const [a, b] = [...ptrs.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const k = clamp(g.v.k * (d / g.d), 1, MAX_K);
      const wx = (g.mx! - g.v.x) / g.v.k, wy = (g.my! - g.v.y) / g.v.k;
      setView({ k, x: mx - wx * k, y: my - wy * k });
      return;
    }
    const dx = p.x - g.x, dy = p.y - g.y;
    if (!g.moved && Math.abs(dx) + Math.abs(dy) > 4) g.moved = true;
    if (g.moved) {
      setHover(null);
      setView({ k: g.v.k, x: g.v.x + dx, y: g.v.y + dy });
    }
  };
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    const p = local(e);
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size === 1) {
      // One finger left after a pinch: continue as a pan from here without a jump.
      const [q] = [...ptrs.current.values()];
      gesture.current = { x: q.x, y: q.y, v: viewRef.current, moved: true };
      return;
    }
    if (ptrs.current.size === 0) {
      gesture.current = null;
      if (g && !g.moved && e.type === "pointerup") {
        const hit = hitTest(p.x, p.y);
        if (hit !== null) onOpen(hit);
      }
    }
  };

  // Wheel zoom about the cursor. At the zoom limits the wheel scrolls the page as usual.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current;
      const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const k = clamp(v.k * Math.exp(-step * 0.0018), 1, MAX_K);
      if (Math.abs(k - v.k) < 1e-6) {
        // A trackpad pinch arrives as ctrl+wheel: at the limits, stop it zooming the whole page.
        if (e.ctrlKey) e.preventDefault();
        return;
      }
      e.preventDefault();
      const p = local(e);
      const wx = (p.x - v.x) / v.k, wy = (p.y - v.y) / v.k;
      setView({ k, x: p.x - wx * k, y: p.y - wy * k });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setView]);

  const zoomBy = (f: number) => {
    const v = viewRef.current;
    const k = clamp(v.k * f, 1, MAX_K);
    const wx = (W / 2 - v.x) / v.k, wy = (H / 2 - v.y) / v.k;
    animateTo({ k, x: W / 2 - wx * k, y: H / 2 - wy * k });
  };
  /** Frames the list and the picks. */
  const fit = () => {
    const ids = [...list.map((e) => e.i), ...recs.map((r) => r.i)];
    if (!ids.length) return animateTo(ID);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of ids) {
      x0 = Math.min(x0, bx(i));
      x1 = Math.max(x1, bx(i));
      y0 = Math.min(y0, by(i));
      y1 = Math.max(y1, by(i));
    }
    // Fit the box into the canvas minus the insets, centred on the inset area.
    const bw = Math.max(40, W - FIT.left - FIT.right), bh = Math.max(40, H - FIT.top - FIT.bottom);
    const k = clamp(Math.min(bw / Math.max(1, x1 - x0), bh / Math.max(1, y1 - y0)), 1, 14);
    const cx = FIT.left + bw / 2, cy = FIT.top + bh / 2;
    animateTo({ k, x: cx - ((x0 + x1) / 2) * k, y: cy - ((y0 + y1) / 2) * k });
  };

  // ---- keyboard
  const describe = (i: number, k: number) => {
    const s = rec.shows[i];
    const r = rankOf.get(i);
    const why = r !== undefined ? becauseText(rec, list, recs[r].because) : null;
    return r !== undefined
      ? `Pick ${r + 1} of ${recs.length}: ${s.name}, ${metaLine(s)}, ${groupOf(rec, i).name}.${why ? ` ${why.lead} ${why.name}.` : ""} Enter for details.`
      : `List show ${k + 1} of ${stops.length}: ${s.name}, ${groupOf(rec, i).name}. Enter for details.`;
  };
  const moveTo = (k: number) => {
    const i = stops[k];
    setCursorShow(i);
    setAnnounce(describe(i, k));
    // Bring the dot into view if the map is zoomed away from it.
    const [x, y] = posOf(i);
    const v = viewRef.current;
    if (x < 40 || x > W - 40 || y < 40 || y > H - 40) animateTo({ k: v.k, x: v.x + W / 2 - x, y: v.y + H / 2 - y });
  };
  const onKey = (e: React.KeyboardEvent) => {
    const n = stops.length;
    const c = cur;
    let handled = true;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") n && moveTo(c === null ? 0 : (c + 1) % n);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") n && moveTo(c === null ? n - 1 : (c - 1 + n) % n);
    else if (e.key === "Home") n && moveTo(0);
    else if (e.key === "End") n && moveTo(n - 1);
    else if ((e.key === "Enter" || e.key === " ") && c !== null) onOpen(stops[c]);
    else if (e.key === "+" || e.key === "=") zoomBy(1.6);
    else if (e.key === "-" || e.key === "_") zoomBy(1 / 1.6);
    else if (e.key === "0") animateTo(ID);
    else if (e.key === "Escape" && c !== null) setCursorShow(null);
    else handled = false;
    if (handled) e.preventDefault();
  };

  // ---- tooltip
  let tip: React.ReactNode = null;
  if (active !== null && W > 0) {
    const s = rec.shows[active];
    const [x, y] = posOf(active);
    if (x > -10 && x < W + 10 && y > -10 && y < H + 10) {
      const tw = 236;
      const left = x + 18 + tw < W ? x + 18 : Math.max(4, x - 18 - tw);
      const top = clamp(y - 40, 4, Math.max(4, H - 96));
      const r = rankOf.get(active);
      const why = r !== undefined ? becauseText(rec, list, recs[r].because) : null;
      const g = groupOf(rec, active);
      tip = (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-10 flex gap-2.5 rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-paper p-2"
          style={{ left, top, width: tw }}
        >
          <Cover show={s} rec={rec} className="h-[70px] w-[50px] shrink-0 rounded-[4px]" />
          <div className="min-w-0 text-[0.78rem] leading-tight">
            {r !== undefined && <p className="num mb-0.5 font-bold">#{r + 1} for you</p>}
            {listSet.has(active) && <p className="mb-0.5 font-bold">On your list</p>}
            <p className="line-clamp-2 text-[0.86rem] font-bold">{s.name}</p>
            <p className="text-ink-soft">{metaLine(s)}</p>
            <p className="mt-0.5 flex items-center gap-1 text-ink-soft">
              <span className="inline-block size-2.5 rounded-full border border-ink" style={{ background: g.color }} />
              {g.name}
            </p>
            {why && (
              <p className="mt-0.5 truncate text-ink-soft">
                {why.lead} <b className="text-ink">{why.name}</b>
              </p>
            )}
          </div>
        </div>
      );
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={boxRef} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          tabIndex={0}
          role="application"
          aria-roledescription="map"
          aria-label={`Taste map of 6,000 shows. Your ${list.length} list shows are ringed and the ${recs.length} ${MODEL_NAME[model]} picks are numbered.`}
          aria-describedby={`${uid}-help`}
          className={[
            "block h-full w-full cursor-crosshair focus-visible:outline-offset-[-4px]",
            // Below lg a vertical swipe scrolls the page until the map is zoomed in.
            view.k > 1.01 ? "touch-none" : "touch-pan-y lg:touch-none",
          ].join(" ")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
          onKeyDown={onKey}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        <p id={`${uid}-help`} className="sr-only">
          Arrow keys step through the picks, Enter opens the selected show, plus and minus zoom, 0 resets.
        </p>
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>
        {tip}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={fit}
            className="h-8 rounded-full border-[2.5px] border-ink bg-paper px-3 text-[0.8rem] font-bold whitespace-nowrap transition-colors hover:bg-sun-tint"
          >
            Zoom to picks
          </button>
          <RoundButton label="Zoom in" onClick={() => zoomBy(1.6)}>
            +
          </RoundButton>
          <RoundButton label="Zoom out" onClick={() => zoomBy(1 / 1.6)}>
            −
          </RoundButton>
          <RoundButton label="Reset the view" onClick={() => animateTo(ID)}>
            <Icon name="reset" size={15} />
          </RoundButton>
        </div>
        <p className="pointer-events-none absolute bottom-2 left-2.5 hidden rounded-full bg-paper/85 px-2 text-[0.74rem] text-ink-soft sm:block">
          Drag to pan · scroll or pinch to zoom · click a dot for details
          {view.k > 1.01 && <span className="num"> · {view.k.toFixed(1)}×</span>}
        </p>
      </div>
      <ul aria-label="Map key" className="m-0 list-none [&>li]:mt-0 flex flex-wrap items-center gap-x-3 gap-y-1 border-t-[2.5px] border-ink bg-board px-3 py-2 text-[0.74rem] leading-tight">
        <li className="flex items-center gap-1.5 font-bold">
          <svg width="16" height="16" aria-hidden="true">
            <circle cx="8" cy="8" r="6" fill="none" stroke={ink.ink} strokeWidth="2.5" />
            <circle cx="8" cy="8" r="1.8" fill={ink.ink} />
          </svg>
          Your list
        </li>
        <li className="flex items-center gap-1.5 font-bold">
          <svg width="18" height="18" aria-hidden="true">
            <circle cx="9" cy="9" r="7.5" fill={ink.sun} stroke={ink.ink} strokeWidth="1.8" />
            <text x="9" y="9.5" textAnchor="middle" dominantBaseline="middle" fontSize="9" fontWeight="700" fill={ink.ink}>
              1
            </text>
          </svg>
          {MODEL_NAME[model]} pick
        </li>
        {[...GROUPS, OTHER].map((g) => (
          <li key={g.name} className="flex items-center gap-1">
            <span aria-hidden="true" className="inline-block size-2.5 rounded-full" style={{ background: g.color }} />
            {g.name}
          </li>
        ))}
      </ul>
    </div>
  );
}
