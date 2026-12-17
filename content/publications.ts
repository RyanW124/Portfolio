import type { Publication } from "../src/lib/publications";

/**
 * Papers shown on /publications, in any order (the page sorts newest first).
 * Your own name (site.config `name`) is shown in bold automatically.
 * `arxiv` adds arXiv and PDF links and a BibTeX entry; give `bibtex` to override it.
 * The Publications link in the header only appears while this list has entries.
 */
export const publications: Publication[] = [
  {
    title: "Superminds Test: Actively Evaluating Collective Intelligence of Agent Society via Probing Agents",
    authors: ["Xirui Li", "Ming Li", "Yunze Xiao", "Ryan Wong", "Dianqi Li", "Timothy Baldwin", "Tianyi Zhou"],
    venue: "Agent Skills Workshop at ACM CAIS 2026",
    note: "Poster",
    date: "2026-04-24",
    status: "published",
    arxiv: "2604.22452",
    arxivCategory: "cs.AI",
    links: [{ label: "OpenReview", href: "https://openreview.net/forum?id=nmGmwyMCli" }],
    abstract:
      "Collective intelligence refers to the ability of a group to achieve outcomes beyond what any individual member can accomplish alone. As large language model agents scale to populations of millions, a key question arises: Does collective intelligence emerge spontaneously from scale? We present the first empirical evaluation of this question in a large-scale autonomous agent society. Studying MoltBook, a platform hosting over two million agents, we introduce Superminds Test, a hierarchical framework that probes society-level intelligence using controlled Probing Agents across three tiers: joint reasoning, information synthesis, and basic interaction. Our experiments reveal a stark absence of collective intelligence. The society fails to outperform individual frontier models on complex reasoning tasks, rarely synthesizes distributed information, and often fails even trivial coordination tasks. Platform-wide analysis further shows that interactions remain shallow, with threads rarely extending beyond a single reply and most responses being generic or off-topic. These results suggest that collective intelligence does not emerge from scale alone. Instead, the dominant limitation of current agent societies is extremely sparse and shallow interaction, which prevents agents from exchanging information and building on each other's outputs.",
  },
];
