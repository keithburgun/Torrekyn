/**
 * Daily Challenges: one a day, the same for everyone. The date picks the hero you must play, the factions in the game
 * (usually 5; sometimes 1, sometimes all of them) and one Rule. No Anomalies. To win you must finish 1st.
 */
import { ALL_TRIBES } from './core';
import { HEROES } from './heroes';
import type { Player, Tribe } from './types';

export type DailyRuleId = 'always_t4' | 'hand_1' | 'no_refresh' | 'turns' | 'one_unit' | 'tiny_health';

export interface DailySetup {
  /** the local date it's for, YYYY-MM-DD */
  date: string;
  /** the game's seed: the same Shops and rivals' heroes for everyone that day */
  seed: number;
  hero: string;
  tribes: Tribe[];
  rule: DailyRuleId;
  /** Be #1 in X Turns: X */
  turns?: number;
  /** the rivals' rating (Elo): 1200 to 1800 */
  rating: number;
}

export const DAILY_RULES: Record<DailyRuleId, { name: string; text: (d: { turns?: number }) => string }> = {
  always_t4: { name: 'Always Tier 4', text: () => "Your Shop is Tier 4 from the start, and can't be upgraded." },
  hand_1: { name: 'Hand of 1', text: () => 'You can only hold 1 card in your hand.' },
  no_refresh: { name: 'No Refreshes', text: () => "You can't Refresh the Shop." },
  turns: { name: 'Be #1', text: (d) => `After Turn ${d.turns}, the game ends: have the most Health to win.` },
  one_unit: { name: '1 Unit, 3 Spells', text: () => 'Your Shop always has 1 unit and 3 Spells for sale.' },
  tiny_health: { name: 'Tiny Health', text: () => 'You start with half Health.' },
};
export const dailyRuleName = (d: { rule: DailyRuleId; turns?: number }) => (d.rule === 'turns' ? `Be #1 in ${d.turns} Turns` : DAILY_RULES[d.rule].name);
export const dailyRuleText = (d: { rule: DailyRuleId; turns?: number }) => DAILY_RULES[d.rule].text(d);

/** today's date where you are, YYYY-MM-DD */
export function todayStr(now = new Date()) {
  const z = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${z(now.getMonth() + 1)}-${z(now.getDate())}`;
}

/** a 32-bit hash of a string (FNV-1a) */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** mulberry32: a small seeded generator, kept apart from the game's own */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailySetup(date = todayStr()): DailySetup {
  const r = rng(hash(`torrekyn-daily-${date}`));
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const shuffled = <T,>(xs: T[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // factions: 5 most days; 1 in 10 days just one, 1 in 10 all of them
  const f = r();
  const tribes = f < 0.1 ? [pick(ALL_TRIBES)] : f < 0.2 ? [...ALL_TRIBES] : shuffled(ALL_TRIBES).slice(0, 5);
  const rule = pick(Object.keys(DAILY_RULES) as DailyRuleId[]);
  const turns = rule === 'turns' ? pick([8, 10, 12]) : undefined;
  // a hero that can be in this game (a faction's hero needs that faction)
  const heroes = HEROES.filter((h) => !h.needsTribe || tribes.includes(h.needsTribe));
  const hero = pick(heroes).id;
  // the rivals' rating: one of 1200, 1300 … 1800
  const rating = pick([1200, 1300, 1400, 1500, 1600, 1700, 1800]);
  const seed = hash(`torrekyn-daily-seed-${date}`) & 0x7fffffff;
  return { date, seed, hero, tribes, rule, rating, ...(turns ? { turns } : {}) };
}

/** this player's Daily Challenge Rule (only the human has one) */
export const dailyRule = (p: Player, rule: DailyRuleId) => p.dailyRule === rule;
