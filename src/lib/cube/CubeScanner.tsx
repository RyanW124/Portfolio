"use client";
/**
 * Scan a real cube with the camera, one face at a time. A square guide with an N x N grid sits
 * over the video; each cell's colour is read live from the middle of the cell (a trimmed mean, so
 * glare and the black gaps between stickers do not count) and shown as a dot, so the visitor can
 * line the cube up. After six captures the samples go back to the editor for classification.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { KitButton } from "@/components/demo/controls";
import { Icon } from "@/components/Icon";
import { FACE_COLOURS } from "./CubeView";
import { SCAN_STEPS, type RGB } from "./scan";

type Props = {
  N: number;
  /** One sample per sticker cell of each scanned face, row-major as seen: samples[face][row * N + col]. */
  onDone: (samples: Record<number, RGB[]>) => void;
  onCancel: () => void;
};

/** Side of the guide square as a share of the video area's shorter side. */
const GUIDE = 0.64;

export function CubeScanner({ N, onDone, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0);
  const [captured, setCaptured] = useState<Record<number, RGB[]>>({});
  const [live, setLive] = useState<RGB[] | null>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });

  // Camera: the rear camera when there is one.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot open the camera here (it needs HTTPS and camera support).");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = s;
        v.play().then(() => setReady(true), () => setReady(true));
      })
      .catch((e: Error) => setError(e.name === "NotAllowedError" ? "Camera access was declined. Allow it in the browser to scan, or paint the colours by hand." : `The camera could not start (${e.message}).`));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setArea({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const side = GUIDE * Math.min(area.w, area.h);
  const guide = { x: (area.w - side) / 2, y: (area.h - side) / 2, side };

  /** Reads the N x N cells under the guide from the current video frame. */
  const sample = useCallback((): RGB[] | null => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !area.w) return null;
    const vw = v.videoWidth, vh = v.videoHeight;
    // The video is drawn with object-fit: cover; map the guide from screen to video pixels.
    const scale = Math.max(area.w / vw, area.h / vh);
    const ox = (area.w - vw * scale) / 2, oy = (area.h - vh * scale) / 2;
    const gx = (guide.x - ox) / scale, gy = (guide.y - oy) / scale, gs = guide.side / scale;
    const canvas = (canvasRef.current ??= document.createElement("canvas"));
    const px = Math.max(1, Math.round(gs));
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(v, gx, gy, gs, gs, 0, 0, px, px);
    const cell = px / N;
    const out: RGB[] = [];
    for (let r = 0; r < N; r++)
      for (let c = 0; c < N; c++) {
        // The middle half of the cell, away from the gaps between stickers.
        const x0 = Math.round((c + 0.25) * cell), y0 = Math.round((r + 0.25) * cell);
        const w = Math.max(1, Math.round(cell * 0.5));
        const data = ctx.getImageData(x0, y0, w, w).data;
        const pix: RGB[] = [];
        for (let k = 0; k < data.length; k += 4) pix.push([data[k], data[k + 1], data[k + 2]]);
        // Trimmed mean by brightness: drop the darkest 20% (shadows, gaps) and the brightest 20% (glare).
        pix.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
        const keep = pix.slice(Math.floor(pix.length * 0.2), Math.max(Math.floor(pix.length * 0.2) + 1, Math.ceil(pix.length * 0.8)));
        out.push([0, 1, 2].map((k) => keep.reduce((t, p) => t + p[k], 0) / keep.length) as RGB);
      }
    return out;
  }, [N, area.w, area.h, guide.x, guide.y, guide.side]);

  // Live read-out, a few times a second.
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => setLive(sample()), 200);
    return () => clearInterval(id);
  }, [ready, sample]);

  const capture = () => {
    const s = sample();
    if (!s) return;
    const face = SCAN_STEPS[step].face;
    const next = { ...captured, [face]: s };
    setCaptured(next);
    const missing = SCAN_STEPS.findIndex((st) => !next[st.face]);
    if (missing < 0) onDone(next);
    else setStep(missing);
  };

  const current = SCAN_STEPS[step];
  const css = (rgb: RGB) => `rgb(${rgb.map((v) => Math.round(v)).join(",")})`;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink text-paper" role="dialog" aria-modal="true" aria-label="Scan your cube with the camera">
      <div className="flex items-start justify-between gap-3 p-4">
        <div>
          <p className="text-[0.8rem] font-bold tracking-wide text-paper/70 uppercase">
            Face {step + 1} of 6 · {current.name}
          </p>
          <p className="mt-1 max-w-[34rem] text-[1rem] leading-snug font-bold">
            {N % 2 === 1 && (
              <span className="mr-2 inline-block size-4 rounded-full border-[2px] border-paper align-[-2px]" style={{ background: FACE_COLOURS[current.face] }} />
            )}
            {N % 2 === 1 ? current.hold3 : current.hold2}
          </p>
          <p className="mt-1 text-[0.82rem] text-paper/70">Fill the square with the face. Hold steady, then capture.</p>
        </div>
        <button type="button" onClick={onCancel} aria-label="Close the camera" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border-[2.5px] border-paper">
          <span aria-hidden="true" className="text-[1.3rem] leading-none">×</span>
        </button>
      </div>

      <div ref={areaRef} className="relative min-h-0 flex-1 overflow-hidden bg-black">
        <video ref={videoRef} playsInline muted className="absolute inset-0 size-full object-cover" />
        {error ? (
          <div className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-[6px] border-[2.5px] border-paper bg-ink p-4 text-center text-[0.95rem] leading-snug">{error}</div>
        ) : (
          <div
            className="pointer-events-none absolute grid rounded-[10px] border-[3px] border-paper shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            style={{ left: guide.x, top: guide.y, width: guide.side, height: guide.side, gridTemplateColumns: `repeat(${N}, 1fr)`, gridTemplateRows: `repeat(${N}, 1fr)` }}
          >
            {Array.from({ length: N * N }, (_, i) => (
              <div key={i} className="flex items-center justify-center border border-paper/50">
                <span className="size-[22%] rounded-full border-[2px] border-paper" style={{ background: live?.[i] ? css(live[i]) : "transparent" }} />
              </div>
            ))}
          </div>
        )}
        {!ready && !error && <p className="absolute inset-x-0 top-1/2 text-center text-[0.95rem]">Starting the camera…</p>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex gap-2" role="list" aria-label="Scanned faces; select one to scan it again">
          {SCAN_STEPS.map((st, k) => {
            const got = captured[st.face];
            return (
              <button
                key={st.face}
                role="listitem"
                type="button"
                onClick={() => setStep(k)}
                aria-label={`${st.name}${got ? ", scanned" : ""}${k === step ? ", scanning now" : ""}`}
                className={["grid size-10 gap-px rounded-[5px] border-[2px] p-px", k === step ? "border-sun" : "border-paper/40"].join(" ")}
                style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }}
              >
                {got
                  ? got.map((rgb, i) => <span key={i} className="rounded-[1px]" style={{ background: css(rgb) }} />)
                  : <span className="col-span-full self-center text-[0.65rem] font-bold text-paper/70">{st.name.slice(0, 1)}</span>}
              </button>
            );
          })}
        </div>
        <div className="text-ink">
          <KitButton variant="go" icon="check" onClick={capture} disabled={!ready || !!error}>
            Capture {current.name.toLowerCase()}
          </KitButton>
        </div>
      </div>
    </div>
  );
}

/** Puts the per-face samples into the model's sticker order using the editor's net layout. */
export function samplesToStickers(
  samples: Record<number, RGB[]>,
  layout: { face: number; row: number; col: number }[],
  N: number,
): RGB[] {
  return layout.map(({ face, row, col }) => samples[face][row * N + col]);
}
