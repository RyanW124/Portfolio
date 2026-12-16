"use client";
/**
 * Enter a real cube by hand: a flat net of the six faces, a palette, and a live check that the
 * colours make a cube that can be solved. Tap or drag across stickers to paint them.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { KitButton } from "@/components/demo/controls";
import { Icon } from "@/components/Icon";
import { FACE_COLOURS, FACE_NAMES } from "./CubeView";
import type { Cube } from "./sim";
import { CubeScanner, samplesToStickers } from "./CubeScanner";
import { classify, type RGB } from "./scan";
import { FACE_LETTERS, NET_CELL, netLayout, repairSwap, validate } from "./state";

/** A sticker that has not been painted yet. */
export const UNSET = 6;

type Props = {
  cube: Cube;
  /** The colours to start from (the cube on screen). */
  initial: Uint8Array;
  onUse: (state: Uint8Array) => void;
  onCancel: () => void;
};

/** Face letters' long names, for screen readers. */
const FACE_LONG = ["right", "left", "up", "down", "front", "back"];

export function CubeEditor({ cube, initial, onUse, onCancel }: Props) {
  const N = cube.N;
  const per = N * N;
  const layout = useMemo(() => netLayout(cube), [cube]);
  const [draft, setDraft] = useState(() => Uint8Array.from(initial));
  const [brush, setBrush] = useState(2); // white
  const painting = useRef(false);
  const [scanning, setScanning] = useState(false);
  const [canScan, setCanScan] = useState(false);
  useEffect(() => setCanScan(!!navigator.mediaDevices?.getUserMedia), []);
  /** Stickers the last scan was least sure about (outlined until repainted), and a note on it. */
  const [uncertain, setUncertain] = useState<Set<number>>(new Set());
  const [scanNote, setScanNote] = useState("");

  // Phones: the demo's plot is too short for tappable stickers, so the editor takes the screen.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(max-width: 639px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  // Fit the 4 x 3 net into the space available.
  const hostRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone]);
  const netW = Math.max(0, Math.min(box.w, (box.h * 4) / 3));

  const counts = useMemo(() => {
    const c = Array(7).fill(0);
    for (const x of draft) c[x]++;
    return c;
  }, [draft]);
  const unset = counts[UNSET];
  const check = useMemo(() => (unset ? null : validate(cube, draft)), [cube, draft, unset]);
  const flagged = new Set(check && !check.ok ? check.stickers : []);

  const paint = (i: number) => {
    if (uncertain.has(i)) setUncertain((u) => new Set([...u].filter((x) => x !== i)));
    setDraft((d) => {
      if (d[i] === brush) return d;
      const next = Uint8Array.from(d);
      next[i] = brush;
      return next;
    });
  };

  // A 3x3's centres say which way the cube is held; keep them when starting over.
  const blank = () => {
    const next = new Uint8Array(cube.nStickers).fill(UNSET);
    if (N % 2 === 1) for (let f = 0; f < 6; f++) next[f * per + (per - 1) / 2] = cube.solved[f * per + (per - 1) / 2];
    setDraft(next);
  };

  /** Classifies a finished scan, repairs a single misread pair if that makes a valid cube. */
  const onScanned = (samples: Record<number, RGB[]>) => {
    setScanning(false);
    const stickers = samplesToStickers(samples, layout, N);
    const centres = N % 2 === 1 ? [0, 1, 2, 3, 4, 5].map((f) => f * per + (per - 1) / 2) : [];
    const { colours, margin } = classify(stickers, N, centres);
    let state = colours;
    const outline = new Set<number>();
    let note = "Scanned. Check the colours against your cube and tap any sticker to fix it.";
    if (!validate(cube, colours).ok) {
      const fixed = repairSwap(cube, colours, margin);
      if (fixed) {
        state = fixed.state;
        fixed.swapped.forEach((i) => outline.add(i));
        note = "Scanned. Two stickers were read ambiguously and corrected so the cube is valid: check the outlined ones.";
      } else note = "Scanned, but some stickers were misread. Fix the outlined ones and any that differ from your cube.";
    }
    // Also outline the least certain reads (a margin under 8 is a near tie in colour space).
    Array.from(margin, (m, i) => ({ m, i }))
      .filter((e) => e.m < 8)
      .sort((a, b) => a.m - b.m)
      .slice(0, 4)
      .forEach((e) => outline.add(e.i));
    setDraft(Uint8Array.from(state));
    setUncertain(outline);
    setScanNote(note);
  };

  useEffect(() => {
    const stop = () => (painting.current = false);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  const message = unset
    ? `${unset} sticker${unset === 1 ? "" : "s"} left to fill in.`
    : check?.ok
      ? scanNote && uncertain.size
        ? scanNote
        : "These colours make a real cube. Use it, then press Solve."
      : check?.message;

  const small =
    "inline-flex h-8 items-center rounded-full border-[2px] border-ink bg-paper px-3 text-[0.78rem] font-bold whitespace-nowrap transition-colors hover:bg-sun-tint";

  const title = (
    <div className="flex min-w-0 flex-col">
      <p className="text-[0.9rem] font-bold">Your cube</p>
      <p className="text-[0.74rem] leading-snug text-ink-soft">
        {N === 3 ? "White up, green facing you. " : "Hold it one way throughout. "}
        Up and down are drawn with their front edge next to F.
      </p>
    </div>
  );

  const palette = (cols: number, style?: React.CSSProperties) => (
    <div className="grid min-w-0 content-center gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, ...style }} role="radiogroup" aria-label="Paint colour">
      {FACE_COLOURS.map((hex, col) => (
        <button
          key={hex}
          type="button"
          role="radio"
          aria-checked={brush === col}
          aria-label={`${FACE_NAMES[col]}: ${counts[col]} of ${per}`}
          onClick={() => setBrush(col)}
          className={[
            "flex min-w-0 items-center justify-center gap-1 rounded-full border-[2px] py-0.5 text-[0.72rem] font-bold transition-colors",
            phone ? "flex-col rounded-[8px] py-1" : "",
            brush === col ? "border-ink bg-sun-tint" : "border-transparent hover:border-ink-faint",
          ].join(" ")}
        >
          <span className="size-6 shrink-0 rounded-full border-[2px] border-ink" style={{ background: hex }} />
          <span className={["num", counts[col] === per ? "text-ink-soft" : counts[col] > per ? "underline decoration-tomato decoration-[3px]" : ""].join(" ")}>
            {counts[col]}/{per}
          </span>
        </button>
      ))}
    </div>
  );

  const startOver = (
    <>
      {canScan && (
        <button type="button" className={small} onClick={() => setScanning(true)}>Scan cube</button>
      )}
      <button type="button" className={small} onClick={blank}>Start blank</button>
      <button type="button" className={small} onClick={() => setDraft(Uint8Array.from(cube.solved))}>Solved</button>
    </>
  );

  const status = (style?: React.CSSProperties) => (
    <p
      role="status"
      className={["flex min-w-0 items-end gap-1.5 text-[0.8rem] leading-snug", check && !check.ok ? "font-bold" : "text-ink-soft"].join(" ")}
      style={style}
    >
      {check?.ok && <span className="shrink-0"><Icon name="check" size={16} /></span>}
      <span>{message}</span>
    </p>
  );

  const faces = [0, 1, 2, 3, 4, 5].map((face) => (
    <div
      key={face}
      className="relative grid gap-[2px] rounded-[4px] border-[2px] border-ink bg-ink p-[2px]"
      style={{
        gridColumnStart: NET_CELL[face].col + 1,
        gridRowStart: NET_CELL[face].row + 1,
        gridTemplateColumns: `repeat(${N}, 1fr)`,
        gridTemplateRows: `repeat(${N}, 1fr)`,
        touchAction: "none",
      }}
      role="group"
      aria-label={`${FACE_LETTERS[face]} (${FACE_LONG[face]}) face`}
      onPointerLeave={() => (painting.current = false)}
    >
      {layout
        .map((cell, i) => ({ ...cell, i }))
        .filter((cell) => cell.face === face)
        .map(({ i, row, col }) => {
          const colour = draft[i];
          return (
            <button
              key={i}
              type="button"
              aria-label={`${FACE_LETTERS[face]} row ${row + 1} column ${col + 1}: ${colour === UNSET ? "empty" : FACE_NAMES[colour]}`}
              onPointerDown={(e) => {
                e.preventDefault();
                // Touch pointers are captured by the element they start on; release so a drag
                // paints every sticker it crosses.
                (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
                painting.current = true;
                paint(i);
              }}
              onPointerEnter={() => painting.current && paint(i)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  paint(i);
                }
              }}
              className={[
                "rounded-[3px] outline-offset-1",
                flagged.has(i) ? "z-10 outline-[3px] outline-cobalt outline-solid" : uncertain.has(i) ? "z-10 outline-[3px] outline-ink outline-dashed" : "",
              ].join(" ")}
              style={{
                gridColumnStart: col + 1,
                gridRowStart: row + 1,
                background: colour === UNSET ? "repeating-linear-gradient(45deg, #e9e5d8 0 4px, #d6d1c1 4px 8px)" : FACE_COLOURS[colour],
              }}
            />
          );
        })}
      <span className="pointer-events-none absolute -top-2 -left-2 inline-flex size-5 items-center justify-center rounded-full border-[2px] border-ink bg-paper text-[0.66rem] font-bold">
        {FACE_LETTERS[face]}
      </span>
    </div>
  ));

  const actions = (
    <>
      <KitButton onClick={onCancel}>Cancel</KitButton>
      <KitButton variant="go" icon="check" onClick={() => onUse(draft)} disabled={!check?.ok}>
        Use this cube
      </KitButton>
    </>
  );

  const net = (corners: boolean) => (
    <div ref={hostRef} className="relative min-h-0 flex-1">
      <div
        className="absolute top-1/2 left-1/2 grid -translate-x-1/2 -translate-y-1/2 grid-cols-4 grid-rows-3 gap-1.5"
        style={{ width: netW, height: (netW * 3) / 4 }}
      >
        {corners && <div className="overflow-hidden pr-1" style={{ gridColumnStart: 1, gridRowStart: 1 }}>{title}</div>}
        {corners && palette(3, { gridColumn: "3 / span 2", gridRowStart: 1 })}
        {faces}
        {corners && (
          <div className="flex min-w-0 flex-col items-start justify-end gap-1" style={{ gridColumnStart: 1, gridRowStart: 3 }}>
            {startOver}
          </div>
        )}
        {corners && status({ gridColumn: "3 / span 2", gridRowStart: 3, alignSelf: "end" })}
      </div>
    </div>
  );

  const scanner = scanning ? createPortal(<CubeScanner N={N} onDone={onScanned} onCancel={() => setScanning(false)} />, document.body) : null;

  if (phone)
    return (
      <div className="fixed inset-0 z-50 flex flex-col gap-3 overflow-hidden bg-paper p-4" role="dialog" aria-modal="true" aria-label="Enter your cube">
        {title}
        {palette(6)}
        {net(false)}
        {status()}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">{startOver}</div>
          <div className="flex gap-1.5">{actions}</div>
        </div>
        {scanner}
      </div>
    );

  return (
    <div className="absolute inset-0 z-10 flex flex-col gap-2 bg-paper p-2 sm:p-3">
      {/* The cross-shaped net fills a 4 x 3 grid; its empty corners hold the title, the palette,
          the start-over buttons and the live check. */}
      {net(true)}
      <div className="flex justify-end gap-1.5">{actions}</div>
      {scanner}
    </div>
  );
}
