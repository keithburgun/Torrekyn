"""Blend what random buys were worth (tests/buyworth.test.ts files) into the learned values of src/data/aiLearned.json.

Each random buy is compared with the other cards it could have been, so unlike the learned values (which only see who ended
up with what) it's the card's own doing, but noisy for cards seen rarely. The two are averaged by how sure each is.
  python3 tools/buy_worth.py a.json b.json [--trust 0.12] [--out file]     (run after learn_values.py, which starts afresh)"""
import json, os, argparse, collections
import numpy as np
ap = argparse.ArgumentParser(); ap.add_argument('files', nargs='+'); ap.add_argument('--out')
ap.add_argument('--trust', type=float, default=0.12, help='how far off a learned value may be, in places (bigger = random buys count more)')
a = ap.parse_args()
here = os.path.dirname(os.path.abspath(__file__)); main = os.path.join(here, '..', 'src/data/aiLearned.json')
N = [r for f in a.files for r in json.load(open(f)) if r[2] < 7]  # (with a full army most random buys never get played)
cards = {c['id']: c for c in json.load(open(os.path.join(here, '..', 'src/data/cards.json')))['cards']}
D = json.load(open(main))
ids = sorted({t for r in N for t in r[4]}); ix = {t: i for i, t in enumerate(ids)}; P = len(ids)
y = np.array([r[6] for r in N], float)
groups = collections.defaultdict(list)
for k, r in enumerate(N): groups[(r[0], r[1], r[2])].append(k)  # same turn, Tier and army size
for v in groups.values(): y[v] -= y[v].mean()

def fit(sel, prior, tau):
    """each card's places against a prior, from the buys `sel` picks"""
    A = np.zeros((P, P)); c = np.zeros(P)
    for r, yy in zip(N, y):
        if not sel(r): continue
        x = collections.defaultdict(float)
        for t in r[4]: x[ix[t]] -= 1 / len(r[4])
        x[ix[r[5]]] += 1
        I = list(x); v = np.array([x[i] for i in I]); A[np.ix_(I, I)] += np.outer(v, v); c[I] += v * yy
    s2 = y.var()
    return prior + np.linalg.solve(A / s2 + np.eye(P) / tau ** 2, (c - A @ prior) / s2)

stage = lambda r: 0 if r <= 5 else 1 if r <= 9 else 2
unit = [t for t in ids if not cards[t].get('spell')]
spell0 = 0.03  # (a Spell against the average unit)
def prior(f): return np.array([spell0 if cards[t].get('spell') else f(t) for t in ids])
allv = fit(lambda r: True, prior(lambda t: D['units'].get(t, 0)), a.trust)
per = [fit(lambda r, k=k: stage(r[0]) == k, prior(lambda t: D['stage'].get(t, [D['units'].get(t, 0)] * 3)[k]), a.trust) for k in range(3)]
for t in unit:
    D['units'][t] = round(float(allv[ix[t]]), 3); D['stage'][t] = [round(float(per[k][ix[t]]), 3) for k in range(3)]
D['spells'] = {t: round(float(allv[ix[t]] - spell0), 3) for t in ids if cards[t].get('spell')}
json.dump(D, open(a.out or main, 'w'), indent=1)
print(len(N), 'random buys,', P, 'cards')
