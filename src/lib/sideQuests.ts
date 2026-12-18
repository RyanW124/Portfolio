import { sideQuests as raw } from "../../content/side-quests";
import { getSideQuestPages, pageHref } from "./projects";
import type { KitColor } from "./colors";

/**
 * A card in the home page's Side quests section. Two kinds feed it: entries in
 * content/side-quests.ts (a card with outside links), and side quests with a full write-up in
 * content/side-quests/*.mdx (a card built from the page's frontmatter that links to the page).
 */
export type SideQuest = {
  name: string;
  /** One sentence: what it is or does. */
  blurb: string;
  /** Year it was made, or started if `until` is set. */
  year: number;
  /** Last year worked on, for multi-year projects: shown as "2023–2025". */
  until?: number;
  /** A few tools or topics, e.g. ["PyTorch", "FastAPI"]. Keep it to three or four. */
  tags?: string[];
  /** GitHub, Demo, Write-up, Video... The first link also makes the name clickable (when there is no page). */
  links?: { label: string; href: string }[];
  /** No longer maintained: shown with an "Archived" tag. */
  archived?: boolean;
  /** Set for side quests with a write-up: the page's address, which the name and a "Read the write-up" button link to. */
  page?: string;
  /** The page's kit colour, for the card's top stripe. */
  color?: KitColor;
};

for (const q of raw) {
  const where = `content/side-quests.ts: "${q.name}"`;
  if (!q.name || !q.blurb) throw new Error(`${where}: name and blurb are required`);
  if (!Number.isInteger(q.year) || q.year < 1990 || q.year > 2100) throw new Error(`${where}: year must be a year like 2025`);
  if (q.until !== undefined && (!Number.isInteger(q.until) || q.until < q.year)) throw new Error(`${where}: until must be a year no earlier than year`);
  if (q.page) throw new Error(`${where}: a side quest with a page is an MDX file in content/side-quests/, not an entry here`);
  for (const l of q.links ?? []) {
    if (!l.label || !/^https?:\/\//.test(l.href)) throw new Error(`${where}: each link needs a label and an http(s) href`);
  }
}

/** Every side quest card, newest first (by last year worked on, then start year). */
export function getSideQuests(): SideQuest[] {
  const fromPages: SideQuest[] = getSideQuestPages().map((e) => {
    const year = Number(e.date.slice(0, 4));
    const last = Number((e.updated ?? e.date).slice(0, 4));
    return {
      name: e.title,
      blurb: e.blurb ?? e.summary,
      year,
      until: last > year ? last : undefined,
      tags: e.tags ?? [e.area],
      links: [...(e.github ? [{ label: "GitHub", href: e.github }] : []), ...(e.links ?? [])],
      page: pageHref(e),
      color: e.color,
    };
  });
  return [...fromPages, ...raw].sort(
    (a, b) => (b.until ?? b.year) - (a.until ?? a.year) || b.year - a.year || Number(!!b.page) - Number(!!a.page) || a.name.localeCompare(b.name),
  );
}

export const yearSpan = (q: SideQuest) => (q.until && q.until !== q.year ? `${q.year}–${q.until}` : String(q.year));
