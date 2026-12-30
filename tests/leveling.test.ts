/**
 * When bots reach each Shop Tier, and how those who level on turn 2 finish. Skipped normally.
 * Run:  LEVELING=1 LEVELING_GAMES=60 npx vitest run tests/leveling.test.ts   (LEVELING_PLAN=1: with whole-turn planning, slow)
 */
import { describe, it } from 'vitest';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { pick, sample } from '../src/engine/core';
import { setPlanning } from '../src/engine/ai';
import { PERSONAS, personaProfile } from '../src/engine/personas';

describe.skipIf(!process.env.LEVELING)('leveling', () => {
  it('when bots level', () => {
    const games = Number(process.env.LEVELING_GAMES ?? 60);
    setPlanning(!!process.env.LEVELING_PLAN);
    const names = PERSONAS.slice(0, Number(process.env.LEVELING_TOP ?? PERSONAS.length));
    const t: Record<string, { n: number; early: number; earlyPl: number; latePl: number; at: number[][] }> = {};
    const t0 = performance.now();
    for (let s = 0; s < games; s++) {
      const g = newGame(610000 + s);
      g.simulateAll = true;
      selectHero(g, pick(g, human(g).heroOffer!)!);
      const who = sample(g, names, 6);
      g.players.forEach((p, i) => { p.bot = { ...personaProfile(who[i]), bonus: 0 }; });
      const reach = g.players.map(() => [] as number[]);
      for (let k = 0; g.phase !== 'over' && k < 80; k++) {
        const r = g.round; endTurn(g);
        g.players.forEach((p, i) => { for (let q = 2; q <= p.tier; q++) reach[i][q] ??= r; });
      }
      g.players.forEach((p, i) => {
        const e = (t[who[i].name] ??= { n: 0, early: 0, earlyPl: 0, latePl: 0, at: [[], [], [], [], [], [], []] });
        e.n++; if (reach[i][2] <= 2) { e.early++; e.earlyPl += p.placement || 1; } else e.latePl += p.placement || 1;
        for (let q = 2; q <= 6; q++) if (reach[i][q]) e.at[q].push(reach[i][q]);
      });
    }
    const avg = (a: number[]) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-';
    console.table(names.filter((n) => t[n.name]).map(({ name, skill }) => { const e = t[name]; return { name, skill, n: e.n, 'T2 by turn 2': `${Math.round(100 * e.early / e.n)}%`,
      'place if so': e.early ? +(e.earlyPl / e.early).toFixed(2) : '-', 'if not': e.n > e.early ? +(e.latePl / (e.n - e.early)).toFixed(2) : '-', T2: avg(e.at[2]), T3: avg(e.at[3]), T4: avg(e.at[4]), T5: avg(e.at[5]), T6: avg(e.at[6]) }; }));
    console.log(`${games} games in ${((performance.now() - t0) / 1000).toFixed(0)}s`);
  }, 7200000);
});
