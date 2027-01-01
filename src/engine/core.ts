import cardData from '../data/cards.json';
import type { Body, CardDef, GameState, Keyword, Player, Tribe, Unit } from './types';

export const CONFIG = {
  players: 6,
  startHealth: 58,
  /** the Shop's top Tier; Tier 7 units exist but only come from special effects (the secret tier, like Battlegrounds') */
  maxTier: 6,
  boardSize: 7,
  handSize: 10,
  buyCost: 3,
  sellValue: 1,
  rerollCost: 1,
  /** cost to upgrade TO tier n (index n) */
  upgradeCost: [0, 0, 5, 7, 8, 11, 10], // to reach Tier 2-6, as in Battlegrounds (each drops 1 gold per turn until bought)
  shopSize: [0, 3, 4, 4, 4, 5, 6],
  copiesPerTier: [0, 11, 11, 10, 8, 7, 5, 4], // Battlegrounds' 15/15/13/11/9/7/5 cut by a quarter: 6 players share the pool, not 8 (Tier 7 is never in the Shop)
  /** 7 tribes exist; 3 are banned each match, so 4 are in play (plus Neutral) */
  tribesPerGame: 5,
  maxGold: 10,
  /** ceiling for maximum Gold including Investor / Horn of Horn bonuses (they used to grow without limit) */
  maxGoldCap: 20,
  heroChoices: 3,
};
/** how many cards this player's hand holds (Daily Challenge, Hand of 1: just one) */
export const handLimit = (p: Pick<Player, 'dailyRule'>) => (p.dailyRule === 'hand_1' ? 1 : CONFIG.handSize);


export const TRIBE_NAMES: Record<Tribe, string> = cardData.tribes as Record<Tribe, string>;
export const ALL_TRIBES: Tribe[] = ['neverending', 'azure', 'kindred', 'brambor', 'cloister', 'alcove', 'demons', 'dragons', 'monsters'];

/** tokens that come from hero powers rather than the card list */
const HERO_TOKENS: CardDef[] = [
  { id: 'pumpkin', name: 'Pumpkin', tribe: 'brambor', tier: 1, atk: 1, hp: 1, keywords: [], token: true,
    text: 'Whenever another friendly unit dies in combat, this gains its Deathrattle.',
    goldenText: 'Whenever another friendly unit dies in combat, this gains its Deathrattle.' },
  { id: 'egg_monster', name: 'Egg Monster', tribe: 'monsters', tier: 1, atk: 1, hp: 1, keywords: [], token: true,
    text: '', goldenText: '' }, // (Creature of Egg's: its stats are the Crystal Eggs' a Dragon had)
  { id: 'dragon', name: 'Hellcat', tribe: 'dragons', tier: 1, atk: 1, hp: 1, keywords: [], token: true, text: '', goldenText: '' },
];

export const CARDS: CardDef[] = [...(cardData.cards as CardDef[]), ...HERO_TOKENS];
const BY_ID = new Map(CARDS.map((c) => [c.id, c]));

/** Spells: in the Tavern (one slot each Refresh), never in the unit pool */
export const SPELLS: CardDef[] = CARDS.filter((c) => c.spell && !c.token); // (Alchemy, an Anomaly's: never in the Shop)
export function isSpell(b: { cardId: string } | string): boolean {
  return !!BY_ID.get(typeof b === 'string' ? b : b.cardId)?.spell;
}
/**
 * "Units in the Tavern have +X/+Y for the rest of the game" (Potato Gem: all units). Kept on the
 * player by tribe ('all' for every unit); new Tavern units get it as they appear, and the ones there now get it too.
 */
export function addShopBuff(p: Player, key: Tribe | 'all', atk: number, hp: number, src: string) {
  if (!Array.isArray(p.shopBuff)) p.shopBuff = [];
  const e = p.shopBuff.find((x) => x.key === key && x.src === src);
  if (e) { e.a += atk; e.h += hp; } else p.shopBuff.push({ key, src, a: atk, h: hp });
  for (const u of p.shop) if (!isSpell(u) && (key === 'all' || isTribe(u, key))) { u.atk += atk; u.hp += hp; addEnch(u, src, atk, hp); }
}
export function applyShopBuffs(p: Player, u: Unit) {
  if (!Array.isArray(p.shopBuff)) return;
  for (const e of p.shopBuff) if (e.key === 'all' || isTribe(u, e.key as Tribe)) { u.atk += e.a; u.hp += e.h; addEnch(u, e.src, e.a, e.h); }
}

/** the units in a player's hand (Spells left out): what "units in your hand" effects touch */
export function handUnits(p: Player): Unit[] {
  return p.hand.filter((u) => !isSpell(u));
}

export function def(id: string): CardDef {
  const d = BY_ID.get(id);
  if (!d) throw new Error('Unknown card ' + id);
  return d;
}

// ---------- RNG (mulberry32, state stored in the game so saves are deterministic) ----------
export function rand(g: GameState): number {
  let t = (g.rng = (g.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function randInt(g: GameState, n: number): number {
  return Math.floor(rand(g) * n);
}
export function pick<T>(g: GameState, arr: T[]): T | undefined {
  return arr.length ? arr[randInt(g, arr.length)] : undefined;
}
export function shuffle<T>(g: GameState, arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(g, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function sample<T>(g: GameState, arr: T[], n: number): T[] {
  return shuffle(g, arr).slice(0, n);
}

// ---------- keywords ----------
/** Mergeable: can Merge with an Alcove unit (dropped into the gap on its left, even with a full army) */
export const isMergeable = (cardId: string) => /\bMergeable\b/.test(def(cardId).text);
export function has(b: { kw: Keyword[] }, k: Keyword): boolean {
  return b.kw.includes(k);
}
/** the unit-memory flag that marks a keyword as "until your next turn" (from a Gem), per keyword */
export const TMP_KW: Partial<Record<Keyword, string>> = {
  divineShield: 'tmpShield', reborn: 'tmpReborn', windfury: 'tmpTwin', taunt: 'tmpTaunt', venomous: 'tmpVenom',
};
/** is this keyword of its one that wears off at your next turn? */
export const tempKw = (b: { mem?: Record<string, number | undefined> }, k: Keyword) => !!(TMP_KW[k] && b.mem?.[TMP_KW[k]!]);
export function addKw(b: { kw: Keyword[]; mem?: Record<string, number | undefined> }, k: Keyword) {
  if (!b.kw.includes(k)) b.kw.push(k);
  // a keyword given for good makes a temporary one (a Gem's "until next turn") permanent
  else if (b.mem && TMP_KW[k] && b.mem[TMP_KW[k]!]) delete b.mem[TMP_KW[k]!];
}
/** a keyword "until your next turn": only marked temporary when the unit didn't already have it (a second Gem, or one
 *  going off twice, mustn't make the first one's permanent); in a battle the unit is a copy, so it just has it */
export function addTempKw(b: { kw: Keyword[]; mem?: Record<string, number | undefined> }, k: Keyword, inCombat = false) {
  if (b.kw.includes(k)) return;
  b.kw.push(k);
  if (!inCombat && b.mem && TMP_KW[k]) b.mem[TMP_KW[k]!] = 1;
}
export function removeKw(b: { kw: Keyword[] }, k: Keyword) {
  const i = b.kw.indexOf(k);
  if (i >= 0) b.kw.splice(i, 1);
}

// ---------- units ----------
export function makeUnit(g: GameState, cardId: string, golden = false): Unit {
  const d = def(cardId);
  const m = golden ? 2 : 1;
  return { uid: g.nextUid++, cardId, golden, atk: d.atk * m, hp: d.hp * m, kw: [...d.keywords], mem: {} };
}

export function cloneUnit(u: Unit): Unit {
  return { ...u, kw: [...u.kw], mem: { ...u.mem }, ...(u.ench ? { ench: u.ench.map((e) => ({ ...e, ...(e.k ? { k: [...e.k] } : {}) })) } : {}) };
}

/** note where a unit's gain came from (merged per source) */
export function addEnch(u: Unit, s: string, a: number, h: number, k: string[] = []) {
  if (!a && !h && !k.length) return;
  const list = (u.ench ??= []);
  const e = list.find((x) => x.s === s);
  if (e) { e.a += a; e.h += h; if (k.length) e.k = [...new Set([...(e.k ?? []), ...k])]; }
  else list.push({ s, a, h, ...(k.length ? { k: [...k] } : {}) });
}
export function enchTotal(u: Unit): [number, number] {
  return (u.ench ?? []).reduce<[number, number]>((t, e) => [t[0] + e.a, t[1] + e.h], [0, 0]);
}

/** remember who gave a "your X units have +N" bonus (shown on the cards it applies to) */
export function noteHave(p: Player, key: string, src: string, a: number, h: number) {
  const m = ((p.haveSrc ??= {})[key] ??= {});
  const v = (m[src] ??= [0, 0]);
  v[0] += a; v[1] += h;
}

/** a unit's "have" bonuses, piece by piece, for the Enchantments panel */
export function ownerBonusParts(p: Player, b: Body): { s: string; a: number; h: number; everywhere: boolean }[] {
  const out: { s: string; a: number; h: number; everywhere: boolean }[] = [];
  const fromSources = (key: string, a: number, h: number, fallback: string) => {
    let ra = a, rh = h;
    for (const [s, [sa, sh]] of Object.entries(p.haveSrc?.[key] ?? {})) {
      const ta = Math.min(sa, ra), th = Math.min(sh, rh);
      if (ta || th) out.push({ s, a: ta, h: th, everywhere: true });
      ra -= ta; rh -= th;
    }
    if (ra > 0 || rh > 0) out.push({ s: fallback, a: Math.max(0, ra), h: Math.max(0, rh), everywhere: true });
  };
  const d = def(b.cardId);
  if (!d.spell) for (const t of ALL_TRIBES) {
    if (!(d.allTribes || d.tribe === t)) continue;
    fromSources(`tribe:${t}`, p.tribeAtk?.[t] ?? 0, p.tribeHp?.[t] ?? 0, `${TRIBE_NAMES[t]} bonuses`);
  }
  if (p.trinkets?.includes('bronze_compass') && isTribe(b, 'neverending')) out.push({ s: 'Purple Bracer', a: 12, h: 0, everywhere: true });
  if (isTribe(b, 'alcove') && p.alcoveAtkThisTier) fromSources('alcove', p.alcoveAtkThisTier, 0, 'Scientist');
  if ((b.cardId === 'left_twinbot' || b.cardId === 'right_twinbot') && p.twinBonus) fromSources('twin', p.twinBonus, 0, 'Twinbot');
  if (b.cardId === 'owl' && p.owlsSummoned) out.push({ s: `${p.owlsSummoned} Owl${p.owlsSummoned === 1 ? '' : 's'} summoned`, a: mult(b) * p.owlsSummoned, h: 2 * mult(b) * p.owlsSummoned, everywhere: false });
  if (b.cardId === 'beetle' && (p.beetleAtk || p.beetleHp)) out.push({ s: 'Beetle bonuses', a: p.beetleAtk ?? 0, h: p.beetleHp ?? 0, everywhere: true });
  if (b.cardId === 't_rex' && p.monstersSummoned) out.push({ s: `${p.monstersSummoned} Monster${p.monstersSummoned === 1 ? '' : 's'} summoned`, a: 4 * mult(b) * p.monstersSummoned, h: 3 * mult(b) * p.monstersSummoned, everywhere: false });
  if (b.cardId === 'warmech' && p.deathrattlesGame) out.push({ s: `${p.deathrattlesGame} Deathrattle${p.deathrattlesGame === 1 ? '' : 's'} triggered`, a: 2 * mult(b) * p.deathrattlesGame, h: 0, everywhere: false });
  return out;
}

export function mult(b: Body): number {
  return b.golden ? 2 : 1;
}

export function tribeOf(b: Body): Tribe {
  return def(b.cardId).tribe;
}

/** Is this unit of the tribe? (allTribes cards count as every tribe.) */
export function isTribe(b: Body | string, t: Tribe): boolean {
  const d = def(typeof b === 'string' ? b : b.cardId);
  if (d.spell && t !== 'neutral') return false; // (a Spell isn't a unit of any faction)
  // (a unit can be All Types by itself too: Orange Cab's Amp Cabinets, marked mem.allTypes. All Types isn't Neutral)
  const all = !!d.allTribes || (typeof b !== 'string' && !!(b as { mem?: Record<string, number> }).mem?.allTypes);
  if (all) return t !== 'neutral';
  return d.tribe === t;
}
/** the unit whose "trigger twice / three times" counts (they don't add up: the biggest, the left-most of those) */
export function repeater<T extends Body>(units: T[], ids: string[]): T | undefined {
  return units.filter((u) => ids.includes(u.cardId)).sort((a, b) => Number(b.golden) - Number(a.golden))[0];
}
/** is it All Types (every faction), as a card or by itself (Orange Cab)? */
export function allTypes(b: Body): boolean {
  return !!def(b.cardId).allTribes || !!(b as { mem?: Record<string, number> }).mem?.allTypes;
}

/** the faction more than half of an army belongs to (All Types units count for any); undefined: a mix, or no army yet */
export function mainFaction(board: Body[]): Tribe | undefined {
  let best: Tribe | undefined, n = 0;
  for (const t of ALL_TRIBES) { if (!board.some((u) => def(u.cardId).tribe === t)) continue; const k = board.filter((u) => isTribe(u, t)).length; if (k > n) { best = t; n = k; } }
  return n * 2 > board.length ? best : undefined;
}

/** "One unit of each faction": a different unit for each faction you have. A unit of just that faction is picked
 *  where there is one; an All Types unit (it counts as every faction) only stands in for a faction nothing else
 *  covers, and is picked once at most, so it never gets the same thing over and over. */
export function onePerFaction<T extends Body>(g: GameState, units: T[]): T[] {
  const used = new Set<T>();
  const open: Tribe[] = [];
  for (const t of ALL_TRIBES) {
    const u = pick(g, units.filter((x) => !used.has(x) && !allTypes(x) && isTribe(x, t)));
    if (u) used.add(u);
    else open.push(t);
  }
  const all = units.filter((x) => !used.has(x) && allTypes(x));
  for (let i = 0; i < open.length && all.length; i++) {
    const u = pick(g, all)!;
    all.splice(all.indexOf(u), 1);
    used.add(u);
  }
  return [...used];
}

/** Permanent "+Attack for this tribe" bonuses that apply to a card (all of them for allTribes cards). */
export function tribeHpFor(p: Player, cardId: string): number {
  const d = def(cardId);
  if (d.spell) return 0;
  if (!d.allTribes) return p.tribeHp?.[d.tribe] ?? 0;
  return Object.values(p.tribeHp ?? {}).reduce((s, v) => s + (v ?? 0), 0);
}

export function tribeAtkFor(p: Player, cardId: string): number {
  const d = def(cardId);
  if (!d.allTribes) return p.tribeAtk[d.tribe] ?? 0;
  return Object.values(p.tribeAtk).reduce((s, v) => s + (v ?? 0), 0);
}

export function displayName(b: Body): string {
  return (b.golden ? 'Golden ' : '') + def(b.cardId).name;
}

/**
 * Bonuses a player gives to all their units of a kind, wherever the unit is (hand, army, or summoned during a
 * battle): tribe Attack buffs, Purple Bracer (bronze_compass), Scientist, War Mech's growth. Not baked into the unit's stats.
 */
export function ownerBonus(p: Player, b: Body): { atk: number; hp: number } {
  let atk = tribeAtkFor(p, b.cardId);
  let hp = tribeHpFor(p, b.cardId);
  if (p.trinkets?.includes('bronze_compass') && isTribe(b, 'neverending')) atk += 12; // Purple Bracer
  if (isTribe(b, 'alcove')) atk += p.alcoveAtkThisTier ?? 0; // Scientist
  if (b.cardId === 'left_twinbot' || b.cardId === 'right_twinbot') { atk += p.twinBonus ?? 0; }
  if (b.cardId === 'owl') {
    // +1/+2 per Owl summoned this game (Golden: double)
    atk += mult(b) * (p.owlsSummoned ?? 0);
    hp += 2 * mult(b) * (p.owlsSummoned ?? 0);
  }
  if (b.cardId === 'beetle') { atk += p.beetleAtk ?? 0; hp += p.beetleHp ?? 0; } // (Yip Kite, Desert Peeper, Beetle Ghost, Beetle Boost)
  if (b.cardId === 't_rex') { atk += 4 * mult(b) * (p.monstersSummoned ?? 0); hp += 3 * mult(b) * (p.monstersSummoned ?? 0); }
  if (b.cardId === 'warmech') {
    // +2 Attack per Deathrattle triggered this game (Golden: double)
    atk += 2 * mult(b) * (p.deathrattlesGame ?? 0);
  }
  return { atk, hp };
}

/** Dwelling: while it's in play, Brambor units in the Shop have +6/+6 (Golden +12/+12); baked in when bought */
export function tavernAura(p: Player, u: Body): number {
  if (isSpell(u.cardId) || !isTribe(u, 'brambor')) return 0;
  return p.board.reduce((s, b) => s + (b.cardId === 'dwelling' ? 6 * mult(b) : 0), 0);
}
/** Stats a unit shows / brings into combat, including auras that are not baked in. */
export function effStats(p: Player, u: Unit, zone: 'board' | 'hand' | 'shop', index = -1) {
  const bonus = ownerBonus(p, u);
  const aura = zone === 'shop' ? tavernAura(p, u) : 0;
  let atk = u.atk + bonus.atk + aura;
  let hp = u.hp + bonus.hp + aura;
  const kw = [...u.kw];
  void zone; void index; // (slots used to add their bonuses here; slots no longer have bonuses)
  return { atk: Math.max(0, atk), hp: Math.max(1, hp), kw };
}

/** The Log (Options, during a match; shown by ui/matchLog.ts). "# " starts a turn, "> " is something you did, "@N" is where
 *  turn N's battle goes (written out from its recording), anything else is something that happened. */
export function log(p: Player, msg: string) {
  p.log.push(msg);
  const max = p.human ? 4000 : 60;
  if (p.log.length > max) p.log.splice(0, p.log.length - max);
}
/** a line only your own Log keeps (bots play far too many turns in their heads to write each one down) */
export function say(p: Player, msg: string | (() => string)) { if (p.human) log(p, typeof msg === 'string' ? msg : msg()); }
/** a card as the Log names it: "Golden Teacher 6/8" */
export function logName(u: { cardId: string; golden: boolean; atk: number; hp: number }): string {
  return `${u.golden ? 'Golden ' : ''}${def(u.cardId).name}${isSpell(u.cardId) ? '' : ` ${u.atk}/${u.hp}`}`;
}
export const logList = (us: { cardId: string; golden: boolean; atk: number; hp: number }[]) => us.map(logName).join(', ') || 'nothing';
