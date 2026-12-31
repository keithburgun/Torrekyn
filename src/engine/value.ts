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
import { valueStore } from './valueStore';
import type { GameState, Keyword, Player } from './types';

const KW: Keyword[] = ['taunt', 'divineShield', 'reborn', 'venomous', 'windfury', 'resilient'];
const N_BASE = 44;
/** scalars, then: army (count), army (stats), hand, Shop: one slot per card each; then hero, Trinkets */
export const V_SCALAR = N_BASE + KW.length + ALL_TRIBES.length;
export let V_CARDS: string[] = [], V_HEROES: string[] = [], V_TRINKETS: string[] = [];
export let V_DIM = 0;
/** the layout a model is trained on: one trained before cards, heroes or Trinkets were added still works (it knows nothing of the new ones) */
export let V_LAYOUT = { scalar: V_SCALAR, cards: V_CARDS, heroes: V_HEROES, trinkets: V_TRINKETS };
let nC = 0, CARD_I = new Map<string, number>(), HERO_I = new Map<string, number>(), TRINKET_I = new Map<string, number>();
let ACC = new Float64Array(0), TOUCHED = new Int32Array(0);
/** set up on first use, not when the file loads: heroes.ts and the bots load each other, so the hero list isn't there yet */
export function vInit() {
  if (V_DIM) return;
  V_CARDS = CARDS.map((d) => d.id).sort(); V_HEROES = HEROES.map((h) => h.id).sort(); V_TRINKETS = TRINKETS.map((t) => t.id).sort();
  nC = V_CARDS.length;
  V_DIM = V_SCALAR + 4 * nC + V_HEROES.length + V_TRINKETS.length;
  CARD_I = new Map(V_CARDS.map((id, k) => [id, k])); HERO_I = new Map(V_HEROES.map((id, k) => [id, k])); TRINKET_I = new Map(V_TRINKETS.map((id, k) => [id, k]));
  V_LAYOUT = { scalar: V_SCALAR, cards: V_CARDS, heroes: V_HEROES, trinkets: V_TRINKETS };
  ACC = new Float64Array(V_DIM); TOUCHED = new Int32Array(V_DIM);
}

/** stats grow into the thousands: on a log scale */
const L = (x: number) => (x > 0 ? Math.log1p(x) / 7 : 0);

// (reused between calls: features() is called thousands of times a turn)
const IDX = new Int32Array(512), VAL = new Float64Array(512);
let N = 0;
export const featIdx = () => IDX.subarray(0, N), featVal = () => VAL.subarray(0, N);

/**
 * The features of player `p` right now, into featIdx()/featVal(). `done`: their turn is over (the Gold left is gone,
 * and the Shop too unless it's frozen).
 */
export function valueFeatures(g: GameState, p: Player, done: boolean): number {
  vInit();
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
type Model = { layers: Layer[]; yMean: number; yStd: number; cards: Set<string> };
type RawLayer = { rows: number; cols: number; b: number[]; w?: number[]; q?: string; scale?: number | number[]; bits?: number };
type Raw = { scalar?: number; cards?: string[]; heroes?: string[]; trinkets?: string[]; yMean?: number; yStd?: number; layers?: RawLayer[] };
/**
 * weights: plain numbers (training files), or integers in base64 (8 or 16 bits) with a scale per layer or per row (the
 * shipped file). The first layer's rows are put where this version's features are: a card the model never saw gets none.
 */
function load(raw: Raw): Model | undefined {
  vInit();
  if (!raw?.layers?.length || raw.scalar !== V_SCALAR || !raw.cards || !raw.heroes || !raw.trinkets) return undefined;
  const layers = raw.layers.map((l) => {
    const w = new Float32Array(l.rows * l.cols);
    if (l.w) w.set(l.w);
    else if (l.q) {
      const bin = atob(l.q), wide = l.bits === 16;
      for (let i = 0; i < w.length; i++) {
        const v = wide ? bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8) : bin.charCodeAt(i);
        const sc = Array.isArray(l.scale) ? l.scale[Math.floor(i / l.cols)] : l.scale ?? 1;
        w[i] = (wide ? (v > 32767 ? v - 65536 : v) : (v > 127 ? v - 256 : v)) * sc;
      }
    }
    return { w, b: Float32Array.from(l.b), rows: l.rows, cols: l.cols };
  });
  const l0 = layers[0], c = l0.cols, mc = raw.cards.length;
  if (l0.rows !== raw.scalar + 4 * mc + raw.heroes.length + raw.trinkets.length) return undefined;
  const w = new Float32Array(V_DIM * c);
  const put = (to: number, from: number) => { if (from >= 0) w.set(l0.w.subarray(from * c, from * c + c), to * c); };
  for (let i = 0; i < V_SCALAR; i++) put(i, i);
  const at = new Map(raw.cards.map((id, i) => [id, i]));
  V_CARDS.forEach((id, i) => { const k = at.get(id); if (k !== undefined) for (let b = 0; b < 4; b++) put(V_SCALAR + b * nC + i, V_SCALAR + b * mc + k); });
  V_HEROES.forEach((id, i) => put(V_SCALAR + 4 * nC + i, V_SCALAR + 4 * mc + raw.heroes!.indexOf(id)));
  V_TRINKETS.forEach((id, i) => { const k = raw.trinkets!.indexOf(id); put(V_SCALAR + 4 * nC + V_HEROES.length + i, k < 0 ? -1 : V_SCALAR + 4 * mc + raw.heroes!.length + k); });
  layers[0] = { w, b: l0.b, rows: V_DIM, cols: c };
  return { yMean: raw.yMean ?? 0, yStd: raw.yStd ?? 1, layers, cards: new Set(raw.cards) };
}
let MAIN: Model | undefined;
let MODEL: Model | undefined;
/** the trained judge (src/data/aiValue.json): set by whoever wants bots to use it (the app, tests), so it's only loaded where it's used */
export const setValueModel = (raw: unknown) => { valueStore.raw = raw; MAIN = undefined; MODEL = undefined; };
/** (unpacked on first use, not when it's set: see vInit) */
const ensure = () => { if (valueStore.raw !== undefined) { MAIN = load(valueStore.raw as Raw); MODEL = MAIN; valueStore.raw = undefined; } };
/** (bot tests) other networks, for bots with the altValue knob (1 = the first) */
let ALT: (Model | undefined)[] = [];
export const setAltValue = (raws: unknown[]) => { ALT = raws.map((r) => load(r as Raw)); };
export const useAltValue = (k: number) => { ensure(); MODEL = k ? ALT[k - 1] ?? MAIN : MAIN; };
export const valueReady = () => { ensure(); return !!MODEL; };
/** false for a card added since the judge was trained: it can't say anything about it */
export const valueKnows = (cardId: string) => !!MODEL?.cards.has(cardId);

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
