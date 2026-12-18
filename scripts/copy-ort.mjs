// Copies the onnxruntime-web runtime into public/ort so the cube solver's worker can
// load it by URL (the WASM binaries are 15-30 MB and must not go through the bundler).
// Runs before `dev` and `build`; public/ort is generated, so it is git-ignored.
import fs from "node:fs";
import path from "node:path";

const src = path.join(process.cwd(), "node_modules", "onnxruntime-web", "dist");
const dst = path.join(process.cwd(), "public", "ort");
fs.mkdirSync(dst, { recursive: true });
// ort.webgpu.min.mjs (WebGPU, with its 29 MB jsep/asyncify binaries) for desktops, and the CPU-only
// ort.wasm.min.mjs (the plain 15 MB binary) for phones.
const wanted = (f) => f === "ort.webgpu.min.mjs" || f === "ort.wasm.min.mjs" || /^ort-wasm-simd-threaded(\.[a-z]+)?\.(mjs|wasm)$/.test(f);
let n = 0;
for (const f of fs.readdirSync(src).filter(wanted)) {
  const from = path.join(src, f), to = path.join(dst, f);
  const a = fs.statSync(from);
  if (fs.existsSync(to) && fs.statSync(to).size === a.size) continue;
  fs.copyFileSync(from, to);
  n++;
}
// Sizes of the WASM binaries, so the cube solver can show download progress: the files are
// served compressed, so the browser never learns their full size from the response.
const sizes = Object.fromEntries(
  fs.readdirSync(dst).filter((f) => f.endsWith(".wasm")).map((f) => [f, fs.statSync(path.join(dst, f)).size]),
);
fs.writeFileSync(path.join(dst, "manifest.json"), JSON.stringify(sizes, null, 2) + "\n");
console.log(`copy-ort: ${n} file(s) updated in public/ort`);
