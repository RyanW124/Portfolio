/**
 * Loads the anime recommender in the browser: fetches the exported files from
 * public/models/animerec in parallel and builds the model once (math.ts holds all the
 * inference, so the Node test runs the same code).
 */
import { buildAnimeRec } from "./math";
import type { AnimeRec, CatalogueJson, MapJson, ModelJson, PresetsJson, Results } from "./math";

export type { AnimeRec, Entry, Metrics, ModelName, Rec, Results, Show, Status } from "./math";

const cache = new Map<string, Promise<AnimeRec>>();
const resultsCache = new Map<string, Promise<Results>>();

async function get(url: string): Promise<Response> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r;
}
const json = <T>(url: string) => get(url).then((r) => r.json() as Promise<T>);

/**
 * Just the offline results (results.json, about 2 KB), for the pipeline explainer: cached on its
 * own so that demo never downloads the 3 MB model, and shared with loadAnimeRec.
 */
export function loadResults(base = "/models/animerec"): Promise<Results> {
  const root = base.replace(/\/+$/, "");
  let p = resultsCache.get(root);
  if (!p) {
    p = json<Results>(`${root}/results.json`);
    p.catch(() => resultsCache.delete(root));
    resultsCache.set(root, p);
  }
  return p;
}

/** The recommender, built once per base path; a failed load is forgotten so it can be retried. */
export function loadAnimeRec(base = "/models/animerec"): Promise<AnimeRec> {
  const root = base.replace(/\/+$/, "");
  let p = cache.get(root);
  if (!p) {
    p = Promise.all([
      json<CatalogueJson>(`${root}/catalogue.json`),
      json<ModelJson>(`${root}/model.json`),
      get(`${root}/model.bin`).then((r) => r.arrayBuffer()),
      json<MapJson>(`${root}/map.json`),
      json<PresetsJson>(`${root}/presets.json`),
      loadResults(root),
    ]).then(([catalogue, model, bin, map, presets, results]) =>
      buildAnimeRec({ catalogue, model, bin, map, presets, results }),
    );
    p.catch(() => cache.delete(root));
    cache.set(root, p);
  }
  return p;
}
