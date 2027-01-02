/**
 * Server-side health checks for /admin. Server only. Same-origin files (résumé, reports, model
 * files) are checked from the admin's browser instead (src/app/admin/SiteFiles.tsx), because a
 * preview deploy is password-protected against requests from its own server.
 */
import { head } from "@vercel/blob";
import { getExperiments, getSideQuestPages } from "./projects";
import { publicationLinks, publicationsByYear } from "./publications";
import { redis } from "./demoRunStore";
import { RESUME_PATH } from "./resumeBlob";
import { site } from "../../site.config";

export type Status = "ok" | "warn" | "fail";
export type Check = { group: string; name: string; status: Status; detail: string; href?: string };

const TIMEOUT_MS = 6000;
const UA = "rwongml.dev link check";

async function timed<T>(p: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, rej) => (t = setTimeout(() => rej(new Error(`no answer in ${ms / 1000} s`)), ms)))]);
  } finally {
    clearTimeout(t);
  }
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function envChecks(): Check[] {
  const has = (...names: string[]) => names.some((n) => !!process.env[n]);
  const rows: [string, boolean, string][] = [
    ["ADMIN_KEY", has("ADMIN_KEY"), "signs in to this page"],
    ["BLOB_READ_WRITE_TOKEN", has("BLOB_READ_WRITE_TOKEN"), "résumé uploads"],
    ["KV_REST_API_URL / TOKEN", has("KV_REST_API_URL", "UPSTASH_REDIS_REST_URL") && has("KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN"), "counters and this log"],
    ["MAL_CLIENT_ID", has("MAL_CLIENT_ID"), "the recommender's MyAnimeList import"],
  ];
  return rows.map(([name, ok, use]) => ({ group: "Settings", name, status: ok ? "ok" : "fail", detail: ok ? `Set (${use})` : `Missing: ${use} will not work` }));
}

async function redisCheck(): Promise<Check> {
  const r = redis();
  if (!r) return { group: "Services", name: "Upstash Redis", status: "fail", detail: "Not configured" };
  const t0 = Date.now();
  try {
    const pong = await timed(r.ping());
    return { group: "Services", name: "Upstash Redis", status: pong === "PONG" ? "ok" : "warn", detail: `${pong} in ${Date.now() - t0} ms` };
  } catch (e) {
    return { group: "Services", name: "Upstash Redis", status: "fail", detail: errText(e) };
  }
}

async function blobCheck(): Promise<Check> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return { group: "Services", name: "Vercel Blob (résumé)", status: "fail", detail: "Not configured" };
  try {
    const h = await timed(head(RESUME_PATH, { token }));
    const pdf = h.contentType === "application/pdf";
    return { group: "Services", name: "Vercel Blob (résumé)", status: pdf ? "ok" : "warn", detail: `${RESUME_PATH}, ${Math.round(h.size / 1024)} KB, ${h.contentType}` };
  } catch (e) {
    return { group: "Services", name: "Vercel Blob (résumé)", status: "fail", detail: errText(e) };
  }
}

async function malCheck(): Promise<Check> {
  const id = process.env.MAL_CLIENT_ID;
  if (!id) return { group: "Services", name: "MyAnimeList API", status: "fail", detail: "MAL_CLIENT_ID is missing" };
  try {
    const res = await timed(fetch("https://api.myanimelist.net/v2/anime/1?fields=id", { headers: { "X-MAL-CLIENT-ID": id }, cache: "no-store" }));
    if (res.ok) return { group: "Services", name: "MyAnimeList API", status: "ok", detail: "Answering, and the client ID is accepted" };
    return { group: "Services", name: "MyAnimeList API", status: res.status === 401 || res.status === 403 ? "fail" : "warn", detail: `HTTP ${res.status}` };
  } catch (e) {
    return { group: "Services", name: "MyAnimeList API", status: "warn", detail: errText(e) };
  }
}

/** Every external link the site shows: experiment repos and links, publications, and the site's own profile links. */
function externalLinks(): { name: string; href: string }[] {
  const out = new Map<string, string>();
  const add = (name: string, href?: string) => {
    if (href && /^https?:\/\//.test(href) && !out.has(href)) out.set(href, name);
  };
  for (const e of [...getExperiments(), ...getSideQuestPages()]) {
    add(`${e.title}: GitHub`, e.github);
    for (const l of e.links ?? []) add(`${e.title}: ${l.label}`, l.href);
  }
  for (const g of publicationsByYear()) for (const p of g.items) for (const l of publicationLinks(p)) add(`${p.title}: ${l.label}`, l.href);
  for (const l of site.links) add(`Site: ${l.label}`, l.href);
  return [...out].map(([href, name]) => ({ name, href }));
}

async function linkCheck({ name, href }: { name: string; href: string }): Promise<Check> {
  const base = { group: "External links", name, href };
  // LinkedIn answers every automated request with 999, so its result says nothing.
  if (/linkedin\.com/.test(href)) return { ...base, status: "ok", detail: "Not checked (LinkedIn refuses automated requests)" };
  try {
    const go = (method: string) => timed(fetch(href, { method, redirect: "follow", cache: "no-store", headers: { "User-Agent": UA } }));
    let res = await go("HEAD");
    if (res.status === 405 || res.status === 403 || res.status === 501) res = await go("GET");
    if (res.ok) return { ...base, status: "ok", detail: `HTTP ${res.status}` };
    const gone = res.status === 404 || res.status === 410;
    return { ...base, status: gone ? "fail" : "warn", detail: `HTTP ${res.status}${gone ? ": visitors get a dead link" : ""}` };
  } catch (e) {
    return { ...base, status: "warn", detail: errText(e) };
  }
}

export async function runServerChecks(): Promise<Check[]> {
  const [services, links] = await Promise.all([
    Promise.all([redisCheck(), blobCheck(), malCheck()]),
    Promise.all(externalLinks().map(linkCheck)),
  ]);
  return [...envChecks(), ...services, ...links];
}

/** The same-origin files a visitor needs, for the browser-side check. */
export function siteFiles(): { name: string; href: string; type?: string }[] {
  const files: { name: string; href: string; type?: string }[] = [{ name: "Résumé", href: site.resume, type: "application/pdf" }];
  for (const e of [...getExperiments(), ...getSideQuestPages()]) for (const l of e.links ?? []) if (l.href.startsWith("/")) files.push({ name: `${e.title}: ${l.label}`, href: l.href, type: l.href.endsWith(".pdf") ? "application/pdf" : undefined });
  // The model files the demos fetch (public/models). Update when a demo's files change.
  const cube = ["manifest.json", "arch.json", "cubenet.weights", ...[2, 3, 4, 5].map((n) => `cubenet_n${n}.onnx`), ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => `cube_n${n}.json`), ...[4, 5, 6, 7, 8, 9, 10, 11].map((n) => `showcase_n${n}.json`)];
  for (const f of cube) files.push({ name: `Cube solver: ${f}`, href: `/models/cubenet/${f}` });
  for (const f of ["catalogue.json", "map.json", "model.bin", "model.json", "presets.json", "results.json"]) files.push({ name: `Anime recommender: ${f}`, href: `/models/animerec/${f}` });
  return files;
}
