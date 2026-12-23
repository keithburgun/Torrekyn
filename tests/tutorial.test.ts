import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play, setShop, buy } from '../src/engine/game';
import { TUT_HERO, TUT_SEED, TUT_SHOPS, TUT_STEPS, TUT_TRIBES } from '../src/ui/tutorial';
import { def } from '../src/engine/core';

describe('the tutorial', () => {
  it('plays as a hero with no Hero Power, and its first steps finish by doing what they ask', () => {
    const g = newGame(TUT_SEED, 'You', TUT_TRIBES, { rating: 900, anomalies: false });
    selectHero(g, TUT_HERO);
    const p = human(g);
    expect(p.hero).toBe('kerrick');
    setShop(g, p, TUT_SHOPS[1].units, TUT_SHOPS[1].spell);
    const first = def(TUT_SHOPS[1].units[0]).name; // (the text calls the unit what its card does)
    const buyStep = TUT_STEPS.find((s) => s.text.includes(`buy <b>${first}</b>`))!;
    const playStep = TUT_STEPS.find((s) => s.text.includes(`drag ${first} from your hand`))!;
    expect(buyStep.done!(g, p)).toBe(false);
    buy(g, p, 0);
    expect(buyStep.done!(g, p)).toBe(true);
    expect(playStep.done!(g, p)).toBe(false);
    play(g, p, 0, 0);
    expect(playStep.done!(g, p)).toBe(true);
  });
  it('explains damage in step 7, and gives the Sword time to land before the step after it', () => {
    expect(TUT_STEPS[6].text).toContain('deals damage to their opponent');
    const i = TUT_STEPS.findIndex((s) => s.text.includes('drag the Sword'));
    expect(TUT_STEPS[i + 1].delay).toBeGreaterThan(1500);
  });
  it('every step either has a button or something to do that is lit up', () => {
    for (const s of TUT_STEPS) expect(!!s.next || (!!s.done && !!s.hi)).toBe(true);
  });
});
