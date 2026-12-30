/**
 * Training by self-play (evolution strategies): every seat plays the Expert with every card's worth nudged up or down by
 * `delta` points at random, all at once; where the nudged-up seats finished against the nudged-down ones is each card's
 * gradient. tools/es_apply.py turns the sums into points added to src/data/aiLearned.json (`es`).
 *   node_modules/.bin/esbuild tools/es_train.ts --bundle --platform=node --format=cjs --outfile=/tmp/es.cjs
 *   node /tmp/es.cjs out.json seconds seed delta [stage]      (stage: a nudge per stage of the game instead of one per card)
 */
import { writeFileSync } from 'fs';
import { newGame, selectHero, endTurn } from '../src/engine/game';
import { CARDS } from '../src/engine/core';
import { EXPERT } from '../src/engine/ai';

const [out, secs, seed, delta, stage] = process.argv.slice(2);
const D = Number(delta), cards = CARDS.filter((c) => !c.token).map((c) => c.id);
const ids = stage ? cards.flatMap((c) => [0, 1, 2].map((k) => `${c}@${k}`)) : cards;
const up = new Float64Array(ids.length), n = new Float64Array(ids.length); // sum of sign x (3.5 - place)
let seats = 0, games = 0, sq = 0;
const save = () => writeFileSync(out, JSON.stringify({ ids, up: [...up], seats, games, sq, delta: D }));
const t0 = Date.now();
while (Date.now() - t0 < Number(secs) * 1000) {
  const g = newGame(Number(seed) + games);
  g.simulateAll = true;
  selectHero(g, g.players[0].heroOffer![Math.floor(Math.random() * g.players[0].heroOffer!.length)]);
  const signs = g.players.map(() => ids.map(() => (Math.random() < 0.5 ? -1 : 1)));
  g.players.forEach((p, i) => { p.bot = { ...EXPERT, x: { ...EXPERT.x, judgeK: 0 }, d: Object.fromEntries(ids.map((id, k) => [id, D * signs[i][k]]).concat(stage ? [['@', 1]] : [])) }; });
  for (let k = 0; g.phase !== 'over' && k < 80; k++) endTurn(g);
  g.players.forEach((p, i) => { const y = 3.5 - (p.placement || 1); sq += y * y; for (let k = 0; k < ids.length; k++) up[k] += signs[i][k] * y; });
  seats += g.players.length; games++;
  if (games % 200 === 0) save();
}
save();
