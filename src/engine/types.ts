export type Tribe =
  | 'neverending' | 'azure' | 'kindred' | 'brambor' | 'cloister' | 'alcove' | 'demons' | 'dragons' | 'monsters' | 'neutral';

/** Doomstrike is used up by its first kill */
export type Keyword = 'taunt' | 'divineShield' | 'reborn' | 'venomous' | 'windfury' | 'resilient';

export const BONUS_KEYWORDS: Keyword[] = ['taunt', 'divineShield', 'reborn', 'venomous', 'windfury'];

export interface CardDef {
  id: string;
  name: string;
  tribe: Tribe;
  tier: number;
  atk: number;
  hp: number;
  text: string;
  goldenText: string;
  keywords: Keyword[];
  token?: boolean;
  /** never shown: the bots' plain stand-in, or (with token) a card taken out of the game, kept so older matches and replays still load (Party Priest) */
  hidden?: boolean;
  /** counts as every tribe (Amalgam, Beast Vine) */
  allTribes?: boolean;
  /** a Spell (like Battlegrounds' Tavern spells): one in the Tavern each Refresh, played from hand, then gone */
  spell?: boolean;
  /** a Spell's price in Gold (in Health instead for `healthCost` ones) */
  cost?: number;
  healthCost?: boolean;
}

/** Anything with stats and keywords: a persistent unit or a combat unit. */
export interface Body {
  cardId: string;
  golden: boolean;
  atk: number;
  hp: number;
  kw: Keyword[];
  mem: Record<string, number>;
}

/** A unit the player owns (shop, hand or board). Stats include permanent buffs. */
export interface Unit extends Body {
  uid: number;
  /** where stats and keywords it gained came from (the zoomed card's "Enchantments" panel): source name and amounts */
  ench?: Ench[];
}
export interface Ench { s: string; a: number; h: number; k?: string[] }


export interface Quest {
  kind: 'devotion' | 'bill';
  have: number;
  need: number;
  reward: number;
}

export interface Discover {
  options: string[]; // card ids, or hero ids when `powers` is set
  /** choosing a Hero Power instead of a card (Abragail) */
  powers?: boolean;
  golden?: boolean;
  /** the unit waits in your hand until your Tavern reaches this tier (Mazrael) */
  unlockTier?: number;
  reason: string;
  /** a Hero Power choice: the power the chosen one replaces */
  replace?: string;
  /** a choice of actual units (from a defeated opponent's army), stats and enchantments kept: options[i] is units[i].cardId */
  units?: Unit[];
}

/**
 * How a bot plays (see ai.ts). Personas are profiles with a name. Every field is optional; missing
 * fields fall back to the Expert bot.
 */
export interface BotProfile {
  /** random noise added to every evaluation (bigger = more mistakes) */
  noise?: number;
  /** chance each turn of an outright blunder (random buy, skipped level, no repositioning) */
  blunder?: number;
  /** feature switches, so each improvement can be measured against the old behaviour */
  f?: Record<string, boolean>;
  /** tuning numbers (see ai.ts `knob`) */
  x?: Record<string, number>;
  /** points added to what it thinks each card is worth (training: tools/es_train.ts) */
  d?: Record<string, number>;
  /** a tribe this bot always goes for when it's in the game (persona quirk) */
  tribe?: Tribe;
  /** favourite factions, most liked first: a slight lean towards their units when buying */
  favs?: Tribe[];
  /** chance to level the Tavern on a turn it means to, when that costs 4 Gold (cheaper: likelier; dearer: less) */
  tech?: number;
  /** free stats: at full strength (from turn 14) its units get up to 1.8 x bonus Attack and Health each End of Turn (game.ts botBonus) */
  bonus?: number;
}

/** three copies that became one Golden card, or (`slime`) a Slime in your hand that became a Golden unit (`cardId`: what it was) */
export interface TripleEvent {
  cardId: string; uids: number[]; goldenUid: number; slime?: { golden: boolean; atk: number; hp: number };
  /** the three as they were, and where (army first, in the order they combine) */
  units?: { zone: 'board' | 'hand'; idx: number; unit: Unit }[];
  /** made by an effect in the Shop (Gold Banner giving the third copy): the screen first shows the effect with the
   *  copies still there (cards drawn one at a time), and only then the three combining */
  staged?: boolean;
}

export interface Player {
  id: number;
  /** bot behaviour; undefined = Expert */
  bot?: BotProfile;
  /** which persona is playing this seat (personas.ts) */
  persona?: string;
  /** effect events waiting to be shown (human only; src/engine/fx.ts) */
  fx?: import('./fx').FxEvent[];
  name: string;
  human: boolean;
  avatar: number;
  health: number;
  /** this game's Anomaly (a copy of GameState.anomaly; see anomalies.ts) */
  anomaly?: string;
  /** a Daily Challenge's Rule (the human's only; see daily.ts) */
  dailyRule?: import('./daily').DailyRuleId;
  /** Gambler's rolls not shown yet (the human's; the screen rolls a die for each, then empties this) */
  dieRolls?: number[];
  /** Gambler's rolls whose effects wait for the screen's die to finish rolling (only when DICE.defer is on: the app) */
  pendingDice?: { uid: number; n: number }[];
  /** your hero's starting Health (Medic counts what's missing from it) */
  maxHealth?: number;
  alive: boolean;
  placement: number;
  tier: number;
  upgradeCost: number;
  gold: number;
  maxGoldBonus: number;
  goldNextTurn: number;
  board: Unit[];
  hand: Unit[];
  shop: Unit[];
  frozen: boolean;
  tribeAtk: Partial<Record<Tribe, number>>;
  /** "your <tribe> units have +N Health for the rest of the game" (Castleabra until 0.16.457; kept for matches saved before): anywhere (army, hand, Tavern, Discovers) */
  tribeHp?: Partial<Record<Tribe, number>>;
  /** Scientist: extra Attack for Alcove units, for the rest of the game (name kept so saved games still load) */
  alcoveAtkThisTier: number;
  /** Tinker: extra stats for Alcove units in the shop, for the rest of the game (name kept so saved games still load) */
  tinkerThisTier: number;
  bannerBonus: number;
  /** Stuffie Magic: extra stats for Kindred units dealt into the Tavern */
  stuffieBonus?: number;
  /** Owls summoned (played or summoned in battle) this game */
  owlsSummoned?: number;
  /** Gold spent this turn (CEO) */
  spentThisTurn?: number;
  /** "units in the Tavern have +X/+Y for the rest of the game", by tribe ('all': every unit) — see addShopBuff */
  shopBuff?: { key: string; src: string; a: number; h: number }[];
  /** Root: each Refresh, this many random Tavern units get +6/+6 */
  rootRefresh?: number;
  /** Ghostmage: extra Attack every Spell you cast on a unit gives */
  spellAtk?: number;
  /** Academic: extra Health every Spell you cast on a unit gives */
  spellHp?: number;
  /** the sources of "your X units have +N" bonuses, by bonus ('tribe:neverending', 'alcove', 'twin'): name -> [atk, hp] */
  haveSrc?: Record<string, Record<string, [number, number]>>;
  /** Spells cast this game */
  spellsCast?: number;
  /** the Spells cast so far, in order (for bot learning) */
  castLog?: string[];
  /** the last Gem this player played from hand (Sunken King) */
  lastGem?: string;
  redGemBonus: number;
  /** Dragons: what every Crystal Egg gives on top of +1/+1, for the rest of the game (Miniboss, Wizened Bird, Planner, Wyvern (id refiner)) */
  eggAtk?: number;
  eggHp?: number;
  /** Platinum: Shop cards cost this much less this turn (reset each turn) */
  shopDiscount?: number;
  /** Monsters: what all your Beetles have on top of 2/2, for the rest of the game (Yip Kite, Desert Peeper, Beetle Ghost, Beetle Boost) */
  beetleAtk?: number;
  beetleHp?: number;
  /** Monsters summoned (or played) this game (T-Rex) */
  monstersSummoned?: number;
  /** (during End of Turn only) the Shop units vacuumed up so far, in order, and how many each Vacuumer (by uid) has had */
  vacuum?: { got: { uid: number; atk: number; hp: number }[]; n: Record<number, number> };
  /** Beetle Basket: Taunt Beetles still waiting for room in your army */
  beetleBasket?: number;
  /** Virus: how many go off at the start of your next battle */
  virus?: number;
  battlecriesThisTurn: number;
  /** Arrive units played this turn (Chaos) */
  battlecryUnitsThisTurn?: number;
  /** Azure units played this game (Privateer) */
  azurePlayed?: number;
  /** Arrives that have happened in the Shop this turn, played or set off (Keeper): Derby Pocket's Coffee Run doubles the first */
  arrivesRunThisTurn?: number;
  battlecriesLastTurn: number;
  battlecriesGame: number;
  /** Refreshes that cost nothing (Gambler) */
  freeRerolls?: number;
  /** Deathrattles triggered this game (WARMECH) */
  deathrattlesGame?: number;
  quests: Quest[];
  discovers: Discover[];
  lastOpponent: number | null;
  lastOpponentBoard: Unit[];
  /** this player's own army at their last fight (public; bots use it to plan) */
  lastFightBoard?: Unit[];
  nextOpponent: number | null;
  favoriteTribe?: Tribe;
  /** bots: the combo this bot has committed to (ai.ts PLANS) */
  plan?: string;
  hero?: string;
  /** hero powers you have (normally just your hero's; Abragail swaps hers for two others) */
  powers: string[];
  /** active hero powers already used this turn */
  usedPowers: string[];
  heroMem: Record<string, number>;
  heroSeeds: number[];
  /** units loaded into Eve Williams' Doom Bauble, fired in the next battle with room (combat.ts fireBaubles) */
  bauble?: Unit[];
  /** lost their most recent battle (Treasure sells for more) */
  lostLast?: boolean;
  /** wins in a row (a loss or a draw ends it) */
  streak?: number;
  /** recent battles, newest last (kept short): who they fought and how it went */
  /** battles this game: won, lost, tied (the game-over screen) */
  record?: { w: number; l: number; d: number };
  history?: { round: number; vs: number; ghost?: boolean; result: 'win' | 'loss' | 'draw'; dmg: number }[];
  /** battles this game against each player (by id; 'ghost' for ghosts): pairings even it out */
  met?: Record<string, number>;
  /** (you) each opponent's army as it was at the start of your last battle with them, kept in the save */
  seenBoards?: Record<number, CombatFrameUnit[]>;
  /** cards gained while the hand was full: they move into the hand as soon as there's room */
  overflow?: Unit[];
  /** times each Gem was improved (Red Gem uses redGemBonus) */
  gemBonus?: Record<string, number>;
  /** Left Twinbot: +X/+X to all your Twinbots for the rest of the game */
  twinBonus?: number;
  heroOffer?: string[];
  trinkets: string[];
  /** the Trinket choice waiting is free (Devotion) */
  trinketFree?: boolean;
  trinketOffer: string[] | null;
  /** Trinket choices waiting their turn (two won at once: the second is offered after the first is settled) */
  trinketQueue?: { greater: boolean; free?: boolean }[];
  /** triples made by the human player (and Slimes that changed), waiting to be celebrated by the UI */
  tripleEvents?: TripleEvent[];
  /** snapshot of the board used when this player is a ghost */
  ghost?: { board: Unit[]; tier: number };
  log: string[];
}

export interface CombatFrameUnit {
  id: number;
  dead?: boolean; // dealt lethal damage, about to be removed
  /** damage past 0 Health (so a 15 damage hit on a 1 Health unit can show -15) */
  over?: number;
  cardId: string;
  golden: boolean;
  atk: number;
  hp: number;
  kw: Keyword[];
  /** the ones of those that wear off after this battle */
  tmp?: Keyword[];
  /** Avenge progress, for units with Avenge */
  avenge?: number;
  /** Intern: extra Gold it sells for */
  sellBonus?: number;
  /** has Rattler's "Deathrattle: Summon a random Tier 1 unit" */
  rattle?: number;
  /** Pumpkin: the Deathrattles it has collected (dr_<cardId>: stacks) */
  drs?: Record<string, number>;
}

/** Visual effects attached to a combat frame (for animation only). */
export interface CombatFx {
  k: 'hit' | 'kill' | 'shield' | 'venom' | 'reborn' | 'summon' | 'gem' | 'splash' | 'frog'; // frog: Airfrog's Deathrattle hops from a dying unit to this one // splash: hit by the attack's spill-over // gem: a Gem played in battle lands on this unit
  to: number;
  from?: number; // source unit id
  fromSide?: 0 | 1; // a hero/trinket on this side caused it
}

export interface CombatFrame {
  kind: 'start' | 'trigger' | 'attack' | 'hit' | 'death' | 'resolve' | 'end';
  sides: [CombatFrameUnit[], CombatFrameUnit[]];
  fx?: CombatFx[];
  attacker?: number;
  target?: number;
  /** an attack whose damage also lands on these units (Tank, Sickle): they're hit at the same moment */
  splash?: number[];
  source?: number;
  /** units whose ability had a part in this (The Tree Man, Deathberry Bush, Vampire...): they flash white */
  flash?: number[];
  note?: string;
  /** what changed for you that no card on screen shows ("Potato Gem improved", "+1 Gold next turn"): floated up in words */
  boons?: string[];
  /** a note from a hero power or trinket: shown at that side's hero, not in the middle */
  noteSide?: 0 | 1;
  /** your hand at this moment (only for your own battles), so cards gained or summoned from it show up */
  hand?: { uid: number; cardId: string; golden: boolean; atk: number; hp: number; kw: Keyword[]; used?: boolean }[]; // used: already summoned into this battle (locked)
}

export interface CombatResult {
  a: number; // player id
  b: number; // player id or -1 for ghost
  ghostOf?: number;
  winner: 0 | 1 | -1; // side index, -1 tie
  damage: number;
  /** what the damage is made of (for showing it): the winner's tier, their surviving units, and extra stars from units (Horseman) */
  /** tier: the base damage (shown as stars on the winner's hero) */
  dmgParts?: { tier: number; perUnit?: number; units: number[]; bonus: number[] };
  /** a draw with both armies still standing (time ran out): the damage each side takes [to a, to b] */
  stalemate?: [number, number];
  /** Another Chance saved the loser of this battle: their Health before it (it went to 0, then back to 10) */
  rescuedFrom?: number;
  /** who Another Chance saved (rescuedFrom is their Health going in) */
  rescuedId?: number;
  frames: CombatFrame[];
}

export interface GameState {
  version: number;
  /** this match's id in Match History (replays) */
  replayId?: string;
  /** the human's rating when the game began (matchmaking; bots' End of Turn bonus) */
  rating?: number;
  seed: number;
  rng: number;
  round: number;
  phase: 'hero' | 'shop' | 'combat' | 'over';
  players: Player[];
  pool: Record<string, number>;
  tribes: Tribe[];
  /** this game's Anomaly, if it has one (anomalies.ts) */
  anomaly?: string;
  /** some games have no Lesser and/or no Greater Trinket offer, for everyone (a 25% chance each) */
  noLesser?: boolean;
  noGreater?: boolean;
  /** factions a new player hasn't unlocked yet (ui/onboarding.ts): not in the game, and not shown as banned */
  locked?: Tribe[];
  /** a Daily Challenge (daily.ts): the date, its hero, Rule and (Be #1) Turn limit */
  daily?: { date: string; hero: string; rule: import('./daily').DailyRuleId; turns?: number };
  /** Common Ground (Anomaly): the Tier 5 units everyone Discovers from */
  sharedT5?: string[];
  nextUid: number;
  lastCombats: CombatResult[];
  deadOrder: number[];
  /** testing only: bots play every seat and the game runs until one player is left */
  simulateAll?: boolean;
  /** the human's rating has been updated for this game */
  rated?: boolean;
}
