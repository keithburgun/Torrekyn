"""Learned unit values by regression (the judge's rows: tests/learn.test.ts with JUDGE=file).

learn_values.py asks how armies with a unit finished, so a unit gets credit for the company it keeps. Here every unit's
own part is fitted together with the army's stats, Health, Tier, turn and the other players' strength, so it's what the
unit is worth beyond its stats. Also `syn`: how much more it's worth for each other unit of its faction beside it.
  python3 tools/learn_ridge.py a.json b.json --out file [--lam 400] [--base src/data/aiLearned.json]"""
import argparse, collections, json, os
import numpy as np
from scipy import sparse
from scipy.sparse.linalg import spsolve
ap = argparse.ArgumentParser(); ap.add_argument('files', nargs='+'); ap.add_argument('--out', required=True)
ap.add_argument('--lam', type=float, default=400); ap.add_argument('--lamsyn', type=float, default=1500); ap.add_argument('--base')
a = ap.parse_args()
here = os.path.dirname(os.path.abspath(__file__)); D = json.load(open(a.base or os.path.join(here, '..', 'src/data/aiLearned.json')))
cards = {c['id']: c for c in json.load(open(os.path.join(here, '..', 'src/data/cards.json')))['cards']}
NC = 60  # controls before the units
R, C, V, y, rd = [], [], [], [], []
vocab = None; n = 0
for f in a.files:
    d = json.load(open(f)); vocab = d['vocab']; ns, U = d['nScalar'], len(d['vocab'])
    tribe = [cards.get(v, {}).get('tribe') for v in vocab]
    for feats, pl in d['rows']:
        x = dict(feats); r = round(x.get(0, 0) * 10)
        if r < 3 or not x.get(3): continue
        def put(c, v): R.append(n); C.append(c); V.append(v)
        put(min(r, 20), 1.0); put(21 + round(x.get(1, 0) * 6), 1.0)                    # turn, Tier
        for k, i in enumerate((2, 3, 4, 5, 6, 7)): put(30 + k, x.get(i, 0))            # Health, size, stats, biggest
        for k in range(6): put(36 + k, x.get(10 + k, 0))                               # keywords
        for k in range(5): put(42 + k, x.get(ns + U + k, 0))                           # the others
        put(47, x.get(4, 0) ** .5); put(48, x.get(5, 0) ** .5); put(49, x.get(0, 0) * x.get(2, 0))
        un = [(i - ns, v) for i, v in feats if ns <= i < ns + U]
        tc = collections.Counter()
        for i, v in un: tc[tribe[i]] += 1
        for i, v in un:
            put(NC + i, min(v, 2))
            if tribe[i] not in (None, 'neutral'): put(NC + U + i, (tc[tribe[i]] - 1) / 6)
        y.append(pl); rd.append(r); n += 1
    del d
y = np.array(y, float); rd = np.array(rd); U = len(vocab); P = NC + 2 * U
X = sparse.csr_matrix((V, (R, C)), (n, P)); del R, C, V
def fit(sel, prior=None, k=1.0):
    Xs, ys = X[sel], y[sel]
    lam = np.r_[np.full(NC, 1.0), np.full(U, a.lam * k), np.full(U, a.lamsyn * k)]
    b0 = np.zeros(P) if prior is None else np.r_[np.zeros(NC), prior[NC:]]
    m = ys.mean()
    A = (Xs.T @ Xs).toarray() + np.diag(lam)
    return np.linalg.solve(A, Xs.T @ (ys - m) + lam * b0)
allb = fit(np.ones(n, bool))
st = [fit(s, allb, 2.0) for s in (rd <= 5, (rd > 5) & (rd <= 9), rd > 9)]
seen = np.asarray((X[:, NC:NC + U] > 0).sum(0)).ravel()
own = lambda b, i: b[NC + i]
cent = np.average(allb[NC:NC + U], weights=seen)
D['units'], D['stage'], D['syn'] = {}, {}, {}
for i, v in enumerate(vocab):
    if seen[i] < 30: continue
    D['units'][v] = round(float(own(allb, i) - cent), 3)
    D['stage'][v] = [round(float(own(b, i) - np.average(b[NC:NC + U], weights=seen)), 3) for b in st]
    D['syn'][v] = round(float(allb[NC + U + i]), 3)
json.dump(D, open(a.out, 'w'), indent=1)
nm = lambda v: cards.get(v, {}).get('name', v)
print(n, 'armies; fit R2', round(1 - ((y - y.mean() - X @ allb) ** 2).mean() / y.var(), 3))
for k in ('units', 'syn'):
    s = sorted(D[k].items(), key=lambda kv: kv[1]); print(k, 'best', ', '.join(f'{nm(v)} {x:+.2f}' for v, x in s[:14])); print(k, 'worst', ', '.join(f'{nm(v)} {x:+.2f}' for v, x in s[-14:]))
o = json.load(open(os.path.join(here, '..', 'src/data/aiLearned.json')))['units']; c = [v for v in D['units'] if v in o]
print('against the current values: corr', round(float(np.corrcoef([D['units'][v] for v in c], [o[v] for v in c])[0, 1]), 2), 'spread', round(float(np.std([D['units'][v] for v in c])), 3), round(float(np.std([o[v] for v in c])), 3))
