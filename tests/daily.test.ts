/** Daily Challenges: the date's setup, and each Rule */
import { describe, it, expect } from 'vitest';
import { buy, canReroll, canUpgrade, endTurn, newGame, reroll, rollShop, selectHero, upgrade } from '../src/engine/game';
import { ALL_TRIBES, CONFIG, handLimit, isSpell } from '../src/engine/core';
import { heroHealth, HEROES } from '../src/engine/heroes';
import { dailySetup, type DailyRuleId, type DailySetup } from '../src/engine/daily';

const start = (d: DailySetup) => { const g = newGame(d.seed, 'You', d.tribes, { daily: d, anomalies: true }); selectHero(g, d.hero); return g; };
const withRule = (rule: DailyRuleId, turns?: number): DailySetup => ({ ...dailySetup('2026-12-13'), rule, ...(turns ? { turns } : {}) });

describe('Daily Challenge setup', () => {
  it('is the same all day, and different on other days', () => {
    expect(dailySetup('2026-12-13')).toEqual(dailySetup('2026-12-13'));
    const days = Array.from({ length: 30 }, (_, i) => dailySetup(`2027-01-${String(i + 1).padStart(2, '0')}`));
    expect(new Set(days.map((d) => d.hero + d.rule + d.tribes.join())).size).toBeGreaterThan(20);
  });
  it('picks 5 factions most days, sometimes 1 or all; a hero that can be in the game; every Rule', () => {
    const counts: Record<number, number> = {};
    const rules = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const d = dailySetup(`day-${i}`);
      counts[d.tribes.length] = (counts[d.tribes.length] ?? 0) + 1;
      rules.add(d.rule);
      const h = HEROES.find((x) => x.id === d.hero)!;
      expect(!h.needsTribe || d.tribes.includes(h.needsTribe)).toBe(true);
      if (d.rule === 'turns') expect([8, 10, 12]).toContain(d.turns);
      expect([1200, 1300, 1400, 1500, 1600, 1700, 1800]).toContain(d.rating);
    }
    expect(Object.keys(counts).sort()).toEqual(['1', '5', String(ALL_TRIBES.length)].sort());
    expect(counts[5]).toBeGreaterThan(700);
    expect(counts[1]).toBeGreaterThan(50);
    expect(counts[ALL_TRIBES.length]).toBeGreaterThan(50);
    expect(rules.size).toBe(6);
  });
  it('forces the hero and factions, and has no Anomaly', () => {
    for (let i = 0; i < 40; i++) {
      const d = dailySetup(`x-${i}`);
      const g = newGame(d.seed, 'You', d.tribes, { daily: d, anomalies: true });
      expect(g.anomaly).toBeUndefined();
      expect(g.players[0].heroOffer).toEqual([d.hero]);
      expect(g.tribes).toEqual(d.tribes);
      expect(g.players.slice(1).every((p) => p.hero !== d.hero && !p.dailyRule)).toBe(true);
    }
  });
});

describe('Daily Challenge Rules (yours only)', () => {
  it('Always Tier 4: Tier 4 from the start, no upgrading', () => {
    const g = start(withRule('always_t4'));
    const p = g.players[0];
    expect(p.tier).toBe(4);
    expect(canUpgrade(p)).toBe(false);
    p.gold = 50;
    expect(upgrade(g, p).ok).toBe(false);
    expect(g.players[1].tier).toBe(1);
  });
  it('Hand of 1', () => {
    const g = start(withRule('hand_1'));
    const p = g.players[0];
    expect(handLimit(p)).toBe(1);
    expect(handLimit(g.players[1])).toBe(CONFIG.handSize);
    p.gold = 50;
    const units = p.shop.filter((x) => !isSpell(x));
    expect(buy(g, p, p.shop.indexOf(units[0])).ok).toBe(true);
    expect(buy(g, p, p.shop.indexOf(p.shop.find((x) => !isSpell(x))!)).ok).toBe(false);
  });
  it('No Refreshes', () => {
    const g = start(withRule('no_refresh'));
    const p = g.players[0];
    p.gold = 10;
    expect(canReroll(p)).toBe(false);
    expect(reroll(g, p).ok).toBe(false);
    expect(canReroll(g.players[1])).toBe(true);
  });
  it('1 Unit, 3 Spells', () => {
    const g = start(withRule('one_unit'));
    const p = g.players[0];
    p.tier = 4;
    for (let i = 0; i < 5; i++) {
      rollShop(g, p);
      expect(p.shop.filter((x) => !isSpell(x)).length).toBe(1);
      expect(p.shop.filter((x) => isSpell(x)).length).toBe(3);
    }
  });
  it('Tiny Health', () => {
    const d = withRule('tiny_health');
    const g = start(d);
    expect(g.players[0].health).toBe(Math.ceil(heroHealth(d.hero) / 2));
    expect(g.players[1].health).toBe(heroHealth(g.players[1].hero!));
  });
  it('Be #1 in X Turns: the game ends after Turn X, placed by Health', () => {
    const g = start(withRule('turns', 8));
    g.players[0].health = 500; // (you don't play here: you stay in by Health alone)
    let guard = 0;
    while (g.phase !== 'over' && guard++ < 30) endTurn(g);
    expect(g.phase).toBe('over');
    const h = g.players[0];
    expect(h.alive).toBe(true);
    {
      expect(g.round).toBe(8);
      expect(h.placement).toBe(1);
      const alive = g.players.filter((p) => p.alive);
      const better = alive.filter((p) => p !== h && p.health > h.health).length;
      expect(h.placement).toBe(better + 1);
      expect(new Set(alive.map((p) => p.placement)).size).toBe(alive.length);
    }
  });
});
