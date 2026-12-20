"""Exports the data behind the "looped transformers" side quest demos (src/demos/loops/).

Reads the per-model result files written by the manifold experiments (evolution_<task>.json and
pca_<task>.json for each model and task) and writes three small JSON files into
src/demos/loops/data/. Nothing here runs a model: it only reshapes saved measurements.

    python scripts/loops-export.py <results_all folder> [out folder]

Needs numpy. Coordinates are stored as integers (thousandths) to keep the files small.
"""
import json, os, sys
from itertools import combinations
import numpy as np

R = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "..", "src", "demos", "loops", "data")
DIR = {"llama": os.path.join("llama-3.2-3b", "standard"), "qwen": "standard", "ouro": "ouro", "huginn": "huginn", "inkling": "inkling"}
NAME = {"llama": "Llama-3.2-3B", "qwen": "Qwen3-4B", "ouro": "Ouro-2.6B", "huginn": "Huginn", "inkling": "Inkling-2-mini"}
TASKS = ["weekdays", "mod7", "age"]
LABELS = {"weekdays": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], "mod7": list("0123456"), "age": list("0123456789")}
# Tightness on weekdays leaves out zero offsets, where the answer repeats the starting day.
WB_FEATURE = {"weekdays": "Answer, nonidentity offsets", "mod7": "Answer", "age": "Answer"}


def load(model, task, kind):
    with open(os.path.join(R, DIR[model], task, f"{kind}_{task}.json"), encoding="utf-8") as f:
        return json.load(f)


def curves(d):
    return d["rings"] if d.get("rings") else d["ordered_curves"]


def passes(d):
    """One entry per loop (every block inside it), or the whole layer stack for a model without loops."""
    return d["within_loops"]["loops"] if "within_loops" in d else [d]


def rank(a):
    _, inv, cnt = np.unique(np.round(a, 9), return_inverse=True, return_counts=True)
    end = np.cumsum(cnt)
    return (end - (cnt - 1) / 2)[inv]


def spearman(a, b):
    return float(np.corrcoef(rank(np.asarray(a, float)), rank(np.asarray(b, float)))[0, 1])


def refs(k):
    i, j = np.triu_indices(k, 1)
    line = (j - i).astype(float)
    return (i, j), line, np.minimum(line, k - line)


def mds2(D):
    """Classical MDS of a distance matrix: 2-D coordinates at unit RMS radius, and the share of centroid variance they hold."""
    n = len(D)
    J = np.eye(n) - 1 / n
    w, v = np.linalg.eigh(-0.5 * J @ (D**2) @ J)
    o = np.argsort(-w)
    w, v = np.clip(w[o], 0, None), v[:, o]
    X = v[:, :2] * np.sqrt(w[:2])
    return X / np.sqrt((X**2).sum(1).mean()), float(w[:2].sum() / w.sum())


def align(X, Y):
    """Rotate or reflect X to lie as close as possible to Y (the picture's orientation is arbitrary)."""
    u, _, vt = np.linalg.svd(X.T @ Y)
    return X @ (u @ vt)


def canonical(X):
    """A fixed orientation for the last depth: first label at the bottom, order running clockwise."""
    a = np.arctan2(X[0, 1], X[0, 0])
    t = -np.pi / 2 - a
    X = X @ np.array([[np.cos(t), np.sin(t)], [-np.sin(t), np.cos(t)]])
    if X[1, 0] > 0:  # second label should sit to the left, so the order runs clockwise from the bottom
        X = X * np.array([-1, 1])
    return X


ints = lambda a: np.round(np.asarray(a) * 1000).astype(int).tolist()
# Four decimals, so a value shown to one or two places rounds the same way as the raw number.
r3 = lambda a: [round(float(x), 4) for x in a]

# ---------------------------------------------------------------- explorer.json
explorer = {"labels": LABELS, "models": {}}
for m in DIR:
    entry = {"name": NAME[m], "tasks": {}}
    for t in TASKS:
        d = load(m, t, "evolution")
        P = passes(d)
        k = len(LABELS[t])
        (i, j), line, cyc = refs(k)
        frames, ev, cy, li, wb, pr = [], [], [], [], [], []
        for p in P:
            A = curves(p)["Answer"]["per_depth"]
            W = curves(p)[WB_FEATURE[t]]["per_depth"]
            G = p["geometry"]["per_depth"]
            for s in range(len(A)):
                D = np.array(A[s]["topology"]["centroid_distances"])
                X, e = mds2(D)
                frames.append(X)
                ev.append(e)
                cy.append(spearman(D[i, j], cyc))
                li.append(spearman(D[i, j], line))
                wb.append(W[s]["within_over_between_rms"])
                pr.append(G[s]["participation_ratio"])
        frames[-1] = canonical(frames[-1])
        for s in range(len(frames) - 2, -1, -1):
            frames[s] = align(frames[s], frames[s + 1])
        entry["loops"] = len(P) if "within_loops" in d else 0
        entry["perLoop"] = len(curves(P[0])["Answer"]["per_depth"])
        entry["tasks"][t] = {"xy": [ints(f) for f in frames], "ev": r3(ev), "cyc": r3(cy), "lin": r3(li), "wb": r3(wb), "pr": r3(pr)}
    explorer["models"][m] = entry

# ---------------------------------------------------------------- shapes.json: the last depth, three tasks side by side
shapes = {}
for m in DIR:
    row = {"name": NAME[m]}
    (i, j), line, cyc = refs(7)
    dist = {}
    for t in TASKS:
        d = load(m, t, "evolution")
        A = curves(passes(d)[-1])["Answer"]["per_depth"]
        D = np.array(A[-1]["topology"]["centroid_distances"])[:7, :7]  # ages: the same seven digits, 0 to 6
        dist[t] = D
        X, e = mds2(D)
        adj = np.mean([D[a, a + 1] for a in range(6)])
        row[t] = {"X": canonical(X), "ev": round(e, 3), "cyc": round(spearman(D[i, j], cyc), 2), "lin": round(spearman(D[i, j], line), 2), "gap": round(float(D[0, 6] / adj), 2)}
    row["age"]["X"] = align(row["age"]["X"], row["mod7"]["X"])  # same orientation, so the two digit maps can be compared by eye
    for t in TASKS:
        row[t]["xy"] = ints(row[t].pop("X"))
    row["agree"] = round(spearman(dist["mod7"][i, j], dist["age"][i, j]), 2)
    row["agreeWeek"] = round(spearman(dist["mod7"][i, j], dist["weekdays"][i, j]), 2)
    shapes[m] = row

# ---------------------------------------------------------------- settle.json: Huginn, loop by loop
def settle_mod7():
    d = load("huginn", "mod7", "pca")
    X = np.array(d["points"], float)  # [loop][prompt][3], in the three leading components of the last loop
    prompts, ans = d["prompts"], [int(l["answer"]) for l in d["labels"]]
    dup = [(a, b) for a, b in combinations(range(len(prompts)), 2) if prompts[a] == prompts[b]]
    same = [(a, b) for a, b in combinations(range(len(prompts)), 2) if prompts[a] != prompts[b] and ans[a] == ans[b]]
    rms = lambda pairs, l: np.sqrt(np.mean([((X[l, a] - X[l, b]) ** 2).sum() for a, b in pairs]))
    ratio = [float(rms(dup, l) / rms(same, l)) for l in range(len(X))]
    s = np.abs(X[..., :2]).max()
    return {"xy": [ints(f[:, :2] / s) for f in X], "answer": ans, "prompts": prompts, "pairs": [list(p) for p in dup], "ratio": [round(x, 4) for x in ratio],
            "ev": r3(d["pca"]["explained_variance_ratio"]), "n": len(prompts), "distinct": len(set(prompts))}


def settle_age():
    d = load("huginn", "age", "pca")
    X = np.array(d["points"], float)
    was = np.array(["I was " in p for p in d["prompts"]])
    dist = np.sqrt(((X - X[-1]) ** 2).sum(2))  # distance to the final state, three components
    rel = dist / dist[3]  # relative to loop 4
    half = np.array([int(np.argmax(rel[3:, p] <= 0.5)) + 4 for p in range(X.shape[1])])
    s = np.abs(X[..., :2]).max()
    return {"xy": [ints(f[:, :2] / s) for f in X], "was": was.astype(int).tolist(),
            "medWas": r3(np.median(rel[:, was], 1)), "medRest": r3(np.median(rel[:, ~was], 1)),
            "halfWas": int(np.median(half[was])), "halfRest": int(np.median(half[~was])),
            "ev": r3(d["pca"]["explained_variance_ratio"]), "n": int(X.shape[1]), "nWas": int(was.sum())}


settle = {"mod7": settle_mod7(), "age": settle_age()}

os.makedirs(OUT, exist_ok=True)
for name, data in (("explorer", explorer), ("shapes", shapes), ("settle", settle)):
    path = os.path.join(OUT, f"{name}.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"))
    print(f"{name}.json  {os.path.getsize(path) / 1024:.0f} KB")

# A few values to check against the report.
o = explorer["models"]["ouro"]["tasks"]
print("Ouro age PR at loop ends:", [o["age"]["pr"][47 + 48 * k] for k in range(4)], "one block earlier:", [o["age"]["pr"][46 + 48 * k] for k in range(4)])
print("last-depth cycle correlation, weekdays:", {m: explorer["models"][m]["tasks"]["weekdays"]["cyc"][-1] for m in DIR})
print("last-depth cycle correlation, mod 7:", {m: explorer["models"][m]["tasks"]["mod7"]["cyc"][-1] for m in DIR})
print("mod 7 vs ages agreement, last depth:", {m: shapes[m]["agree"] for m in DIR})
print("Huginn copies/same-answer ratio, loop 1 and 32:", settle["mod7"]["ratio"][0], settle["mod7"]["ratio"][-1], "| pairs", len(settle["mod7"]["pairs"]))
print("Huginn half-distance loop, 'I was' vs rest:", settle["age"]["halfWas"], settle["age"]["halfRest"], "| n", settle["age"]["nWas"])
