"use client";
/**
 * One RegMem update, as a flow: build a candidate, check it against the frozen suite, and
 * either commit it (then add deletion-checked tests) or repair, fall back, or reject.
 * Each step is a card; tapping one shows what it does. Static content, no results.
 */
import { useState } from "react";
import type { DemoProps } from "../registry";
import { StepBadge, VArrow } from "../vitucb/parts";

type Step = { id: string; title: string; short: string; long: string; tone: "build" | "gate" | "good" | "warn" | "bad" };

const BUILD: Step[] = [
  {
    id: "extract",
    title: "Extract",
    short: "New facts from the session",
    long: "The model reads only the new session and writes short facts from it, without seeing the old memory. Every compared method reuses these same cached facts.",
    tone: "build",
  },
  {
    id: "exceptions",
    title: "Find exceptions",
    short: "Conditions the facts missed",
    long: "A separate prompt looks for up to three conditions or exceptions, each with a question and answer. One is kept only if most of its words really occur in the session, and it is added if the ordinary facts can’t answer its question.",
    tone: "build",
  },
  {
    id: "propose",
    title: "Propose edits",
    short: "Merge and delete to fit the cap",
    long: "The model proposes merges and deletions of older items to remove repeats and meet the 2,000-token cap. A rule-based validator applies them, and turns a “revision” that shares no words with its target into a new fact.",
    tone: "build",
  },
];

const GATE: Step = {
  id: "gate",
  title: "Regression gate",
  short: "Rerun tests whose fact changed",
  long: "The suite is frozen before the candidate exists, so it can’t be bent to fit it. A test tied to a fact that was edited or removed is rerun: the model answers from the candidate memory and a judge compares that with the expected answer. Any failure blocks the update.",
  tone: "gate",
};

const OUTCOMES: Step[] = [
  {
    id: "commit",
    title: "Commit, then add tests",
    short: "Keep tests that catch a deletion",
    long: "After an update is committed, new tests are proposed for new or changed facts. A test joins the suite (40 at most) only if it passes on the memory and fails once its fact is deleted, so each one guards a specific fact.",
    tone: "good",
  },
  {
    id: "repair",
    title: "Repair, up to twice",
    short: "Fix the failing edit",
    long: "The model sees the failed candidate, the failing questions with its own wrong answers, and the facts it changed, but not the expected answers. Its patch goes through the same validator and the same gate.",
    tone: "warn",
  },
  {
    id: "fallback",
    title: "New facts only",
    short: "Skip the edits, evict to fit",
    long: "If repairs fail, RegMem drops the proposed edits, adds just the session’s new facts and evicts old items to fit, evicting facts that tests protect last. This candidate faces the same gate.",
    tone: "warn",
  },
  {
    id: "reject",
    title: "Reject",
    short: "Memory stays as it was",
    long: "If even the fallback fails, the update is rejected rather than committing a memory that failed its tests.",
    tone: "bad",
  },
];

const TONE: Record<Step["tone"], string> = {
  build: "bg-paper",
  gate: "bg-cobalt-tint",
  good: "bg-mint-tint",
  warn: "bg-sun-tint",
  bad: "bg-tomato-tint",
};

function Card({ s, n, on, onPick }: { s: Step; n: number; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={on}
      className={[
        "flex w-full items-start gap-2.5 rounded-[var(--radius-kit)] border-[2.5px] border-ink p-3 text-left transition-[transform,box-shadow]",
        TONE[s.tone],
        on ? "-translate-y-0.5 shadow-[0_4px_0_0_var(--color-ink)]" : "hover:-translate-y-0.5",
      ].join(" ")}
    >
      <StepBadge n={n} size="sm" />
      <span>
        <span className="block font-display text-[1rem] leading-tight font-bold">{s.title}</span>
        <span className="mt-0.5 block text-[0.82rem] leading-snug text-ink-soft">{s.short}</span>
      </span>
    </button>
  );
}

export default function UpdateCycle(_: DemoProps) {
  const all = [...BUILD, GATE, ...OUTCOMES];
  const [pick, setPick] = useState("gate");
  const cur = all.find((s) => s.id === pick)!;
  const num = (id: string) => all.findIndex((s) => s.id === id) + 1;

  return (
    <figure aria-label="One RegMem memory update: build a candidate, check it against the test suite, then commit, repair, fall back or reject" className="@container bg-paper p-4 sm:p-5">
      <div className="grid gap-3 @[46rem]:grid-cols-3">
        {BUILD.map((s) => (
          <Card key={s.id} s={s} n={num(s.id)} on={pick === s.id} onPick={() => setPick(s.id)} />
        ))}
      </div>
      <div className="flex justify-center py-1.5"><VArrow length={24} /></div>
      <div className="mx-auto max-w-[30rem]">
        <Card s={GATE} n={num("gate")} on={pick === "gate"} onPick={() => setPick("gate")} />
      </div>
      <div className="grid grid-cols-2 gap-3 pt-1.5 text-center text-[0.78rem] font-bold @[46rem]:grid-cols-[1fr_3fr]">
        <span className="flex flex-col items-center gap-1"><VArrow length={18} />Passes</span>
        <span className="flex flex-col items-center gap-1"><VArrow length={18} />Fails</span>
      </div>
      <div className="mt-1 grid gap-3 @[46rem]:grid-cols-[1fr_3fr]">
        <Card s={OUTCOMES[0]} n={num("commit")} on={pick === "commit"} onPick={() => setPick("commit")} />
        <div className="grid gap-3 rounded-[var(--radius-kit)] border-[2.5px] border-dashed border-ink-soft p-2 @[34rem]:grid-cols-3">
          {OUTCOMES.slice(1).map((s) => (
            <Card key={s.id} s={s} n={num(s.id)} on={pick === s.id} onPick={() => setPick(s.id)} />
          ))}
        </div>
      </div>
      <figcaption aria-live="polite" className="mt-4 rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-board px-4 py-3">
        <span className="flex items-center gap-2 font-display font-bold">
          <StepBadge n={num(cur.id)} size="sm" /> {cur.title}
        </span>
        <span className="mt-1.5 block text-[0.92rem] leading-relaxed">{cur.long}</span>
        <span className="mt-2 block text-[0.78rem] text-ink-soft">Tap any step. Repair and fallback each go back through the gate.</span>
      </figcaption>
    </figure>
  );
}
