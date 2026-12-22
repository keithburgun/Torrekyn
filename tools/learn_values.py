"""Learned values from self-play (tests/learn.test.ts output files).

For each unit, Trinket, hero power and Spell: how much better the bots that had it (or cast it that turn) finished than
other bots on the same round and Tier, in placements (negative = they did better), shrunk toward 0 when rarely seen.
Units also get a value per stage of the game (rounds 1-5, 6-9, 10+), shrunk toward their overall value.
Writes src/data/aiLearned.json: {units, stage, trinkets, powers, spells}."""
import json, sys, collections, os

rows = [r for f in sys.argv[1:] for r in json.load(open(f))]
rows = [r + [[], [], []][len(r) - 4:] if len(r) < 7 else r for r in rows]  # (older files: armies only)
base = collections.defaultdict(lambda: [0.0, 0])
for r in rows:
    b = base[(r[0], r[1])]; b[0] += r[3]; b[1] += 1

def stage(rnd): return 0 if rnd <= 5 else 1 if rnd <= 9 else 2

acc = {k: collections.defaultdict(lambda: [0.0, 0]) for k in ('units', 'trinkets', 'powers', 'spells')}
st = collections.defaultdict(lambda: [[0.0, 0], [0.0, 0], [0.0, 0]])
for rnd, tier, army, pl, trinkets, powers, spells in rows:
    if rnd < 3: continue
    d = pl - base[(rnd, tier)][0] / base[(rnd, tier)][1]
    for kind, ids in (('units', set(x.rstrip('*') for x in army)), ('trinkets', set(trinkets)), ('powers', set(powers)), ('spells', spells)):
        for c in ids:
            e = acc[kind][c]; e[0] += d; e[1] += 1
            if kind == 'units':
                s = st[c][stage(rnd)]; s[0] += d; s[1] += 1

K = {'units': 150, 'trinkets': 150, 'powers': 150, 'spells': 60}
MIN = {'units': 30, 'trinkets': 30, 'powers': 30, 'spells': 15}
out = {kind: {c: round(s / (n + K[kind]), 3) for c, (s, n) in sorted(acc[kind].items()) if n >= MIN[kind]} for kind in acc}
K2 = 100
out['stage'] = {c: [round((s + K2 * out['units'][c]) / (n + K2), 3) for s, n in st[c]] for c in sorted(st) if c in out['units']}
here = os.path.dirname(os.path.abspath(__file__))
json.dump(out, open(os.path.join(here, '..', 'src/data/aiLearned.json'), 'w'), indent=1)

names = {c['id']: c['name'] for c in json.load(open(os.path.join(here, '..', 'src/data/cards.json')))['cards']}
print(f"{len(rows)} snapshots;", ', '.join(f"{len(out[k])} {k}" for k in ('units', 'trinkets', 'powers', 'spells')))
for kind in ('units', 'trinkets', 'powers', 'spells'):
    srt = sorted(out[kind].items(), key=lambda kv: kv[1])
    print(f"{kind} best:", ', '.join(f"{names.get(c, c)} {v:+.2f}" for c, v in srt[:8]))
    print(f"{kind} worst:", ', '.join(f"{names.get(c, c)} {v:+.2f}" for c, v in srt[-8:]))
