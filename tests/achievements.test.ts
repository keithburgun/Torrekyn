import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_TRIBES, TRIBE_NAMES, CARDS } from '../src/engine/core';
import { HEROES } from '../src/engine/heroes';
import type { GameState } from '../src/engine/types';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear(); vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), key: () => null, length: 0 });
});
const load = async () => { const A = await import('../src/ui/achievements'); const got: string[] = []; A.onUnlock((a) => got.push(a.name)); return { A, got }; };
const over = (hero: string, placement: number, cards: string[]) => ({ phase: 'over', players: [{ hero, placement, board: cards.map((cardId, uid) => ({ uid, cardId, mem: {}, kw: [] })) }] }) as unknown as GameState;
const unitOf = (t: string) => CARDS.find((c) => c.tribe === t && !c.spell && !c.token)!.id;

describe('achievements', () => {
  it('are the ones asked for and no others', async () => {
    const { A } = await load();
    expect(A.ACHIEVEMENTS.map((a) => a.name)).toEqual([
      ...HEROES.map((h) => `1st place with ${h.name}`), '1st place with all heroes',
      ...ALL_TRIBES.map((t) => `1st place with mostly ${TRIBE_NAMES[t]}`), '1st place with all factions',
      ...[1000, 1200, 1400, 1600, 1800, 2000].map((n) => `Win at ${n} Elo`)]);
    expect(new Set(A.ACHIEVEMENTS.map((a) => a.id)).size).toBe(A.ACHIEVEMENTS.length);
  });

  it('1st place: the hero, and the faction when most of the army is that faction', async () => {
    const { A, got } = await load();
    const [t, u] = ALL_TRIBES;
    A.recordGameEnd(over(HEROES[0].id, 2, Array(7).fill(unitOf(t))));
    expect(got).toEqual([]);
    A.recordGameEnd(over(HEROES[0].id, 1, [...Array(3).fill(unitOf(t)), ...Array(3).fill(unitOf(u))]));
    expect(got).toEqual([`1st place with ${HEROES[0].name}`]);
    A.recordGameEnd(over(HEROES[0].id, 1, [...Array(4).fill(unitOf(t)), ...Array(3).fill(unitOf(u))]));
    expect(got).toEqual([`1st place with ${HEROES[0].name}`, `1st place with mostly ${TRIBE_NAMES[t]}`]);
  });

  it('all heroes and all factions come with the last one', async () => {
    const { A, got } = await load();
    for (const h of HEROES.slice(1)) A.recordGameEnd(over(h.id, 1, []));
    expect(got).not.toContain('1st place with all heroes');
    A.recordGameEnd(over(HEROES[0].id, 1, []));
    expect(got).toContain('1st place with all heroes');
    for (const t of ALL_TRIBES) { expect(got).not.toContain('1st place with all factions'); A.recordGameEnd(over(HEROES[0].id, 1, Array(7).fill(unitOf(t)))); }
    expect(got).toContain('1st place with all factions');
  });

  it('a win counts for every rating up to the one you had when it started', async () => {
    const { A, got } = await load();
    const rating = (place: number, before: number, delta: number) => mem.set('torrekin-rating', JSON.stringify({ rating: before + delta, v: 4, games: 20, peak: 3000, history: [{ at: 1, place, delta, rating: before + delta }] }));
    rating(4, 1500, -10); A.evaluate(); expect(got).toEqual([]);
    rating(3, 990, 30); A.evaluate(); expect(got).toEqual([]); // (1020 only afterwards)
    rating(3, 1250, 30); A.evaluate(); expect(got).toEqual(['Win at 1000 Elo', 'Win at 1200 Elo']);
  });

  it('keeps what was already done before the list changed', async () => {
    mem.set('torrekin-achievements', JSON.stringify({ unlocked: { [`win_${HEROES[0].id}`]: 5, games1: 5 }, stats: { [`heroWin:${HEROES[0].id}`]: 1, [`heroWin:${HEROES[1].id}`]: 2 } }));
    const { A } = await load();
    A.evaluate();
    expect(A.unlockedCount()).toBe(2);
  });

  it('all heroes / all factions name what is still missing', async () => {
    mem.set('torrekin-achievements', JSON.stringify({ unlocked: {}, stats: { [`heroWin:${HEROES[0].id}`]: 1, [`tribeWin:${ALL_TRIBES[1]}`]: 1 } }));
    const { A } = await load();
    const of = (id: string) => A.remaining(A.ACHIEVEMENTS.find((a) => a.id === id)!);
    expect(of('all_heroes')).toEqual(HEROES.slice(1).map((h) => h.name));
    expect(of('all_factions')).toEqual(ALL_TRIBES.filter((_, i) => i !== 1).map((t) => TRIBE_NAMES[t]));
    expect(of(`win_${HEROES[1].id}`)).toEqual([]);
  });
});
