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

export type ExperimentMeta = {
  slug: string;
  title: string;
  /** One sentence: what you do and what you see. */
  summary: string;
  area: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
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
  draft?: boolean;
  links?: { label: string; href: string }[];
  /**
   * GitHub link for this project: its own repo (frontmatter `github:`), or else
   * its source inside this site's repo (site.config `sourceRepo`).
   */
  github?: string;
  /** Experiment number, assigned oldest-first so numbers stay stable. */
  number: number;
};

export type Experiment = ExperimentMeta & { body: string };

const COLORS: KitColor[] = ["sun", "cobalt", "tomato", "mint", "bubble"];

function readAll(): Experiment[] {
  if (!fs.existsSync(DIR)) return [];
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".mdx") && !f.startsWith("_"));

  const items = files.map((file) => {
    const { data, content } = matter(fs.readFileSync(path.join(DIR, file), "utf8"));
    for (const key of ["title", "summary", "area", "date"]) {
      if (!data[key]) throw new Error(`content/experiments/${file}: missing frontmatter "${key}"`);
    }
    if (data.color && !isKitColor(data.color)) {
      throw new Error(`content/experiments/${file}: color must be one of ${COLORS.join(", ")}`);
    }
    if (data.github && !/^https:\/\/github\.com\/[^/]+\/[^/]+/.test(String(data.github))) {
      throw new Error(`content/experiments/${file}: github must be a repository URL like https://github.com/you/repo`);
    }
    const date = data.date instanceof Date ? data.date.toISOString().slice(0, 10) : String(data.date);
    return {
      slug: file.replace(/\.mdx$/, ""),
      title: String(data.title),
      summary: String(data.summary),
      area: String(data.area),
      date,
      color: (data.color as KitColor | undefined) ?? "sun",
      needs: Array.isArray(data.needs) ? data.needs.map(String) : [],
      demo: data.demo ? String(data.demo) : undefined,
      featured: Boolean(data.featured),
      sample: Boolean(data.sample),
      wip: Boolean(data.wip),
      draft: Boolean(data.draft),
      links: Array.isArray(data.links) ? data.links : undefined,
      github: data.github ? String(data.github) : sourceLink(file),
      number: 0,
      body: content,
      _hasColor: Boolean(data.color),
    };
  });

  const visible = items.filter((p) => !p.draft || process.env.NODE_ENV === "development");
  const byAge = [...visible].sort((a, b) => a.date.localeCompare(b.date) || a.slug.localeCompare(b.slug));
  byAge.forEach((p, i) => {
    p.number = i + 1;
    // Experiments without an explicit color take the next one in the kit's cycle.
    if (!p._hasColor) p.color = COLORS[i % COLORS.length];
  });
  return byAge.map(({ _hasColor, ...rest }) => rest);
}

/** Fallback GitHub link: the experiment's MDX file in this site's own repository. */
function sourceLink(file: string): string | undefined {
  const repo = site.sourceRepo.replace(/\/+$/, "");
  if (!repo) return undefined;
  return `${repo}/blob/${site.sourceBranch}/content/experiments/${file}`;
}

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

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}
