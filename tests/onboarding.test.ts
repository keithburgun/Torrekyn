import { beforeEach, describe, expect, it, vi } from 'vitest';
const mem = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
const O = await import('../src/ui/onboarding');
const { newGame } = await import('../src/engine/game');
const { heroDef } = await import('../src/engine/heroes');
const { getRating } = await import('../src/ui/rating');
const { mergeDocs, emptyDoc } = await import('../src/save/doc');

const at = (n: number) => mem.set('torrekin-onboard', JSON.stringify({ n, seen: n }));
const game = (seed: number) => newGame(seed, 'You', undefined, { rating: 800, anomalies: O.anomaliesOn(), limits: O.matchLimits() });

describe('new-player unlocks', () => {
  beforeEach(() => mem.clear());

  it('covers every faction and hero exactly once', () => {
    const t = O.trackIds();
    expect([...t.tribes].sort()).toEqual([...t.allTribes].sort());
    expect([...t.heroes].sort()).toEqual([...t.allHeroes].sort());
  });

  it('only for fresh saves', () => {
    expect(O.onboarding()).toBe(true);
    expect(getRating().rating).toBe(800);
    mem.set('torrekin-achievements', '{"unlocked":{},"stats":{}}');
    expect(O.onboarding()).toBe(false);
    expect(getRating().rating).toBe(1250);
    expect(O.matchLimits()).toBeUndefined();
  });

  it('stays a new player once the first match has saved things', () => {
    O.onboardStart();
    mem.set('torrekin-save', '{}'); mem.set('torrekin-achievements', '{"unlocked":{},"stats":{}}');
    expect(O.onboarding()).toBe(true);
    O.onboardMatch();
    expect(O.pendingUnlock()).toBe(1);
    O.unlockShown(1);
    expect(O.pendingUnlock()).toBe(null);
  });

  it('at every step: only unlocked factions and heroes, the right number of choices, and what is new turns up', () => {
    const choices = [1, 2, 2, 3, 3, 3, 4, 4, 4, 4];
    for (let n = 0; n < O.ONBOARD_MATCHES; n++) for (let s = 1; s <= 25; s++) {
      at(n);
      const lim = O.matchLimits()!, g = game(s * 77 + n), offer = g.players[0].heroOffer!;
      expect(g.tribes.length).toBe(5);
      expect(new Set(g.tribes).size).toBe(5);
      expect(g.tribes.every((t) => lim.tribes!.includes(t))).toBe(true);
      for (const t of lim.newTribes!) expect(g.tribes).toContain(t);
      expect(offer.length).toBe(choices[n]);
      expect(offer.every((h) => lim.heroes!.includes(h))).toBe(true);
      const need = lim.newHeroes!.filter((h) => { const t = heroDef(h)!.needsTribe; return !t || g.tribes.includes(t); });
      for (const h of need) expect(offer).toContain(h);
      expect(g.anomaly).toBeUndefined();
      if (n < 2) expect(g.noLesser).toBe(true);
      if (n === 2) expect(g.noLesser).toBeFalsy();
      if (n < 4) expect(g.noGreater).toBe(true);
      if (n === 4) expect(g.noGreater).toBeFalsy();
    }
  });

  it('after 10 matches: everything; Anomalies stay off until turned on, then every match has one', () => {
    mem.set('torrekin-anomalies', 'on');
    at(9); expect(O.anomaliesOn()).toBe(false); // (still locked)
    mem.delete('torrekin-anomalies');
    at(10);
    expect(O.onboarding()).toBe(false);
    expect(O.dailyUnlocked()).toBe(true);
    expect(O.anomaliesUnlocked()).toBe(true);
    expect(O.matchLimits()).toBeUndefined();
    for (let s = 1; s < 10; s++) expect(game(s).anomaly).toBeUndefined();
    mem.set('torrekin-anomalies', 'on');
    for (let s = 1; s < 10; s++) expect(game(s).anomaly).toBeTruthy();
    mem.delete('torrekin-anomalies');
  });

  it('cloud saves: a new device never locks a player who has progress, and unlocks keep the furthest', () => {
    const doc = (o: Record<string, unknown>, mt: number) => { const d = emptyDoc(); for (const [k, v] of Object.entries(o)) (d.keys as Record<string, unknown>)[k] = { mt, value: JSON.stringify(v) }; return d; };
    const rating = (r: number, games: number) => ({ rating: r, games, peak: r, v: 4, history: [] });
    const m = mergeDocs(null, doc({ 'torrekin-onboard': { n: 1, seen: 1 }, 'torrekin-rating': rating(830, 1) }, 9), doc({ 'torrekin-rating': rating(1500, 40) }, 2));
    expect(JSON.parse(m.keys['torrekin-onboard']!.value!).all).toBe(true);
    expect(JSON.parse(m.keys['torrekin-rating']!.value!).rating).toBe(1500);
    const two = mergeDocs(null, doc({ 'torrekin-onboard': { n: 2, seen: 2 } }, 9), doc({ 'torrekin-onboard': { n: 5, seen: 4 } }, 2));
    expect(JSON.parse(two.keys['torrekin-onboard']!.value!)).toEqual({ n: 5, seen: 4 });
    // cleared on one device: cleared in the cloud too
    const old = doc({ 'torrekin-rating': rating(1500, 40) }, 2), gone = emptyDoc(); gone.keys['torrekin-rating'] = { mt: 9, value: null };
    expect(mergeDocs(old, gone, old).keys['torrekin-rating']!.value).toBe(null);
  });
});
