import { publications as raw } from "../../content/publications";

export type PublicationStatus = "preprint" | "under-review" | "accepted" | "published";

export type Publication = {
  title: string;
  /** In author order. Mark equal contribution with a trailing "*", e.g. "Ryan Wong*". */
  authors: string[];
  /** Where it appeared, e.g. "NeurIPS 2026" or "arXiv preprint". */
  venue: string;
  /** YYYY-MM-DD: first public version. Groups the page by year. */
  date: string;
  status: PublicationStatus;
  /** Extra venue note such as "Oral" or "Workshop on Agents". */
  note?: string;
  /** arXiv id like "2604.22452": adds arXiv and PDF links and a default BibTeX entry. */
  arxiv?: string;
  /** arXiv primary category for the BibTeX entry, e.g. "cs.AI". */
  arxivCategory?: string;
  /** Other links, shown after arXiv and PDF: Code, Slides, Poster, Project page. */
  links?: { label: string; href: string }[];
  /** Slug of a related experiment, linked from the entry. */
  experiment?: string;
  abstract?: string;
  /** Full BibTeX entry; otherwise generated from the fields above. */
  bibtex?: string;
};

export const statusLabel: Record<PublicationStatus, string | null> = {
  preprint: "Preprint",
  "under-review": "Under review",
  accepted: "Accepted",
  published: null,
};

for (const p of raw) {
  const where = `content/publications.ts: "${p.title}"`;
  if (!p.title || !p.venue || !p.authors?.length) throw new Error(`${where}: title, venue and authors are required`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) throw new Error(`${where}: date must be YYYY-MM-DD`);
  if (!(p.status in statusLabel)) throw new Error(`${where}: status must be one of ${Object.keys(statusLabel).join(", ")}`);
  if (p.arxiv && !/^\d{4}\.\d{4,5}$/.test(p.arxiv)) throw new Error(`${where}: arxiv must be an id like 2604.22452`);
}

/** Publications newest first, grouped by year. */
export function publicationsByYear(): { year: string; items: Publication[] }[] {
  const sorted = [...raw].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  const groups: { year: string; items: Publication[] }[] = [];
  for (const p of sorted) {
    const year = p.date.slice(0, 4);
    if (groups.at(-1)?.year !== year) groups.push({ year, items: [] });
    groups.at(-1)!.items.push(p);
  }
  return groups;
}

export const hasPublications = raw.length > 0;

/** arXiv, PDF, then any extra links. */
export function publicationLinks(p: Publication): { label: string; href: string }[] {
  const arxiv = p.arxiv
    ? [
        { label: "arXiv", href: `https://arxiv.org/abs/${p.arxiv}` },
        { label: "PDF", href: `https://arxiv.org/pdf/${p.arxiv}` },
      ]
    : [];
  return [...arxiv, ...(p.links ?? [])];
}

/** The entry's BibTeX: its own, or a @misc / @article entry built from the fields. */
export function bibtex(p: Publication): string {
  if (p.bibtex) return p.bibtex.trim();
  const clean = (a: string) => a.replace(/\*$/, "");
  const last = (a: string) => clean(a).split(" ").at(-1)!;
  const bibName = (a: string) => {
    const parts = clean(a).split(" ");
    return parts.length > 1 ? `${parts.at(-1)}, ${parts.slice(0, -1).join(" ")}` : parts[0];
  };
  const year = p.date.slice(0, 4);
  const firstWord = p.title.toLowerCase().match(/[a-z]+/g)?.find((w) => w.length > 3) ?? "paper";
  const key = `${last(p.authors[0]).toLowerCase().replace(/[^a-z]/g, "")}${year}${firstWord}`;
  const fields: [string, string][] = [
    ["title", `{${p.title}}`],
    ["author", p.authors.map(bibName).join(" and ")],
    ["year", year],
  ];
  // Accepted or published work is cited at its venue; anything else as an arXiv preprint.
  const atVenue = p.status === "accepted" || p.status === "published";
  if (atVenue) fields.push(["booktitle", p.venue]);
  if (p.arxiv) {
    fields.push(["eprint", p.arxiv], ["archivePrefix", "arXiv"]);
    if (p.arxivCategory) fields.push(["primaryClass", p.arxivCategory]);
    fields.push(["url", `https://arxiv.org/abs/${p.arxiv}`]);
  }
  const type = atVenue ? "inproceedings" : "misc";
  return `@${type}{${key},\n${fields.map(([k, v]) => `  ${k} = {${v}}`).join(",\n")}\n}`;
}
