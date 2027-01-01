/** Attacks go left to right along the line: a death or a summon must never make a unit lose its turn or take two. */
import { describe, it, expect } from 'vitest';
import { newGame } from '../src/engine/game';
import { makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { Keyword, Unit } from '../src/engine/types';

function battle(seed: number, mine: [string, number, number, Keyword[]?][], theirs: [string, number, number, Keyword[]?][]) {
  const g = newGame(seed);
  g.anomaly = undefined;
  for (const p of g.players) { p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; }
  const mk = ([id, atk, hp, kw]: [string, number, number, Keyword[]?]): Unit => {
    const x = makeUnit(g, id); x.atk = atk; x.hp = hp; x.kw = [...(kw ?? [])]; return x;
  };
  const c = new Combat(g, { p: g.players[0], board: mine.map(mk), tier: 1, persistent: true }, { p: g.players[1], board: theirs.map(mk), tier: 1, persistent: false });
  c.run();
  return c;
}
/** Side 0's attackers in order, each with the line as it stood then. */
const swings = (c: Combat) => c.frames.filter((f) => f.kind === 'attack' && f.sides[0].some((x) => x.id === f.attacker))
  .map((f) => ({ id: f.attacker!, line: f.sides[0].map((x) => x.id) }));

describe('Attack order', () => {
  it('slot 2 goes next when slot 1 attacked and then died to the enemy', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40; seed++) {
      // the Taunt unit in slot 1 survives its own attack and dies to the enemy's
      const c = battle(seed, [['skel', 1, 15, ['taunt']], ['skel', 1, 500], ['skel', 1, 500], ['skel', 1, 500]], [['skel', 10, 5000]]);
      const s = swings(c), start = c.frames[0].sides[0].map((x) => x.id);
      if (s[0].id !== start[0] || s[1].line.includes(start[0])) continue;
      seen++;
      expect(s.slice(0, 4).map((x) => x.id)).toEqual([start[0], start[1], start[2], start[3]]);
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('nobody is skipped or goes twice in a round, whoever dies', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const mine = Array.from({ length: 7 }, (_, i) => ['skel', 1, 5 + ((seed * (i + 3)) % 30)] as [string, number, number]);
      const c = battle(seed, mine, [['skel', 7, 400], ['skel', 7, 400], ['skel', 7, 400]]);
      const start = c.frames[0].sides[0].map((x) => x.id), s = swings(c);
      for (let i = 1; i < s.length; i++) {
        const from = start.indexOf(s[i - 1].id);
        const want = [...start.slice(from + 1), ...start.slice(0, from + 1)].find((id) => s[i].line.includes(id));
        expect(s[i].id, `seed ${seed}, attack ${i}`).toBe(want);
      }
    }
  });

  it('units summoned into the line don\'t cost anyone their turn or give a second one', () => {
    let summons = 0;
    for (let seed = 1; seed <= 150; seed++) {
      // (a unit is summoned at the far left during the enemy's second attack)
      const g = newGame(seed); g.anomaly = undefined;
      const mk = (hp: number) => { const x = makeUnit(g, 'skel'); x.atk = 1; x.hp = hp; x.kw = []; return x; };
      const d = new Combat(g, { p: g.players[0], board: [mk(400), mk(400), mk(400)], tier: 1, persistent: true }, { p: g.players[1], board: [mk(300), mk(300)], tier: 1, persistent: false });
      const open = d as unknown as { attackOnce: (a: { side: number }) => void };
      const attack = open.attackOnce.bind(d); let n = 0;
      open.attackOnce = (a) => { attack(a); if (a.side === 1 && ++n === 2) { d.spawn(d.sides[0], 'skel', false, 0); summons++; } };
      d.run();
      const s = swings(d);
      for (let i = 1; i < Math.min(s.length, 12); i++) {
        const line = s[i].line, from = line.indexOf(s[i - 1].id);
        if (from >= 0) expect(s[i].id, `seed ${seed}, attack ${i}`).toBe(line[(from + 1) % line.length]);
      }
    }
    expect(summons).toBeGreaterThan(50);
  });
});
