/**
 * Your rating (Elo), kept in this browser. After each game it moves like Battlegrounds MMR: by where you
 * finished and how strong the lobby was. Each rival counts as a head-to-head match (you "won" against
 * everyone you finished above); the expected result against each comes from the usual Elo formula.
 * A fresh save starts at 800, against easier rivals (before 0.16.423: mid-ladder, 1250); the bots run from 500 to the Expert's 2000 (personas.ts LADDER_LOW/HIGH).
 */
import { store } from '../save/store';
import type { GameState } from '../engine/types';
import { onboarding } from './onboarding';
import { ELO_STRETCH, personaById, personaElo } from '../engine/personas';

const KEY = 'torrekin-rating';
export const START_RATING = 1250;
/** a fresh save (onboarding.ts) starts against easier rivals */
export const NEW_PLAYER_RATING = 800;
/** ratings saved before the scale moved down 500 points get shifted once; v4: the ladder stretched to 500-2000 */
const SCALE_VERSION = 4;
/** points at stake per game (split across the 5 rivals); doubled for your first 10 games */
const K = 48;
const PROVISIONAL_GAMES = 10;

export interface RatingState {
  rating: number;
  v?: number;
  games: number;
  peak: number;
  history: { at: number; place: number; delta: number; rating: number }[];
}

export function getRating(): RatingState {
  try {
    const r = store.getJSON<RatingState>(KEY);
    if (r && typeof r.rating === 'number') {
      if (r.v !== SCALE_VERSION) {
        if ((r.v ?? 1) < 2) {
          r.rating -= 500; r.peak -= 500;
          for (const h of r.history) h.rating -= 500;
        }
        // v3: new players started mid-ladder (1400 then); anyone below that moved up to it (the bottom bots got stronger)
        if ((r.v ?? 1) < 3 && r.rating < 1400) { r.rating = 1400; r.peak = Math.max(r.peak, 1400); }
        // v4: the ladder runs 500-2000 now. The old scale had the Expert at 1500 and the weakest bot at 536, and
        // those two are 2000 and 500 now: the same place on the ladder, new numbers
        if ((r.v ?? 1) < 4) {
          const to4 = (x: number) => Math.round(500 + (x - 536) * 1500 / 964);
          r.rating = to4(r.rating); r.peak = to4(r.peak);
          for (const h of r.history) { h.rating = to4(h.rating); h.delta = Math.round(h.delta * 1500 / 964); }
        }
        r.v = SCALE_VERSION;
        save(r);
      }
      return r;
    }
  } catch { /* storage unavailable */ }
  const start = onboarding() ? NEW_PLAYER_RATING : START_RATING;
  return { rating: start, v: SCALE_VERSION, games: 0, peak: start, history: [] };
}

function save(r: RatingState) {
  store.setJSON(KEY, r);
}

/** Debug: set your rating by hand (Options). It decides which bots your next games are against. */
export function setRatingDebug(n: number) {
  const r = getRating();
  r.rating = Math.round(Math.max(300, Math.min(2300, n)));
  r.peak = Math.max(r.peak, r.rating);
  save(r);
}

export const isProvisional = (r: RatingState) => r.games < PROVISIONAL_GAMES;

/** Rating of a seat in the lobby (a persona's measured Elo). */
export function seatRating(g: GameState, id: number): number {
  const p = g.players[id];
  const per = personaById(p.persona);
  return per ? personaElo(per) : 1250;
}

/** Work out the change for this game without saving it. */
export function ratingChange(g: GameState, r = getRating()): { before: number; after: number; delta: number; place: number } {
  const me = g.players[0];
  const place = me.placement || 1;
  let sum = 0;
  for (const o of g.players.slice(1)) {
    const ro = seatRating(g, o.id);
    // rivals still alive when you were knocked out finished above you
    const above = o.alive && !me.alive;
    const s = !above && place < (o.placement || 1) ? 1 : 0;
    const e = 1 / (1 + 10 ** ((ro - r.rating) / (400 * ELO_STRETCH))); // (the shown scale is stretched)
    sum += s - e;
  }
  const k = isProvisional(r) ? K * 2 : K;
  const delta = Math.round((k * ELO_STRETCH * sum) / (g.players.length - 1)); // (points at stake, stretched with the scale)
  return { before: r.rating, after: r.rating + delta, delta, place };
}

/** Apply this game's result once (the game remembers it was rated). */
export function rateGame(g: GameState): ReturnType<typeof ratingChange> | null {
  if (g.rated || g.phase !== 'over') return null;
  const r = getRating();
  const c = ratingChange(g, r);
  r.rating = c.after;
  r.games++;
  r.peak = Math.max(r.peak, r.rating);
  r.history.push({ at: Date.now(), place: c.place, delta: c.delta, rating: c.after });
  if (r.history.length > 50) r.history.shift();
  save(r);
  g.rated = true;
  return c;
}
