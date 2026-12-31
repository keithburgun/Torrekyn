/**
 * Bot personas: the rivals you meet. Each has a skill (0 = beginner, 1 = the Expert bot), a play-style
 * quirk, and an Elo rating measured by having them play each other (tests/calibrate.test.ts writes
 * src/data/personaElo.json). See DESIGN_NOTES "Bots and Elo".
 */
import './valueModel';
import learned from '../data/aiLearned.json';
import type { BotProfile, Tribe } from './types';
import { FEATURES, type Feature } from './ai';
import eloData from '../data/personaElo.json';

/**
 * Skill to bot profile. Expert habits switch on as skill rises, most valuable last (so the top personas
 * are the ones that position by simulation and reroll with discipline); below that, evaluation noise and
 * blunders grow, and the weakest also level their Tavern late.
 */
const UNLOCK: Record<Feature, number> = {
  // (0.16.480: the lessons used to come one by one up to skill 0.7, so all but the very best rivals lacked half of them,
  // Trinkets, Refreshing and Spells among them, each worth 20 to 50 Elo. Now every rival from 0.39 up has them all; what
  // sets them apart is how often they slip: noise and blunders below)
  triples: 0.2, hero: 0.25, discover: 0.29, hand: 0.29, tribe: 0.3, value: 0.31, trinkets: 0.32, growth: 0.32, place: 0.32, hold: 0.34,
  freeze: 0.39, econ: 0.39, spend: 0.39, reroll: 0.39, smartsell: 0.39, spells: 0.39,
  level: 0, arrange: 2, simbuy: 2, powerFirst: 2, engine: 2, plans: 2, // level: everyone uses the leveling curve; the others measured no help (DESIGN_NOTES)
};

export function profileForSkill(skill: number): BotProfile {
  // below 0 (the lowest-rated personas only): the same dial carried on down, everything a beginner does wrong, more so
  const s = Math.max(-1.5, Math.min(1, skill));
  const f = Object.fromEntries(FEATURES.map((k) => [k, s >= UNLOCK[k]])) as Record<string, boolean>;
  let x: Record<string, number> = {};
  if (s < 0.45) {
    // beginners level late and never on a whim
    f.level = true;
    const late = Math.round((0.45 - s) * 11);
    if (late) { x.lvl3 = 4 + late; x.lvl4 = 6 + late; x.lvl5 = 8 + late; x.cheap = 0; }
  }
  // beginners also wander off with gold unspent and hang on to weak units
  if (s < 0.5) { x.lazy = +Math.min(0.9, (0.5 - s) * 1.2).toFixed(2); x.keep = +((0.5 - s) * 40).toFixed(1); }
  // (nobody plans whole turns, ai.ts planStep: measured 16 Elo weaker than the usual choices, 0.16.490)
  // the best few have the turn judge (value.ts): it overrules their usual move when another leads somewhere clearly
  // better. The best is the readiest to trust it; the others need a bigger difference (which keeps them apart)
  if (s >= 0.5) { x.vOn = 1; x.vHyb = 2; x.vEdge = +(0.12 + (1 - s) * 0.6).toFixed(3); }
  // only the better bots have the later lessons (0.16.446): measured Trinkets, keeping Gold for a buy after leveling,
  // selling first to afford something better, trusting the learned values more
  if (s < 0.38) x = { spare: 0, sellBuy: 0, trinkM: 0, learnK: 35, lvl3: 4, lvl6: 11, spellMin: 4, econK: 1.6, growthK: 0.6, ...x };
  // Tier 2 on turn 2, whatever their appetite for leveling: all but the beginners know it
  if (s >= 0.15) x.tier2 = 0.95;
  // below 0: some turns they don't shop at all
  if (s < 0) x.idle = +Math.min(1, -s * 0.66).toFixed(2);
  return { noise: +(3 * (1 - s) ** 2).toFixed(3), blunder: +Math.min(0.9, 0.3 * (1 - s) ** 2).toFixed(3), f, x };
}

export interface Persona {
  id: string;
  /** username shown in game */
  name: string;
  skill: number;
  /** one line shown when you look at them */
  style: string;
  /** play-style quirks layered on the skill profile */
  quirk?: { tribe?: Tribe; x?: Record<string, number>; f?: Partial<Record<Feature, boolean>> };
  /** favourite factions, most liked first (a slight lean when buying) */
  favs?: Tribe[];
  /** chance to level up when it means to and it costs 4 Gold (see BotProfile.tech); not used from skill 0.5 up */
  tech?: number;
  /** the low-rated personas: their skill is used as it is (no SKILL_FLOOR), and goes below 0 */
  raw?: boolean;
  /** free stats (the stronger bots): see BotProfile.bonus */
  bonus?: number;
}

export const PERSONAS: Persona[] = [
  // best first
  { id: 'norikajims', name: 'norikajims', skill: 1, raw: true, bonus: 20.8, style: 'Plays like the house always wins. Because it does.', favs: ['dragons', 'demons', 'cloister'], tech: 0.8 },
  { id: 'sturmjurglers', name: 'sturmJurglers', skill: 0.65, raw: true, bonus: 16, style: 'Will sell their grandmother for a triple.', quirk: { x: { trip2: 110, trip1: 12 } }, favs: ['monsters', 'alcove', 'azure'], tech: 0.65 },
  { id: 'mint', name: 'mint', skill: 0.5, raw: true, bonus: 12, style: 'Thinks about positioning more than is healthy.', favs: ['cloister', 'azure', 'kindred'], tech: 0.75 },
  { id: 'robodavids', name: 'robodavids_', skill: 0.43, raw: true, bonus: 7.6, style: 'Never met a Refresh button they didn\'t like.', quirk: { x: { rrFull: 45, rrOpen: 14 } }, favs: ['demons', 'alcove', 'dragons'], tech: 0.55 },
  { id: 'urchidscrawley', name: 'UrchidScrawley', skill: 0.55, raw: true, bonus: 14.4, style: 'Steady, sensible, a little smug about it.', favs: ['kindred', 'azure', 'brambor'], tech: 0.7 },
  { id: 'jjessicasax', name: 'jjessica_sax', skill: 0.44, raw: true, bonus: 10.8, style: 'Reads every card. Twice.', favs: ['azure', 'neverending', 'cloister'], tech: 0.7 },
  { id: 'dbrenners', name: 'D.brenners', skill: 0.4, raw: true, bonus: 9.6, style: 'Never first, never last, always fine.', favs: ['brambor', 'kindred', 'demons'], tech: 0.65 },
  { id: 'rothazar08', name: 'Rothazar08', skill: 0.44, raw: true, bonus: 6.4, style: 'Plays Neverending whenever it shows up.', quirk: { tribe: 'neverending' }, favs: ['neverending', 'monsters', 'dragons'], tech: 0.6 },
  { id: 'bogman', name: 'BOGMAN_', skill: 0.39, raw: true, bonus: 6, style: 'Brambor or bust. Usually bust.', quirk: { tribe: 'brambor' }, favs: ['brambor', 'monsters', 'alcove'], tech: 0.55 },
  { id: 'dirchgavels', name: 'dirch-gavels-dds', skill: 0.32, raw: true, bonus: 3.6, style: 'Levels up fast and asks questions later.', quirk: { x: { lvl3: 4, lvl4: 6, lvl5: 8 } }, favs: ['dragons', 'azure', 'demons'], tech: 0.95 },
  { id: 'fhowitt', name: 's.suugyomatsu', skill: 0.34, raw: true, bonus: 4.8, style: 'Confident. Unclear why.', favs: ['demons', 'dragons', 'cloister'], tech: 0.85 },
  { id: 'orbath', name: 'orbath', skill: 0.3, raw: true, bonus: 3.1, style: 'Kindred forever.', quirk: { tribe: 'kindred' }, favs: ['kindred', 'brambor', 'azure'], tech: 0.6 },
  { id: 'chocadillydoo', name: 'chocadillydoo', skill: 0.31, raw: true, bonus: 3, style: 'Clicks fast. Thinks later.', favs: ['alcove', 'monsters', 'neverending'], tech: 0.8 },
  { id: 'vivi001', name: 'vivi_001', skill: 0.03, raw: true, style: 'Sure this strategy will work eventually.', favs: ['cloister', 'kindred', 'dragons'], tech: 0.5 },
  { id: 'mintyclyve', name: 'mintyclyve', skill: 0.26, raw: true, bonus: 1.28, style: 'Here for the art.', favs: ['azure', 'cloister', 'alcove'], tech: 0.55 },
  { id: 'bunnihooligan', name: 'bunnihooligan', skill: 0.17, raw: true, bonus: 0.8, style: 'Just happy to be here.', favs: ['kindred', 'brambor', 'monsters'], tech: 0.6 },
  // the low-rated ladder (raw skill, down to about 500 Elo)
  { id: 'cornsnale', name: 'Cornsnale614669', skill: 0.0, raw: true, style: 'Slow and steady. Mostly slow.', favs: ['brambor', 'kindred', 'cloister'], tech: 0.5 },
  { id: 'markus', name: 'KITT', skill: -0.15, raw: true, style: 'TYPES LIKE THIS. PLAYS LIKE IT TOO.', favs: ['alcove', 'demons', 'dragons'], tech: 0.75 },
  { id: 'james', name: 'James_', skill: -0.2, raw: true, style: 'Was going to read the cards. Maybe next game.', favs: ['monsters', 'dragons', 'demons'], tech: 0.65 },
  { id: 'cloud99', name: 'Cloud99', skill: -0.43, raw: true, style: 'Not interested in your strategy.', favs: ['neverending', 'alcove', 'azure'], tech: 0.6 },
  { id: 'tifa', name: 'tifa', skill: -0.55, raw: true, style: 'Punches above her weight. Sometimes.', favs: ['monsters', 'kindred', 'alcove'], tech: 0.7 },
  { id: 'aerith', name: 'Aerith', skill: -0.68, raw: true, style: 'Picks whatever has the prettiest art.', favs: ['cloister', 'azure', 'brambor'], tech: 0.6 },
  { id: 'sephiroth', name: 'sephiroth', skill: -0.75, raw: true, style: 'Dramatic entrances. Early exits.', favs: ['neverending', 'demons', 'dragons'], tech: 0.85 },
  { id: 'douglas', name: 'douglas', skill: -0.92, raw: true, style: 'Thought this was a different game.', favs: ['alcove', 'brambor', 'monsters'], tech: 0.5 },
  { id: 'armandaxe', name: 'Armand_AXE', skill: -1.15, raw: true, style: 'Swings first. Shops never.', favs: ['monsters', 'demons', 'dragons'], tech: 0.9 },
  { id: 'michiruyamane', name: 'michiruYamane', skill: -1.3, raw: true, style: 'Mostly here for the music.', favs: ['azure', 'kindred', 'neverending'], tech: 0.55 },
  { id: 'yokokanno', name: 'yokokanno', skill: -1.4, raw: true, style: 'Improvising. Loudly.', favs: ['demons', 'alcove', 'azure'], tech: 0.75 },
  { id: 'soyooka', name: 'SOYO_OKA!', skill: -1.5, raw: true, style: 'Every game is a first game!', favs: ['kindred', 'dragons', 'cloister'], tech: 0.6 },
];

/** The better rivals choose their hero as you do, from three: the one that has worked out best for bots, give or take
 *  (so it isn't always the same few). The others play whichever they're dealt. */
export const picksHero = (per: Persona) => per.skill >= 0.35;
export function pickHero(offer: string[], rnd: () => number): string {
  const worth = (learned as { powers?: Record<string, number> }).powers ?? {};
  const w = offer.map((h) => Math.exp(-(worth[h] ?? 0) / 0.15));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < offer.length; i++) if ((r -= w[i]) <= 0) return offer[i];
  return offer[offer.length - 1];
}

export function personaById(id: string | undefined): Persona | undefined {
  return PERSONAS.find((p) => p.id === id);
}

/**
 * Even the weakest persona plays with this much skill: below it the bots barely build an army at all, which made
 * a new player's first lobbies (always the weakest bots) far too easy.
 */
export const SKILL_FLOOR = 0.35;

/** The bot profile a persona plays with (skill profile plus quirks). */
export function personaProfile(per: Persona): BotProfile {
  const b = profileForSkill(per.raw ? per.skill : SKILL_FLOOR + (1 - SKILL_FLOOR) * per.skill);
  if (per.quirk?.x) b.x = { ...b.x, ...per.quirk.x };
  if (per.quirk?.f) b.f = { ...b.f, ...per.quirk.f };
  if (per.quirk?.tribe) b.tribe = per.quirk.tribe;
  if (per.favs) b.favs = per.favs;
  // (the best few level by the curve; leveling on a whim measured 4 to 13 Elo worse)
  if (per.tech !== undefined && per.skill < 0.5) b.tech = per.tech;
  if (per.bonus) b.bonus = per.bonus;
  return b;
}

/** measured ratings (calibration run, on the raw scale where the Expert is EXPERT_ELO); falls back to a line from
 *  the skill if missing */
const ELO = eloData as Record<string, number>;
const rawElo = (per: Persona) => ELO[per.id] ?? Math.round(1000 + per.skill * 500);

/** the calibration's anchor: the Expert bot's raw rating */
export const EXPERT_ELO = 1500;

/**
 * The ratings you see run from LADDER_LOW (the weakest bot) to LADDER_HIGH (the Expert): the measured ones,
 * stretched evenly. A gap of N shown points is N / ELO_STRETCH measured ones, so the win-chance formula
 * (rating.ts) divides by 400 x ELO_STRETCH and stays true to how the bots really play.
 */
export const LADDER_LOW = 500, LADDER_HIGH = 2000;
const RAW = PERSONAS.map(rawElo);
const RAW_LO = Math.min(...RAW), RAW_HI = Math.max(...RAW);
export const ELO_STRETCH = (LADDER_HIGH - LADDER_LOW) / Math.max(1, RAW_HI - RAW_LO);
/** a rating on the old (raw) scale, on the shown one */
export const ladderFromRaw = (r: number) => Math.round(LADDER_LOW + (r - RAW_LO) * ELO_STRETCH);
export function personaElo(per: Persona): number {
  return ladderFromRaw(rawElo(per));
}

/**
 * Matchmaking: each rival is drawn from a band around your rating: half of them within 100 points, a quarter
 * from 100 to 250 points away, a quarter from 250 to 500 away. A band with nobody left in it (the top or the
 * bottom of the ladder) widens to the next; failing all of them, the nearest bot left.
 */
export const MATCH_BANDS: [chance: number, from: number, to: number][] = [[0.5, 0, 100], [0.25, 100, 250], [0.25, 250, 500]];
export function matchPersonas(rating: number, n: number, rnd: () => number): Persona[] {
  const left = [...PERSONAS];
  const out: Persona[] = [];
  const dist = (p: Persona) => Math.abs(personaElo(p) - rating);
  while (out.length < n && left.length) {
    let roll = rnd(), b = 0;
    while (b < MATCH_BANDS.length - 1 && (roll -= MATCH_BANDS[b][0]) > 0) b++;
    let pool: Persona[] = [];
    // this band, then wider ones, then narrower ones
    const order = [b, ...MATCH_BANDS.map((_, i) => i).filter((i) => i > b), ...MATCH_BANDS.map((_, i) => i).filter((i) => i < b).reverse()];
    for (const k of order) {
      const [, lo, hi] = MATCH_BANDS[k];
      pool = left.filter((p) => dist(p) >= lo && dist(p) <= hi);
      if (pool.length) break;
    }
    if (!pool.length) pool = [left.reduce((a, p) => (dist(p) < dist(a) ? p : a))];
    const pick = pool[Math.floor(rnd() * pool.length)];
    out.push(pick);
    left.splice(left.indexOf(pick), 1);
  }
  return out;
}
