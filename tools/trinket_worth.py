"""What each Trinket is worth, from tests/trinketworth.test.ts files: places gained by taking it rather than nothing.

Picks were random, so each Trinket is compared with the other choices of the same offer (its pick chance taken out).
Also how much more each is worth per unit of each faction in the army, kept only where it's clearly there.
Writes `trinketGain` {id: [places gained, {faction: more per unit above the average army}]} into src/data/aiLearned.json (or --out)."""
import json, sys, os, argparse
import numpy as np
ap = argparse.ArgumentParser(); ap.add_argument('files', nargs='+'); ap.add_argument('--out')
a = ap.parse_args()
here = os.path.dirname(os.path.abspath(__file__)); main = os.path.join(here, '..', 'src/data/aiLearned.json')
N = [r for f in a.files for r in json.load(open(f))]
ids = sorted({t for r in N for t in r['offer']}); ix = {t: i for i, t in enumerate(ids)}
tribes = sorted(N[0]['tribes'])
X = np.zeros((len(N), len(ids)), np.float32); y = np.array([r['place'] for r in N], float)
Z = []  # what's known before the pick: turn and army
for k, r in enumerate(N):
    q = 1 / (len(r['offer']) + 1)
    for t in r['offer']: X[k, ix[t]] -= q
    if r['took']: X[k, ix[r['took']]] += 1
    Z.append([1, r['round'], r['round'] ** 2, len(r['offer'])] + [r['tribes'][t] for t in tribes] + [r['dr'], r['arr']])
Z = np.array(Z, float); y = y - Z @ np.linalg.lstsq(Z, y, rcond=None)[0]
n = np.array([sum(1 for r in N if r['took'] == t) for t in ids])
A = X.T @ X + 20 * np.eye(len(ids)); inv = np.linalg.inv(A); b = inv @ (X.T @ y)
res = y - X @ b; sd = res.std(); se = np.sqrt(np.diag(inv)) * sd
T = np.array([[r['tribes'][t] for t in tribes] + [r['dr'], r['arr']] for r in N], float); T -= T.mean(0); labels = tribes + ['dr', 'arr']
names = {}
out = {}
for i in np.argsort(b):
    x = X[:, i]; m = x != 0; more = {}
    for j, l in enumerate(labels):
        v = x[m] * T[m, j]; e = (v @ res[m]) / (v @ v + 50); s = sd / np.sqrt(v @ v + 50)
        if abs(e) > 3 * s: more[l] = round(float(-e), 3)
    out[ids[i]] = [round(float(-b[i]), 3), more]
    print(f"{ids[i]:>24} {-b[i]:+.2f} (+/- {1.96 * se[i]:.2f}, {n[i]} picks) {more or ''}")
print(len(N), 'offers; average army', dict(zip(labels, np.round([np.mean([r['tribes'][t] for r in N]) for t in tribes] + [np.mean([r['dr'] for r in N]), np.mean([r['arr'] for r in N])], 2))))
avg = {l: float(m) for l, m in zip(labels, [np.mean([r['tribes'][t] for r in N]) for t in tribes] + [np.mean([r['dr'] for r in N]), np.mean([r['arr'] for r in N])])}
D = json.load(open(main)); D['trinketGain'] = out; D['trinketArmy'] = {k: round(v, 2) for k, v in avg.items()}
json.dump(D, open(a.out or main, 'w'), indent=1)
