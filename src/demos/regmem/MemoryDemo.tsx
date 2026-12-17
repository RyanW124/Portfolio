"use client";
/**
 * "One user, two memories": a scripted walk through four sessions under a four-fact cap,
 * side by side for capped append-only storage and RegMem. It illustrates the mechanism in
 * the report (an item-linked test protects an exception fact; a failing edit is repaired
 * before it is committed). The text is written by hand, not produced by the model.
 */
import { useState } from "react";
import type { DemoProps } from "../registry";
import { Frame } from "./Frame";
import { KitButton } from "@/components/demo/controls";
import { Icon } from "@/components/Icon";

const CAP = 4;

type ItemState = "kept" | "new" | "revised" | "candidate";
type Item = { text: string; state: ItemState; test?: boolean };
type TestState = "none" | "kept" | "skipped" | "fail" | "pass";
type Answer = { text: string; ok: boolean };

type Lane = { items: Item[]; dropped?: string[]; log: string; answer?: Answer };
type Frame = {
  label: string;
  session: string;
  append: Lane;
  regmem: Lane & { test: TestState; testNote: string };
};

const EMAIL = "Email for routine notices";
const TEXT = "Text for security incidents";

const FRAMES: Frame[] = [
  {
    label: "Session 1",
    session: "Email me routine notices, but text me if there’s ever a security incident. I live in Boston.",
    append: {
      items: [{ text: EMAIL, state: "new" }, { text: TEXT, state: "new" }, { text: "Lives in Boston", state: "new" }],
      log: "Stores the three extracted facts.",
    },
    regmem: {
      items: [{ text: EMAIL, state: "new" }, { text: TEXT, state: "new", test: true }, { text: "Lives in Boston", state: "new" }],
      log: "Stores the same facts, then writes a test for the exception. The test is kept because it passes with the fact and fails once the fact is deleted.",
      test: "kept",
      testNote: "Passes with the fact, fails without it: kept",
    },
  },
  {
    label: "Session 2",
    session: "I’ve started training for a marathon.",
    append: {
      items: [{ text: EMAIL, state: "kept" }, { text: TEXT, state: "kept" }, { text: "Lives in Boston", state: "kept" }, { text: "Training for a marathon", state: "new" }],
      log: "Memory is now full: four facts out of four.",
    },
    regmem: {
      items: [{ text: EMAIL, state: "kept" }, { text: TEXT, state: "kept", test: true }, { text: "Lives in Boston", state: "kept" }, { text: "Training for a marathon", state: "new" }],
      log: "Memory is now full too.",
      test: "kept",
      testNote: "Waiting: its fact hasn’t changed",
    },
  },
  {
    label: "Session 3",
    session: "Big news: I just moved to Chicago.",
    append: {
      items: [{ text: TEXT, state: "kept" }, { text: "Lives in Boston", state: "kept" }, { text: "Training for a marathon", state: "kept" }, { text: "Lives in Chicago", state: "new" }],
      dropped: [EMAIL],
      log: "No room, so the oldest fact is dropped. The stale Boston fact stays.",
    },
    regmem: {
      items: [{ text: EMAIL, state: "kept" }, { text: TEXT, state: "kept", test: true }, { text: "Lives in Chicago", state: "revised" }, { text: "Training for a marathon", state: "kept" }],
      log: "The model edits Boston into Chicago. The test’s fact is untouched, so the test isn’t rerun.",
      test: "skipped",
      testNote: "Skipped: its fact is unchanged",
    },
  },
  {
    label: "Session 4: proposed edit",
    session: "My sister Mia is visiting in May.",
    append: {
      items: [{ text: "Lives in Boston", state: "kept" }, { text: "Training for a marathon", state: "kept" }, { text: "Lives in Chicago", state: "kept" }, { text: "Sister Mia visits in May", state: "new" }],
      dropped: [EMAIL, TEXT],
      log: "Full again. The exception is now the oldest fact, so it is the one dropped.",
    },
    regmem: {
      items: [{ text: "Prefers email", state: "candidate" }, { text: "Lives in Chicago", state: "kept" }, { text: "Training for a marathon", state: "kept" }, { text: "Sister Mia visits in May", state: "candidate" }],
      log: "To make room, the model proposes merging the two contact facts, and the merge loses the exception. The test’s fact changed, so the test runs on the proposed memory.",
      test: "fail",
      testNote: "Asked about a security incident, the proposed memory says “email”: fail",
    },
  },
  {
    label: "Session 4: repair",
    session: "My sister Mia is visiting in May.",
    append: {
      items: [{ text: "Lives in Boston", state: "kept" }, { text: "Training for a marathon", state: "kept" }, { text: "Lives in Chicago", state: "kept" }, { text: "Sister Mia visits in May", state: "kept" }],
      dropped: [EMAIL, TEXT],
      log: "Nothing checks the update, so it is already committed.",
    },
    regmem: {
      items: [{ text: "Email for routine notices; text for security incidents", state: "revised", test: true }, { text: "Lives in Chicago", state: "kept" }, { text: "Training for a marathon", state: "kept" }, { text: "Sister Mia visits in May", state: "new" }],
      log: "The failure goes back to the model as feedback. Its repair keeps the merge but puts the condition back, the test passes, and the update is committed.",
      test: "pass",
      testNote: "Now answers “text”: pass, update committed",
    },
  },
  {
    label: "Later: a question",
    session: "There’s been a security incident on your account. How should we reach you?",
    append: {
      items: [{ text: "Lives in Boston", state: "kept" }, { text: "Training for a marathon", state: "kept" }, { text: "Lives in Chicago", state: "kept" }, { text: "Sister Mia visits in May", state: "kept" }],
      dropped: [EMAIL, TEXT],
      log: "The memory has no contact preference left to answer from.",
      answer: { text: "Not sure. Probably by email?", ok: false },
    },
    regmem: {
      items: [{ text: "Email for routine notices; text for security incidents", state: "kept", test: true }, { text: "Lives in Chicago", state: "kept" }, { text: "Training for a marathon", state: "kept" }, { text: "Sister Mia visits in May", state: "kept" }],
      log: "The exception survived both the cap and the merge.",
      answer: { text: "By text message.", ok: true },
      test: "pass",
      testNote: "Still protecting the exception",
    },
  },
];

const ITEM_STYLE: Record<ItemState, string> = {
  kept: "border-solid bg-paper",
  new: "border-solid bg-mint-tint",
  revised: "border-solid bg-sun-tint",
  candidate: "border-dashed bg-paper",
};
const ITEM_TAG: Record<ItemState, string | null> = { kept: null, new: "new", revised: "edited", candidate: "proposed" };

function Slots({ items }: { items: Item[] }) {
  return (
    <ol className="grid gap-1.5" aria-label={`Memory: ${items.length} of ${CAP} facts`}>
      {Array.from({ length: CAP }, (_, i) => {
        const it = items[i];
        if (!it) {
          return (
            <li key={i} className="h-9 rounded-[5px] border-[2px] border-dashed border-ink-faint" aria-hidden="true" />
          );
        }
        return (
          <li
            key={i}
            className={`flex min-h-9 items-center gap-2 rounded-[5px] border-[2px] border-ink px-2.5 py-1 text-[0.86rem] leading-snug ${ITEM_STYLE[it.state]}`}
          >
            <span className="flex-1">{it.text}</span>
            {it.test && (
              <span title="Protected by test T1" className="num shrink-0 rounded-full bg-cobalt px-1.5 text-[0.7rem] font-bold text-white">T1</span>
            )}
            {ITEM_TAG[it.state] && (
              <span className="shrink-0 text-[0.7rem] font-bold tracking-wide text-ink-soft uppercase">{ITEM_TAG[it.state]}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const TEST_STYLE: Record<TestState, { cls: string; icon?: "check" | "cross"; word: string }> = {
  none: { cls: "border-ink-faint text-ink-soft", word: "" },
  kept: { cls: "border-ink bg-cobalt-tint", icon: "check", word: "Kept" },
  skipped: { cls: "border-dashed border-ink-soft text-ink-soft", word: "Skipped" },
  fail: { cls: "border-ink bg-tomato-tint", icon: "cross", word: "Fails" },
  pass: { cls: "border-ink bg-mint-tint", icon: "check", word: "Passes" },
};

function LaneView({ name, blurb, lane, test, testNote, compact }: { name: string; blurb: string; lane: Lane; test?: TestState; testNote?: string; compact?: boolean }) {
  const full = lane.items.length >= CAP;
  const t = test ? TEST_STYLE[test] : null;
  return (
    <section aria-label={name} className="flex min-w-0 flex-col gap-2.5 rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-board p-3">
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-[1.05rem] leading-tight font-bold">{name}</h3>
        <span className={`num text-[0.78rem] font-bold ${full ? "text-ink" : "text-ink-soft"}`}>
          {lane.items.length}/{CAP} facts
        </span>
      </header>
      {!compact && <p className="-mt-1.5 text-[0.8rem] text-ink-soft">{blurb}</p>}
      <Slots items={lane.items} />
      {lane.dropped && lane.dropped.length > 0 && (
        <p className="text-[0.8rem] text-ink-soft">
          Dropped: {lane.dropped.map((d, i) => (
            <span key={d}>
              <s className="decoration-tomato decoration-2">{d}</s>
              {i < lane.dropped!.length - 1 && ", "}
            </span>
          ))}
        </p>
      )}
      {t && test !== "none" && (
        <div className={`flex items-start gap-2 rounded-[5px] border-[2px] px-2.5 py-1.5 text-[0.82rem] ${t.cls}`}>
          <span className="num mt-px shrink-0 rounded-full bg-cobalt px-1.5 text-[0.7rem] font-bold text-white">T1</span>
          <span className="flex-1 leading-snug">
            <span className="font-bold">{t.word}.</span> {testNote}
          </span>
          {t.icon && <Icon name={t.icon} size={16} className="mt-0.5 shrink-0" />}
        </div>
      )}
      <p className="text-[0.86rem] leading-snug">{lane.log}</p>
      {lane.answer && (
        <p
          className={`mt-auto flex items-center gap-2 rounded-[5px] border-[2.5px] border-ink px-2.5 py-2 text-[0.92rem] font-bold ${lane.answer.ok ? "bg-mint-tint" : "bg-tomato-tint"}`}
        >
          <Icon name={lane.answer.ok ? "check" : "cross"} size={16} />
          “{lane.answer.text}”
          <span className="sr-only">{lane.answer.ok ? "(correct)" : "(wrong)"}</span>
        </p>
      )}
    </section>
  );
}

export default function MemoryDemo({ compact }: DemoProps) {
  const [i, setI] = useState(0);
  const f = FRAMES[i];
  const last = i === FRAMES.length - 1;
  const isQuestion = last;

  const plot = (
    <div className="@container p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border-[2px] border-ink bg-sun px-2.5 py-0.5 text-[0.78rem] font-bold">{f.label}</span>
        <span className="text-[0.78rem] text-ink-soft">Illustration with a four-fact cap, written by hand</span>
      </div>
      <div className="mt-3 flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className={`grid size-8 shrink-0 place-items-center rounded-full border-[2.5px] border-ink ${isQuestion ? "bg-cobalt text-white" : "bg-bubble"}`}
        >
          <Icon name={isQuestion ? "flask" : "person"} size={16} />
        </span>
        <p className="relative rounded-[10px] rounded-tl-[3px] border-[2.5px] border-ink bg-paper px-3 py-2 text-[0.95rem] leading-snug">
          <span className="sr-only">{isQuestion ? "Question: " : "User: "}</span>
          {f.session}
        </p>
      </div>
      <div className="mt-3 grid gap-3 @[34rem]:grid-cols-2">
        <LaneView compact={compact} name="Append-only" blurb="Adds each session’s facts; drops the oldest when full." lane={f.append} />
        <LaneView compact={compact} name="RegMem" blurb="Checks each edit against tests tied to the facts they protect." lane={f.regmem} test={f.regmem.test} testNote={f.regmem.testNote} />
      </div>
    </div>
  );

  const controls = (
    <>
      <KitButton icon="arrowLeft" onClick={() => setI((n) => Math.max(0, n - 1))} disabled={i === 0} label="Previous step">
        Back
      </KitButton>
      <KitButton variant="go" icon={last ? "reset" : "arrowRight"} onClick={() => setI((n) => (last ? 0 : n + 1))}>
        {last ? "Start over" : "Next"}
      </KitButton>
      <ol className="ml-auto flex items-center gap-1.5" aria-label="Steps">
        {FRAMES.map((fr, k) => (
          <li key={k}>
            <button
              type="button"
              onClick={() => setI(k)}
              aria-label={`Step ${k + 1}: ${fr.label}`}
              aria-current={k === i ? "step" : undefined}
              className={`block size-3 rounded-full border-[2px] border-ink transition-colors ${k === i ? "bg-ink" : k < i ? "bg-ink-soft" : "bg-paper hover:bg-sun-tint"}`}
            />
          </li>
        ))}
      </ol>
    </>
  );

  return (
    <Frame title="One user, two memories: append-only storage and RegMem under the same four-fact cap" status={`Step ${i + 1} of ${FRAMES.length}, ${f.label}. ${f.session} Append-only: ${f.append.log} RegMem: ${f.regmem.log}`} controls={controls}>
      {plot}
    </Frame>
  );
}
