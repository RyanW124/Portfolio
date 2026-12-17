import type { SideQuest } from "../src/lib/sideQuests";

/**
 * Smaller projects shown in the "Side quests" section of the home page, in any order
 * (the page sorts newest first). While it is empty the section shows an "empty for now" card.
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
