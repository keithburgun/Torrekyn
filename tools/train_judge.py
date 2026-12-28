"""Train the army judge (src/engine/judge.ts) from tests/learn.test.ts JUDGE=<file> output files.

A small network (inputs -> 64 -> 32 -> 1, ReLU) predicting the finishing place from the army features, trained with
Adam on mean squared error, numpy only. Writes src/data/aiJudge.json.
  python3 tools/train_judge.py judge_a.json judge_b.json [--hidden 64,32] [--epochs 12]"""
import json, sys, os, argparse
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('files', nargs='+')
ap.add_argument('--hidden', default='64,32')
ap.add_argument('--epochs', type=int, default=12)
ap.add_argument('--lr', type=float, default=2e-3)
ap.add_argument('--l2', type=float, default=1e-5)
ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/data/aiJudge.json'))
ap.add_argument('--nofield', action='store_true', help='leave out the features about the other players')
a = ap.parse_args()

datas = [json.load(open(f)) for f in a.files]
vocab, ns = datas[0]['vocab'], datas[0]['nScalar']
assert all(d['vocab'] == vocab and d['nScalar'] == ns for d in datas), 'files from different card lists'
rows = [r for d in datas for r in d['rows']]
nf = 0 if a.nofield else datas[0].get('nField', 0)
assert a.nofield or all(d.get('nField', 0) == nf for d in datas), 'files with and without the field features'
D = ns + len(vocab) + nf
X = np.zeros((len(rows), D), np.float32)
y = np.zeros(len(rows), np.float32)
for k, (f, pl) in enumerate(rows):
    for i, v in f:
        if i < D: X[k, i] = v
    y[k] = pl
ym, ys = float(y.mean()), float(y.std())
Y = ((y - ym) / ys)[:, None]
# hold out the last 10% (later games) to check it generalises
cut = int(len(rows) * 0.9)
Xt, Yt, Xv, Yv = X[:cut], Y[:cut], X[cut:], Y[cut:]
rng = np.random.default_rng(1)
sizes = [D] + [int(x) for x in a.hidden.split(',')] + [1]
W = [rng.normal(0, np.sqrt(2 / sizes[i]), (sizes[i], sizes[i + 1])).astype(np.float32) for i in range(len(sizes) - 1)]
B = [np.zeros(sizes[i + 1], np.float32) for i in range(len(sizes) - 1)]
m = [np.zeros_like(w) for w in W + B]; v = [np.zeros_like(w) for w in W + B]; t = 0

def forward(x):
    hs = [x]
    for i, (w, b) in enumerate(zip(W, B)):
        z = hs[-1] @ w + b
        hs.append(np.maximum(z, 0) if i < len(W) - 1 else z)
    return hs

def mse(x, yy): return float(((forward(x)[-1] - yy) ** 2).mean())

best = (9e9, None)
print(f"{len(rows)} armies, {D} features; baseline mse 1.0 (std of place {ys:.2f})")
for ep in range(a.epochs):
    perm = rng.permutation(cut)
    for s in range(0, cut, 256):
        idx = perm[s:s + 256]
        hs = forward(Xt[idx])
        g = 2 * (hs[-1] - Yt[idx]) / len(idx)
        gW, gB = [None] * len(W), [None] * len(W)
        for i in range(len(W) - 1, -1, -1):
            gW[i] = hs[i].T @ g + a.l2 * W[i]; gB[i] = g.sum(0)
            if i: g = (g @ W[i].T) * (hs[i] > 0)
        t += 1
        for j, (p, gr) in enumerate(zip(W + B, gW + gB)):
            m[j] = 0.9 * m[j] + 0.1 * gr; v[j] = 0.999 * v[j] + 0.001 * gr * gr
            p -= a.lr * (m[j] / (1 - 0.9 ** t)) / (np.sqrt(v[j] / (1 - 0.999 ** t)) + 1e-8)
    hv = mse(Xv, Yv)
    if hv < best[0]: best = (hv, ([w.copy() for w in W], [b.copy() for b in B]))
    print(f"epoch {ep + 1}: train {mse(Xt[:20000], Yt[:20000]):.3f}  held-out {mse(Xv, Yv):.3f}  (place error {np.sqrt(mse(Xv, Yv)) * ys:.2f})")

W, B = best[1]  # (early stopping: the epoch that did best on the held-out games)
print(f"kept held-out {best[0]:.3f}")
import base64
def q8(w):  # weights as signed bytes, base64, with one scale per layer (keeps the file small)
    sc = float(np.abs(w).max()) / 127 or 1.0
    return {'rows': w.shape[0], 'cols': w.shape[1], 'scale': sc,
            'q': base64.b64encode(np.clip(np.round(w / sc), -127, 127).astype(np.int8).tobytes()).decode()}
model = {'vocab': vocab, 'nScalar': ns, 'field': nf > 0, 'yMean': round(ym, 4), 'yStd': round(ys, 4),
         'layers': [{'w': q8(w), 'b': np.round(b, 4).tolist()} for w, b in zip(W, B)]}
json.dump(model, open(a.out, 'w'), separators=(',', ':'))
print('wrote', a.out, os.path.getsize(a.out) // 1024, 'KB')
