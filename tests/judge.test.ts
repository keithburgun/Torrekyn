import { describe, it, expect } from 'vitest';
import { judge, judgeReady } from '../src/engine/judge';
import type { Unit } from '../src/engine/types';

describe('the army judge', () => {
  it('is loaded, and rates a big army above a small one', () => {
    expect(judgeReady()).toBe(true);
    let uid = 1;
    const mk = (id: string, a: number, h: number): Unit => ({ uid: uid++, cardId: id, golden: false, atk: a, hp: h, kw: [], mem: {} });
    const small = judge([mk('skel', 1, 1)], 8, 3, 20);
    const big = judge(Array.from({ length: 7 }, () => mk('skel', 20, 20)), 8, 4, 20);
    expect(Number.isFinite(small) && Number.isFinite(big)).toBe(true);
    expect(big).toBeLessThan(small); // (a lower place number is better)
  });
});
