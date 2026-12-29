/** The Log (Options, during a match): what you did, what each effect did, and your battles blow by blow. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, buy, sell, play, reroll, startTurn, move, toggleFreeze, endTurn, endTurnEffects } from '../src/engine/game';
import { ALL_TRIBES, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { CombatResult, GameState, Unit } from '../src/engine/types';

const mod = async () => {
  Object.assign(globalThis, { __APP_VERSION__: 'test', __BUILD__: 'test', __ANDROID__: '' });
  return import('../src/ui/matchLog');
};
function setup() {
  const g = newGame(9, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  delete g.anomaly;
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.board = []; p.gold = 20; p.log = [];
  return { g, p };
}
const U = (g: GameState, id: string, atk: number, hp: number, kw: Unit['kw'] = []) => { const u = makeUnit(g, id); u.atk = atk; u.hp = hp; u.kw = kw; return u; };
const run = (g: GameState, mine: Unit[], theirs: Unit[]) => {
  const c = new Combat(g, { p: human(g), board: mine, tier: 1, persistent: true }, { p: g.players[1], board: theirs, tier: 1, persistent: false });
  const winner = c.run();
  return { c, r: { a: 0, b: 1, winner, damage: 7, frames: c.frames } as CombatResult };
};

describe('the Log: the Shop', () => {
  it('writes down every action and what each effect did, in order', () => {
    const { g, p } = setup();
    p.shop = [U(g, 'knight', 3, 4)];
    p.board = [U(g, 'skel', 1, 1)];
    buy(g, p, 0);
    p.hand.push(makeUnit(g, 'teacher'));
    play(g, p, 1, 1);
    move(p, 1, 0);
    sell(g, p, 0);
    reroll(g, p);
    toggleFreeze(p);
    const text = p.log.join('\n');
    const at = [/> Bought .* 3\/4 for 3 Gold \(17 left\)/, /> Played Teacher/, /Teacher \(Arrive\): \+1\/\+1 .*to .*2\/2/, /> Moved Teacher .* from place 2 to 1/, /> Sold Teacher .* for 1 Gold/, /> Refreshed the Shop/, /^The Shop: /m, /> Froze the Shop/].map((x) => { expect(text).toMatch(x); return text.search(x); });
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });
  it('turns, battles and everyone else\'s results are in it; bots keep no such log', () => {
    const { g, p } = setup();
    p.health = 60;
    startTurn(g, p);
    const n = g.round;
    endTurn(g);
    expect(p.log.filter((l) => l.startsWith('# Turn '))).toEqual([`# Turn ${n}`, `# Turn ${n + 1}`]);
    expect(p.log).toContain(`@${n}`);
    expect(p.log.some((l) => / beat .* for \d+\.| drew\./.test(l))).toBe(true);
    expect(g.players[1].log.some((l) => l.startsWith('> ') || l.startsWith('# '))).toBe(false);
  });
});

describe('the Log: a battle', () => {
  it('says who attacked whom, the damage, deaths and the result', async () => {
    const { battleLines } = await mod();
    const { g } = setup();
    const { r } = run(g, [U(g, 'knight', 9, 9, ['divineShield'])], [U(g, 'skel', 2, 5)]);
    const text = battleLines({ r, meSide: 0, opp: 'Bob', health: 40 }).join('\n');
    expect(text).toMatch(/^# Battle against Bob/);
    expect(text).toMatch(/attacks/);
    expect(text).toMatch(/Bob's .* takes 9 damage/);
    expect(text).toMatch(/loses Bubble/);
    expect(text).toMatch(/Bob's .* dies\./);
    expect(text).toMatch(/You won and dealt 7 damage/);
    expect(text).toMatch(/Your Health: 40/);
  });
  it('a battle still being watched is not told in advance', async () => {
    const { logTurns } = await mod();
    const { g } = setup();
    const { r } = run(g, [U(g, 'knight', 9, 9)], [U(g, 'skel', 2, 5)]);
    const log = ['# Turn 1', '> Ended the turn.', '@1', 'Bob beat Ann for 5.', '# Turn 2', '10 Gold'];
    const battle = () => ({ r, meSide: 0 as const, opp: 'Bob' });
    const now = JSON.stringify(logTurns(log, battle, 1));
    expect(now).not.toMatch(/won|beat|Turn 2|attacks/);
    const after = logTurns(log, battle, null);
    expect(after.map((t) => t.round)).toEqual([1, 2]);
    expect(JSON.stringify(after)).toMatch(/You won/);
  });
});

describe('units flash white when their ability goes off', () => {
  const lit = (c: Combat, id: string) => c.frames.filter((f) => (f.flash ?? []).some((x) => f.sides[0].find((u) => u.id === x)?.cardId === id));
  it('The Tree Man (no room), with the frame that shows his buff', () => {
    const { g } = setup();
    const { c } = run(g, [U(g, 'skeleton', 1, 1), U(g, 'tree_man', 1, 900), ...[1, 2, 3, 4, 5].map(() => U(g, 'knight', 1, 900))], [U(g, 'knight', 50, 400)]);
    const f = lit(c, 'tree_man');
    expect(f.length).toBeGreaterThan(0);
    expect(f[0].note).toMatch(/Tree Man/);
  });
  it('Deathberry Bush (a Deathrattle summons again), and not when nothing dies', () => {
    const { g } = setup();
    expect(lit(run(g, [U(g, 'skeleton', 1, 1, ['taunt']), U(g, 'deathberry_bush', 1, 900)], [U(g, 'knight', 50, 400)]).c, 'deathberry_bush').length).toBeGreaterThan(0);
    expect(lit(run(g, [U(g, 'deathberry_bush', 50, 900)], [U(g, 'knight', 1, 5)]).c, 'deathberry_bush').length).toBe(0);
  });
  it('"whenever" abilities (Vampire: a Deathrattle unit died) too', () => {
    const { g } = setup();
    expect(lit(run(g, [U(g, 'skeleton', 1, 1, ['taunt']), U(g, 'vampire', 1, 900)], [U(g, 'knight', 50, 400)]).c, 'vampire').length).toBeGreaterThan(0);
  });
  it('in the Shop as well', () => {
    const { g, p } = setup();
    const tree = U(g, 'tree_man', 1, 9);
    p.board = [U(g, 'skeleton', 1, 1), U(g, 'ancient_name_neverending', 10, 8), tree, ...[1, 2, 3, 4].map(() => U(g, 'knight', 1, 1))]; p.fx = []; // (Resurrector sets the Deathrattle off)
    endTurnEffects(g, p);
    expect(p.log.some((l) => /Resurrector \(End of turn\): .* destroyed and came back/i.test(l))).toBe(true);
    expect(p.fx!.some((e) => e.lit?.includes(tree.uid))).toBe(true);
  });
});
