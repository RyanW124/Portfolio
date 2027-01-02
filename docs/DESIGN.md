---
name: ML Experiment Kit
description: A personal ML portfolio laid out as a printed science kit; every project is a numbered experiment card you can run on the spot.
colors:
  board: "#fffdf7"
  paper: "#ffffff"
  ink: "#1b2440"
  ink-hover: "#2b3760"
  ink-soft: "#4a5372"
  ink-faint: "#c9cedc"
  code-text: "#f3f4f8"
  sun: "#ffc93c"
  cobalt: "#2457e0"
  tomato: "#ff5a47"
  tomato-hover: "#ff7363"
  mint: "#3dbe8b"
  bubble: "#ff8fb1"
  sun-tint: "#fff3cf"
  cobalt-tint: "#e3ebff"
  tomato-tint: "#ffe3de"
  mint-tint: "#ddf5ea"
  bubble-tint: "#ffe6ee"
  trend-good: "#167a52"
  trend-bad: "#c2321f"
  plot-red: "#e8442f"
  plot-mint: "#1f9a6a"
  plot-sun: "#c98f00"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 1.6rem + 3.2vw, 4.25rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.02em"
    fontVariation: "\"wdth\" 92"
  title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2rem, 1.5rem + 1.8vw, 3rem)"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.02em"
    fontVariation: "\"wdth\" 92"
  headline:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  subhead:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  card-title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.45rem"
    fontWeight: 700
    lineHeight: 1.25
  lede:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "\"kern\""
  prose:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.7
  label:
    fontFamily: "Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 700
    lineHeight: 1.25
  readout:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "1.02rem"
    fontWeight: 500
    lineHeight: 1.25
    fontFeature: "\"tnum\""
  code:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  code: "4px"
  kit: "6px"
  pill: "9999px"
spacing:
  gap-sm: "8px"
  gap-md: "12px"
  gutter: "20px"
  gutter-wide: "32px"
  section: "112px"
  container: "1344px"
  measure: "68ch"
components:
  button-go:
    backgroundColor: "{colors.tomato}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  button-go-hover:
    backgroundColor: "{colors.tomato-hover}"
  button-plain:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  button-plain-hover:
    backgroundColor: "{colors.sun-tint}"
  link-pill-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  link-pill-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  link-pill:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  link-pill-hover:
    backgroundColor: "{colors.sun-tint}"
  segmented:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "3px"
    height: "40px"
  segmented-option-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "0 12px"
  state-pill:
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "28px"
  experiment-card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.kit}"
  experiment-panel-cobalt:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.paper}"
    padding: "32px"
  experiment-panel-sun:
    backgroundColor: "{colors.sun}"
    textColor: "{colors.ink}"
    padding: "32px"
  experiment-tab:
    rounded: "{rounded.kit}"
    padding: "12px 16px"
  demo-control-bar:
    backgroundColor: "{colors.board}"
    padding: "12px 16px"
  try-card:
    backgroundColor: "{colors.sun-tint}"
    rounded: "{rounded.kit}"
    padding: "16px 20px"
  code-block:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.code-text}"
    typography: "{typography.code}"
    rounded: "{rounded.kit}"
    padding: "16px 20px"
---

# Design System: ML Experiment Kit

## Overview

**Creative North Star: "The Experiment Kit"**

The site is a printed science kit for curious people. A warm-white board holds cards outlined in thick navy ink, and each experiment is printed in one saturated color that floods its whole panel. Nothing floats: a panel is a panel because it has an ink outline, not because it casts a shadow. Controls are chunky pills you would expect on a kit's instruction sheet, and the one tomato button in each demo is the thing you press to make the model learn.

The register is friendly and hands-on rather than research-lab formal. Display type is a slightly condensed, heavy grotesque (Bricolage Grotesque at width 92); reading text is Atkinson Hyperlegible Next, chosen for legibility; JetBrains Mono appears where digits must hold still (step counters, losses, slider outputs) and in code. The work leads and the chrome recedes: the first viewport is one experiment card with its live demo, not a hero.

The world refuses generic SaaS surfaces, gradient backgrounds, soft rounded card grids, drop shadows and gratuitous animation. Motion is limited to short state transitions (150 to 200ms), and the global reduced-motion rule collapses every animation and transition.

**Key Characteristics:**
- Warm-white board (#fffdf7) with white paper cards; navy ink (#1b2440) for every outline and all text.
- One kit color per experiment, filling its panel edge to edge; tints of the same color for supporting surfaces.
- Flat: 3px ink outlines declare structure; there are no elevation shadows.
- Two shapes only: 6px kit corners for panels and cards, full pills for controls and tags.
- Mono digits for live numbers so readouts never jitter.

## Colors

A cool navy ink on a warm paper board, plus five saturated kit colors that each belong to an experiment.

### Primary
- **Tomato Go** (#ff5a47): the action color. Fills the `go` KitButton (Train, Race, Sample), one per demo, with ink text; hover lightens to #ff7363. Also the "bad" StatePill fill and, as `tomato-tint` (#ffe3de), the background of the demo-registry error.

### Secondary (kit colors)
- **Sun** (#ffc93c): experiment panel color; also text selection, the header monogram, the "busy" StatePill and the focused range thumb. Ink text.
- **Cobalt** (#2457e0): experiment panel color; the global focus ring and prose link underline. White text on cobalt panels (the only kit color that takes white).
- **Mint** (#3dbe8b): experiment panel color; the "good" StatePill and the Toggle's on state. Ink text.
- **Bubblegum** (#ff8fb1): experiment panel color. Ink text.
- **Tints** (sun #fff3cf, cobalt #e3ebff, tomato #ffe3de, mint #ddf5ea, bubble #ffe6ee): quiet surfaces in an experiment's color. `sun-tint` is the universal hover fill for paper pills and the Try card background; an experiment's own tint fills its demo slot when it has no live demo.

### Neutral
- **Kit Board** (#fffdf7): page background, theme color and the demo control bar.
- **Paper** (#ffffff): cards, demo plot areas, plain pills.
- **Navy Ink** (#1b2440): all outlines, body text, the selected segment, the About panel and code blocks. Hover on ink pills is #2b3760.
- **Soft Ink** (#4a5372): secondary text, captions, readout labels, list markers.
- **Faint Ink** (#c9cedc): hairline row dividers (1.5px), inline code border, disabled control outline.
- **Trend inks** (good #167a52, bad #c2321f): readout trend arrows only, darkened so they pass contrast on paper.
- **Plot inks**: canvas and SVG charts read raw hex from `src/lib/colors.ts`: cobalt #2457e0 and red #e8442f for the two classes (tints #dce6ff and #ffe0da), with darker strokes for thin lines on white (mint #1f9a6a, sun #c98f00).

### Named Rules
**The One Panel, One Color Rule.** An experiment owns exactly one kit color (`color:` in its MDX frontmatter), and that color fills its whole title panel, its tab and its prev/next card; text on it uses the paired `on` color from `kitColors` (ink everywhere except white on cobalt).

**The One Go Rule.** Tomato fills one button per demo: the `go` variant that starts the model. Every other control is a paper pill.

## Typography

**Display Font:** Bricolage Grotesque (fallback ui-sans-serif, system-ui), loaded with `opsz` and `wdth` axes; every h1 to h3 sets `wdth` 92, -0.02em tracking and balanced wrapping, so headings read heavy and slightly condensed.
**Body Font:** Atkinson Hyperlegible Next (fallback ui-sans-serif, system-ui), for all running text and controls; legibility over personality.
**Label/Mono Font:** JetBrains Mono (fallback ui-monospace) with tabular numerals, via the `.num` class, for live readouts, slider outputs and experiment numbers, and for code.

### Hierarchy
- **Display** (800, fluid 2.5rem to 4.25rem, line-height 0.98): the experiment title in the home card; phones drop to 2.1rem.
- **Title** (800, fluid 2rem to 3rem, line-height 1.02): section headings ("What's in the kit", About); experiment page h1 reaches 3.25rem at lg.
- **Headline** (800, 1.875rem, 1.1): prose h2 in write-ups.
- **Subhead** (700, 1.375rem, 1.2): prose h3.
- **Card Title** (700, 1.45rem, tight): titles in the contents index and prev/next cards (1.4rem).
- **Lede** (400, 1.25rem, 1.5, max 34 to 36ch): one-line summaries under titles.
- **Body** (400, 1.0625rem, 1.6) site-wide; **Prose** (400, 1.125rem, 1.7, 68ch measure) in write-ups.
- **Label** (700, 0.88rem to 0.95rem): buttons, segment options, slider labels; readout labels drop to 0.78rem in soft ink.
- **Readout** (JetBrains Mono 500, 1.02rem, tabular): live step, loss and accuracy values.

### Named Rules
**The Still Digits Rule.** Any number that changes while you watch is set in JetBrains Mono with tabular numerals and padded to a fixed width, so the readout never shifts.

## Layout

A single centered container (max 1344px) with 20px side gutters, widening to 32px from 640px. The home first viewport is one outlined experiment card at full container width, fixed at clamp(540px, 100svh - 210px, 680px) tall from 1024px: a left column of minmax(340px, 36%) in the experiment's color and the live demo on the right. Experiment tabs sit directly under the card, butting into it at -3px so the selected tab reads as attached; on phones they become a two-column grid. Major sections are separated by 112px (`mt-28`); the footer by 96px. Section intros use a two-column grid of minmax(240px, 0.34fr) and 1fr with 48px column gap. Write-ups use a 68ch prose column; demos and wide figures break out past it by up to 180px each side at xl. Breakpoints are Tailwind defaults, used at sm (640px) and lg (1024px).

## Elevation & Depth

The kit is flat. Structure comes from 3px ink outlines and ink dividers, and from color fields, never from shadow or blur. Hover lifts are positional (a tab rises 4px, an arrow nudges 4px right, a button presses down 1px on active), not shadowed.

**Shadow Vocabulary:** none for elevation. The only `box-shadow` in the build is a functional focus ring on the range thumb (`0 0 0 3px` cobalt).

### Named Rules
**The Ink, Not Shadow Rule.** A surface earns separation with a 3px ink outline (`.ink-box`) or an ink divider; nothing in the kit casts a shadow.

## Shapes

Two corner shapes. Panels, cards, tabs, asides and code blocks use the 6px kit corner (`--radius-kit`); every control, tag, badge and readout pill is a full pill or circle. Inline code and the focus outline use 4px. Stroke weights step down by role: 3px for panels, section rules, tabs and range-thumb rims; 2.5px for pills, badges and the dashed "You'll need" rule; 1.5px faint-ink hairlines for list rows and table rows. Dashed ink outlines mark caveats (Note asides) and the "You'll need" divider. Icons are an authored set on a 24px grid with 2.5px round strokes, inlined as SVG.

## Components

### Buttons
Chunky kit pills: 40px tall, 2.5px ink outline, bold 0.95rem label, 16px horizontal padding, optional 16px icon.
- **Go** (tomato, ink text): the demo's primary action, used once per demo; hover #ff7363.
- **Plain** (paper): every other demo control (Reset, Step); hover sun-tint.
- **States:** active presses down 1px (150ms); disabled swaps to a faint-ink outline and soft-ink text with a not-allowed cursor; focus shows the global 3px cobalt outline at 3px offset.
- **Link pills** (44px, 20px padding): paper with sun-tint hover for secondary links (Résumé, profiles, "Read how it works"); ink fill with #2b3760 hover for the single primary contact link.

### Segmented control
A paper pill (40px, 2.5px ink outline, 3px inset) of radio options; the selected option fills ink with paper text, others hover sun-tint. Used for dataset and mode switches. A list of more than seven options (the cube sizes) has 20px corners and breaks into rows where it does not fit.

### Slider and Toggle
The range is a 6px ink track with a white thumb ringed in 3px ink (22px in WebKit); on focus the thumb fills sun with a cobalt ring. The label sits above, bold 0.88rem, with its mono value right-aligned in soft ink. The toggle is a 40 by 24px pill track with a 14px ink knob that slides in 200ms; on fills mint.

### Readouts and pills
A readout is a soft-ink 0.78rem label over a mono value, with an optional trend arrow colored by whether the move is good. The StatePill (28px, 2.5px ink) names the run state with a fill: paper idle, sun busy, mint good, tomato bad. The Sample tag is the same 28px pill outlined in current color, soft ink on paper and the panel's own text color on a kit panel.

### Experiment card (signature)
The home showcase: an `.ink-box` paper card split into a color panel (title led by its tabular experiment number set in the light weight of the same color, lede, dashed "You'll need" rule, sample tag, "Read how it works" pill) and the demo, divided by 3px ink rules. Experiment pages reuse the color header with a 38% meta column, and end with prev/next cards filled in each neighbor's color.

### Experiment tabs
A row of buttons, each filled with its experiment's color, 3px ink outline, 6px corners, mono number plus bold display title. The selected tab drops its top border and grows to join the card; unselected tabs sit 12px lower and rise 4px on hover (200ms, ease-out-expo). Arrow, Home and End keys move between tabs.

### Demo frame
A paper figure: plot area (with an optional 280px side column of linked views on wide screens), then a board-colored control bar of pills behind a 3px ink rule, plus a polite live region that announces status.

### Contents index
An ordered list under a 3px ink rule; each row has a 44px circular number badge filled with the experiment's color (2.5px ink outline), a card title that gains a 3px ink underline on hover, a soft-ink summary, area and date, and an arrow that nudges right.

### Prose asides
**Try this:** sun-tint card, 3px ink outline, 6px corners, flask icon and display label. **Worth knowing (Note):** transparent with a dashed 3px ink outline. Code blocks are ink panels with #f3f4f8 mono text; inline code is paper with a 1.5px faint-ink outline and 4px corners. Tables use a 3px ink header rule and faint 1.5px row rules with tabular numerals. **Results tables** (`<Results title="…" color="…">` around a Markdown table) sit in an ink-outlined box under a title bar, with rows from edge to edge: the bar takes the experiment's kit color on the page's one or two main tables and stays board-colored on the rest. Rows whose first cell is bold get the kit tint; they are the ones to look at.

## Do's and Don'ts

### Do:
- **Do** separate surfaces with the 3px ink outline (`.ink-box`: 3px solid #1b2440, 6px radius).
- **Do** give each experiment one kit color and fill its whole panel with it, using the paired `on` text color from `kitColors`.
- **Do** use the tomato `go` button once per demo, for the action that makes the model run.
- **Do** set live numbers in JetBrains Mono with tabular numerals (`.num`) and pad them to a fixed width.
- **Do** build controls as pills: 40px tall, 2.5px ink outline, paper fill, sun-tint hover.
- **Do** keep motion to 150 to 200ms state transitions and let the global reduced-motion rule stop it.
- **Do** label authored sample content with the Sample tag.

### Don't:
- **Don't** add box-shadows, gradients or blur for depth; the kit is flat ink on paper.
- **Don't** use corner radii other than 6px (panels), 4px (inline code) and full pills (controls).
- **Don't** put a second tomato button in a demo; secondary controls are paper pills.
- **Don't** set white text on any kit color except cobalt.
- **Don't** use JetBrains Mono for running text or headings.
- **Don't** build a hero, intro paragraph and grid of identical tagged project cards; the first viewport is one runnable experiment card.
