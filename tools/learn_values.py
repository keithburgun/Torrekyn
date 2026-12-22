"""Learned unit values from self-play (tests/learn.test.ts output): for each card, how much better the bots that had it
in their army finished than other bots on the same round and Tier (placements; negative = they did better).
Writes src/data/aiLearned.json: {cardId: shrunk mean placement difference}."""
import json, sys, collections, os
rows = [r for f in sys.argv[1:] for r in json.load(open(f))]
base = collections.defaultdict(lambda: [0.0, 0])
for r, t, a, pl in rows:
    b = base[(r, t)]; b[0] += pl; b[1] += 1
acc = collections.defaultdict(lambda: [0.0, 0])
for r, t, a, pl in rows:
    if r < 3: continue
    m = base[(r, t)][0] / base[(r, t)][1]
    for c in set(x.rstrip('*') for x in a):
        e = acc[c]; e[0] += pl - m; e[1] += 1
K = 150  # shrink toward 0 for rarely seen cards
out = {c: round(s / (n + K), 3) for c, (s, n) in acc.items() if n >= 30}
here = os.path.dirname(os.path.abspath(__file__))
json.dump(dict(sorted(out.items())), open(os.path.join(here, '..', 'src/data/aiLearned.json'), 'w'), indent=1)
cards = {c['id']: c['name'] for c in json.load(open(os.path.join(here, '..', 'src/data/cards.json')))['cards']}
srt = sorted(out.items(), key=lambda kv: kv[1])
print(f"{len(rows)} army snapshots, {len(out)} cards")
print('best:', ', '.join(f"{cards.get(c, c)} {v:+.2f}" for c, v in srt[:12]))
print('worst:', ', '.join(f"{cards.get(c, c)} {v:+.2f}" for c, v in srt[-12:]))
