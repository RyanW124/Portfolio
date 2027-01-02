# Maintaining the cube solver (experiment "cubenet")

The live solver, search tree and architecture animation run a network exported from the Rubiks project; nothing in `public/models/cubenet/` is edited by hand.

- **Re-export after retraining** (from the Rubiks folder):
  - `.venv\Scripts\python.exe scripts\export_web.py --checkpoint runs/main --out <portfolio folder>\public\models\cubenet` writes one small ONNX graph per size (2-5), **one shared `cubenet.weights` file** that every graph references (one network for all sizes), the cube tables, golden outputs and reference solves, and `manifest.json`. It refuses to write a model that disagrees with PyTorch.
  - `.venv\Scripts\python.exe scripts\export_web_showcase_shortest.py --out <same folder>` writes the recorded 4x4 to 11x11 solves, one `showcase_n<N>.json` per size (our three shortest, with the network's estimate and its three favourite moves at every step), and the tables `cube_n6.json` to `cube_n11.json`. Every solution is replayed to solved first; `--check` does only that. Reading the network along the paths takes an hour or two on a processor for all sizes; `--sizes` and `--jobs` split it.
  - `arch.json` (the architecture animation's activations) comes from `Rubiks/portfolio/tokenization/data.json`.
- **Runtime:** `onnxruntime-web` is copied into `public/ort/` by `scripts/copy-ort.mjs` before `dev` and `build` (git-ignored). The worker uses WebGPU when the browser has it, else multi-threaded WASM, which needs the cross-origin isolation headers in `next.config.ts`. iPhones and iPads always use the CPU path: Safari's WebGPU killed the tab mid-search in testing.
- **URL switches:** `?cubetest` runs the self-test (largest difference from Python and whether each reference solve is identical, printed to the console and left in `window.__cubeSelfTest`); `?cubecpu` / `?cubegpu` force a backend; `&threads=N` sets the CPU thread count.
- **Phone testing on the home network:** `npm run dev:lan` serves HTTPS on all interfaces with the self-signed certificate in `certificates/` (git-ignored); phones need HTTPS for WebGPU and threads.
