/**
 * Heroes, hero powers and trinkets.
 * Heroes are the Torrekin champions. Trinkets are still PLACEHOLDERS.
 * Each hook is called from game.ts / combat.ts.
 */
import { anom, spellsFor } from './anomalies';
import { say, logName, addKw, addEnch, onePerFaction, def, effStats, handUnits, isSpell, isTribe, log, makeUnit, noteHave, ownerBonus, pick, rand, sample, ALL_TRIBES, CONFIG, handLimit } from './core';
import type { GameState, Player, Tribe, Unit } from './types';
import type { CUnit, Side, Combat } from './combat';
import { EFFECTS, GEMS, hasBattlecry, playEggs, rallyInTavern, gainGold, spendGold } from './effects';
import { fxHooks, withFx } from './fx';
import { discoverOptions, drawFromPool, gainCard, gainNew, queueDiscover, queuePowerDiscover, randomCardOfTier, returnToPool } from './game';

export interface HeroDef {
  id: string;
  name: string;
  title: string; // one-line identity shown on hero select
  power: string;
  text: string;
  /** a power that has to be switched on first (Derby's Coffee Run, once its progress reads 'Active'): locked until then */
  unlocks?: boolean;
  /** a power about the start of the game (Mazrael's skipped first turn, a starting Pumpkin): never offered later (Abragail, New Power, Different Power Time) */
  startOnly?: boolean;
  avatar: number;
  /** starting Health (balance: stronger heroes start lower); CONFIG.startHealth when not set */
  health?: number;
  cost?: number; // active powers only
  /** cost that changes during the game (Locas Clare); overrides `cost` */
  costFn?(g: GameState, p: Player): number;
  passive?: boolean;
  /** Identity Crisis (a new power each turn) offers only powers that can do something the turn you get them:
   * false = never (it builds up over turns, or pays off on a later turn); a function = only when it says so */
  thisTurn?: false | ((g: GameState, p: Player) => boolean);
  /** onBuyCard shows itself on screen (heroFx) only when it does something worth showing, not on every buy */
  quietBuy?: boolean;
  target?: boolean; // active power needs a friendly target
  targetShop?: boolean; // active power needs a unit in the Tavern
  /** not offered when this tribe is banned (HS convention for tribe heroes) */
  needsTribe?: Tribe;
  canUse?(g: GameState, p: Player): boolean;
  /** why an active power can't be used right now, if there is a rule beyond gold (shown to the player) */
  locked?(g: GameState, p: Player): string | null;
  use?(g: GameState, p: Player, target?: Unit): void;
  /** the power was gained (hero chosen, or discovered by Abragail) */
  onGain?(g: GameState, p: Player): void;
  shopBonus?: number;
  /** gold off the price of this card */
  discount?(p: Player, cardId: string): number;
  onBuy?(g: GameState, p: Player, u: Unit): void;
  /** any card bought (a unit or a Spell) */
  onBuyCard?(g: GameState, p: Player, cardId: string): void;
  onPlay?(g: GameState, p: Player, u: Unit): void;
  onSell?(g: GameState, p: Player, u: Unit): void;
  /** Arrive effects trigger this many times (multiplies with other effects) */
  /** how many times an Arrive happens because of this power (inShop: a unit played from hand, not one in battle) */
  battlecryTimes?(p: Player, inShop?: boolean): number;
  startTurn?(g: GameState, p: Player): void;
  endTurn?(g: GameState, p: Player): void;
  soc?(c: Combat, s: Side): void;
  /** combat: a unit was summoned for this side */
  onSummon?(c: Combat, s: Side, u: CUnit): void;
  /** combat: a friendly unit died (Avenge counters) */
  onFriendlyDeath?(c: Combat, s: Side): void;
  /** you increased your Tavern Tier */
  onTierUp?(g: GameState, p: Player): void;
  /** short progress note for the UI, e.g. "3/5" */
  progress?(g: GameState, p: Player): string | null;
}

const BATTLECRIES_FOR_COFFEE = 4;
/** Vesper's Reflection starts on this Turn */
export const VESPER_TURN = 7;
/** Kayasha's The Twenty Pages: a Triple Reward per this many Tiers of cards bought */
const KAYASHA_TIERS = 20;
/** Chant's Shaker: an extra Greater Trinket choice on this turn (the usual one comes on Turn 9) */
const CHANT_TURN = 8;
const SALES_FOR_LEAVES = 4;
const ZUZUNI_FOR_RESEARCH = 3;
const POT_SIZE = 3;
const ZUZUNI: Tribe = 'cloister'; // Omar Evans' "Zuzuni" units (assumed to be Cloister, the ninja tribe)

/** Avenge (n) for a hero power: count friendly deaths this combat, fire every n. */
function heroAvenge(s: Side, id: string, n: number): boolean {
  s.heroAvenge[id] = (s.heroAvenge[id] ?? 0) + 1;
  if (s.heroAvenge[id] < n) return false;
  s.heroAvenge[id] = 0;
  return true;
}

/** Hero Powers nobody alive has (and that still mean something mid-game: not the "start of the game" ones) (as their hero or a power they've gained), whose faction is in play: what Abragail and New Power choose from */
export function freshPowers(g: GameState, forTurn?: Player): HeroDef[] {
  const taken = new Set<string>();
  for (const q of g.players) if (q.alive) { if (q.hero) taken.add(q.hero); q.powers.forEach((x) => taken.add(x)); }
  // (never Abragail's, and never Kerrick's "No Ability": there's nothing to gain)
  return HEROES.filter((h) => h.id !== 'abragail' && h.id !== 'kerrick' && !h.startOnly && !taken.has(h.id) && (!h.needsTribe || g.tribes.includes(h.needsTribe))
    // forTurn: a power held for one turn only (Identity Crisis) must be able to do something this turn
    && (!forTurn || (h.thisTurn !== false && (!h.thisTurn || h.thisTurn(g, forTurn)))));
}

export const HEROES: HeroDef[] = [
  {
    id: 'andromeda_robin', name: 'Andromeda Robin', title: 'Potato witch', power: 'Pumpkin Buddy', avatar: 0, health: 58, passive: true, startOnly: true, needsTribe: 'brambor', // (her Pumpkin is Brambor)
    text: 'Start the game with a 1/1 Brambor Pumpkin. It gains the Deathrattle of any other friendly unit that dies in combat.',
    onGain: (g, p) => { gainNew(g, p, 'pumpkin'); },
  },
  {
    id: 'gelf_lanz', name: 'Gelf Lanz', title: 'Leader of the Azure Order', power: 'Inspire', avatar: 1, health: 60, cost: 3, needsTribe: 'azure',
    text: 'Gain an Azure unit. This costs 1 less each time you buy an Azure unit.',
    costFn: (g, p) => Math.max(0, 3 - (p.heroMem.azureBought ?? 0)),
    onBuy: (g, p, u) => { if (isTribe(u, 'azure')) p.heroMem.azureBought = (p.heroMem.azureBought ?? 0) + 1; },
    use: (g, p) => {
      gainNew(g, p, drawFromPool(g, (id) => isTribe(id, 'azure') && def(id).tier <= p.tier));
      p.heroMem.azureBought = 0; // the discount starts over: back to 3 (not written on the power, on purpose)
    },
  },
  {
    id: 'derby_pocket', name: 'Derby Pocket', title: 'Ex-Business Demon intern', power: 'Coffee Run', avatar: 2, health: 60, passive: true, thisTurn: false,
    text: `After you play ${BATTLECRIES_FOR_COFFEE} Arrive units, get a Flaming Yardstick.`,
    // (once: the 4th Arrive unit you play brings it; Flaming Yardstick makes your Arrives trigger an extra time)
    onPlay: (g, p, u) => {
      if (!hasBattlecry(u.cardId) || (p.heroMem.coffee ?? 0) >= BATTLECRIES_FOR_COFFEE) return;
      p.heroMem.coffee = (p.heroMem.coffee ?? 0) + 1;
      if (p.heroMem.coffee === BATTLECRIES_FOR_COFFEE) gainNew(g, p, 'esperanta');
    },
    progress: (g, p) => ((p.heroMem.coffee ?? 0) < BATTLECRIES_FOR_COFFEE ? `${p.heroMem.coffee ?? 0}/${BATTLECRIES_FOR_COFFEE}` : null),
  },
  {
    id: 'bunny_wizard', name: 'Bunny Wizard', title: 'A very soft healer', power: 'New Friends', avatar: 3, health: 64, cost: 1, needsTribe: 'kindred', thisTurn: (g, p) => p.tier >= 4,
    text: 'Discover a Kindred unit. (Unlocks at Shop Tier 4.)',
    locked: (g, p) => (p.tier < 4 ? 'Unlocks at Shop Tier 4' : null),
    use: (g, p) => queueDiscover(g, p, discoverOptions(g, (id) => isTribe(id, 'kindred') && def(id).tier <= p.tier), 'New Friends: Discover a Kindred unit'),
  },
  {
    id: 'croh_vosh', name: 'Croh Vosh', title: 'The drowned lich', power: 'Abyssal Sweep', avatar: 4, health: 62, passive: true,
    text: 'Units you summon during combat get Taunt and +1/+2.',
    onSummon: (c, s, u) => { u.atk += 1; u.hp += 2; if (!u.kw.includes('taunt')) u.kw.push('taunt'); },
  },
  {
    id: 'may_danaris', name: 'May Danaris', title: 'Fugitive Hacker', power: 'Root Access', avatar: 5, health: 50, cost: 2,
    text: "Discover a unit from your last opponent's army.",
    locked: (g, p) => {
      if (p.lastOpponentBoard.length) return null;
      const r = p.record;
      // (fought, but their army was empty: say that, not "no opponent")
      return r && r.w + r.l + r.d > 0 ? 'Your last opponent had no units' : 'No opponent fought yet';
    },
    use: (g, p) => {
      const ids = [...new Set(p.lastOpponentBoard.map((u) => u.cardId))];
      queueDiscover(g, p, sample(g, ids, 3), "Root Access: Discover a unit from your last opponent's army");
    },
  },
  {
    id: 'locas_clare', name: 'Locas Clare', title: 'Prankster and lockpick', power: 'Stealing A Boat', avatar: 6, health: 70,
    text: 'Steal every card in the Shop (they go to your hand), then this resets to 10. Costs 1 less each turn.', // the Spell too
    costFn: (g, p) => Math.max(0, Math.min(10, 10 - (g.round - (p.heroMem.locasFrom ?? 1)))), // 10 at the start (the hero choice, before Turn 1, too), and again after each use (the rest of that turn too)
    locked: (g, p) => (!p.shop.length ? 'The Shop is empty' : p.hand.length >= handLimit(p) ? 'Your hand is full' : null),
    use: (g, p) => {
      for (const u of [...p.shop]) {
        if (p.hand.length >= handLimit(p)) break;
        p.shop.splice(p.shop.indexOf(u), 1);
        gainCard(g, p, u);
      }
      p.heroMem.locasFrom = g.round + 1; // back to 10 next turn
      log(p, 'Locas cleaned out the Shop!');
    },
  },
  {
    id: 'venice_gorn', name: 'Venice Gorn', title: 'Potato farmer', power: 'Sow Seeds', avatar: 7, health: 56, cost: 2, thisTurn: false,
    text: 'Plant a seed. In 2 turns it sprouts into a random unit from 1 Tier higher than your Shop.',
    use: (g, p) => { p.heroSeeds.push(2); },
    startTurn: (g, p) => {
      const ready = p.heroSeeds.map((t) => t - 1);
      p.heroSeeds = ready.filter((t) => t > 0);
      for (let i = ready.filter((t) => t <= 0).length; i > 0; i--) {
        gainNew(g, p, randomCardOfTier(g, Math.min(CONFIG.maxTier, p.tier + 1)));
        log(p, 'A seed sprouted!');
      }
    },
    progress: (g, p) => (p.heroSeeds.length ? `${p.heroSeeds.length} planted` : null),
  },
  {
    id: 'omar_evans', name: 'Omar Evans', title: 'Bug ninja of the green', power: 'Leaf Cloak', avatar: 8, health: 62, passive: true, needsTribe: ZUZUNI, thisTurn: false,
    text: `After you sell ${SALES_FOR_LEAVES} units, Discover a Cloister unit. (Repeats.)`,
    onSell: (g, p) => {
      p.heroMem.leaves = (p.heroMem.leaves ?? 0) + 1;
      if (p.heroMem.leaves >= SALES_FOR_LEAVES) {
        p.heroMem.leaves = 0;
        queueDiscover(g, p, discoverOptions(g, (id) => isTribe(id, ZUZUNI) && def(id).tier <= p.tier), 'Leaf Cloak: Discover a Cloister unit');
      }
    },
    progress: (g, p) => `${p.heroMem.leaves ?? 0}/${SALES_FOR_LEAVES}`,
  },
  {
    id: 'eve_williams', name: 'Eve Williams', title: 'Revolutionary', power: 'Doom Bauble', avatar: 9, health: 62, cost: 1, targetShop: true,
    text: 'Select a unit in the Shop. When you have space in a battle, FIRE it at an enemy.',
    locked: (g, p) => (!p.shop.some((u) => !isSpell(u)) ? 'The Shop is empty' : null),
    use: (g, p, t) => {
      const i = t ? p.shop.indexOf(t) : -1;
      if (i < 0) return;
      p.shop.splice(i, 1);
      (p.bauble ??= []).push(t!);
      log(p, `${def(t!.cardId).name} is loaded into the Doom Bauble.`);
    },
    progress: (g, p) => (p.bauble?.length ? `${p.bauble.length} loaded` : null),
  },
  {
    id: 'abragail', name: 'Abragail', title: 'Scholar of the Azura Academy', power: 'Well-Studied', avatar: 10, health: 50, passive: true,
    text: 'At the start of turn 4, Discover two Hero Powers to replace this one.',
    startTurn: (g, p) => {
      if (g.round < 4 || p.heroMem.studied) return;
      p.heroMem.studied = 1;
      const pool = freshPowers(g);
      const six = sample(g, pool, 6).map((h) => h.id);
      queuePowerDiscover(g, p, six.slice(0, 3), 'Well-Studied: Choose your first new Hero Power');
      queuePowerDiscover(g, p, six.slice(3, 6), 'Well-Studied: Choose your second new Hero Power');
    },
    progress: (g, p) => (g.round < 4 ? `Turn ${g.round}/4` : null),
  },
  {
    id: 'bill_milton', name: 'Bill Milton', title: 'CEO of the Business Demons', power: 'Golden Parachute', avatar: 11, health: 62, passive: true, needsTribe: 'demons', thisTurn: false,
    text: 'Whenever you buy a Business Demon, gain 1 Gold next turn.',
    onBuy: (g, p, u) => { if (isTribe(u, 'demons')) p.goldNextTurn += 1; },
  },
  {
    id: 'clover', name: 'Clover', title: 'Dragon of Dragon Bridge', power: 'Broodmother', avatar: 12, health: 50, passive: true,
    text: 'Avenge (4): Summon a 1/1 Hellcat and improve this (+1/+1 to future Hellcats).',
    onFriendlyDeath: (c, s) => {
      if (!heroAvenge(s, 'clover', 4)) return;
      const lvl = s.owner.heroMem.brood ?? 0;
      const d = c.spawn(s, 'dragon', false, s.units.length);
      if (d) { d.atk += lvl; d.hp += lvl; }
      if (s.persistent) s.owner.heroMem.brood = lvl + 1;
      c.snap('trigger', { note: 'Broodmother: Summon a Hellcat', noteSide: s.idx });
    },
    progress: (g, p) => `Hellcats ${1 + (p.heroMem.brood ?? 0)}/${1 + (p.heroMem.brood ?? 0)}`,
  },
  {
    id: 'mazrael_bettencourt', name: 'Mazrael', title: 'Vampire of the Secret Arts', power: '1000 Years Old', avatar: 14, passive: true, startOnly: true,
    text: 'Skip your first turn. Discover a Tier 6, 4, and 2 unit. They unlock when you reach those tiers.',
    startTurn: (g, p) => {
      if (g.round !== 1 || p.heroMem.longGame) return;
      p.heroMem.longGame = 1;
      p.heroMem.skipRound = g.round; // game.ts startTurn empties the shop and the gold
      for (const t of [6, 4, 2]) {
        queueDiscover(g, p, discoverOptions(g, (id) => def(id).tier === t), `1000 Years Old: Discover a Tier ${t} unit (unlocks at Shop Tier ${t})`, false, t);
      }
    },
    progress: (g, p) => {
      const waiting = p.hand.filter((u) => (u.mem.unlockTier ?? 0) > p.tier).length;
      return waiting ? `${waiting} waiting` : null;
    },
  },
  {
    id: 'trevor_l', name: 'Trevor L', title: 'Rock and roll skeleton', power: 'Party All Night', avatar: 13, health: 56, passive: true,
    text: 'Avenge (5): Give a random friendly unit Reborn.',
    onFriendlyDeath: (c, s) => {
      if (!heroAvenge(s, 'trevor_l', 5)) return;
      const u = pick(c.g, s.units.filter((x) => x.hp > 0 && !x.kw.includes('reborn')));
      if (!u) return;
      addKw(u, 'reborn');
      c.snap('trigger', { source: u.id, note: 'Party All Night: Reborn' });
    },
  },
  {
    id: 'lori_ann_davis', name: 'Lori-Ann Davis', title: 'Zuzuni researcher', power: 'Deep Research', avatar: 15, health: 70, passive: true, needsTribe: ZUZUNI, thisTurn: false,
    text: `After you play ${ZUZUNI_FOR_RESEARCH} Cloister units, upgrading your Shop costs 3 less. (Repeats.)`,
    onPlay: (g, p, u) => {
      if (!isTribe(u, ZUZUNI)) return;
      p.heroMem.research = (p.heroMem.research ?? 0) + 1;
      if (p.heroMem.research >= ZUZUNI_FOR_RESEARCH) {
        p.heroMem.research = 0;
        p.upgradeCost = Math.max(0, p.upgradeCost - 3);
        log(p, 'Deep Research: upgrading costs 3 less');
      }
    },
    progress: (g, p) => `${p.heroMem.research ?? 0}/${ZUZUNI_FOR_RESEARCH}`,
  },
  {
    id: 'robot_boy_hero', name: 'Robot Boy', title: 'A real-life robot boy', power: "I'm Robot Boy", avatar: 16, health: 60, passive: true, startOnly: true,
    text: 'Start the game with a 1/1 Orbo Pet with Doomstrike and every faction.',
    onGain: (g, p) => { gainNew(g, p, 'orbo_pet'); },
  },
  {
    id: 'zara', name: 'Zara', title: 'Student of healing magic', power: 'Read the Material', avatar: 17, health: 70, passive: true, thisTurn: (g, p) => p.tier < CONFIG.maxTier,
    text: 'After you increase your Shop Tier, gain 2 Gold.',
    onTierUp: (g, p) => gainGold(g, p, 2),
  },
  {
    id: 'marn_torf', name: 'Marn Torf', title: 'Magic chef', power: 'Into the Pot', avatar: 18, health: 60, cost: 0, targetShop: true, thisTurn: false,
    text: `Remove a unit from the Shop. After you've removed ${POT_SIZE}, Discover a unit from their factions.`,
    use: (g, p, t) => {
      if (!t) return;
      const i = p.shop.indexOf(t);
      if (i < 0) return;
      p.shop.splice(i, 1);
      returnToPool(g, t); // back in the pool, like a unit rerolled away
      const tribe = def(t.cardId).tribe;
      p.heroMem[`pot_${tribe}`] = 1;
      p.heroMem.pot = (p.heroMem.pot ?? 0) + 1;
      log(p, `Into the Pot: ${def(t.cardId).name}`);
      if (p.heroMem.pot < POT_SIZE) return;
      const tribes = Object.keys(p.heroMem).filter((k) => k.startsWith('pot_')).map((k) => k.slice(4));
      for (const k of Object.keys(p.heroMem)) if (k.startsWith('pot_') || k === 'pot') delete p.heroMem[k];
      queueDiscover(g, p, discoverOptions(g, (id) => tribes.includes(def(id).tribe) && def(id).tier <= p.tier), 'Into the Pot: Discover a unit');
    },
    locked: (g, p) => (p.shop.some((u) => !isSpell(u)) ? null : 'The Shop is empty'),
    progress: (g, p) => `${p.heroMem.pot ?? 0}/${POT_SIZE}`,
  },
  {
    id: 'oren_bark', name: 'Oren Bark', title: 'Reckless chemist', power: 'D6 Potion', avatar: 19, health: 60, cost: 1,
    text: 'Roll a D6. Gain that much Gold. You can use this again after that many turns.',
    use: (g, p) => {
      const roll = 1 + Math.floor(rand(g) * 6);
      gainGold(g, p, roll);
      p.heroMem.potionWait = roll;
      log(p, `D6 Potion: rolled a ${roll}`);
    },
    locked: (g, p) => ((p.heroMem.potionWait ?? 0) > 0 ? `Ready in ${p.heroMem.potionWait} turn${p.heroMem.potionWait === 1 ? '' : 's'}` : null),
    startTurn: (g, p) => { if ((p.heroMem.potionWait ?? 0) > 0) p.heroMem.potionWait--; },
    progress: (g, p) => ((p.heroMem.potionWait ?? 0) > 0 ? `${p.heroMem.potionWait} turn${p.heroMem.potionWait === 1 ? '' : 's'}` : 'Active'), // (the power button itself shows it can be used; only the wait gets a badge)
  },
  {
    id: 'tom_judith_hero', name: 'Tom Judith', title: 'Swordsman of Legend', power: 'Omni-Slash', avatar: 20, health: 60, passive: true,
    text: 'Before Start of Combat: Your left-most and right-most units gain +2/+1 and attack immediately.',
    // before any other Start of Combat (heroSoc runs before the units'); the left-most swings first
    soc: (c, s) => {
      const live = s.units.filter((u) => u.hp > 0);
      const ends = [...new Set([live[0], live[live.length - 1]])].filter((u): u is NonNullable<typeof u> => !!u);
      if (!ends.length) return;
      for (const u of ends) { u.atk += 2; u.hp += 1; }
      c.snap('trigger', { note: 'Omni-Slash: +2/+1', noteSide: s.idx });
      for (const u of ends) {
        if (u.hp <= 0 || u.atk <= 0) continue;
        c.attackNow(u);
        c.resolveDeaths();
      }
    },
  },
  {
    id: 'kerrick', name: 'Kerrick', title: 'Forgot to Have a Power', power: 'No Ability', avatar: 21, health: 99, passive: true,
    text: '',
  },
  {
    id: 'vesper', name: 'Vesper', title: 'The pale prince', power: 'Reflection', avatar: 22, health: 50, passive: true, thisTurn: (g) => g.round >= 7,
    text: `When you have room in combat, summon a copy of your highest-Attack unit. (Once each battle; unlocks on Turn ${VESPER_TURN}.)`,
    // see Combat.fireBaubles
    progress: (g) => (g.round >= VESPER_TURN ? 'Active' : `Turn ${VESPER_TURN}`), // ('Active' shows no badge: once on, it's simply always on)
  },
  {
    id: 'kayasha', name: 'Kayasha', title: 'The undying bookkeeper', power: 'The Twenty Pages', avatar: 23, health: 60, passive: true, quietBuy: true, thisTurn: false,
    text: `After you buy ${KAYASHA_TIERS} Tiers' worth of cards, get a Triple Reward (Discover a unit from a Tier higher). (Repeats.)`,
    onBuyCard: (g, p, cardId) => {
      // counting up is silent: the power shows on screen only when it reaches 20
      p.heroMem.kayasha = (p.heroMem.kayasha ?? 0) + (def(cardId).tier ?? 1);
      while (p.heroMem.kayasha >= KAYASHA_TIERS) {
        heroFx(g, p, heroDef('kayasha')!, () => {
          p.heroMem.kayasha -= KAYASHA_TIERS;
          const tier = Math.min(CONFIG.maxTier, p.tier + 1);
          queueDiscover(g, p, discoverOptions(g, (id) => def(id).tier === tier), `The Twenty Pages: Triple Reward! Discover a Tier ${tier} unit`);
        });
      }
    },
    progress: (g, p) => `${p.heroMem.kayasha ?? 0}/${KAYASHA_TIERS}`,
  },
  {
    id: 'chant', name: 'Chant', title: 'The festival dancer', power: 'Shaker', avatar: 24, health: 65, passive: true, startOnly: true,
    text: `On Turn ${CHANT_TURN}, choose a Greater Trinket.`,
    startTurn: (g, p) => { if (g.round === CHANT_TURN) offerTrinkets(g, p, true); },
    progress: (g) => (g.round < CHANT_TURN ? `Turn ${CHANT_TURN}` : null),
  },
  {
    id: 'agneth_sparrow', name: 'Agneth Sparrow', title: 'The wise sorcerer', power: 'Pocket Magic', avatar: 25, health: 60, cost: 1,
    text: 'Get a random Spell.',
    // any Spell the Shop could offer now: up to your Shop's Tier, and from the factions in this game
    use: (g, p) => {
      const pool = spellsFor(p).filter((d) => d.tier <= p.tier && (!d.tribe || d.tribe === 'neutral' || g.tribes.includes(d.tribe))).map((d) => d.id);
      const id = pick(g, pool);
      if (id) gainNew(g, p, id);
    },
  },
];

export interface TrinketDef {
  id: string;
  name: string;
  text: string;
  cost: number;
  greater?: boolean;
  /** only offered when this tribe is in the match (like heroes' needsTribe) */
  needsTribe?: Tribe;
  /** the faction it's for, when it's offered without that faction too (more likely in an army of it: see offerTrinkets) */
  suits?: Tribe;
  /** only offered from this Shop Tier on */
  minTier?: number;
  onGain?(g: GameState, p: Player): void;
  endTurn?(g: GameState, p: Player): void;
  soc?(c: Combat, s: Side): void;
  shopBonus?: number;
  startTurn?(g: GameState, p: Player): void;
  onPlay?(g: GameState, p: Player, u: Unit): void;
  /** you cast a Spell (in the Shop) */
  onCast?(g: GameState, p: Player): void;
  /** combat: a friendly unit died (Avenge); `dead` is the unit */
  onFriendlyDeath?(c: Combat, s: Side, dead?: CUnit): void;
  /** combat: a friendly unit attacks */
  onAttack?(c: Combat, s: Side, a: CUnit): void;
  /** combat: a friendly unit was Reborn */
  onReborn?(c: Combat, s: Side, r: CUnit): void;
  /** turn counter shown on the trinket */
  progress?(p: Player): string;
}

export const TRINKETS: TrinketDef[] = [
  // lesser (offered at the start of turn 6)
  { id: 'healing_draught', name: "Techin'", cost: 0, minTier: 3, text: 'Your Shop no longer offers Tier 1 or 2 units.' }, // see game.ts newShopUnit
  { id: 'whetstone', name: 'Crop Circle', cost: 1, needsTribe: 'brambor', text: 'End of Turn: Gain a random Brambor unit.', endTurn: (g, p) => {
    const id = drawFromPool(g, (cid) => isTribe(cid, 'brambor') && def(cid).tier <= p.tier);
    if (id) gainNew(g, p, id);
  } },
  { id: 'old_map', name: 'Old Map', cost: 1, text: 'Every other End of Turn: Discover a Tier 5 unit.',
    endTurn: (g, p) => {
      if (!everyOther(p, 'old_map')) return;
      p.heroMem.old_map_discover = 1; // discovered at the start of next turn, when you can choose
    },
    startTurn: (g, p) => {
      if (!p.heroMem.old_map_discover) return;
      p.heroMem.old_map_discover = 0;
      queueDiscover(g, p, discoverOptions(g, (id) => def(id).tier === 5), 'Old Map: Discover a Tier 5 unit');
    },
    progress: (p) => `${p.heroMem.t_old_map ?? 0}/2` },
  { id: 'battle_horn', name: 'Battle Horn', cost: 0, text: 'Discover an Arrive unit. Avenge (2): Trigger a friendly unit\'s Arrive.',
    onGain: (g, p) => queueDiscover(g, p, discoverOptions(g, (id) => hasBattlecry(id) && !def(id).spell && def(id).tier <= p.tier), 'Battle Horn: Discover an Arrive unit'),
    onFriendlyDeath: (c, s) => {
      if (!heroAvenge(s, 'battle_horn', 2)) return;
      const u = pick(c.g, s.units.filter((x) => x.hp > 0 && hasBattlecry(x.cardId)));
      if (u) c.triggerBattlecry(s, u);
    } },
  { id: 'beetle_band', name: 'Beetle Band', cost: 0, needsTribe: 'monsters', text: 'Avenge (5): Summon a 2/2 Beetle.',
    onFriendlyDeath: (c, s) => {
      if (!heroAvenge(s, 'beetle_band', 5)) return;
      if (c.spawn(s, 'beetle', false, s.units.length)) c.snap('trigger', { note: 'Beetle Band: Summon a Beetle', noteSide: s.idx });
    } },
  { id: 'owl_trinket', name: 'The Owl Trinket', cost: 0, needsTribe: 'cloister', text: 'When you have room in a battle, summon an Owl.' }, // see Combat.fireBaubles
  { id: 'beetle_boost', name: 'Beetle Boost', cost: 2, needsTribe: 'monsters', text: 'Your Beetles have +5/+5 this game.', onGain: (g, p) => { p.beetleAtk = (p.beetleAtk ?? 0) + 5; p.beetleHp = (p.beetleHp ?? 0) + 5; } },
  { id: 'bronze_compass', name: 'Purple Bracer', cost: 2, needsTribe: 'neverending', text: 'Your Neverending units (wherever they are) have +12 Attack.' }, // see effStats
  { id: 'iron_bracer', name: 'Double Bubble', cost: 2, text: 'Start of Combat: Give 2 random friendly units Bubble.', soc: (c, s) => { for (const u of sample(c.g, s.units.filter((x) => x.hp > 0 && !x.kw.includes('divineShield')), 2)) addKw(u, 'divineShield'); } },
  { id: 'rattler', name: 'Rattler', cost: 2, text: 'Start of Combat: Give 4 random friendly units "Deathrattle: Summon a random Tier 1 unit."',
    soc: (c, s) => { for (const u of sample(c.g, s.units.filter((x) => x.hp > 0), 4)) u.mem.rattle = (u.mem.rattle ?? 0) + 1; } },
  { id: 'spare_parts', name: 'Spare Parts', cost: 3, text: 'Every time you play a unit, give a random unit in your hand +2/+2.', onPlay: (g, p) => { const u = pick(g, handUnits(p)); if (u) { u.atk += 2; u.hp += 2; } } },
  { id: 'war_drum', name: 'War Drum', cost: 3, text: 'Start of Combat: Give your units +3 Attack.', soc: (c, s) => { for (const u of s.units) u.atk += 3; } },
  { id: 'grab_bag', name: 'Grab Bag', cost: 3, text: 'Get 3 random Tier 2 units.',
    onGain: (g, p) => {
      for (let i = 0; i < 3; i++) {
        const id = drawFromPool(g, (cid) => def(cid).tier === 2);
        if (id) gainNew(g, p, id);
      }
    } },
  { id: 'lucky_coin', name: 'Lucky Coin', cost: 0, text: 'Gain 8 Gold.', onGain: (g, p) => gainGold(g, p, 8) },
  { id: 'summit_key', name: 'Summit Key', cost: 1, text: 'End of Turn: Gain a free Refresh.',
    endTurn: (g, p) => { p.freeRerolls = (p.freeRerolls ?? 0) + 1; } },
  { id: 'double_thing', name: 'Double Thing', cost: 1, text: 'When you get your Greater Trinket, this becomes another copy of it.' }, // see pickTrinket
  { id: 'incense', name: 'Incense', cost: 3, needsTribe: 'neverending', text: 'Start of Combat: Give your left-most and right-most Neverending units Reborn.',
    soc: (c, s) => {
      const nv = s.units.filter((u) => u.hp > 0 && isTribe(u, 'neverending'));
      for (const u of new Set([nv[0], nv[nv.length - 1]])) if (u) addKw(u, 'reborn');
    } },
  { id: 'blood_heart', name: 'Blood Heart', cost: 2, needsTribe: 'monsters', text: 'After 8 friendly units die, get a random Monster.',
    onFriendlyDeath: (c, s) => {
      if (!s.persistent) return;
      const p = s.owner;
      p.heroMem.blood_heart = (p.heroMem.blood_heart ?? 0) + 1;
      if (p.heroMem.blood_heart < 8) return;
      p.heroMem.blood_heart = 0;
      const id = drawFromPool(c.g, (cid) => isTribe(cid, 'monsters') && !def(cid).allTribes && def(cid).tier <= p.tier);
      if (id) { gainNew(c.g, p, id); c.snap('trigger', { note: `Blood Heart: get ${def(id).name}`, noteSide: s.idx }); }
    },
    progress: (p) => `${p.heroMem.blood_heart ?? 0}/8` },
  { id: 'dragon_tear', name: 'Dragon Tear', cost: 3, needsTribe: 'dragons', text: 'Get a random Dragon. End of Turn: Get another.',
    onGain: (g, p) => gainNew(g, p, randomOfTribe(g, p, 'dragons')),
    endTurn: (g, p) => gainNew(g, p, randomOfTribe(g, p, 'dragons')) },
  { id: 'monster_magic', name: 'Stalagmite', cost: 0, needsTribe: 'monsters', text: 'Whenever you cast a Spell, your Monsters (wherever they are) have +1 Attack this game.',
    onCast: (g, p) => { p.tribeAtk.monsters = (p.tribeAtk.monsters ?? 0) + 1; noteHave(p, 'tribe:monsters', 'Stalagmite', 1, 0); } },
  { id: 'defensive_shell', name: 'Defensive Shell', cost: 1, text: 'The first unit you play each turn gains Bubble.',
    onPlay: (g, p, u) => { if (p.heroMem.shell_turn === g.round) return; p.heroMem.shell_turn = g.round; addKw(u, 'divineShield'); } },
  { id: 'offering', name: 'Offering', cost: 4, text: 'At the end of each turn, give your left-most unit +4/+3. Repeat for each friendly Golden unit.',
    endTurn: (g, p) => {
      const u = p.board[0];
      if (!u) return;
      const n = 1 + p.board.filter((x) => x.golden).length;
      u.atk += 4 * n; u.hp += 3 * n; addEnch(u, 'Offering', 4 * n, 3 * n);
    } },
  { id: 'orange_cab', name: 'Orange Cab', cost: 4, text: 'Get an Amp Cabinet. Your Amp Cabinets are every faction this game.',
    onGain: (g, p) => { gainNew(g, p, 'tom_judith'); cabAllTypes(p); },
    onPlay: (g, p) => cabAllTypes(p), startTurn: (g, p) => cabAllTypes(p), endTurn: (g, p) => cabAllTypes(p) },
  { id: 'pumpkin_kind', name: 'Pumpkin', cost: 0, suits: 'brambor', text: 'Get a 1/1 Brambor Pumpkin that gains the Deathrattle of any other friendly unit that dies in combat.',
    onGain: (g, p) => gainNew(g, p, 'pumpkin') },
  { id: 'gem_time', name: 'It is Officially Gem Time', cost: 2, greater: true, text: 'Fill your hand with random Gems.',
    onGain: (g, p) => {
      const gems = [...GEMS];
      while (p.hand.length < handLimit(p) && gems.length) gainNew(g, p, pick(g, gems)!);
    } },
  // greater (offered at the start of turn 9)
  { id: 'dont_even_know', name: "I don't even KNOW", cost: 5, greater: true, text: 'Fill your hand with random units.',
    onGain: (g, p) => {
      while (p.hand.length < handLimit(p)) {
        const id = drawFromPool(g, (cid) => def(cid).tier <= p.tier);
        if (!id) break;
        gainNew(g, p, id);
      }
    } },
  { id: 'bannerlords_standard', name: "Bannerguy's Story", cost: 3, greater: true, text: 'End of Turn: Give your units +3/+3.', endTurn: (g, p) => { for (const u of p.board) { u.atk += 3; u.hp += 3; } } },
  { id: 'aegis_charm', name: 'Bubble Charm', cost: 4, greater: true, text: 'Start of Combat: Give your 2 left-most units Bubble.', soc: (c, s) => { for (const u of s.units.slice(0, 2)) addKw(u, 'divineShield'); } },
  { id: 'hourglass_of_plenty', name: 'Guys Comin Up Outta the Woodwork', cost: 4, greater: true, text: 'Avenge (6): Summon a random Deathrattle unit.',
    onFriendlyDeath: (c, s) => {
      if (!heroAvenge(s, 'hourglass_of_plenty', 6)) return;
      const ids = Object.keys(c.g.pool).filter((id) => EFFECTS[id]?.deathrattle && !def(id).token && def(id).tier <= s.owner.tier);
      const id = pick(c.g, ids);
      if (id && c.spawn(s, id, false, s.units.length)) c.snap('trigger', { note: `${trinketDef('hourglass_of_plenty').name}: Summon ${def(id).name}`, noteSide: s.idx });
    } },
  { id: 'new_power', name: 'New Power', cost: 4, greater: true, text: 'Discover a new Hero Power to replace your first one.',
    onGain: (g, p) => {
      const current = p.powers[0] ?? p.hero!;
      const pool = freshPowers(g);
      queuePowerDiscover(g, p, sample(g, pool, 3).map((h) => h.id), p.powers.length > 1 ? `New Power: Choose a Hero Power to replace ${heroDef(current)?.power ?? 'your first one'}` : 'New Power: Choose a Hero Power to replace yours', current);
    } },
  { id: 'another_chance', name: 'Another Chance', cost: 4, greater: true, text: 'The first time you run out of Health, gain 20 Health and 10 Gold.' }, // see endCombat (game.ts)
  { id: 'phoenix_feather', name: 'Fenix Down', cost: 2, greater: true, text: 'Start of Combat: Give your left-most unit Reborn.', soc: (c, s) => { const u = s.units.find((x) => x.hp > 0); if (u) addKw(u, 'reborn'); } },
  { id: 'warlords_horn', name: 'Horn of Horn', cost: 5, greater: true, text: 'Avenge (8): Increase your maximum Gold by 1.',
    onFriendlyDeath: (c, s) => {
      if (!heroAvenge(s, 'warlords_horn', 8)) return;
      if (s.persistent) s.owner.maxGoldBonus += 1;
      c.snap('trigger', { note: `${trinketDef('warlords_horn').name}: +1 maximum Gold`, noteSide: s.idx });
    } },
  { id: 'gravebell', name: "Bell o' the Grave", cost: 6, greater: true, text: 'Your Deathrattles trigger an extra time.' },
  { id: 'golden_lantern', name: 'Golden Brass', cost: 6, greater: true, text: 'Every third End of Turn: Make a random non-Golden unit in your army Golden.',
    endTurn: (g, p) => { if (everyOther(p, 'golden_lantern', 3)) makeGolden(g, p); },
    progress: (p) => `${p.heroMem.t_golden_lantern ?? 0}/3` },
  { id: 'crown_of_echoes', name: 'Double Crown: Fusion', cost: 5, greater: true, text: 'Your Arrive effects trigger an extra time.' },
  { id: 'monster_kibble', name: 'Monster Kibble', cost: 4, greater: true, needsTribe: 'monsters', text: 'Whenever a friendly Monster attacks, give it +4 Attack and improve this.',
    onAttack: (c, s, a) => {
      if (!isTribe(a, 'monsters')) return;
      const n = s.owner.heroMem.kibble ?? 4;
      a.atk += n;
      if (s.persistent) s.owner.heroMem.kibble = n + 1;
      c.snap('trigger', { source: a.id, note: `Monster Kibble: +${n} Attack` });
    },
    progress: (p) => `+${p.heroMem.kibble ?? 4}` },
  { id: 'eggstravaganza', name: 'Life of Egg', cost: 0, greater: true, needsTribe: 'dragons', text: 'End of Turn: Play one Crystal Egg on one unit of each faction.',
    endTurn: (g, p) => {
      for (const u of onePerFaction(g, p.board)) playEggs({ g, p, self: u, m: 1, board: p.board }, u, 1);
    } },
  { id: 'creature_of_egg', name: 'Creature of Egg', cost: 7, greater: true, needsTribe: 'dragons', text: 'When a friendly Dragon dies, summon an Egg Monster with the stats its Crystal Eggs gave it.',
    onFriendlyDeath: (c, s, dead) => {
      if (!dead || !isTribe(dead, 'dragons')) return;
      const a = dead.mem.eggA ?? 0, h = dead.mem.eggH ?? 0;
      if (a <= 0 && h <= 0) return;
      const m = c.spawn(s, 'egg_monster', false, Math.min(s.units.indexOf(dead) + 1, s.units.length));
      if (!m) return;
      m.atk = Math.max(0, a); m.hp = Math.max(1, h);
      c.snap('trigger', { source: m.id, note: `Creature of Egg: an Egg Monster (${m.atk}/${m.hp})` });
    } },
  { id: 'casio_timewatch', name: 'Casio Timewatch', cost: 5, greater: true, text: 'Start of Combat: Give each of your units Health equal to half its Attack.',
    soc: (c, s) => { for (const u of s.units) if (u.hp > 0) u.hp += Math.floor(u.atk / 2); } },
  { id: 'sack_of_potatoes', name: 'Sack of Potatoes', cost: 2, greater: true, needsTribe: 'brambor', text: 'Get 2 random Brambor. At the start of each turn, get 2 more.',
    onGain: (g, p) => { for (let i = 0; i < 2; i++) gainNew(g, p, randomOfTribe(g, p, 'brambor')); },
    startTurn: (g, p) => { for (let i = 0; i < 2; i++) gainNew(g, p, randomOfTribe(g, p, 'brambor')); } },
  { id: 'arcade_fire', name: 'Arcade Fire', cost: 3, greater: true, text: 'After a friendly unit is Reborn, get a plain copy of it. (3 times per battle.)',
    onReborn: (c, s, r) => {
      if (!s.persistent || def(r.cardId).token) return;
      s.heroAvenge.arcade_fire = (s.heroAvenge.arcade_fire ?? 0) + 1;
      if (s.heroAvenge.arcade_fire > 3) return;
      gainNew(c.g, s.owner, r.cardId);
      c.snap('trigger', { source: r.id, note: `Arcade Fire: get a ${def(r.cardId).name}` });
    } },
  { id: 'gold_compass', name: 'Gold Compass', cost: 0, greater: true, needsTribe: 'azure', text: 'Make the next Azure unit you buy Golden. Gain 5 free Refreshes.',
    onGain: (g, p) => { p.heroMem.gold_compass = (p.heroMem.gold_compass ?? 0) + 1; p.freeRerolls = (p.freeRerolls ?? 0) + 5; } }, // see buy (game.ts)
  { id: 'iron_anvil', name: 'Iron Anvil', cost: 1, suits: 'neutral', greater: true, text: 'Start of Combat: Triple the stats of your Neutral units.',
    // (Neutral only: units of every faction aren't Neutral)
    soc: (c, s) => { for (const u of s.units) if (u.hp > 0 && def(u.cardId).tribe === 'neutral' && !def(u.cardId).allTribes) { u.atk *= 3; u.hp *= 3; } } },
  { id: 'ruuparts_blade', name: "Ruupart's Blade", cost: 2, greater: true, text: 'End of Turn: Trigger all friendly Rallies.',
    endTurn: (g, p) => {
      for (const u of [...p.board]) if (p.board.includes(u)) rallyInTavern(g, p, u);
    } },
  { id: 'strike_from_the_dark', name: 'Strike from the Dark', cost: 6, greater: true, needsTribe: 'cloister',
    text: 'Start of Combat: Give your Cloister units the Attack of the highest-Attack unit in your hand.',
    soc: (c, s) => {
      const p = s.owner;
      const n = Math.max(0, ...p.hand.filter((u) => !isSpell(u)).map((u) => u.atk + ownerBonus(p, u).atk));
      if (!n) return;
      let any = false;
      for (const u of s.units) if (u.hp > 0 && isTribe(u, 'cloister')) { u.atk += n; any = true; }
      if (any) c.snap('trigger', { note: `Strike from the Dark: Cloister units +${n} Attack`, noteSide: s.idx });
    } },
  { id: 'summit_vault', name: 'Secret Guy', cost: 4, greater: true, text: 'Discover two Tier 7 units.',
    onGain: (g, p) => {
      for (let i = 0; i < 2; i++) queueDiscover(g, p, discoverOptions(g, (id) => def(id).tier === 7), `${trinketDef('summit_vault').name}: Discover a Tier 7 unit`);
    } },
];

/** a random unit of a faction, up to your Tier (not one that's every faction) */
function randomOfTribe(g: GameState, p: Player, t: Tribe) {
  return drawFromPool(g, (cid) => isTribe(cid, t) && !def(cid).allTribes && def(cid).tier <= p.tier);
}

/** counts turns for "every N turns" trinkets (default 2); true on every Nth one */
function everyOther(p: Player, id: string, n = 2): boolean {
  const k = `t_${id}`;
  p.heroMem[k] = (p.heroMem[k] ?? 0) + 1;
  if (p.heroMem[k] < n) return false;
  p.heroMem[k] = 0;
  return true;
}

export const LESSER_TRINKET_TURN = 6;
export const GREATER_TRINKET_TURN = 9;

/** a hero's starting Health */
export const heroHealth = (id: string | undefined) => heroDef(id)?.health ?? CONFIG.startHealth;

export function heroDef(id: string | undefined): HeroDef | undefined {
  return HEROES.find((h) => h.id === id);
}
export function trinketDef(id: string): TrinketDef {
  const t = TRINKETS.find((x) => x.id === id);
  if (!t) throw new Error('unknown trinket ' + id);
  return t;
}

function makeGolden(g: GameState, p: Player) {
  const u = pick(g, p.board.filter((x) => !x.golden && !def(x.cardId).token));
  if (!u) return;
  const d = def(u.cardId);
  const gold = makeUnit(g, u.cardId, true);
  gold.atk += u.atk - d.atk;
  gold.hp += u.hp - d.hp;
  gold.kw = [...new Set([...gold.kw, ...u.kw])];
  gold.uid = u.uid;
  gold.mem = { ...u.mem }; // keeps being locked (Commitment), counters and so on
  delete gold.mem.pv; delete gold.mem.pa; // (Turtlepult starts watching it fresh)
  p.board[p.board.indexOf(u)] = gold;
  log(p, `${trinketDef('golden_lantern').name} made ${d.name} Golden!`);
}

export function shopBonus(p: Player): number {
  return powersOf(p).reduce((n, h) => n + (h.shopBonus ?? 0), 0) + p.trinkets.reduce((s, t) => s + (trinketDef(t).shopBonus ?? 0), 0);
}

/** the faction (or Neutral) at least half of your army is, if there is one (two, when it's split evenly); 2 units or more */
export function mainFactions(p: Player): Tribe[] {
  const is = (u: Unit, t: Tribe) => (t === 'neutral' ? def(u.cardId).tribe === 'neutral' && !def(u.cardId).allTribes : isTribe(u, t));
  return ([...ALL_TRIBES, 'neutral'] as Tribe[]).filter((t) => { const n = p.board.filter((u) => is(u, t)).length; return n >= 2 && n * 2 >= p.board.length; });
}

/** Offer a Trinket choice (free: Devotion's). If one is already open, this one waits and comes up after it. */
export function offerTrinkets(g: GameState, p: Player, greater: boolean, free = false) {
  if (anom(g, 'no_trinkets')) return; // (No Trinkets, an Anomaly)
  if (p.trinketOffer) { (p.trinketQueue ??= []).push({ greater, free }); return; }
  p.trinketFree = free;
  const pool = TRINKETS.filter((t) => !!t.greater === greater && !p.trinkets.includes(t.id) && p.tier >= (t.minTier ?? 1) && (!t.needsTribe || g.tribes.includes(t.needsTribe)));
  // the Trinkets of the faction most of your army is are more likely (3 times the weight)
  const mine = mainFactions(p);
  const left = pool.map((t) => { const f = t.needsTribe ?? t.suits; return { id: t.id, w: f && mine.includes(f) ? 3 : 1 }; });
  p.trinketOffer = [];
  while (p.trinketOffer.length < 4 && left.length) {
    let r = rand(g) * left.reduce((n, x) => n + x.w, 0);
    const i = left.findIndex((x) => (r -= x.w) < 0);
    p.trinketOffer.push(left.splice(i < 0 ? left.length - 1 : i, 1)[0].id);
  }
  if (!p.trinketOffer.length) { p.trinketOffer = null; nextTrinketOffer(g, p); } // (none left to offer)
}

/** the open choice is settled: bring up the next one waiting, if any */
function nextTrinketOffer(g: GameState, p: Player) {
  const next = p.trinketQueue?.shift();
  if (next) offerTrinkets(g, p, next.greater, next.free);
}

/** The hero powers a player has (usually one). */
export function powersOf(p: Player): HeroDef[] {
  const ids = p.powers?.length ? p.powers : p.hero ? [p.hero] : [];
  return ids.map((id) => heroDef(id)).filter((h): h is HeroDef => !!h);
}

/** The first active power (what clicking your hero uses), if any. */
export function mainActive(p: Player): HeroDef | undefined {
  return powersOf(p).find((h) => !h.passive);
}

export function powerCost(g: GameState, p: Player, h: HeroDef): number {
  return h.costFn ? h.costFn(g, p) : h.cost ?? 0;
}

export function canUseHeroPower(g: GameState, p: Player, id?: string): boolean {
  const h = id ? heroDef(id) : mainActive(p);
  if (!h || h.passive || !powersOf(p).includes(h) || p.usedPowers.includes(h.id) || p.gold < powerCost(g, p, h)) return false;
  if (h.locked?.(g, p)) return false;
  return h.canUse ? h.canUse(g, p) : true;
}

export function useHeroPower(g: GameState, p: Player, target?: Unit, id?: string): boolean {
  const h = id ? heroDef(id) : mainActive(p);
  if (!h || !canUseHeroPower(g, p, h.id) || !h.use) return false;
  if ((h.target || h.targetShop) && !target) return false;
  if (h.targetShop && target && isSpell(target)) return false; // (Tavern powers take units, not the Spell)
  say(p, () => `> Used ${h.power}${powerCost(g, p, h) ? ` for ${powerCost(g, p, h)} Gold` : ''}${target ? ` on ${logName(target)}` : ''}.`);
  spendGold(g, p, powerCost(g, p, h));
  p.usedPowers.push(h.id);
  heroFx(g, p, h, () => h.use!(g, p, target));
  return true;
}

/** Give a player a hero power (start of game, or discovered). */
export function gainPower(g: GameState, p: Player, id: string, replace?: string) {
  if (!p.powers.length && p.hero) p.powers = [p.hero];
  const i = replace ? p.powers.indexOf(replace) : -1;
  if (i >= 0) p.powers[i] = id;
  else if (!p.powers.includes(id)) p.powers.push(id);
  heroDef(id)?.onGain?.(g, p);
}

/** Hero-power hooks, run for every power the player has. */
/** run a hero-power hook as a visible effect (the UI shows your hero doing it) */
const heroFx = (g: GameState, p: Player, h: HeroDef, fn: () => void) => withFx(g, p, { hero: true, name: h.power }, 'Hero Power', fn);
/** Orange Cab: every Amp Cabinet you have is All Types (marked on the unit, so it holds in battle too) */
function cabAllTypes(p: Player) {
  for (const u of [...p.board, ...p.hand]) if (u.cardId === 'tom_judith') u.mem.allTypes = 1;
}
const trinketFx = (g: GameState, p: Player, t: TrinketDef, fn: () => void) => withFx(g, p, { name: t.name }, 'Trinket', fn);
const trinketsOf = (p: Player) => (p.trinkets ?? []).map((id) => TRINKETS.find((t) => t.id === id)).filter((t): t is TrinketDef => !!t);

export const heroHooks = {
  discount: (p: Player, cardId: string) => powersOf(p).reduce((s, h) => s + (h.discount?.(p, cardId) ?? 0), 0),
  onBuy: (g: GameState, p: Player, u: Unit) => { for (const h of powersOf(p)) if (h.onBuy) heroFx(g, p, h, () => h.onBuy!(g, p, u)); },
  onBuyCard: (g: GameState, p: Player, cardId: string) => { for (const h of powersOf(p)) if (h.onBuyCard) { if (h.quietBuy) h.onBuyCard(g, p, cardId); else heroFx(g, p, h, () => h.onBuyCard!(g, p, cardId)); } },
  onPlay: (g: GameState, p: Player, u: Unit) => {
    for (const h of powersOf(p)) if (h.onPlay) heroFx(g, p, h, () => h.onPlay!(g, p, u));
    for (const t of trinketsOf(p)) if (t.onPlay) trinketFx(g, p, t, () => t.onPlay!(g, p, u));
  },
  onCast: (g: GameState, p: Player) => {
    for (const t of trinketsOf(p)) if (t.onCast) trinketFx(g, p, t, () => t.onCast!(g, p));
  },
  onSell: (g: GameState, p: Player, u: Unit) => { for (const h of powersOf(p)) if (h.onSell) heroFx(g, p, h, () => h.onSell!(g, p, u)); },
  /** extra Arrive triggers from hero powers (each power's battlecryTimes - 1, added up) */
  battlecryExtra: (p: Player, inShop = false) => powersOf(p).reduce((s, h) => s + ((h.battlecryTimes?.(p, inShop) ?? 1) - 1), 0),
  battlecryExtraName: (p: Player, inShop = false) => powersOf(p).find((h) => (h.battlecryTimes?.(p, inShop) ?? 1) > 1)?.power ?? '',
  startTurn: (g: GameState, p: Player) => {
    for (const h of powersOf(p)) if (h.startTurn) heroFx(g, p, h, () => h.startTurn!(g, p));
    for (const t of trinketsOf(p)) if (t.startTurn) trinketFx(g, p, t, () => t.startTurn!(g, p));
  },
  onTierUp: (g: GameState, p: Player) => { for (const h of powersOf(p)) if (h.onTierUp) heroFx(g, p, h, () => h.onTierUp!(g, p)); },
  onSummon: (c: Combat, s: Side, u: CUnit) => { for (const h of powersOf(s.owner)) h.onSummon?.(c, s, u); },
  onFriendlyDeath: (c: Combat, s: Side, dead?: CUnit) => {
    for (const h of powersOf(s.owner)) h.onFriendlyDeath?.(c, s);
    for (const t of trinketsOf(s.owner)) t.onFriendlyDeath?.(c, s, dead);
  },
  onAttack: (c: Combat, s: Side, a: CUnit) => { for (const t of trinketsOf(s.owner)) t.onAttack?.(c, s, a); },
  onReborn: (c: Combat, s: Side, r: CUnit) => { for (const t of trinketsOf(s.owner)) t.onReborn?.(c, s, r); },
};

export function pickTrinket(g: GameState, p: Player, id: string | null): boolean {
  if (!p.trinketOffer) return false;
  if (id === null) {
    say(p, () => `> Took no Trinket (offered ${p.trinketOffer!.map((t) => trinketDef(t).name).join(', ')}).`);
    p.trinketOffer = null;
    p.trinketFree = false;
    nextTrinketOffer(g, p);
    return true;
  }
  if (!p.trinketOffer.includes(id)) return false;
  const t = trinketDef(id);
  const cost = p.trinketFree ? 0 : t.cost; // Devotion's Trinket is free
  if (p.gold < cost) return false;
  say(p, () => `> Took the Trinket ${t.name} for ${cost} Gold (offered ${p.trinketOffer!.map((x) => trinketDef(x).name).join(', ')}).`);
  spendGold(g, p, cost);
  p.trinkets.push(id);
  p.trinketOffer = null;
  p.trinketFree = false;
  t.onGain?.(g, p);
  // Double Thing becomes another copy of your Greater Trinket (which then works twice, gain effect included)
  const dt = p.trinkets.indexOf('double_thing');
  if (t.greater && dt >= 0) {
    p.trinkets[dt] = id;
    log(p, `Double Thing became another ${t.name}!`);
    t.onGain?.(g, p);
  }
  nextTrinketOffer(g, p);
  return true;
}

/** What a unit costs you to buy (hero discounts included). */
export function buyCost(p: Player, cardId?: string): number {
  // a Spell: its own price (Haste costs Health instead: no Gold)
  const off = p.shopDiscount ?? 0; // (Platinum, this turn)
  if (cardId && isSpell(cardId)) { const d = def(cardId); return d.healthCost ? 0 : Math.max(0, (d.cost ?? 0) - off); }
  // Anomalies: First One's Free (the first unit each turn), Revolving Door (2), Penny Market (1)
  if (anom(p, 'free_first') && !p.heroMem?.anomBuys) return 0;
  const base = anom(p, 'shop_churn') ? 2 : anom(p, 'penny_market') ? 1 : CONFIG.buyCost;
  return Math.max(0, base - off - (cardId ? heroHooks.discount(p, cardId) : 0));
}

export function heroEndTurn(g: GameState, p: Player) {
  for (const h of powersOf(p)) if (h.endTurn) heroFx(g, p, h, () => h.endTurn!(g, p));
  for (const t of trinketsOf(p)) if (t.endTurn) trinketFx(g, p, t, () => t.endTurn!(g, p));
}

export function heroSoc(c: Combat, s: Side) {
  for (const h of powersOf(s.owner)) h.soc?.(c, s);
  for (const t of s.owner.trinkets ?? []) trinketDef(t).soc?.(c, s);
}

export const hasTrinket = (p: Player, id: string) => p.trinkets.includes(id);
/** copies of a trinket you have (Double Thing can make a second) */
export const trinketCount = (p: Player, id: string) => (p.trinkets ?? []).filter((t) => t === id).length;
export { effStats };

// hero progress for the effect events (e.g. "Coffee Run 2/5"); kept here so fx.ts doesn't import heroes
fxHooks.heroProgress = (g, p) => powersOf(p).map((h) => { const t = h.progress?.(g, p); return t ? `${h.power} ${t}` : ''; }).filter(Boolean).join(' · ');

/** ' (Used!)' after the text of a "first ... each turn" ability (a unit, Trinket or Anomaly) that has gone off this turn, or
 *  a once-a-match one that's spent; otherwise nothing */
export function usedNote(p: Player | undefined, id: string): string {
  const m = p?.heroMem as Record<string, number> | undefined;
  if (!p || !m) return '';
  const used = id === 'library' ? !!m.gemRound // Julia: your first Gem each turn
    : id === 'defensive_shell' ? !!m.shell_turn
    : id === 'another_chance' ? (m.anotherChanceUsed ?? 0) >= Math.max(1, trinketCount(p, 'another_chance'))
    : id === 'double_first_buy' || id === 'free_first' ? !!m.anomBuys : false;
  return used ? ' (Used!)' : '';
}
