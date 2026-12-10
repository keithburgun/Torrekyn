import { describe, it, expect, vi } from 'vitest';

describe('achievements', () => {
  it('there are 99 plus two for each hero beyond the original 12, with unique ids', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    const { ACHIEVEMENTS } = await import('../src/ui/achievements');
    const { HEROES } = await import('../src/engine/heroes');
    const { ALL_TRIBES } = await import('../src/engine/core');
    const n = 99 + 2 * (HEROES.length - 12) + 2 * (ALL_TRIBES.length - 7); // (two more for each faction past the first 7) // (100 until "Own 2 Trinkets" went: that's the normal number)
    expect(ACHIEVEMENTS.length).toBe(n);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(n);
  });
});
