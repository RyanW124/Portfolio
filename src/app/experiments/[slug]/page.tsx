import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { getExperiment, getExperiments, pad, dateLine, type Experiment } from "@/lib/projects";
import { kitColors } from "@/lib/colors";
import { mdxComponents } from "@/components/mdx/components";
import { SampleTag } from "@/components/SampleTag";
import { WipTag } from "@/components/WipTag";
import { Icon } from "@/components/Icon";
import { GitHubLink } from "@/components/GitHubLink";
import { TrackPageView } from "@/components/TrackPageView";
import { Tldr } from "@/components/Tldr";

export function generateStaticParams() {
  return getExperiments().map((e) => ({ slug: e.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const e = getExperiment((await params).slug);
  return e ? { title: e.title, description: e.summary } : {};
}

/**
 * The body with the TL;DR box placed just below the first demo (or at the top when there is no
 * demo). Writing <Tldr /> in the MDX puts it there instead.
 */
function withTldr(e: Experiment): string {
  if (!e.tldr || /<Tldr\b/.test(e.body)) return e.body;
  const demo = e.body.match(/^<Demo\b[^\n]*\/>[ \t\r]*$/m);
  if (!demo || demo.index === undefined) return `<Tldr />\n\n${e.body}`;
  const end = demo.index + demo[0].length;
  return `${e.body.slice(0, end)}\n\n<Tldr />\n${e.body.slice(end)}`;
}

export default async function ExperimentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const all = getExperiments();
  const i = all.findIndex((e) => e.slug === slug);
  if (i < 0) notFound();
  const e = all[i];
  const c = kitColors[e.color];
  const prev = all[i - 1], next = all[i + 1];

  return (
    <article className="mx-auto max-w-[1344px] px-5 sm:px-8">
      <TrackPageView />
      <ExperimentNav prev={prev} next={next} label="Previous and next experiments" compact className="mb-4" />
      <header className="ink-box grid overflow-hidden lg:grid-cols-[1fr_minmax(280px,0.38fr)]" style={{ background: c.bg, color: c.on }}>
        <div className="p-5 sm:p-8">
          <h1 className="max-w-[22ch] font-display text-[2.1rem] leading-[1] font-extrabold sm:text-title lg:text-[3.25rem]">
            <span className="sr-only">Experiment </span>
            <span className="mr-[0.22em] tabular-nums font-light">{pad(e.number)}</span>
            {e.title}
          </h1>
          <p className="mt-4 max-w-[52ch] text-[1.05rem] sm:text-lede">{e.summary}</p>
        </div>
        <div className="flex flex-col justify-end gap-3 border-t-[2.5px] border-dashed border-current px-5 py-4 text-[0.95rem] sm:p-8 sm:text-base lg:border-t-0 lg:border-l-[3px] lg:border-solid lg:border-ink">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-bold">{e.area}</span>
            <span>{dateLine(e)}</span>
            {e.sample && <SampleTag onColor />}
            {e.wip && <WipTag onColor />}
          </p>
          <div className="hidden flex-col gap-3 sm:flex">
            <KitExtras e={e} />
          </div>
        </div>
      </header>

      <div className="prose-kit mx-auto mt-6 sm:mt-8">
        <MDXRemote
          source={withTldr(e)}
          components={{ ...mdxComponents, Tldr: () => (e.tldr ? <Tldr items={e.tldr} color={e.color} /> : null) }}
          options={{
            blockJS: false,
            mdxOptions: { remarkPlugins: [remarkGfm, remarkMath], rehypePlugins: [rehypeKatex] },
          }}
        />
      </div>

      <div className="mx-auto mt-12 flex max-w-[68ch] flex-col gap-3 rounded-[var(--radius-kit)] border-[3px] border-ink p-5 sm:hidden" style={{ background: c.bg, color: c.on }}>
        <KitExtras e={e} />
      </div>

      <ExperimentNav prev={prev} next={next} label="More experiments" className="mt-24" />
    </article>
  );
}

/**
 * Links to the previous and next experiments (the last one links to the full list). Full size
 * after the write-up; `compact`, one line each, above the header.
 */
function ExperimentNav({ prev, next, label, compact, className = "" }: { prev?: Experiment; next?: Experiment; label: string; compact?: boolean; className?: string }) {
  const box = compact ? "ink-box flex min-w-0 items-center px-3 py-2 no-underline sm:px-4" : "ink-box flex p-5 no-underline";
  const text = compact
    ? "flex min-w-0 items-center gap-2 font-display text-[0.95rem] leading-tight font-bold sm:text-[1.05rem]"
    : "flex items-start gap-2 font-display text-[1.4rem] leading-tight font-bold";
  const name = compact ? "min-w-0 truncate" : "";
  const icon = compact ? "shrink-0" : "mt-1 shrink-0";
  const size = compact ? 16 : 20;
  return (
    <nav aria-label={label} className={`grid ${compact ? "grid-cols-2 gap-3" : "gap-4 sm:grid-cols-2"} ${className}`}>
      {prev ? (
        <Link href={`/experiments/${prev.slug}`} className={box} style={{ background: kitColors[prev.color].bg, color: kitColors[prev.color].on }} title={compact ? `${pad(prev.number)} ${prev.title}` : undefined}>
          <span className={text}><Icon name="arrowLeft" size={size} className={icon} /><span className={name}><span className="tabular-nums font-light">{pad(prev.number)}</span> {prev.title}</span></span>
        </Link>
      ) : <span className={compact ? "" : "hidden sm:block"} />}
      {next ? (
        <Link href={`/experiments/${next.slug}`} className={`${box} justify-end text-right`} style={{ background: kitColors[next.color].bg, color: kitColors[next.color].on }} title={compact ? `${pad(next.number)} ${next.title}` : undefined}>
          <span className={text}><span className={name}><span className="tabular-nums font-light">{pad(next.number)}</span> {next.title}</span><Icon name="arrowRight" size={size} className={icon} /></span>
        </Link>
      ) : (
        <Link href="/#contents" className={`${box} justify-end bg-paper text-right`} aria-label="All experiments">
          <span className={text}><span className={name}>{compact ? <><span className="sm:hidden">All</span><span className="hidden sm:inline">All experiments</span></> : "All experiments"}</span><Icon name="arrowRight" size={size} className={icon} /></span>
        </Link>
      )}
    </nav>
  );
}

/** "You'll need" and outbound links: in the header on larger screens, after the write-up on phones. */
function KitExtras({ e }: { e: Experiment }) {
  return (
    <>
      {e.needs.length > 0 && (
        <p>
          <span className="font-bold">You&rsquo;ll need: </span>
          {e.needs.join(" · ")}
        </p>
      )}
      {(e.github || (e.links && e.links.length > 0)) && (
        <ul className="flex flex-wrap gap-2">
          {e.github && (
            <li><GitHubLink href={e.github} title={e.title} /></li>
          )}
          {e.links?.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="inline-flex h-10 items-center gap-1.5 rounded-full border-[2.5px] border-ink bg-paper px-4 text-[0.95rem] font-bold text-ink no-underline hover:bg-board">
                {l.label} <Icon name="external" size={15} />
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
