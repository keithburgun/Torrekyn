import { repeater, say, logName, logList, isMergeable,
  ALL_TRIBES, CARDS, CONFIG, TMP_KW, addEnch, addKw, addTempKw, has, applyShopBuffs, tavernAura, cloneUnit, ownerBonus, def, displayName, effStats, handUnits, isSpell, isTribe, log, makeUnit, mult, pick, rand, randInt, sample, shuffle, handLimit } from './core';
import { deathrattleOf, endTurnOf, EFFECTS, GEMS, battlecryTimes, gemTimes, hasBattlecry, withSpellBonus, spendGold, gainGold, goldGained, cardPlayed, spellOnUnit, snailsCount, handDeaths, flushDice } from './effects';
import { Combat, runCombat, triggerDeathrattleInShop } from './combat';
import { aiTakeTurn, aiChooseDiscover, endTurnSort, finalSort } from './ai';
import { setFxPhase, withFx, heroPing, unitPing, peebSync, lakeCheck } from './fx';
import { ANOMALIES, anom, canReroll, onlyFaction, spellsFor } from './anomalies';
import { PERSONAS, matchPersonas, personaProfile, pickHero, picksHero } from './personas';
import { TRINKETS, HEROES, freshPowers, heroHealth, buyCost, gainPower, heroDef, heroEndTurn, heroHooks, hasTrinket, trinketCount, offerTrinkets, shopBonus, GREATER_TRINKET_TURN, LESSER_TRINKET_TURN } from './heroes';
import type { DailySetup } from './daily';
import type { Discover, GameState, Keyword, Player, Tribe, Unit } from './types';

export const SAVE_VERSION = 6; // 6: Spells (Gems and Banners stopped being units); older games in progress are dropped



export function newPlayer(id: number, name: string, human: boolean, avatar: number): Player {
  return {
    id, name, human, avatar,
    health: CONFIG.startHealth, alive: true, placement: 0,
    tier: 1, upgradeCost: CONFIG.upgradeCost[2], gold: 0, maxGoldBonus: 0, goldNextTurn: 0,
    board: [], hand: [], shop: [], frozen: false,
    tribeAtk: {}, alcoveAtkThisTier: 0, tinkerThisTier: 0, bannerBonus: 0, redGemBonus: 0,
    battlecriesThisTurn: 0, battlecriesLastTurn: 0, battlecriesGame: 0,
    quests: [], discovers: [], powers: [], usedPowers: [], heroMem: {}, heroSeeds: [], trinkets: [], trinketOffer: null, lastOpponent: null, lastOpponentBoard: [], nextOpponent: null, log: [],
  };
}

/** what a new player's match may use (ui/onboarding.ts); anything left out is unlimited */
export interface NewGameLimits {
  tribes?: Tribe[];
  /** just unlocked: sure to be in the game */
  newTribes?: Tribe[];
  /** the heroes you can be offered, the ones just unlocked (offered first), and how many you choose from */
  heroes?: string[];
  newHeroes?: string[];
  choices?: number;
  lesser?: 'no' | 'maybe' | 'sure';
  greater?: 'no' | 'maybe' | 'sure';
}

export function newGame(seed: number, humanName = 'You', tribes?: Tribe[], opts: { rating?: number; anomalies?: boolean; anomaly?: string; daily?: DailySetup; limits?: NewGameLimits } = {}): GameState {
  const lim = opts.limits;
  const g: GameState = {
    version: SAVE_VERSION, seed, rng: seed | 0, round: 0, phase: 'shop', players: [], pool: {},
    tribes: [], nextUid: 1, lastCombats: [], deadOrder: [], rating: opts.rating,
  };
  // a 25% chance each that this game has no Lesser / no Greater Trinket offer, for every player (from the seed, without
  // drawing on the game's random numbers, so nothing else about the game shifts)
  const roll = (salt: number) => { let h = (seed ^ salt) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  if (roll(0x51ed) < 0.25) g.noLesser = true;
  if (roll(0x9e37) < 0.25) g.noGreater = true;
  if (lim?.lesser && lim.lesser !== 'maybe') g.noLesser = lim.lesser === 'no' || undefined;
  if (lim?.greater && lim.greater !== 'maybe') g.noGreater = lim.greater === 'no' || undefined;
  const open = lim?.tribes ?? ALL_TRIBES, must = lim?.newTribes ?? [];
  g.tribes = tribes ?? (must.length ? shuffle(g, [...must, ...sample(g, open.filter((t) => !must.includes(t)), CONFIG.tribesPerGame - must.length)]) : sample(g, open, CONFIG.tribesPerGame));
  if (lim?.tribes) g.locked = ALL_TRIBES.filter((t) => !open.includes(t));
  // a Daily Challenge: its factions, hero and Rule, and no Anomaly
  const daily = opts.daily;
  if (daily) {
    g.tribes = [...daily.tribes];
    g.daily = { date: daily.date, hero: daily.hero, rule: daily.rule, ...(daily.turns ? { turns: daily.turns } : {}) };
  }
  // an Anomaly (every game, when they're on): a rule for the whole game
  if (opts.anomaly) g.anomaly = opts.anomaly;
  else if (!daily && opts.anomalies) {
    const a = pick(g, ANOMALIES)!;
    g.anomaly = a.id === 'only_faction' ? `only_${pick(g, g.tribes)}` : a.id;
  }
  if (anom(g, 'all_factions')) g.tribes = [...ALL_TRIBES];
  const only = onlyFaction(g);
  if (only) g.tribes = [only];
  g.players.push(newPlayer(0, humanName, true, 0));
  for (let i = 1; i < CONFIG.players; i++) g.players.push(newPlayer(i, `Rival ${i}`, false, i));
  for (const p of g.players) {
    p.anomaly = g.anomaly;
    if (anom(p, 'penny_market')) p.upgradeCost = Math.max(0, p.upgradeCost - 2);
  }
  for (const c of CARDS) {
    if (c.token || c.spell) continue; // (Spells aren't drawn from the pool: see rollShop)
    if (c.tribe !== 'neutral' && !g.tribes.includes(c.tribe)) continue;
    if (only && c.tribe !== only && c.tribe !== 'neutral') continue; // (Takeover: that faction's units, and the Neutrals)
    g.pool[c.id] = CONFIG.copiesPerTier[c.tier];
  }
  // heroes: the human is offered a choice, bots take random others
  // heroes tied to a tribe are left out when that tribe is banned (as in Battlegrounds)
  const heroIds = shuffle(g, HEROES.filter((h) => !h.needsTribe || g.tribes.includes(h.needsTribe)).map((h) => h.id));
  const mine = lim?.heroes ? heroIds.filter((h) => lim.heroes!.includes(h)) : heroIds;
  const first = mine.filter((h) => lim?.newHeroes?.includes(h));
  g.players[0].heroOffer = daily ? [daily.hero] : lim ? shuffle(g, [...first, ...mine.filter((h) => !first.includes(h))].slice(0, lim.choices ?? CONFIG.heroChoices)) : heroIds.slice(0, CONFIG.heroChoices);
  if (daily) g.players[0].dailyRule = daily.rule;
  const rest = daily ? heroIds.filter((h) => h !== daily.hero) : lim ? heroIds.filter((h) => !g.players[0].heroOffer!.includes(h)) : heroIds.slice(CONFIG.heroChoices);
  // rivals: personas near your rating when one is given (matchmaking), otherwise any; each plays a random champion
  const rivals = opts.rating !== undefined ? matchPersonas(opts.rating, g.players.length - 1, () => rand(g)) : sample(g, PERSONAS, g.players.length - 1);
  for (let i = 1; i < g.players.length; i++) {
    const p = g.players[i];
    const per = rivals[i - 1];
    if (per && picksHero(per) && rest.length >= CONFIG.heroChoices) {
      const offer = rest.splice(0, CONFIG.heroChoices);
      p.hero = pickHero(offer, () => rand(g));
      rest.push(...offer.filter((h) => h !== p.hero)); // (the others can still come up for someone else)
    } else p.hero = rest.length ? rest.shift()! : pick(g, heroIds)!;
    p.avatar = heroDef(p.hero)!.avatar;
    p.persona = per?.id;
    p.bot = per ? personaProfile(per) : undefined;
    p.name = per?.name ?? heroDef(p.hero)!.name;
  }
  g.phase = 'hero';
  return g;
}

export function selectHero(g: GameState, heroId: string) {
  const p = g.players[0];
  if (g.phase !== 'hero') return;
  p.hero = heroId;
  p.avatar = heroDef(heroId)?.avatar ?? 0;
  p.heroOffer = undefined;
  for (const pl of g.players) if (pl.hero) {
    pl.health = pl.maxHealth = anom(g, 'half_health') || pl.dailyRule === 'tiny_health' ? Math.ceil(heroHealth(pl.hero) / 2) : heroHealth(pl.hero);
    // Always Tier 4 (Daily Challenge): a Tier 4 Shop from the start
    if (pl.dailyRule === 'always_t4') pl.tier = 4;
    gainPower(g, pl, pl.hero);
    if (anom(g, 'alchemy')) gainNew(g, pl, 'alchemy');
  }
  startRound(g);
}

export const human = (g: GameState) => g.players[0];
export const alivePlayers = (g: GameState) => g.players.filter((p) => p.alive);

// ---------------- pool ----------------
/** a match saved before a card was taken out of the game (Party Priest) or became a Spell (Virus): no more of it turn up
 *  among the units, and a Shop that already has one puts it with the Spells */
export function tidyPool(g: GameState) {
  for (const id of Object.keys(g.pool)) if (def(id).token || def(id).spell) delete g.pool[id];
  for (const p of g.players) p.shop = [...p.shop.filter((u) => !isSpell(u)), ...p.shop.filter((u) => isSpell(u))];
}

export function inPlay(g: GameState, cardId: string) {
  const d = def(cardId);
  return !d.token && !d.spell && (d.tribe === 'neutral' || g.tribes.includes(d.tribe));
}

export function returnToPool(g: GameState, u: Unit) {
  if (def(u.cardId).token || g.pool[u.cardId] === undefined) return;
  putBack(g, u.cardId, u.golden ? 3 : 1);
}

/** copies going back into the pool (a sold unit, a Golden's three, a knocked-out player's army). As in Battlegrounds,
 *  only copies that came out of it go back: a unit made by an effect (a copy, a Gem's gift) never grows the pool past
 *  the copies it started with */
export function putBack(g: GameState, id: string, n: number) {
  if (g.pool[id] === undefined) return;
  g.pool[id] = Math.min(CONFIG.copiesPerTier[def(id).tier] ?? 0, g.pool[id] + n);
}

/** Draw a random card id from the pool matching the filter (weighted by copies left). Takes a copy. */
export function drawFromPool(g: GameState, filter: (id: string) => boolean, take = true): string | undefined {
  const ids: string[] = [], counts: number[] = [];
  let total = 0;
  for (const id in g.pool) { const n = g.pool[id]; if (n > 0 && filter(id)) { ids.push(id); counts.push(n); total += n; } }
  // every copy gone: nothing (as in Battlegrounds, a unit that's run out just stops turning up)
  if (!ids.length) return undefined;
  let r = randInt(g, total);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    r -= counts[i];
    if (r < 0) {
      if (take) g.pool[id]--;
      return id;
    }
  }
  return ids[0];
}

export function randomCardOfTier(g: GameState, tier: number, tribe?: Tribe): string | undefined {
  return drawFromPool(g, (id) => def(id).tier === tier && (!tribe || isTribe(id, tribe)));
}

// ---------------- rounds ----------------
export function startRound(g: GameState) {
  g.round++;
  g.phase = 'shop';
  pairOpponents(g);
  for (const p of alivePlayers(g)) startTurn(g, p);
}

/**
 * This round's pairings, spread evenly: of many random orders, the one where the pairs have met each other the fewest
 * times so far (never the same opponent twice in a row while there's a choice), and the odd one out (who fights a
 * ghost) is whoever has had the fewest ghosts. Over a game everyone meets everyone about equally.
 */
function pairOpponents(g: GameState) {
  const alive = alivePlayers(g);
  // with an odd number left, the ghost is one more "player" to be paired with
  type Seat = Player | 'ghost';
  const seats: Seat[] = alive.length % 2 ? [...alive, 'ghost'] : [...alive];
  const key = (x: Seat) => (x === 'ghost' ? 'ghost' : String(x.id));
  const met = (a: Seat, b: Seat): number => (a === 'ghost' ? met(b, a) : a.met?.[key(b)] ?? 0);
  const pairsOf = <T,>(left: T[], ok: (a: T, b: T) => boolean, acc: [T, T][], out: [T, T][][]) => {
    if (!left.length) { out.push(acc); return; }
    const [a, ...rest] = left;
    for (const b of rest) if (ok(a, b)) pairsOf(rest.filter((y) => y !== b), ok, [...acc, [a, b]], out);
  };
  // Everyone meets everyone once, then everyone again, and so on (a round robin): the pairs met fewest times
  // ("needed") are used up first, and only in ways that leave the rest of them still able to pair everybody up
  // in the rounds after. So over a game everyone meets everyone about equally, never the same one twice in a row.
  const level = Math.min(...seats.flatMap((a, i) => seats.slice(i + 1).map((b) => met(a, b))));
  const pk = (a: Seat, b: Seat) => [key(a), key(b)].sort().join('-');
  const needed = new Set<string>();
  seats.forEach((a, i) => seats.slice(i + 1).forEach((b) => { if (met(a, b) === level) needed.add(pk(a, b)); }));
  const memo = new Map<string, boolean>();
  const canFinish = (left: Set<string>): boolean => { // the needed pairs left split into whole rounds?
    if (!left.size) return true;
    const k = [...left].sort().join(',');
    if (memo.has(k)) return memo.get(k)!;
    const ways: [Seat, Seat][][] = [];
    pairsOf(seats, (a, b) => left.has(pk(a, b)), [], ways);
    const r = ways.some((w) => { const n = new Set(left); for (const [a, b] of w) n.delete(pk(a, b)); return canFinish(n); });
    memo.set(k, r);
    return r;
  };
  const last = (a: Seat, b: Seat) => a !== 'ghost' && b !== 'ghost' && a.lastOpponent === b.id && alive.length > 2;
  const all: [Seat, Seat][][] = [];
  pairsOf(seats, () => true, [], all);
  const cost = (w: [Seat, Seat][]) => w.reduce((s, [a, b]) => s + (met(a, b) + 1) ** 2 * 10 + (last(a, b) ? 1000 : 0), 0);
  const fits = (w: [Seat, Seat][]) => {
    if (!w.every(([a, b]) => needed.has(pk(a, b)))) return false;
    const n = new Set(needed); for (const [a, b] of w) n.delete(pk(a, b));
    return canFinish(n);
  };
  // the best by cost among the ways that keep the round robin going (any way at all, if none can), ties at random
  const good = all.filter(fits);
  let best = all[0], bestScore = Infinity, ties = 0;
  for (const w of good.length ? good : all) {
    const sc = cost(w);
    if (sc < bestScore) { best = w; bestScore = sc; ties = 1; }
    else if (sc === bestScore && rand(g) * ++ties < 1) best = w;
  }
  for (const [a, b] of best ?? []) {
    if (a !== 'ghost' && b !== 'ghost') { a.nextOpponent = b.id; b.nextOpponent = a.id; }
    else if (a !== 'ghost') a.nextOpponent = -1;
    else if (b !== 'ghost') b.nextOpponent = -1;
  }
}

/** a player's maximum Gold this turn (round-based, plus bonuses, up to the cap) */
export function maxGoldFor(g: GameState, p: Player): number {
  // Anomalies: Penny Market starts at 1, Head Start at 10 (and keeps growing past it)
  const base = anom(p, 'penny_market') ? Math.min(CONFIG.maxGold, g.round) : anom(p, 'rich_start') ? Math.min(CONFIG.maxGoldCap, 9 + g.round) : Math.min(CONFIG.maxGold, 2 + g.round);
  return Math.min(CONFIG.maxGoldCap, base + p.maxGoldBonus);
}

export function startTurn(g: GameState, p: Player) {
  if (g.round > 1) p.upgradeCost = Math.max(0, p.upgradeCost - 1);
  const base = maxGoldFor(g, p);
  const extraGold = p.goldNextTurn > 0;
  p.gold = base + p.goldNextTurn;
  p.goldNextTurn = 0;
  p.battlecriesLastTurn = p.battlecriesThisTurn;
  p.battlecriesThisTurn = 0;
  p.battlecryUnitsThisTurn = 0;
  p.arrivesRunThisTurn = 0;
  p.usedPowers = [];
  p.spentThisTurn = 0;
  p.heroMem.anomBuys = 0;
  p.heroMem.gemRound = 0; p.heroMem.shell_turn = 0; // (Julia, Defensive Shell: ready again)
  p.shopDiscount = 0; // (Platinum lasts a turn)
  say(p, `# Turn ${g.round}`);
  say(p, () => `${p.gold} Gold, ${p.health} Health, Shop Tier ${p.tier}.`);
  peebSync(g, p); // stats your units kept from the battle (Turtlepult): still part of the battle, so not animated in the Shop
  // "until your next turn" buffs wear off (Purple Gem, Pink Gem, Bartender): first of all, so what the start of this turn gives stays
  for (const u of [...p.board, ...p.hand]) {
    if (u.mem.tmpAtk || u.mem.tmpHp) {
      u.atk = Math.max(0, u.atk - (u.mem.tmpAtk ?? 0));
      u.hp = Math.max(1, u.hp - (u.mem.tmpHp ?? 0));
      delete u.mem.tmpAtk; delete u.mem.tmpHp;
      if (u.ench) u.ench = u.ench.filter((e) => !e.s.endsWith(UNTIL_NEXT));
    }
    for (const [k, flag] of Object.entries(TMP_KW) as [Keyword, string][]) {
      if (!u.mem[flag]) continue;
      u.kw = u.kw.filter((x) => x !== k);
      delete u.mem[flag];
    }
  }
  for (const u of p.board) { u.mem.pv = u.hp; u.mem.pa = u.atk; }
  setFxPhase('start');
  if (extraGold) goldGained(g, p); // (Invest, Red Gem: the "next turn" Gold is gained now, all at once; a turn's own Gold isn't)
  // Anomalies at the start of a turn
  if (anom(p, 'escalator') && g.round > 1 && g.round % 2 === 1 && p.tier < maxTierOf(p)) { techUp(p); heroHooks.onTierUp(g, p); log(p, `Escalator: your Shop is now Tier ${p.tier}.`); }
  if (anom(p, 'power_shuffle') && g.round > 1) {
    const opts = sample(g, freshPowers(g, p), 3).map((h) => h.id);
    queuePowerDiscover(g, p, opts, 'Identity Crisis: Discover a Hero Power to replace yours', p.powers[0] ?? p.hero);
  }
  if (anom(p, 'shared_t5') && g.round === 1) {
    // the same three for everyone
    g.sharedT5 ??= discoverOptions(g, (id) => def(id).tier === 5 && !def(id).spell);
    queueDiscover(g, p, [...g.sharedT5], 'Common Ground: Discover a Tier 5 unit');
  }
  heroHooks.startTurn(g, p);
  if (g.round === LESSER_TRINKET_TURN && !g.noLesser) offerTrinkets(g, p, false);
  if (g.round === GREATER_TRINKET_TURN && !g.noGreater) offerTrinkets(g, p, true);
  // start-of-turn effects
  for (const u of [...p.board]) {
    const e = EFFECTS[u.cardId]?.startTurn;
    if (e) withFx(g, p, { unit: u }, 'Start of turn', () => e({ g, p, self: u, m: mult(u), board: p.board }));
  }
  for (const u of [...p.hand]) {
    // Slime (larva): after 3 turns in hand (Golden: 2) it becomes a random Golden Tier 5 unit, in the same spot
    // in your hand (it isn't "gained": no gain effects; the Slime's copy goes back to the pool)
    if (u.cardId === 'larva' && !u.mem.done) withFx(g, p, { unit: u }, 'Growing', () => {
      u.mem.turns = (u.mem.turns ?? 0) + 1;
      if (u.mem.turns >= (u.golden ? 2 : 3)) {
        const id = drawFromPool(g, (cid) => def(cid).tier === 5 && !def(cid).spell);
        const i = p.hand.indexOf(u);
        if (id && i >= 0) {
          const nu = makeUnit(g, id, true);
          nu.mem.tripleReward = 1; // the usual Golden reward when you play it
          p.hand[i] = nu;
          if (p.human) (p.tripleEvents ??= []).push({ cardId: u.cardId, uids: [u.uid], goldenUid: nu.uid, slime: { golden: u.golden, atk: u.atk, hp: u.hp } });
          returnToPool(g, u);
          log(p, `Slime became ${displayName(nu)}!`);
        }
      }
    });
  }
  // Egg Full of Eggs: counts its turns in your hand; after 2 it gives 6 Crystal Eggs instead of 3
  for (const u of p.hand) {
    if (u.cardId !== 'egg_of_eggs' || (u.mem.turns ?? 0) >= 2) continue;
    u.mem.turns = (u.mem.turns ?? 0) + 1;
    if (u.mem.turns === 2) withFx(g, p, { unit: u }, 'Now 6 Crystal Eggs', () => undefined);
  }
  setFxPhase('shop');
  if (p.frozen) { p.frozen = false; say(p, () => `Your frozen Shop: ${logList(p.shop)}.`); }
  else { rollShop(g, p); afterRefresh(g, p, false); }
  drainOverflow(g, p);
  for (const u of p.board) { u.mem.pv = u.hp; u.mem.pa = u.atk; } // stats lost as those wear off aren't a change Turtlepult tracks
  // (after last turn's temporary keywords wear off, so what it gives lasts through this turn's battle)
  // copies gained in last battle (a Rally's or Deathrattle's gift) triple now, at the start of the turn
  checkTriples(g, p);
  // a skipped turn (Mazrael's first): no shop and no gold
  if (p.heroMem.skipRound === g.round) {
    for (const u of p.shop) returnToPool(g, u);
    p.shop = [];
    p.gold = 0;
  }
}

/** Item Shop: how many extra units and Spells your Tavern gets (the best one in play counts; Golden is better) */
function itemShopExtra(p: Player): { units: number; spells: number } {
  const shops = p.board.filter((b) => b.cardId === 'item_shop').map(mult);
  const best = shops.length ? Math.max(...shops) : 0;
  if (!best) return { units: 0, spells: 0 };
  // "Your Tavern has an extra Spell for sale" (Golden: 2)
  return { units: 0, spells: best };
}

/** one new unit for the Tavern, with everything that touches a unit as it appears there */
function newShopUnit(g: GameState, p: Player, tribe?: Tribe): Unit | null {
  // Techin' (healing_draught): no Tier 1 or 2
  const teched = hasTrinket(p, 'healing_draught');
  const tierOk = (cid: string) => (teched ? def(cid).tier >= 3 : true) && def(cid).tier <= p.tier;
  // (Specialists: units of one faction, when there are any left)
  const id = (tribe && drawFromPool(g, (cid) => tierOk(cid) && isTribe(cid, tribe))) || drawFromPool(g, tierOk);
  if (!id) return null;
  const u = makeUnit(g, id);
  if (p.stuffieBonus && isTribe(u, 'kindred')) { u.atk += p.stuffieBonus; u.hp += p.stuffieBonus; } // Stuffie Magic
  applyShopBuffs(p, u); // Potato Gem
  return u;
}
/** the tutorial: a Shop with exactly these units (taken from the pool, the old ones put back) and this Spell */
export function setShop(g: GameState, p: Player, unitIds: string[], spellId?: string) {
  for (const u of p.shop) returnToPool(g, u);
  p.shop = [];
  for (const id of unitIds) {
    if ((g.pool[id] ?? 0) > 0) g.pool[id]--;
    const u = makeUnit(g, id);
    applyShopBuffs(p, u);
    p.shop.push(u);
  }
  if (spellId) p.shop.push(makeUnit(g, spellId));
}

function placedInShop(g: GameState, p: Player, u: Unit) {
  // Igloo Tank: an Azure unit appearing in the Tavern: it and the Igloo get +2 Attack (Golden +4)
  if (isTribe(u, 'azure')) for (const b of p.board) if (b.cardId === 'igloo_tank') withFx(g, p, { unit: b }, 'Ability', () => { u.atk += 2 * mult(b); b.atk += 2 * mult(b); });
}

export function rollShop(g: GameState, p: Player, tribe?: Tribe) {
  for (const u of p.shop) returnToPool(g, u);
  p.shop = [];
  const extra = itemShopExtra(p);
  // (1 Unit, 3 Spells, a Daily Challenge: always just the one unit)
  const one = p.dailyRule === 'one_unit';
  const base = one ? 1 : (anom(p, 'all_factions') ? 6 : CONFIG.shopSize[p.tier]) + shopBonus(p);
  for (let i = 0; i < base + (one ? 0 : extra.units); i++) {
    const u = newShopUnit(g, p, tribe);
    if (!u) continue;
    if (i >= base) u.mem.tavernExtra = 1; // there because of Item Shop
    p.shop.push(u);
    placedInShop(g, p, u);
  }
  // and the Spells, on the right (any Spell up to your Tavern Tier; they never run out): one, or more with Item Shop,
  // all different
  const pool = spellsFor(p).filter((c) => c.tier <= p.tier);
  const sps = one ? sample(g, pool, 3) : !extra.spells ? [pick(g, pool)].filter((x) => !!x) as typeof pool : sample(g, pool, 1 + extra.spells);
  sps.forEach((sp, i) => { const s = makeUnit(g, sp.id); if (i) s.mem.tavernExtra = 1; p.shop.push(s); });
}

/**
 * Item Shop works at once: when one comes into play the Tavern gets its extra unit(s) and Spell(s) right away, and
 * when it leaves (sold) the ones it added go again (unless another Item Shop still covers them).
 */
export function fitItemShop(g: GameState, p: Player) {
  if (p.dailyRule === 'one_unit') return; // (1 Unit, 3 Spells: no extras)
  const want = itemShopExtra(p);
  const extras = p.shop.filter((u) => u.mem.tavernExtra);
  const eu = extras.filter((u) => !isSpell(u)), es = extras.filter((u) => isSpell(u));
  for (const u of [...eu.slice(want.units), ...es.slice(want.spells)]) {
    p.shop.splice(p.shop.indexOf(u), 1);
    returnToPool(g, u);
  }
  for (let i = eu.length; i < want.units; i++) {
    const u = newShopUnit(g, p);
    if (!u) break;
    u.mem.tavernExtra = 1;
    const at = p.shop.findIndex((x) => isSpell(x));
    p.shop.splice(at < 0 ? p.shop.length : at, 0, u); // units before the Spells
    placedInShop(g, p, u);
  }
  const have = new Set(p.shop.filter((x) => isSpell(x)).map((x) => x.cardId));
  for (let i = es.length; i < want.spells; i++) {
    const sp = pick(g, spellsFor(p).filter((c) => c.tier <= p.tier && !have.has(c.id)));
    if (!sp) break;
    have.add(sp.id);
    const s = makeUnit(g, sp.id);
    s.mem.tavernExtra = 1;
    p.shop.push(s);
  }
}

// ---------------- gaining cards ----------------
/** (the source's name under Enchantments for stats that wear off at the start of your next turn) */
const UNTIL_NEXT = ' (until next turn)';
/** a card joined your hand (bought, gained, or a Golden one from a triple). Bartender: +1 Health until next turn (Golden +2); in a battle, for that battle */
function cardAdded(g: GameState, p: Player) {
  if (shopHooks.cardInBattle?.(p)) return;
  for (const b of p.board) {
    if (b.cardId !== 'bartender') continue;
    withFx(g, p, { unit: b }, 'Ability', () => {
      b.hp += mult(b);
      b.mem.tmpHp = (b.mem.tmpHp ?? 0) + mult(b);
      addEnch(b, def(b.cardId).name + UNTIL_NEXT, 0, mult(b));
    });
  }
}

export function gainCard(g: GameState, p: Player, u: Unit, how: 'buy' | 'gain' = 'gain'): boolean {
  if (p.hand.length >= handLimit(p)) {
    // hand full: the card is lost (a unit's copy goes back to the pool)
    if (!isSpell(u)) returnToPool(g, u);
    log(p, `Your hand is full: ${def(u.cardId).name} was lost.`);
    return false;
  }
  p.hand.push(u);
  cardAdded(g, p);
  // Consumer: whenever you buy a card (a Spell too), your units +1/+1 (Golden +2/+2)
  for (const b of how === 'buy' ? [...p.board] : []) {
    if (b.cardId !== 'consumer') continue;
    withFx(g, p, { unit: b }, 'Ability', () => { for (const x of p.board) { x.atk += mult(b); x.hp += mult(b); } });
  }
  const alive = shopHooks.alive?.(p); // (in a battle, only units still alive in it do anything)
  // Starchmage: each Potato Gem you gain brings another (Golden: 2); the extra ones don't bring more
  if (u.cardId === 'ancient_name_brambor' && !u.mem.starch) {
    for (const b of alive ?? [...p.board]) {
      if (b.cardId !== 'starchmage') continue;
      withFx(g, p, alive ? { name: def(b.cardId).name } : { unit: b as Unit }, 'Ability', () => {
        for (let i = 0; i < mult(b); i++) { const x = makeUnit(g, 'ancient_name_brambor'); x.mem.starch = 1; gainCard(g, p, x); }
      });
    }
  }
  if (isSpell(u)) return true; // (a Spell isn't a unit: "whenever you gain a unit" effects and Quests ignore it)
  for (const b of [...p.board]) {
    const e = EFFECTS[b.cardId]?.onGain;
    if (alive && !alive.some((x) => x.src === b.uid)) continue;
    if (e) withFx(g, p, { unit: b }, 'Ability', () => e({ g, p, self: b, m: mult(b), board: p.board }, u, how));
  }
  if (how === 'buy') {
    for (const q of p.quests) {
      if (q.have >= q.need) continue;
      if ((q.kind === 'devotion' && isTribe(u, 'kindred')) || (q.kind === 'bill' && isTribe(u, 'demons'))) {
        q.have++;
        if (q.have >= q.need) completeQuest(g, p, q.kind, q.reward);
      }
    }
  }
  // (not during a battle: the copy shows plainly in your hand, and three of them combine at the start of your turn)
  if (g.phase !== 'combat') checkTriples(g, p);
  return true;
}

export function gainNew(g: GameState, p: Player, cardId: string | undefined, golden = false) {
  if (!cardId) return;
  gainCard(g, p, makeUnit(g, cardId, golden));
}

function completeQuest(g: GameState, p: Player, kind: 'devotion' | 'bill', reward: number) {
  if (kind === 'bill') {
    gainGold(g, p, reward);
    log(p, `Quest complete: gained ${reward} gold.`);
  } else {
    // a free Trinket of your choice (after any Trinket choice that's already open): Lesser, or Greater from a Golden one
    offerTrinkets(g, p, reward === 1, true);
    log(p, `Traveler complete: gain a ${reward === 1 ? 'Greater' : 'Lesser'} Trinket.`);
  }
}

/** move waiting cards into the hand while it has room (they count as gained then). Only cards saved by older
 *  versions still wait here: a card gained with a full hand is now lost (gainCard). */
export function drainOverflow(g: GameState, p: Player) {
  while (p.overflow?.length && p.hand.length < handLimit(p)) gainCard(g, p, p.overflow.shift()!);
}

/** abilities a copy picked up (Deathrattles, Rallies, Leapfrog, Recurring Nightmare, Pumpkin's collection, Crystal Egg stats), and stats that wear off next turn: added up */
const TRIPLE_SUM = /^(rattle|nightmare|leap|balloon\d+|dr_.+|mg[12]_.+|eggA|eggH|tmpAtk|tmpHp)$/;
/** progress toward a goal: the Golden copy starts as far along as the furthest of the three (never set back by tripling) */
const TRIPLE_PROGRESS: Record<string, string> = { mission: 'mDone', cards: '', spent8: '', turns: 'mDone' };
/** marks that stay if any copy had them */
const TRIPLE_ANY = ['allTypes', 'starch'];

/** what the three copies had built up, carried to the Golden one (checkTriples) */
function tripleMem(gold: Unit, three: Unit[]) {
  for (const u of three) for (const [k, n] of Object.entries(u.mem)) if (TRIPLE_SUM.test(k)) gold.mem[k] = (gold.mem[k] ?? 0) + n;
  for (const k of TRIPLE_ANY) if (three.some((u) => u.mem[k])) gold.mem[k] = 1;
  for (const [k, doneKey] of Object.entries(TRIPLE_PROGRESS)) {
    // a copy that already finished (a Mission done) got its reward: the Golden one works on its own,
    // bigger reward from the best of the others; it's only finished if all three were
    const open = doneKey ? three.filter((u) => !u.mem[doneKey]) : three;
    if (doneKey && !open.length) { gold.mem[doneKey] = 1; gold.mem[k] = Math.max(...three.map((u) => u.mem[k] ?? 0)); continue; }
    const best = Math.max(0, ...open.map((u) => u.mem[k] ?? 0));
    if (best) gold.mem[k] = best;
  }
  // Slime: counts turns toward a goal that's shorter when Golden (3 turns, Golden 2): it keeps the fewest turns left
  // of the three (two with 1 turn left make a Golden one with 1 turn left), never more than its own 2
  if (gold.cardId === 'larva') {
    const left = Math.min(...three.map((u) => 3 - (u.mem.turns ?? 0)));
    gold.mem.turns = Math.max(0, 2 - Math.max(0, Math.min(2, left)));
    if (!gold.mem.turns) delete gold.mem.turns;
  }
}

export function checkTriples(g: GameState, p: Player) {
  for (;;) {
    const counts = new Map<string, Unit[]>();
    // locked units count too: tripling frees them (the Golden copy arrives unlocked)
    // (the copies in your army combine first, then those in your hand, oldest first)
    for (const u of [...p.board, ...p.hand]) {
      if (u.golden || isSpell(u)) continue; // (Spells don't triple)
      const arr = counts.get(u.cardId) ?? [];
      arr.push(u);
      counts.set(u.cardId, arr);
    }
    const trip = [...counts.values()].find((a) => a.length >= 3);
    if (!trip) break;
    const three = trip.slice(0, 3);
    const d = def(three[0].cardId);
    const gold = makeUnit(g, d.id, true);
    const units = p.human ? three.map((u) => { const onBoard = p.board.includes(u); return { zone: onBoard ? 'board' as const : 'hand' as const, idx: (onBoard ? p.board : p.hand).indexOf(u), unit: JSON.parse(JSON.stringify(u)) as Unit }; }) : [];
    // keywords that are only until next turn (Purple Gem's Reborn, Pink Gem's Bubble) stay temporary on the Golden one
    const temp = (u: Unit, k: Keyword) => !!(TMP_KW[k] && u.mem[TMP_KW[k]!]);
    const permanent = new Set<Keyword>(gold.kw);
    for (const u of three) {
      gold.atk += u.atk - d.atk;
      gold.hp += u.hp - d.hp;
      for (const e of u.ench ?? []) addEnch(gold, e.s, e.a, e.h, e.k ?? []);
      // lifetime stats (game over screen): the Golden one carries all three's
      for (const [k, n] of Object.entries(u.mem)) if (k.startsWith('lt')) gold.mem[k] = (gold.mem[k] ?? 0) + n;
      for (const k of u.kw) {
        if (!temp(u, k)) permanent.add(k);
        if (!gold.kw.includes(k)) gold.kw.push(k);
      }
      p.hand = p.hand.filter((x) => x !== u);
      p.board = p.board.filter((x) => x !== u);
    }
    for (const k of gold.kw) if (TMP_KW[k] && !permanent.has(k)) gold.mem[TMP_KW[k]!] = 1;
    // stacks carry over, added together, and (Golden) count double: Intern's sell bonus (each was +1 Gold, now +2),
    // Scout's age (Tiers it has grown), Commitment's Arrive count (its effect doubles them itself)
    const sum = (k: string) => three.reduce((t, u) => t + (u.mem[k] ?? 0), 0);
    if (sum('sellBonus')) gold.mem.sellBonus = 2 * sum('sellBonus');
    if (sum('age')) gold.mem.age = sum('age');
    if (sum('imp')) gold.mem.imp = sum('imp');
    tripleMem(gold, three);
    gold.mem.tripleReward = 1;
    p.hand.push(gold);
    cardAdded(g, p);
    if (p.human) (p.tripleEvents ??= []).push({ cardId: d.id, uids: three.map((u) => u.uid), goldenUid: gold.uid, units });
    log(p, `Tripled ${d.name}! Golden ${d.name} added to hand.`);
  }
  drainOverflow(g, p);
}

// ---------------- discover ----------------
export function discoverOptions(g: GameState, filter: (id: string) => boolean, n = 3): string[] {
  // only units with copies left in the pool (the one you pick is taken from it: takeDiscover)
  const ids = Object.keys(g.pool).filter((id) => g.pool[id] > 0 && filter(id));
  return sample(g, ids, n);
}

export function queueDiscover(g: GameState, p: Player, options: string[], reason: string, golden = false, unlockTier?: number) {
  if (!options.length) return;
  const d: Discover = { options, reason, golden, ...(unlockTier ? { unlockTier } : {}) };
  if (p.human && !g.simulateAll) p.discovers.push(d);
  else {
    const choice = aiChooseDiscover(g, p, d);
    takeDiscover(g, p, d, choice);
  }
}

/** Discover a Hero Power (Abragail): the first one replaces Well-Studied, the second is added. */
export function queuePowerDiscover(g: GameState, p: Player, options: string[], reason: string, replace = 'abragail') {
  if (!options.length) return;
  const d: Discover = { options, reason, powers: true, replace };
  if (p.human && !g.simulateAll) p.discovers.push(d);
  else takeDiscover(g, p, d, aiChooseDiscover(g, p, d));
}

function takeDiscover(g: GameState, p: Player, d: Discover, idx: number) {
  const id = d.options[Math.max(0, Math.min(idx, d.options.length - 1))];
  say(p, () => { const nm = (x: string) => (d.powers ? heroDef(x)?.power ?? x : def(x).name); return `> Chose ${nm(id)} (from ${d.options.map(nm).join(', ')}). ${d.reason}.`; });
  if (d.powers) {
    gainPower(g, p, id, d.replace ?? 'abragail');
    log(p, `Learned ${heroDef(id)?.power}.`);
    return;
  }
  const offered = d.units?.[Math.max(0, Math.min(idx, d.options.length - 1))];
  if (offered) {
    // a unit from a defeated opponent's army: as it was (stats, keywords, enchantments)
    const u = cloneUnit(offered);
    u.uid = g.nextUid++;
    delete u.mem.pv; delete u.mem.pa; delete u.mem.actRound; delete u.mem.locked;
    if (u.golden) u.mem.tripleReward = 1; // a Golden one still gives its reward when you play it (Discover a unit a Tier higher)
    gainCard(g, p, u);
    return;
  }
  if (g.pool[id] > 0) g.pool[id]--;
  const u = makeUnit(g, id, !!d.golden);
  if (d.unlockTier) u.mem.unlockTier = d.unlockTier;
  gainCard(g, p, u);
}

/** you knocked `loser` out: Discover one of (up to) 3 units from their army, kept as it was (stats, enchantments) */
export function discoverFromDefeated(g: GameState, killer: Player, loser: Player) {
  if (!loser.board.length) return;
  const units = sample(g, loser.board, 3);
  const d: Discover = { options: units.map((u) => u.cardId), units, reason: `You defeated ${loser.name}! Discover a unit from their army` };
  if (killer.human && !g.simulateAll) killer.discovers.push(d);
  else takeDiscover(g, killer, d, aiChooseDiscover(g, killer, d));
}

/** a card in hand that can't be played until your Tavern reaches its tier (Mazrael) */
export function handLocked(p: Player, u: Unit): boolean {
  return (u.mem.unlockTier ?? 0) > p.tier;
}

export function chooseDiscover(g: GameState, p: Player, idx: number) {
  const d = p.discovers.shift();
  if (d) takeDiscover(g, p, d, idx);
}

// ---------------- shop actions ----------------
export type ActionResult = { ok: true } | { ok: false; reason: string };
const OK: ActionResult = { ok: true };
const fail = (reason: string): ActionResult => ({ ok: false, reason });

function busy(p: Player) {
  return p.discovers.length > 0;
}

export function buy(g: GameState, p: Player, shopIdx: number): ActionResult {
  if (busy(p)) return fail('Choose a card first');
  const u = p.shop[shopIdx];
  if (!u) return fail('Nothing there');
  if (isSpell(u)) return buySpell(g, p, shopIdx);
  const cost = buyCost(p, u.cardId);
  if (p.gold < cost) return fail('Not enough gold');
  if (p.hand.length >= handLimit(p)) return fail('Your hand is full');
  if (u.cardId === 'lake' && p.health <= 2) return fail('Not enough Health'); // (Haunted Lake: you take 2 damage)
  say(p, () => `> Bought ${logName(u)} for ${cost} Gold (${p.gold - cost} left).`);
  spendGold(g, p, cost);
  p.shop.splice(shopIdx, 1);
  delete u.mem.tavernExtra;
  if (u.cardId === 'lake') { p.health -= 2; log(p, 'Lake Boy: you took 2 damage.'); }
  const aura = tavernAura(p, u); // Dwelling: the Tavern bonus comes with it
  if (aura) { u.atk += aura; u.hp += aura; addEnch(u, 'Dwelling', aura, aura); }
  heroHooks.onBuy(g, p, u);
  heroHooks.onBuyCard(g, p, u.cardId);
  // Gold Compass: the next Azure unit you buy is Golden (it takes two more copies from the pool, if there are any)
  if (p.heroMem.gold_compass && isTribe(u, 'azure') && !u.golden && !def(u.cardId).token) {
    p.heroMem.gold_compass--;
    const d = def(u.cardId);
    u.golden = true;
    u.mem.tripleReward = 1; // (the usual Golden reward when you play it)
    u.atk += d.atk; u.hp += d.hp;
    if (g.pool[u.cardId] !== undefined) g.pool[u.cardId] = Math.max(0, g.pool[u.cardId] - 2);
    log(p, `Gold Compass made ${d.name} Golden!`);
  }
  if (isTribe(u, 'alcove') && p.tinkerThisTier) {
    u.atk += p.tinkerThisTier;
    u.hp += p.tinkerThisTier;
  }
  const first = !p.heroMem.anomBuys;
  p.heroMem.anomBuys = (p.heroMem.anomBuys ?? 0) + 1;
  gainCard(g, p, u, 'buy');
  for (const b of [...p.board]) {
    const e = EFFECTS[b.cardId]?.onBuy;
    if (e) withFx(g, p, { unit: b }, 'Ability', () => e({ g, p, self: b, m: mult(b), board: p.board }, u));
  }
  // Anomalies: Two for One (an extra copy of the first unit you buy each turn), Revolving Door (the Shop refreshes)
  if (first && anom(p, 'double_first_buy')) {
    if ((g.pool[u.cardId] ?? 0) > 0) g.pool[u.cardId]--;
    gainNew(g, p, u.cardId);
    log(p, `Two for One: another ${def(u.cardId).name}.`);
  }
  if (anom(p, 'shop_churn')) { rollShop(g, p); afterRefresh(g, p, false); }
  return OK;
}

/** a Spell costs its own price, in Gold (or, for Haste, in Health); nothing "when you buy a unit" happens */
function buySpell(g: GameState, p: Player, shopIdx: number): ActionResult {
  const u = p.shop[shopIdx];
  const d = def(u.cardId);
  const cost = d.healthCost ? d.cost ?? 0 : buyCost(p, u.cardId); // (Platinum makes Spells cheaper too)
  if (d.healthCost ? p.health <= cost : p.gold < cost) return fail(d.healthCost ? 'Not enough Health' : 'Not enough gold');
  if (p.hand.length >= handLimit(p)) return fail('Your hand is full');
  say(p, () => `> Bought ${d.name} for ${cost} ${d.healthCost ? 'Health' : `Gold (${p.gold - cost} left)`}.`);
  if (d.healthCost) p.health -= cost; else spendGold(g, p, cost);
  p.shop.splice(shopIdx, 1);
  gainCard(g, p, u, 'buy');
  heroHooks.onBuyCard(g, p, u.cardId);
  return OK;
}

export function sellValue(u: Unit, p?: Player) {
  if (anom(p, 'penny_market')) return 0; // (Anomaly: units sell for nothing)
  if (u.cardId === 'treasure' && p?.lostLast) return 5 * mult(u); // only after losing your last battle
  return CONFIG.sellValue + (u.mem.sellBonus ?? 0); // Intern's growth
}

export function sell(g: GameState, p: Player, boardIdx: number): ActionResult {
  if (busy(p)) return fail('Choose a card first');
  const u = p.board[boardIdx];
  if (!u) return fail('Nothing there');
  if (u.mem.locked) return fail('That unit is locked');
  sellUnit(g, p, u);
  return OK;
}

export function sellUnit(g: GameState, p: Player, u: Unit) {
  const i = p.board.indexOf(u);
  if (i < 0) return;
  p.board.splice(i, 1);
  say(p, () => `> Sold ${logName(u)} for ${sellValue(u, p)} Gold.`);
  gainGold(g, p, sellValue(u, p));
  returnToPool(g, u);
  const onSell = EFFECTS[u.cardId]?.onSell;
  if (onSell) withFx(g, p, { unit: u }, 'Sold', () => onSell({ g, p, self: u, m: mult(u), board: p.board }));
  heroHooks.onSell(g, p, u);
  for (const b of [...p.board]) {
    const e = EFFECTS[b.cardId]?.onSellOther;
    if (e) withFx(g, p, { unit: b }, 'Ability', () => e({ g, p, self: b, m: mult(b), board: p.board }, u));
  }
}

/**
 * Remove a unit from the board without selling it. `dies`: it's destroyed (Mausoleum), so its Deathrattle goes off,
 * here in the Tavern, where whatever it does is permanent; a consumed unit (Abandon) just goes.
 */
export function destroyUnit(g: GameState, p: Player, u: Unit, dies = false) {
  const i = p.board.indexOf(u);
  if (i < 0) return; // already gone (a repeated Arrive destroying itself again): don't return it to the pool twice
  p.board.splice(i, 1);
  returnToPool(g, u);
  if (dies) { handDeaths(p); tavernDeathrattle(g, p, u, i); }
}

/**
 * A Deathrattle going off in the Tavern. Deathrattles are written for battle, so this sets up a quiet battle (your
 * army against nobody), runs it there (Amp Cabinet and Gravebell repeat it, as in battle), and writes everything it
 * did back onto your real army for good: stats and keywords gained, units summoned (if there's room). Cards it puts
 * in your hand are already real.
 */
export function tavernDeathrattle(g: GameState, p: Player, dead: Unit, at: number) {
  const dr = deathrattleOf(dead);
  if (!dr) return;
  const nobody = g.players.find((x) => x !== p) ?? p;
  const board = [...p.board.slice(0, at), dead, ...p.board.slice(at)];
  const c = new Combat(g, { p, board, tier: p.tier, persistent: true, shop: true }, { p: nobody, board: [], tier: 1, persistent: false });
  c.tavern = true;
  const s = c.sides[0];
  const cu = s.units[at];
  cu.hp = 0;
  s.units.splice(at, 1);
  let times = 1;
  for (const f of s.units) if (f.cardId === 'tom_judith' || f.cardId === 'sea_queen') times = Math.max(times, f.golden ? 3 : 2);
  const amp = repeater(s.units, ['tom_judith', 'sea_queen']), ampUnit = p.board.find((b) => b.uid === amp?.src);
  if (ampUnit) ampUnit.mem.ltDrX = (ampUnit.mem.ltDrX ?? 0) + 1;
  times += trinketCount(p, 'gravebell');
  if (anom(p, 'echo')) times++;
  withFx(g, p, { name: def(dead.cardId).name }, 'Deathrattle', () => {
    for (let k = 0; k < times; k++) dr(c.ctx(cu, Math.min(at, s.units.length)));
    for (const fn of s.afterFns) fn();
  });
  p.deathrattlesGame = (p.deathrattlesGame ?? 0) + times; // (War Mech)
  // write it back
  const byUid = new Map(p.board.map((u) => [u.uid, u]));
  const next: Unit[] = [];
  for (const x of s.units) {
    const orig = x.src !== null ? byUid.get(x.src) : undefined;
    if (orig) {
      orig.atk += x.atk - x.startAtk;
      orig.hp += x.hp - x.startHp;
      for (const k of x.kw) if (!x.startKw.includes(k)) addKw(orig, k);
      next.push(orig);
      byUid.delete(x.src!);
    } else if (x.src === null && x.hp > 0 && !x.mem.fromHand && next.length + byUid.size < CONFIG.boardSize) { // (a card summoned from hand "for this combat only" stays in hand)
      const nu = makeUnit(g, x.cardId, x.golden);
      const bonus = ownerBonus(p, nu);
      nu.atk = x.atk - bonus.atk; nu.hp = x.hp - bonus.hp; nu.kw = [...x.kw];
      next.push(nu);
    }
  }
  p.board.splice(0, p.board.length, ...[...next, ...byUid.values()].slice(0, CONFIG.boardSize)); // (same array: callers hold it)
}

export function needsTarget(cardId: string): boolean {
  return !!EFFECTS[cardId]?.target;
}

/** units a targeted Arrive can aim at: your army, plus the card being played (it can target itself) */
export function validTargets(p: Player, cardId: string, self?: Unit): Unit[] {
  const t = EFFECTS[cardId]?.target;
  if (!t) return [];
  // ('other': not the card being played, e.g. Paradox can't copy itself)
  // ('any': your army or the Shop's units, e.g. the Banners' "Choose a unit")
  if (t === 'any') return [...p.board, ...p.shop.filter((u) => !isSpell(u))];
  // (a Spell isn't a unit: only your army)
  return [...p.board, ...(self && t !== 'other' && !isSpell(cardId) ? [self] : [])].filter((u) => !(t === 'unlocked' && u.mem.locked) && !(t === 'alcove' && !isTribe(u, 'alcove'))
    // ('faction': "units that share its faction" needs one: Neutral units have none)
    && !(t === 'faction' && !ALL_TRIBES.some((x) => isTribe(u, x)))
    // ('pair': a unit you have exactly 2 copies of, counting your hand (Tripplyxth))
    && !(t === 'notgolden' && u.golden)
    && !(t === 'pair' && (u.golden || [...p.board, ...p.hand].filter((x) => x.cardId === u.cardId && !x.golden).length !== 2)));
}

export function play(g: GameState, p: Player, handIdx: number, pos: number, targetUid?: number): ActionResult {
  if (busy(p)) return fail('Choose a card first');
  const u = p.hand[handIdx];
  if (!u) return fail('Nothing there');
  if (isSpell(u)) return castSpell(g, p, handIdx, targetUid);
  // Merge (like Magnetic): a Mergeable unit can still go into an Alcove unit when the army is full
  const mergeTarget = isMergeable(u.cardId) && targetUid !== undefined ? p.board.find((b) => b.uid === targetUid && isTribe(b, 'alcove')) : undefined;
  if (p.board.length >= CONFIG.boardSize && !mergeTarget) return fail('Your army is full');
  if (handLocked(p, u)) return fail(`Unlocks at Shop Tier ${u.mem.unlockTier}`);
  delete u.mem.unlockTier;
  say(p, () => { const t = p.board.find((b) => b.uid === targetUid); return `> Played ${logName(u)}${t ? ` on ${logName(t)}` : ''}.`; });
  p.hand.splice(handIdx, 1);
  pos = Math.max(0, Math.min(pos, p.board.length));
  p.board.splice(pos, 0, u);
  if (u.cardId === 'owl') p.owlsSummoned = (p.owlsSummoned ?? 0) + 1;
  if (isTribe(u, 'monsters')) p.monstersSummoned = (p.monstersSummoned ?? 0) + 1; // (T-Rex)
  u.mem.pv = u.hp; u.mem.pa = u.atk; // stats it had in hand don't count as gained (Turtlepult)
  // Defender: a Kindred unit you play gets Bubble until next turn (not Defender itself)
  if (isTribe(u, 'kindred') && !has(u, 'divineShield')) {
    const d = p.board.find((b) => b !== u && b.cardId === 'defender');
    if (d) withFx(g, p, { unit: d }, 'Bubble', () => addTempKw(u, 'divineShield', false));
  }
  const target = targetUid !== undefined ? p.board.find((b) => b.uid === targetUid) : undefined;
  if (hasBattlecry(u.cardId)) { p.battlecryUnitsThisTurn = (p.battlecryUnitsThisTurn ?? 0) + 1; runBattlecry(g, p, u, target); }
  const onPlay = EFFECTS[u.cardId]?.onPlay;
  if (onPlay) withFx(g, p, { unit: u }, 'Played', () => onPlay({ g, p, self: u, m: mult(u), board: p.board }));
  if (isTribe(u, 'azure')) p.azurePlayed = (p.azurePlayed ?? 0) + 1; // (after its own Arrive: Privateer counts the ones before it)
  if (u.golden && u.mem.tripleReward) {
    delete u.mem.tripleReward;
    const tier = Math.min(CONFIG.maxTier, p.tier + 1);
    queueDiscover(g, p, discoverOptions(g, (id) => def(id).tier === tier), `Triple reward: Discover a Tier ${tier} unit`);
  }
  for (const b of [...p.board]) {
    const e = EFFECTS[b.cardId]?.onPlayOther;
    if (b !== u && e) withFx(g, p, { unit: b }, 'Ability', () => e({ g, p, self: b, m: mult(b), board: p.board }, u));
  }
  // Trapdoor: while in your hand, each Cloister unit you play gives it +6/+6 (Golden +12/+12)
  if (isTribe(u, 'cloister')) for (const t of p.hand) if (t.cardId === 'trapdoor') withFx(g, p, { unit: t }, 'Ability', () => { t.atk += 6 * mult(t); t.hp += 6 * mult(t); });
  heroHooks.onPlay(g, p, u);
  cardPlayed(g, p, u); // (Sorrow Cave)
  if (isMergeable(u.cardId) && target && target !== u && isTribe(target, 'alcove')) mergeInto(g, p, u, target);
  drainOverflow(g, p); // a card waiting for room takes the freed hand slot
  return OK;
}

/**
 * Cast a Spell from hand: it leaves the hand, does its thing (on the chosen unit, for targeted ones) and is gone.
 * Spells aren't units: no Arrive, no "when you play a unit". Gem Wizard still makes Red Gems happen more times.
 */
export function castSpell(g: GameState, p: Player, handIdx: number, targetUid?: number): ActionResult {
  const u = p.hand[handIdx];
  const e = EFFECTS[u.cardId];
  const target = targetUid === undefined ? undefined
    : p.board.find((b) => b.uid === targetUid) ?? (e?.target === 'any' ? p.shop.find((b) => b.uid === targetUid && !isSpell(b)) : undefined);
  if (e?.target) {
    const ok = validTargets(p, u.cardId);
    if (!ok.length) return fail(p.board.length ? 'No unit can take that' : 'You have no units to cast that on');
    if (target && !ok.includes(target)) return fail("That unit can't take it");
  }
  say(p, () => `> Cast ${def(u.cardId).name}${target ? ` on ${logName(target)}` : ''}.`);
  p.hand.splice(handIdx, 1);
  if (GEMS.includes(u.cardId)) {
    p.lastGem = u.cardId; // (Sunken King)
    // Gem Wizard (Kindred): +5/+5 whenever you play a Gem (Golden +10/+10)
    for (const b of [...p.board]) if (b.cardId === 'gem_wizard_kindred') withFx(g, p, { unit: b }, 'Ability', () => { b.atk += 5 * mult(b); b.hp += 5 * mult(b); });
    for (const b of [...p.board]) if (b.cardId === 'crystal_hollow') withFx(g, p, { unit: b }, 'Ability', () => { b.hp += 3 * mult(b); });
  }
  const times = GEMS.includes(u.cardId) ? gemTimes(g, p, u.cardId, p.board, true) : 1; // Specialist, Julia
  const fn = e?.spell ?? e?.battlecry;
  for (let i = 0; i < times; i++) {
    withFx(g, p, { name: def(u.cardId).name }, i === 0 ? 'Spell' : 'Again!', () => {
      if (u.cardId === 'different_power_time') {
        const current = p.powers[0] ?? p.hero!;
        queuePowerDiscover(g, p, sample(g, freshPowers(g), 3).map((h) => h.id), 'Different Power Time: Choose a Hero Power to replace yours', current);
      // (Ghostmage, Academic, Seance: every unit of yours this gives stats to gets the extra on top)
      } else withSpellBonus(p, [...p.board, ...p.hand.filter((x) => !isSpell(x))], () => fn?.({ g, p, self: u, m: 1, board: p.board, target }), GEMS.includes(u.cardId) ? p.board : undefined);
    });
  }
  p.spellsCast = (p.spellsCast ?? 0) + 1;
  (p.castLog ??= []).push(u.cardId); // (the Spells you've cast, in order: bot learning, tests/learn.test.ts)
  heroHooks.onCast(g, p); // (Stalagmite)
  if (target && p.board.includes(target)) withFx(g, p, { unit: target }, 'Ability', () => spellOnUnit(g, p, target)); // (Planner's Mission)
  // Vivi, Wizard Tower: each Spell you cast improves it
  for (const b of p.board) if (b.cardId === 'commitment' || b.cardId === 'ocean_sky') b.mem.imp = (b.mem.imp ?? 0) + 1;
  // Shotgun: whenever you play a Spell, your other units get +2 Attack (Golden +4)
  for (const b of [...p.board]) {
    if (b.cardId !== 'shotgun') continue;
    withFx(g, p, { unit: b }, 'Ability', () => { for (const o of p.board) if (o !== b) o.atk += 2 * mult(b); });
  }
  snailsCount(g, p, p.board, 1); // (Corn Snail's Mission)
  cardPlayed(g, p, u); // (Sorrow Cave)
  drainOverflow(g, p);
  return OK;
}

/**
 * Merge (like Magnetic in Hearthstone Battlegrounds): the played unit leaves the army and the chosen unit gains
 * everything it has: its stats as they are now ("your Alcove units have +N" included), its keywords, its Deathrattle
 * and End of Turn (effects.ts mergedIn), and whatever it had picked up itself (units already Merged into it).
 */
function mergeInto(g: GameState, p: Player, u: Unit, target: Unit) {
  absorb(g, p, u, target);
  // Boxing Robot: it gets what was Merged into another unit too (Golden: twice)
  for (const b of [...p.board]) if (b.cardId === 'boxing_robot' && b !== target) for (let i = 0; i < mult(b); i++) absorb(g, p, u, b);
}
function absorb(g: GameState, p: Player, u: Unit, target: Unit) {
  p.mergesGame = (p.mergesGame ?? 0) + 1; // (Aerial Drone; each one into a Boxing Robot counts too)
  withFx(g, p, { unit: target }, 'Merged!', () => {
    p.board = p.board.filter((b) => b !== u);
    const st = effStats(p, u, 'board');
    target.atk += st.atk;
    target.hp += st.hp;
    addEnch(target, def(u.cardId).name, st.atk, st.hp);
    // (the part that only lasts until next turn still does)
    for (const k of ['tmpAtk', 'tmpHp']) if (u.mem[k]) target.mem[k] = (target.mem[k] ?? 0) + u.mem[k];
    for (const k of u.kw) { if (TMP_KW[k] && u.mem[TMP_KW[k]!]) addTempKw(target, k); else addKw(target, k); }
    for (const [k, n] of Object.entries(u.mem)) if (TRIPLE_SUM.test(k)) target.mem[k] = (target.mem[k] ?? 0) + n;
    const e = EFFECTS[u.cardId];
    if (e?.deathrattle || e?.endTurn) { const k = `mg${mult(u)}_${u.cardId}`; target.mem[k] = (target.mem[k] ?? 0) + 1; }
  });
  log(p, `Merged ${def(u.cardId).name} into ${def(target.cardId).name}.`);
}

export function runBattlecry(g: GameState, p: Player, u: Unit, target?: Unit) {
  const e = EFFECTS[u.cardId];
  if (!e?.battlecry) return;
  p.arrivesRunThisTurn = (p.arrivesRunThisTurn ?? 0) + 1; // (this one counts as an Arrive this turn whether it was played or set off by Keeper)
  // each "triggers an extra time" adds one: Gem Wizard (+1, Golden +2 for Red Gems), Double Crown: Fusion (+1), Derby Pocket (+1)
  const heroExtra = heroHooks.battlecryExtra(p, true);
  const times = battlecryTimes(p, u) + trinketCount(p, 'crown_of_echoes') + heroExtra;
  const fx0 = p.fx?.length ?? 0;
  // repeats happen even if the unit is gone by then (Sword and Shield destroy themselves in their Arrive)
  // Flaming Yardstick / Sea Queen flashes as its extra Arrive starts
  const doubler = isSpell(u.cardId) ? undefined
    : repeater(p.board.filter((b) => b !== u), ['esperanta', 'sea_queen']);
  if (doubler) doubler.mem.ltArrX = (doubler.mem.ltArrX ?? 0) + 1; // (lifetime stats, on the results)
  let ping: unknown;
  for (let i = 0; i < times; i++) {
    if (i === 1 && doubler) { unitPing(g, p, doubler, 'Arrive again', 'Again!'); ping = p.fx?.[p.fx.length - 1]; }
    // the hero power announces itself just before the extra Arrive it causes
    if (i === times - heroExtra && heroExtra) heroPing(g, p, heroHooks.battlecryExtraName(p, true), `${heroHooks.battlecryExtraName(p, true)}: Arrive again!`);
    withFx(g, p, { unit: u }, times > 1 ? `Arrive ×${i + 1}` : 'Arrive', () => e.battlecry!({ g, p, self: u, m: mult(u), board: p.board, target }));
    onBattlecryTriggered(g, p);
  }
  // several Arrive effects in a row play at double speed, except a hero power's extra one (it should be seen happening)
  if (times > 1 && !heroExtra) for (const ev of p.fx?.slice(fx0) ?? []) if (ev !== ping) ev.fast = true;
}

export function onBattlecryTriggered(g: GameState, p: Player) {
  p.battlecriesThisTurn++;
  p.battlecriesGame++;
  for (const b of [...p.board]) {
    const e = EFFECTS[b.cardId]?.onBattlecry;
    if (e) withFx(g, p, { unit: b }, 'Ability', () => e({ g, p, self: b, m: mult(b), board: p.board }));
  }
}

// ---------------- Activate ----------------

/** an Activate unit's ability (cost, target), or undefined */
export function activation(cardId: string) {
  return EFFECTS[cardId]?.activate;
}

/** your units an Activate can be aimed at (never the unit itself) */
export function activateTargets(p: Player, u: Unit): Unit[] {
  const t = EFFECTS[u.cardId]?.activate?.target;
  if (!t) return [];
  if (t === 'any') return [...p.board];
  return p.board.filter((b) => b !== u && (t === 'other'
    || (t === 'neverending' && isTribe(b, 'neverending'))
    || (t === 'rally' && !!EFFECTS[b.cardId]?.rally)
    || (t === 'arrive' && hasBattlecry(b.cardId))));
}

/** why this unit can't Activate right now (null: it can) */
export function activateBlocked(g: GameState, p: Player, u: Unit): string | null {
  const a = activation(u.cardId);
  if (!a || !p.board.includes(u)) return 'Nothing to activate';
  if (u.mem.actRound === g.round) return 'Already activated this turn';
  if (p.gold < a.cost) return `Needs ${a.cost} Gold`;
  if (a.target && !activateTargets(p, u).length) return a.target === 'neverending' ? 'No other Neverending unit' : a.target === 'rally' ? 'No other unit with a Rally' : a.target === 'arrive' ? 'No other unit with an Arrive' : 'No other unit';
  if ((u.cardId === 'conjurer' || u.cardId === 'quina') && !p.shop.some((x) => !isSpell(x))) return 'No unit in the Shop';
  return null;
}

/** Activate a unit in your army: pay its cost, once per turn (on `targetUid`, or a random valid unit) */
export function activate(g: GameState, p: Player, boardIdx: number, targetUid?: number): ActionResult {
  if (busy(p)) return fail('Choose a card first');
  const u = p.board[boardIdx];
  if (!u) return fail('Nothing there');
  const why = activateBlocked(g, p, u);
  if (why) return fail(why);
  const a = activation(u.cardId)!;
  let target: Unit | undefined;
  if (a.target) {
    const ok = activateTargets(p, u);
    target = targetUid !== undefined ? ok.find((b) => b.uid === targetUid) : pick(g, ok);
    if (!target) return fail("That unit can't take it");
  }
  say(p, () => `> Activated ${logName(u)}${a.cost ? ` for ${a.cost} Gold` : ''}${target ? ` on ${logName(target)}` : ''}.`);
  spendGold(g, p, a.cost);
  u.mem.actRound = g.round;
  // Slinger: on screen it's the chosen unit's Rally that goes off (it lights up, and what it does flies from it)
  if (a.target === 'rally' && target) withFx(g, p, { unit: target }, 'Rally (Slinger)', () => a.run({ g, p, self: u, m: mult(u), board: p.board, target }));
  else withFx(g, p, { unit: u }, 'Activate', () => a.run({ g, p, self: u, m: mult(u), board: p.board, target }));
  checkTriples(g, p);
  drainOverflow(g, p);
  return OK;
}

export function move(p: Player, from: number, to: number): ActionResult {
  const u = p.board[from];
  if (!u) return fail('Nothing there');
  if (u.mem.locked) return fail('That unit is locked');
  to = Math.max(0, Math.min(to, p.board.length - 1));
  if (from !== to) say(p, () => `> Moved ${logName(u)} from place ${from + 1} to ${to + 1}.`);
  p.board.splice(from, 1);
  p.board.splice(to, 0, u);
  return OK;
}

export { canReroll };

export function reroll(g: GameState, p: Player): ActionResult {
  if (busy(p)) return fail('Choose a card first');
  if (!canReroll(p)) return fail(p.dailyRule ? "No Refreshes in today's challenge" : "The Shop can't be Refreshed this game");
  if (p.freeRerolls) { p.freeRerolls--; say(p, () => `> Refreshed the Shop for free (${p.freeRerolls} free left).`); } // Gambler's free Refreshes are used first
  else {
    if (p.gold < CONFIG.rerollCost) return fail('Not enough gold');
    say(p, () => `> Refreshed the Shop (${p.gold - CONFIG.rerollCost} Gold left).`);
    spendGold(g, p, CONFIG.rerollCost);
  }
  p.frozen = false;
  rollShop(g, p);
  afterRefresh(g, p, true);
  return OK;
}

/**
 * The Tavern was just refreshed. Root (played this game) works on every refresh, the start-of-turn one included;
 * Tinker only when you Refresh it yourself. Root's bonus lands on one random Shop unit; each Tinker picks its own
 * random unit. On screen they land once the new Shop has been dealt.
 */
function afterRefresh(g: GameState, p: Player, byYou: boolean) {
  say(p, () => `The Shop: ${logList(p.shop)}.`);
  const roots = p.rootRefresh ?? 0;
  const tinkers = p.board.some((b) => (byYou && EFFECTS[b.cardId]?.onRefresh) || EFFECTS[b.cardId]?.onAnyRefresh);
  if (!roots && !tinkers) return;
  const target = pick(g, p.shop.filter((x) => !isSpell(x)));
  if (!target) return;
  // (through withFx: on screen it lands a beat after the new Shop is dealt, with its +6/+6 floating up)
  if (roots) withFx(g, p, { unit: target, name: 'Root' }, 'Refresh', () => { target.atk += 6 * roots; target.hp += 6 * roots; addEnch(target, 'Root', 6 * roots, 6 * roots); });
  for (const b of [...p.board]) {
    const e = (byYou ? EFFECTS[b.cardId]?.onRefresh : undefined) ?? EFFECTS[b.cardId]?.onAnyRefresh; // (Jim: every refresh)
    // (through withFx: on screen a dot flies from the Tinker to each unit it gives a keyword, once the new Shop has landed)
    if (e) withFx(g, p, { unit: b }, 'Refresh', () => e({ g, p, self: b, m: mult(b), board: p.board, target }));
  }
}

export function toggleFreeze(p: Player): ActionResult {
  if (p.heroMem.skipRound !== undefined && !p.frozen && p.shop.length === 0 && p.gold === 0) return fail('Nothing to freeze');
  p.frozen = !p.frozen;
  say(p, p.frozen ? '> Froze the Shop.' : '> Unfroze the Shop.');
  return OK;
}

/** can this player upgrade the Shop themselves? (Escalator: no, it does it on its own) */
export const canUpgrade = (p: Player) => !anom(p, 'escalator') && p.dailyRule !== 'always_t4';
/** the top Shop Tier for this player (Low Ceiling: 4) */
export const maxTierOf = (p: Player) => (anom(p, 'low_tiers') || p.dailyRule === 'always_t4' ? 4 : CONFIG.maxTier);

export function upgrade(g: GameState, p: Player): ActionResult {
  if (busy(p)) return fail('Choose a card first');
  if (!canUpgrade(p)) return fail(p.dailyRule ? "Your Shop stays Tier 4 in today's challenge" : 'The Shop upgrades itself this game');
  if (p.tier >= maxTierOf(p)) return fail('Already at max tier');
  if (p.gold < p.upgradeCost) return fail('Not enough gold');
  say(p, () => `> Upgraded the Shop to Tier ${p.tier + 1} for ${p.upgradeCost} Gold.`);
  spendGold(g, p, p.upgradeCost);
  techUp(p);
  heroHooks.onTierUp(g, p);
  // Specialists (Anomaly): the Shop refreshes with units of your most common faction
  if (anom(p, 'specialists')) {
    const n = ALL_TRIBES.map((t) => [t, p.board.filter((u) => isTribe(u, t)).length] as const).filter(([, k]) => k > 0);
    const most = Math.max(0, ...n.map(([, k]) => k));
    const t = pick(g, n.filter(([, k]) => k === most).map(([t]) => t));
    p.frozen = false;
    rollShop(g, p, t);
    afterRefresh(g, p, false);
  }
  return OK;
}

export function techUp(p: Player) {
  if (p.tier >= maxTierOf(p)) return;
  p.tier++;
  p.upgradeCost = Math.max(0, (CONFIG.upgradeCost[p.tier + 1] ?? 0) - (anom(p, 'penny_market') ? 2 : 0));
  // Tinker's and Scientist's bonuses last for the rest of the game (they used to reset here, per "tower level")
}

export function endTurnEffects(g: GameState, p: Player) {
  let times = 1;
  for (const u of p.board) if (u.cardId === 'sarinee') times = Math.max(times, u.golden ? 3 : 2);
  setFxPhase('end');
  for (const u of [...p.board]) {
    const e = endTurnOf(u);
    if (!e) continue;
    const again = repeater(p.board, ['sarinee']);
    if (again) again.mem.ltEndX = (again.mem.ltEndX ?? 0) + 1;
    for (let i = 0; i < times; i++) {
      if (!p.board.includes(u)) break;
      withFx(g, p, { unit: u }, 'End of turn', () => e({ g, p, self: u, m: mult(u), board: p.board }));
    }
  }
  // Bookends (Anomaly): the left-most and right-most units' Attack becomes the higher of the two
  if (anom(p, 'bookends') && p.board.length >= 2) {
    const a = p.board[0], b = p.board[p.board.length - 1];
    const hi = Math.max(a.atk, b.atk);
    withFx(g, p, { name: 'Bookends' }, 'Anomaly', () => { a.atk = hi; b.atk = hi; });
  }
  heroEndTurn(g, p);
  botBonus(g, p);
  lakeCheck(p);
}

/**
 * The stronger bots cheat: each persona has its own free stats (BotProfile.bonus, personas.ts), part of what its
 * measured rating is. Every End of Turn its units in hand and army get +X/+X: nothing before turn 5, then up
 * linearly to the full bonus on turn 14, and each unit gets its own random 0% to 180% of it (rounded), rolled
 * separately for Attack and Health. A special gain that triggers nothing (no Turtlepult, no "whenever this gains").
 */
const BONUS_FROM = 4, BONUS_FULL = 14;
function botBonus(g: GameState, p: Player) {
  if (p.human || !p.bot?.bonus) return;
  const full = p.bot.bonus * Math.min(1, Math.max(0, g.round - BONUS_FROM) / (BONUS_FULL - BONUS_FROM));
  if (!full) return;
  peebSync(g, p); // settle real Health gains first, so marking these as seen can't swallow one
  for (const u of [...p.board, ...handUnits(p)]) {
    u.atk += Math.round(full * 1.8 * rand(g)); // each unit rolls its own, Attack and Health apart
    u.hp += Math.round(full * 1.8 * rand(g));
    u.mem.pv = u.hp; u.mem.pa = u.atk; // a silent gain: Turtlepult doesn't see it, nothing else reacts
  }
}

/** Human pressed End Turn: bots take their turns, combats are fought, next round starts. */
export function endTurn(g: GameState, /** bots that have had their turn already (botTurns.ts) */ had?: Set<number>): CombatResult[] {
  for (const p of alivePlayers(g)) {
    flushDice(g, p); // (a Gambler roll still on screen happens before the battle)
    if ((!p.human || g.simulateAll) && !had?.has(p.id)) aiTakeTurn(g, p);
    if (p.trinketOffer) p.trinketOffer = null;
    p.trinketQueue = [];
    while (p.discovers.length) chooseDiscover(g, p, 0);
    if (!p.human || g.simulateAll) endTurnSort(p);
    say(p, '> Ended the turn.');
    endTurnEffects(g, p); // (a bot's bonus stats come at the very end of this)
    // (your own End of Turn Discovers, e.g. an Arrive Shadow Place set off, wait for you in the next Shop)
    while (p.discovers.length && (!p.human || g.simulateAll)) chooseDiscover(g, p, 0);
    if (!p.human || g.simulateAll) finalSort(p); // then it lines its army up one last time
  }
  g.phase = 'combat';
  setFxPhase('combat');
  for (const p of alivePlayers(g)) say(p, `@${g.round}`);
  const results: CombatResult[] = [];
  const done = new Set<number>();
  const aliveBefore = alivePlayers(g).length;
  for (const p of alivePlayers(g)) {
    if (done.has(p.id)) continue;
    done.add(p.id);
    if (p.nextOpponent === -1 || p.nextOpponent === null) {
      const ghostId = g.deadOrder[g.deadOrder.length - 1];
      const ghost = ghostId !== undefined ? g.players[ghostId] : undefined;
      if (!ghost?.ghost) continue;
      const r = runCombat(g, p, ghost, true);
      results.push(r);
    } else {
      const o = g.players[p.nextOpponent];
      done.add(o.id);
      results.push(runCombat(g, p, o, false));
    }
  }
  // apply damage, and remember who lost (Treasure). Everyone's Health going in is kept (Another Chance's replay needs it)
  for (const p of g.players) { p.lostLast = false; (p.heroMem as Record<string, number>).hpBeforeBattle = p.health; }
  for (const r of results) {
    const ids = [r.a, r.b].filter((id) => id >= 0);
    if (r.winner === -1) {
      for (const id of ids) g.players[id].streak = 0;
      if (r.stalemate) { if (r.a >= 0) g.players[r.a].health -= r.stalemate[0]; if (r.b >= 0) g.players[r.b].health -= r.stalemate[1]; }
      continue;
    }
    const loserId = r.winner === 0 ? r.b : r.a;
    const winnerId = r.winner === 0 ? r.a : r.b;
    if (loserId >= 0) { g.players[loserId].health -= r.damage; g.players[loserId].lostLast = true; g.players[loserId].streak = 0; }
    if (winnerId >= 0) g.players[winnerId].streak = (g.players[winnerId].streak ?? 0) + 1;
  }
  // battle history (shown when you hover a player)
  for (const r of results) {
    const sides: [number, number, 0 | 1][] = [[r.a, r.b, 0], [r.b, r.a, 1]];
    for (const [me, vs, side] of sides) {
      if (me < 0) continue;
      const result = r.winner === -1 ? 'draw' : r.winner === side ? 'win' : 'loss';
      const rec = (g.players[me].record ??= { w: 0, l: 0, d: 0 });
      rec[result === 'win' ? 'w' : result === 'loss' ? 'l' : 'd']++;
      const h = (g.players[me].history ??= []);
      h.push({ round: g.round, vs: vs >= 0 ? vs : r.ghostOf ?? -1, ghost: vs < 0, result, dmg: result === 'draw' ? (r.stalemate?.[side] ?? 0) : r.damage });
      if (h.length > 6) h.shift();
      // the whole game's tally of who fought whom (pairings are spread by it), and for you, the army you last saw
      const mp = g.players[me];
      const key = vs >= 0 ? String(vs) : 'ghost';
      (mp.met ??= {})[key] = (mp.met[key] ?? 0) + 1;
      if (mp.human && r.frames[0]) (mp.seenBoards ??= {})[vs >= 0 ? vs : r.ghostOf ?? -1] = r.frames[0].sides[1 - side];
    }
  }
  // Another Chance (Greater Trinket): the first time you run out of Health, back to 20 and 10 Gold next turn
  for (const p of alivePlayers(g)) {
    // one save per copy (Double Thing can make a second)
    if (p.health > 0 || (p.heroMem.anotherChanceUsed ?? 0) >= trinketCount(p, 'another_chance')) continue;
    p.heroMem.anotherChanceUsed = (p.heroMem.anotherChanceUsed ?? 0) + 1;
    // (the battle replay shows the Health run out, then come back)
    // (every battle they were in, lost or tied: the screen shows their real Health going in, not the 20 they came back to)
    for (const r of results) if (r.a === p.id || r.b === p.id) { r.rescuedFrom = p.heroMem.hpBeforeBattle ?? 0; r.rescuedId = p.id; }
    p.health = 20;
    p.goldNextTurn += 10;
    log(p, 'Another Chance! Back to 20 Health, and 10 Gold next turn.');
  }
  // eliminations
  const dying = alivePlayers(g).filter((p) => p.health <= 0).sort((a, b) => a.health - b.health);
  let place = aliveBefore;
  // no spoils Discover when these knockouts end the game (the last opponent falls: the winner has nothing left to play)
  const gameEnds = alivePlayers(g).length - dying.length <= 1;
  for (const p of dying) {
    // whoever knocked them out Discovers a unit from their army, as it was (stats and enchantments kept)
    const r = results.find((x) => x.winner !== -1 && (x.winner === 0 ? x.b : x.a) === p.id);
    const winnerId = r ? (r.winner === 0 ? r.a : r.b) : -1;
    const killer = winnerId >= 0 ? g.players[winnerId] : undefined;
    if (!gameEnds && killer && killer.alive && killer.health > 0) discoverFromDefeated(g, killer, p);
    p.alive = false;
    // their units go back into the pool (as in Battlegrounds)
    for (const u of [...p.board, ...p.hand, ...p.shop]) if (!isSpell(u)) returnToPool(g, u);
    p.placement = place--;
    p.ghost = { board: p.board.map(cloneUnit), tier: p.tier };
    g.deadOrder.push(p.id);
  }
  g.lastCombats = results;
  // the Log: how everyone else's battles went, and who's out
  const me = human(g);
  const nm = (id: number, r: CombatResult) => (id >= 0 ? g.players[id].name : `${g.players[r.ghostOf ?? 0]?.name}'s ghost`);
  for (const r of results) if (r.a !== me.id && r.b !== me.id) say(me, () => (r.winner === -1 ? `${nm(r.a, r)} and ${nm(r.b, r)} drew.` : `${nm(r.winner === 0 ? r.a : r.b, r)} beat ${nm(r.winner === 0 ? r.b : r.a, r)} for ${r.damage}.`));
  for (const p of dying) say(me, `${p.human ? 'You are' : `${p.name} is`} out of the match: place ${p.placement}.`);
  const alive = alivePlayers(g);
  // Be #1 in X Turns (a Daily Challenge): after Turn X the game ends, placed by Health
  if (g.daily?.turns && g.round >= g.daily.turns && human(g).alive && alive.length > 1) {
    g.phase = 'over';
    const h = human(g);
    // (a tie goes your way)
    const ranked = [...alive].sort((a, b) => (b.health - a.health) || (a === h ? -1 : b === h ? 1 : 0));
    ranked.forEach((p, i) => { p.placement = i + 1; });
    return results;
  }
  if (alive.length <= 1 || (!human(g).alive && !g.simulateAll)) {
    g.phase = 'over';
    if (alive.length === 1) alive[0].placement = 1;
    if (human(g).alive) human(g).placement = 1;
    return results;
  }
  startRound(g);
  return results;
}

/** damage to the loser: the base (5, rising from Turn 4), plus 1 per surviving unit of the winner's, plus any bonus */
export const BASE_DAMAGE = 5;
export const DAMAGE_PER_UNIT = 1;
/** the first turn whose base damage is higher */
export const LATE_DAMAGE_TURN = 4;
/** 5 on Turns 1-3, then 1 more each turn from Turn 4 (Turn 4: 6, Turn 5: 7...) */
export const baseDamage = (round: number) => BASE_DAMAGE + Math.max(0, round - LATE_DAMAGE_TURN + 1);
/** the damage a loss could cost this turn: the winner keeps at least 1 unit, at most a full army (bonus damage aside) */
export const damageRange = (round: number): [number, number] => [baseDamage(round) + DAMAGE_PER_UNIT, baseDamage(round) + DAMAGE_PER_UNIT * CONFIG.boardSize];
/** `tier` no longer counts (it used to be the base); kept so callers needn't change */
export function combatDamage(tier: number, survivors: number, bonus = 0, round = 0) {
  return baseDamage(round) + survivors * DAMAGE_PER_UNIT + bonus;
}

export type { CombatResult } from './types';
import { shopHooks } from './hooks';
import type { CombatResult } from './types';
