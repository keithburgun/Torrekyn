"""Effects of bot settings from tests/knobs.test.ts output: each value's average place against the first value's, all
settings fitted together. 0.1 of a place is about 14 Elo (6 players)."""
import json, sys
import numpy as np
ds = [json.load(open(f)) for f in sys.argv[1:]]
grid = ds[0]['grid']; assert all(d['grid'] == grid for d in ds)
R = np.array([r for d in ds for r in d['rows']]); y = R[:, -1].astype(float)
cols, names = [np.ones(len(y))], ['']
for j, (k, vs) in enumerate(grid.items()):
    for i, v in enumerate(vs[1:], 1): cols.append((R[:, j] == i).astype(float)); names.append((k, vs[0], v))
X = np.stack(cols, 1); inv = np.linalg.inv(X.T @ X); b = inv @ X.T @ y
se = np.sqrt(np.diag(inv) * ((y - X @ b) ** 2).mean())
print(len(y) // 6, 'games')
for n, e, s in list(zip(names, b, se))[1:]:
    print(f"{n[0]:>12} {n[1]} -> {n[2]}: {-e * 139:+6.1f} Elo (+/- {1.96 * s * 139:.0f}){'  **' if abs(e) > 2.5 * s else ''}")
