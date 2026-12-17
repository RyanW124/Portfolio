import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bibtex, hasPublications, publicationLinks, publicationsByYear, statusLabel, type Publication } from "@/lib/publications";
import { getExperiments, pad } from "@/lib/projects";
import { CiteButton } from "@/components/CiteButton";
import { Icon } from "@/components/Icon";
import { site } from "../../../site.config";

export const metadata: Metadata = {
  title: "Publications",
  description: `Papers by ${site.name}.`,
};

const monthYear = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short", year: "numeric" });

function Authors({ authors }: { authors: string[] }) {
  return (
    <p className="mt-2 text-ink-soft">
      {authors.map((a, i) => {
        const name = a.replace(/\*$/, "");
        const me = name === site.name;
        return (
          <span key={a}>
            {me ? <strong className="font-bold text-ink">{name}</strong> : name}
            {a.endsWith("*") && <sup aria-label="equal contribution">*</sup>}
            {i < authors.length - 1 && ", "}
          </span>
        );
      })}
    </p>
  );
}

function Entry({ p, experiments }: { p: Publication; experiments: ReturnType<typeof getExperiments> }) {
  const links = publicationLinks(p);
  const status = statusLabel[p.status];
  const exp = p.experiment ? experiments.find((e) => e.slug === p.experiment) : undefined;
  if (p.experiment && !exp) throw new Error(`content/publications.ts: "${p.title}" links to unknown experiment "${p.experiment}"`);
  const main = links[0]?.href;

  return (
    <li className="border-b-[1.5px] border-ink-faint py-6">
      <article>
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <h3 className="max-w-[60ch] font-display text-[1.35rem] leading-tight font-bold sm:text-[1.45rem]">
            {main ? (
              <a href={main} target="_blank" rel="noopener noreferrer" className="no-underline decoration-[3px] underline-offset-4 hover:underline">
                {p.title}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              p.title
            )}
          </h3>
          {status && (
            <span className="mt-0.5 inline-flex h-7 items-center rounded-full border-[2.5px] border-dashed border-ink-soft px-2.5 text-[0.8rem] font-bold whitespace-nowrap text-ink-soft">
              {status}
            </span>
          )}
        </div>
        <Authors authors={p.authors} />
        <p className="mt-1 text-[0.95rem]">
          <span className="font-bold">{p.venue}</span>
          <span className="text-ink-soft">
            {p.note && <> · {p.note}</>} · {monthYear(p.date)}
          </span>
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {links.map((l) => (
            <a
              key={l.label}
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border-[2.5px] border-ink bg-paper px-3.5 text-[0.92rem] font-bold text-ink no-underline transition-colors hover:bg-sun-tint"
            >
              {l.label}
              <Icon name="external" size={14} />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ))}
          <CiteButton bibtex={bibtex(p)} title={p.title} />
          {exp && (
            <Link href={`/experiments/${exp.slug}`} className="ml-1 inline-flex items-center gap-1.5 text-[0.95rem] font-bold">
              Experiment {pad(exp.number)} <Icon name="arrowRight" size={16} />
            </Link>
          )}
        </div>

        {p.abstract && (
          <details className="group mt-4 max-w-[75ch]">
            <summary className="w-fit cursor-pointer text-[0.95rem] font-bold text-ink-soft hover:text-ink">Abstract</summary>
            <p className="mt-2 text-[0.98rem] leading-relaxed">{p.abstract}</p>
          </details>
        )}
      </article>
    </li>
  );
}

export default function PublicationsPage() {
  if (!hasPublications) notFound();
  const groups = publicationsByYear();
  const experiments = getExperiments();

  return (
    <div className="mx-auto max-w-[1344px] px-5 sm:px-8">
      <header className="ink-box bg-sun p-5 text-ink sm:p-8">
        <h1 className="font-display text-[2.1rem] leading-[1] font-extrabold sm:text-display">Publications</h1>
        <p className="mt-4 max-w-[52ch] text-[1.05rem] sm:text-lede">
          Papers I have contributed to, with PDFs, links and a ready-to-paste BibTeX entry for each.
        </p>
      </header>

      <div className="mt-12 space-y-12 sm:mt-16">
        {groups.map((g) => (
          <section key={g.year} aria-labelledby={`y-${g.year}`} className="grid gap-x-12 gap-y-2 lg:grid-cols-[minmax(240px,0.34fr)_1fr]">
            <h2 id={`y-${g.year}`} className="font-display text-title font-extrabold tabular-nums">{g.year}</h2>
            <ol className="border-t-[3px] border-ink">
              {g.items.map((p) => (
                <Entry key={p.title} p={p} experiments={experiments} />
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
