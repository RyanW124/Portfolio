"use client";
/**
 * RegMem's MemConflict results at a 2,000-token cap, from the course report (Table 1 and
 * sections 5.3–5.4): accuracy with 95% intervals from resampling users, how often the fact a
 * conditional question needs was still in memory, and what happened to RegMem's 1,579 updates.
 */
import { useState } from "react";
import type { DemoProps } from "../registry";
import { Frame } from "./Frame";
import { Segmented } from "@/components/demo/controls";

type View = "accuracy" | "kept" | "updates";
type QType = "static" | "conditional" | "dynamic" | "overall";

type Arm = { key: string; name: string; note?: string; reference?: boolean; acc: Record<QType, [number, number, number]> };

/** Accuracy in percent: [mean, low, high]. */
const ARMS: Arm[] = [
  {
    key: "a",
    name: "Append-only",
    note: "earlier run, separate extraction: reference only",
    reference: true,
    acc: { static: [14.3, 11.8, 17.1], conditional: [16.7, 12.3, 21.2], dynamic: [30.8, 29.6, 32.1], overall: [27.5, 26.1, 29.1] },
  },
  {
    key: "a+",
    name: "Append-only + condition facts",
    acc: { static: [14.0, 11.8, 16.5], conditional: [23.0, 19.0, 27.0], dynamic: [31.1, 29.8, 32.5], overall: [28.5, 27.3, 29.7] },
  },
  {
    key: "b",
    name: "Unverified consolidation",
    acc: { static: [13.6, 10.8, 16.4], conditional: [15.8, 12.5, 19.2], dynamic: [30.6, 29.6, 31.6], overall: [27.2, 26.3, 28.2] },
  },
  {
    key: "c",
    name: "RegMem",
    acc: { static: [18.1, 14.3, 21.9], conditional: [33.1, 28.7, 37.9], dynamic: [27.0, 24.9, 29.0], overall: [26.8, 25.1, 28.7] },
  },
  {
    key: "d",
    name: "Transition-local check",
    acc: { static: [8.3, 6.7, 10.1], conditional: [8.1, 5.0, 11.6], dynamic: [5.1, 3.4, 7.0], overall: [5.8, 4.3, 7.5] },
  },
];

/** RegMem minus append-only + condition facts, in points: [mean, low, high]. */
const DIFF: Record<QType, [number, number, number]> = {
  static: [4.0, 0.7, 7.4],
  conditional: [10.1, 5.7, 14.3],
  dynamic: [-4.2, -6.1, -2.4],
  overall: [-1.7, -3.1, -0.4],
};

const Q_COUNT: Record<QType, number> = { static: 360, conditional: 444, dynamic: 2946, overall: 3750 };

const MAX = 40;
const pct = (v: number) => `${(v / MAX) * 100}%`;

function Accuracy({ q }: { q: QType }) {
  const [d, lo, hi] = DIFF[q];
  const sign = (v: number) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1));
  return (
    <div className="flex h-full flex-col gap-3">
      <p className="text-[0.86rem] text-ink-soft">
        Accuracy on {Q_COUNT[q].toLocaleString("en-US")} {q === "overall" ? "" : `${q} `}questions, 30 users. Dots are means, bars are 95% intervals.
      </p>
      <div className="relative grid gap-2.5">
        {/* gridlines */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 left-[clamp(9rem,38%,15rem)]">
          {[0, 10, 20, 30, 40].map((t) => (
            <span key={t} className="absolute inset-y-0 border-l-[1.5px] border-ink-faint" style={{ left: pct(t) }} />
          ))}
        </div>
        {ARMS.map((a) => {
          const [m, l, h] = a.acc[q];
          const me = a.key === "c";
          return (
            <div key={a.key} className="relative grid grid-cols-[clamp(9rem,38%,15rem)_1fr] items-center">
              <span className={`pr-3 text-[0.86rem] leading-tight ${me ? "font-bold" : ""} ${a.reference ? "text-ink-soft" : ""}`}>
                {a.name}
                {a.reference && <span className="block text-[0.72rem]">{a.note}</span>}
              </span>
              <span className="relative h-7" role="img" aria-label={`${a.name}: ${m.toFixed(1)} percent, interval ${l.toFixed(1)} to ${h.toFixed(1)}`}>
                <span className="absolute top-1/2 h-[3px] -translate-y-1/2 bg-ink" style={{ left: pct(l), width: pct(h - l) }} />
                <span
                  className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-ink ${me ? "bg-bubble" : a.reference ? "bg-paper" : "bg-ink-faint"}`}
                  style={{ left: pct(m) }}
                />
                {/* Near the right edge the label sits left of the interval so it never overflows. */}
                <span
                  className={`num absolute top-1/2 -translate-y-1/2 text-[0.78rem] font-bold ${h > 30 ? "pr-2.5" : "pl-2.5"}`}
                  style={h > 30 ? { right: `calc(100% - ${pct(l)})` } : { left: pct(h) }}
                >
                  {m.toFixed(1)}
                </span>
              </span>
            </div>
          );
        })}
        <div aria-hidden="true" className="grid grid-cols-[clamp(9rem,38%,15rem)_1fr]">
          <span />
          <span className="num relative h-4 text-[0.72rem] text-ink-soft">
            {[0, 10, 20, 30, 40].map((t) => (
              <span key={t} className="absolute -translate-x-1/2" style={{ left: pct(t) }}>
                {t}%
              </span>
            ))}
          </span>
        </div>
      </div>
      <p className={`mt-auto rounded-[5px] border-[2.5px] border-ink px-3 py-2 text-[0.9rem] ${d > 0 ? "bg-mint-tint" : "bg-tomato-tint"}`}>
        <span className="font-bold">RegMem vs append-only + condition facts: {sign(d)} points</span>{" "}
        <span className="num">[{sign(lo)}, {sign(hi)}]</span>.{" "}
        {q === "conditional" && "Both start from the same condition facts, so the gain comes from the tests keeping them in memory."}
        {q === "static" && "Long-lived facts such as family and health are protected the same way."}
        {q === "dynamic" && "Rejected updates never reach memory, and dynamic questions ask about exactly those changes."}
        {q === "overall" && "Dynamic questions are 79% of the benchmark, so the dynamic loss outweighs the gains."}
      </p>
    </div>
  );
}

const KEPT = [
  { name: "Append-only", v: 6 },
  { name: "Append-only + condition facts", v: 11 },
  { name: "Unverified consolidation", v: 8 },
  { name: "RegMem", v: 20, me: true },
];

function Kept() {
  return (
    <div className="flex h-full flex-col gap-3">
      <p className="text-[0.86rem] text-ink-soft">
        When a conditional question was asked, was the fact it needs still in memory? Share of the 444 conditional questions.
      </p>
      <div className="grid gap-2.5">
        {KEPT.map((k) => (
          <div key={k.name} className="grid grid-cols-[clamp(9rem,38%,15rem)_1fr] items-center">
            <span className={`pr-3 text-[0.86rem] leading-tight ${k.me ? "font-bold" : ""}`}>{k.name}</span>
            <span className="flex items-center gap-2" role="img" aria-label={`${k.name}: ${k.v} percent`}>
              <span
                className={`h-7 rounded-r-[5px] border-[2.5px] border-ink ${k.me ? "bg-bubble" : "bg-ink-faint"}`}
                style={{ width: `${(k.v / 25) * 100}%` }}
              />
              <span className="num text-[0.86rem] font-bold">{k.v}%</span>
            </span>
          </div>
        ))}
      </div>
      <div className="mt-auto grid gap-2 @[30rem]:grid-cols-2">
        <p className="rounded-[5px] border-[2.5px] border-ink bg-mint-tint px-3 py-2 text-[0.88rem]">
          <span className="num block text-[1.3rem] font-extrabold">0.85–0.96</span>
          accuracy when the fact was in memory, for all four methods shown
        </p>
        <p className="rounded-[5px] border-[2.5px] border-ink bg-tomato-tint px-3 py-2 text-[0.88rem]">
          <span className="num block text-[1.3rem] font-extrabold">0.10–0.19</span>
          accuracy when it was missing
        </p>
      </div>
      <p className="text-[0.86rem]">So the gain comes from keeping the fact, not from answering better.</p>
    </div>
  );
}

const OUTCOMES = [
  { name: "Passed first try", n: 221, cls: "bg-mint" },
  { name: "Rescued by repair", n: 161, cls: "bg-mint-tint" },
  { name: "Saved by new-facts-only fallback", n: 819, cls: "bg-sun" },
  { name: "Rejected", n: 378, cls: "bg-tomato" },
];
const TOTAL = 1579;

function Updates() {
  return (
    <div className="flex h-full flex-col gap-3">
      <p className="text-[0.86rem] text-ink-soft">What happened to RegMem’s {TOTAL.toLocaleString("en-US")} memory updates.</p>
      <div className="flex h-12 overflow-hidden rounded-[6px] border-[2.5px] border-ink" role="img" aria-label={OUTCOMES.map((o) => `${o.name}: ${o.n}`).join(", ")}>
        {OUTCOMES.map((o, k) => (
          <span
            key={o.name}
            className={`${o.cls} num grid place-items-center text-[0.8rem] font-bold ${k > 0 ? "border-l-[2.5px] border-ink" : ""}`}
            style={{ width: `${(o.n / TOTAL) * 100}%` }}
          >
            {Math.round((o.n / TOTAL) * 100)}%
          </span>
        ))}
      </div>
      <ul className="grid gap-1.5 text-[0.86rem] @[30rem]:grid-cols-2">
        {OUTCOMES.map((o) => (
          <li key={o.name} className="flex items-center gap-2">
            <span aria-hidden="true" className={`size-3.5 shrink-0 rounded-[3px] border-[2px] border-ink ${o.cls}`} />
            {o.name}: <span className="num font-bold">{o.n}</span>
          </li>
        ))}
      </ul>
      <p className="mt-auto rounded-[5px] border-[2.5px] border-ink bg-board px-3 py-2 text-[0.88rem] leading-snug">
        <span className="font-bold">Every one of the 378 rejections</span> was blocked by a test that had lost its link to a memory item.
        Unlinked, it protects nothing, the fact it needs gets evicted, and it keeps failing: after a rejection, the same test blocked
        the next session 75% of the time. We read this mainly as a fixable bug in how tests are relinked, not a basic cost of testing.
      </p>
    </div>
  );
}

export default function ResultsDemo({ compact }: DemoProps) {
  const [view, setView] = useState<View>("accuracy");
  const [q, setQ] = useState<QType>("conditional");

  const plot = (
    <div className="@container p-4 sm:p-5">
      {view === "accuracy" && <Accuracy q={q} />}
      {view === "kept" && <Kept />}
      {view === "updates" && <Updates />}
    </div>
  );

  const controls = (
    <>
      <Segmented
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: "accuracy", label: "Accuracy" },
          { value: "kept", label: "Fact kept" },
          { value: "updates", label: "Updates" },
        ]}
      />
      {view === "accuracy" && (
        <Segmented
          label="Question type"
          value={q}
          onChange={setQ}
          options={[
            { value: "static", label: "Static" },
            { value: "conditional", label: "Conditional" },
            { value: "dynamic", label: "Dynamic" },
            { value: "overall", label: "All" },
          ]}
        />
      )}
    </>
  );

  return (
    <Frame title="RegMem's MemConflict results at a 2,000-token memory cap" status={view === "accuracy" ? `Accuracy, ${q} questions` : view === "kept" ? "Share of conditional questions whose fact was still in memory" : "Outcomes of RegMem's 1,579 updates"} controls={controls}>
      {plot}
    </Frame>
  );
}
