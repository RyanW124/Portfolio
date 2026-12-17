import { Fragment, type ReactNode } from "react";
import { kitColors, type KitColor } from "@/lib/colors";
import { Icon } from "@/components/Icon";

/** "**bold**" spans become <strong>; everything else stays text. */
function withBold(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}

/**
 * The short version of an experiment (frontmatter `tldr`), placed below the first demo. A native
 * <details>: open by default, collapses from its header bar, works without JavaScript, and
 * animates where the browser supports it (.tldr in globals.css).
 */
export function Tldr({ items, color }: { items: { label: string; text: string }[]; color: KitColor }) {
  const c = kitColors[color];
  return (
    <details open className="tldr group overflow-hidden rounded-[14px] border-[3px] border-ink shadow-[4px_4px_0_var(--color-ink)]" style={{ background: c.tint }}>
      <summary
        className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 select-none sm:px-5 [&::-webkit-details-marker]:hidden"
        style={{ background: c.bg, color: c.on }}
      >
        <span className="inline-flex h-8 items-center rounded-full border-[2.5px] border-current px-3 font-display text-[1.05rem] leading-none font-extrabold tracking-wide">
          TL;DR
        </span>
        <span className="hidden font-bold sm:inline">The short version</span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[0.92rem] font-bold">
          <span className="group-open:hidden">Show</span>
          <span className="hidden group-open:inline">Hide</span>
          <Icon name="down" size={18} className="transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
        </span>
      </summary>
      <ol className="m-0 list-none border-t-[3px] border-ink p-0">
        {items.map((t, i) => (
          <li key={t.label} className="m-0 grid grid-cols-[auto_1fr] gap-x-3 px-4 py-4 sm:gap-x-4 sm:px-5 [&+&]:border-t-[1.5px] [&+&]:border-dashed [&+&]:border-ink/30">
            <span
              aria-hidden
              className="mt-0.5 grid h-8 w-8 place-items-center rounded-full border-[2.5px] border-ink bg-paper font-display text-[1rem] font-extrabold tabular-nums"
            >
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="m-0 font-display text-[1.08rem] leading-snug font-extrabold">{t.label}</p>
              <p className="m-0 mt-1 text-[1.02rem] leading-relaxed">{withBold(t.text)}</p>
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}
