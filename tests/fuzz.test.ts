// Bug-hunting fuzzers. Every push runs a small batch (npm run test:fuzz: 15 games, 3,000 battles, about 15 seconds);
// a bigger hunt takes longer:
//   FUZZ=150 npx vitest run tests/fuzz.test.ts --testTimeout=0     full bot games with rule checks after every round
//   FUZZC=20000 npx vitest run tests/fuzz.test.ts --testTimeout=0  random battles between armies of every card (Golden too)
// Any broken rule (an impossible stat, a unit in two places, a pool count out of range, a crash, a game that never
// ends) fails the test, and the list of what broke is printed.
import { it as vit, expect } from 'vitest';
const it = (name: string, fn: () => void, t?: number) => (/full games/.test(name) ? (process.env.FUZZ ? vit : vit.skip) : (process.env.FUZZC ? vit : vit.skip))(name, fn, t);
import { newGame, selectHero, endTurn } from '../src/engine/game';
import { CARDS, CONFIG, makeUnit, def, isSpell } from '../src/engine/core';
import { runCombat } from '../src/engine/combat';
import { HEROES, pickTrinket, trinketDef } from '../src/engine/heroes';
import { profileForSkill } from '../src/engine/personas';
import type { GameState, Player, Unit } from '../src/engine/types';

const KW = new Set(['taunt', 'divineShield', 'reborn', 'venomous', 'windfury', 'resilient']);
const IDS = new Set(CARDS.map((c) => c.id));
const problems = new Map<string, number>();
const note = (k: string) => problems.set(k, (problems.get(k) ?? 0) + 1);

function checkUnit(u: Unit, where: string) {
  if (!IDS.has(u.cardId)) note(`${where}: unknown card ${u.cardId}`);
  for (const [k, v] of [['atk', u.atk], ['hp', u.hp]] as const) if (!Number.isFinite(v) || !Number.isInteger(v)) note(`${where}: ${u.cardId} ${k}=${v}`);
  if (u.atk < 0) note(`${where}: ${u.cardId} negative atk ${u.atk}`);
  if (u.hp < 1 && where !== 'shop' && !isSpell(u.cardId)) note(`${where}: ${u.cardId} hp ${u.hp}`); // (a Spell has no Health)
  for (const k of u.kw) if (!KW.has(k)) note(`${where}: ${u.cardId} bad keyword ${k}`);
  if (new Set(u.kw).size !== u.kw.length) note(`${where}: ${u.cardId} duplicate keywords ${u.kw}`);
  if (where === 'shop' && def(u.cardId).tier > CONFIG.maxTier) note(`shop offers Tier ${def(u.cardId).tier} ${u.cardId}`);
  for (const [k, v] of Object.entries(u.mem ?? {})) if (typeof v === 'number' && !Number.isFinite(v)) note(`${where}: ${u.cardId} mem.${k}=${v}`);
}
function check(g: GameState) {
  const uids = new Map<number, string>();
  // the Shop's pool: never below zero, never more copies than it started with
  for (const [id, n] of Object.entries(g.pool)) {
    const start = CONFIG.copiesPerTier[def(id).tier] ?? 0;
    if (!Number.isInteger(n) || n < 0 || n > start) note(`pool ${id} = ${n} (starts at ${start})`);
  }
  for (const p of g.players) {
    if (!Number.isFinite(p.gold) || p.gold < 0) note(`gold ${p.gold} (${p.hero})`);
    if (!Number.isFinite(p.health)) note(`health ${p.health}`);
    if (p.tier < 1 || p.tier > CONFIG.maxTier) note(`tier ${p.tier}`);
    if (p.board.length > CONFIG.boardSize) note(`board ${p.board.length} (${p.hero})`);
    if (p.hand.length > CONFIG.handSize) note(`hand ${p.hand.length} (${p.hero})`);
    if (!p.alive) continue;
    for (const [zone, list] of [['board', p.board], ['hand', p.hand], ['shop', p.shop]] as const) {
      for (const u of list) {
        checkUnit(u, zone);
        const prev = uids.get(u.uid);
        if (prev) note(`duplicate uid in ${prev} and ${zone}:${p.id} (${u.cardId})`);
        uids.set(u.uid, `${zone}:${p.id}`);
      }
    }
  }
}

it('fuzz full games', () => {
  const expert = profileForSkill(1);
  const N = Number(process.env.FUZZ ?? 120);
  let rounds = 0, stuck = 0, errors = 0;
  const heroCount = new Map<string, number>();
  const trinketsSeen = new Set<string>();
  for (let s = 0; s < N; s++) {
    const g = newGame(900000 + s * 7);
    g.simulateAll = true;
    const offer = (g.players.find((p) => p.human) as Player).heroOffer!;
    selectHero(g, offer[s % offer.length]);
    for (const p of g.players) { p.bot = { ...expert, ...(s % 3 === 0 ? { tribe: g.tribes[s % 4] } : {}) }; heroCount.set(p.hero ?? '?', (heroCount.get(p.hero ?? '?') ?? 0) + 1); }
    let guard = 0;
    try {
      while (g.phase !== 'over' && guard++ < 80) {
        // half the time players take a random trinket from their offer (bots alone only buy the priciest)
        for (const p of g.players) if (p.alive && p.trinketOffer && (s + g.round) % 2 === 0) {
          const id = p.trinketOffer[(s * 7 + p.id) % p.trinketOffer.length];
          p.gold = Math.max(p.gold, trinketDef(id).cost);
          pickTrinket(g, p, id);
          trinketsSeen.add(id);
        }
        endTurn(g); check(g); rounds++;
      }
      if (g.phase !== 'over') stuck++;
    } catch (e) {
      errors++;
      note(`EXCEPTION seed ${s} round ${g.round}: ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`);
    }
  }
  console.log(`games ${N}, rounds ${rounds}, stuck ${stuck}, errors ${errors}`);
  console.log('heroes seen', [...heroCount].map(([h, n]) => `${h}:${n}`).join(' '), 'missing', HEROES.filter((h) => !heroCount.has(h.id)).map((h) => h.id));
  console.log('trinkets taken at random', trinketsSeen.size);
  console.log([...problems].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}x ${k}`).slice(0, 60).join('\n'));
  expect({ stuck, errors, problems: [...problems.keys()].slice(0, 20) }).toEqual({ stuck: 0, errors: 0, problems: [] });
}, 3600000);

it('fuzz random combats with every card (golden too)', () => {
  problems.clear();
  const ids = CARDS.filter((c) => !c.token).map((c) => c.id);
  const toks = CARDS.filter((c) => c.token).map((c) => c.id);
  let n = 0, frames = 0, ties = 0, stale = 0;
  for (let s = 0; s < Number(process.env.FUZZC ?? 3000); s++) {
    const g = newGame(100 + s);
    const [a, b] = g.players;
    const army = (off: number) => Array.from({ length: 1 + ((s + off) % 7) }, (_, i) => {
      const id = (i + s) % 11 === 0 && toks.length ? toks[(s + i + off) % toks.length] : ids[(s * 7 + i * 13 + off * 31) % ids.length];
      const u = makeUnit(g, id, (s + i) % 5 === 0);
      if (s % 4 === 0) { u.atk += 10; u.hp += 10; }
      return u;
    });
    a.board = army(0); b.board = army(3);
    a.hand = s % 2 ? [makeUnit(g, 'orange_ninja'), makeUnit(g, ids[s % ids.length])] : [];
    try {
      const r = runCombat(g, a, b, false);
      n++; frames += r.frames.length; if (r.winner === -1) ties++; if (r.stalemate) stale++;
      if (!r || !Array.isArray(r.frames ?? [])) note('no result');
      if ((r.frames?.length ?? 0) > 5000) note(`huge combat ${r.frames.length} frames: ${a.board.map((u) => u.cardId)} vs ${b.board.map((u) => u.cardId)}`);
      for (const p of [a, b]) for (const u of [...p.board, ...p.hand]) checkUnit(u, 'after-combat');
      if (a.board.length > CONFIG.boardSize || a.hand.length > CONFIG.handSize) note(`limits after combat board ${a.board.length} hand ${a.hand.length}`);
    } catch (e) {
      note(`COMBAT EXCEPTION seed ${s}: ${(e as Error).message} | ${(e as Error).stack?.split('\n')[1]?.trim()} | ${a.board.map((u) => u.cardId + (u.golden ? '*' : ''))} vs ${b.board.map((u) => u.cardId + (u.golden ? '*' : ''))}`);
    }
  }
  console.log(`combats ${n}, avg frames ${(frames / n).toFixed(1)}, ties ${ties}, stalemates ${stale}`);
  console.log([...problems].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}x ${k}`).slice(0, 60).join('\n'));
  expect([...problems.keys()].slice(0, 20)).toEqual([]);
}, 3600000);
