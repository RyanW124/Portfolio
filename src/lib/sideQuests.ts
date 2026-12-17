import { sideQuests as raw } from "../../content/side-quests";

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
  /** GitHub, Demo, Write-up, Video... The first link also makes the name clickable. */
  links?: { label: string; href: string }[];
  /** No longer maintained: shown with an "Archived" tag. */
  archived?: boolean;
};

for (const q of raw) {
  const where = `content/side-quests.ts: "${q.name}"`;
  if (!q.name || !q.blurb) throw new Error(`${where}: name and blurb are required`);
  if (!Number.isInteger(q.year) || q.year < 1990 || q.year > 2100) throw new Error(`${where}: year must be a year like 2025`);
  if (q.until !== undefined && (!Number.isInteger(q.until) || q.until < q.year)) throw new Error(`${where}: until must be a year no earlier than year`);
  for (const l of q.links ?? []) {
    if (!l.label || !/^https?:\/\//.test(l.href)) throw new Error(`${where}: each link needs a label and an http(s) href`);
  }
}

/** Side quests, newest first (by last year worked on, then start year). */
export const sideQuests: SideQuest[] = [...raw].sort(
  (a, b) => (b.until ?? b.year) - (a.until ?? a.year) || b.year - a.year || a.name.localeCompare(b.name),
);

export const yearSpan = (q: SideQuest) => (q.until && q.until !== q.year ? `${q.year}–${q.until}` : String(q.year));
