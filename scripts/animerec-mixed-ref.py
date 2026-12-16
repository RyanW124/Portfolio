"""Reference outputs for mixed-status, mixed-score lists, for scripts/test-animerec.mjs.

An independent NumPy implementation of the exported user tower and of EASE scoring, run on
the same quantised arrays the site loads from public/models/animerec. Writes
scripts/animerec-mixed.json: for each list, the user vector, the two-tower top 20 and the
EASE top 10 (as MAL ids).

    python scripts/animerec-mixed-ref.py
"""

import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "public" / "models" / "animerec"

# Each list mixes statuses (watching, on hold, dropped, plan to watch) and scores (0 = unscored).
LISTS = {
    "mixed statuses": [
        (16498, "completed", 10),  # Attack on Titan
        (1535, "dropped", 3),  # Death Note
        (5114, "watching", 0),  # Fullmetal Alchemist: Brotherhood
        (11061, "on_hold", 7),  # Hunter x Hunter (2011)
        (9253, "plan_to_watch", 0),  # Steins;Gate
    ],
    "low scores": [
        (5680, "completed", 2),  # K-On!
        (34798, "completed", 0),
        (22789, "watching", 5),
        (47917, "dropped", 1),
    ],
    "plan and hold": [
        (1, "plan_to_watch", 0),
        (30, "on_hold", 0),
        (437, "completed", 6),
        (339, "watching", 9),
    ],
}


def load():
    meta = json.loads((DIR / "model.json").read_text())
    blob = (DIR / "model.bin").read_bytes()
    cat = json.loads((DIR / "catalogue.json").read_text(encoding="utf8"))

    def t(name):
        info = meta["tensors"][name]
        dt = {"float32": np.float32, "int8": np.int8, "uint16": np.uint16, "uint8": np.uint8}[info["dtype"]]
        n = int(np.prod(info["shape"]))
        return np.frombuffer(blob, dtype=dt, count=n, offset=info["offset"]).reshape(info["shape"])

    return meta, t, cat


def gelu(x):
    erf = np.vectorize(math.erf)
    return 0.5 * x * (1.0 + erf(x / math.sqrt(2.0)))


def main():
    meta, t, cat = load()
    status = meta["status_to_emb"]
    items = t("item_q").astype(np.float64) * t("item_scale").astype(np.float64)[:, None]
    s_emb = t("status_emb.weight").astype(np.float64)
    c_emb = t("score_emb.weight").astype(np.float64)

    def mlp(prefix, v):
        w1, b1 = t(f"{prefix}.0.weight").astype(np.float64), t(f"{prefix}.0.bias").astype(np.float64)
        w2, b2 = t(f"{prefix}.2.weight").astype(np.float64), t(f"{prefix}.2.bias").astype(np.float64)
        return w2 @ gelu(w1 @ v + b1) + b2

    ids = cat["id"]
    local = {mal: i for i, mal in enumerate(ids)}
    e_idx, e_q, e_scale = t("ease_idx"), t("ease_q").astype(np.float64), t("ease_scale").astype(np.float64)
    out = {}
    for name, raw in LISTS.items():
        entries = [(local[m], s, c) for m, s, c in raw if m in local]
        assert len(entries) == len(raw), f"{name}: a show is missing from the catalogue"
        hs = []
        for i, s, c in entries:
            x = items[i] + s_emb[status[s]] + c_emb[min(max(c, 0), 10) + 1]
            hs.append(x + mlp("entry_mlp", x))
        pooled = np.mean(hs, axis=0)
        u = pooled + mlp("user_mlp", pooled)
        u = u / np.linalg.norm(u)
        scores = items @ u
        listed = {i for i, _, _ in entries}
        scores[list(listed)] = -np.inf
        tt = [ids[j] for j in np.argsort(-scores, kind="stable")[:20]]

        ease = np.zeros(len(ids))
        touched = np.zeros(len(ids), dtype=bool)
        for i, s, _ in entries:
            if s not in ("watching", "completed", "on_hold"):
                continue
            w = e_q[i] * e_scale[i]
            for k in range(len(w)):
                if w[k] != 0:
                    ease[e_idx[i, k]] += w[k]
                    touched[e_idx[i, k]] = True
        if touched.any():
            ease[~touched] = -np.inf
        ease[list(listed)] = -np.inf
        ez = [ids[j] for j in np.argsort(-ease, kind="stable")[:10]]
        out[name] = {
            "entries": [{"id": m, "status": s, "score": c} for m, s, c in raw],
            "user_vector": [round(float(v), 7) for v in u],
            "two_tower": tt,
            "ease": ez,
        }
    path = ROOT / "scripts" / "animerec-mixed.json"
    path.write_text(json.dumps(out, indent=1) + "\n")
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
