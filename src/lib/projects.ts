import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { isKitColor, type KitColor } from "./colors";
import { site } from "../../site.config";

/**
 * Experiments are plain MDX files in content/experiments. Adding a file adds an
 * experiment card: the home showcase, contents list, routes and numbering all
 * derive from this loader. Files starting with "_" are ignored (templates).
 */
const DIR = path.join(process.cwd(), "content", "experiments");
/**
 * Side quests with a full write-up page: the same MDX format, in content/side-quests, served at
 * /side-quests/<slug>. They are not numbered and are not experiments (no showcase tab, no
 * experiment number); the home page's Side quests section shows them as cards.
 */
const SQ_DIR = path.join(process.cwd(), "content", "side-quests");

export type PageKind = "experiment" | "side-quest";

export type ExperimentMeta = {
  slug: string;
  /** Which collection it belongs to (and so its address: /experiments/... or /side-quests/...). */
  kind: PageKind;
  title: string;
  /** One sentence: what you do and what you see. */
  summary: string;
  area: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  /** Optional date of the last substantial update, shown as "Updated Mon YYYY". */
  updated?: string;
  color: KitColor;
  /** "You'll need" list on the card. */
  needs: string[];
  /** Registered demo id shown on the home card. */
  demo?: string;
  /** Pin this experiment as the first card on the home page. */
  featured?: boolean;
  /** Authored sample content, not real work. Shown as a visible tag. */
  sample?: boolean;
  /** Still in progress (results not final). Shown as a visible tag. */
  wip?: boolean;
  /** A short claim shown as a solid badge on the page header and the home page. */
  headline?: string;
  /** Tooltip for the headline badge: the basis of the claim. */
  headlineNote?: string;
  draft?: boolean;
  links?: { label: string; href: string }[];
  /**
   * The short version, shown in a collapsible box just below the page's first demo: two to four
   * points, each a short label ("Result") and one or two sentences. **Bold** marks key numbers.
   */
  tldr?: { label: string; text: string }[];
  /** A few topics or tools, shown on a side quest's card (side quests only; defaults to the area). */
  tags?: string[];
  /** A short line for a side quest's card (side quests only; defaults to the summary). */
  blurb?: string;
  /**
   * GitHub link for this project: its own repo (frontmatter `github:`), or else
   * its source inside this site's repo (site.config `sourceRepo`).
   */
  github?: string;
  /**
   * Experiment number: frontmatter `number:` pins one to that slot; the rest fill the
   * remaining slots oldest-first, so numbers stay stable as experiments are added.
   */
  number: number;
};

export type Experiment = ExperimentMeta & { body: string };

const COLORS: KitColor[] = ["sun", "cobalt", "tomato", "mint", "bubble"];

type Parsed = Experiment & { _pin?: number; _hasColor: boolean };

function parseFile(dir: string, file: string, kind: PageKind): Parsed {
  const where = `content/${kind === "experiment" ? "experiments" : "side-quests"}/${file}`;
  const { data, content } = matter(fs.readFileSync(path.join(dir, file), "utf8"));
  for (const key of ["title", "summary", "area", "date"]) {
    if (!data[key]) throw new Error(`${where}: missing frontmatter "${key}"`);
  }
  if (data.color && !isKitColor(data.color)) {
    throw new Error(`${where}: color must be one of ${COLORS.join(", ")}`);
  }
  if (data.github && !/^https:\/\/github\.com\/[^/]+\/[^/]+/.test(String(data.github))) {
    throw new Error(`${where}: github must be a repository URL like https://github.com/you/repo`);
  }
  if (data.number !== undefined && !(Number.isInteger(data.number) && data.number > 0)) {
    throw new Error(`${where}: number must be a positive whole number`);
  }
  if (data.tldr !== undefined) {
    const ok =
      Array.isArray(data.tldr) &&
      data.tldr.length >= 2 &&
      data.tldr.length <= 4 &&
      data.tldr.every((t: unknown) => !!t && typeof (t as { label?: unknown }).label === "string" && typeof (t as { text?: unknown }).text === "string");
    if (!ok) throw new Error(`${where}: tldr must be 2 to 4 items, each with a label and a text`);
  }
  const toDay = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));
  const date = toDay(data.date);
  const updated = data.updated ? toDay(data.updated) : undefined;
  if (updated && updated < date) throw new Error(`${where}: updated (${updated}) is before date (${date})`);
  if (data.tags !== undefined && !(Array.isArray(data.tags) && data.tags.every((t: unknown) => typeof t === "string"))) {
    throw new Error(`${where}: tags must be a list of words`);
  }
  return {
    slug: file.replace(/\.mdx$/, ""),
    kind,
    title: String(data.title),
    summary: String(data.summary),
    area: String(data.area),
    date,
    updated,
    color: (data.color as KitColor | undefined) ?? "sun",
    needs: Array.isArray(data.needs) ? data.needs.map(String) : [],
    demo: data.demo ? String(data.demo) : undefined,
    featured: Boolean(data.featured),
    sample: Boolean(data.sample),
    wip: Boolean(data.wip),
    headline: data.headline ? String(data.headline) : undefined,
    headlineNote: data.headlineNote ? String(data.headlineNote) : undefined,
    draft: Boolean(data.draft),
    links: Array.isArray(data.links) ? data.links : undefined,
    tags: Array.isArray(data.tags) ? data.tags.map(String) : undefined,
    blurb: data.blurb ? String(data.blurb) : undefined,
    tldr: Array.isArray(data.tldr) ? (data.tldr as { label: string; text: string }[]).map((t) => ({ label: String(t.label), text: String(t.text) })) : undefined,
    github: data.github ? String(data.github) : sourceLink(file),
    number: 0,
    _pin: data.number as number | undefined,
    body: content,
    _hasColor: Boolean(data.color),
  };
}

const mdxFiles = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".mdx") && !f.startsWith("_")) : []);

function readAll(): Experiment[] {
  const items = mdxFiles(DIR).map((file) => parseFile(DIR, file, "experiment"));

  const visible = items.filter((p) => !p.draft || process.env.NODE_ENV === "development");
  const byAge = [...visible].sort((a, b) => a.date.localeCompare(b.date) || a.slug.localeCompare(b.slug));

  // Pinned experiments take their slot; the others fill the free slots oldest-first.
  const slots: (typeof byAge)[number][] = new Array(byAge.length);
  for (const p of byAge.filter((p) => p._pin !== undefined)) {
    const at = p._pin! - 1;
    if (at >= byAge.length) throw new Error(`content/experiments/${p.slug}.mdx: number ${p._pin} is past the last experiment (${byAge.length})`);
    if (slots[at]) throw new Error(`content/experiments/${p.slug}.mdx: number ${p._pin} is already taken by ${slots[at].slug}`);
    slots[at] = p;
  }
  const rest = byAge.filter((p) => p._pin === undefined);
  for (let i = 0; i < slots.length; i++) if (!slots[i]) slots[i] = rest.shift()!;

  slots.forEach((p, i) => {
    p.number = i + 1;
    // Experiments without an explicit color take the next one in the kit's cycle.
    if (!p._hasColor) p.color = COLORS[i % COLORS.length];
  });
  return slots.map(({ _hasColor, _pin, ...rest }) => rest);
}

/** Fallback GitHub link: the experiment's MDX file in this site's own repository. */
function sourceLink(file: string): string | undefined {
  const repo = site.sourceRepo.replace(/\/+$/, "");
  if (!repo) return undefined;
  return `${repo}/blob/${site.sourceBranch}/content/experiments/${file}`;
}

function readSideQuestPages(): Experiment[] {
  const items = mdxFiles(SQ_DIR)
    .map((file) => parseFile(SQ_DIR, file, "side-quest"))
    .filter((p) => !p.draft || process.env.NODE_ENV === "development")
    .sort((a, b) => (b.updated ?? b.date).localeCompare(a.updated ?? a.date) || a.slug.localeCompare(b.slug));
  const experimentSlugs = new Set(readAll().map((e) => e.slug));
  return items.map(({ _hasColor, _pin, ...rest }, i) => {
    if (experimentSlugs.has(rest.slug)) throw new Error(`content/side-quests/${rest.slug}.mdx: an experiment already uses the slug "${rest.slug}"`);
    return { ...rest, color: _hasColor ? rest.color : COLORS[i % COLORS.length] };
  });
}

/** Side quests that have a full write-up page, newest first. */
export function getSideQuestPages(): Experiment[] {
  return readSideQuestPages();
}

export function getSideQuestPage(slug: string): Experiment | undefined {
  return readSideQuestPages().find((e) => e.slug === slug);
}

/** The address of an experiment or side quest page. */
export const pageHref = (e: Pick<ExperimentMeta, "kind" | "slug">) => `/${e.kind === "experiment" ? "experiments" : "side-quests"}/${e.slug}`;

/** All experiments in kit order (Experiment 01 first). */
export function getExperiments(): Experiment[] {
  return readAll();
}

export function getExperiment(slug: string): Experiment | undefined {
  return readAll().find((p) => p.slug === slug);
}

export function toMeta({ body, ...meta }: Experiment): ExperimentMeta {
  return meta;
}

// Non-breaking spaces keep "Dec 2023" and "Updated Dec 2026" whole; a line can wrap only at the "·".
const month = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short", year: "numeric" }).replace(/ /g, "\u00a0");

/** "Dec 2023", or "Dec 2023 · Updated Dec 2026" when the experiment has an `updated` date. */
export function dateLine(e: Pick<ExperimentMeta, "date" | "updated">): string {
  return e.updated ? `${month(e.date)} · Updated\u00a0${month(e.updated)}` : month(e.date);
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}
