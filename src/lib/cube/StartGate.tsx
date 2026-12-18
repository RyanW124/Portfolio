"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { FACE_COLOURS } from "./CubeView";

/**
 * A still, isometric 3x3 cube with a fixed scramble, drawn behind the start screen on phones (the
 * 3D view only exists once the solver starts). Pure SVG: no WebGL, no download.
 */
export function CubePreview({ className = "" }: { className?: string }) {
  const s = 62; // edge length in viewBox units
  const C = [100, 108]; // centre: the cube's nearest corner
  const X = [0.866 * s, 0.5 * s]; // right-down edge
  const Y = [-0.866 * s, 0.5 * s]; // left-down edge
  const D = [0, s]; // down
  const T = [C[0], C[1] - s]; // top corner
  const at = (o: number[], a: number, u: number[], b: number, v: number[]) => [o[0] + a * u[0] + b * v[0], o[1] + a * u[1] + b * v[1]];
  const L = at(T, 1, Y, 0, X);
  // Three visible faces: origin and the two edges that span them.
  const faces: { o: number[]; u: number[]; v: number[] }[] = [
    { o: T, u: X, v: Y }, // top
    { o: L, u: X, v: D }, // left (front)
    { o: C, u: [-Y[0], -Y[1]], v: D }, // right
  ];
  // A fixed scramble: indices into FACE_COLOURS (red, orange, white, yellow, green, blue).
  const colours = [
    [2, 2, 5, 2, 3, 2, 0, 2, 2],
    [4, 4, 1, 4, 4, 2, 4, 3, 4],
    [0, 5, 0, 0, 0, 0, 1, 0, 3],
  ];
  const g = 0.035;
  const hex = [T, at(T, 1, X, 0, Y), at(T, 1, X, 1, D), at(C, 1, D, 0, X), at(L, 1, D, 0, X), L];
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
      <polygon points={hex.map((p) => p.join(",")).join(" ")} fill="#1b2440" stroke="#1b2440" strokeWidth={6} strokeLinejoin="round" />
      {faces.map((f, fi) =>
        Array.from({ length: 9 }, (_, k) => {
          const i = k % 3, j = Math.floor(k / 3);
          const a0 = i / 3 + g, a1 = (i + 1) / 3 - g, b0 = j / 3 + g, b1 = (j + 1) / 3 - g;
          const pts = [at(f.o, a0, f.u, b0, f.v), at(f.o, a1, f.u, b0, f.v), at(f.o, a1, f.u, b1, f.v), at(f.o, a0, f.u, b1, f.v)];
          return (
            <polygon
              key={`${fi}-${k}`}
              points={pts.map((p) => p.join(",")).join(" ")}
              fill={FACE_COLOURS[colours[fi][k]]}
              stroke={FACE_COLOURS[colours[fi][k]]}
              strokeWidth={2.2}
              strokeLinejoin="round"
            />
          );
        }),
      )}
    </svg>
  );
}

export type GateState = "gated" | "starting";

/**
 * The phone start screen over the cube solver: the demo stays blurred behind it until the reader
 * chooses to start (so nothing downloads or touches the GPU on a phone that only scrolls past),
 * then shows the download as a progress bar and fades away once the solver is ready.
 */
export function StartGate({
  state,
  progress,
  visible,
  compact,
  onStart,
}: {
  state: GateState;
  progress: { loaded: number; total: number } | null;
  visible: boolean;
  compact?: boolean;
  onStart: () => void;
}) {
  // Stay mounted through the fade-out.
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) setMounted(true);
    else {
      const t = setTimeout(() => setMounted(false), 450);
      return () => clearTimeout(t);
    }
  }, [visible]);
  if (!mounted) return null;

  const pct = progress && progress.total ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : 0;
  const downloading = state === "starting" && !!progress && progress.loaded < progress.total;
  const label = state === "gated" ? "" : downloading ? `Downloading the network… ${pct}%` : progress ? "Starting the network…" : "Getting ready…";

  return (
    <div
      className={`absolute inset-0 z-30 grid place-items-center bg-paper/35 p-4 backdrop-blur-[7px] transition-opacity duration-[450ms] motion-reduce:transition-none ${visible ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <div className="w-full max-w-[330px] rounded-[16px] border-[3px] border-ink bg-paper p-5 text-center shadow-[5px_5px_0_var(--color-ink)]">
        {state === "gated" ? (
          <>
            <p className="font-display text-[1.3rem] leading-tight font-extrabold">Watch a transformer solve a Rubik&rsquo;s cube</p>
            {!compact && (
              <p className="mt-2 text-[0.95rem] leading-snug text-ink-soft">The model runs right here on your phone. Starting it downloads about 12&nbsp;MB.</p>
            )}
            {compact && <p className="mt-2 text-[0.9rem] leading-snug text-ink-soft">Runs on your phone. About 12&nbsp;MB.</p>}
            <button
              type="button"
              onClick={onStart}
              className="mt-4 inline-flex h-12 items-center gap-2 rounded-full border-[2.5px] border-ink bg-tomato px-6 text-[1.05rem] font-bold text-ink transition-[background-color,transform] duration-150 ease-out hover:bg-[#ff7363] active:translate-y-px"
            >
              <Icon name="play" size={18} />
              Start the solver
            </button>
          </>
        ) : (
          <>
            <p className="font-display text-[1.2rem] leading-tight font-extrabold">Getting the solver ready</p>
            <div
              role="progressbar"
              aria-label="Loading the cube solver"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={downloading ? pct : undefined}
              aria-valuetext={label}
              className="mt-4 h-5 overflow-hidden rounded-full border-[2.5px] border-ink bg-board"
            >
              <div
                className={`h-full border-r-[2.5px] border-ink bg-tomato transition-[width] duration-200 ease-out ${downloading ? "" : "cube-gate-busy"}`}
                style={{ width: downloading ? `${Math.max(4, pct)}%` : "100%" }}
              />
            </div>
            <p className="mt-2 text-[0.92rem] font-bold tabular-nums text-ink-soft" aria-live="polite">{label}</p>
          </>
        )}
      </div>
    </div>
  );
}

const STARTED_KEY = "cube-solver-started";

/** A phone or tablet: the same test the solver uses to pick its CPU path. */
export function isPhoneLike(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios || /Android|Mobi/i.test(ua) || matchMedia("(pointer: coarse) and (hover: none)").matches;
}

/** Whether the reader already started the solver in this tab (then later pages start it themselves). */
export const startedThisSession = () => {
  try {
    return sessionStorage.getItem(STARTED_KEY) === "1";
  } catch {
    return false;
  }
};

export const rememberStarted = () => {
  try {
    sessionStorage.setItem(STARTED_KEY, "1");
  } catch {
    /* private mode: start each time */
  }
};
