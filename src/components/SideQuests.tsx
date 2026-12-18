import Link from "next/link";
import { getSideQuests, yearSpan } from "@/lib/sideQuests";
import { kitColors, type KitColor } from "@/lib/colors";
import { Icon } from "./Icon";
import { EmptyBoxArt } from "./EmptyBoxArt";

const STRIPES: KitColor[] = ["sun", "cobalt", "tomato", "mint", "bubble"];

/**
 * Home-page section for smaller projects, with a playful empty state: cards from
 * content/side-quests.ts, and cards for side quests with a write-up page (content/side-quests/*.mdx).
 */
export function SideQuests() {
  const sideQuests = getSideQuests();
  return (
    <section id="side-quests" aria-labelledby="side-quests-title" className="mx-auto mt-28 max-w-[1344px] scroll-mt-8 px-5 sm:px-8">
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(240px,0.34fr)_1fr]">
        <div>
          <h2 id="side-quests-title" className="font-display text-title font-extrabold">Side quests</h2>
          <p className="mt-4 max-w-[34ch] text-lede text-ink-soft">Smaller things I have built along the way: tools, hacks and one-off projects.</p>
        </div>
        {sideQuests.length === 0 ? (
          <div className="flex flex-col items-center gap-x-8 gap-y-2 rounded-[var(--radius-kit)] border-[3px] border-dashed border-ink bg-paper px-6 py-8 text-center sm:flex-row sm:text-left">
            <EmptyBoxArt className="w-[200px] shrink-0 sm:w-[220px]" />
            <div>
              <p className="font-display text-[1.6rem] leading-tight font-extrabold">Oops, empty for now.</p>
              <p className="mt-2 max-w-[38ch] text-ink-soft">Nothing in the box yet. The next small project lands here, so check back soon.</p>
            </div>
          </div>
        ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {sideQuests.map((q, i) => {
            const links = q.links ?? [];
            const main = links[0]?.href;
            return (
              <li key={q.name} className="ink-box flex flex-col overflow-hidden bg-paper">
                <div aria-hidden="true" className="h-2.5 border-b-[3px] border-ink" style={{ background: kitColors[q.color ?? STRIPES[i % STRIPES.length]].bg }} />
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-[1.25rem] leading-tight font-bold">
                      {q.page ? (
                        <Link href={q.page} className="no-underline decoration-[3px] underline-offset-4 hover:underline">
                          {q.name}
                        </Link>
                      ) : main ? (
                        <a href={main} target="_blank" rel="noopener noreferrer" className="no-underline decoration-[3px] underline-offset-4 hover:underline">
                          {q.name}
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      ) : (
                        q.name
                      )}
                    </h3>
                    <span className="num shrink-0 pt-1 text-[0.85rem] font-bold text-ink-soft">{yearSpan(q)}</span>
                  </div>
                  <p className="mt-2 text-ink-soft">{q.blurb}</p>
                  {(q.tags?.length || q.archived) && (
                    <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.88rem] font-bold">
                      {q.tags?.map((t, j) => (
                        <span key={t}>
                          {t}
                          {j < q.tags!.length - 1 && <span aria-hidden="true" className="ml-2 font-normal text-ink-soft">·</span>}
                        </span>
                      ))}
                      {q.archived && (
                        <span className="inline-flex h-6 items-center rounded-full border-[2px] border-dashed border-ink-soft px-2 text-[0.75rem] text-ink-soft">Archived</span>
                      )}
                    </p>
                  )}
                  {(links.length > 0 || q.page) && (
                    <div className="mt-auto flex flex-wrap gap-2 pt-4">
                      {q.page && (
                        <Link
                          href={q.page}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border-[2.5px] border-ink px-3.5 text-[0.92rem] font-bold text-ink no-underline transition-colors hover:brightness-95"
                          style={{ background: kitColors[q.color ?? "sun"].bg, color: kitColors[q.color ?? "sun"].on }}
                        >
                          Read the write-up
                          <Icon name="arrowRight" size={15} />
                        </Link>
                      )}
                      {links.map((l) => (
                        <a
                          key={l.label}
                          href={l.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border-[2.5px] border-ink bg-paper px-3.5 text-[0.92rem] font-bold text-ink no-underline transition-colors hover:bg-sun-tint"
                        >
                          {l.label === "GitHub" ? <Icon name="github" size={16} /> : null}
                          {l.label}
                          {l.label !== "GitHub" && <Icon name="external" size={14} />}
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        )}
      </div>
    </section>
  );
}
