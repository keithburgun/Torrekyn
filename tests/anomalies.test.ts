import { describe, it, expect } from 'vitest';
import { rollShop, newGame, selectHero, endTurn, human, buy, reroll, upgrade, maxGoldFor, sellValue, play } from '../src/engine/game';
import { ALL_TRIBES, SPELLS, def, makeUnit, pick } from '../src/engine/core';
import { buyCost, heroHealth } from '../src/engine/heroes';
import { anomalyList, ANOMALIES, spellsFor } from '../src/engine/anomalies';

const start = (anomaly: string, seed = 7) => {
  const g = newGame(seed, 'You', undefined, { anomaly });
  selectHero(g, human(g).heroOffer![0]);
  return { g, p: human(g) };
};

describe('Anomalies', () => {
  it('every Anomaly plays a whole bot game without getting stuck', () => {
    for (const a of anomalyList()) {
      const g = newGame(11, 'You', undefined, { anomaly: a.id });
      g.simulateAll = true;
      for (const p of g.players) p.bot = undefined;
      selectHero(g, pick(g, human(g).heroOffer!)!);
      let guard = 0;
      while (g.phase !== 'over' && guard++ < 60) endTurn(g);
      expect([a.id, g.phase]).toEqual([a.id, 'over']);
    }
    expect(anomalyList().length).toBe(ANOMALIES.length - 1 + ALL_TRIBES.length);
  });

  it('No Trinkets: no Trinket choices, for anyone, all game', () => {
    const g = newGame(11, 'You', undefined, { anomaly: 'no_trinkets' });
    g.simulateAll = true;
    for (const p of g.players) p.bot = undefined;
    selectHero(g, human(g).heroOffer![0]);
    let guard = 0;
    while (g.phase !== 'over' && guard++ < 60) {
      expect(g.players.every((p) => !p.trinketOffer)).toBe(true);
      endTurn(g);
    }
    expect(g.round).toBeGreaterThan(9);
    expect(g.players.every((p) => p.trinkets.length === 0)).toBe(true);
  });

  it('none unless asked; about ANOMALY_CHANCE of games when on (1 in 5)', async () => {
    const { ANOMALY_CHANCE } = await import('../src/engine/anomalies');
    expect(ANOMALY_CHANCE).toBe(1 / 5);
    expect(newGame(3).anomaly).toBeUndefined();
    let n = 0;
    for (let s = 0; s < 300; s++) if (newGame(s, 'You', undefined, { anomalies: true }).anomaly) n++;
    expect(n).toBeGreaterThan(300 * ANOMALY_CHANCE - 25);
    expect(n).toBeLessThan(300 * ANOMALY_CHANCE + 25);
  });

  it('Two for One, First One\'s Free, Revolving Door, Penny Market', () => {
    let { p, g } = start('double_first_buy');
    p.gold = 10; const id = p.shop[0].cardId;
    buy(g, p, 0);
    expect(p.hand.filter((u) => u.cardId === id).length).toBe(2);
    ({ p, g } = start('free_first'));
    expect(buyCost(p, p.shop[0].cardId)).toBe(0);
    p.gold = 10; buy(g, p, 0);
    expect(p.gold).toBe(10);
    expect(buyCost(p, p.shop[0].cardId)).toBe(3);
    ({ p, g } = start('shop_churn'));
    p.gold = 10;
    expect(reroll(g, p).ok).toBe(false);
    const before = p.shop.map((u) => u.uid);
    buy(g, p, 0);
    expect(p.gold).toBe(8);
    expect(p.shop.some((u) => before.includes(u.uid))).toBe(false);
    ({ p, g } = start('penny_market'));
    expect(maxGoldFor(g, p)).toBe(1);
    expect(buyCost(p, p.shop[0].cardId)).toBe(1);
    expect(sellValue(makeUnit(g, 'skel'), p)).toBe(0);
    expect(p.upgradeCost).toBe(3); // 5 - 2
  });

  it('Revolving Door: no Soda (free Refreshes) in the Shop, or from random Spells', () => {
    const sodas = (anomaly: string) => {
      const { p, g } = start(anomaly);
      let n = 0;
      for (let i = 0; i < 200; i++) { rollShop(g, p); n += p.shop.filter((u) => u.cardId === 'scope').length; }
      return n;
    };
    expect(sodas('rich_start')).toBeGreaterThan(0);
    expect(sodas('shop_churn')).toBe(0);
    const { p } = start('shop_churn');
    expect(spellsFor(p).some((d) => d.id === 'scope')).toBe(false);
    expect(spellsFor(p).length).toBe(SPELLS.length - 1);
  });

  it('Head Start, Glass Heroes, Low Ceiling, Escalator, Alchemy, Full House, Takeover', () => {
    let { p, g } = start('rich_start');
    expect(maxGoldFor(g, p)).toBe(10);
    ({ p, g } = start('half_health'));
    expect(p.health).toBe(Math.ceil(heroHealth(p.hero) / 2));
    ({ p, g } = start('low_tiers'));
    p.tier = 4; p.gold = 99;
    expect(upgrade(g, p).ok).toBe(false);
    ({ p, g } = start('escalator'));
    p.gold = 99;
    expect(upgrade(g, p).ok).toBe(false);
    ({ p, g } = start('alchemy'));
    expect(p.hand.some((u) => u.cardId === 'alchemy')).toBe(true);
    const t = makeUnit(g, 'skel'); p.board = [t];
    play(g, p, p.hand.findIndex((u) => u.cardId === 'alchemy'), 0, t.uid);
    expect([t.golden, t.atk]).toEqual([true, def('skel').atk * 2]);
    ({ p, g } = start('all_factions'));
    expect(g.tribes.length).toBe(ALL_TRIBES.length);
    expect(p.shop.filter((u) => !def(u.cardId).spell).length).toBe(6);
    ({ p, g } = start('only_azure'));
    expect(g.tribes).toEqual(['azure']);
    expect(Object.keys(g.pool).every((id) => ['azure', 'neutral'].includes(def(id).tribe))).toBe(true); // (and the Neutrals)
  });
});
