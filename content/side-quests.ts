import type { SideQuest } from "../src/lib/sideQuests";

/**
 * Smaller projects shown in the "Side quests" section of the home page, in any order
 * (the page sorts newest first). The section is hidden while this list is empty.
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
export const sideQuests: SideQuest[] = [
  {
    name: "RegMem",
    blurb:
      "Regression tests for agent memory: every update to a capped memory must pass item-linked tests, which kept exception facts around and raised conditional accuracy by 10 points on MemConflict. CMSC 848N course project with Pranav Kulkarni and Ojas Jagtap.",
    year: 2026,
    tags: ["LLM agents", "Memory", "Qwen3-8B"],
    links: [{ label: "GitHub", href: "https://github.com/RyanW124/RegMem" }],
  },
];
