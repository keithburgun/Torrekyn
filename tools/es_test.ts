/** Compares amounts of training (esK) head to head: every seat a random one.  node es_test.cjs out.json seconds seed '[0,0.5,1,2]' ['{"knob":value}'] */
import { readFileSync, writeFileSync } from 'fs';
import { setAltValue } from '../src/engine/value';
import { newGame, selectHero, endTurn } from '../src/engine/game';
import { EXPERT, planStats, valueStats, setAltLearned, setPlanning } from '../src/engine/ai';
const [out, secs, seed, vals, x] = process.argv.slice(2);
const V = JSON.parse(vals) as (number | Record<string, number>)[], extra = x ? JSON.parse(x) : {};
// (ALT=a.json,b.json: other learned values, for {"altLearn":1}, {"altLearn":2}...)
if (process.env.ALT) setAltLearned(process.env.ALT.split(',').map((f) => JSON.parse(readFileSync(f, 'utf8'))));
// PLAN=1: bots with planN plan their turns (much slower). Without it planN does nothing
if (process.env.PLAN) setPlanning(true);
else if (/planN|planDisc/.test(vals + (x ?? ''))) throw new Error('planN needs PLAN=1');
// (ALTV=a.json,b.json: turn judges, for {"vOn":1,"altValue":1}...)
if (process.env.ALTV) setAltValue(process.env.ALTV.split(',').map((f) => JSON.parse(readFileSync(f, 'utf8'))));
const sum = V.map(() => 0), n = V.map(() => 0); let games = 0; const t0 = Date.now();
while (Date.now() - t0 < Number(secs) * 1000) {
  const g = newGame(Number(seed) + games); g.simulateAll = true;
  selectHero(g, g.players[0].heroOffer![Math.floor(Math.random() * 3)]);
  const w = g.players.map(() => Math.floor(Math.random() * V.length));
  g.players.forEach((p, i) => { const v = V[w[i]]; p.bot = { ...EXPERT, x: { ...EXPERT.x, ...extra, ...(typeof v === 'number' ? { esK: v } : v) } }; });
  for (let k = 0; g.phase !== 'over' && k < 80; k++) endTurn(g);
  g.players.forEach((p, i) => { sum[w[i]] += p.placement || 1; n[w[i]]++; });
  games++;
}
writeFileSync(out, JSON.stringify({ V, sum, n, games }));
if (process.env.PLAN) console.log(`${games} games; plans asked ${planStats.asked}, changed the move ${planStats.changed}`);
if (valueStats.asked) console.log(`${games} games; turn judge asked ${valueStats.asked}: ${JSON.stringify(valueStats.moves)}`);
