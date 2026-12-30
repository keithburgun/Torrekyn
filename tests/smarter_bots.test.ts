import { describe, it, expect } from 'vitest';
import { newGame, human, selectHero } from '../src/engine/game';
import { aiTakeTurn, EXPERT } from '../src/engine/ai';
import { CARDS, CONFIG, makeUnit } from '../src/engine/core';
import { offerTrinkets } from '../src/engine/heroes';
import learned from '../src/data/aiLearned.json';

const start = (seed = 3) => {
  const g = newGame(seed, 'You', undefined, { anomalies: false });
  selectHero(g, 'zara');
  const p = human(g);
  p.bot = EXPERT; p.hand = []; p.board = []; p.shop = [];
  return { g, p };
};

describe('smarter bots', () => {
  it('a Gold short of a much better unit with a full army: sells the weakest to afford it', () => {
    const { g, p } = start();
    g.round = 9; p.tier = 5;
    const ids = CARDS.filter((c) => !c.spell && !c.token && c.tier === 2).map((c) => c.id); // (all different: no triples)
    for (let i = 0; i < CONFIG.boardSize; i++) { const u = makeUnit(g, ids[i]); u.atk = u.hp = i ? 30 : 1; p.board.push(u); }
    const big = makeUnit(g, ids[CONFIG.boardSize]); big.atk = big.hp = 60;
    p.shop = [big]; p.gold = CONFIG.buyCost - 1; p.upgradeCost = 9;
    aiTakeTurn(g, p);
    expect(p.board.some((u) => u.uid === big.uid)).toBe(true);
    expect(p.board.some((u) => u.atk === 1)).toBe(false);
  });

  it('picks the Trinket measured to be worth the most', () => {
    const gain = (learned as unknown as { trinketGain: Record<string, [number, Record<string, number>]> }).trinketGain;
    const plain = Object.keys(gain).filter((t) => !Object.keys(gain[t][1]).length).sort((a, b) => gain[b][0] - gain[a][0]);
    const { g, p } = start();
    g.round = 5; p.gold = 20;
    offerTrinkets(g, p, false);
    p.trinketOffer = [plain[plain.length - 1], plain[0], plain[Math.floor(plain.length / 2)]];
    aiTakeTurn(g, p);
    expect(p.trinkets).toContain(plain[0]);
  });

  it('has learned values for nearly every unit', () => {
    const units = CARDS.filter((c) => !c.spell && !c.token);
    const known = units.filter((c) => c.id in learned.units);
    expect(known.length / units.length).toBeGreaterThan(0.9);
  });
});
