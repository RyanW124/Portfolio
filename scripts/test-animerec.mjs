// Checks src/lib/animerec/math.ts against the exported model: run `node scripts/test-animerec.mjs`.
// Builds the recommender from public/models/animerec through the same buildAnimeRec the site
// uses, then compares every preset's top 10 with scripts/animerec-check.json (computed in NumPy
// from the same quantised arrays) for the two-tower and EASE models, allowing at most one
// differing id per list for float noise. scripts/animerec-mixed.json (scripts/animerec-mixed-ref.py)
// adds lists with every status and unscored entries: user vectors must match to 1e-5. Also checks
// erf, search, empty lists, determinism and the EASE fallback.
import fs from "node:fs";
import { buildAnimeRec, erf } from "../src/lib/animerec/math.ts";

let failures = 0;
const check = (cond, what) => {
  if (!cond) {
    failures++;
    console.error("FAIL", what);
  }
};

const dir = "public/models/animerec";
const readJson = (f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
const buf = fs.readFileSync(`${dir}/model.bin`);
const t0 = performance.now();
const rec = buildAnimeRec({
  catalogue: readJson("catalogue.json"),
  model: readJson("model.json"),
  bin: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  map: readJson("map.json"),
  presets: readJson("presets.json"),
  results: readJson("results.json"),
});
console.log(`built in ${(performance.now() - t0).toFixed(0)} ms: ${rec.shows.length} shows, ${rec.genreNames.length} genres`);

// erf against reference values (|err| < 1e-6).
const ERF = [[0, 0], [0.1, 0.1124629160182849], [0.5, 0.5204998778130465], [1, 0.8427007929497149], [-1.5, -0.9661051464753108], [2, 0.9953222650189527], [3.5, 0.9999992569016276]];
for (const [x, y] of ERF) check(Math.abs(erf(x) - y) < 1e-6, `erf(${x}) = ${erf(x)}, want ${y}`);

// Catalogue basics.
check(rec.shows.length === 6000 && rec.byId.size === 6000, "6000 shows, unique ids");
check(rec.map.length === 12000 && rec.map.every((v) => v >= 0 && v <= 1), "map is 6000 points in [0, 1]");
check(rec.shows.every((s) => s.name === (s.en || s.title)), "name = en || title");
check(rec.shows.every((s) => s.img === "" || s.img.startsWith("/mal-img/")), "covers are same-origin");
check(rec.presets.length === 5 && rec.presets.every((p) => p.entries.length === 5), "five presets of five shows");
check(rec.results.warm.two_tower && rec.results.cold, "results has warm and cold");

// Presets against the NumPy reference.
const ref = JSON.parse(fs.readFileSync("scripts/animerec-check.json", "utf8"));
const idOf = (r) => rec.shows[r.i].id;
for (const p of rec.presets) {
  for (const model of ["two_tower", "ease"]) {
    const want = ref[p.name]?.[model];
    check(Array.isArray(want), `reference for ${p.name} / ${model}`);
    if (!want) continue;
    const t = performance.now();
    const recs = rec.recommend(p.entries, model, 10);
    const ms = performance.now() - t;
    const got = recs.map(idOf);
    const missing = want.filter((id) => !got.includes(id));
    const same = got.every((id, k) => id === want[k]);
    const tag = `${p.name.padEnd(20)} ${model.padEnd(9)}`;
    console.log(`${tag} ${same ? "exact" : `${missing.length} differ`} (${ms.toFixed(1)} ms)`);
    if (!same) {
      console.log(`  got  ${got.join(" ")}`);
      console.log(`  want ${want.join(" ")}`);
    }
    check(missing.length <= 1, `${tag} top 10 differs by ${missing.length}`);
    const listed = new Set(p.entries.map((e) => e.i));
    check(recs.every((r) => !listed.has(r.i)), `${tag} excludes listed shows`);
    check(recs.every((r) => r.because !== null && listed.has(r.because)), `${tag} because is a list entry`);
    check(recs.every((r, k) => k === 0 || recs[k - 1].score >= r.score), `${tag} sorted by score`);
  }
}

// Mixed statuses and scores (watching, on hold, dropped, plan to watch, unscored) against NumPy.
const mixed = JSON.parse(fs.readFileSync("scripts/animerec-mixed.json", "utf8"));
for (const [name, m] of Object.entries(mixed)) {
  const entries = m.entries.map((e) => ({ i: rec.byId.get(e.id), status: e.status, score: e.score }));
  check(entries.every((e) => e.i !== undefined), `${name}: every show is in the catalogue`);
  const u = rec.userVector(entries);
  const diff = u ? Math.max(...m.user_vector.map((v, d) => Math.abs(v - u[d]))) : Infinity;
  check(diff < 1e-5, `${name}: user vector differs from NumPy by ${diff}`);
  for (const [model, k] of [["two_tower", 20], ["ease", 10]]) {
    const got = rec.recommend(entries, model, k).map(idOf);
    const missing = m[model].filter((id) => !got.includes(id));
    console.log(`${name.padEnd(20)} ${model.padEnd(9)} ${missing.length ? `${missing.length} differ` : "same set"} (max |u| diff ${diff.toExponential(1)})`);
    check(missing.length <= 1, `${name} / ${model}: top ${k} differs by ${missing.length}`);
  }
}

// Empty list, determinism, user vector.
check(rec.recommend([], "two_tower").length === 0 && rec.recommend([], "ease").length === 0, "recommend([]) == []");
check(rec.userVector([]) === null, "userVector([]) == null");
const p0 = rec.presets[0].entries;
const a = JSON.stringify(rec.recommend(p0, "two_tower", 50));
check(a === JSON.stringify(rec.recommend([...p0].reverse(), "two_tower", 50)), "two-tower ignores entry order");
check(a === JSON.stringify(rec.recommend(p0, "two_tower", 50)), "two-tower deterministic");
check(JSON.stringify(rec.recommend(p0, "ease", 50)) === JSON.stringify(rec.recommend(p0, "ease", 50)), "EASE deterministic");
const u = rec.userVector(p0);
check(u && Math.abs(Math.hypot(...u) - 1) < 1e-5, "user vector is unit length");
check(rec.recommend(p0, "two_tower", 300).length === 300, "k = 300 works");
// A dropped show should not lift its neighbours as much as a completed 10 does.
const aot = rec.byId.get(16498);
const liked = rec.recommend([{ i: aot, status: "completed", score: 10 }], "two_tower", 20);
const dropped = rec.recommend([{ i: aot, status: "dropped", score: 2 }], "two_tower", 20);
check(JSON.stringify(liked) !== JSON.stringify(dropped), "status and score change the two-tower output");
const fb = rec.recommend([{ i: aot, status: "plan_to_watch", score: 0 }], "ease");
check(fb.length > 0 && fb.every((r) => r.score === 0 && r.because === null), "EASE with no positive entries falls back to popularity (score 0, no because)");
// Inherited object keys are not statuses.
check(rec.recommend([{ i: 0, status: "constructor", score: 5 }, ...p0], "two_tower", 10).length === 10, "an unknown status is ignored, not NaN");

// Similar.
const sim = rec.similar(aot, 10);
check(sim.length === 10 && sim.every((r) => r.i !== aot && r.score <= 1 + 1e-6), "similar excludes the show itself");
console.log("similar to Attack on Titan:", sim.slice(0, 5).map((r) => rec.shows[r.i].name).join(" | "));

// Search.
const names = (q, n = 5) => rec.search(q, n).map((s) => s.name);
const show = (q) => console.log(`search(${JSON.stringify(q)}):`, names(q).join(" | "));
for (const q of ["frieren", "aot", "steins", "death", "kimi no", "shingeki", ""]) show(q);
check(/frieren/i.test(names("frieren", 1)[0]), "frieren finds Frieren first");
check(names("aot", 3).some((n) => /attack on titan/i.test(n)), "aot finds Attack on Titan");
check(names("FRIEREN", 1)[0] === names("frieren", 1)[0], "search is case-insensitive");
check(names("shingeki", 1)[0] === rec.shows[aot].name, "romaji search finds the most popular match");
check(rec.search("", 3).every((s, k, l) => k === 0 || l[k - 1].members >= s.members), "empty query = most popular");
check(rec.search("", 3)[0].members === Math.max(...rec.shows.map((s) => s.members)), "empty query starts with the most listed show");
check(rec.search("zzqqxx").length === 0, "nonsense query finds nothing");
check(rec.search("a", 7).length === 7, "limit is respected");

if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log("all animerec checks passed");
