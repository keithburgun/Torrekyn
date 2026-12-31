"""Turns tools/es_train.ts output into trained points. For each card: g = Elo from +delta over -delta (halved), shrunk by how
sure it is; moves it `step` x delta per sigma-of-true-effects.   python3 tools/es_apply.py out1.json ... --out file [--step 1]"""
import argparse, json, os
import numpy as np
ap = argparse.ArgumentParser(); ap.add_argument('files', nargs='+'); ap.add_argument('--out', required=True); ap.add_argument('--step', type=float, default=1); ap.add_argument('--base')
a = ap.parse_args(); here = os.path.dirname(os.path.abspath(__file__))
ds = [json.load(open(f)) for f in a.files]; ids = ds[0]['ids']; seats = sum(d['seats'] for d in ds); D = ds[0]['delta']
g = sum(np.array(d['up']) for d in ds) / seats * 139  # Elo per +delta
se = np.sqrt(sum(d['sq'] for d in ds) / seats / seats) * 139
tau2 = max(0, g.var() - se ** 2)
print(sum(d['games'] for d in ds), 'games; se', round(se, 2), 'Elo; spread seen', round(g.std(), 2), 'true', round(tau2 ** .5, 2))
sh = g * tau2 / (tau2 + se ** 2)
m = np.clip(a.step * D * sh / max(1e-9, tau2 ** .5), -2.5 * D, 2.5 * D)
L = json.load(open(a.base or os.path.join(here, '..', 'src/data/aiLearned.json')))
es = L.get('es', {})
for i, x in zip(ids, m):
  if not i.startswith('knob:'): es[i] = round(es.get(i, 0) + float(x), 1)
L['es'] = {k: v for k, v in sorted(es.items()) if v}
json.dump(L, open(a.out, 'w'), indent=1)
o = np.argsort(g); print('settings:', ', '.join(f'{i[5:]} {v:+.1f}' for i, v in zip(ids, g) if i.startswith('knob:')))
print('up:', ', '.join(f'{ids[i]} {g[i]:+.1f}' for i in o[::-1][:14])); print('down:', ', '.join(f'{ids[i]} {g[i]:+.1f}' for i in o[:14]))
