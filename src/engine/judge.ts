/**
 * The army judge: a small neural network, trained on bot-vs-bot games (tests/learn.test.ts JUDGE=1, then
 * tools/train_judge.py), that predicts where a player will finish from their army, Tier, Health and the turn.
 * Bots use it to compare the armies different buys and sells would leave them with (ai.ts).
 *
 * The features here are the training features too (the learn test writes them), so the two can't drift apart.
 */
import { ALL_TRIBES, CARDS, isTribe } from './core';
import type { Keyword, Unit } from './types';
import MODEL_JSON from '../data/aiJudge.json';

const KW: Keyword[] = ['taunt', 'divineShield', 'reborn', 'venomous', 'windfury', 'resilient'];
/** the scalar features, then one count per unit in VOCAB */
export const N_SCALAR = 10 + KW.length + ALL_TRIBES.length;
export const VOCAB: string[] = CARDS.filter((d) => !d.spell).map((d) => d.id).sort();

/** sparse features: [index, value] pairs. `round` is the turn the army fights in. */
export function judgeFeatures(board: Unit[], round: number, tier: number, health: number, vocab = VOCAB_INDEX): [number, number][] {
  const f: [number, number][] = [];
  const n = board.length;
  let atk = 0, hp = 0, mAtk = 0, mHp = 0, gold = 0;
  for (const u of board) { atk += u.atk; hp += u.hp; mAtk = Math.max(mAtk, u.atk); mHp = Math.max(mHp, u.hp); if (u.golden) gold++; }
  const tribes = ALL_TRIBES.map((t) => board.filter((u) => isTribe(u, t)).length);
  const sc = [round / 10, tier / 6, health / 40, n / 7, atk / 60, hp / 80, mAtk / 30, mHp / 40, gold / 7, Math.max(0, ...tribes) / 7,
    ...KW.map((k) => board.filter((u) => u.kw.includes(k)).length / 7), ...tribes.map((c) => c / 7)];
  sc.forEach((v, i) => { if (v) f.push([i, v]); });
  const counts = new Map<number, number>();
  for (const u of board) {
    const i = vocab.get(u.cardId);
    if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + (u.golden ? 2 : 1));
  }
  for (const [i, c] of counts) f.push([N_SCALAR + i, c]);
  return f;
}

type Q8 = { rows: number; cols: number; scale: number; q: string };
type Model = { vocab: string[]; nScalar: number; layers: { w: number[][]; b: number[] }[]; yMean: number; yStd: number };
/** weights are stored as signed bytes (base64) with a scale per layer */
function unpack(w: Q8): number[][] {
  const bin = atob(w.q), out: number[][] = [];
  for (let r = 0; r < w.rows; r++) {
    const row = new Array<number>(w.cols);
    for (let c = 0; c < w.cols; c++) { const b = bin.charCodeAt(r * w.cols + c); row[c] = (b > 127 ? b - 256 : b) * w.scale; }
    out.push(row);
  }
  return out;
}
type Raw = { vocab?: string[]; nScalar?: number; yMean?: number; yStd?: number; layers?: { w: Q8; b: number[] }[] };
const load = (RAW: Raw): Model | undefined => RAW.layers?.length
  ? { vocab: RAW.vocab!, nScalar: RAW.nScalar!, yMean: RAW.yMean!, yStd: RAW.yStd!, layers: RAW.layers.map((l) => ({ w: unpack(l.w), b: l.b })) }
  : undefined;
const MODEL = load(MODEL_JSON as unknown as Raw);
const VOCAB_INDEX = new Map((MODEL?.vocab ?? VOCAB).map((id, i) => [id, i]));
export const judgeReady = () => !!MODEL && MODEL.nScalar === N_SCALAR;

/** predicted finishing place (1 = first) for this army; NaN without a trained model */
export function judge(board: Unit[], round: number, tier: number, health: number): number {
  if (!judgeReady()) return NaN;
  const m = MODEL!;
  // first layer: sparse input (w is [input][hidden])
  const [l0, ...rest] = m.layers;
  let h = l0.b.slice();
  for (const [i, v] of judgeFeatures(board, round, tier, health)) { const row = l0.w[i]; if (row) for (let j = 0; j < h.length; j++) h[j] += row[j] * v; }
  h = h.map((x) => (x > 0 ? x : 0));
  rest.forEach((l, k) => {
    const o = l.b.slice();
    for (let i = 0; i < h.length; i++) { const hi = h[i]; if (hi) { const row = l.w[i]; for (let j = 0; j < o.length; j++) o[j] += row[j] * hi; } }
    h = k < rest.length - 1 ? o.map((x) => (x > 0 ? x : 0)) : o;
  });
  return h[0] * m.yStd + m.yMean;
}
