/**
 * Bots. One brain with a profile (types.ts BotProfile):
 *  - feature switches (`f`), so every improvement can be measured against the old behaviour in the arena
 *    (tests/arena.test.ts) and lower skill levels can switch them off;
 *  - `noise`: random error on every evaluation;
 *  - `blunder`: chance each turn of an outright mistake.
 * The Expert bot has every switch on and no noise.
 */
import { ALL_TRIBES, CONFIG, def, effStats, handUnits, isMergeable, isSpell, isTribe, rand, shuffle, tribeOf, handLimit } from './core';
import { fieldOf, judge, judgeReady, useAltJudge } from './judge';
import { featIdx, featVal, useAltValue, valueFeatures, valueKnows, valueOf, valueReady } from './value';
import LEARNED_JSON from '../data/aiLearned.json';
type Learned = { es?: Record<string, number>; units: Record<string, number>; syn?: Record<string, number>; stage: Record<string, number[]>; trinkets: Record<string, number>; powers: Record<string, number>; spells: Record<string, number>; heroTribe?: Record<string, Record<string, number>>; trinketGain?: Record<string, [number, Record<string, number>]>; trinketArmy?: Record<string, number> };
let LEARNED = LEARNED_JSON as unknown as Learned;
/** (bot tests) other sets of learned values, for bots with the altLearn knob (1 = the first), to compare them with this one */
const LEARNED_MAIN = LEARNED;
let LEARNED_ALT: Learned[] = [];
export const setAltLearned = (raws: unknown[]) => { LEARNED_ALT = raws as Learned[]; };
const useData = (p: Player) => {
  if (LEARNED_ALT.length) LEARNED = LEARNED_ALT[knob(p, 'altLearn') - 1] ?? LEARNED_MAIN;
  useAltJudge(knob(p, 'altJudge'));
  useAltValue(knob(p, 'altValue'));
};
import { Combat } from './combat';
import { EFFECTS, GEMS, gemLevel, hasBattlecry, scoutTier, eggGives } from './effects';
import { buy, play, reroll, sell, upgrade, chooseDiscover, validTargets, move, toggleFreeze, handLocked, maxGoldFor, startTurn, endTurnEffects, activate, activateBlocked, activateTargets, activation, canReroll, canUpgrade, maxTierOf, sellValue } from './game';
import { getFxPhase, setFxPhase } from './fx';
import { buyCost, canUseHeroPower, pickTrinket, powerCost, powersOf, trinketDef, useHeroPower } from './heroes';
import type { BotProfile, Discover, GameState, Player, Unit, Tribe } from './types';
import cardValues from '../data/cardValues.json';

/** measured battle worth of each card's ability, in +1/+1s [normal, golden] (tests/cardvalues.test.ts) */
const ABILITY = cardValues as unknown as Record<string, [number, number]>;

/** every feature switch the bot knows */
export const FEATURES = ['level', 'triples', 'tribe', 'discover', 'hero', 'freeze', 'value', 'econ', 'arrange', 'reroll', 'simbuy', 'spend', 'powerFirst', 'growth', 'hold', 'smartsell', 'place', 'hand', 'engine', 'plans', 'trinkets', 'spells'] as const;
export type Feature = (typeof FEATURES)[number];

export const BASELINE: BotProfile = { noise: 0, blunder: 0, f: Object.fromEntries(FEATURES.map((k) => [k, false])) };
/** features the Expert uses (the others were measured and didn't help: see DESIGN_NOTES "Bots") */
const EXPERT_OFF: Feature[] = ['simbuy', 'powerFirst', 'engine', 'plans', 'arrange']; // (arrange: slow, and measured no help once every army gets its last sort, finalSort)
export const EXPERT: BotProfile = { noise: 0, blunder: 0, f: Object.fromEntries(FEATURES.map((k) => [k, !EXPERT_OFF.includes(k)])) };

/** Hero Powers ranked by how well Expert bots did with them (800-game balance run), best first; for Abragail's picks */
/** active hero powers whose payoff is Gold right now */
const GOLD_POWERS = ['oren_bark'];
const POWER_RANK = ['may_danaris', 'trevor_l', 'clover', 'andromeda_robin', 'robot_boy_hero', 'venice_gorn', 'oren_bark', 'gelf_lanz', 'eve_williams', 'bill_milton', 'zara', 'derby_pocket', 'bunny_wizard', 'omar_evans', 'lori_ann_davis', 'mazrael_bettencourt', 'croh_vosh', 'marn_torf', 'locas_clare'];

const prof = (p: Player): BotProfile => p.bot ?? EXPERT;
const on = (p: Player, k: Feature) => prof(p).f?.[k] ?? EXPERT.f![k] ?? false;
/** tuning numbers, with the Expert's values as defaults */
export const KNOBS: Record<string, number> = { valueK: 2.4, tierW: 4.5, atkW: 1, hpW: 0.78, lvl2: 2, tier2: 0, lvl3: 5, lvl4: 6, lvl5: 8, lvl6: 13, cheap: 1, lowHp: 0, spare: 1, econK: 0.6, simOpps: 3, simN: 3, simShuffles: 2, rerollGold: 1, rerollBar: 1.15, simBuyK: 40, simBuyTop: 3, trip2: 85, trip1: 5, tribeW: 3, tribeTierW: 1, lazy: 0, idle: 0, keep: 0, growthK: 0.45, growthTurns: 5, engK: 0.5, engTurns: 5, engSeeds: 2, engTop: 4, planPiece: 30, planTier: 2, planFuel: 8, planCommit: 2, planHunt: 3, spellK: 1, spellMin: 7, gemKeyed: 0, learnK: 100, learnStage: 1, learnSyn: 0, lvlWeak: 0, lvlStrong: 99, rerollAdd: 0, choiceRand: 0, esK: 1, rrFull: 35, rrOpen: 6, spare4: 2, rich6: 8, buyRandFull: 0, learnSpellK: 0, learnTrink: 1, learnPower: 1, judgeK: 0, judgeSellK: 0, learnHero: 0, planN: 0, planDisc: 0, planDiscZ: 1, planField: 0, planFrom: 2, planCurve: 2, planTop: 4, planTurns: 2, planWin: 0.7, planEnd: 2.5, planJudge: 1, planEdge: 0.03, planZ: 1, altLearn: 0, altJudge: 0, altValue: 0, vOn: 0, vFrom: 2, vRand: 0, vRec: 0.3, vRR: 3, vEdge: 0, vSell: 1, vHyb: 0, vEdgeSell: 0, vEdgeStop: 0, vDisc: 0, vEdgeDisc: 0.1, sellBuy: 6, trinkRand: 0, trinkM: 1, buyRand: 0 }; // (learnHero: hero power x faction values, measured no help: -1 Elo) // (judgeSellK: the judge choosing what to sell, measured no help: -7 Elo at 25, +1 at 50) // Measured by tests/knobs.test.ts (0.16.446, thousands of games, +/-5 Elo): trinkM +39, spare (Gold left for a buy after leveling) +8 to +24, sellBuy +8 to +13, learnK 35 to 70 +13. No help: positioning by more practice battles, at the very end of the turn or by hill-climbing; the judge picking Discovers; Refreshing with 3 Gold left (-12); freezing Shops with a good unit in them (-16)
const knob = (p: Player, k: string) => prof(p).x?.[k] ?? EXPERT.x?.[k] ?? KNOBS[k];
export const TRINKETS_VALUED = Object.keys(LEARNED_JSON.trinketGain);
/** evaluation noise for this bot (uniform, symmetric) */
const jitter = (g: GameState, p: Player, scale = 10) => ((prof(p).noise ?? 0) ? (rand(g) * 2 - 1) * (prof(p).noise ?? 0) * scale : 0);

/**
 * Economy worth (gold and extra cards) that battles can't measure, in unit-score points. Set by hand;
 * a card in hand is worth roughly one unit's score. `scale` = how many times it pays off.
 */
const ECON: Record<string, number> = {
  memory: 3, storyteller: 4, command: 5, remember: 10, librarian: 10, restore: 12, sapling: 3, farmer: 10, honeysuckle_brambor: 5,
  computer: 8, robot_boy: 10, robot_boy_buddy: 14, shopkeep: 4, intern: 3, purveyor: 10, miner: 6, gem_digger: 6, pickaxe: 6, scout: 4, grief: 8,
  exploit: 8, golden_light: 12, potato_lord: 10, jeweler: 3, distant_land: 8, larva: 12, adder: 6, invisible_hand: 0, builder: 5,
  distributor: 6, life: 14, beast_vine: 16, hug: 6, organizer: 7, corrivath_harp: 10, white_worm: 8, root: 10, andromeda_robin: 8, hack_factory: 9,
  helliga: 8, incubator: 5, shadow_place: 8, ancient_name_neverending: 6,
};

/**
 * Units that grow every turn (or every battle): roughly how many stats [Attack, Health] they add per turn, for the
 * whole army. Battles can't see this (cardValues measures one turn), so it's set by hand. Golden doubles it.
 */
const GROWTH: Record<string, [number, number]> = {
  architect: [0, 2], crypt_drake: [5, 0], chaos: [4, 4], igloo_tank: [3, 0],
  patchwork: [1, 4], warlock: [0, 4], funeral: [0, 2], vampire: [0, 6], locas: [2, 1], commitment: [3, 3],
  cfo: [3, 3], henrietta: [3, 6], ocean_sky: [2, 2], medic: [0, 4], intern: [0, 0], builder: [0, 4], peebnup_bubber: [0, 3], elemental: [2, 2],
};

/** stats a growing unit adds over the turns it will still play, in unit-score points */
function growthScore(g: GameState, p: Player, u: Unit): number {
  let gr = GROWTH[u.cardId];
  if (u.cardId === 'bill_milton') gr = [maxGoldFor(g, p) / 2, maxGoldFor(g, p) / 2]; // (about half its Gold spent each turn)
  if (u.cardId === 'aerial_drone') { const n = 4 * (p.mergesGame ?? 0) * Math.max(3, p.board.length); gr = [n, n]; } // (your whole army, for each Merge)
  if (!gr) return 0;
  const m = u.golden ? 2 : 1;
  const turns = Math.max(1, Math.min(knob(p, 'growthTurns'), 15 - g.round));
  return (gr[0] * knob(p, 'atkW') + gr[1] * knob(p, 'hpW')) * m * turns * knob(p, 'growthK');
}

/** the game the bot is currently thinking about (so unit scores can look at the round) */
let G: GameState | undefined;

/** points trained by self-play (tools/es_train.ts): every card's worth nudged up or down for thousands of bots at once, and moved the way
 *  that finished higher. `id@0..2`: only in turns 1-5, 6-9, 10+ */
const tuned = (p: Player, id: string): number => {
  const k = on(p, 'value') ? knob(p, 'esK') : 0, e = LEARNED.es, d = prof(p).d; // (beginners don't know any of it)
  if (!d && (!e || !k)) return 0;
  if (!e && d && !d['@']) return d[id] ?? 0;
  const st = `${id}@${(G?.round ?? 6) <= 5 ? 0 : (G?.round ?? 6) <= 9 ? 1 : 2}`;
  return (e && k ? k * ((e[id] ?? 0) + (e[st] ?? 0)) : 0) + (d ? (d[id] ?? 0) + (d[st] ?? 0) : 0);
};

/** Rough value of a unit for a bot. */
export function unitScore(p: Player, u: Unit, zone: 'board' | 'hand' | 'shop' = 'hand', g?: GameState): number {
  if (isSpell(u)) return spellScore(g ?? G, p, u.cardId);
  const st = effStats(p, u, zone);
  const d = def(u.cardId);
  let s = st.atk * knob(p, 'atkW') + st.hp * knob(p, 'hpW') + d.tier * knob(p, 'tierW');
  if (u.golden) s += 10;
  if (on(p, 'value')) s += knob(p, 'valueK') * (ABILITY[u.cardId]?.[u.golden ? 1 : 0] ?? 0);
  // learned from self-play (tests/learn.test.ts + tools/learn_values.py): how much better bots with this unit in their
  // army finished than others on the same round and Tier, in placements (negative = better). Measured: learnK 16 +45
  // Elo, 30 a further +24 (0.16.411), 70 +13 more once they came from Expert games (0.16.446). Re-run after big card changes.
  if (on(p, 'value')) {
    const r = G?.round ?? 6, st = knob(p, 'learnStage') ? LEARNED.stage[u.cardId]?.[r <= 5 ? 0 : r <= 9 ? 1 : 2] : undefined;
    s -= knob(p, 'learnK') * (st ?? LEARNED.units[u.cardId] ?? 0);
    // (what it gains from the other units of its faction beside it: tools/learn_ridge.py)
    const syn = knob(p, 'learnSyn') ? LEARNED.syn?.[u.cardId] : 0;
    if (syn) s -= knob(p, 'learnK') * knob(p, 'learnSyn') * syn * Math.min(6, p.board.filter((b) => b !== u && isTribe(b, d.tribe as Tribe)).length) / 6;
    // (a hero power and a faction that do better together than apart)
    if (knob(p, 'learnHero') && LEARNED.heroTribe) {
      const t = def(u.cardId).tribe;
      for (const h of p.powers ?? []) s -= knob(p, 'learnK') * knob(p, 'learnHero') * (LEARNED.heroTribe[h]?.[t] ?? 0);
    }
  }
  s += tuned(p, u.cardId);
  // (with an army of its faction round it: `id#`)
  if (d.tribe !== 'neutral' && (LEARNED.es || prof(p).d) && p.board.filter((b) => b !== u && isTribe(b, d.tribe as Tribe)).length >= 3) s += tuned(p, `${u.cardId}#`);
  if (on(p, 'econ')) {
    let e = (u.mem.done ? 0 : ECON[u.cardId] ?? 0) * knob(p, 'econK') * (u.golden ? 1.8 : 1);
    if (u.cardId === 'grief' && p.tier >= CONFIG.maxTier) e = 0;
    // Arrive effects and Discovers pay off when played; once on the board only recurring effects still matter
    if (zone === 'board' && ['command', 'remember', 'librarian'].includes(u.cardId)) e = 0;
    s += e;
  }
  const gg = g ?? G;
  if (gg && on(p, 'growth')) s += growthScore(gg, p, u);
  if (on(p, 'plans')) s += planBonus(p, u);
  const fav = p.favoriteTribe;
  if (fav && (d.tribe === fav || (on(p, 'tribe') && isTribe(u, fav)))) s += on(p, 'tribe') ? knob(p, 'tribeW') + knob(p, 'tribeTierW') * d.tier : 6 + 2 * d.tier;
  for (const k of st.kw) s += k === 'divineShield' ? st.atk * 0.4 + 4 : k === 'reborn' ? 4 : k === 'venomous' ? 8 : 2;
  return s;
}

function chooseFavorite(g: GameState, p: Player) {
  const pref = prof(p).tribe;
  if (pref && g.tribes.includes(pref)) { p.favoriteTribe = pref; return; }
  if (on(p, 'tribe')) {
    // re-evaluated every turn until mid-game: the tribe with the most value on board/hand, weighted by tier
    if (p.favoriteTribe && g.round >= 7) return;
    const w = new Map<Tribe, number>();
    for (const u of [...p.board, ...p.hand]) {
      const t = tribeOf(u);
      if (t !== 'neutral') w.set(t, (w.get(t) ?? 0) + def(u.cardId).tier + (u.golden ? 3 : 0));
    }
    let best: Tribe | undefined;
    let n = 0;
    for (const [t, c] of w) if (c > n) { best = t; n = c; }
    if (best && n >= 3) p.favoriteTribe = best;
    return;
  }
  if (p.favoriteTribe) return;
  const counts = new Map<Tribe, number>();
  for (const u of [...p.board, ...p.hand]) {
    const t = tribeOf(u);
    if (t !== 'neutral') counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let best: Tribe | undefined;
  let n = 0;
  for (const [t, c] of counts) if (c > n) { best = t; n = c; }
  if (best && n >= 2) p.favoriteTribe = best;
}

function targetTier(round: number) {
  if (round >= 13) return 6;
  if (round >= 10) return 5;
  if (round >= 8) return 4;
  if (round >= 5) return 3;
  if (round >= 2) return 2;
  return 1;
}

/** Level up the Tavern this turn? */
function wantsLevel(g: GameState, p: Player): boolean {
  if (!canUpgrade(p) || p.tier >= maxTierOf(p) || p.gold < p.upgradeCost) return false;
  if (!on(p, 'level')) return p.tier < targetTier(g.round) || p.upgradeCost <= 1;
  // a curve (round to reach each tier), level when it's cheap, and hold off when low on Health with a thin army
  const curve = [0, 1, knob(p, 'lvl2'), knob(p, 'lvl3'), knob(p, 'lvl4'), knob(p, 'lvl5'), knob(p, 'lvl6')];
  // (an army well ahead of the others' levels a turn sooner; one well behind them shops for strength first)
  const pow = g.round > 3 && (knob(p, 'lvlWeak') || knob(p, 'lvlStrong') < 9) ? (() => { const s = (b: Unit[]) => b.reduce((t, u) => t + u.atk + u.hp, 0); return s(p.board) / Math.max(1, fieldOf(g, p).power); })() : 1;
  const behind = g.round + (pow >= knob(p, 'lvlStrong') ? 1 : 0) >= curve[p.tier + 1] && pow >= knob(p, 'lvlWeak');
  // Zara gets 2 Gold back for every upgrade: what it really costs
  const net = Math.max(0, p.upgradeCost - (on(p, 'hero') && powersOf(p).some((h) => h.id === 'zara') ? 2 : 0));
  const cheap = net <= knob(p, 'cheap');
  // never level before there's an army to fight with (a Tavern that starts cheap: Penny Market)
  if (!p.board.length && !p.hand.some((u) => !isSpell(u))) return false;
  // personalities: each has its own appetite for leveling (prof.tech: the chance when it costs 4 Gold; cheaper is
  // likelier, dearer less so). Well behind the curve, anyone levels; a keen one sometimes levels ahead of it
  const tech = prof(p).tech;
  if (tech !== undefined) {
    if (g.round >= curve[p.tier + 1] + 2) return true;
    // (Tier 2 on turn 2 is nearly always right: waiting a turn measured 30 Elo worse)
    const chance = Math.max(p.tier === 1 ? knob(p, 'tier2') : 0, Math.min(1, tech * 4 / Math.max(1, net)));
    if (!behind && !cheap) return p.gold - net >= CONFIG.buyCost && rand(g) < chance * Math.max(0, tech - 0.5);
    return rand(g) < chance;
  }
  // leave gold for at least this many buys after leveling when ahead of the curve
  if (p.tier === 5 && p.gold - net >= knob(p, 'rich6')) return true;
  if (!behind && !cheap) return false;
  if (knob(p, 'lowHp') && p.health <= knob(p, 'lowHp') && p.board.length < 6 && !cheap) return false;
  if (!cheap && p.gold - net < (p.tier === 4 ? knob(p, 'spare4') : knob(p, 'spare') * CONFIG.buyCost) && g.round > 3) return false;
  return true;
}

function bestTarget(g: GameState, p: Player, u: Unit): number | undefined {
  const cands = validTargets(p, u.cardId, u); // the card itself is a target too
  if (!cands.length) return undefined;
  // a plan with a carry: every buff goes on it
  if (on(p, 'plans') && BUFF_GEMS.includes(u.cardId)) {
    const c = carryOf(p);
    if (c && cands.includes(c)) return c.uid;
  }
  const best = (xs: Unit[], f: (b: Unit) => number) => xs.reduce((a, b) => (f(b) > f(a) ? b : a));
  if (u.cardId === 'gem_siphon') return best(cands, (b) => siphonGain(p, p.board.indexOf(b))).uid;
  if (u.cardId === 'alchemy') return best(cands, (b) => def(b.cardId).tier * 10 + b.atk + b.hp).uid;
  if (u.cardId === 'exploit') {
    const worst = cands.reduce((a, b) => (unitScore(p, a) < unitScore(p, b) ? a : b));
    return unitScore(p, worst) < 25 ? worst.uid : undefined;
  }
  if (u.cardId === 'merge_o') return mergeTarget(p, u, cands);
  if (u.cardId === 'paradox') {
    // copy the most valuable unit in the army
    const others = cands.filter((b) => b !== u);
    return others.length ? best(others, (b) => unitScore(p, b, 'board')).uid : undefined;
  }
  if (u.cardId === 'devour') {
    // sell the weakest unit (its stats go to a random other one)
    return cands.reduce((a, b) => (unitScore(p, a, 'board') < unitScore(p, b, 'board') ? a : b)).uid;
  }
  if (u.cardId === 'blessin') {
    const share = (t: Unit) => p.board.filter((x) => x === t || ALL_TRIBES.some((k) => isTribe(t, k) && isTribe(x, k))).length;
    return best(cands, share).uid;
  }
  if (u.cardId === 'therapist' || u.cardId === 'shield_neutral') {
    const noTaunt = cands.filter((b) => !b.kw.includes('taunt'));
    const pool = noTaunt.length ? noTaunt : cands;
    return pool.reduce((a, b) => (effStats(p, a, 'board').hp > effStats(p, b, 'board').hp ? a : b)).uid;
  }
  if (on(p, 'place')) {
    // Magician: its Pink Gem on a Kindred unit also improves your Pink Gems
    if (u.cardId === 'restore') {
      const kin = cands.filter((b) => b !== u && isTribe(b, 'kindred'));
      if (kin.length) return best(kin, (b) => effStats(p, b, 'board').hp).uid;
    }
    const kw = (b: Unit) => effStats(p, b, 'board').kw;
    // Green Gem: Flurry is worth most on the hardest hitter that doesn't have it yet
    if (u.cardId === 'green_gem') {
      const pool = cands.filter((b) => !kw(b).includes('windfury'));
      return best(pool.length ? pool : cands, (b) => effStats(p, b, 'board').atk).uid;
    }
    // Purple Gem: Reborn on the best unit without it
    if (u.cardId === 'purple_gem') {
      const pool = cands.filter((b) => !kw(b).includes('reborn'));
      return best(pool.length ? pool : cands, (b) => unitScore(p, b, 'board')).uid;
    }
  }
  // (gemKeyed: stat buffs go on a unit that makes the most of them, one with Bubble, Reborn or Flurry, then the biggest)
  if (knob(p, 'gemKeyed') && on(p, 'place')) {
    const keyed = (b: Unit) => { const k = effStats(p, b, 'board').kw; return ['divineShield', 'reborn', 'windfury'].filter((x) => k.includes(x as never)).length; };
    return best(cands, (b) => keyed(b) * 1000 + effStats(p, b, 'board').atk + effStats(p, b, 'board').hp).uid;
  }
  return cands.reduce((a, b) => (effStats(p, a, 'board').hp > effStats(p, b, 'board').hp ? a : b)).uid;
}

const SELL_NOW = ['exploit'];

/**
 * What a Spell is worth to the bot right now, in unit-score points (a Gold is worth about 4; a +1/+1 about 1.6),
 * per the 3 Gold a unit costs. Below 0: don't buy it.
 */
export function spellScore(g: GameState | undefined, p: Player, id: string): number {
  const n = p.board.length;
  const W = (a: number, h: number) => a * knob(p, 'atkW') + h * knob(p, 'hpW');
  const l = (gid: string) => gemLevel(p, gid);
  const have = (t: Tribe) => p.board.some((u) => isTribe(u, t));
  const round = g?.round ?? 5;
  const maxAtk = Math.max(0, ...p.board.map((u) => effStats(p, u, 'board').atk));
  let v: number;
  switch (id) {
    case 'coin': v = 0.5; break;
    case 'scope': v = 5; break;
    case 'invest': v = round >= 14 ? 2 : 7; break;
    case 'haste': v = p.health > 30 ? 4 : -Infinity; break;
    case 'strike_oil': v = 3 * Math.max(0, 15 - round); break;
    case 'growth_sprout': v = round <= 4 ? 10 : 4; break;
    case 'last_of_our_kind': v = 8 + 5 * p.tier; break;
    case 'potential': v = 6 + 5 * p.tier; break;
    case 'heal_up': v = p.health >= 20 ? -Infinity : 2 * Math.min(10, 20 - p.health); break;
    case 'devour': v = n >= CONFIG.boardSize - 1 ? 10 : 0; break;
    case 'different_power_time': v = 8; break;
    case 'shield_neutral': v = W(0, 3) + 2; break;
    case 'sword': v = W(4, 0) + 1; break;
    case 'swordfactory': v = 3 * (W(4, 0) + 1) - 3; break;
    case 'favor': v = round >= 13 ? 4 : 6 + Math.max(0, 14 - round); break;
    case 'pink_gem': v = W(0, 3 + 2 * l(id)) + 2; break;
    case 'tourmaline': { const k = 1 + l(id); v = W(k, k) + 3; break; }
    case 'omni_gem': v = 16 + 4 * GEMS.length; break; // 2 Gems (+ every Gem improved)
    case 'purple_gem': v = W(2 + l(id), 2 + l(id)) + 4; break;
    case 'green_gem': v = W(3 + l(id), 0) + maxAtk * 0.4; break;
    case 'red_gem': v = (W(1 + l(id), 0) + 2) * (p.board.some((u) => u.cardId === 'gem_wizard') ? 2 : 1); break; // (+ 1 Gold next turn)
    case 'ancient_name_brambor': v = W(p.spellAtk ?? 0, 2 + l(id) + (p.spellHp ?? 0)) * Math.max(4, 16 - round); break; // (every unit bought from now on)
    case 'white_gem': v = W(6 + l(id), 6 + l(id)) * ALL_TRIBES.filter((t) => have(t)).length; break;
    case 'seance': v = W(1, 1) * Math.max(2, 10 - round) * 0.6; break; // +1/+1 on every Spell to come
    case 'silver_banner': v = 3 + 3 * p.tier; break; // a unit of your Tier or lower
    case 'gold_banner': v = 2 * (3 + 3 * p.tier) + (n ? 2 : 0); break; // two copies (a step toward a triple)
    case 'this_glow': v = W(1 + (p.spellAtk ?? 0), 1 + (p.spellHp ?? 0)) * n; break;
    case 'blessin': v = W(2, 2) * Math.max(0, ...p.board.map((t) => p.board.filter((u) => u === t || ALL_TRIBES.some((x) => isTribe(t, x) && isTribe(u, x))).length)); break;
    case 'egg_of_eggs': { const [a, h] = eggGives(p); v = (p.hand.length <= handLimit(p) - 4 ? 6 * W(a, h) * 0.6 : -Infinity); break; } // (6 Eggs, 2 turns later)
    case 'crystal_egg': { const [a, h] = eggGives(p); v = W(a, h) + 4; break; } // (free)
    case 'gem_siphon': v = Math.max(0, ...p.board.map((_, i) => siphonGain(p, i))) > 6 ? 4 : -Infinity; break; // (moving stats around gains little)
    case 'tripplyxth': { // the third copy of a unit you have two of (a triple)
      const all = [...p.board, ...p.hand].filter((u) => !u.golden && !isSpell(u));
      v = all.some((u) => all.filter((x) => x.cardId === u.cardId).length >= 2) ? 20 + 6 * p.tier : -Infinity; break;
    }
    case 'beetle_basket': v = n <= CONFIG.boardSize - 2 ? W(4, 4) + 4 : 2; break; // (two 2/2 Taunt Beetles in the next battle, if there's room)
    case 'virus': v = 12; break; // (the unit it hits all but gone from the next battle)
    default: v = 3;
  }
  // learned from self-play: how much better bots casting it did (placements; negative = better)
  if (v > -Infinity) v -= knob(p, 'learnSpellK') * (LEARNED.spells?.[id] ?? 0);
  // buffs want an army to land on
  if (EFFECTS[id]?.target && !n) v *= 0.3;
  const cost = def(id).healthCost ? 1 : Math.max(1, def(id).cost ?? 3);
  return (v + tuned(p, id)) * Math.sqrt(3 / cost);
}

/** cards the bot keeps in hand for now: Slime hatches there, Green Ninja joins from there, Mausoleum turns Golden there */
function holdInHand(p: Player, u: Unit): boolean {
  if (!on(p, 'hold') || p.hand.length >= handLimit(p) - 1) return false;
  if ((u.cardId === 'larva' && !u.mem.done) || u.cardId === 'orange_ninja' || (u.cardId === 'mausoleum' && !u.golden)) return true;
  return false;
}

/** sell this card the moment it's on the board? */
function sellNow(p: Player, u: Unit): boolean {
  if (SELL_NOW.includes(u.cardId)) return true;
  // Scout grows on the board at End of Turn: sold once it's a Tier above the Shop's (or at the top)
  if (on(p, 'hold') && u.cardId === 'scout') return scoutTier(u) >= Math.min(CONFIG.maxTier, p.tier + 1);
  return false;
}

/** units that are all Arrive: once it has happened, the body is worth a Gold more than a slot (late on) */
const allArrive = (id: string) => id === 'pickaxe';

/** play one card from hand and deal with what follows (Discovers, cards sold on arrival, spent Gem bodies) */
/** the Alcove unit a Mergeable unit should Merge into: one that makes good use of big stats (Bubble, Reborn, Flurry),
 *  else the biggest; none (itself) when there's no other Alcove unit */
function mergeTarget(p: Player, u: Unit, cands = p.board.filter((b) => isTribe(b, 'alcove'))): number | undefined {
  const others = cands.filter((b) => b !== u && isTribe(b, 'alcove'));
  if (!others.length) return u.cardId === 'merge_o' ? u.uid : undefined;
  const keyed = (b: Unit) => { const k = effStats(p, b, 'board').kw; return ['divineShield', 'reborn', 'windfury'].filter((x) => k.includes(x as never)).length; };
  return others.reduce((a, b) => (keyed(b) * 1000 + unitScore(p, b, 'board') > keyed(a) * 1000 + unitScore(p, a, 'board') ? b : a)).uid;
}

function playOne(g: GameState, p: Player, idx: number) {
  const u = p.hand[idx];
  const pos = p.board.length; // (Hacker goes on the right of what it feeds: the end)
  // a Mergeable unit with no target of its own Merges when the army is full (into the best Alcove unit, as Merge-o does)
  // (or whenever it pays: with an Aerial Drone or a Boxing Robot out)
  const mergeFull = !EFFECTS[u.cardId]?.target && isMergeable(u.cardId) && (p.board.length >= CONFIG.boardSize || p.board.some((b) => b.cardId === 'aerial_drone' || b.cardId === 'boxing_robot'));
  const r = play(g, p, idx, pos, EFFECTS[u.cardId]?.target ? bestTarget(g, p, u) : mergeFull ? mergeTarget(p, u) : undefined);
  if (!r.ok) return false;
  while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
  // cards that pay off when sold (Omni-Gem, Exploit, a grown Scout, Engineer) are sold right away; so are spent
  // Gem bodies once the army is big enough that the slot matters more
  const spent = on(p, 'hand') && allArrive(u.cardId) && p.board.length >= 5 && !u.golden;
  const sold = p.board.findIndex((b) => b.uid === u.uid && (sellNow(p, b) || spent));
  if (sold >= 0) {
    sell(g, p, sold);
    while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
  }
  return true;
}

/** units first (so buffs have an army to land on), then Spells, then whatever the Spells brought */
function playHand(g: GameState, p: Player) {
  playUnits(g, p);
  if (castSpells(g, p)) playUnits(g, p);
}

/** cast every Spell in hand that's worth casting now (targeted ones need a unit to land on); true if any was cast */
function castSpells(g: GameState, p: Player): boolean {
  let any = false;
  for (let guard = 0; guard < 12; guard++) {
    const i = p.hand.findIndex((u) => isSpell(u) && !handLocked(p, u) && wantsCast(p, u));
    if (i < 0) break;
    const u = p.hand[i];
    if (!play(g, p, i, 0, EFFECTS[u.cardId]?.target ? bestTarget(g, p, u) : undefined).ok) break;
    while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
    any = true;
  }
  return any;
}

function wantsCast(p: Player, u: Unit): boolean {
  if (EFFECTS[u.cardId]?.target && !validTargets(p, u.cardId).length) return false;
  if (u.cardId === 'egg_of_eggs') return (u.mem.turns ?? 0) >= 2 && p.hand.length <= handLimit(p) - 5; // (wait for 6 Eggs)
  if (u.cardId === 'devour') return p.board.length >= 3;
  if (u.cardId === 'heal_up') return p.health < 20;
  // a Discover with a full hand would be wasted
  if (['growth_sprout', 'last_of_our_kind', 'potential', 'omni_gem'].includes(u.cardId)) return p.hand.length < handLimit(p);
  return true;
}

function playUnits(g: GameState, p: Player) {
  for (let guard = 0; guard < 25; guard++) {
    const ok = p.hand.map((u, i) => [u, i] as const).filter(([u]) => !isSpell(u) && !handLocked(p, u) && !holdInHand(p, u));
    if (!ok.length) return;
    // Merge-o goes into an Alcove unit even when the army is full (it takes no slot)
    const mi = p.hand.findIndex((u) => isMergeable(u.cardId) && !handLocked(p, u));
    if (mi >= 0 && p.board.length >= CONFIG.boardSize && p.board.some((b) => isTribe(b, 'alcove'))) {
      if (!playOne(g, p, mi)) return;
      continue;
    }
    if (!on(p, 'hand')) {
      // the old way: only ever looks at the first playable card
      const idx = ok[0][1];
      if (p.board.length >= CONFIG.boardSize) {
        const worst = worstBoardIndex(p);
        if (worst < 0 || (unitScore(p, p.board[worst], 'board') >= unitScore(p, p.hand[idx]) && !sellNow(p, p.hand[idx]))) return;
        sell(g, p, worst);
      }
      if (!playOne(g, p, idx)) return;
      continue;
    }
    // best card first (sell-on-arrival cards count as a sure gain)
    const val = (u: Unit) => unitScore(p, u) + (sellNow(p, u) ? 1000 : 0);
    const [bu, bi] = ok.reduce((a, b) => (val(b[0]) > val(a[0]) ? b : a));
    if (p.board.length >= CONFIG.boardSize) {
      const worst = worstBoardIndex(p);
      const extra = on(p, 'engine') && worst >= 0 && !sellNow(p, bu) ? engineValue(g, p, bu) : 0;
      if (worst < 0 || val(bu) + extra <= boardScore(p, p.board[worst])) {
        // nothing in hand beats the army; but a Gem played into a freed slot and sold again costs nothing extra,
        // so only when a swap was going to happen anyway (handled below)
        return;
      }
      sell(g, p, worst);
      // the slot is free for a moment: run every spare Gem through it first, then the new unit takes it
      for (let k = 0; k < 10; k++) {
        const gi = p.hand.findIndex((u) => allArrive(u.cardId) && !u.golden && !handLocked(p, u) && u !== bu);
        if (gi < 0 || p.board.length >= CONFIG.boardSize) break;
        const before = p.board.length;
        if (!playOne(g, p, gi)) break;
        if (p.board.length > before) break; // it stayed (small army): the slot is used
      }
      if (p.board.length >= CONFIG.boardSize) continue;
      const ni = p.hand.indexOf(bu);
      if (ni < 0 || !playOne(g, p, ni)) return;
      continue;
    }
    if (!playOne(g, p, bi)) return;
  }
}

function worstBoardIndex(p: Player): number {
  let w = -1;
  let ws = Infinity;
  // the army judge: how much worse a place the army is predicted to finish without each unit
  const jk = G && judgeReady() ? knob(p, 'judgeSellK') : 0;
  const fld = jk ? fieldOf(G!, p) : undefined;
  const j0 = jk ? judge(p.board, G!.round + 1, p.tier, p.health, fld) : 0;
  p.board.forEach((u, i) => {
    if (u.mem.locked) return;
    let s = boardScore(p, u);
    if (jk) s += jk * (judge(p.board.filter((x) => x !== u), G!.round + 1, p.tier, p.health, fld) - j0);
    // don't sell half of a triple
    if (on(p, 'triples') && !u.golden && [...p.board, ...p.hand].filter((x) => x.cardId === u.cardId && !x.golden).length >= 2) s += 15;
    if (s < ws) { ws = s; w = i; }
  });
  return w;
}

/** a unit's worth in the army: its score plus (lookahead bots, full army) what it keeps generating */
const keepCache = new Map<string, number>();
function boardScore(p: Player, u: Unit): number {
  let s = unitScore(p, u, 'board');
  const g = G;
  if (g && on(p, 'engine') && p.board.length >= CONFIG.boardSize - 1) {
    const key = `${p.id}:${g.round}:${u.uid}:${p.board.map((b) => `${b.uid}.${b.atk}.${b.hp}`).join(',')}`;
    let v = keepCache.get(key);
    if (v === undefined) {
      if (keepCache.size > 2000) keepCache.clear();
      v = keepValue(g, p, u);
      keepCache.set(key, v);
    }
    s += v;
  }
  return s;
}

// ---------------- battle simulation (Expert positioning) ----------------
/** a throwaway copy of a player for simulated battles (battle effects can change hands, slots and gold) */
const simOwner = (p: Player): Player => JSON.parse(JSON.stringify({ ...p, log: [], ghost: undefined, lastOpponentBoard: [], lastFightBoard: [] }));

/** Armies the bot expects to face: its next opponent's (as last seen) first, then others. */
function field(g: GameState, p: Player): { owner: Player; board: Unit[]; tier: number }[] {
  const out: { owner: Player; board: Unit[]; tier: number }[] = [];
  const next = p.nextOpponent !== null && p.nextOpponent >= 0 ? g.players[p.nextOpponent] : undefined;
  const others = g.players.filter((q) => q !== p && q !== next && q.alive && q.lastFightBoard?.length);
  for (const q of [next, ...others].filter((q): q is Player => !!q && !!q.lastFightBoard?.length).slice(0, knob(p, 'simOpps'))) {
    out.push({ owner: simOwner(q), board: q.lastFightBoard!, tier: q.tier });
  }
  return out;
}

/** Share of simulated battles this army order wins (ties count half). Leaves the game untouched. */
function simScore(g: GameState, p: Player, order: Unit[], opps: ReturnType<typeof field>, n: number): number {
  const pool = { ...g.pool };
  const me = simOwner(p);
  let s = 0;
  let k = 0;
  for (const o of opps) {
    for (let i = 0; i < n; i++) {
      const c = new Combat(g, { p: me, board: order, tier: p.tier, persistent: false }, { p: o.owner, board: o.board, tier: o.tier, persistent: false });
      c.practice = true;
      const w = c.run();
      s += w === 0 ? 1 : w === -1 ? 0.5 : 0;
      k++;
    }
  }
  for (const id of Object.keys(g.pool)) g.pool[id] = pool[id];
  return k ? s / k : 0;
}

/** Try several orders of the army in simulated battles and keep the best. */
function arrangeBySim(g: GameState, p: Player): boolean {
  if (p.board.length < 2 || p.board.some((u) => u.mem.locked)) return false;
  const opps = field(g, p);
  if (!opps.length) return false;
  arrange(p); // the rule-of-thumb order is the first candidate
  const base = [...p.board];
  const atk = (u: Unit) => effStats(p, u, 'hand').atk;
  const cands: Unit[][] = [
    base,
    [...base].sort((a, b) => atk(b) - atk(a)),
    [...base].sort((a, b) => atk(a) - atk(b)),
    [...base].reverse(),
  ];
  for (let i = 0; i < knob(p, 'simShuffles'); i++) cands.push(shuffle(g, base));
  let best = base;
  let bs = -1;
  for (const order of cands) {
    const sc = simScore(g, p, order, opps, knob(p, 'simN')) + (order === base ? 0.02 : 0);
    if (sc > bs) { bs = sc; best = order; }
  }
  for (let i = 0; i < best.length; i++) {
    const from = p.board.indexOf(best[i]);
    if (from !== i) move(p, from, i);
  }
  return true;
}


/**
 * The very last thing a bot does each turn, after its End of Turn effects and its bot bonus stats: line up the army
 * (the bonus lands quietly before the battle, so to you it just looks like a bot with bigger units).
 */
/** what Resurrector should kill each turn: the Neverending Deathrattles worth the most in the Shop, best first */
const RAISE = ['ash', 'castleabra', 'ghostmage', 'necromancer', 'skeleton', 'lich'];
/** just before End of Turn effects: put the right unit to the left of each Resurrector */
export function endTurnSort(p: Player) {
  const beside = (u: Unit, by: Unit) => {
    if (u.mem.locked || by.mem.locked) return;
    move(p, p.board.indexOf(u), 0); // (out of the way first, so the index left of `by` is simple)
    move(p, 0, p.board.indexOf(by) - 1);
  };
  const used = new Set<Unit>();
  for (const by of [...p.board]) {
    if (by.cardId === 'ancient_name_neverending') {
      const rank = (u: Unit) => { const i = RAISE.indexOf(u.cardId); return i < 0 ? 99 : i - (u.golden ? 0.5 : 0); };
      const best = p.board.filter((u) => u !== by && !used.has(u) && rank(u) < 99).sort((a, b) => rank(a) - rank(b))[0];
      if (best) { beside(best, by); used.add(best); used.add(by); }
    }
  }
}

export function finalSort(p: Player) {
  arrange(p);
  if (on(p, 'plans')) carryLeft(p);
}

export function arrange(p: Player) {
  // left (attacks first): the highest Attack, Bubble, Rally and Flurry units; right: Avenge (and Deathrattle) units,
  // which want to wait for things to die. Taunt leans a little to the left.
  const order = [...p.board].filter((u) => !u.mem.locked);
  const atk = (u: Unit) => effStats(p, u, 'hand').atk;
  const most = Math.max(1, ...order.map(atk));
  const rank = (u: Unit) => {
    const kw = effStats(p, u, 'hand').kw;
    const e = EFFECTS[u.cardId];
    let r = -4 * (atk(u) / most); // the highest Attack gets -4
    if (e?.rally) r -= 3;
    if (kw.includes('windfury')) r -= 3;
    if (kw.includes('divineShield')) r -= 3;
    if (kw.includes('taunt')) r -= 1;
    if (e?.avenge) r += 4;
    if (e?.deathrattle) r += 2;
    if (u.cardId === 'mod') r += 5;
    return r;
  };
  order.sort((a, b) => rank(a) - rank(b));
  // Mod gives its stats to the unit on its left: put it just right of the hardest hitter (not at the far left)
  const mod = order.findIndex((u) => u.cardId === 'mod');
  if (on(p, 'place') && mod >= 0 && order.length > 1) {
    const [m] = order.splice(mod, 1);
    const big = order.reduce((bi, u, i) => (effStats(p, u, 'hand').atk > effStats(p, order[bi], 'hand').atk ? i : bi), 0);
    order.splice(big + 1, 0, m);
  }
  for (let i = 0; i < order.length; i++) {
    const from = p.board.indexOf(order[i]);
    if (from !== i && !p.board[i]?.mem.locked) move(p, from, i);
  }
}

/** How much the bot wants this shop unit right now. */
function shopScore(g: GameState, p: Player, u: Unit): number {
  if (isSpell(u)) return spellScore(g, p, u.cardId) + jitter(g, p);
  const copies = [...p.board, ...p.hand].filter((x) => x.cardId === u.cardId && !x.golden).length;
  let s = unitScore(p, u, 'shop') + jitter(g, p);
  // favourite factions: a slight lean (most liked first)
  const favs = prof(p).favs ?? [];
  const fi = favs.findIndex((t) => isTribe(u, t));
  if (fi >= 0) s += [4, 2.5, 1.5][fi] ?? 1;
  if (on(p, 'triples')) s += copies === 2 ? knob(p, 'trip2') : copies === 1 ? knob(p, 'trip1') : 0;
  else s += copies * 12;
  return s;
}

/**
 * Whole-turn planning: at each step of its turn the bot asks "what if I bought this one / leveled up / rerolled now?"
 * It plays each choice out in a private copy: that step, the rest of the turn and the next turn or two played the
 * usual way, with battles against armies it has seen. Shop rolls it can't foresee are drawn fresh each time. A choice
 * replaces the usual one only when it does clearly better over the play-outs. The score is the place the army judge
 * expects at the end, plus the share of battles won this turn and at the end (against those armies, grown).
 * Measured (80 games each, so +/-25): judge and this turn's battles +19 Elo, with the battles at the end too +32.
 */
type Step = { kind: 'buy'; uid: number } | { kind: 'level' } | { kind: 'reroll' };
let PLANNING = false;
/** planning is slow, so it's only on where there's time for it: the background worker (botTurns.ts) and bot tests */
let PLAN_ON = false;
export const setPlanning = (v: boolean) => { PLAN_ON = v; };
export const plansTurns = (p: Player) => knob(p, 'planN') > 0 || knob(p, 'planDisc') > 0;
export const planStats = { asked: 0, changed: 0 };
function takeStep(g: GameState, p: Player, st: Step): boolean {
  if (st.kind === 'level') { const t = p.tier; upgrade(g, p); return p.tier > t; }
  if (st.kind === 'reroll') return reroll(g, p).ok;
  const i = p.shop.findIndex((u) => u.uid === st.uid);
  return i >= 0 && buy(g, p, i).ok;
}
/** plays a choice out over the next turns: the lower, the better the place it's heading for. `k` = which luck (the same for every choice) */
function playedOut(g: GameState, p: Player) {
  const opps = field(g, p);
  // (the judge weighs an army against the others': theirs grown as armies do by then)
  const f0 = fieldOf(g, p);
  const later = knob(p, 'planField') ? { ...f0, power: f0.power * (1 + 0.18 * knob(p, 'planTurns')) } : undefined;
  return (act: ((sg: GameState, sp: Player) => boolean) | undefined, k: number): number => {
    const sb = sandbox(g, p, (g.rng ^ Math.imul(k + 1, 0x9e3779b1)) | 0);
    const sg = sb.g, sp = sb.p;
    sp.bot = { ...sp.bot, x: { ...sp.bot!.x, planN: 0, planDisc: 0 } };
    if (act && !act(sg, sp)) return Infinity;
    let win = 0;
    for (let t = 0; t < knob(p, 'planTurns'); t++) {
      if (t) { sg.round++; startTurn(sg, sp); }
      sg.rng = (g.rng ^ Math.imul(k * 31 + t + 7, 0x51ed270b)) | 0; // (the same luck for every choice)
      aiTakeTurn(sg, sp);
      while (sp.discovers.length) chooseDiscover(sg, sp, 0);
      endTurnEffects(sg, sp);
      while (sp.discovers.length) chooseDiscover(sg, sp, 0);
      arrange(sp);
      if (!t && opps.length && knob(p, 'planWin')) win = simScore(sg, sp, sp.board, opps, 1);
      if (opps.length) sandboxBattle(sg, sp, opps[(k + t) % opps.length]);
    }
    // how the army it leads to does against those armies, grown as armies do by then
    let end = 0;
    if (opps.length && knob(p, 'planEnd')) {
      const grow = 1 + 0.18 * knob(p, 'planTurns');
      const then = opps.map((o) => ({ ...o, board: o.board.map((u) => ({ ...u, atk: Math.round(u.atk * grow), hp: Math.round(u.hp * grow) })) }));
      end = simScore(sg, sp, sp.board, then, 1);
    }
    return knob(p, 'planJudge') * judge(sp.board, sg.round + 1, sp.tier, sp.health, later) - knob(p, 'planWin') * win - knob(p, 'planEnd') * end;
  };
}
/** a Discover played out for each of its choices (planDisc: how many times each); undefined: go by the usual scores */
function planDiscover(g: GameState, p: Player, usual: number): number {
  const n = knob(p, 'planDisc'), d = p.discovers[0];
  if (!n || !PLAN_ON || PLANNING || !judgeReady() || d.powers || d.options.length < 2 || g.round < 3) return usual;
  PLANNING = true;
  const phase = getFxPhase();
  try {
    const value = playedOut(g, p);
    const all = d.options.map((_, i) => Array.from({ length: n }, (_v, k) => value((sg, sp) => { if (!sp.discovers.length) return false; chooseDiscover(sg, sp, i); return true; }, k)));
    let best = usual, bestD = 0;
    all.forEach((v, i) => {
      if (i === usual) return;
      const df = v.map((x, k) => all[usual][k] - x), m = df.reduce((x, y) => x + y, 0) / n;
      const se = Math.sqrt(df.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, n - 1) / n);
      if (m - knob(p, 'planDiscZ') * se > 0 && m > bestD) { bestD = m; best = i; }
    });
    return best;
  } finally { PLANNING = false; G = g; setFxPhase(phase); }
}
function planStep(g: GameState, p: Player): Step | undefined {
  const n = knob(p, 'planN');
  if (!n || !PLAN_ON || PLANNING || !judgeReady() || g.round < knob(p, 'planFrom')) return undefined;
  const steps: Step[] = [];
  if (canUpgrade(p) && p.tier < maxTierOf(p) && p.gold >= p.upgradeCost) steps.push({ kind: 'level' });
  if (p.hand.length < handLimit(p)) {
    p.shop.filter((u) => p.gold >= buyCost(p, u.cardId)).map((u) => ({ u, s: shopScore(g, p, u) })).filter((x) => x.s > -Infinity)
      .sort((x, y) => y.s - x.s).slice(0, knob(p, 'planTop')).forEach((x) => steps.push({ kind: 'buy', uid: x.u.uid }));
  }
  if (canReroll(p) && (p.freeRerolls || p.gold >= CONFIG.rerollCost)) steps.push({ kind: 'reroll' });
  if (!steps.length) return undefined;
  PLANNING = true;
  const phase = getFxPhase();
  const play = playedOut(g, p);
  const value = (st: Step | undefined, k: number) => play(st && ((sg, sp) => takeStep(sg, sp, st)), k);
  let best: Step | undefined, bestD = 0;
  try {
    planStats.asked++;
    const base = Array.from({ length: n }, (_, k) => value(undefined, k));
    for (const st of steps) {
      const d: number[] = [];
      for (let k = 0; k < n; k++) {
        d.push(base[k] - value(st, k));
        // clearly no better after the first few: stop there
        if (k === 3 && d.reduce((x, y) => x + y, 0) / 4 < -0.1) break;
      }
      if (d.length < n) continue;
      const m = d.reduce((x, y) => x + y, 0) / n;
      const se = Math.sqrt(d.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, n - 1) / n);
      const sure = m - knob(p, 'planZ') * se - knob(p, 'planEdge');
      if (sure > 0 && m > bestD) { bestD = m; best = st; }
    }
  } finally { PLANNING = false; G = g; setFxPhase(phase); }
  if (best) planStats.changed++;
  return best;
}

/** a unit in the Shop worth freezing for next turn: a triple piece, or one of a higher Tier than the Shop's */
const worthFreezing = (p: Player, u: Unit) => {
  const copies = [...p.board, ...p.hand].filter((x) => x.cardId === u.cardId && !x.golden).length;
  return copies >= 2 || (copies === 1 && def(u.cardId).tier >= 3) || def(u.cardId).tier > p.tier;
};

/** (bot tests) with a list here, bots with the trinkRand knob take a random Trinket they can afford, or none, and note it */
export type TrinketNote = { id: number; round: number; offer: string[]; took: string | null; tribes: Record<string, number>; dr: number; arr: number };
let trinketNotes: TrinketNote[] | undefined;
export const setTrinketNotes = (l: TrinketNote[] | undefined) => { trinketNotes = l; };

/** (bot tests) with a list here, bots with the buyRand knob (a chance) sometimes buy a random affordable card instead, and note it */
export type BuyNote = { id: number; round: number; tier: number; n: number; tribe: string; offer: string[]; took: string; feats?: number[][] };
let buyNotes: BuyNote[] | undefined;
/** what a card in the Shop has going for it, part by part (tests/buyworth.test.ts BW_FEATS=1 weighs them against where random buys finished) */
export const BUY_FEATS = ['spell', 'spellScore', 'atk', 'hp', 'tier', 'ability', 'learned', 'econ', 'growth', 'fav', 'favTier', 'sameTribe', 'syn', 'bubble', 'bubbleAtk', 'reborn', 'doom', 'flurry', 'taunt', 'pair', 'triple', 'neutral', 'deathrattle', 'arrive', 'judge', 'vsWorst'];
let buyFeatsOn = false;
export const setBuyFeats = (v: boolean) => { buyFeatsOn = v; };
function buyFeats(g: GameState, p: Player, u: Unit, army: (x?: Unit) => number, j0: number, worst: number): number[] {
  if (isSpell(u)) return [1, spellScore(g, p, u.cardId)];
  const st = effStats(p, u, 'shop'), d = def(u.cardId), r = g.round, t = d.tribe;
  const same = t === 'neutral' ? 0 : p.board.filter((b) => isTribe(b, t as Tribe)).length, fav = p.favoriteTribe && isTribe(u, p.favoriteTribe) ? 1 : 0;
  const copies = [...p.board, ...p.hand].filter((x) => x.cardId === u.cardId && !x.golden).length, kw = (k: Unit['kw'][number]) => (st.kw.includes(k) ? 1 : 0);
  return [0, 0, st.atk, st.hp, d.tier, ABILITY[u.cardId]?.[0] ?? 0, -100 * (LEARNED.stage[u.cardId]?.[r <= 5 ? 0 : r <= 9 ? 1 : 2] ?? LEARNED.units[u.cardId] ?? 0), ECON[u.cardId] ?? 0, growthScore(g, p, u),
    fav, fav * d.tier, same / 6, -100 * (LEARNED.syn?.[u.cardId] ?? 0) * same / 6, kw('divineShield'), kw('divineShield') * st.atk, kw('reborn'), kw('venomous'), kw('windfury'), kw('taunt'),
    copies === 1 ? 1 : 0, copies >= 2 ? 1 : 0, t === 'neutral' ? 1 : 0, EFFECTS[u.cardId]?.deathrattle ? 1 : 0, EFFECTS[u.cardId]?.battlecry ? 1 : 0, 100 * (j0 - army(u)), p.board.length >= CONFIG.boardSize ? unitScore(p, u, 'shop') - worst : 0].map((x) => Math.round(x * 100) / 100);
}
export const setBuyNotes = (l: BuyNote[] | undefined) => { buyNotes = l; };

/** (bot tests) decisions made by a coin toss, with the state they were made in: tests/choices.test.ts */
export type ChoiceNote = { id: number; kind: 'level' | 'reroll'; round: number; tier: number; gold: number; cost: number; health: number; pow: number; rank: number; n: number; pairs: number; best: number; avg: number; worst: number; would: boolean; took: boolean };
let choiceNotes: ChoiceNote[] | undefined;
export const setChoiceNotes = (l: ChoiceNote[] | undefined) => { choiceNotes = l; };
function noteChoice(g: GameState, p: Player, kind: ChoiceNote['kind'], would: boolean, best = 0, avg = 0, worst = 0): boolean {
  if (!choiceNotes || PLANNING || rand(g) >= knob(p, 'choiceRand')) return would;
  const s = (b: Unit[]) => b.reduce((t, u) => t + u.atk + u.hp, 0), f = fieldOf(g, p), took = rand(g) < 0.5;
  const own = [...p.board, ...p.hand].filter((u) => !u.golden && !isSpell(u));
  choiceNotes.push({ id: p.id, kind, round: g.round, tier: p.tier, gold: p.gold, cost: p.upgradeCost, health: p.health, pow: s(p.board) / Math.max(1, f.power), rank: f.rank, n: p.board.length,
    pairs: own.filter((u, i) => own.findIndex((x) => x.cardId === u.cardId) !== i).length, best, avg, worst, would, took });
  return took;
}

// ---------- the turn judge (value.ts): moves chosen by the place they lead to ----------

/** (bot tests) with a sink here, what a bot has at moments of its turn is written to it (tools/v_gen.ts): `done` = the turn is over */
let valueSink: ((id: number, idx: Int32Array, val: Float64Array, done: boolean) => void) | undefined;
export const setValueSink = (f: typeof valueSink) => { valueSink = f; };
function noteValue(g: GameState, p: Player, done: boolean, always: boolean) {
  if (!valueSink || PLANNING || p.human) return;
  if (!always && Math.random() >= knob(p, 'vRec')) return;
  valueFeatures(g, p, done);
  valueSink(p.id, featIdx(), featVal(), done);
}
type VMove = { kind: 'buy' | 'sell' | 'level' | 'reroll' | 'stop'; uid?: number };
function valueMoves(g: GameState, p: Player): VMove[] {
  const out: VMove[] = [];
  if (p.hand.length < handLimit(p)) for (const u of p.shop) if (p.gold >= buyCost(p, u.cardId)) out.push({ kind: 'buy', uid: u.uid });
  if (p.board.length > 1 && knob(p, 'vSell')) for (const u of p.board) if (!u.mem.locked) out.push({ kind: 'sell', uid: u.uid });
  if (canUpgrade(p) && p.tier < maxTierOf(p) && p.gold >= p.upgradeCost) out.push({ kind: 'level' });
  if (canReroll(p) && (p.freeRerolls || p.gold >= CONFIG.rerollCost)) out.push({ kind: 'reroll' });
  return out;
}
function takeMove(g: GameState, p: Player, m: VMove, pick: (d: Discover) => number): boolean {
  let ok = false;
  if (m.kind === 'buy') { const i = p.shop.findIndex((u) => u.uid === m.uid); ok = i >= 0 && buy(g, p, i).ok; }
  else if (m.kind === 'sell') { const i = p.board.findIndex((u) => u.uid === m.uid); ok = i >= 0 && sell(g, p, i).ok; }
  else if (m.kind === 'level') { const t = p.tier; upgrade(g, p); ok = p.tier > t; }
  else if (m.kind === 'reroll') ok = reroll(g, p).ok;
  while (p.discovers.length) chooseDiscover(g, p, pick(p.discovers[0]));
  return ok;
}
/** a move made at random (how the turn judge gets to see what the usual choices never show it); 'none': nothing to do */
function randomMove(g: GameState, p: Player): VMove | undefined {
  const all = valueMoves(g, p);
  const kinds = [...new Set(all.map((m) => m.kind)), 'stop' as const];
  const kind = kinds[Math.floor(rand(g) * kinds.length)];
  if (kind === 'stop') return { kind };
  const of = all.filter((m) => m.kind === kind);
  return of[Math.floor(rand(g) * of.length)];
}
const wantsFreeze = (p: Player) => on(p, 'freeze') && !p.frozen && p.shop.some((u) => {
  const copies = [...p.board, ...p.hand].filter((x) => x.cardId === u.cardId && !x.golden).length;
  return copies >= 2 || (copies === 1 && def(u.cardId).tier >= 3) || (on(p, 'plans') && missingPieces(p).includes(u.cardId));
});
/** (on a copy of the game) the turn ends after the usual bot's next move, for the turn judge to compare its own with */
let ONE_STEP = false;
export const valueStats = { asked: 0, moves: {} as Record<string, number> };
/** (bot tests) what the turn judge made of each move */
let valueTrace: ((s: string) => void) | undefined;
export const setValueTrace = (f: typeof valueTrace) => { valueTrace = f; };
/** the move the turn judge likes best from here: each is tried on a copy of the game (Refreshes a few times over) */
function valueStep(g: GameState, p: Player): VMove | undefined {
  const moves = valueMoves(g, p);
  // vHyb: the usual choices stand unless a move leads somewhere better than carrying on as usual does (by vEdge)
  const hyb = !!knob(p, 'vHyb');
  let best: VMove | undefined = hyb ? undefined : { kind: 'stop' };
  let tr: string[] | undefined;
  PLANNING = true;
  const phase = getFxPhase();
  try {
    const frozen = p.frozen;
    if (wantsFreeze(p)) p.frozen = true;
    const stopV = valueOf(g, p, true);
    p.frozen = frozen;
    let bestV = stopV;
    if (valueTrace) tr = [`turn ${g.round} tier ${p.tier} gold ${p.gold} health ${p.health} army [${p.board.map((u) => `${u.cardId} ${u.atk}/${u.hp}`).join(', ')}] hand [${p.hand.map((u) => u.cardId).join(', ')}] | stop ${stopV.toFixed(3)} carry on ${valueOf(g, p, false).toFixed(3)}`];
    if (hyb) { bestV = valueOf(g, p, false) - knob(p, 'vEdge'); if (stopV < bestV) { bestV = stopV; best = { kind: 'stop' }; } }
    // vHyb 2: against the usual bot's own next move, tried on a copy like the others
    let usual: VMove | undefined, usualV = 0;
    if (knob(p, 'vHyb') === 2) {
      const had = new Set(p.shop.map((u) => u.uid)), k = Math.max(1, knob(p, 'vRR'));
      let t = 0, nn = 0;
      for (let j = 0; j < k; j++) {
        const sb = sandbox(g, p, (g.rng ^ Math.imul(j + 1, 0x9e3779b1)) | 0);
        ONE_STEP = true;
        try { aiTakeTurn(sb.g, sb.p); } finally { ONE_STEP = false; }
        G = sb.g;
        if (!j) {
          const gone = p.shop.find((u) => !sb.p.shop.some((x) => x.uid === u.uid));
          usual = sb.p.tier > p.tier ? { kind: 'level' } : sb.p.shop.some((u) => !had.has(u.uid)) ? { kind: 'reroll' }
            : gone ? { kind: 'buy', uid: gone.uid } : sb.p.board.length < p.board.length ? { kind: 'sell' } : { kind: 'stop' };
        }
        if (usual!.kind === 'stop') { t = stopV; nn = 1; break; }
        playHand(sb.g, sb.p);
        while (sb.p.discovers.length) chooseDiscover(sb.g, sb.p, 0);
        t += valueOf(sb.g, sb.p, false); nn++;
        if (usual!.kind !== 'reroll') break;
      }
      usualV = t / nn; bestV = Infinity; best = undefined;
      // (a card added since the judge was trained: it can't weigh it, so the usual move stands)
      if (usual!.kind === 'buy' && !valueKnows(p.shop.find((u) => u.uid === usual!.uid)?.cardId ?? '')) return undefined;
      if (tr) tr.push(`usual: ${usual!.kind} ${usualV.toFixed(3)}`);
      if (usual!.kind !== 'stop' && stopV < usualV - knob(p, 'vEdge') - knob(p, 'vEdgeStop')) { bestV = stopV; best = { kind: 'stop' }; }
    }
    for (const m of moves) {
      const k = m.kind === 'reroll' ? Math.max(1, knob(p, 'vRR')) : 1;
      let t = 0, ok = true;
      for (let j = 0; j < k && ok; j++) {
        const sb = sandbox(g, p, (g.rng ^ Math.imul(j + 1, 0x9e3779b1)) | 0);
        G = sb.g;
        if (!takeMove(sb.g, sb.p, m, () => 0)) { ok = false; break; }
        playHand(sb.g, sb.p);
        while (sb.p.discovers.length) chooseDiscover(sb.g, sb.p, 0);
        t += valueOf(sb.g, sb.p, false);
      }
      if (ok && tr) tr.push(`${m.kind} ${m.kind === 'buy' ? p.shop.find((u) => u.uid === m.uid)?.cardId : m.kind === 'sell' ? p.board.find((u) => u.uid === m.uid)?.cardId : ''} ${(t / k).toFixed(3)}`);
      if (usual && (m.kind === usual.kind && m.uid === usual.uid || t / k >= usualV - knob(p, 'vEdge') - (m.kind === 'sell' ? knob(p, 'vEdgeSell') : 0))) continue;
      if (ok && t / k < bestV) { bestV = t / k; best = m; }
    }
  } finally { PLANNING = false; G = g; setFxPhase(phase); }
  if (tr) valueTrace!(tr.join('\n   ') + `\n   => ${best?.kind ?? 'usual'}`);
  valueStats.asked++; valueStats.moves[best?.kind ?? 'usual'] = (valueStats.moves[best?.kind ?? 'usual'] ?? 0) + 1;
  return best;
}

export function aiTakeTurn(g: GameState, p: Player) {
  G = g;
  useData(p);
  while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
  for (let guard = 0; guard < 6 && p.trinketOffer; guard++) {
    // (one after another when two were won at once; a free one can take any of them)
    const affordable = p.trinketFree ? [...p.trinketOffer] : p.trinketOffer.filter((t) => trinketDef(t).cost <= p.gold);
    const best = on(p, 'trinkets')
      ? affordable.filter((t) => trinketGain(p, t) > 0).sort((a, b) => trinketGain(p, b) - trinketGain(p, a))[0]
      : affordable.sort((a, b) => trinketDef(b).cost - trinketDef(a).cost)[0];
    if (trinketNotes && knob(p, 'trinkRand')) {
      const took = [...affordable, null][Math.floor(rand(g) * (affordable.length + 1))];
      trinketNotes.push({ id: p.id, round: g.round, offer: [...affordable], took, tribes: Object.fromEntries(ALL_TRIBES.map((t) => [t, p.board.filter((u) => isTribe(u, t)).length])),
        dr: p.board.filter((u) => EFFECTS[u.cardId]?.deathrattle).length, arr: [...p.board, ...p.hand].filter((u) => EFFECTS[u.cardId]?.battlecry).length });
      pickTrinket(g, p, took);
      continue;
    }
    pickTrinket(g, p, best ?? null);
  }
  const blunder = rand(g) < (prof(p).blunder ?? 0);
  // Treasure sells for 5 after a lost battle
  if (on(p, 'smartsell') && p.lostLast) {
    for (let i = p.board.length - 1; i >= 0; i--) if (p.board[i].cardId === 'treasure' && !p.board[i].mem.locked) sell(g, p, i);
  }
  // powers that make Gold go before anything else, so the Gold gets spent this turn
  for (const h of powersOf(p)) if (GOLD_POWERS.includes(h.id) && canUseHeroPower(g, p, h.id)) useHeroPower(g, p, undefined, h.id);
  const planned = () => {
    for (let k = 0; k < 20; k++) {
      playHand(g, p);
      // (it looks 2 turns ahead, too short to see what an early Tier 2 is worth: the usual leveling decides on turn 2)
      if (g.round <= knob(p, 'planCurve') && wantsLevel(g, p)) upgrade(g, p);
      const st = planStep(g, p);
      if (!st || !takeStep(g, p, st)) return;
      while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
    }
  };
  if (PLAN_ON && !PLANNING && !blunder && knob(p, 'planN')) planned();
  // (with the turn judge, leveling is one of the moves it weighs)
  const byValue = !!knob(p, 'vOn') && valueReady() && !PLANNING && !blunder && g.round >= knob(p, 'vFrom');
  let level = (!byValue || !!knob(p, 'vHyb')) && wantsLevel(g, p);
  if (choiceNotes && canUpgrade(p) && p.tier < maxTierOf(p) && p.gold >= p.upgradeCost && (p.board.length || g.round > 1)) level = noteChoice(g, p, 'level', level);
  // (games for the turn judge: sometimes the level it wants is put off, so the judge sees both)
  if (level && !PLANNING && knob(p, 'vRand') && rand(g) < 2 * knob(p, 'vRand')) level = false;
  if (level && !(blunder && rand(g) < 0.5)) upgrade(g, p);
  // Hero Powers that pay off over time go first, as long as a buy is still affordable afterwards
  if (on(p, 'powerFirst') && !blunder) {
    for (const h of powersOf(p)) {
      if (h.passive || h.target || h.targetShop || h.id === 'locas_clare' || !canUseHeroPower(g, p, h.id)) continue;
      if (p.gold - powerCost(g, p, h) < CONFIG.buyCost && g.round > 2) continue;
      useHeroPower(g, p, undefined, h.id);
      while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
    }
  }

  let hunts = 0, explored = false;
  for (let guard = 0; guard < (byValue ? 45 : 30); guard++) {
    chooseFavorite(g, p);
    if (on(p, 'plans')) updatePlan(p);
    playHand(g, p);
    if (guard && PLAN_ON && !PLANNING && !blunder && knob(p, 'planN')) planned();
    const opening = g.round <= 1 || (!p.board.length && !p.hand.some((u) => !isSpell(u)));
    noteValue(g, p, false, explored);
    explored = false;
    if (!opening && !PLANNING && knob(p, 'vRand') && rand(g) < knob(p, 'vRand')) {
      const m = randomMove(g, p);
      if (m?.kind === 'stop') break;
      if (m && takeMove(g, p, m, (d) => aiChooseDiscover(g, p, d))) { explored = true; continue; }
    }
    if (byValue && !opening) {
      const m = valueStep(g, p);
      if (m) {
        if (m.kind === 'stop' || !takeMove(g, p, m, (d) => aiChooseDiscover(g, p, d))) break;
        continue;
      }
    }
    // beginners sometimes just stop shopping; the very weakest sometimes don't shop at all that turn
    if (guard > 0 && rand(g) < knob(p, 'lazy')) break;
    // (never on turn 1, or with no army at all: everyone buys a unit to start with)
    const starting = g.round <= 1 || (!p.board.length && !p.hand.some((u) => !isSpell(u)));
    if (guard === 0 && !starting && rand(g) < knob(p, 'idle')) break;
    if (buyNotes && !PLANNING && rand(g) < knob(p, 'buyRand') && (p.board.length < CONFIG.boardSize || knob(p, 'buyRandFull')) && p.hand.length < handLimit(p)) {
      const can = p.shop.filter((u) => p.gold >= buyCost(p, u.cardId) && !(isSpell(u) && starting));
      if (can.length > 1) {
        const u = can[Math.floor(rand(g) * can.length)], note = { id: p.id, round: g.round, tier: p.tier, n: p.board.length, tribe: mainTribe(p) ?? '', offer: can.map((x) => x.cardId), took: u.cardId } as BuyNote;
        if (buyFeatsOn) {
          const own = [...p.board, ...p.hand.filter((x) => !isSpell(x))], fld = fieldOf(g, p);
          const army = (extra?: Unit) => {
            const a = [...own, ...(extra ? [extra] : [])];
            while (a.length > CONFIG.boardSize) a.splice(a.indexOf(a.reduce((w, x) => (boardScore(p, x) < boardScore(p, w) ? x : w))), 1);
            return judge(a, g.round + 1, p.tier, p.health, fld);
          };
          const w = p.board.length >= CONFIG.boardSize ? worstBoardIndex(p) : -1, ws = w >= 0 ? boardScore(p, p.board[w]) : 0, j0 = army();
          note.feats = [u, ...can.filter((x) => x !== u)].map((x) => buyFeats(g, p, x, army, j0, ws)); // (the one taken first)
        }
        if (buy(g, p, p.shop.indexOf(u)).ok) { buyNotes.push(note); continue; }
      }
    }
    if (p.shop.some((u) => p.gold >= buyCost(p, u.cardId))) {
      let bi = -1;
      let bs = -Infinity;
      const scored = p.shop.map((u, i) => {
        const raw = p.gold < buyCost(p, u.cardId) ? -Infinity : blunder ? rand(g) * 100 : shopScore(g, p, u);
        return { i, s: raw, raw };
      }).filter((x) => x.s > -Infinity)
        // the 'spells' habit weighs Spells against units (below); without it, a Spell only when no unit can be
        // bought, and then only sometimes
        .filter((x, _, all) => !isSpell(p.shop[x.i]) || (on(p, 'spells') && !starting) || (!all.some((y) => !isSpell(p.shop[y.i])) && !starting && rand(g) < 0.35))
        .sort((a, b) => b.s - a.s);
      // the army judge (judge.ts): how much better a place the army with this unit is predicted to finish
      if (knob(p, 'judgeK') && judgeReady() && !blunder) {
        const own = [...p.board, ...p.hand.filter((u) => !isSpell(u))];
        const worth = new Map(own.length >= CONFIG.boardSize ? own.map((u) => [u, boardScore(p, u)]) : []);
        const army = (extra?: Unit) => {
          const a = [...own, ...(extra ? [extra] : [])];
          if (extra && a.length > CONFIG.boardSize) worth.set(extra, boardScore(p, extra));
          while (a.length > CONFIG.boardSize) a.splice(a.indexOf(a.reduce((w, u) => (worth.get(u)! < worth.get(w)! ? u : w))), 1);
          return judge(a, g.round + 1, p.tier, p.health, fld);
        };
        const fld = fieldOf(g, p);
        const j0 = army();
        for (const c of scored) {
          if (isSpell(p.shop[c.i])) continue;
          const d = knob(p, 'judgeK') * (j0 - army(p.shop[c.i]));
          c.s += d; c.raw += d;
        }
        scored.sort((a, b) => b.s - a.s);
      }
      // Expert: test the best few in simulated battles (bought units join the army's right end, or replace the weakest)
      if (on(p, 'simbuy') && !blunder && scored.length > 1 && p.board.length >= 3) {
        const opps = field(g, p);
        if (opps.length) {
          const full = p.board.length >= CONFIG.boardSize;
          const worst = full ? worstBoardIndex(p) : -1;
          for (const c of scored.slice(0, knob(p, 'simBuyTop'))) {
            if (isSpell(p.shop[c.i])) continue;
            const army = p.board.filter((_, j) => j !== worst);
            army.push(p.shop[c.i]);
            c.s += knob(p, 'simBuyK') * simScore(g, p, army, opps, 2);
          }
          scored.sort((a, b) => b.s - a.s);
        }
      }
      // lookahead: the best few are played out over the next turns (engines that grow the army get their due)
      if (on(p, 'engine') && !blunder && scored.length) {
        for (const c of scored.slice(0, knob(p, 'engTop'))) {
          if (isSpell(p.shop[c.i])) continue;
          const e = engineValue(g, p, p.shop[c.i]);
          c.s += e;
          c.raw += e;
        }
        scored.sort((a, b) => b.s - a.s);
      }
      const full = p.board.length >= CONFIG.boardSize;
      const worst = worstBoardIndex(p);
      const worstScore = worst >= 0 ? boardScore(p, p.board[worst]) : -Infinity;
      if (on(p, 'spells')) {
        // Spells compete with units on what they add: a unit adds itself to an army with room, or what it beats the
        // weakest unit by when the army is full (a unit still waiting in hand will take that room first)
        const room = CONFIG.boardSize - p.board.length - p.hand.filter((u) => !isSpell(u)).length;
        const gain = (c: { i: number; s: number }) => isSpell(p.shop[c.i]) ? c.s * knob(p, 'spellK')
          : room > 0 ? c.s : c.s - worstScore - 4 - knob(p, 'keep');
        const units = scored.filter((c) => !isSpell(p.shop[c.i]));
        const spells = scored.filter((c) => isSpell(p.shop[c.i]) && c.s > knob(p, 'spellMin'));
        const bu = units[0], bsp = spells[0];
        const pickSpell = bsp && (!bu || gain(bsp) > gain(bu));
        scored.splice(0, scored.length, ...(pickSpell ? [bsp] : bu ? [bu] : []));
      }
      if (scored.length) { bi = scored[0].i; bs = scored[0].raw; }
      // picky: with gold to spare, skip a shop unit that's clearly worse than the army's average and reroll instead
      let picky = false;
      if (on(p, 'reroll') && !blunder && bi >= 0 && p.board.length >= 4 && p.gold >= CONFIG.buyCost + CONFIG.rerollCost * knob(p, 'rerollGold')) {
        const avg = p.board.reduce((t, u) => t + unitScore(p, u, 'board'), 0) / p.board.length;
        picky = bs < avg * knob(p, 'rerollBar') + knob(p, 'rerollAdd');
        // (measured by coin tosses, tests/choices.test.ts: with a full army what matters is how much it beats the weakest unit by)
        if (full && knob(p, 'rrFull')) picky = bs < worstScore + knob(p, 'rrFull');
        else if (!full && knob(p, 'rrOpen')) picky = bs < avg + knob(p, 'rrOpen');
      }
      // a committed plan hunts its missing pieces: no piece or fuel in the Tavern and gold to spare, look again
      if (on(p, 'plans') && !blunder && p.plan && bi >= 0 && hunts < knob(p, 'planHunt') && missingPieces(p).length
        && p.gold >= CONFIG.buyCost + CONFIG.rerollCost && !p.shop.some((u) => planBonus(p, u) > 0)) {
        picky = true;
        hunts++;
      }
      // (coin toss: this buy, or look again first)
      if (choiceNotes && bi >= 0 && !isSpell(p.shop[bi]) && p.board.length >= 2 && canReroll(p) && !p.freeRerolls && p.gold >= CONFIG.buyCost + CONFIG.rerollCost) {
        const avg = p.board.reduce((t, u) => t + unitScore(p, u, 'board'), 0) / p.board.length;
        picky = noteChoice(g, p, 'reroll', picky, bs, avg, full ? worstScore : 0);
      }
      const spell = bi >= 0 && isSpell(p.shop[bi]);
      if (bi >= 0 && (!picky || starting || (spell && on(p, 'spells'))) && (spell ? bs > 0 : !full || bs > worstScore + 4 + knob(p, 'keep') || starting) && p.hand.length < handLimit(p)) {
        buy(g, p, bi);
        if (ONE_STEP) return;
        continue;
      }
    }
    // a Gold or so short of a unit that beats the weakest one: sell that one first, instead of after
    if (knob(p, 'sellBuy') && !blunder && g.round > 1 && p.board.length >= CONFIG.boardSize && p.gold < CONFIG.buyCost && p.hand.length < handLimit(p)) {
      const w = worstBoardIndex(p);
      const pay = w >= 0 ? p.gold + sellValue(p.board[w], p) : 0;
      const c = w < 0 ? undefined : p.shop.filter((u) => !isSpell(u) && buyCost(p, u.cardId) <= pay && buyCost(p, u.cardId) > p.gold)
        .map((u) => ({ u, s: shopScore(g, p, u) })).sort((a, b) => b.s - a.s)[0];
      if (c && c.s > boardScore(p, p.board[w]) + knob(p, 'sellBuy')) {
        sell(g, p, w);
        while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
        const i = p.shop.indexOf(c.u);
        if (i >= 0 && buy(g, p, i).ok) { if (ONE_STEP) return; continue; }
      }
    }
    if (canReroll(p) && (p.freeRerolls || p.gold >= CONFIG.rerollCost + (p.gold >= 4 ? 0 : 99))) {
      reroll(g, p);
      if (ONE_STEP) return;
      continue;
    }
    break;
  }
  if (ONE_STEP) return;
  useHeroPowers(g, p);
  useActivations(g, p);
  // leftover gold that can't buy anything: look for a triple piece or a strong unit to freeze for next turn
  if (on(p, 'spend') && !blunder) {
    for (let guard = 0; guard < 5 && p.gold >= CONFIG.rerollCost && p.gold < CONFIG.buyCost && !p.shop.some((u) => worthFreezing(p, u)); guard++) {
      if (!reroll(g, p).ok) break;
    }
  }
  playHand(g, p);
  if (!blunder && !(on(p, 'arrange') && arrangeBySim(g, p))) arrange(p);
  if (on(p, 'plans')) carryLeft(p);
  // keep a shop worth coming back to
  if (wantsFreeze(p)) toggleFreeze(p);
  noteValue(g, p, true, true);
}

/** Activate units: use each one the bot can afford, on the unit it helps most (or not at all when it wouldn't help) */
function useActivations(g: GameState, p: Player) {
  for (const u of [...p.board]) {
    const a = activation(u.cardId);
    if (!a || activateBlocked(g, p, u)) continue;
    const room = p.hand.length < handLimit(p);
    const best = (us: Unit[]) => [...us].sort((x, y) => unitScore(p, y, 'board') - unitScore(p, x, 'board'))[0];
    const ts = activateTargets(p, u);
    let target: Unit | undefined;
    if (u.cardId === 'wishing_well') target = best(ts);
    else if (u.cardId === 'keeper') target = best(ts);
    else if (u.cardId === 'slinger') target = best(ts.filter((t) => EFFECTS[t.cardId]?.rallyShop));
    else if (u.cardId === 'platinum' && ((p.shopDiscount ?? 0) >= (u.golden ? 2 : 1) || p.gold < 5)) continue; // (doesn't stack, and pays off from the second buy)
    else if (u.cardId === 'quina') { /* no target, nothing to the hand */ }
    else if (u.cardId === 'stat_hacker') target = best(ts.filter((t) => t.atk + t.hp < 80 * (u.golden ? 2 : 1))); // (only where it's a gain)
    else if (!room) continue; // Bunnker, Conjurer: the card goes to your hand
    else if (u.cardId === 'bunnker' && p.hand.filter((x) => isSpell(x)).length >= 2) continue; // Spells it isn't casting pile up
    if (a.target && !target) continue;
    const i = p.board.indexOf(u);
    if (i >= 0) activate(g, p, i, target?.uid);
    while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
  }
}

function useHeroPowers(g: GameState, p: Player) {
  for (const h of powersOf(p)) {
    if (h.passive || !canUseHeroPower(g, p, h.id)) continue;
    if (on(p, 'hero')) {
      // Locas: only when it's a real steal
      if (h.id === 'locas_clare' && (p.shop.length * CONFIG.buyCost < powerCost(g, p, h) + 3 || handLimit(p) - p.hand.length < p.shop.length)) continue;
    } else if (h.id === 'locas_clare' && (p.shop.length < 3 || handLimit(p) - p.hand.length < 2)) continue;
    const weakest = [...p.board].filter((u) => !u.mem.locked).sort((a, b) => unitScore(p, a, 'board') - unitScore(p, b, 'board'))[0];
    // Doom Bauble: load the hardest-hitting unit in the Tavern
    const shopPick = !h.targetShop ? undefined
      // Into the Pot (free, after shopping): cook what's left, preferring the army's own tribe (the Discover draws from it)
      : h.id === 'marn_torf' ? [...p.shop].sort((a, b) => (tribeOf(b) === mainTribe(p) ? 1 : 0) - (tribeOf(a) === mainTribe(p) ? 1 : 0))[0]
      : [...p.shop].sort((a, b) => effStats(p, b, 'shop').atk - effStats(p, a, 'shop').atk)[0];
    const target = h.targetShop ? shopPick : h.target ? weakest : undefined;
    if (!(h.target || h.targetShop) || target) useHeroPower(g, p, target, h.id);
    while (p.discovers.length) chooseDiscover(g, p, aiChooseDiscover(g, p, p.discovers[0]));
  }
}

export function aiChooseDiscover(g: GameState, p: Player, d: Discover): number {
  const usual = usualDiscover(g, p, d);
  // vDisc: the turn judge tries each choice on a copy, and overrules the usual one on a clear difference (vEdgeDisc)
  if (!knob(p, 'vDisc') || !valueReady() || !valueKnows(d.options[usual]) || PLANNING || p.human || d.powers || d.options.length < 2 || g.round < knob(p, 'vFrom')) return usual;
  PLANNING = true;
  const phase = getFxPhase();
  try {
    const vals = d.options.map((_, i) => {
      const sb = sandbox(g, p, (g.rng ^ 0x5bd1e995) | 0);
      G = sb.g;
      // (a bot's Discover is settled the moment it comes up, in the middle of whatever brought it: the copy takes it from there)
      if (sb.p.discovers[0]?.options.join() !== d.options.join()) sb.p.discovers.unshift(d);
      chooseDiscover(sb.g, sb.p, i);
      playHand(sb.g, sb.p);
      while (sb.p.discovers.length) chooseDiscover(sb.g, sb.p, 0);
      return valueOf(sb.g, sb.p, false);
    });
    const best = vals.reduce((b, v, i) => (v < vals[b] ? i : b), 0);
    const pick = vals[best] < vals[usual] - knob(p, 'vEdgeDisc') ? best : usual;
    valueStats.moves[pick === usual ? 'discover usual' : 'discover'] = (valueStats.moves[pick === usual ? 'discover usual' : 'discover'] ?? 0) + 1;
    return pick;
  } finally { PLANNING = false; G = g; setFxPhase(phase); }
}
function usualDiscover(g: GameState, p: Player, d: Discover): number {
  G = g;
  useData(p);
  if (d.powers) {
    if (!on(p, 'hero')) return 0;
    const r = (id: string) => {
      if (knob(p, 'learnPower')) return LEARNED.powers?.[id] ?? 0;
      const i = POWER_RANK.indexOf(id); return i < 0 ? 99 : i;
    };
    return d.options.reduce((b, id, i) => (r(id) < r(d.options[b]) ? i : b), 0);
  }
  let best = 0;
  let bs = -Infinity;
  d.options.forEach((id, i) => {
    const dd = def(id);
    let s: number;
    if (on(p, 'discover')) {
      // judge it like a shop unit, including triples
      const u = d.units?.[i] ?? { uid: -1, cardId: id, golden: !!d.golden, atk: dd.atk * (d.golden ? 2 : 1), hp: dd.hp * (d.golden ? 2 : 1), kw: [...dd.keywords], mem: {} };
      s = shopScore(g, p, u);
    } else s = dd.tier * 10 + dd.atk * 0.3 + dd.hp * 0.3 + (p.favoriteTribe === dd.tribe ? 15 : 0);
    if (s > bs) { bs = s; best = i; }
  });
  return p.discovers[0] === d ? planDiscover(g, p, best) : best;
}

// ---------------- lookahead: what a card does for the army over the next turns ----------------
/**
 * Battle values and stats only see the army as it is now. Good players build engines: units whose abilities keep
 * growing the army turn after turn (and combos that multiply each other), whatever their printed stats. To see that,
 * the bot plays the next turns out in a private copy of the game, with and without a card, and measures the stats
 * the army GENERATES (beyond the printed stats of the cards in it): shop effects, End of Turn, battles (permanent
 * gains), and the next turn's shopping with a simple, synergy-minded policy.
 */
interface Ledger { base: Map<number, number> }

/** a private copy of the game for one player: their own state deep-copied, everything else shared but untouched */
function sandbox(g: GameState, p: Player, seed: number): { g: GameState; p: Player } {
  const pc = structuredClone({ ...p, log: [], history: [], lastOpponentBoard: [], lastFightBoard: [], ghost: undefined, fx: [] }) as Player;
  pc.human = false;
  pc.bot = { ...prof(p), f: { ...prof(p).f, engine: false, simbuy: false, arrange: false } };
  const players = g.players.map((q) => (q === p ? pc : q));
  const gc = { ...g, pool: { ...g.pool }, players, rng: seed, simulateAll: true, lastCombats: [] } as GameState;
  return { g: gc, p: pc };
}

/** a unit's stats, minus what wears off next turn (Pink Gem and the like) */
const statsOf = (p: Player, u: Unit, zone: 'board' | 'hand') => { const s = effStats(p, u, zone); return s.atk + s.hp - (u.mem.tmpAtk ?? 0) - (u.mem.tmpHp ?? 0); };
const printed = (u: Unit) => (def(u.cardId).atk + def(u.cardId).hp) * (u.golden ? 2 : 1);

function openLedger(p: Player): Ledger {
  const base = new Map<number, number>();
  for (const u of p.board) base.set(u.uid, statsOf(p, u, 'board'));
  for (const u of p.hand) base.set(u.uid, statsOf(p, u, 'hand'));
  return { base };
}
/** stats generated since the ledger opened: units still with you count what they've grown (new units: beyond their printed stats) */
function generated(p: Player, L: Ledger): number {
  let t = 0;
  for (const u of p.board) t += statsOf(p, u, 'board') - (L.base.get(u.uid) ?? printed(u));
  return t;
}

/** the tribe this army is built around (most units), for the sandbox's shopping */
function mainTribe(p: Player): Tribe | undefined {
  const n = new Map<Tribe, number>();
  for (const u of p.board) { const t = tribeOf(u); if (t !== 'neutral') n.set(t, (n.get(t) ?? 0) + 1); }
  let best: Tribe | undefined; let k = 0;
  for (const [t, c] of n) if (c > k) { best = t; k = c; }
  return p.favoriteTribe ?? best;
}

/** sandbox shopping: buy what fits the army (its tribe, triples, higher tiers), play it, swap out the smallest unit when full */
function sandboxShop(g: GameState, p: Player, keep: Set<number>) {
  const tribe = mainTribe(p);
  for (let k = 0; k < 4; k++) {
    if (!p.shop.length || p.gold < CONFIG.buyCost) break;
    const want = (u: Unit) => def(u.cardId).tier * 3 + (tribe && isTribe(u, tribe) ? 8 : 0)
      + ([...p.board, ...p.hand].some((x) => x.cardId === u.cardId && !x.golden) ? 6 : 0) + (u.atk + u.hp) * 0.05;
    const i = p.shop.reduce((b, u, j) => (want(u) > want(p.shop[b]) ? j : b), 0);
    if (p.gold < buyCost(p, p.shop[i].cardId) || !buy(g, p, i).ok) break;
    while (p.discovers.length) chooseDiscover(g, p, 0);
    for (let h = p.hand.length - 1; h >= 0; h--) {
      if (handLocked(p, p.hand[h])) continue;
      if (p.board.length >= CONFIG.boardSize) {
        let w = -1; let ws = Infinity;
        p.board.forEach((u, j) => { if (keep.has(u.uid) || u.mem.locked) return; const s = statsOf(p, u, 'board'); if (s < ws) { ws = s; w = j; } });
        if (w < 0) break;
        sell(g, p, w);
        while (p.discovers.length) chooseDiscover(g, p, 0);
      }
      const hu = p.hand[h];
      if (!hu) continue;
      play(g, p, h, p.board.length, EFFECTS[hu.cardId]?.target ? bestTarget(g, p, hu) : undefined);
      while (p.discovers.length) chooseDiscover(g, p, 0);
    }
  }
}

/** a battle in the sandbox against an army the bot has seen; permanent results (Remember, Deathrattle growth...) stay */
function sandboxBattle(g: GameState, p: Player, opp: { owner: Player; board: Unit[]; tier: number } | undefined) {
  if (!opp) return;
  const c = new Combat(g, { p, board: p.board, tier: p.tier, persistent: true }, { p: opp.owner, board: opp.board, tier: opp.tier, persistent: false });
  c.practice = true;
  c.run();
  for (const fn of c.sides[0].afterFns) fn();
}

/**
 * Stats the army generates over this turn's end and the next turn, with `add` (bought now, played first) and/or
 * without `remove`. Returns [generated by the end of this turn, generated over the next turn].
 */
function playOut(g: GameState, p: Player, seed: number, add?: Unit, remove?: number, standIn = false): [number, number] {
  const phase = getFxPhase();
  const pool = { ...g.pool };
  const sb = sandbox(g, p, seed);
  const sg = sb.g; const sp = sb.p;
  const keep = new Set<number>();
  try {
    if (remove !== undefined) {
      const i = sp.board.findIndex((u) => u.uid === remove);
      if (i >= 0) {
        if (standIn) { const pl = plainCopy(sp.board[i], sp); sp.board[i] = pl; keep.add(pl.uid); } else sp.board.splice(i, 1);
      }
    }
    const L = openLedger(sp);
    if (add) {
      // the card is in the copy's shop or hand already: take it from there
      sp.shop = sp.shop.filter((x) => x.uid !== add.uid);
      sp.hand = sp.hand.filter((x) => x.uid !== add.uid);
      const u = structuredClone(add);
      keep.add(u.uid);
      L.base.set(u.uid, u.atk + u.hp); // what it grows from here counts (a plain stand-in grows nothing)
      if (sp.board.length >= CONFIG.boardSize) {
        let w = -1; let ws = Infinity;
        sp.board.forEach((b, j) => { const s = statsOf(sp, b, 'board'); if (s < ws) { ws = s; w = j; } });
        if (w >= 0) sp.board.splice(w, 1);
      }
      sp.hand.push(u);
      const pr = play(sg, sp, sp.hand.length - 1, sp.board.length, EFFECTS[u.cardId]?.target ? bestTarget(sg, sp, u) : undefined);
      if ((globalThis as { ENGINE_DEBUG?: boolean }).ENGINE_DEBUG) console.log('play', u.cardId, pr, sp.discovers.length, sp.board.length, sp.hand.length);
      while (sp.discovers.length) chooseDiscover(sg, sp, 0);
    }
    const opps = field(g, p);
    // the same luck in every play-out (with or without the card) at every step, so the difference is the card's doing
    const luck = (k: number) => { sg.rng = (seed + k * 0x51ed27) | 0; };
    luck(1); endTurnEffects(sg, sp);
    luck(2); sandboxBattle(sg, sp, opps[0]);
    const g1 = generated(sp, L);
    luck(3); startTurn(sg, sp);
    luck(4); sandboxShop(sg, sp, keep);
    luck(5); endTurnEffects(sg, sp);
    luck(6); sandboxBattle(sg, sp, opps[1] ?? opps[0]);
    return [g1, generated(sp, L) - g1];
  } catch (e) {
    if ((globalThis as { ENGINE_DEBUG?: boolean }).ENGINE_DEBUG) console.log('playOut failed', e);
    return [0, 0];
  } finally {
    for (const id of Object.keys(g.pool)) g.pool[id] = pool[id];
    setFxPhase(phase);
  }
}

/**
 * A stand-in with the same stats and keywords but no ability and no tribe: comparing a card with its stand-in leaves
 * the army the same size and shape (so the rest of the play-out goes the same way) and measures just the ability.
 */
function plainCopy(u: Unit, p?: Player): Unit {
  const st = p ? effStats(p, u, 'board') : { atk: u.atk, hp: u.hp, kw: u.kw };
  return { uid: u.uid, cardId: 'plain', golden: false, atk: st.atk, hp: st.hp, kw: [...st.kw], mem: {} };
}

/** engine value (in unit-score points) of buying `u` now, compared with a plain unit of the same stats */
function engineValue(g: GameState, p: Player, u: Unit): number {
  const seeds = knob(p, 'engSeeds');
  const left = Math.max(1, Math.min(knob(p, 'engTurns'), 15 - g.round));
  let d = 0;
  for (let k = 0; k < seeds; k++) {
    const seed = (g.rng ^ (k * 0x9e3779b1)) | 0;
    const [a1, a2] = playOut(g, p, seed, u);
    const [b1, b2] = playOut(g, p, seed, plainCopy(u));
    if ((globalThis as { ENGINE_DEBUG?: boolean }).ENGINE_DEBUG) console.log('eng', u.cardId, a1, a2, b1, b2, left);
    d += (a1 - b1) + (a2 - b2) * left;
  }
  return knob(p, 'engK') * 0.8 * (d / seeds);
}

/** the army's own play-out (no change), cached per board state */
const baseCache = new Map<string, [number, number]>();
function baseOut(g: GameState, p: Player, seed: number): [number, number] {
  const key = `${p.id}:${g.round}:${seed}:${p.board.map((u) => `${u.uid}.${u.atk}.${u.hp}`).join(',')}`;
  let v = baseCache.get(key);
  if (!v) {
    if (baseCache.size > 500) baseCache.clear();
    v = playOut(g, p, seed);
    baseCache.set(key, v);
  }
  return v;
}

/** engine value of a unit already in the army: what the army would lose without it */
function keepValue(g: GameState, p: Player, u: Unit): number {
  const seeds = knob(p, 'engSeeds');
  const left = Math.max(1, Math.min(knob(p, 'engTurns'), 15 - g.round));
  let d = 0;
  for (let k = 0; k < seeds; k++) {
    const seed = (g.rng ^ (k * 0x9e3779b1)) | 0;
    const [a1, a2] = baseOut(g, p, seed);
    const [b1, b2] = playOut(g, p, seed, undefined, u.uid, true);
    d += (a1 - b1) + (a2 - b2) * left;
  }
  return knob(p, 'engK') * 0.8 * (d / seeds);
}

/** for tests and tools: a card's lookahead value for this player right now */
export function engineValueForTest(g: GameState, p: Player, u: Unit): number { G = g; return engineValue(g, p, u); }

// ---------------- plans: combos worth building ----------------
/**
 * Combos that can snowball. A bot doesn't plan from the start: once it holds 2 different pieces of one (planCommit),
 * it commits. From then on the plan's pieces are worth a lot more (to buy and to keep), its fuel a bit more, and
 * when the plan has a carry, the bot puts it left-most and spends its buff Gems on it.
 */
interface Plan {
  id: string;
  pieces: string[];
  /** cards (or any card passing the test) that feed the plan */
  fuel?: (id: string) => boolean;
  /** units the plan's buffs should be piled on (left-most), best first */
  carry?: string[];
}
const has = (id: string, hook: keyof (typeof EFFECTS)[string]) => !!EFFECTS[id]?.[hook];
export const PLANS: Plan[] = [
  // found by pop-off mining (tests/mine.test.ts): cards and pairs over-represented in armies that reached triple digits
  { id: 'deathrattles', pieces: ['warmech', 'tom_judith', 'necromancer', 'scientist', 'lich', 'invisible_hand', 'owl_summoner', 'may_danaris'], fuel: (id) => has(id, 'deathrattle') },
  { id: 'bill_milton', pieces: ['bill_milton', 'sarinee', 'investor'] },
  { id: 'battlecries', pieces: ['chaos', 'life'], fuel: (id) => has(id, 'battlecry') || id === 'sarinee' || id === 'organizer' },
  { id: 'potato_gems', pieces: ['broken_land', 'organizer', 'peebnup_bubber', 'helliga'], fuel: (id) => id === 'ancient_name_brambor' || id === 'sarinee' },
];
/** Gems that buff one unit (worth piling on a carry) */
const BUFF_GEMS = ['tourmaline', 'purple_gem', 'pink_gem', 'green_gem'];

const planOf = (p: Player) => PLANS.find((x) => x.id === p.plan);

/** commit once 2 different pieces of a plan are in the army or hand (the one with the most pieces wins) */
function updatePlan(p: Player) {
  if (p.plan) return;
  const owned = new Set([...p.board, ...p.hand].map((u) => u.cardId));
  let best: Plan | undefined;
  let n = 0;
  for (const pl of PLANS) {
    const k = pl.pieces.filter((id) => owned.has(id)).length;
    if (k > n) { n = k; best = pl; }
  }
  if (best && n >= knob(p, 'planCommit')) p.plan = best.id;
}

function planBonus(p: Player, u: Unit): number {
  const pl = planOf(p);
  if (!pl) return 0;
  if (pl.pieces.includes(u.cardId)) return knob(p, 'planPiece') + knob(p, 'planTier') * def(u.cardId).tier;
  if (pl.fuel?.(u.cardId)) return knob(p, 'planFuel');
  return 0;
}

function carryOf(p: Player): Unit | undefined {
  const pl = planOf(p);
  if (!pl?.carry) return undefined;
  for (const id of pl.carry) {
    const u = p.board.find((b) => b.cardId === id);
    if (u) return u;
  }
  return undefined;
}

function carryLeft(p: Player) {
  const c = carryOf(p);
  if (!c || p.board.some((u) => u.mem.locked)) return;
  const i = p.board.indexOf(c);
  if (i > 0) move(p, i, 0);
}

/** the plan's pieces not yet in the army or hand that the Tavern can offer at this tier */
function missingPieces(p: Player): string[] {
  const pl = planOf(p);
  if (!pl) return [];
  const owned = new Set([...p.board, ...p.hand].map((u) => u.cardId));
  return pl.pieces.filter((id) => !owned.has(id) && def(id).tier <= p.tier);
}

/**
 * What a trinket is worth: places gained (average finish) against skipping the offer, measured by giving it to one
 * Expert bot in many games (tests/zz_trink probe, Nov 2026). Faction trinkets are worth more with an army of that faction.
 */
const TRINKET_GAIN: Record<string, number> = {
  gem_time: 1.5, healing_draught: 1.07, lucky_coin: 0.76, old_map: 0.66, rattler: 0.54, iron_bracer: 0.26, bronze_compass: 0.15,
  summit_key: 0.13, double_thing: 0.13, war_drum: 0.1, grab_bag: 0.3, whetstone: -0.06, incense: -0.14, spare_parts: -0.26,
  another_chance: 0.66, summit_vault: 0.32, hourglass_of_plenty: 0.28, aegis_charm: 0.22, bannerlords_standard: 0.2, gravebell: 0.14,
  golden_lantern: 0.13, dont_even_know: 0.11, phoenix_feather: 0.11, crown_of_echoes: 0.06, warlords_horn: 0.03, new_power: -0.03,
};
const TRINKET_TRIBE: Record<string, Tribe> = { bronze_compass: 'neverending', incense: 'neverending', whetstone: 'brambor', blood_heart: 'monsters',
  dragon_tear: 'dragons', monster_magic: 'monsters', monster_kibble: 'monsters', eggstravaganza: 'dragons', creature_of_egg: 'dragons',
  sack_of_potatoes: 'brambor', gold_compass: 'azure', strike_from_the_dark: 'cloister' };
function trinketGain(p: Player, id: string): number {
  // measured (tests/trinketworth.test.ts + tools/trinket_worth.py): places gained, and how much more with an army it suits
  const m = knob(p, 'trinkM') ? LEARNED.trinketGain?.[id] : undefined;
  if (m) {
    const avg = LEARNED.trinketArmy ?? {};
    const count = (k: string) => k === 'dr' ? p.board.filter((u) => EFFECTS[u.cardId]?.deathrattle).length
      : k === 'arr' ? [...p.board, ...p.hand].filter((u) => EFFECTS[u.cardId]?.battlecry).length : p.board.filter((u) => isTribe(u, k as Tribe)).length;
    return m[0] + tuned(p, `trinket:${id}`) / 100 + Object.entries(m[1]).reduce((t, [k, v]) => t + v * (count(k) - (avg[k] ?? 0)), 0);
  }
  let v = TRINKET_GAIN[id] ?? (knob(p, 'learnTrink') && LEARNED.trinkets?.[id] !== undefined ? -knob(p, 'learnTrink') * LEARNED.trinkets[id] : 0.1);
  const t = TRINKET_TRIBE[id];
  if (t) v += 0.15 * Math.max(0, p.board.filter((u) => isTribe(u, t)).length - 2);
  // Deathrattle / Arrive doublers with an army full of them
  if (id === 'gravebell') v += 0.08 * p.board.filter((u) => EFFECTS[u.cardId]?.deathrattle).length;
  if (id === 'crown_of_echoes') v += 0.06 * [...p.board, ...p.hand].filter((u) => EFFECTS[u.cardId]?.battlecry).length;
  return v;
}

/** Gem Siphon: the Gem stats on the units either side of this army slot */
function siphonGain(p: Player, i: number) {
  const names = new Set(GEMS.map((id) => def(id).name));
  return [p.board[i - 1], p.board[i + 1]].reduce((t, n) => t + (n?.ench ?? []).filter((e) => names.has(e.s)).reduce((a, e) => a + e.a + e.h, 0), 0);
}
