import { ink } from "@/lib/colors";

type Series = { name: string; points: [number, number][]; color?: "ink" | "cobalt" | "tomato" | "mint" | "sun"; dashed?: boolean };

const COLOR = { ink: ink.ink, cobalt: ink.classA, tomato: ink.classB, mint: "#1f9a6a", sun: "#c98f00" };

function ticks(lo: number, hi: number, log: boolean): number[] {
  if (log) {
    // Prefer decades; fall back to 1-2-5 and then every integer multiple when the range is narrow.
    for (const mults of [[1], [1, 2, 5], [1, 2, 3, 4, 5, 6, 7, 8, 9]]) {
      const out: number[] = [];
      for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
        for (const m of mults) {
          const v = m * 10 ** e;
          if (v >= lo * 0.999 && v <= hi * 1.001) out.push(Number(v.toPrecision(6)));
        }
      }
      if (out.length >= 3) return out;
    }
    return [lo, hi];
  }
  const step = 10 ** Math.floor(Math.log10((hi - lo) / 4 || 1));
  const nice = [1, 2, 5, 10].map((m) => m * step).find((s) => (hi - lo) / s <= 6) ?? step * 10;
  const out: number[] = [];
  for (let v = Math.ceil(lo / nice) * nice; v <= hi + 1e-9; v += nice) out.push(Number(v.toPrecision(6)));
  return out;
}

/** Tick label as SVG text children; powers of ten get a real superscript. */
function Fmt({ v }: { v: number }) {
  const a = Math.abs(v);
  if (a >= 1e4 || (a < 1e-2 && v !== 0)) {
    const e = Math.floor(Math.log10(a));
    const m = Number((v / 10 ** e).toPrecision(2));
    return (
      <>
        {m === 1 ? "10" : `${m}×10`}
        <tspan dy={-6} fontSize={10}>{e}</tspan>
      </>
    );
  }
  return <>{String(Number(v.toPrecision(3)))}</>;
}

/**
 * A static line chart written entirely in MDX: no code needed for new projects.
 * <LinePlot title="..." xLabel="..." yLabel="..." logX logY series={[{ name, points: [[x, y], ...] }]} />
 */
export function LinePlot({
  title,
  xLabel,
  yLabel,
  series,
  logX,
  logY,
  caption,
}: {
  title: string;
  xLabel: string;
  yLabel: string;
  series: Series[];
  logX?: boolean;
  logY?: boolean;
  caption?: string;
}) {
  const W = 720, H = 400, L = 64, R = 150, T = 20, B = 52;
  const xs = series.flatMap((s) => s.points.map((p) => p[0]));
  const ys = series.flatMap((s) => s.points.map((p) => p[1]));
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0r, y1r] = [Math.min(...ys), Math.max(...ys)];
  const pad = logY ? 1 : 0;
  const y0 = logY ? y0r / 1.15 : y0r - (y1r - y0r) * 0.06 * (1 - pad);
  const y1 = logY ? y1r * 1.15 : y1r + (y1r - y0r) * 0.06;
  const tx = (v: number) => (logX ? Math.log10(v) : v);
  const ty = (v: number) => (logY ? Math.log10(v) : v);
  const X = (v: number) => L + ((tx(v) - tx(x0)) / (tx(x1) - tx(x0) || 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (ty(v) - ty(y0)) / (ty(y1) - ty(y0) || 1)) * (H - T - B);

  return (
    <figure className="not-prose my-10">
      <div className="ink-box overflow-x-auto bg-paper p-3 sm:p-4">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[520px]" role="img" aria-label={`${title}. ${series.map((s) => s.name).join(", ")}.`}>
          <title>{title}</title>
          {ticks(y0, y1, !!logY).map((v) => (
            <g key={`y${v}`}>
              <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={ink.faint} strokeWidth={1} />
              <text x={L - 8} y={Y(v) + 4} fontSize={13} textAnchor="end" fill={ink.soft} fontFamily="var(--font-jetbrains)"><Fmt v={v} /></text>
            </g>
          ))}
          {ticks(x0, x1, !!logX).map((v) => (
            <text key={`x${v}`} x={X(v)} y={H - B + 20} fontSize={13} textAnchor="middle" fill={ink.soft} fontFamily="var(--font-jetbrains)"><Fmt v={v} /></text>
          ))}
          <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke={ink.ink} strokeWidth={2.5} />
          <line x1={L} x2={L} y1={T} y2={H - B} stroke={ink.ink} strokeWidth={2.5} />
          <text x={(L + W - R) / 2} y={H - 8} fontSize={14} textAnchor="middle" fill={ink.ink} fontWeight={700}>{xLabel}</text>
          <text x={14} y={(T + H - B) / 2} fontSize={14} textAnchor="middle" fill={ink.ink} fontWeight={700} transform={`rotate(-90 14 ${(T + H - B) / 2})`}>{yLabel}</text>
          {series.map((s, i) => {
            const c = COLOR[s.color ?? (["cobalt", "tomato", "ink", "mint", "sun"] as const)[i % 5]];
            const last = s.points[s.points.length - 1];
            return (
              <g key={s.name}>
                <polyline fill="none" stroke={c} strokeWidth={3} strokeLinejoin="round" strokeDasharray={s.dashed ? "7 6" : undefined}
                  points={s.points.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")} />
                {!s.dashed && s.points.map(([x, y], j) => (
                  <circle key={j} cx={X(x)} cy={Y(y)} r={4.5} fill={c} stroke={ink.ink} strokeWidth={1.5} />
                ))}
                <text x={X(last[0]) + 10} y={Y(last[1]) + 5} fontSize={14} fontWeight={700} fill={c}>{s.name}</text>
              </g>
            );
          })}
        </svg>
      </div>
      {caption && <figcaption className="mt-3 max-w-[68ch] text-[0.95rem] leading-snug text-ink-soft">{caption}</figcaption>}
    </figure>
  );
}
