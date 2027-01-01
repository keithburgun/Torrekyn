"""Train the turn judge (src/engine/value.ts) from tools/v_gen.ts output.

A network (inputs -> 192 -> 64 -> 1, ReLU) predicting the finishing place from everything a player has at a moment of
their turn, trained with Adam on mean squared error (numpy and scipy only).
  python3 tools/v_train.py out.json prefix_a prefix_b ... [--hidden 192,64] [--epochs 4] [--init model.json]
  python3 tools/v_train.py --ship model.json     (writes src/data/aiValue.json: 16-bit weights)"""
import json, sys, os, argparse, base64, time
import numpy as np
import scipy.sparse as sp

ap = argparse.ArgumentParser()
ap.add_argument('out')
ap.add_argument('files', nargs='*')
ap.add_argument('--hidden', default='192,64')
ap.add_argument('--epochs', type=float, default=4)
ap.add_argument('--lr', type=float, default=1.5e-3)
ap.add_argument('--l2', type=float, default=2e-6)
ap.add_argument('--batch', type=int, default=2048)
ap.add_argument('--chunk', type=int, default=1_500_000)
ap.add_argument('--init')
ap.add_argument('--td', help='a trained judge: each moment is taught from what that judge says of the moments after it, blended with the final place (--lam: how much of the later ones)')
ap.add_argument('--lam', type=float, default=0.7)
ap.add_argument('--ship', action='store_true')
ap.add_argument('--as', dest='as_', default='', help='(--ship) after cards swapped jobs: sapling=farmer: Sapling takes what the judge knows of Farmer, and Farmer counts as new')
ap.add_argument('--seed', type=int, default=1)
a = ap.parse_args()

if a.ship:
    m = json.load(open(a.out))
    for pair in filter(None, a.as_.split(',')):
        to, frm = pair.split('='); c = m['cards']; i, j = c.index(to), c.index(frm)
        c[i], c[j] = to + '_old', to
    layers = []
    for l in m['layers']:
        w = np.asarray(l['w'], np.float64).reshape(l['rows'], l['cols'])
        # 8 bits a weight, with a scale of its own for every row
        scale = np.maximum(np.abs(w).max(1), 1e-9) / 127
        q = np.round(w / scale[:, None]).astype('i1')
        layers.append({'rows': l['rows'], 'cols': l['cols'], 'b': [round(float(x), 5) for x in l['b']], 'scale': [float(f'{x:.6g}') for x in scale], 'q': base64.b64encode(q.tobytes()).decode()})
    dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/data/aiValue.json')
    json.dump({k: m[k] for k in ('scalar', 'cards', 'heroes', 'trinkets', 'yMean', 'yStd')} | {'layers': layers}, open(dst, 'w'))
    print('wrote', dst, os.path.getsize(dst), 'bytes'); sys.exit()

ROW = np.dtype([('game', '<u4'), ('k', '<u2'), ('place', 'u1'), ('done', 'u1')])
rng = np.random.default_rng(a.seed)
sets = []
for fi, f in enumerate(a.files):
    meta = json.load(open(f + '.json'))
    rows = np.fromfile(f + '.row', ROW)
    ptr = np.zeros(len(rows) + 1, np.int64); np.cumsum(rows['k'], out=ptr[1:])
    sets.append({'meta': meta, 'rows': rows, 'ptr': ptr, 'idx': np.memmap(f + '.idx', '<u2', 'r'), 'val': np.memmap(f + '.val', '<i2', 'r'), 'fi': fi})
D, shape = sets[0]['meta']['dim'], sets[0]['meta']['layout']
assert all(s['meta']['dim'] == D and s['meta']['layout'] == shape for s in sets), 'files with different features'
n = sum(len(s['rows']) for s in sets)
allp = np.concatenate([s['rows']['place'] for s in sets]).astype(np.float64)
yMean, yStd = float(allp.mean()), float(allp.std())
print(f'{n} moments, {sum(s["meta"]["games"] for s in sets)} games, {D} inputs; place {yMean:.3f} +/- {yStd:.3f}', flush=True)

# chunks of whole games; 1 game in 25 is kept back to check on
chunks = []
for s in sets:
    r = s['rows']; per = max(1, int(np.ceil(len(r) / a.chunk)))
    cuts = [0]
    for c in range(1, per):
        i = c * len(r) // per
        while i < len(r) and r['game'][i] == r['game'][i - 1]: i += 1
        cuts.append(i)
    cuts.append(len(r))
    chunks += [(s, cuts[i], cuts[i + 1]) for i in range(per)]
def load(ch):
    s, lo, hi = ch
    p0, p1 = s['ptr'][lo], s['ptr'][hi]
    X = sp.csr_matrix((np.asarray(s['val'][p0:p1], np.float32) / 2048, np.asarray(s['idx'][p0:p1], np.int32), (s['ptr'][lo:hi + 1] - p0).astype(np.int64)), shape=(hi - lo, D))
    r = s['rows'][lo:hi]
    held = ((r['game'].astype(np.int64) * 2654435761 + s['fi'] * 97) % 25) == 0
    y = (r['place'].astype(np.float32) - yMean) / yStd
    if TD is not None:
        key = (s['fi'], lo)
        if key not in TDC:
            v = (td_forward(X) * TD[2] + TD[3] - yMean) / yStd
            # a player's moments are in a row, in order; the last is taught the final place
            last = np.ones(len(r), bool); last[:-1] = (r['game'][1:] != r['game'][:-1]) | (r['place'][1:] != r['place'][:-1])
            G = y.astype(np.float64).copy(); vl = v.tolist(); ll = last.tolist(); nxt = 0.0
            for i in range(len(r) - 1, -1, -1):
                if ll[i]: nxt = G[i]
                else: nxt = G[i] = (1 - a.lam) * vl[i + 1] + a.lam * nxt
            TDC[key] = G.astype(np.float32)
        return X, TDC[key], held, r['done'].astype(bool), y
    return X, y, held, r['done'].astype(bool), y
TD = None; TDC = {}
if a.td:
    mt = json.load(open(a.td)); assert mt['cards'] == shape['cards'] and mt['scalar'] == shape['scalar']
    TW = [np.asarray(l['w'], np.float32).reshape(l['rows'], l['cols']) for l in mt['layers']]; TB = [np.asarray(l['b'], np.float32) for l in mt['layers']]
    TD = (TW, TB, mt['yStd'], mt['yMean'])
    def td_forward(X):
        return (np.maximum(np.maximum(X @ TW[0] + TB[0], 0) @ TW[1] + TB[1], 0) @ TW[2] + TB[2])[:, 0]

H = [int(x) for x in a.hidden.split(',')]
sizes = [D] + H + [1]
if a.init:
    m0 = json.load(open(a.init)); assert m0['cards'] == shape['cards'] and m0['scalar'] == shape['scalar']
    W = [np.asarray(l['w'], np.float32).reshape(l['rows'], l['cols']) for l in m0['layers']]; B = [np.asarray(l['b'], np.float32) for l in m0['layers']]
else:
    W = [(rng.standard_normal((sizes[i], sizes[i + 1])) * np.sqrt(2.0 / (sizes[i] if i else 40))).astype(np.float32) for i in range(len(sizes) - 1)]
    B = [np.zeros(sizes[i + 1], np.float32) for i in range(len(sizes) - 1)]
P = W + B
M = [np.zeros_like(p) for p in P]; V = [np.zeros_like(p) for p in P]
def forward(X):
    h1 = np.maximum(X @ W[0] + B[0], 0); h2 = np.maximum(h1 @ W[1] + B[1], 0)
    return h1, h2, (h2 @ W[2] + B[2])[:, 0]
def check():
    se = np.zeros(2); cnt = np.zeros(2)
    for ch in chunks:
        X, _, held, done, y = load(ch)
        if not held.any(): continue
        e = (forward(X[held])[2] - y[held]) ** 2
        for d in (0, 1): se[d] += e[done[held] == bool(d)].sum(); cnt[d] += (done[held] == bool(d)).sum()
    return se.sum() / cnt.sum(), se[0] / max(1, cnt[0]), se[1] / max(1, cnt[1])
def save():
    with open(a.out + '.part', 'w') as f:
        json.dump({**shape, 'yMean': yMean, 'yStd': yStd, 'layers': [{'rows': int(w.shape[0]), 'cols': int(w.shape[1]), 'b': [round(float(x), 5) for x in b], 'w': [round(float(x), 5) for x in w.reshape(-1)]} for w, b in zip(W, B)]}, f)
    os.replace(a.out + '.part', a.out)
total = int(a.epochs * n * 24 / 25 / a.batch); step = 0; t0 = time.time()
ep = 0
while step < total:
    order = rng.permutation(len(chunks))
    for ci in order:
        X, y, held, done, _ = load(chunks[ci])
        keep = np.flatnonzero(~held); rng.shuffle(keep)
        X = X[keep]; y = y[keep]
        for b in range(0, len(keep) - a.batch + 1, a.batch):
            if step >= total: break
            Xb = X[b:b + a.batch]; yb = y[b:b + a.batch]
            h1, h2, out = forward(Xb)
            d3 = ((out - yb) * (2.0 / len(yb)))[:, None].astype(np.float32)
            g = [None] * 6
            g[2] = h2.T @ d3; g[5] = d3.sum(0)
            d2 = (d3 @ W[2].T) * (h2 > 0); g[1] = h1.T @ d2; g[4] = d2.sum(0)
            d1 = (d2 @ W[1].T) * (h1 > 0); g[0] = np.asarray(Xb.T @ d1); g[3] = d1.sum(0)
            step += 1
            lr = a.lr * (0.5 * (1 + np.cos(np.pi * step / total)) * 0.97 + 0.03) * min(1, step / 200)
            for k in range(6):
                gk = g[k] + (a.l2 * P[k] if k < 3 else 0)
                M[k] = 0.9 * M[k] + 0.1 * gk; V[k] = 0.999 * V[k] + 0.001 * gk * gk
                P[k] -= lr * (M[k] / (1 - 0.9 ** step)) / (np.sqrt(V[k] / (1 - 0.999 ** step)) + 1e-8)
    ep += 1
    save()  # every pass, so a run that is stopped keeps what it learned
    al, mid, dn = check()
    print(f'pass {ep}: step {step}/{total}, held-back error {al:.4f} (explains {100 * (1 - al):.2f}%; mid-turn {mid:.4f}, turn over {dn:.4f}), {time.time() - t0:.0f}s', flush=True)
    if total - step < 0.01 * total / max(1, a.epochs): break  # only leftover part-batches remain
print('wrote', a.out)
