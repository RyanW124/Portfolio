// Checks src/lib/animerec/malImport.ts (the MAL list import): run `node scripts/test-animerec-import.mjs`.
// Covers username validation, MAL page parsing, newest-first de-duplication, mapping onto the
// catalogue, and the sliding-window rate limiter. Also checks that the user tower reads only
// the 300 most recent entries of a long list.
import fs from "node:fs";
import { SlidingWindowLimiter, USERNAME_RE, clientBucket, newestFirst, parseListPage, toDemoList } from "../src/lib/animerec/malImport.ts";
import { MAX_HISTORY, buildAnimeRec } from "../src/lib/animerec/math.ts";

let failures = 0;
const check = (cond, what) => {
  if (!cond) {
    failures++;
    console.error("FAIL", what);
  }
};

// Usernames.
for (const ok of ["dtarcug", "ab", "A_b-9", "x".repeat(16)]) check(USERNAME_RE.test(ok), `valid username ${ok}`);
for (const bad of ["", "a", "x".repeat(17), "@me", "a b", "../x", "a/b", "é", "a?b", "a%2F"]) check(!USERNAME_RE.test(bad), `invalid username ${JSON.stringify(bad)}`);

// Page parsing.
const page = {
  data: [
    { node: { id: 5114, title: "FMA:B" }, list_status: { status: "completed", score: 10, updated_at: "2024-01-02T00:00:00+00:00" } },
    { node: { id: 1 }, list_status: { status: "plan_to_watch", score: 0, updated_at: "2025-06-01T00:00:00+00:00" } },
    { node: { id: 2 }, list_status: { status: "rewatching", score: 7 } }, // unknown status: skipped
    { node: { id: -3 }, list_status: { status: "completed", score: 7 } }, // bad id: skipped
    { node: { id: 4 }, list_status: { status: "dropped", score: 42, updated_at: "not a date" } }, // score clamped, no date
    { node: { id: 5 } }, // no list status: skipped
    null,
  ],
  paging: {},
};
const got = parseListPage(page);
check(got.length === 3, `parsed 3 entries, got ${got.length}`);
check(got[0].id === 5114 && got[0].status === "completed" && got[0].score === 10 && got[0].updated === Date.parse("2024-01-02T00:00:00Z"), "first entry parsed");
check(got[2].score === 10 && got[2].updated === 0, "score clamped to 10, bad date -> 0");
check(parseListPage(null).length === 0 && parseListPage({ data: "x" }).length === 0, "malformed pages give []");

// Newest first, de-duplicated (newest wins), unknown dates last.
const nf = newestFirst([
  { id: 1, status: "completed", score: 5, updated: 100 },
  { id: 2, status: "completed", score: 6, updated: 0 },
  { id: 1, status: "dropped", score: 2, updated: 300 },
  { id: 3, status: "watching", score: 0, updated: 200 },
]);
check(JSON.stringify(nf.map((e) => e.id)) === "[1,3,2]", `newest first order ${nf.map((e) => e.id)}`);
check(nf[0].status === "dropped", "newest duplicate wins");

// Mapping onto the catalogue.
const byId = new Map([[10, 0], [20, 1]]);
const mapped = toDemoList(
  [
    { id: 20, status: "watching", score: 8, updated: 5 },
    { id: 99, status: "completed", score: 9, updated: 9 },
    { id: 10, status: "on_hold", score: 0, updated: 7 },
  ],
  byId,
);
check(mapped.skipped === 1, "one show outside the catalogue skipped");
check(JSON.stringify(mapped.list) === JSON.stringify([{ i: 0, status: "on_hold", score: 0 }, { i: 1, status: "watching", score: 8 }]), `mapped list ${JSON.stringify(mapped.list)}`);

// Rate limiter: 2 a second and 3 a minute.
const lim = new SlidingWindowLimiter([
  { max: 2, windowMs: 1000 },
  { max: 3, windowMs: 60_000 },
]);
check(lim.take("a", 0) === 0 && lim.take("a", 10) === 0, "first two allowed");
const w1 = lim.take("a", 20);
check(w1 === 980, `third within a second waits 980 ms, got ${w1}`);
check(lim.take("b", 20) === 0, "other keys are independent");
check(lim.take("a", 1000) === 0, "allowed once the second has passed");
const w2 = lim.take("a", 1500);
check(w2 === 58_500, `fourth within a minute waits for the minute window, got ${w2}`);
check(lim.take("a", 60_000) === 0, "allowed after the minute");
// A refused hit is not recorded.
const lim2 = new SlidingWindowLimiter([{ max: 1, windowMs: 1000 }]);
lim2.take("k", 0);
for (let t = 1; t < 1000; t += 100) lim2.take("k", t);
check(lim2.take("k", 1000) === 0, "refused hits do not extend the window");
// Key cap: old keys are pruned.
const lim3 = new SlidingWindowLimiter([{ max: 1, windowMs: 1000 }], 100);
for (let k = 0; k < 500; k++) lim3.take(`ip${k}`, k);
check(lim3.size <= 100, `key cap holds, size ${lim3.size}`);

// wait() records nothing; record() always does.
const lim4 = new SlidingWindowLimiter([{ max: 1, windowMs: 1000 }]);
check(lim4.wait("w", 0) === 0 && lim4.wait("w", 1) === 0, "wait does not record");
lim4.record("w", 5);
check(lim4.wait("w", 10) === 995, "record counts toward the window");

// Client buckets: IPv4 as is, IPv6 by /64.
const B = [
  ["203.0.113.7", "203.0.113.7"],
  [" 203.0.113.7 ", "203.0.113.7"],
  ["::ffff:198.51.100.2", "198.51.100.2"],
  ["2001:db8:aaaa:bbbb:1:2:3:4", "2001:db8:aaaa:bbbb::/64"],
  ["2001:0db8:aaaa:bbbb:ffff::9", "2001:db8:aaaa:bbbb::/64"],
  ["2001:db8::1", "2001:db8:0:0::/64"],
  ["[2001:db8:1:2::5]", "2001:db8:1:2::/64"],
  ["fe80::1%eth0", "fe80:0:0:0::/64"],
  ["::1", "0:0:0:0::/64"],
];
for (const [ip, want] of B) check(clientBucket(ip) === want, `clientBucket(${ip}) = ${clientBucket(ip)}, want ${want}`);
check(clientBucket("2001:db8:aaaa:bbbb:1::") === clientBucket("2001:db8:aaaa:bbbb:9:9:9:9"), "same /64, same bucket");

// The user tower reads only the first MAX_HISTORY entries of a long list.
const dir = "public/models/animerec";
const readJson = (f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
const buf = fs.readFileSync(`${dir}/model.bin`);
const rec = buildAnimeRec({
  catalogue: readJson("catalogue.json"),
  model: readJson("model.json"),
  bin: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  map: readJson("map.json"),
  presets: readJson("presets.json"),
  results: readJson("results.json"),
});
check(MAX_HISTORY === 300, "MAX_HISTORY is 300");
const long = Array.from({ length: 450 }, (_, i) => ({ i, status: "completed", score: (i % 10) + 1 }));
const uLong = rec.userVector(long);
const uHead = rec.userVector(long.slice(0, MAX_HISTORY));
check(uLong && uHead && uLong.every((v, d) => v === uHead[d]), "user vector of a 450-entry list = that of its first 300");
const t = performance.now();
const recs = rec.recommend(long, "two_tower", 24);
const ms = performance.now() - t;
check(recs.length === 24 && recs.every((r) => r.i >= 450), "long-list picks exclude every listed show");
console.log(`450-entry list: two-tower in ${ms.toFixed(1)} ms`);

if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log("all import checks passed");
