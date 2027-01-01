/**
 * Card abilities. Each card id maps to a set of hooks.
 *  - Shop hooks receive a Ctx whose `board` is the player's persistent board.
 *  - Arrive effects may also be triggered during combat (Returner, Roadie); then `combat` is set and
 *    `board` holds combat units, so effects there are temporary unless they touch hand/player.
 *  - Combat hooks receive a CCtx.
 * m = 1 for normal, 2 for golden.
 */
import type { Body, Keyword, Player, Tribe, Unit, GameState } from './types';
import { ALL_TRIBES, TRIBE_NAMES, allTypes, addEnch, addKw, addTempKw, TMP_KW, addShopBuff, noteHave, CARDS, cloneUnit, def, effStats, handUnits, has, isSpell, isTribe, log, makeUnit, mult, pick, rand, removeKw, sample, tribeOf, CONFIG, onePerFaction } from './core';
import type { CUnit, Combat, Side } from './combat';
import { shopHooks } from './hooks';
import { anom, spellsFor } from './anomalies';
import { afterFx, fxRaised, fxTogether, vacuumed, withFx } from './fx';
import {
  destroyUnit, tavernDeathrattle, discoverOptions, gainNew, gainCard, inPlay, returnToPool, maxGoldFor, queueDiscover, randomCardOfTier, sellUnit, drawFromPool, runBattlecry, fitItemShop,
} from './game';

export interface Ctx {
  g: GameState;
  p: Player;
  self: Body;
  m: number;
  board: Body[];
  target?: Body;
  combat?: Combat;
  side?: Side;
}

export interface CCtx {
  g: GameState;
  c: Combat;
  side: Side;
  self: CUnit;
  m: number;
  p: Player;
  pos: number;
}

export interface Effect {
  /** a targeted play: any friendly unit, an unlocked one, or (Merge-o) an Alcove unit to Merge with */
  target?: 'friendly' | 'unlocked' | 'alcove' | 'other' | 'faction' | 'pair' | 'notgolden' | 'any'; // ('any': a unit in your army or the Shop)
  battlecry?(c: Ctx): void;
  /** a Spell cast from hand (`self` is the Spell card, which is on no board). Gems use their `battlecry` instead,
   * since cards also "play a Gem on" units in battle */
  spell?(c: Ctx): void;
  onPlay?(c: Ctx): void;
  onSell?(c: Ctx): void;
  onSellOther?(c: Ctx, sold: Unit): void;
  onBuy?(c: Ctx, u: Unit): void;
  onGain?(c: Ctx, u: Unit, how: 'buy' | 'gain'): void;
  onPlayOther?(c: Ctx, u: Unit): void;
  onBattlecry?(c: Ctx): void;
  endTurn?(c: Ctx): void;
  onRefresh?(c: Ctx): void;
  /** the Shop was refreshed, by you or not (the start-of-turn one too) */
  onAnyRefresh?(c: Ctx): void;
  startTurn?(c: Ctx): void;
  soc?(c: CCtx): void;
  /** in a battle, before each attack, while its side has room (combat.ts fireBaubles) */
  whenRoom?(c: CCtx): void;
  rally?(c: CCtx, target: CUnit): void;
  /** the Rally only damages the units next to the target: it lands together with the attack (one impact) */
  splash?: boolean;
  deathrattle?(c: CCtx): void;
  avenge?: [number, number]; // [normal, golden]
  avengeFn?(c: CCtx): void;
  onDeathAny?(c: CCtx, dead: CUnit): void;
  onRebornAny?(c: CCtx, u: CUnit): void;
  onDamaged?(c: CCtx): void;
  /** another unit on this side took damage (Arachna Witch) */
  onFriendlyDamaged?(c: CCtx, u: CUnit): void;
  /** another friendly Monster dealt damage (Old Skull-Arms) */
  onFriendlyMonsterDealt?(c: CCtx, u: CUnit): void;
  onShieldLost?(c: CCtx, u: CUnit): void;
  onRallyFriendly?(c: CCtx, u: CUnit): void;
  /** a friendly unit (this one too) attacks: before the blow */
  onFriendlyAttack?(c: CCtx, u: CUnit): void;
  /** this attacked and killed `dead` (its Attack and max Health just before the hit) */
  onAttackKill?(c: CCtx, dead: CUnit, atk: number, maxHp: number): void;
  /** this unit killed a unit (any way) */
  onKill?(c: CCtx, dead: CUnit): void;
  /** another friendly unit was summoned during battle */
  onSummonFriendly?(c: CCtx, u: CUnit): void;
  /**
   * Activate (cost): once per turn, in the Tavern, click the unit and pay `cost` Gold to do this. `target`: which of
   * your units it's aimed at ('other': any other unit; 'neverending': another Neverending unit; 'rally' / 'arrive':
   * another unit with a Rally / an Arrive). game.ts activate() runs it.
   */
  activate?: { cost: number; target?: ActTarget; run(c: Ctx): void };
  /** what this unit's Rally does when it's triggered in the Tavern (Slinger): no attack, so no target */
  rallyShop?(c: Ctx): void;
}
export type ActTarget = 'other' | 'any' | 'neverending' | 'rally' | 'arrive';

// ---------------- helpers ----------------
/** the Gems: improvable, and what "a random Gem" picks from (Omni-Gem isn't one of them) */
export const GEMS = ['purple_gem', 'tourmaline', 'pink_gem', 'green_gem', 'red_gem', 'ancient_name_brambor', 'white_gem'];

/** how many times this player has improved a Gem (Red Gem keeps its old counter) */
export function gemLevel(p: Player, id: string): number {
  return (p.gemBonus?.[id] ?? 0) + (id === 'red_gem' ? p.redGemBonus : 0);
}
export function improveGem(p: Player, id: string, n: number) {
  if (id === 'red_gem') { p.redGemBonus += n; return; }
  (p.gemBonus ??= {})[id] = (p.gemBonus[id] ?? 0) + n;
}

/** a targeted Arrive's target: the chosen unit (it can be the card itself), or a random friendly unit */
function gemTarget(c: Ctx): Body | undefined {
  return c.target ?? pick(c.g, c.board);
}

/** Banners: a random different unit (never the chosen one's own card; not a Spell) of the chosen unit's faction, up to your Shop's Tier, from the pool (an
 *  every-faction unit counts as one faction picked at random; `two`: a second copy of it is taken too) */
function sameTypeUnit(c: Ctx, of: Body, two: boolean): string | undefined {
  const d = def(of.cardId);
  const tribe = d.allTribes ? pick(c.g, ALL_TRIBES)! : d.tribe;
  const id = drawFromPool(c.g, (x) => { const e = def(x); return x !== of.cardId && !e.spell && !e.token && e.tier <= c.p.tier && (tribe === 'neutral' ? e.tribe === 'neutral' : isTribe(x, tribe)); });
  if (two && id && (c.g.pool[id] ?? 0) > 0) c.g.pool[id]--;
  return id;
}

/** "Play a Gem on a unit": its Arrive, aimed at that unit, without the Gem itself */
/**
 * "Your Spells give more stats" (Seance, Ghostmage, Academic): run a Spell's effect, then every unit of yours it gave
 * Attack or Health to gets the extra +A/+H on top (once per unit, each time the effect runs). Gems are Spells, however
 * they're played. Units a Spell creates don't count; Spells that give no stats get nothing.
 */
export function withSpellBonus(p: Player, units: Body[], run: () => void, gemBoard?: Body[]) {
  // a Gem: Invisible Hand gives every unit it gave stats to +5/+5 more (Golden +10/+10)
  const ih = gemBoard ? gemBoard.filter((b) => b.cardId === 'invisible_hand' && b.hp > 0).reduce((n, b) => n + 5 * mult(b), 0) : 0;
  const a = (p.spellAtk ?? 0) + ih, h = (p.spellHp ?? 0) + ih;
  if (!a && !h) { run(); return; }
  const before = new Map(units.map((u) => [u, [u.atk, u.hp]]));
  run();
  for (const [u, [atk, hp]] of before) if (u.hp > 0 && (u.atk > atk || u.hp > hp)) buff(u, a, h);
}

function playGemOn(c: Ctx, gemId: string, target: Body | undefined) {
  if (!target) return;
  // Specialist: Red Gems an extra time (Golden: two), however they're played; Julia: the first Gem in a turn
  const times = gemTimes(c.g, c.p, gemId, c.board, !c.combat);
  // the Gem itself isn't on the board, so it can't be "this" (Red Gem skips "itself" when picking its 3 units)
  const gem: Body = { cardId: gemId, golden: false, atk: 0, hp: 0, kw: [], mem: {} } as unknown as Body;
  const source = c.combat ? (c.self as CUnit) : undefined;
  // Gem Wizard (Kindred): +5/+5 each time you play a Gem (for this battle, when it happens in one)
  for (const b of c.board) if (b.cardId === 'gem_wizard_kindred' && b.hp > 0) { c.combat?.light(b as CUnit); buff(b, 5 * mult(b), 5 * mult(b)); }
  for (const b of c.board) if (b.cardId === 'crystal_hollow' && b.hp > 0) { c.combat?.light(b as CUnit); buff(b, 0, 3 * mult(b)); }
  spellOnUnit(c.g, c.p, target, c.combat); // (Planner)
  if (c.combat) for (const b of c.board) if (b.hp > 0 && ((b.cardId === 'gem_wizard' && gemId === 'red_gem') || b.cardId === 'invisible_hand')) c.combat.light(b as CUnit);
  for (let i = 0; i < times; i++) {
    const before = c.combat ? new Map(c.board.map((u) => [u, `${u.atk}/${u.hp}/${u.kw.join()}`])) : null;
    withSpellBonus(c.p, [...c.board], () => EFFECTS[gemId]?.battlecry?.({ ...c, self: gem, m: 1, target }), c.board);
    // in battle, show each Gem landing: a gem flies from the unit that played it to every unit it changed
    if (c.combat && before) {
      const changed = c.board.filter((u) => before.get(u) !== `${u.atk}/${u.hp}/${u.kw.join()}`) as CUnit[];
      c.combat.gemFx(changed.map((u) => u.id), source?.id, c.side!);
      c.combat.snap('trigger', { source: source?.id, note: `${source ? def(source.cardId).name + ': ' : ''}${def(gemId).name}` });
    }
  }
  snailsCount(c.g, c.p, c.board, 1, c.combat);
}

/**
 * Ballooneer's Rally: another living Azure unit gets +1/+1 (Golden: +2/+2), and the Rally itself for the rest of
 * the battle (combat.ts runs Rallies a unit has gained: mem.balloon1 / balloon2 count them by size)
 */
export function balloonRally(c: CCtx, m: number) {
  const can = c.side.units.filter((u) => u !== c.self && u.hp > 0 && isTribe(u, 'azure'));
  const without = can.filter((u) => u.cardId !== 'ballooneer' && !u.mem.balloon1 && !u.mem.balloon2); // (one that doesn't have it yet, if there is one)
  const t = pick(c.g, without.length ? without : can);
  if (!t) return;
  buff(t, 2 * m, 2 * m); // +2/+2 (Golden +4/+4)
  t.mem[`balloon${m}`] = (t.mem[`balloon${m}`] ?? 0) + 1;
}

/** the `n` highest-Attack Cloister units in hand not summoned into this battle yet (Ambush, Band Leader) */
const bestCloisterInHand = (c: CCtx, n: number) =>
  handUnits(c.p).filter((u) => isTribe(u, 'cloister') && c.c.handFree(u)).sort((a, b) => atkOf(c.p, b) - atkOf(c.p, a)).slice(0, n);

/** a shop-style context for a combat hook (so Gem Arrive effects can run in battle) */
function cctx(c: CCtx): Ctx {
  return { g: c.g, p: c.p, self: c.self, m: c.m, board: c.side.units.filter((u) => u.hp > 0), combat: c.c, side: c.side };
}

const buff = (b: Body | undefined, a: number, h: number) => {
  if (!b) return;
  b.atk += a;
  b.hp += h;
};

const gain = (c: { g: GameState; p: Player }, id: string | undefined, golden = false) => gainNew(c.g, c.p, id, golden);
/** Privateer's buff: +1, improved by 1 for each Azure unit played this game */
export const privateerN = (p: Player) => 1 + (p.azurePlayed ?? 0);

/** the faction most of your army belongs to (ties: a random one of them; none: undefined) */
function mostCommonTribe(c: Ctx): Tribe | undefined {
  const n = ALL_TRIBES.map((t) => [t, c.board.filter((u) => isTribe(u, t)).length] as const).filter(([, k]) => k > 0);
  const most = Math.max(0, ...n.map(([, k]) => k));
  return pick(c.g, n.filter(([, k]) => k === most).map(([t]) => t));
}

/** a targeted Spell's unit and the units next to it in the army */
function withNeighbours(c: Ctx): Body[] {
  const t = gemTarget(c);
  if (!t) return [];
  const i = c.board.indexOf(t);
  return [c.board[i - 1], t, c.board[i + 1]].filter((u): u is Body => !!u);
}

// ---------------- Gambler's die ----------------
/** the app turns this on: the human's Gambler rolls wait for the die on screen (tests and bots apply them at once) */
export const DICE = { defer: false };
/** what a Gambler's roll does: 1 nothing, 2 Taunt, 3 a Tier 1 Spell, 4 a Tier 1 unit, 5 +3/+3, 6 all of them */
function gamblerResult(g: GameState, p: Player, self: Unit | undefined, n: number) {
  const all = n === 6;
  if (self && (n === 2 || all)) addKw(self, 'taunt');
  if (n === 3 || all) gainNew(g, p, pick(g, spellsFor(p).filter((d) => d.tier === 1).map((d) => d.id))!);
  if (n === 4 || all) { const id = drawFromPool(g, (x) => def(x).tier === 1 && !def(x).spell); if (id) gainNew(g, p, id); }
  if (self && (n === 5 || all)) buff(self, 3, 3);
  log(p, `Gambler rolled a ${n}${all ? ': JACKPOT!' : ''}`);
}
/** a waiting roll happens now (the die has stopped; or the turn is ending): once only. (If the Gambler's gone, it still gives its cards) */
export function gamblerRoll(g: GameState, p: Player, roll: { uid: number; n: number }) {
  const i = p.pendingDice?.indexOf(roll) ?? -1;
  if (i < 0) return;
  p.pendingDice!.splice(i, 1);
  const self = [...p.board, ...p.hand].find((u) => u.uid === roll.uid);
  withFx(g, p, self ? { unit: self } : { name: 'Gambler' }, 'Gambler', () => gamblerResult(g, p, self, roll.n));
}
export function flushDice(g: GameState, p: Player) { for (const r of [...(p.pendingDice ?? [])]) gamblerRoll(g, p, r); }

// ---------------- Dragons: Crystal Eggs and Missions ----------------
/** what a Crystal Egg gives right now: +1/+1, plus this game's extras (Miniboss, Wizened Bird, Planner, Wyvern (id refiner)) */
export function eggGives(p: Player): [number, number] {
  return [1 + (p.eggAtk ?? 0), 1 + (p.eggHp ?? 0)];
}
export function improveEggs(p: Player, a: number, h: number) {
  p.eggAtk = (p.eggAtk ?? 0) + a;
  p.eggHp = (p.eggHp ?? 0) + h;
}

/** the persistent unit behind a unit (itself in the Shop; in a battle, the army unit it stands for, if it's yours for good) */
function lasting(g: GameState, p: Player, b: Body, combat?: Combat): Unit | undefined {
  if (!combat) return b as Unit;
  const cu = b as CUnit;
  const s = combat.sides[cu.side];
  if (!s?.persistent || cu.src === null) return undefined;
  return s.owner.board.find((x) => x.uid === cu.src);
}

/** Mission progress: `n` more toward `need`; true the moment it's reached (then it's Done!) */
function missionStep(u: Unit, n: number, need: number): boolean {
  if (u.mem.mDone) return false;
  u.mem.mission = (u.mem.mission ?? 0) + n;
  if (u.mem.mission < need) return false;
  u.mem.mDone = 1;
  return true;
}
export const MISSION_NEED: Record<string, number> = { crypt_drake: 18, planner: 8, devilsaur: 60, corn_snail: 3, white_worm: 40 };

/** Corn Snail's Mission: `n` Spells were played (cast by you, or Gems and Crystal Eggs your units play, in the Shop or in a
 *  battle) while it's alive in your army. +6/+6 for good, once (a copy that's only in this battle: for the battle) */
export function snailsCount(g: GameState, p: Player, board: Body[], n: number, combat?: Combat) {
  for (const b of [...board]) {
    if (b.cardId !== 'corn_snail' || b.hp <= 0 || b.mem.mDone) continue;
    const done = missionStep(b as Unit, n, MISSION_NEED.corn_snail);
    const by = 6 * mult(b);
    if (!combat) {
      if (done) withFx(g, p, { unit: b as Unit }, 'Mission done!', () => { b.atk += by; b.hp += by; });
      continue;
    }
    const u = lasting(g, p, b, combat);
    if (u) { u.mem.mission = b.mem.mission; if (done) u.mem.mDone = 1; }
    if (!done) continue;
    const hook = combat.hook;
    combat.hook = 'Corn Snail'; // (named in the Enchantments panel)
    combat.perm(b as CUnit, (x) => { x.atk += by; x.hp += by; }, by, by);
    combat.hook = hook;
    combat.snap('trigger', { source: (b as CUnit).id, note: `Corn Snail: Mission done! +${by}/+${by}` });
  }
}

/** a unit's Rally, triggered in the Shop (Slinger, Ruupart's Blade): its Shop version if it has one; otherwise its battle
 *  Rally, in a throwaway battle (Bully's damage, and Biker's gains from it). It's a Rally triggered, so Warlock grows */
export function rallyInTavern(g: GameState, p: Player, u: Unit) {
  const fx = EFFECTS[u.cardId];
  if (!fx?.rally && !fx?.rallyShop) return;
  if (fx.rallyShop) fx.rallyShop({ g, p, self: u, m: mult(u), board: p.board });
  else shopHooks.rallyInShop?.(g, p, u);
  for (const w of p.board) if (w.cardId === 'warlock') w.hp += 3 * mult(w);
}

/** a Spell was cast (or a Gem or Crystal Egg played) on this unit: Planner's Mission counts it */
export function spellOnUnit(g: GameState, p: Player, target: Body | undefined, combat?: Combat) {
  if (!target || target.cardId !== 'planner' || target.hp <= 0) return;
  const u = lasting(g, p, target, combat);
  if (!u) return;
  if (combat) target.mem.mission = (u.mem.mission ?? 0) + 1; // (the battle copy shows the count too)
  if (missionStep(u, 1, MISSION_NEED.planner)) {
    if (combat) target.mem.mDone = 1;
    improveEggs(p, 2 * mult(u), 3 * mult(u));
    log(p, `Planner's Mission is done: Crystal Eggs give an extra +${2 * mult(u)}/+${3 * mult(u)}.`);
  }
}

/** a Spell cast by a unit in a battle (Helliga's This Glow): its effect with your Spell bonuses, for the battle; it counts as a
 *  Spell played, as the Gems and Crystal Eggs units play do (Corn Snail) */
function castInBattle(c: CCtx, id: string, times: number) {
  const x = cctx(c), spell: Body = { cardId: id, golden: false, atk: 0, hp: 0, kw: [], mem: {} } as unknown as Body;
  for (let i = 0; i < times; i++) {
    withSpellBonus(c.p, [...x.board], () => EFFECTS[id]?.spell?.({ ...x, self: spell as Unit, m: 1 }));
    c.c.snap('trigger', { source: c.self.id, note: `${def(c.self.cardId).name}: ${def(id).name}` });
  }
  snailsCount(c.g, c.p, x.board, times, c.c);
}

/** the stats Crystal Eggs have given this unit (Creature of Egg) */
function noteEggs(t: Body, a: number, h: number) {
  if (!t.mem) return;
  t.mem.eggA = (t.mem.eggA ?? 0) + a;
  t.mem.eggH = (t.mem.eggH ?? 0) + h;
}

/** Growl: a Crystal Egg played on it plays Crystal Eggs on 3 other friendly units (Golden: 2 Eggs each). The Eggs a
 *  Growl plays don't set off Growls themselves (two Growls would pass Eggs back and forth for ever). */
let growlBusy = false;
function eggOnUnit(c: Ctx, t: Body) {
  if (eggBatch) { eggBatch.push(() => eggOnUnit(c, t)); return; }
  if (t.cardId !== 'growl' || t.hp <= 0 || growlBusy) return;
  const others = sample(c.g, c.board.filter((u) => u !== t && u.hp > 0), 3);
  if (!others.length) return;
  growlBusy = true;
  try {
    for (const u of others) playEggs({ ...c, self: t }, u, mult(t), false, true);
  } finally { growlBusy = false; }
  if (c.combat) c.combat.snap('trigger', { source: (t as CUnit).id, note: `Growl: Crystal Eggs on ${others.length} units` });
}

/**
 * A unit plays `n` Crystal Eggs on `target` (in a battle they last for the battle, unless `lasting`: Razorfin). Eggs are
 * Spells: Ghostmage, Academic and Seance add to them, Garland grows, and Planner counts them.
 */
export function playEggs(c: Ctx, target: Body | undefined, n: number, forGood = false, quiet = false) {
  const source = c.combat ? (c.self as CUnit) : undefined;
  for (let i = 0; i < n; i++) {
    if (!target || target.hp <= 0) return;
    const [a, h] = eggGives(c.p);
    if (forGood && c.combat) {
      const ea = a + (c.p.spellAtk ?? 0), eh = h + (c.p.spellHp ?? 0);
      c.combat.hook = 'Crystal Egg'; // (the Enchantments panel names the Egg, not whichever card's effect ran last)
      c.combat.perm(target as CUnit, (u) => { u.atk += ea; u.hp += eh; }, ea, eh);
    } else withSpellBonus(c.p, [...c.board], () => buff(target, a, h));
    eggOnUnit(c, target);
    noteEggs(target, a, h);
    spellOnUnit(c.g, c.p, target, c.combat);
    if (c.combat) c.combat.gemFx([(target as CUnit).id], source?.id, c.side!);
  }
  // (quiet: the caller shows several at once, as one step)
  if (c.combat && n > 0 && !quiet) c.combat.snap('trigger', { source: source?.id, note: `${source ? def(source.cardId).name + ': ' : ''}${n > 1 ? `${n} Crystal Eggs` : 'Crystal Egg'}` });
  if (eggBatch) return; // (playEggsOnAll does these for the lot)
  snailsCount(c.g, c.p, c.board, n, c.combat);
}

/** while Eggs are landing on many units at once: what reacts to an Egg (Growl), kept for after they've all landed */
let eggBatch: (() => void)[] | null = null;
/** `n` Crystal Eggs on each of these units, all landing at the same time (one step in a battle, one moment in the Shop); then
 *  whatever reacts to them (Helliga, Corn Snail, Growl) */
function playEggsOnAll(c: Ctx, targets: Body[], n: number, note: string) {
  if (!targets.length) return;
  const after: (() => void)[] = [];
  eggBatch = after;
  try { for (const u of targets) playEggs(c, u, n, false, true); } finally { eggBatch = null; }
  if (c.combat) c.combat.snap('trigger', { source: (c.self as CUnit).id, note });
  else fxTogether();
  snailsCount(c.g, c.p, c.board, n * targets.length, c.combat);
  for (const f of after) f();
}

// ---------------- Monsters: Beetles ----------------
/** "Your Beetles have +a/+h this game": for good (not from a practice battle's copy), and the Beetles fighting now too */
function beetleBoost(c: Ctx, a: number, h: number) {
  if (!c.combat || c.side?.persistent) { c.p.beetleAtk = (c.p.beetleAtk ?? 0) + a; c.p.beetleHp = (c.p.beetleHp ?? 0) + h; }
  if (c.combat && c.side) for (const x of c.side.units) if (x.cardId === 'beetle' && x.hp > 0) { x.atk += a; x.hp += h; }
}
/** a token summoned beside this unit: in the Shop into your army (if there's room), in a battle into the fight */
function summonBeside(c: Ctx, id: string, golden: boolean) {
  if (c.combat && c.side) {
    if (c.combat.spawn(c.side, id, golden, c.side.units.indexOf(c.self as CUnit) + 1)) c.combat.snap('trigger', { note: `${def(c.self.cardId).name}: Summon ${def(id).name}` });
    return;
  }
  const fits = c.p.board.length < CONFIG.boardSize;
  // Returner, in the Shop: +3/+3 (+9/+9 if it didn't fit) for each Neverending unit summoned
  if (isTribe(id, 'neverending')) for (const r of c.p.board) if (r.cardId === 'returner') { const n = (fits ? 3 : 9) * mult(r); buff(r, n, n); }
  if (!fits) return;
  const i = c.p.board.indexOf(c.self as Unit);
  c.p.board.splice(i < 0 ? c.p.board.length : i + 1, 0, makeUnit(c.g, id, golden));
}

export const MAUSOLEUM_DEATHS = 15;
/** a friendly unit died (in one of your battles, or destroyed in the Shop): each Mausoleum in your hand counts it. At 15 it
 *  becomes Golden, keeping its extra stats, with the usual reward when you play it. True if one just did. */
export function handDeaths(p: Player): boolean {
  let any = false;
  for (const u of p.hand) {
    if (u.cardId !== 'mausoleum' || u.golden) continue;
    u.mem.deaths = (u.mem.deaths ?? 0) + 1;
    if (u.mem.deaths < MAUSOLEUM_DEATHS) continue;
    const d = def(u.cardId);
    u.golden = true; u.atk += d.atk; u.hp += d.hp;
    u.mem.tripleReward = 1;
    log(p, `${d.name} became Golden!`);
    any = true;
  }
  return any;
}

/** (Resurrector) destroy a unit in your army and bring an exact copy back, left of `by`. The copy always has room: if the
 * Deathrattle filled the army, the last unit it summoned gives way */
function resurrect(g: GameState, p: Player, t: Unit, by: Unit) {
  const copy = cloneUnit(t);
  copy.uid = g.nextUid++;
  const at = p.board.indexOf(t), had = new Set(p.board.map((u) => u.uid));
  p.board.splice(at, 1); // (not returned to the pool: the copy is the same card)
  handDeaths(p);
  tavernDeathrattle(g, p, t, at);
  if (p.board.length >= CONFIG.boardSize) {
    const extra = [...p.board].reverse().find((u) => !had.has(u.uid));
    if (extra) p.board.splice(p.board.indexOf(extra), 1);
  }
  for (const r of p.board) if (r.cardId === 'returner') buff(r, 3 * mult(r), 3 * mult(r));
  p.board.splice(Math.max(0, p.board.indexOf(by)), 0, copy);
  fxRaised(t.uid, copy.uid);
}

/** Sorrow Cave (id courier): you played a card (a unit or a Spell, Gems and Crystal Eggs too) while it was in your army: every 5th gives your units +2/+2 (Golden +4/+4) */
export function cardPlayed(g: GameState, p: Player, card: Unit) {
  for (const b of [...p.board]) {
    if (b.cardId !== 'courier' || b === card) continue; // (itself doesn't count)
    b.mem.cards = (b.mem.cards ?? 0) + 1;
    if (b.mem.cards < 5) continue;
    b.mem.cards -= 5;
    withFx(g, p, { unit: b }, 'Ability', () => { for (const u of p.board) buff(u, 2 * mult(b), 2 * mult(b)); });
  }
}

/** Every Gold you gain goes through here (not a turn's own Gold). CFO: each time, however much it is, your Business Demons get +1/+1 (Golden +2/+2) */
export function gainGold(g: GameState, p: Player, n: number) {
  if (n <= 0) return;
  p.gold += n;
  goldGained(g, p);
}
export function goldGained(g: GameState, p: Player) {
  if (!p.board.some((b) => b.cardId === 'cfo')) return;
  afterFx(() => {
    for (const b of [...p.board]) if (b.cardId === 'cfo') withFx(g, p, { unit: b }, 'Ability', () => { for (const u of p.board) if (isTribe(u, 'demons')) buff(u, mult(b), mult(b)); });
  });
}

/** Every Gold you spend goes through here (Drill Sgt. counts it) */
export function spendGold(g: GameState, p: Player, n: number) {
  p.gold -= n;
  if (n <= 0) return;
  p.spentThisTurn = (p.spentThisTurn ?? 0) + n;
  for (const b of [...p.board]) {
    // Drill Sgt.: every 8 Gold spent (while it's in your army), a random Gem (Golden: 2)
    if (b.cardId === 'drill_sgt') {
      b.mem.spent8 = (b.mem.spent8 ?? 0) + n;
      while (b.mem.spent8 >= 8) {
        b.mem.spent8 -= 8;
        const gems = GEMS.filter((id) => { const t = def(id).tribe; return t === 'neutral' || g.tribes.includes(t); });
        withFx(g, p, { unit: b }, 'Ability', () => { for (let i = 0; i < mult(b); i++) gainNew(g, p, pick(g, gems)); });
      }
    }
  }
}

const FARMER_TURNS = 3;
/** a Spell that gives Shop units stats for good (Potato Gem, Favor): "your Spells give more" counts for these too */
function spellShopBuff(p: Player, key: Tribe | 'all', atk: number, hp: number, src: string) {
  addShopBuff(p, key, atk + (p.spellAtk ?? 0), hp + (p.spellHp ?? 0), src);
}
/** a Potato Gem's Health right now (2, +1 per improvement) */
export function potatoHp(p: Player): number {
  return 2 + gemLevel(p, 'ancient_name_brambor');
}

function discover(c: Ctx, filter: (id: string) => boolean, reason: string, times: number) {
  for (let i = 0; i < times; i++) {
    const opts = discoverOptions(c.g, filter);
    if (c.combat) gain(c, pick(c.g, opts));
    else queueDiscover(c.g, c.p, opts, reason);
  }
}

function discoverFrom(c: Ctx, ids: string[], reason: string, times: number) {
  for (let i = 0; i < times; i++) {
    const opts = sample(c.g, [...new Set(ids)], 3);
    if (!opts.length) return;
    if (c.combat) gain(c, pick(c.g, opts));
    else queueDiscover(c.g, c.p, opts, reason);
  }
}

function hpOf(p: Player, u: Unit) {
  return effStats(p, u, 'hand').hp;
}
function atkOf(p: Player, u: Unit) {
  return effStats(p, u, 'hand').atk;
}

const randomTier = (c: { g: GameState }, tier: number) => randomCardOfTier(c.g, tier);
const randomTribeUpTo = (c: { g: GameState; p: Player }, tribe: string, not?: string) =>
  drawFromPool(c.g, (id) => id !== not && isTribe(id, tribe as Tribe) && def(id).tier <= c.p.tier); // units of every faction count

// ---------------- the cards ----------------
/** Bristleback, Quill. Avenge (2): 2 Crystal Eggs on each of your Dragons (Golden: 4) */
const dragonEggs: Effect = {
  avenge: [2, 2],
  avengeFn: (c) => { const cc = cctx(c); for (const u of cc.board.filter((x) => isTribe(x, 'dragons'))) playEggs(cc, u, 2 * c.m); },
};
export const EFFECTS: Record<string, Effect> = {

  spelltank: {
    // Rally: 2 random Tier 1 Spells to your hand (Golden: 4)
    rally: (c) => { for (let i = 0; i < 2 * c.m; i++) gain(c, pick(c.g, spellsFor(c.p).filter((d) => d.tier === 1).map((d) => d.id))); },
    rallyShop: (c) => { for (let i = 0; i < 2 * c.m; i++) gain(c, pick(c.g, spellsFor(c.p).filter((d) => d.tier === 1).map((d) => d.id))); },
  },

  dwelling: {
    // Brambor in the Tavern have +2/+2 (Golden +4/+4) while this is in play: core.tavernAura
  },
  enforcer: {
    // End of Turn: the Shop unit with the most Health goes back to the pool, and this gains its stats (Golden: double).
    // With several Vacuumers each takes its own, in army order, until no units are left
    endTurn: (c) => {
      const us = c.p.shop.filter((u) => !isSpell(u));
      if (!us.length) return;
      const u = us.reduce((a, b) => (b.hp > a.hp ? b : a));
      const { atk, hp } = u;
      c.p.shop.splice(c.p.shop.indexOf(u), 1);
      returnToPool(c.g, u);
      vacuumed(u.uid);
      buff(c.self, atk * c.m, hp * c.m);
    },
  },

  // ---------------- Activate units: once per turn, pay Gold and click them ----------------
  quina: {
    // each of your Brambor units (Quina too) gains the stats of a random Tavern unit (which stays there; Golden: double)
    activate: {
      cost: 2,
      run: (c) => {
        const shop = c.p.shop.filter((u) => !isSpell(u));
        for (const u of c.board.filter((x) => isTribe(x, 'brambor'))) {
          const s = pick(c.g, shop);
          if (s) buff(u, s.atk * c.m, s.hp * c.m);
        }
      },
    },
  },
  wishing_well: {
    // Activate (2): your units +1/+2 (Golden +2/+4)
    activate: { cost: 2, run: (c) => { for (const u of c.board) buff(u, c.m, 2 * c.m); } },
  },
  ash: {
    // Reborn. Deathrattle: your Neverending units +2/+4 (Golden +4/+8), for this battle
    deathrattle: (c) => { for (const u of c.side.units) if (u.hp > 0 && u !== c.self && isTribe(u, 'neverending')) buff(u, 2 * c.m, 4 * c.m); },
  },
  mausoleum: {}, // after 15 friendly units die while it's in your hand, it becomes Golden: handDeaths
  slinger: {
    // the chosen unit's Rally happens now, in the Shop, without an attack (one that needs a target does nothing)
    activate: {
      cost: 2, target: 'rally',
      run: (c) => {
        const t = c.target as Unit | undefined;
        if (!t) return;
        for (let i = 0; i < c.m; i++) rallyInTavern(c.g, c.p, t);
      },
    },
  },
  bunnker: {
    activate: { cost: 1, run: (c) => { for (let i = 0; i < c.m; i++) gain(c, pick(c.g, spellsFor(c.p).filter((d) => d.tier === 2).map((d) => d.id))); } },
  },
  keeper: {
    // the chosen unit's Arrive happens again (a targeted one picks its own target at random)
    activate: {
      cost: 1, target: 'arrive',
      run: (c) => { const t = c.target as Unit | undefined; if (t) for (let i = 0; i < c.m; i++) runBattlecry(c.g, c.p, t); },
    },
  },
  conjurer: {
    // the unit in the Tavern with the most Attack goes to your hand, free (Golden: the top 2)
    activate: {
      cost: 2,
      run: (c) => {
        for (let i = 0; i < c.m; i++) {
          const units = c.p.shop.filter((u) => !isSpell(u));
          if (!units.length) return;
          const best = units.reduce((a, b) => (b.atk > a.atk ? b : a));
          c.p.shop.splice(c.p.shop.indexOf(best), 1);
          gainCard(c.g, c.p, best);
        }
      },
    },
  },
  // ===== Neverending Party =====
  skeleton: {
    deathrattle: (c) => c.c.spawnMany(c.side, 'skel', false, c.m === 2 ? 4 : 2, c.pos),
  },
  buzz_boink: {
    // Bzbznq#: End of Turn: your Spells give an extra +1/+1 this game (Golden +2/+2)
    endTurn: (c) => { c.p.spellAtk = (c.p.spellAtk ?? 0) + c.m; c.p.spellHp = (c.p.spellHp ?? 0) + c.m; },
  },
  ashlie: {
    battlecry: (c) => {
      c.p.tribeAtk.neverending = (c.p.tribeAtk.neverending ?? 0) + c.m;
      noteHave(c.p, 'tribe:neverending', 'Ashlie', c.m, 0);
      if (c.combat) for (const u of c.board) if (isTribe(u, 'neverending')) u.atk += c.m;
    },
  },
  bramble: {
    onDeathAny: (c, dead) => { if (isTribe(dead, 'neverending')) c.self.atk += c.m; },
  },
  thicket: {
    // Party Priest: out of the game since 0.16.458, kept for matches saved before.
    // Deathrattle: Reborn to a random friendly unit (Golden: 2)
    deathrattle: (c) => {
      for (const u of sample(c.g, c.side.units.filter((x) => x.hp > 0 && !has(x, 'reborn')), c.m)) addKw(u, 'reborn');
    },
  },
  sickle: {
    splash: true,
    rally: (c, t) => { for (const u of c.c.adjacent(t)) c.c.damage(u, 4 * c.m, c.self); }, // Golden: 8
  },
  mob_boss: {
    // after a friendly unit is Reborn: your right-most Neverending unit gets +X/+X, X = its Attack (Golden: double), for this battle
    onRebornAny: (c, r) => {
      if (r.side !== c.self.side) return;
      const t = [...c.side.units].reverse().find((u) => u.hp > 0 && !u.processed && isTribe(u, 'neverending'));
      if (!t || r.atk <= 0) return;
      buff(t, r.atk * c.m, r.atk * c.m);
      c.c.snap('trigger', { source: c.self.id, note: `Mob Boss: +${r.atk * c.m}/+${r.atk * c.m}` });
    },
  },
  funeral: {
    onRebornAny: (c) => c.c.perm(c.self, (u) => { u.hp += 2 * c.m; }, 0, 2 * c.m),
  },
  lich: {
    deathrattle: (c) => { for (let i = 0; i < c.m; i++) playGemOn(cctx(c), 'purple_gem', pick(c.g, c.side.units.filter((u) => u.hp > 0 && u !== c.self))); },
  },
  necromancer: {
    deathrattle: (c) => c.c.spawnMany(c.side, 'skeleton', c.m === 2, 2, c.pos),
  },
  romance: {
    avenge: [2, 2],
    avengeFn: (c) => {
      if (c.side.persistent) { c.p.tribeAtk.neverending = (c.p.tribeAtk.neverending ?? 0) + c.m; noteHave(c.p, 'tribe:neverending', 'Organizer', c.m, 0); } // (not in a practice battle)
      for (const u of c.side.units) if (isTribe(u, 'neverending')) u.atk += c.m;
    },
  },
  castleabra: {
    // Deathrattle: your Neverending units have +2 Attack (Golden +4) for the rest of the game: the ones in this battle now,
    // and everywhere after (army, hand, Tavern, Discovers: see ownerBonus)
    deathrattle: (c) => {
      if (c.side.persistent) {
        c.p.tribeAtk.neverending = (c.p.tribeAtk.neverending ?? 0) + 2 * c.m;
        noteHave(c.p, 'tribe:neverending', 'Castleabra', 2 * c.m, 0);
      }
      for (const u of c.side.units) if (u.hp > 0 && isTribe(u, 'neverending')) u.atk += 2 * c.m;
    },
  },
  ancient_name_neverending: {
    // Resurrector (was Ancient Name; the id stays so saves still load). End of Turn: the Neverending unit to its left is
    // destroyed (its Deathrattle goes off, for good, as with Mausoleum), then an exact copy takes its place (Golden: twice)
    endTurn: (c) => {
      for (let k = 0; k < c.m; k++) {
        const t = c.p.board[c.p.board.indexOf(c.self as Unit) - 1];
        if (!t || !isTribe(t, 'neverending') || t.mem.locked) return;
        resurrect(c.g, c.p, t, c.self as Unit);
      }
    },
  },
  returner: {}, // whenever you summon a Neverending unit: +3/+3 for good, +9/+9 if it didn't fit (combat.ts returnerGrow; summonBeside)
  abandon: {
    // Caravan (id kept as 'abandon' so saves still load). Avenge (4): get a random Neverending unit (Golden: 2);
    // Deathrattle: summon every one it got this battle from your hand, for this battle only (the cards stay in hand)
    avenge: [4, 4],
    avengeFn: (c) => {
      if (!c.side.persistent) return;
      for (let i = 0; i < c.m; i++) {
        const id = drawFromPool(c.g, (cid) => isTribe(cid, 'neverending') && def(cid).tier <= c.side.tier);
        if (!id) break;
        const u = makeUnit(c.g, id);
        gainCard(c.g, c.p, u);
        c.self.mem[`got${u.uid}`] = 1;
      }
    },
    deathrattle: (c) => {
      let pos = c.pos >= 0 ? c.pos : c.side.units.length;
      for (const k of Object.keys(c.self.mem)) {
        if (!k.startsWith('got')) continue;
        const uid = Number(k.slice(3));
        const u = [...c.p.hand, ...(c.p.overflow ?? [])].find((x) => x.uid === uid);
        if (u && c.c.spawnUnit(c.side, u, pos)) pos++;
      }
    },
  },

  // ===== Azure Order =====
  lake: {}, // Haunted Lake: when you buy it, you take 2 damage (game.ts buy)
  rich_kid: { onSell: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'coin'); } },
  bartender: {}, // whenever a card is added to your hand (game.ts cardAdded)
  cfo: {}, // gainGold
  esperanta: {}, // Flaming Yardstick: your Arrives trigger an extra time: battlecryTimes
  sea_queen: {}, // your Deathrattles and Arrives trigger twice: battlecryTimes, and the Deathrattle count in combat.ts
  mechazoid_omnicron: {}, // Mergeable (game.ts play)
  magic_muscleman: {
    // Start of Combat: its Attack and Health become the highest Attack and the highest Health on the battlefield
    soc: (c) => {
      const all = c.c.sides.flatMap((s) => s.units.filter((u) => u.hp > 0 && !u.processed));
      const a = Math.max(...all.map((u) => u.atk)), h = Math.max(...all.map((u) => u.hp));
      c.self.atk = a; c.self.hp = h;
      c.c.snap('trigger', { source: c.self.id, note: `Muscleman: ${a}/${h}` });
    },
  },
  recurring_nightmare: {
    // another Neverending unit gets "Deathrattle: Summon a Recurring Nightmare" (Golden: two of them do)
    deathrattle: (c) => {
      const others = c.side.units.filter((u) => u !== c.self && u.hp > 0 && !u.processed && isTribe(u, 'neverending'));
      for (const t of sample(c.g, others, c.m)) {
        t.mem.nightmare = (t.mem.nightmare ?? 0) + 1;
        c.c.snap('trigger', { source: t.id, note: 'Gained: Deathrattle: Summon a Nightmare' });
      }
    },
  },
  purple_gem: {
    // +2/+2 for good (+1/+1 per improvement), and Reborn until your next turn
    target: 'friendly',
    battlecry: (c) => {
      const t = gemTarget(c);
      if (!t) return;
      const n = (2 + gemLevel(c.p, 'purple_gem')) * c.m;
      buff(t, n, n);
      addTempKw(t, 'reborn', !!c.combat);
    },
  },

  tourmaline: {
    // Blue Gem: +1/+1 for good (+1/+1 more per improvement), and Bubble until next turn
    target: 'friendly',
    battlecry: (c) => {
      const t = gemTarget(c);
      if (!t) return;
      const n = (1 + gemLevel(c.p, 'tourmaline')) * c.m;
      buff(t, n, n);
      addTempKw(t, 'divineShield', !!c.combat);
    },
  },

  command: {
    battlecry: (c) => discover(c, (id) => def(id).tier === 1, 'Discover a Tier 1 unit', c.m),
  },
  royal_guard: {
    deathrattle: (c) => c.c.spawnMany(c.side, 'shield_azure', false, c.m === 2 ? 4 : 2, c.pos),
  },
  message: {
    // +2/+2 (Golden +4/+4) to your units with Taunt or Bubble
    battlecry: (c) => { for (const u of c.board) if (has(u, 'taunt') || has(u, 'divineShield')) buff(u, 2 * c.m, 2 * c.m); },
  },
  front_and_center: {
    // Bubble to two Azure units (Golden: four; ones without it; this one counts)
    soc: (c) => {
      const pool = c.side.units.filter((u) => u.hp > 0 && isTribe(u, 'azure') && !has(u, 'divineShield'));
      for (const u of sample(c.g, pool, 2 * c.m)) addKw(u, 'divineShield');
    },
  },
  knight: {
    rallyShop: (c) => { for (const u of c.board) if (isTribe(u, 'azure')) u.atk += 4 * c.m; },
    rally: (c) => { for (const u of c.side.units) if (isTribe(u, 'azure')) u.atk += 4 * c.m; },
  },
  longbow: {
    // Golden: one hit for double its Attack
    avenge: [2, 2],
    avengeFn: (c) => c.c.damage(c.c.randomEnemy(c.side), c.self.atk * c.m, c.self),
  },
  time_cannot_destroy: {
    // Ice Golem. Avenge (3): this and the units beside it +10/+10 (Golden: +20/+20)
    avenge: [3, 3],
    avengeFn: (c) => { for (const u of [c.self, ...c.c.adjacent(c.self)]) buff(u, 10 * c.m, 10 * c.m); },
  },
  jim: {
    // after the Shop is refreshed (the start-of-turn one included, like Root): its right-most unit, +2 Attack (Golden +4) and Reborn
    onAnyRefresh: (c) => {
      const u = c.p.shop.filter((x) => !isSpell(x)).pop();
      if (!u) return;
      const nk: Keyword[] = has(u, 'reborn') ? [] : ['reborn'];
      u.atk += 2 * c.m;
      for (const k of nk) addKw(u, k);
      addEnch(u, 'Jim', 2 * c.m, 0, nk);
    },
  },
  catapult: {
    // 25 damage (Golden: 50) to the right-most enemy unit
    soc: (c) => {
      const live = c.c.enemy(c.side).units.filter((u) => u.hp > 0);
      if (live.length) c.c.damage(live[live.length - 1], 25 * c.m, c.self);
    },
  },
  remember: {
    // passive: the Azure units next to it at the start of a battle keep what they gain in it (see Combat.keepGains)
  },
  gelf_lanz: {
    // gains the Attack of the unit it attacks (Golden: double), for this battle
    rally: (c, t) => { c.self.atk += Math.max(0, t.atk) * c.m; },
  },
  ocean_sky: {
    // Wizard Tower: +2/+2 to your Azure units at Start of Combat, +1/+1 more for every Spell you've cast since (Golden doubles; counted in castSpell, game.ts)
    soc: (c) => {
      const n = (2 + (c.self.mem.imp ?? 0)) * c.m;
      for (const u of c.side.units) if (u.hp > 0 && isTribe(u, 'azure')) buff(u, n, n);
    },
  },
  commitment: {
    // Vivi: +1/+1 to your units at Start of Combat, +1/+1 more for every Spell you've cast since (Golden doubles; counted in castSpell, game.ts)
    soc: (c) => {
      const n = (1 + (c.self.mem.imp ?? 0)) * c.m;
      for (const u of c.side.units) if (u.hp > 0) buff(u, n, n);
    },
  },
  // ===== Kindred Society =====
  doctor: {
    // Fighter: Rally: play 2 Pink Gems on this (Golden: 4)
    rally: (c) => { for (let i = 0; i < 2 * c.m; i++) playGemOn(cctx(c), 'pink_gem', c.self); },
    rallyShop: (c) => { for (let i = 0; i < 2 * c.m; i++) playGemOn(c, 'pink_gem', c.self); },
  },
  librarian: {
    battlecry: (c) => {
      const tier = Math.min(CONFIG.maxTier, c.p.tier + 1);
      discover(c, (id) => def(id).tier === tier, `Discover a Tier ${tier} unit`, c.m);
    },
  },
  architect: {
    endTurn: (c) => { c.self.hp += 2 * c.m; },
  },
  patchwork: {
    onGain: (c, u) => { if (isTribe(u, 'kindred')) buff(c.self, 5 * c.m, 5 * c.m); },
  },
  hug: {
    // Dancer (was Stuffie Magic): Start of Combat: your Kindred units +2/+2 for this battle (Golden +4/+4)
    soc: (c) => { for (const u of c.side.units) if (u.hp > 0 && isTribe(u, 'kindred')) buff(u, 2 * c.m, 2 * c.m); },
  },
  pink_gem: {
    // +3 Health for good (+2 per improvement), and Taunt until next turn
    target: 'friendly',
    battlecry: (c) => {
      const t = gemTarget(c);
      if (!t) return;
      buff(t, 0, (3 + gemLevel(c.p, 'pink_gem') * 2) * c.m);
      addTempKw(t, 'taunt', !!c.combat);
    },
  },

  // Turtlepult (whenever another friendly unit gains stats: +2 Health) is handled by peebSync (fx.ts) in the shop and Combat.peebSync in battle
  peebnup_bubber: {},
  elemental: {
    onSellOther: (c, sold) => { if (isTribe(sold, 'kindred')) buff(c.self, sold.atk * c.m, sold.hp * c.m); },
  },
  manager: {}, // whenever a unit with Taunt is attacked, your units get +1/+1 for the battle: combat.ts attackOnce
  defender: {}, // a Kindred unit you play gets Bubble until next turn (game.ts play)
  therapist: {
    // your Kindred units +2/+2 (Golden +4/+4); if you lost your last battle, again
    battlecry: (c) => {
      const n = 2 * c.m;
      for (let k = 0; k < (c.p.lostLast ? 2 : 1); k++) for (const u of c.board.filter((x) => isTribe(x, 'kindred'))) buff(u, n, n);
    },
  },
  vulnerability: {}, // passive, see combat
  builder: {
    // End of Turn: discard the right-most card in your hand to gain 2 Pink Gems (Golden: 4)
    endTurn: (c) => {
      const t = c.p.hand[c.p.hand.length - 1];
      if (!t) return;
      c.p.hand.pop();
      if (!isSpell(t)) returnToPool(c.g, t);
      log(c.p, `Builder discarded ${def(t.cardId).name}.`);
      for (let i = 0; i < 2 * c.m; i++) gain(c, 'pink_gem');
    },
  },
  contractor: {
    // a unit +1 Health for each Gold you spent this turn (Golden: +2)
    target: 'friendly',
    battlecry: (c) => { const t = gemTarget(c); if (t) buff(t, 0, (c.p.spentThisTurn ?? 0) * c.m); },
  },
  privateer: {
    // Arrive and Rally: your Azure units +1/+1, +1/+1 more for each Azure unit you've played this game (Golden: double)
    battlecry: (c) => { const n = privateerN(c.p) * c.m; for (const u of c.board.filter((x) => isTribe(x, 'azure'))) buff(u, n, n); },
    rally: (c) => { const n = privateerN(c.p) * c.m; for (const u of c.side.units) if (u.hp > 0 && isTribe(u, 'azure')) buff(u, n, n); },
    rallyShop: (c) => { const n = privateerN(c.p) * c.m; for (const u of c.board.filter((x) => isTribe(x, 'azure'))) buff(u, n, n); },
  },
  // Game Designer: out of the game since 0.16.509, kept for matches saved before
  '1000_miles': {
    // Discover a unit of a faction you have no unit of (Golden: twice)
    // (a unit that's All Types, by itself or made so by Orange Cab, isn't counted as having them all)
    battlecry: (c) => {
      const n = new Map(ALL_TRIBES.map((t) => [t, c.board.filter((u) => u !== c.self && !allTypes(u) && isTribe(u, t)).length]));
      const ok = (id: string) => { const d = def(id); return d.tier <= c.p.tier && d.tribe !== 'neutral' && !d.allTribes; };
      const can = (id: string, max: number) => ok(id) && n.get(def(id).tribe as Tribe)! <= max;
      // one of each already: the factions you have fewest of, rather than nothing
      const left = Object.keys(c.g.pool).filter((id) => c.g.pool[id] > 0 && ok(id));
      const fewest = Math.min(99, ...left.map((id) => n.get(def(id).tribe as Tribe)!));
      discover(c, (id) => can(id, fewest), fewest ? 'Discover a unit of a faction you have the fewest of' : 'Discover a unit of a faction you have none of', c.m);
    },
  },
  barton: {
    soc: (c) => buff(c.self, c.self.atk * c.m, c.self.hp * c.m),
  },
  life: {
    // Crystal Gem: a Pink Gem into your hand at the end of each turn (Golden: two)
    endTurn: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'pink_gem'); },
  },
  restore: {
    // Magician. Arrive: play a Pink Gem on a unit; if it was Kindred, your Pink Gems improve (Golden: 2 of each)
    target: 'friendly',
    battlecry: (c) => {
      const t = gemTarget(c); if (!t) return;
      for (let i = 0; i < c.m; i++) playGemOn(c, 'pink_gem', t);
      if (isTribe(t, 'kindred')) improveGem(c.p, 'pink_gem', c.m);
    },
  },
  charlie: {
    // Deathrattle: your Pink Gems improve (Golden: twice)
    deathrattle: (c) => { if (c.side.persistent) improveGem(c.p, 'pink_gem', c.m); },
  },
  gem_wizard_kindred: {}, // Gem Wizard (Kindred): +5/+5 whenever you play a Gem (game.ts castSpell; playGemOn in battle)
  honeysuckle_kindred: {
    // Deathrattle: Gain a random Kindred unit (Golden: 2), up to your Tier like every "random" card
    deathrattle: (c) => { for (let i = 0; i < c.m; i++) gain(c, randomTribeUpTo(c, 'kindred')); },
  },
  devotion: {
    // When you sell this (like Exploit): the Quest starts
    onSell: (c) => { c.p.quests.push({ kind: 'devotion', have: 0, need: c.m === 2 ? 4 : 10, reward: c.m === 2 ? 1 : 0 }); }, // reward 1: Greater
  },

  // ===== Brambor =====
  sapling: {
    // Arrive: gain a Potato Gem (Golden: 2)
    battlecry: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'ancient_name_brambor'); },
  },
  farmer: {
    // At the end of every 3rd turn in your army: a random Brambor of your Tier or lower (Golden: 2). A turn counts once
    // even when End of Turn effects go off an extra time; that gives an extra Brambor on the 3rd
    endTurn: (c) => {
      const m = c.self.mem;
      if (m.mDone) { delete m.mDone; m.turns = 0; } // (a save from when it gave only once)
      if (m.at !== c.g.round) { m.at = c.g.round; m.turns = (m.turns ?? 0) + 1; }
      else if (m.paid !== c.g.round) return;
      if (m.turns < FARMER_TURNS && m.paid !== c.g.round) return;
      m.paid = c.g.round; m.turns = 0;
      for (let i = 0; i < c.m; i++) gain(c, drawFromPool(c.g, (id) => isTribe(id, 'brambor') && !def(id).spell && !def(id).token && def(id).tier <= c.p.tier));
    },
  },
  organizer: {
    // Planter: Start of Combat: plays a Potato Gem (Golden: 2): Tavern units have +1 Health for good (a real battle only)
    soc: (c) => { for (let i = 0; i < c.m; i++) playGemOn(cctx(c), 'ancient_name_brambor', c.self); },
  },
  helliga: {
    // whenever a friendly unit attacks (herself too), she casts This Glow (Golden: twice)
    onFriendlyAttack: (c) => castInBattle(c, 'this_glow', c.m),
  },
  honeysuckle_brambor: {
    // Foxglove. Deathrattle: a Potato Gem to your hand (Golden: 2)
    deathrattle: (c) => { if (c.side.persistent) for (let i = 0; i < c.m; i++) gain(c, 'ancient_name_brambor'); },
  },
  root: {
    // Arrive: for the rest of the game, each Refresh gives a random Tavern unit +6/+6 (see reroll; Golden: twice)
    battlecry: (c) => { c.p.rootRefresh = (c.p.rootRefresh ?? 0) + c.m; },
  },
  splashmaster: {
    rally: (c, t) => {
      removeKw(t, 'taunt');
      removeKw(t, 'reborn');
      if (c.m === 2) removeKw(t, 'divineShield');
    },
  },
  elder: {
    // another (random) Brambor unit gets its Attack (Golden: double)
    soc: (c) => { const u = pick(c.g, c.side.units.filter((x) => x !== c.self && x.hp > 0 && isTribe(x, 'brambor'))); if (u) u.atk += c.self.atk * c.m; },
  },
  cursed_vines: {
    // a Potato Gem (Golden: 2)
    rallyShop: (c) => { for (let i = 0; i < c.m; i++) playGemOn(c, 'ancient_name_brambor', c.self); },
    rally: (c) => { for (let i = 0; i < c.m; i++) playGemOn(cctx(c), 'ancient_name_brambor', c.self); },
  },
  gem_digger: {
    // 2 Green Gems to your hand (Golden: 4)
    rallyShop: (c) => { for (let i = 0; i < 2 * c.m; i++) gain(c, 'green_gem'); },
    rally: (c) => { if (c.side.persistent) for (let i = 0; i < 2 * c.m; i++) gain(c, 'green_gem'); },
  },
  witch: {
    rally: (c) => { for (let i = 0; i < c.m; i++) c.c.damage(c.c.randomEnemy(c.side), c.self.atk, c.self); },
  },
  warlock: {
    onRallyFriendly: (c) => c.c.perm(c.self, (u) => { u.hp += 3 * c.m; }, 0, 3 * c.m),
  },
  mining_robot: {
    // When you sell this: a random Gem (Golden: 2)
    onSell: (c) => { for (let i = 0; i < c.m; i++) gain(c, pick(c.g, GEMS)); },
  },
  item_shop: {
    // Your Tavern has an extra Spell for sale (Golden: 2): at once when it comes into play, and gone
    // again when it's sold (game.ts fitItemShop / rollShop)
    // (onPlay, not battlecry: it isn't an Arrive, so it doesn't count for Derby, Brann effects and the like)
    onPlay: (c) => fitItemShop(c.g, c.p),
    onSell: (c) => fitItemShop(c.g, c.p),
  },
  distant_land: {
    deathrattle: (c) => { for (let i = 0; i < 2 * c.m; i++) gain(c, pick(c.g, GEMS)); },
  },
  ancient_name_brambor: {
    // Potato Gem (a Spell): Shop units have +2 Health for the rest of the game (+1 per improvement)
    battlecry: (c) => { if (!c.combat || c.side?.persistent) spellShopBuff(c.p, 'all', 0, potatoHp(c.p) * c.m, 'Potato Gem'); },
  },
  chosen_name: { avenge: [1, 1], avengeFn: (c) => addKw(c.self, 'venomous') }, // Doomstrike. Avenge (1): Doomstrike again
  starchmage: {}, // a Potato Gem you gain brings another (game.ts gainCard)
  andromeda_robin: {
    // Enchantress: Flurry (a keyword). Rally: your Potato Gems improve (Golden: twice)
    rallyShop: (c) => improveGem(c.p, 'ancient_name_brambor', c.m),
    rally: (c) => { if (c.side.persistent) improveGem(c.p, 'ancient_name_brambor', c.m); },
  },
  researcher: {
    // Arrive: Discover a Spell, any up to your Tier (Golden: 2)
    battlecry: (c) => discoverFrom(c, spellsFor(c.p).filter((d) => d.tier <= c.p.tier).map((d) => d.id), 'Researcher: Discover a Spell', c.m),
  },
  assassin: {
    // Garland: whenever a friendly unit loses Bubble, your Spells give an extra +2 Attack this game (Golden +4)
    onShieldLost: (c, u) => { if (u.side === c.self.side && c.side.persistent) c.p.spellAtk = (c.p.spellAtk ?? 0) + 2 * c.m; },
  },
  oddity: {
    // when it takes damage, all your units +12 Attack (Golden +24), for this battle
    onDamaged: (c) => { for (const u of c.side.units) if (u.hp > 0) u.atk += 12 * c.m; },
  },
  // ===== Cloister =====
  green_gem: {
    // +3 Attack for good (+1 per improvement), and Flurry until next turn
    target: 'friendly',
    battlecry: (c) => {
      const t = gemTarget(c);
      if (!t) return;
      buff(t, (3 + gemLevel(c.p, 'green_gem')) * c.m, 0);
      addTempKw(t, 'windfury', !!c.combat);
    },
  },


  storyteller: {
    // a random Cloister unit up to your Shop Tier, never another Storyteller (a rule, not on the card) (Golden: two)
    onSell: (c) => { for (let i = 0; i < c.m; i++) gain(c, randomTribeUpTo(c, 'cloister', 'storyteller')); },
  },
  disciple: {
    // Deathrattle: up to 2 enemy units lose Reborn (Golden: 4)
    deathrattle: (c) => {
      for (const t of sample(c.g, c.c.enemy(c.side).units.filter((u) => u.hp > 0 && has(u, 'reborn')), 2 * c.m)) removeKw(t, 'reborn');
    },
  },
  hunter: {
    // Start of Combat: 10 damage to an enemy unit without Taunt, then it gains Taunt (Golden: 2 of them)
    soc: (c) => {
      for (const t of sample(c.g, c.c.enemy(c.side).units.filter((u) => u.hp > 0 && !has(u, 'taunt')), c.m)) {
        c.c.damage(t, 10, c.self);
        if (t.hp > 0) addKw(t, 'taunt');
      }
    },
  },
  owl: {}, // +1/+2 per Owl summoned this game: an aura (core.ts ownerBonus), counted in play() and Combat.spawn
  owl_summoner: {
    deathrattle: (c) => c.c.spawnMany(c.side, 'owl', c.m === 2, 1, c.pos),
  },
  beast_vine: {
    battlecry: (c) => { for (let i = 0; i < 2 * c.m; i++) gain(c, pick(c.g, GEMS)); },
    deathrattle: (c) => { for (let i = 0; i < 2 * c.m; i++) gain(c, pick(c.g, GEMS)); c.c.snap('trigger', { note: `Beast Vine: Gain ${2 * c.m} Gems` }); },
  },
  secret: {
    soc: (c) => { c.side.secrets.push(c.m === 2); },
  },
  songstress: {
    // Band Leader: when there's room, once each battle, the highest-Attack Cloister unit in your hand joins (Golden: the
    // top 2, the second as soon as there's room for it), for this battle only
    whenRoom: (c) => {
      while ((c.self.mem.led ?? 0) < c.m && c.side.units.length < CONFIG.boardSize) {
        const best = bestCloisterInHand(c, 1)[0];
        if (!best || !c.c.spawnUnit(c.side, best, c.side.units.indexOf(c.self) + 1)) return;
        c.self.mem.led = (c.self.mem.led ?? 0) + 1;
        c.c.snap('trigger', { source: c.self.id, note: `Band Leader: Summon ${def(best.cardId).name}` });
      }
    },
  },
  red_sea_snake: {
    rallyShop: (c) => { for (const u of sample(c.g, c.board.filter((u) => u !== c.self && isTribe(u, 'cloister') && !has(u, 'venomous')), c.m)) addKw(u, 'venomous'); },
    rally: (c) => {
      const cands = c.side.units.filter((u) => u !== c.self && isTribe(u, 'cloister') && !has(u, 'venomous'));
      for (const u of sample(c.g, cands, c.m)) addKw(u, 'venomous');
    },
  },
  larva: {}, // handled at start of turn
  orange_ninja: {}, // Green Ninja: joins from your hand at Start of Combat (see combat)
  ambush: {
    deathrattle: (c) => {
      const best = bestCloisterInHand(c, c.m);
      let pos = c.pos;
      const spawned: CUnit[] = [];
      for (const u of best) {
        const s = c.c.spawnUnit(c.side, u, pos);
        if (s) { spawned.push(s); pos++; }
      }
      for (const s of spawned) c.c.attackNow(s);
    },
  },
  shadow_place: {
    // End of Turn: the units next to it do their Arrives again (Golden: twice), as Keeper does it (a targeted one picks at random)
    endTurn: (c) => {
      const i = c.p.board.indexOf(c.self as Unit);
      const next = [c.p.board[i - 1], c.p.board[i + 1]].filter((u) => u && hasBattlecry(u.cardId));
      for (let k = 0; k < c.m; k++) for (const u of next) if (c.p.board.includes(u)) runBattlecry(c.g, c.p, u);
    },
  },
  omar_evans: {
    // Shinobi: Bubble. Avenge (3): 2 Green Gems on itself (Golden: 4), then it attacks at once
    avenge: [3, 3],
    avengeFn: (c) => {
      const cc = cctx(c);
      for (let i = 0; i < 2 * c.m; i++) playGemOn(cc, 'green_gem', c.self);
      c.c.attackNow(c.self);
    },
  },
  shine_like_a_knife: {
    // Samurai: its Attack to two other friendly units (Golden: double its Attack), for this battle
    deathrattle: (c) => {
      for (const u of sample(c.g, c.side.units.filter((x) => x.hp > 0 && x !== c.self), 2)) u.atk += c.self.atk * c.m;
    },
  },

  // ===== Alcove Prefex =====
  left_twinbot: {
    rallyShop: (c) => {
      c.p.twinBonus = (c.p.twinBonus ?? 0) + c.m;
      noteHave(c.p, 'twin', 'Left Twinbot', c.m, 0);
    },
    // all your Twinbots get +1 Attack for the rest of the game (ownerBonus), including the ones in this battle
    rally: (c) => {
      if (c.side.persistent) { c.p.twinBonus = (c.p.twinBonus ?? 0) + c.m; noteHave(c.p, 'twin', 'Left Twinbot', c.m, 0); }
      for (const u of c.side.units) if (u.hp > 0 && (u.cardId === 'left_twinbot' || u.cardId === 'right_twinbot')) buff(u, c.m, 0);
    },
  },
  right_twinbot: {
    soc: (c) => {
      const l = c.side.units[c.side.units.indexOf(c.self) - 1];
      if (l) addKw(l, 'reborn');
    },
  },
  tinker: {
    // while in play: each Refresh you make gives a random Shop unit Doomstrike, Bubble, Reborn or Flurry, one it doesn't have
    // yet (Golden: twice). Each Tinker, and each of a Golden Tinker's two gifts, picks its own unit (may repeat).
    onRefresh: (c) => {
      for (let i = 0; i < c.m; i++) {
        const u = pick(c.g, c.p.shop.filter((x) => !isSpell(x)));
        if (!u) return;
        const k = pick(c.g, (['venomous', 'divineShield', 'reborn', 'windfury'] as Keyword[]).filter((x) => !has(u, x)));
        if (k) { addKw(u, k); addEnch(u as Unit, 'Tinker', 0, 0, [k]); }
      }
    },
  },
  sniper: {
    // 6 damage to a random enemy, once more for each other Alcove unit you have (Golden: all of it twice)
    soc: (c) => {
      const shots = 1 + c.side.units.filter((u) => u.hp > 0 && u !== c.self && isTribe(u, 'alcove')).length;
      for (let i = 0; i < shots * c.m; i++) c.c.damage(c.c.randomEnemy(c.side), 6, c.self);
    },
  },
  mod: {
    // Start of Combat: its stats (Golden: double) go to the unit on its right
    soc: (c) => {
      const r = c.side.units[c.side.units.indexOf(c.self) + 1];
      if (r && r.hp > 0) buff(r, c.self.atk * c.m, c.self.hp * c.m);
    },
  },
  chaos: {
    // once, plus once more for every Arrive unit played this turn
    endTurn: (c) => {
      const times = 1 + (c.p.battlecryUnitsThisTurn ?? 0);
      buff(c.board[0], 3 * c.m * times, 3 * c.m * times);
    },
  },
  aerial_drone: {
    // End of Turn: your units (itself too) +4/+4 for each Merge you've done this game (Golden +8/+8)
    endTurn: (c) => { const n = 4 * c.m * (c.p.mergesGame ?? 0); if (n) for (const u of c.board) buff(u, n, n); },
  },
  defense_system: {}, // (Bubble, Mergeable)
  boxing_robot: {}, // what you Merge into another unit also Merges into this (game.ts mergeInto)
  // (the Gem has no target; it's "played on" the Computer Tower only for the bookkeeping)
  computer: {
    // Start of Combat: play a White Gem (Golden: 2)
    soc: (c) => { const cc = cctx(c); for (let i = 0; i < c.m; i++) playGemOn(cc, 'white_gem', c.self); },
  },
  printer_3d: {
    // Mergeable. Deathrattle: summon a random Twinbot (Golden: 2)
    deathrattle: (c) => { for (let i = 0; i < c.m; i++) c.c.spawn(c.side, pick(c.g, ['left_twinbot', 'right_twinbot'])!, false, c.pos + i); },
  },
  virus: { spell: (c) => { c.p.virus = (c.p.virus ?? 0) + 1; } }, // goes off in the next battle (combat.ts run)
  robot_boy: {
    endTurn: (c) => {
      for (let i = 0; i < c.m; i++) gain(c, drawFromPool(c.g, (id) => def(id).tribe === 'neutral' && def(id).tier <= c.p.tier)); // up to your Tier
    },
  },
  // the Robot Boy hero's first token (games saved before Orbo Pet replaced it)
  robot_boy_buddy: {
    endTurn: (c) => {
      for (let i = 0; i < c.m; i++) gain(c, drawFromPool(c.g, (id) => def(id).tribe === 'neutral' && def(id).tier <= c.p.tier));
    },
  },
  scientist: {
    // Deathrattle: Alcove units have +2 Attack (Golden +4) for the rest of the game, starting with this battle
    deathrattle: (c) => {
      if (c.side.persistent) { c.p.alcoveAtkThisTier += 2 * c.m; noteHave(c.p, 'alcove', 'Scientist', 2 * c.m, 0); }
      for (const u of c.side.units) if (u.hp > 0 && isTribe(u, 'alcove')) u.atk += 2 * c.m;
    },
  },
  paradox: {
    // Arrive: become a copy of a friendly unit you choose: its card, stats, keywords and what it remembers (not its
    // Arrive). Golden: a Golden copy (it gains the card's base stats once more, like a triple).
    target: 'other',
    battlecry: (c) => {
      const t = c.target && c.target !== c.self ? c.target : pick(c.g, c.board.filter((u) => u !== c.self));
      if (!t) return;
      const me = c.self as Unit;
      me.cardId = t.cardId;
      me.atk = t.atk;
      me.hp = t.hp;
      me.kw = [...t.kw];
      me.ench = (t as Unit).ench?.map((e) => ({ ...e, ...(e.k ? { k: [...e.k] } : {}) }));
      me.mem = { ...(t as Unit).mem };
      delete me.mem.pv; delete me.mem.pa;
      me.golden = t.golden || c.m > 1;
      if (c.m > 1 && !t.golden) { me.atk += def(t.cardId).atk; me.hp += def(t.cardId).hp; }
    },
  },
  horseman: {}, // Reborn with full stats: see the reborn code in combat.ts
  warmech: {}, // stats from Deathrattles triggered this game (core ownerBonus; grows during battle in combat.ts)
  may_danaris: {
    // a 20/20 Phoenix, with 3 random Gems played on it (6 if Golden)
    deathrattle: (c) => {
      const ph = c.c.spawn(c.side, 'phoenix', false, c.pos);
      if (!ph) return;
      c.c.snap('trigger', { note: 'Summon Phoenix' });
      for (let i = 0; i < 3 * c.m; i++) playGemOn(cctx(c), pick(c.g, GEMS)!, ph);
    },
  },
  tripplyxth: {
    // Spell: if you have 2 copies of a unit, get the third (which makes it Golden as usual)
    target: 'pair',
    spell: (c) => {
      const t = c.target;
      if (!t || isSpell(t.cardId)) return;
      gainNew(c.g, c.p, t.cardId);
    },
  },
  wanderer: {
    // when this kills a unit: a free Refresh (Golden: 2), to use in the Tavern
    onKill: (c) => { if (c.side.persistent) c.p.freeRerolls = (c.p.freeRerolls ?? 0) + c.m; },
  },
  oracle: {
    // Arrive: 2 free Refreshes (Golden: 4)
    battlecry: (c) => { if (!c.combat) c.p.freeRerolls = (c.p.freeRerolls ?? 0) + 2 * c.m; },
  },
  golden_light: {
    // any kill: attacking, defending or with an ability
    onKill: (c) => { for (let i = 0; i < c.m; i++) gain(c, randomTier(c, 5)); },
  },

  // ===== Business Demons =====
  drill_sgt: {}, // whenever you've spent 8 Gold, a random Gem (Golden: 2): spendGold
  shopkeep: {
    // Soda Truck: Arrive: get a Soda (Golden: 2)
    battlecry: (c) => { for (let k = 0; k < c.m; k++) gain(c, 'scope'); },
  },

  intern: {
    // Avenge (5): sells for 1 more gold (2 if Golden), for good
    avenge: [5, 5],
    avengeFn: (c) => {
      c.self.mem.sellBonus = (c.self.mem.sellBonus ?? 0) + c.m;
      c.c.perm(c.self, (u) => { u.mem.sellBonus = (u.mem.sellBonus ?? 0) + c.m; });
    },
  },
  pyro: {}, // see Combat.damage
  jeweler: {
    // Blacksmith: Arrive: improve your Red Gems (Golden: twice)
    battlecry: (c) => improveGem(c.p, 'red_gem', c.m),
  },
  treasure: {}, // sell value
  biker: {
    // Taunt. Whenever this takes damage, another friendly unit +2/+3 (Golden +4/+6)
    onDamaged: (c) => { const t = pick(c.g, c.side.units.filter((u) => u !== c.self && u.hp > 0)); if (t) buff(t, 2 * c.m, 3 * c.m); },
  },
  investor: {
    endTurn: (c) => { c.p.maxGoldBonus += c.m; },
  },
  red_gem: {
    // a random unit +1 Attack for good (+1 per improvement), and 1 Gold next turn (a unit that plays one on a
    // particular unit, Shopkeep or Miner, still picks it)
    battlecry: (c) => {
      const t = gemTarget(c);
      if (!t) return;
      buff(t, (1 + gemLevel(c.p, 'red_gem')) * c.m, 0);
      c.p.goldNextTurn += 1;
    },
  },

  purveyor: {
    battlecry: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'red_gem'); },
    endTurn: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'red_gem'); },
  },
  gargoil: {
    // Deathrattle: 5 damage to a random enemy unit (Golden: twice, each at a fresh random target)
    deathrattle: (c) => { for (let i = 0; i < c.m; i++) { const t = c.c.randomEnemy(c.side); if (t) c.c.damage(t, 5, c.self); } },
  },
  miner: {
    // Bulldozer: Rally: play a Red Gem (on a random friendly unit, as Red Gems are: no card) and get another to your hand
    // (Golden: 2 of each; the card only in a real battle)
    rallyShop: (c) => { for (let i = 0; i < c.m; i++) { playGemOn(c, 'red_gem', pick(c.g, c.board)); gain(c, 'red_gem'); } },
    rally: (c) => {
      for (let i = 0; i < c.m; i++) {
        playGemOn(cctx(c), 'red_gem', pick(c.g, c.side.units.filter((u) => u.hp > 0)));
        if (c.side.persistent) gain(c, 'red_gem');
      }
    },
  },

  bill_milton: {
    // +1/+1 per Gold spent this turn (Golden: +2/+2)
    endTurn: (c) => { const n = (c.p.spentThisTurn ?? 0) * c.m; if (n > 0) buff(c.self, n, n); },
  },
  gem_wizard: {}, // see gemTimes
  library: {}, // see gemTimes
  exploit: {
    onSell: (c) => { c.p.quests.push({ kind: 'bill', have: 0, need: 8, reward: 12 }); },
  },

  // ===== Neutral =====
  sword: {
    // Spell: +4 Attack on a unit you choose
    target: 'friendly',
    spell: (c) => buff(gemTarget(c), 4, 0),
  },
  favor: {
    // Spell: the chosen unit's tribe: its units in the Tavern have +3/+3 for the rest of the game (like Root, a
    // lasting Tavern buff; Neutral units have no tribe to favour)
    target: 'faction',
    spell: (c) => { const t = c.target ?? pick(c.g, c.board.filter((u) => tribeOf(u) !== 'neutral')); if (t) spellShopBuff(c.p, tribeOf(t), 3, 3, 'Favor'); },
  },
  swordfactory: {
    spell: (c) => { for (let i = 0; i < 3; i++) gain(c, 'sword'); },
  },
  shield_neutral: {
    // Spell: +3 Health and Taunt on a unit you choose
    target: 'friendly',
    spell: (c) => { const t = gemTarget(c); if (!t) return; buff(t, 0, 3); addKw(t, 'taunt'); },
  },
  pickaxe: {
    // Gambler (id kept as 'pickaxe' so saves still load): Arrive: roll a D6 (Golden: twice). What each face does isn't
    // on the card: 1 nothing, 2 it gains Taunt, 3 a random Tier 1 Spell, 4 a random Tier 1 unit, 5 it gains +3/+3,
    // 6 JACKPOT: all of those. The rolls are kept on the player for the screen to show (a die, and confetti on a 6)
    battlecry: (c) => {
      if (c.combat) return;
      for (let k = 0; k < c.m; k++) {
        const n = 1 + Math.floor(rand(c.g) * 6);
        // on screen, what it rolled happens once the die has stopped (the app calls gamblerRoll then)
        if (c.p.human && DICE.defer) { (c.p.pendingDice ??= []).push({ uid: (c.self as Unit).uid, n }); continue; }
        if (c.p.human) (c.p.dieRolls ??= []).push(n);
        gamblerResult(c.g, c.p, c.self as Unit, n);
      }
    },
  },
  scout: {
    // When you sell this, gain a random unit of its Tier (Golden: 2). End of Turn (on the board, not in hand): it
    // improves, one Tier (Golden: two)
    onSell: (c) => {
      const tier = scoutTier(c.self);
      for (let i = 0; i < c.m; i++) gain(c, drawFromPool(c.g, (id) => { const e = def(id); return e.tier === tier && !e.spell && !e.token; }));
    },
    endTurn: (c) => { c.self.mem.age = (c.self.mem.age ?? 0) + 1; },
  },
  // Banners (Spells)
  silver_banner: {
    // Choose a unit: get a random unit of the same faction (up to your Shop's Tier)
    target: 'any', // ("Choose a unit": yours or one in the Shop)
    spell: (c) => { if (c.target) gain(c, sameTypeUnit(c, c.target, false)); },
  },

  seance: {
    // Your Spells give an additional +1/+1 for the rest of the game (on the unit a Spell is cast on; game.ts, with
    // Ghostmage and Academic)
    spell: (c) => { c.p.spellAtk = (c.p.spellAtk ?? 0) + 1; c.p.spellHp = (c.p.spellHp ?? 0) + 1; },
  },
  gold_banner: {
    // Choose a unit: get 2 copies of a random unit of the same faction (up to your Shop's Tier)
    target: 'any', // ("Choose a unit": yours or one in the Shop)
    spell: (c) => {
      if (!c.target) return;
      const id = sameTypeUnit(c, c.target, true);
      gain(c, id); gain(c, id);
    },
  },


  poison: {
    deathrattle: (c) => {
      const k = c.self.killedBy;
      if (k && k.hp > 0) c.c.kill(k, c.self);
      if (c.m === 2) {
        const r = c.c.randomEnemy(c.side);
        if (r) c.c.kill(r, c.self);
      }
    },
  },
  henrietta: {
    // Avenge (1): +1/+2 for good (Golden +2/+4)
    avenge: [1, 1],
    avengeFn: (c) => {
      c.c.perm(c.self, (u) => { u.atk += c.m; u.hp += 2 * c.m; }, c.m, 2 * c.m);
      c.c.snap('trigger', { source: c.self.id, note: `Henrietta: +${c.m}/+${2 * c.m}` });
    },
  },
  vampire: {
    onDeathAny: (c, dead) => {
      if (dead.side !== c.self.side || dead === c.self) return;
      c.c.perm(c.self, (u) => { u.hp += 2 * c.m; }, 0, 2 * c.m);
    },
  },
  locas: {
    // Warrior: whenever a friendly unit with Taunt dies
    onDeathAny: (c, dead) => {
      if (dead.side !== c.self.side || dead === c.self || !has(dead, 'taunt')) return;
      c.c.perm(c.self, (u) => buff(u, 2 * c.m, c.m), 2 * c.m, c.m);
    },
  },
  spoonful: {
    // Deathrattle: trigger the Arrive of a unit that was next to it (a random one of the two; Golden: twice)
    deathrattle: (c) => {
      const adj = [c.side.units[c.pos - 1], c.side.units[c.pos]].filter((u) => u && u.hp > 0 && hasBattlecry(u.cardId));
      const t = pick(c.g, adj as CUnit[]);
      if (t) for (let i = 0; i < c.m; i++) c.c.triggerBattlecry(c.side, t);
    },
  },
  grief: {
    // Deathrattle: upgrading costs 2 less (Golden 4), never below 0
    deathrattle: (c) => {
      if (!c.side.persistent) return;
      c.c.after(c.side, () => { c.p.upgradeCost = Math.max(0, c.p.upgradeCost - 2 * c.m); });
    },
  },
  sarinee: {}, // see endTurnEffects
  broken_land: {
    // End of Turn: improve every Gem twice (Golden: four times)
    endTurn: (c) => { for (const id of GEMS) improveGem(c.p, id, 2 * c.m); },
  },
  tom_judith: {}, // Amp Cabinet: see combat deathrattle multiplier
  // ===== new units (v0.12.39) =====
  golbana: {
    // +2/+2 to your other units (Golden +4/+4), once, then once more for each other Golden unit in your army
    battlecry: (c) => {
      const times = 1 + c.board.filter((u) => u.golden && u !== c.self).length;
      for (let i = 0; i < times; i++) for (const u of c.board) if (u !== c.self) buff(u, 2 * c.m, 2 * c.m);
    },
  },
  isha: {
    // Activate (0): a Red Gem to your hand (Golden: 2)
    activate: { cost: 0, run: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'red_gem'); } },
  },
  free_marketeer: {
    // whenever you sell another unit: +2/+2 for good (Golden +4/+4)
    onSellOther: (c) => buff(c.self, 2 * c.m, 2 * c.m),
  },
  ghostmage: {
    // Deathrattle: your Spells give an extra +1 Attack from now on (Golden +2; a real battle only)
    deathrattle: (c) => { if (c.side.persistent) c.p.spellAtk = (c.p.spellAtk ?? 0) + c.m; },
  },
  swordsman: {}, // whenever it's attacked, +1 Attack permanently (Golden +2): combat.ts attackOnce
  archeologist: {
    // Archaeologist. Start of Combat: gain a Blue Gem (Golden: 2; a real battle only)
    soc: (c) => {
      if (!c.side.persistent) return;
      for (let k = 0; k < c.m; k++) gain(c, 'tourmaline');
      c.c.snap('trigger', { source: c.self.id, note: `Archaeologist: Gain ${c.m > 1 ? '2 Blue Gems' : 'a Blue Gem'}` });
    },
  },
  dj: {
    // Songwriter. Avenge (3): get a random Spell, up to your Tavern Tier as in the Shop (Golden: 2; a real battle only)
    avenge: [3, 3],
    avengeFn: (c) => { if (!c.side.persistent) return; for (let k = 0; k < c.m; k++) gain(c, pick(c.g, spellsFor(c.p).filter((d) => d.tier <= c.p.tier))?.id); },
  },
  robolo: {
    // Deathrattle: six Robos (Golden: Golden ones); each that doesn't fit gives your Alcove units +1/+1 (Golden +2/+2) for this battle
    deathrattle: (c) => {
      let missed = 0;
      for (let i = 0; i < 6; i++) if (!c.c.spawn(c.side, 'robo', c.m > 1, c.pos + i)) missed++;
      if (missed) for (const u of c.side.units) if (u.hp > 0 && isTribe(u, 'alcove')) buff(u, missed * c.m, missed * c.m);
      c.c.snap('trigger', { note: `Robolo: Summon Robos${missed ? `, ${missed} didn't fit: Alcove units +${missed * c.m}/+${missed * c.m}` : ''}` });
    },
  },
  trooper: {
    // Arrive (for good) and Start of Combat (this battle): your other Azure units +1/+1 (Golden +2/+2)
    battlecry: (c) => { for (const u of c.board) if (u !== c.self && isTribe(u, 'azure')) buff(u, c.m, c.m); },
    soc: (c) => { for (const u of c.side.units) if (u !== c.self && u.hp > 0 && isTribe(u, 'azure')) buff(u, c.m, c.m); },
  },
  trained_drake: {}, // keeps what it gains in battle (combat.ts run, like Remember)
  shield_dealer: {
    // Arrive: 2 Shields (the Spell) to your hand (Golden: 4)
    battlecry: (c) => { for (let k = 0; k < 2 * c.m; k++) gain(c, 'shield_neutral'); },
  },
  hill_sorc: {
    // Arrive: your Spells give +1 Attack or +1 Health more from now on, chosen at random (Golden +2)
    battlecry: (c) => {
      const atk = rand(c.g) < 0.5; // (boons.ts: words float up saying which it was)
      if (atk) c.p.spellAtk = (c.p.spellAtk ?? 0) + c.m;
      else c.p.spellHp = (c.p.spellHp ?? 0) + c.m;
    },
  },
  academic: {
    // Rally: your Spells give +1 Health more from now on (Golden +2; a real battle only)
    rally: (c) => { if (c.side.persistent) c.p.spellHp = (c.p.spellHp ?? 0) + c.m; },
  },
  consumer: {}, // whenever you buy a card (Spells too): your units +1/+1 (game.ts gainCard)
  stat_hacker: {
    // Graywood. Activate (1): a unit of yours (this one too) becomes 50/50 (Golden: 100/100)
    activate: { cost: 1, target: 'any', run: (c) => { const t = c.target; if (t) { t.atk = 50 * c.m; t.hp = 50 * c.m; } } },
  },
  gunner: {
    // one of Flurry / Bubble / Doomstrike / Reborn it doesn't have yet (Golden: two)
    battlecry: (c) => {
      for (let i = 0; i < c.m; i++) {
        const k = pick(c.g, (['windfury', 'divineShield', 'venomous', 'reborn'] as Keyword[]).filter((x) => !has(c.self, x)));
        if (k) addKw(c.self, k);
      }
    },
  },
  avenger: {
    avenge: [3, 3],
    // summon a random Brambor unit next to it, and get one in your hand (Golden: 2 of each)
    avengeFn: (c) => {
      const ids = CARDS.filter((d) => !d.token && !d.spell && !d.hidden && d.tier <= c.p.tier && isTribe(d.id, 'brambor')).map((d) => d.id);
      for (let i = 0; i < c.m; i++) {
        const id = pick(c.g, ids);
        if (id) c.c.spawn(c.side, id, false, c.side.units.indexOf(c.self) + 1);
        gain(c, randomTribeUpTo(c, 'brambor'));
      }
      c.c.snap('trigger', { note: 'Demon Bear: Summon and get a Brambor unit' });
    },
  },
  merge_o: {
    // Mergeable, and not an Arrive: play() Merges it into the chosen Alcove unit (or it just joins the army if you pick itself)
    target: 'alcove',
  },
  corrivath_harp: {
    endTurn: (c) => { if (c.p.lastGem) for (let i = 0; i < c.m; i++) gain(c, c.p.lastGem); },
  },
  tree_man: {}, // its ability lives in Combat.noRoom (a summon that doesn't fit)
  ballooneer: {
    rallyShop: (c) => buff(pick(c.g, c.board.filter((u) => u !== c.self && isTribe(u, 'azure'))), 2 * c.m, 2 * c.m), // (not the Rally itself: that's for a battle)
    rally: (c) => balloonRally(c, c.m),
  },
  deathberry_bush: {}, // see Combat.spawn: summons happen 2x (Golden 3x)
  igloo_tank: {}, // see rollShop (game.ts)
  faris: {
    // a unit summoned on its side in battle: +3 Attack (Golden +6) and Bubble
    onSummonFriendly: (c) => { c.self.atk += 3 * c.m; addKw(c.self, 'divineShield'); },
  },
  hack_factory: {
    // End of Turn: the unit to its left becomes a random unit exactly one Tier higher, up to Tier 7
    // (Golden: two Tiers higher; one when two would pass Tier 7). A Tier 7 unit stays as it is
    endTurn: (c) => {
      const i = c.board.indexOf(c.self);
      for (const t of [c.board[i - 1]]) {
        if (!t) continue;
        const tier = def(t.cardId).tier;
        const pool = (at: number) => CARDS.filter((d) => !d.token && !d.spell && !d.hidden && d.tier === at && (d.tribe === 'neutral' || c.g.tribes.includes(d.tribe))).map((d) => d.id);
        const ids = c.m === 2 && tier + 2 <= 7 && pool(tier + 2).length ? pool(tier + 2) : tier + 1 <= 7 ? pool(tier + 1) : []; // (up to Tier 7)
        const id = pick(c.g, ids);
        if (!id) continue;
        const nd = def(id), m = t.golden ? 2 : 1;
        t.cardId = id; t.atk = nd.atk * m; t.hp = nd.hp * m; t.kw = [...nd.keywords];
        (t as Unit).mem = {};
        delete (t as Unit).ench;
      }
    },
  },
  shotgun: {}, // see castSpell (game.ts): other units +2 Attack per Spell
  corn_snail: {}, // Mission: counted in snailsCount (castSpell, playGemOn, playEggs)
  medic: {
    // Arrive: +1 Health (Golden +2) for each Health your hero is missing, for good (Health was doubled: 1 keeps it as strong)
    battlecry: (c) => {
      const miss = Math.max(0, (c.p.maxHealth ?? CONFIG.startHealth) - c.p.health);
      if (miss) buff(c.self, 0, c.m * miss);
    },
  },

  omni_gem: {
    // a Tier 4 Spell (4 Gold): gain 2 random Gems, and every Gem is improved once for the rest of the game
    spell: (c) => {
      for (let i = 0; i < 2; i++) gain(c, pick(c.g, GEMS));
      for (const id of GEMS) improveGem(c.p, id, 1);
    },
  },
  white_gem: {
    // +6/+6 (+1/+1 per improvement; Golden doubles) to one unit of each faction, never the same unit twice
    battlecry: (c) => {
      const n = (6 + gemLevel(c.p, 'white_gem')) * c.m;
      for (const u of onePerFaction(c.g, c.board)) buff(u, n, n);
    },
  },

  // ===== Spells (v0.14) =====
  coin: { spell: (c) => gainGold(c.g, c.p, 1) },
  alchemy: {
    // (Alchemy, an Anomaly's Spell) the chosen unit becomes Golden: its card's stats again on top of what it has
    target: 'notgolden',
    spell: (c) => {
      const t = c.target as Unit | undefined;
      if (!t || t.golden) return;
      const d = def(t.cardId);
      t.golden = true;
      t.atk += d.atk; t.hp += d.hp;
    },
  },
  growth_sprout: { spell: (c) => discover(c, (id) => def(id).tier === 1, 'Growth Sprout: Discover a Tier 1 unit', 1) },
  scope: { spell: (c) => { c.p.freeRerolls = (c.p.freeRerolls ?? 0) + 2; } },
  invest: { spell: (c) => { c.p.goldNextTurn += 2; } },
  haste: { spell: (c) => gainGold(c.g, c.p, 1) }, // (bought with Health: see buy)
  strike_oil: { spell: (c) => { c.p.maxGoldBonus += 1; } },
  last_of_our_kind: {
    spell: (c) => {
      const t = mostCommonTribe(c);
      discover(c, (id) => def(id).tier <= c.p.tier && (!t || isTribe(id, t)), `Last Kind: Discover ${t ? `a unit from the ${TRIBE_NAMES[t]}` : 'a unit'}`, 1);
    },
  },
  potential: { spell: (c) => discover(c, (id) => def(id).tier === c.p.tier, `Potential: Discover a Tier ${c.p.tier} unit`, 1) },
  gem_siphon: {
    // the Gems played on the units next to it move onto it: their stats and keywords (which those units lose)
    target: 'friendly',
    spell: (c) => {
      const t = c.target as Unit | undefined;
      if (!t) return;
      const names = new Set(GEMS.map((id) => def(id).name));
      const i = c.board.indexOf(t);
      for (const n of [c.board[i - 1], c.board[i + 1]] as (Unit | undefined)[]) {
        if (!n) continue;
        for (const e of [...(n.ench ?? [])]) {
          if (!names.has(e.s)) continue;
          const own = def(n.cardId).keywords;
          const ks = (e.k ?? []).filter((k) => !own.includes(k as Keyword) && n.kw.includes(k as Keyword)) as Keyword[];
          n.atk = Math.max(0, n.atk - e.a); n.hp = Math.max(1, n.hp - e.h);
          for (const k of ks) {
            const flag = TMP_KW[k];
            // (a keyword something else also gave it, like Remember keeping a Bubble, stays; the target gets the Gem's)
            const keptByOther = (n.ench ?? []).some((x) => x !== e && x.k?.includes(k));
            const temp = flag && (n.mem[flag] || keptByOther);
            if (!keptByOther) {
              n.kw = n.kw.filter((x) => x !== k);
              if (flag) delete n.mem[flag];
            }
            if (temp) addTempKw(t, k); else addKw(t, k);
          }
          t.atk += e.a; t.hp += e.h;
          n.ench = n.ench!.filter((x) => x !== e);
          addEnch(t, e.s, e.a, e.h, ks);
        }
      }
    },
  },
  blessin: {
    // a unit +2/+2 (a Neutral one too), and every other unit that shares a faction with it +2/+2
    target: 'friendly',
    spell: (c) => {
      const t = gemTarget(c);
      if (!t) return;
      const tribes = ALL_TRIBES.filter((x) => isTribe(t, x));
      for (const u of c.board) if (u === t || tribes.some((x) => isTribe(u, x))) buff(u, 2, 2);
    },
  },
  this_glow: { spell: (c) => { for (const u of c.board) buff(u, 1, 1); } }, // your units +1/+1
  heal_up: { spell: (c) => { c.p.health = Math.max(c.p.health, Math.min(20, c.p.health + 10)); } }, // (never lowers it)
  devour: {
    target: 'unlocked',
    spell: (c) => {
      const t = gemTarget(c) as Unit | undefined;
      if (!t || (t as Unit).mem.locked) return;
      const atk = t.atk, hp = t.hp;
      sellUnit(c.g, c.p, t);
      buff(pick(c.g, c.p.board), atk, hp);
    },
  },
  different_power_time: {}, // see castSpell (game.ts): a Hero Power Discover

  // ===== Tier 6 =====
  roll_guard: {}, // After this gains stats, +1 Attack (Golden +2): peebSync (fx.ts) in the shop, Combat.peebSync in battle
  invisible_hand: {}, // Whenever a unit gains stats from a Gem, +5/+5 more (Golden +10/+10): withSpellBonus, from castSpell and playGemOn

  tank: {
    // Rally: its Attack (Golden: double) to the units next to the target
    splash: true,
    rally: (c, t) => { for (const u of c.c.adjacent(t)) c.c.damage(u, c.self.atk * c.m, c.self); },
  },
  alabaster: {
    // Start of Combat: the first 3 (Golden: 6) friendly units summoned this battle gain Reborn; it holds for the
    // whole battle, even after Alabaster dies (combat.ts onSummoned spends side.alabaster)
    soc: (c) => { c.side.alabaster = (c.side.alabaster ?? 0) + 3 * c.m; },
  },
  the_mayor: {
    // two random Tier 5 units (Golden: four): those that don't fit wait for room, even if he dies (combat.ts mayorCalls)
    soc: (c) => {
      (c.side.mayor ??= []).push(...Array<CUnit>(2 * c.m).fill(c.self));
      c.c.mayorCalls(c.side);
    },
  },
  archnode: {
    rallyShop: (c) => {
      for (const u of onePerFaction(c.g, c.board)) buff(u, 3 * c.m, 3 * c.m);
    },
    // Rally: one random unit of each tribe in your army (not Neutral: it isn't a tribe) gets +3/+3 (Golden +6/+6) for good
    rally: (c) => {
      const byTribe = new Map<string, CUnit[]>();
      for (const u of c.side.units) {
        if (u.hp <= 0) continue;
        const t = tribeOf(u);
        if (t === 'neutral') continue; // (Neutral isn't a tribe)
        byTribe.set(t, [...(byTribe.get(t) ?? []), u]);
      }
      for (const us of byTribe.values()) {
        const u = pick(c.g, us)!;
        c.c.perm(u, (x) => buff(x, 3 * c.m, 3 * c.m), 3 * c.m, 3 * c.m);
      }
    },
  },
  song_of_birds: {
    rallyShop: (c) => { for (const u of onePerFaction(c.g, c.board)) buff(u, c.m, 2 * c.m); },
    // Rally: one random unit of each faction in your army (not Neutral) gets +1/+2 (Golden +2/+4) for the battle
    rally: (c) => {
      const byTribe = new Map<string, CUnit[]>();
      for (const u of c.side.units) {
        if (u.hp <= 0) continue;
        const t = tribeOf(u);
        if (t === 'neutral') continue;
        byTribe.set(t, [...(byTribe.get(t) ?? []), u]);
      }
      for (const us of byTribe.values()) buff(pick(c.g, us)!, c.m, 2 * c.m);
    },
  },
  phalanx: {
    // Deathrattle: one random unit of each faction in your army (not Neutral) gets +3/+3 (Golden +6/+6) for good
    deathrattle: (c) => {
      const byTribe = new Map<string, CUnit[]>();
      for (const u of c.side.units) {
        if (u.hp <= 0 || u === c.self) continue;
        const t = tribeOf(u);
        if (t === 'neutral') continue;
        byTribe.set(t, [...(byTribe.get(t) ?? []), u]);
      }
      for (const us of byTribe.values()) {
        const u = pick(c.g, us)!;
        c.c.perm(u, (x) => buff(x, 3 * c.m, 3 * c.m), 3 * c.m, 3 * c.m);
      }
    },
  },
  assassin_bug: {
    // whenever it kills a unit (any way), a random unit in your hand gets +3/+3 for good (Golden +6/+6)
    onKill: (c) => { if (c.side.persistent) buff(pick(c.g, handUnits(c.p)), 3 * c.m, 3 * c.m); },
  },
  teacher: {
    // Arrive: your units (itself too) +1/+1, then your Cloister units +1/+1 more (Golden: double)
    battlecry: (c) => {
      for (const u of c.board) buff(u, c.m, c.m);
      for (const u of c.board) if (isTribe(u, 'cloister')) buff(u, c.m, c.m);
    },
  },
  sensei: {
    // Arrive: your Cloister units, in your army (itself too) and in your hand, +3/+3 (Golden: +6/+6). Set off in a battle,
    // the army's is for that battle and the hand's is kept (never from a practice battle)
    battlecry: (c) => {
      const hand = c.combat && !c.side?.persistent ? [] : handUnits(c.p);
      for (const u of [...c.board, ...hand]) if (isTribe(u, 'cloister')) buff(u, 3 * c.m, 3 * c.m);
    },
  },
  rumbler: {
    // Start of Combat: the Attack of the highest-Attack unit in your hand (Golden: double), for this battle
    soc: (c) => { const us = handUnits(c.p); if (us.length) c.self.atk += Math.max(...us.map((u) => atkOf(c.p, u))) * c.m; },
  },
  peridot: {
    // Start of Combat: the Attack and Health of every unit in your hand (Golden: double), for this battle
    soc: (c) => { for (const u of handUnits(c.p)) { c.self.atk += atkOf(c.p, u) * c.m; c.self.hp += hpOf(c.p, u) * c.m; } },
  },
  trapdoor: {}, // in your hand: grows when you play a Cloister unit (game.ts play)
  adder: {
    // Doomstrike. After it kills a unit while attacking: a random unit in your hand gets that unit's max stats (Golden:
    // double), and this gets Doomstrike back
    onAttackKill: (c, _dead, atk, maxHp) => { buff(pick(c.g, handUnits(c.p)), atk * c.m, maxHp * c.m); addKw(c.self, 'venomous'); },
  },
  potato_lord: {
    // whenever you buy a unit, its Health is added to its Attack (Golden: twice)
    onBuy: (c, u) => { if (!def(u.cardId).spell) u.atk += u.hp * c.m; },
  },
  authorant_venn: {
    // Arrive, Deathrattle and Rally: gain a random Tier 6 unit (Golden: 2)
    battlecry: (c) => { for (let i = 0; i < c.m; i++) gain(c, randomTier(c, 6)); },
    deathrattle: (c) => { for (let i = 0; i < c.m; i++) gain(c, randomTier(c, 6)); },
    rally: (c) => { for (let i = 0; i < c.m; i++) gain(c, randomTier(c, 6)); },
    rallyShop: (c) => { for (let i = 0; i < c.m; i++) gain(c, randomTier(c, 6)); },
  },
  blue_dragon: {
    // Avenge (2): Bubble to a random friendly unit without one (Golden: 2)
    avenge: [2, 2],
    avengeFn: (c) => {
      for (const u of sample(c.g, c.side.units.filter((x) => x.hp > 0 && !has(x, 'divineShield')), c.m)) addKw(u, 'divineShield');
    },
  },
  // ===== Dragons =====
  crystal_egg: {
    // +1/+1, plus this game's extras (eggGives)
    target: 'friendly',
    battlecry: (c) => { const t = gemTarget(c); if (!t) return; const [a, h] = eggGives(c.p); buff(t, a, h); noteEggs(t, a, h); eggOnUnit(c, t); },
  },
  egg_of_eggs: {
    // 3 Crystal Eggs to your hand; once it has spent 2 turns in your hand, 6
    spell: (c) => { const n = ((c.self as Unit | undefined)?.mem?.turns ?? 0) >= 2 ? 6 : 3; for (let i = 0; i < n; i++) gain(c, 'crystal_egg'); },
  },
  wyvern: { battlecry: (c) => summonBeside(c, 'pepper', c.m === 2) },
  dweller: { battlecry: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'crystal_egg'); } },
  growl: {}, // a Crystal Egg played on it plays Crystal Eggs on 3 other friendly units: eggOnUnit
  bristleback: dragonEggs,
  incubator: {
    // End of Turn: a Crystal Egg in your hand becomes 3 (Golden: 2 Eggs each do)
    endTurn: (c) => {
      const eggs = Math.min(c.m, c.p.hand.filter((u) => u.cardId === 'crystal_egg').length);
      for (let i = 0; i < 2 * eggs; i++) gain(c, 'crystal_egg');
    },
  },
  howler: {
    soc: (c) => { for (const u of c.side.units) if (u.hp > 0 && isTribe(u, 'dragons')) u.atk += c.m; c.c.snap('trigger', { source: c.self.id, note: `Howler: Dragons +${c.m} Attack` }); },
  },
  miniboss: { battlecry: (c) => improveEggs(c.p, 2 * c.m, 0) },
  charza: {
    rally: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'crystal_egg'); },
    rallyShop: (c) => { for (let i = 0; i < c.m; i++) gain(c, 'crystal_egg'); },
  },
  crypt_drake: {
    // Mission: 18 friendly units die (while it's alive in your battles) -> your Dragons +10 Attack this game (Golden +20)
    onDeathAny: (c, dead) => {
      if (dead.side !== c.self.side || !c.side.persistent) return;
      const u = lasting(c.g, c.p, c.self, c.c);
      if (!u) return;
      const done = missionStep(u, 1, MISSION_NEED.crypt_drake);
      c.self.mem.mission = u.mem.mission;
      if (!done) return;
      c.self.mem.mDone = 1;
      const n = 10 * mult(u);
      c.p.tribeAtk.dragons = (c.p.tribeAtk.dragons ?? 0) + n;
      noteHave(c.p, 'tribe:dragons', 'Crypt Drake', n, 0);
      for (const x of c.side.units) if (x.hp > 0 && isTribe(x, 'dragons')) x.atk += n;
      c.c.snap('trigger', { source: c.self.id, note: `Crypt Drake: Mission done! Dragons +${n} Attack` });
    },
  },
  distributor: { // Egg Stork. Arrive: get 3 Crystal Eggs. Deathrattle: play a Crystal Egg on a friendly unit (Golden: 6, 2)
    battlecry: (c) => { for (let i = 0; i < 3 * c.m; i++) gain(c, 'crystal_egg'); },
    deathrattle: (c) => { const cc = cctx(c); const t = pick(c.g, cc.board.filter((u) => u !== c.self && u.hp > 0)); if (t) playEggs(cc, t, c.m); },
  },
  wizened_bird: { deathrattle: (c) => { if (c.side.persistent) improveEggs(c.p, c.m, 0); } },
  planner: {}, // Mission: counted in spellOnUnit (castSpell, playGemOn, playEggs)
  bonker: {
    // Crystal Eggs on your other units, all landing at once (one step of the battle, not one per unit)
    rally: (c) => {
      const cc = cctx(c);
      playEggsOnAll(cc, cc.board.filter((u) => u !== c.self), c.m, `Bonker: ${c.m > 1 ? `${c.m} Crystal Eggs` : 'a Crystal Egg'} on each other unit`);
    },
    rallyShop: (c) => playEggsOnAll(c, c.p.board.filter((u) => u !== c.self), c.m, 'Bonker'),
  },
  platinum: {
    // a flat 1 Gold off this turn's Shop (Golden 2), however many times it's used
    activate: { cost: 1, run: (c) => { c.p.shopDiscount = Math.max(c.p.shopDiscount ?? 0, c.m); } },
  },
  courier: {}, // cardPlayed
  headhunter: {
    rally: (c) => { for (let i = 0; i < c.m; i++) gain(c, drawFromPool(c.g, (id) => isTribe(id, 'dragons') && !def(id).spell && def(id).tier <= c.p.tier)); }, // up to your Tier
    rallyShop: (c) => { for (let i = 0; i < c.m; i++) gain(c, drawFromPool(c.g, (id) => isTribe(id, 'dragons') && !def(id).spell && def(id).tier <= c.p.tier)); },
  },
  devilsaur: {}, // Mission: damage it deals, counted after each battle (combat.ts)
  razorfin: {
    rally: (c) => playEggs(cctx(c), c.self, 4 * c.m, true),
    rallyShop: (c) => playEggs(c, c.self, 4 * c.m),
  },
  refiner: {
    rally: (c) => { if (c.side.persistent) improveEggs(c.p, c.m, c.m); },
    rallyShop: (c) => improveEggs(c.p, c.m, c.m),
  },
  quill: dragonEggs, // (the same as Bristleback)
  // ===== Monsters =====
  spider: { deathrattle: (c) => c.c.spawnMany(c.side, 'spiderling', c.m === 2, 2, c.pos) },
  chalk_digger: { deathrattle: (c) => c.c.spawnMany(c.side, 'beetle', false, c.m, c.pos) },
  grover: { onDeathAny: (c, dead) => { if (dead.side === c.self.side && dead !== c.self && isTribe(dead, 'monsters')) { c.self.atk += 2 * c.m; c.self.hp += c.m; } } },
  crystal_hollow: {}, // +3 Health whenever you play a Gem (game.ts castSpell; playGemOn)
  yip_kite: {
    battlecry: (c) => beetleBoost(c, 2 * c.m, c.m),
    deathrattle: (c) => c.c.spawnMany(c.side, 'beetle', false, c.m, c.pos),
  },
  airfrog: { deathrattle: (c) => { for (let i = 0; i < c.m; i++) c.c.leapfrog(c.side, c.self, c.m, true); } }, // (quiet: a Golden one's two hop together, shown with its Deathrattle)
  frizzy_bird: { onDamaged: (c) => c.c.spawnMany(c.side, 'fledgeling', false, c.m, c.side.units.indexOf(c.self) + 1) },
  bully: { rally: (c) => { for (let k = 0; k < c.m; k++) for (const u of c.side.units.filter((x) => x !== c.self && x.hp > 0)) c.c.damage(u, 1, c.self); } },
  crystal_mage: {
    deathrattle: (c) => {
      // (any Shop Spell, like the Shop's own: inPlay() is for units and turns every Spell away, so this used to give nothing)
      const pool = spellsFor(c.p).filter((d) => !d.healthCost && (d.cost ?? 0) >= 2 && d.tier <= c.p.tier && (!d.tribe || d.tribe === 'neutral' || c.g.tribes.includes(d.tribe))).map((d) => d.id);
      for (let i = 0; i < c.m; i++) gain(c, pick(c.g, pool));
    },
  },
  white_worm: {}, // Mission: damage it deals, counted after each battle (combat.ts)
  bomb: { deathrattle: (c) => { if (c.c.tavern) return; for (let k = 0; k < c.m; k++) for (const s of c.c.sides) for (const u of s.units.filter((x) => x.hp > 0)) c.c.damage(u, 1); } },
  coconut_crab: {
    // whenever you summon a unit during combat, double its Attack (Golden: triple)
    onSummonFriendly: (c, u) => { if (u.atk > 0) { u.atk *= c.m === 2 ? 3 : 2; c.c.snap('trigger', { source: c.self.id, note: `Coconut Crab: ${def(u.cardId).name}'s Attack ${c.m === 2 ? 'tripled' : 'doubled'}` }); } },
  },
  // whenever another friendly Monster deals damage, +2/+2 for good (Golden +4/+4)
  skull_arms: { onFriendlyMonsterDealt: (c) => { const n = 2 * c.m; c.c.perm(c.self, (u) => { u.atk += n; u.hp += n; }, n, n); } },
  cyanotoad: {
    onSell: (c) => { const t = pick(c.g, c.p.board.filter((u) => u !== c.self)); if (t) buff(t, c.self.atk * c.m, c.self.hp * c.m); },
  },
  desert_peeper: {
    avenge: [3, 3],
    avengeFn: (c) => beetleBoost(cctx(c), 3 * c.m, 2 * c.m),
    deathrattle: (c) => c.c.spawnMany(c.side, 'beetle', false, c.m, c.pos),
  },
  beetle_ghost: { onDamaged: (c) => beetleBoost(cctx(c), 2 * c.m, 2 * c.m) },
  black_thatch: { deathrattle: (c) => c.c.spawnMany(c.side, 'beetle', false, 3 * c.m, c.pos) },
  arachna_witch: {
    onFriendlyDamaged: (c, hurt) => {
      if (!isTribe(hurt, 'monsters')) return;
      const t = pick(c.g, c.side.units.filter((x) => x !== hurt && x.hp > 0 && isTribe(x, 'monsters')));
      if (t) { const a = 3 * c.m, h = 2 * c.m; c.c.perm(t, (u) => { u.atk += a; u.hp += h; }, a, h); }
    },
  },
  frost_beast: {
    soc: (c) => {
      for (let k = 0; k < c.m; k++) for (const u of c.side.units.filter((x) => x.hp > 0 && deathrattleOf(x)).slice(0, 2)) c.c.fireDeathrattle(u);
    },
  },
  rust_angel: {}, // its Bubble takes 3 hits (combat.ts damage)
  t_rex: {}, // +4/+3 per Monster summoned this game (core ownerBonus)
  beetle_basket: { spell: (c) => { c.p.beetleBasket = (c.p.beetleBasket ?? 0) + 2 * c.m; } }, // summoned in the next battle (combat.ts fireBaubles)
  // ===== hero tokens =====
  // Andromeda Robin's Pumpkin: runs every Deathrattle it has collected, once per stack (mem.dr_<cardId> = stacks)
  pumpkin: {
    deathrattle: (c) => {
      for (const [k, n] of Object.entries(c.self.mem)) {
        if (!k.startsWith('dr_')) continue;
        for (let i = 0; i < n; i++) EFFECTS[k.slice(3)]?.deathrattle?.({ ...c, m: 1 });
      }
    },
  },
};

/** Scout: Tier 1 the turn you get it, one Tier higher each turn after (up to the Tavern's top Tier) */
export function scoutTier(u: { mem?: Record<string, number>; golden?: boolean }): number {
  // each turn of age is a Tier; a Golden Scout's count double
  return Math.min(CONFIG.maxTier, 1 + (u.mem?.age ?? 0) * (u.golden ? 2 : 1));
}

export function hasBattlecry(id: string) {
  return !!EFFECTS[id]?.battlecry;
}

/** units Merged into this one (game.ts mergeInto): their abilities live on in it. mem.mg1_<cardId>: how many normal ones,
 *  mem.mg2_<cardId>: how many Golden ones */
export function mergedIn(u: { mem?: Record<string, number> }): { id: string; m: number; n: number }[] {
  const out: { id: string; m: number; n: number }[] = [];
  for (const [k, n] of Object.entries(u.mem ?? {})) if (n > 0 && /^mg[12]_/.test(k)) out.push({ id: k.slice(4), m: Number(k[2]), n });
  return out;
}

/** a unit's Deathrattle: its own, then those Merged into it (undefined: it has none) */
export function deathrattleOf(u: { cardId: string; mem?: Record<string, number> }): Effect['deathrattle'] {
  const own = EFFECTS[u.cardId]?.deathrattle;
  const more = mergedIn(u).filter((x) => EFFECTS[x.id]?.deathrattle);
  if (!more.length) return own;
  return (c) => {
    own?.(c);
    for (const x of more) for (let i = 0; i < x.n; i++) EFFECTS[x.id].deathrattle!({ ...c, m: x.m });
  };
}

/** a unit's End of Turn: its own, then those Merged into it */
export function endTurnOf(u: { cardId: string; mem?: Record<string, number> }): Effect['endTurn'] {
  const own = EFFECTS[u.cardId]?.endTurn;
  const more = mergedIn(u).filter((x) => EFFECTS[x.id]?.endTurn);
  if (!more.length) return own;
  return (c) => {
    own?.(c);
    for (const x of more) for (let i = 0; i < x.n; i++) EFFECTS[x.id].endTurn!({ ...c, m: x.m });
  };
}

/**
 * How many times a Gem goes off: Specialist (gem_wizard) gives Red Gems an extra time (Golden: two), and in the
 * Tavern, Julia gives the first Gem you play each turn an extra time (Golden: two). Playing a Tavern Gem uses up
 * "the first Gem this turn" (even with no Julia out).
 */
export function gemTimes(g: GameState, p: Player, gemId: string, board: Body[], inTavern: boolean): number {
  let t = 1;
  if (gemId === 'red_gem') for (const b of board) if (b.cardId === 'gem_wizard') t = Math.max(t, 1 + mult(b));
  if (inTavern && GEMS.includes(gemId) && p.heroMem.gemRound !== g.round) {
    p.heroMem.gemRound = g.round;
    t += Math.max(0, ...p.board.filter((b) => b.cardId === 'library').map(mult));
  }
  return t;
}

/** How many times this unit's battlecry fires (Gem Wizard doubles/triples Red Gems). */
export function battlecryTimes(p: Player, u: Body): number {
  const echo = anom(p, 'echo') && !isSpell(u.cardId) ? 1 : 0; // (Echoes, an Anomaly: every unit's Arrive once more)
  let t = 1;
  // Sea Queen, Flaming Yardstick (esperanta): your Arrives trigger twice (Golden: three times); not a Spell's (or a Gem's) effect.
  // They don't add up (two of them: still twice)
  if (!isSpell(u.cardId)) for (const b of p.board) if ((b.cardId === 'sea_queen' || b.cardId === 'esperanta') && b !== u) t = Math.max(t, b.golden ? 3 : 2);
  if (u.cardId !== 'red_gem') return t + echo;
  for (const b of p.board) if (b.cardId === 'gem_wizard') t = Math.max(t, b.golden ? 3 : 2);
  return t + echo;
}

export { makeUnit };
