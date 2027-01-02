# Ryan Wong's ML Lab

A portfolio of machine learning experiments you can run. Every project is a numbered experiment with a live demo that runs entirely in your browser (no server, no video) and a write-up with the math behind it.

![The home page: experiment 02, a transformer that solves Rubik's cubes, running live next to its description](docs/screenshot.png)

## Experiments

| | Experiment | What you can do |
|---|---|---|
| 01 | **One network for every cube size** | Scramble a 2×2 or 3×3 Rubik's cube and watch a single 2.1M-parameter transformer solve it with beam search, running on WebGPU or WASM in your browser. Replays its recorded solves of full 4×4 to 11×11 scrambles. |
| 02 | **ViT gradients expose uncertainty** | Play with a toy contextual bandit comparing greedy, LinUCB and NeuralUCB, the idea behind ViT-UCB's gradient-based exploration. |
| 03 | **Anime Recommendation** | Pick anime you have seen, or import your MyAnimeList list, and get recommendations from a two-tower network trained on 30 million MyAnimeList list entries, running in your browser next to EASE, with a map of 6,000 shows. |

![Experiment 02's page: a bandit demo with decision regions, a regret chart and the NeuralUCB confidence bonus](docs/screenshot-experiment.png)

## Side quests

Smaller projects, in the home page's Side quests section. Two have a full write-up:

| Side quest | What you can do |
|---|---|
| **Regression tests for agent memory** | Step through a toy example of RegMem checking memory updates against item-linked tests, then explore its MemConflict results by question type. |
| **Where to look inside a looped transformer** | Scrub through every block of every loop in three looped language models and watch where they put the days of the week, then see how reading one of them only at its loop ends can mislead. |

## How it works

- **Live demos, client-side.** Models run in the browser with [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/), using WebGPU when available and multi-threaded WebAssembly otherwise. Smaller demos are plain TypeScript.
- **One MDX file per experiment.** Write-ups live in `content/experiments/` with KaTeX math, figures, charts and embedded demos. Adding a file adds the experiment everywhere: home showcase, contents list, numbering and its own page. Side quests with a write-up use the same format in `content/side-quests/`; card-only side quests are listed in `content/side-quests.ts`.
- **A small design system.** Colors, type and spacing are tokens in `src/app/globals.css`; demos share one set of controls (`src/components/demo/`). See [docs/DESIGN.md](docs/DESIGN.md).

Built with [Next.js](https://nextjs.org/), TypeScript, [Tailwind CSS](https://tailwindcss.com/), [MDX](https://mdxjs.com/) and [KaTeX](https://katex.org/).

## Run it locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
```

`npm run dev` and `npm run build` first copy the ONNX Runtime files into `public/ort/` (see `scripts/copy-ort.mjs`).

## Project structure

```
content/experiments/   one .mdx file per experiment (_template.mdx to start a new one)
public/models/         exported model weights and lookup tables for the demos
src/app/               pages: home and /experiments/[slug]
src/components/        site chrome, MDX components and shared demo controls
src/demos/             interactive demos, registered in src/demos/registry.ts
src/lib/               content loader, color tokens, model and math code
site.config.ts         name, bio, links and other personal settings
docs/                  design notes and maintainer guides
```

## Adding an experiment

1. Copy `content/experiments/_template.mdx` to `content/experiments/<slug>.mdx`. The file name becomes the URL.
2. Fill in the frontmatter (`title`, `summary`, `area`, `date`, and optionally `color`, `needs`, `demo`, `featured`, `wip`, `number`, `github`, `links`).
3. Write the body in MDX. Out of the box you get `$math$`, `<Demo id="..." />`, `<LinePlot />`, `<Figure />`, `<Results>` (a Markdown table in a titled box), `<Try>` and `<Note>`.

A new interactive demo is a component in `src/demos/` plus one line in `src/demos/registry.ts`. Maintainer notes for the cube solver's exported model are in [docs/cubenet.md](docs/cubenet.md).

## Updating the résumé

The résumé is served from Vercel Blob, not from git, so updating it needs no deploy:

```bash
npm run resume                         # upload public/Ryan_Wong_Resume.pdf
npm run resume -- ~/Downloads/new.pdf   # replace it with another PDF, then upload
```

It reads the Blob token from `.env.local`; the new version is live within about 5 minutes.

## License

Released under the [MIT License](LICENSE).
