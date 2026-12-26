/** a saved match from before Corn Snail's Mission keeps its progress */
import { it, expect, vi } from 'vitest';
const mem = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });

it('old Corn Snails: 2/3 stays 2/3, a grown one stays Done', async () => {
  const { newGame, human } = await import('../src/engine/game');
  const { makeUnit } = await import('../src/engine/core');
  const { save, loadSave } = await import('../src/ui/save');
  const g = newGame(3);
  const a = makeUnit(g, 'corn_snail'), b = makeUnit(g, 'corn_snail');
  a.mem = { spells: 2 }; b.mem = { spells: 3, done: 1 };
  human(g).board = [a, b];
  save(g);
  expect(human(loadSave()!).board.map((u) => u.mem)).toEqual([{ mission: 2 }, { mission: 3, mDone: 1 }]);
});
