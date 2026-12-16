"use client";

/** Small linked loss-vs-step chart. Several series share one log-scaled y axis. */
export function LossChart({
  series,
  label = "Loss",
  height = 120,
  maxSteps,
  legend = true,
}: {
  series: { name: string; values: number[]; color: string; dash?: boolean }[];
  label?: string;
  height?: number;
  maxSteps?: number;
  legend?: boolean;
}) {
  const W = 248, H = height, padL = 4, padB = 18, padT = 6;
  const all = series.flatMap((s) => s.values).filter((v) => v > 0 && Number.isFinite(v));
  const n = maxSteps ?? Math.max(2, ...series.map((s) => s.values.length));
  const hi = all.length ? Math.log10(Math.max(...all)) : 0;
  const lo = all.length ? Math.min(Math.log10(Math.min(...all)), hi - 1) : -1;
  const x = (i: number) => padL + (i / Math.max(n - 1, 1)) * (W - padL - 4);
  const y = (v: number) => padT + ((hi - Math.log10(Math.max(v, 1e-12))) / (hi - lo || 1)) * (H - padT - padB);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[0.82rem]">
        <span className="font-bold">{label}</span>
        <span className="text-ink-soft">log scale</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`${label} over training steps`}>
        <line x1={padL} x2={W - 4} y1={H - padB} y2={H - padB} stroke="#1b2440" strokeWidth={2} />
        {series.map((s) =>
          s.values.length > 1 ? (
            <polyline
              key={s.name}
              fill="none"
              stroke={s.color}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeDasharray={s.dash ? "5 4" : undefined}
              points={s.values
                .map((v, i) => (Number.isFinite(v) ? `${x(i).toFixed(1)},${y(v).toFixed(1)}` : ""))
                .filter(Boolean)
                .join(" ")}
            />
          ) : null,
        )}
        <text x={padL} y={H - 3} fontSize={11} fill="#4a5372">0</text>
        <text x={W - 4} y={H - 3} fontSize={11} fill="#4a5372" textAnchor="end">{n - 1} steps</text>
      </svg>
      {legend && series.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[0.8rem]">
          {series.map((s) => (
            <li key={s.name} className="flex items-center gap-1.5">
              <svg width="18" height="6" aria-hidden="true">
                <line x1="0" x2="18" y1="3" y2="3" stroke={s.color} strokeWidth="3" strokeDasharray={s.dash ? "4 3" : undefined} />
              </svg>
              {s.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
