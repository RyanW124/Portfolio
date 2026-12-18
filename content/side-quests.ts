import type { SideQuest } from "../src/lib/sideQuests";

/**
 * Smaller projects shown in the "Side quests" section of the home page, in any order
 * (the page sorts newest first). These are card-only side quests with outside links. A side quest
 * with its own write-up page is instead an MDX file in content/side-quests/ (same format as an
 * experiment, served at /side-quests/<slug>); its card is built from that file.
 * While there are none of either, the section shows an "empty for now" card.
 *
 * Example:
 *   {
 *     name: "Tiny Shakespeare GPT",
 *     blurb: "A character-level transformer trained from scratch on a laptop.",
 *     year: 2024,
 *     tags: ["PyTorch", "Transformers"],
 *     links: [{ label: "GitHub", href: "https://github.com/you/tiny-gpt" }],
 *   },
 */
export const sideQuests: SideQuest[] = [];
