/**
 * Many bot settings measured at once: every bot in every game gets its own random mix of settings, and each
 * setting's effect is how much better the bots that had it finished. Far fewer games than one A/B test per setting.
 * Skipped normally. Run:  KNOBS='{"judgeK":[15,25,40],"f.simbuy":[0,1]}' KNOBS_OUT=file.json npx vitest run tests/knobs.test.ts
 *   KNOBS: setting -> the values to try (f.<name> = a feature switch, .<name> = a profile field such as .tech, -1 = unset); the rest as in Expert (or KNOBS_BASE, a JSON profile)
 *   KNOBS_GAMES, KNOBS_SEED; ALT_LEARN / ALT_JUDGE as in arena.test.ts.   Then: python3 tools/knob_effects.py file.json ...
 */
import { describe, it } from 'vitest';
import { readFileSync, writeFileSync } from 'fs';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { pick } from '../src/engine/core';
import { EXPERT, setAltLearned, setPlanning } from '../src/engine/ai';
import { setAltJudge } from '../src/engine/judge';
import type { BotProfile } from '../src/engine/types';

describe.skipIf(!process.env.KNOBS)('knobs', () => {
  it('plays random mixes of settings', () => {
    const grid = JSON.parse(process.env.KNOBS!) as Record<string, number[]>;
    const base: BotProfile = process.env.KNOBS_BASE ? JSON.parse(process.env.KNOBS_BASE) : EXPERT;
    if (process.env.ALT_LEARN) setAltLearned(process.env.ALT_LEARN.split(',').map((f) => JSON.parse(readFileSync(f, 'utf8'))));
    if (process.env.ALT_JUDGE) setAltJudge(process.env.ALT_JUDGE.split(',').map((f) => JSON.parse(readFileSync(f, 'utf8'))));
    const games = Number(process.env.KNOBS_GAMES ?? 200), seed0 = Number(process.env.KNOBS_SEED ?? 300000);
    const names = Object.keys(grid), rows: number[][] = [];
    setPlanning(true);
    const save = () => writeFileSync(process.env.KNOBS_OUT ?? 'knobs.json', JSON.stringify({ grid, rows }));
    for (let s = 0; s < games; s++) {
      const g = newGame(seed0 + s);
      g.simulateAll = true;
      selectHero(g, pick(g, human(g).heroOffer!)!);
      const mixes = g.players.map((p) => {
        const mix = names.map((k) => Math.floor(Math.random() * grid[k].length));
        const top: Record<string, unknown> = {}, f = { ...base.f }, x = { ...base.x };
        names.forEach((k, i) => { const v = grid[k][mix[i]]; if (k.startsWith('f.')) f[k.slice(2)] = !!v; else if (k.startsWith('.')) top[k.slice(1)] = v < 0 ? undefined : v; else x[k] = v; });
        p.bot = { ...base, ...top, f, x };
        return mix;
      });
      let guard = 0;
      while (g.phase !== 'over' && guard++ < 80) endTurn(g);
      g.players.forEach((p, i) => rows.push([...mixes[i], p.placement || 1]));
      if (s % 10 === 9) save();
    }
    save();
  }, 14400000);
});
