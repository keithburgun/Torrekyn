/**
 * The turn judge: a neural network that predicts where a player will finish from everything they have at any moment
 * of their turn: army, hand, Shop, Gold, Tier, Health, hero, Trinkets and how the others are doing. (The army judge,
 * judge.ts, sees only the army.) It learns from bot games in which some moves are made at random (tools/v_gen.ts,
 * tools/v_train.py); a bot with the `vOn` knob then makes the move that leads to the best predicted place (ai.ts).
 *
 * The features here are the training features too (v_gen writes them), so the two can't drift apart.
 */
import { ALL_TRIBES, CARDS, CONFIG, effStats, isSpell, isTribe } from './core';
import { HEROES, TRINKETS } from './heroes';
import type { GameState, Keyword, Player } from './types';
import MODEL_JSON from '../data/aiValue.json';

const KW: Keyword[] = ['taunt', 'divineShield', 'reborn', 'venomous', 'windfury', 'resilient'];
export const V_CARDS: string[] = CARDS.map((d) => d.id).sort();
export const V_HEROES: string[] = HEROES.map((h) => h.id).sort();
export const V_TRINKETS: string[] = TRINKETS.map((t) => t.id).sort();
const N_BASE = 44;
/** scalars, then: army (count), army (stats), hand, Shop: one slot per card each; then hero, Trinkets */
export const V_SCALAR = N_BASE + KW.length + ALL_TRIBES.length;
const nC = V_CARDS.length;
export const V_DIM = V_SCALAR + 4 * nC + V_HEROES.length + V_TRINKETS.length;
const CARD_I = new Map(V_CARDS.map((id, i) => [id, i]));
const HERO_I = new Map(V_HEROES.map((id, i) => [id, i]));
const TRINKET_I = new Map(V_TRINKETS.map((id, i) => [id, i]));
/** what the features are made of: a model trained on other cards, heroes or Trinkets isn't used */
export const V_SHAPE = `${V_SCALAR}|${V_CARDS.join(',')}|${V_HEROES.join(',')}|${V_TRINKETS.join(',')}`;
export function shapeHash(s = V_SHAPE): number { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

/** stats grow into the thousands: on a log scale */
const L = (x: number) => (x > 0 ? Math.log1p(x) / 7 : 0);

// (reused between calls: features() is called thousands of times a turn)
const IDX = new Int32Array(512), VAL = new Float64Array(512);
const ACC = new Float64Array(V_DIM), TOUCHED = new Int32Array(V_DIM);
let N = 0;
export const featIdx = () => IDX.subarray(0, N), featVal = () => VAL.subarray(0, N);

/**
 * The features of player `p` right now, into featIdx()/featVal(). `done`: their turn is over (the Gold left is gone,
 * and the Shop too unless it's frozen).
 */
export function valueFeatures(g: GameState, p: Player, done: boolean): number {
  let nt = 0;
  const add = (i: number, v: number) => { if (!v) return; if (ACC[i] === 0) TOUCHED[nt++] = i; ACC[i] += v; };
  const B = p.board, n = B.length;
  let atk = 0, hp = 0, mA = 0, mH = 0, gold = 0;
  const kws = [0, 0, 0, 0, 0, 0], tribes = ALL_TRIBES.map(() => 0);
  const copies = new Map<string, number>();
  const oC = V_SCALAR, oS = oC + nC, oH = oS + nC, oShop = oH + nC, oHero = oShop + nC, oT = oHero + V_HEROES.length;
  for (let k = 0; k < n; k++) {
    const u = B[k], s = effStats(p, u, 'board', k);
    atk += s.atk; hp += s.hp; if (s.atk > mA) mA = s.atk; if (s.hp > mH) mH = s.hp;
    if (u.golden) gold++; else copies.set(u.cardId, (copies.get(u.cardId) ?? 0) + 1);
    for (let j = 0; j < KW.length; j++) if (s.kw.includes(KW[j])) kws[j]++;
    for (let j = 0; j < ALL_TRIBES.length; j++) if (isTribe(u, ALL_TRIBES[j])) tribes[j]++;
    const ci = CARD_I.get(u.cardId);
    if (ci !== undefined) { add(oC + ci, u.golden ? 2 : 1); add(oS + ci, L(s.atk + s.hp)); }
  }
  let hu = 0, hs = 0;
  for (const u of p.hand) {
    if (isSpell(u)) hs++; else { hu++; if (!u.golden) copies.set(u.cardId, (copies.get(u.cardId) ?? 0) + 1); }
    const ci = CARD_I.get(u.cardId);
    if (ci !== undefined) add(oH + ci, u.golden ? 2 : 1);
  }
  let pairs = 0;
  for (const c of copies.values()) if (c >= 2) pairs++;
  const shop = !done || p.frozen;
  if (shop) for (const u of p.shop) { const ci = CARD_I.get(u.cardId); if (ci !== undefined) add(oShop + ci, 1); }
  // the others still in
  let oHealth = 0, oPower = 0, oTier = 0, above = 0, others = 0;
  for (const o of g.players) {
    if (o === p || o.id === p.id || o.placement || o.health <= 0) continue;
    others++; oHealth += o.health; oTier += o.tier; if (o.health > p.health) above++;
    const ob = o.lastFightBoard ?? o.board;
    for (const u of ob) oPower += u.atk + u.hp;
  }
  if (others) { oHealth /= others; oPower /= others; oTier /= others; }
  const canLevel = p.tier < CONFIG.maxTier;
  const g0 = done ? 0 : p.gold;
  const sum = (r?: Partial<Record<string, number>>) => { let t = 0; if (r) for (const k in r) t += r[k] ?? 0; return t; };
  const sc = [
    g.round / 10, p.tier / 6, p.health / 40, g0 / 10, canLevel ? p.upgradeCost / 10 : 0, canLevel && g0 >= p.upgradeCost ? 1 : 0, done ? 1 : 0, shop && p.frozen ? 1 : 0,
    n / 7, L(atk), L(hp), L(mA), L(mH), gold / 7, pairs / 3, hu / 5, hs / 5, shop ? p.shop.length / 7 : 0, done ? 0 : (p.freeRerolls ?? 0) / 3, p.lostLast ? 1 : 0,
    Math.min(8, p.streak ?? 0) / 5, p.goldNextTurn / 5, others ? oHealth / 40 : 0, L(oPower), others ? above / others : 0, (others + 1) / 8, others ? Math.min(3, (atk + hp) / Math.max(1, oPower)) / 3 : 0,
    others ? oTier / 6 : 0, others ? (p.tier - oTier) / 3 : 0, L(sum(p.tribeAtk) + sum(p.tribeHp)), L(p.alcoveAtkThisTier), L(p.tinkerThisTier), L(p.bannerBonus), L((p.shopBuff ?? []).reduce((t, b) => t + b.a + b.h, 0)),
    L(p.redGemBonus), L((p.eggAtk ?? 0) + (p.eggHp ?? 0)), L((p.beetleAtk ?? 0) + (p.beetleHp ?? 0)), L(p.twinBonus ?? 0), L((p.spellAtk ?? 0) + (p.spellHp ?? 0)), (p.maxGoldBonus ?? 0) / 5,
    p.trinkets.length / 3, Math.min(n, 7 - n) / 3, g.round <= 3 ? 1 : 0, g.round >= 10 ? (g.round - 10) / 10 : 0,
  ];
  N = 0;
  for (let i = 0; i < sc.length; i++) if (sc[i]) { IDX[N] = i; VAL[N++] = sc[i]; }
  for (let j = 0; j < KW.length; j++) if (kws[j]) { IDX[N] = N_BASE + j; VAL[N++] = kws[j] / 7; }
  for (let j = 0; j < tribes.length; j++) if (tribes[j]) { IDX[N] = N_BASE + KW.length + j; VAL[N++] = tribes[j] / 7; }
  const hi = HERO_I.get(p.hero ?? '');
  if (hi !== undefined) add(oHero + hi, 1);
  for (const pw of p.powers) { const k = HERO_I.get(pw); if (k !== undefined && pw !== p.hero) add(oHero + k, 0.5); }
  for (const t of p.trinkets) { const k = TRINKET_I.get(t); if (k !== undefined) add(oT + k, 1); }
  for (let k = 0; k < nt && N < IDX.length; k++) { const i = TOUCHED[k]; IDX[N] = i; VAL[N++] = ACC[i]; ACC[i] = 0; }
  for (let k = 0; k < nt; k++) ACC[TOUCHED[k]] = 0;
  return N;
}

type Layer = { w: Float32Array; b: Float32Array; rows: number; cols: number };
type Model = { layers: Layer[]; yMean: number; yStd: number };
type RawLayer = { rows: number; cols: number; b: number[]; w?: number[]; q?: string; scale?: number };
type Raw = { shape?: number; yMean?: number; yStd?: number; layers?: RawLayer[] };
/** weights: plain numbers (training files), or 16-bit integers in base64 with a scale per layer (the shipped file) */
function load(raw: Raw): Model | undefined {
  if (!raw?.layers?.length || raw.shape !== shapeHash()) return undefined;
  return {
    yMean: raw.yMean ?? 0, yStd: raw.yStd ?? 1,
    layers: raw.layers.map((l) => {
      const w = new Float32Array(l.rows * l.cols);
      if (l.w) w.set(l.w);
      else if (l.q) { const bin = atob(l.q); for (let i = 0; i < w.length; i++) { const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); w[i] = (v > 32767 ? v - 65536 : v) * (l.scale ?? 1); } }
      return { w, b: Float32Array.from(l.b), rows: l.rows, cols: l.cols };
    }),
  };
}
const MAIN = load(MODEL_JSON as unknown as Raw);
let MODEL = MAIN;
/** (bot tests) other networks, for bots with the altValue knob (1 = the first) */
let ALT: (Model | undefined)[] = [];
export const setAltValue = (raws: unknown[]) => { ALT = raws.map((r) => load(r as Raw)); };
export const useAltValue = (k: number) => { MODEL = k ? ALT[k - 1] ?? MAIN : MAIN; };
export const valueReady = () => !!MODEL;

let H1 = new Float32Array(0), H2 = new Float32Array(0);
/** the predicted finishing place (1 = first) from the features last computed */
export function valueOfFeatures(): number {
  const m = MODEL!;
  const [l0, l1, l2] = m.layers;
  // first layer: sparse input (w is [input][hidden], row-major)
  if (H1.length !== l0.cols) H1 = new Float32Array(l0.cols);
  if (H2.length !== l1.cols) H2 = new Float32Array(l1.cols);
  const c0 = l0.cols, w0 = l0.w;
  H1.set(l0.b);
  for (let k = 0; k < N; k++) { const o = IDX[k] * c0, v = VAL[k]; for (let j = 0; j < c0; j++) H1[j] += w0[o + j] * v; }
  const c1 = l1.cols, w1 = l1.w;
  H2.set(l1.b);
  for (let i = 0; i < c0; i++) { const h = H1[i]; if (h > 0) { const o = i * c1; for (let j = 0; j < c1; j++) H2[j] += w1[o + j] * h; } }
  let out = l2.b[0];
  for (let i = 0; i < c1; i++) if (H2[i] > 0) out += l2.w[i] * H2[i];
  return out * m.yStd + m.yMean;
}
/** the predicted finishing place of player `p` right now; NaN without a trained model */
export function valueOf(g: GameState, p: Player, done = false): number {
  if (!MODEL) return NaN;
  valueFeatures(g, p, done);
  return valueOfFeatures();
}
