# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router), TypeScript, Tailwind CSS, MDX for project pages. Pinned by the user's brief.

## Users

Primary: research and engineering hiring panels at AI labs (research scientist / research engineer roles), and recruiters and engineers screening new-grad machine learning engineer candidates. They arrive from a résumé or application link, skim for minutes, and decide whether the candidate thinks rigorously and can ship working ML systems.

## Product Purpose

A personal ML portfolio of approachable projects and demos (the user steered away from a formal "research lab" register toward a friendlier one). It shows how the owner reasons about models through write-ups that carry math, figures and interactive demos, so a reviewer can probe the work, not only read claims about it. Success: a reviewer opens one project, plays with its demo, and leaves believing the candidate understands what they built.

## Positioning

The work is demonstrated, not summarized: each project page embeds a live, manipulable visualization of the mechanism it studies. A template portfolio of cards and badges cannot copy that without doing the research.

## Operating Context

Read on laptops during application review and on phones from a link in a message or résumé. Readers compare against many other candidates in one sitting.

## Capabilities and Constraints

- Project pages authored in MDX with equations (KaTeX), figures and embedded interactive React demos.
- Adding a project means adding one MDX file (plus optional demo component registered once); existing frontend components are not edited.
- Responsive, accessible interactions (keyboard operable demos, reduced-motion respected).
- Research area focus: general ML for now (inferred from user answer "generic ml").

## Brand Commitments

None yet. The owner's name is not provided; a placeholder name is used until supplied.

## Evidence on Hand

None. All projects, results and the bio are placeholders authored for layout and demo fidelity, and must be labeled as such on the site. Do not present any figure, publication, affiliation or metric as real.

## Product Principles

1. Show the mechanism working before describing it.
2. Rigor over polish: equations, ablations and honest limitations are first-class content.
3. A reviewer should reach a working demo within one click of landing.
4. Adding work is cheap: content lives in files, not components.

## Accessibility & Inclusion

WCAG 2.2 AA target: keyboard-operable demos, visible focus, sufficient contrast, reduced-motion respected.
