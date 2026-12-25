# Maintaining the cube solver (experiment "cubenet")

The live solver, search tree and architecture animation run a network exported from the Rubiks project; nothing in `public/models/cubenet/` is edited by hand.

- **Re-export after retraining** (from the Rubiks folder):
  - `.venv\Scripts\python.exe scripts\export_web.py --checkpoint runs/main --out <portfolio folder>\public\models\cubenet` writes one small ONNX graph per size (2-5), **one shared `cubenet.weights` file** that every graph references (one network for all sizes), the cube tables, golden outputs and reference solves, and `manifest.json`. It refuses to write a model that disagrees with PyTorch.
  - `.venv\Scripts\python.exe scripts\export_web_showcase.py --out <same folder>` writes `showcase.json`: verified 4x4/5x5 warm-up scrambles (solved by the same network at the browser's settings) and benchmark replays from the H100 runs, with the network's readings along each solution.
  - Then `scripts\export_web_showcase_extra.py --out <same folder>` (5x5 and first 6x6 benchmark) and `scripts\export_web_showcase_big.py --out <same folder>` (6x6 #42, 8x8 #1, `cube_n8.json`).
  - `arch.json` (the architecture animation's activations) comes from `Rubiks/portfolio/tokenization/data.json`.
- **Runtime:** `onnxruntime-web` is copied into `public/ort/` by `scripts/copy-ort.mjs` before `dev` and `build` (git-ignored). The worker uses WebGPU when the browser has it, else multi-threaded WASM, which needs the cross-origin isolation headers in `next.config.ts`. iPhones and iPads always use the CPU path: Safari's WebGPU killed the tab mid-search in testing.
- **URL switches:** `?cubetest` runs the self-test (largest difference from Python and whether each reference solve is identical, printed to the console and left in `window.__cubeSelfTest`); `?cubecpu` / `?cubegpu` force a backend; `&threads=N` sets the CPU thread count.
- **Phone testing on the home network:** `npm run dev:lan` serves HTTPS on all interfaces with the self-signed certificate in `certificates/` (git-ignored); phones need HTTPS for WebGPU and threads.
