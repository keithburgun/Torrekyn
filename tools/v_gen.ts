/**
 * Games for the turn judge to learn from (src/engine/value.ts): every seat an Expert that makes some moves at random
 * (vRand), with what each had at moments of its turns written out next to where it finished.
 *   node v_gen.cjs out_prefix seconds seed ['{"vRand":0.1}']     (ALTV=model.json: a turn judge for {"vOn":1,"altValue":1})
 * Writes out_prefix.idx (uint16 feature numbers), .val (int16, value x 2048), .row (per moment: uint32 game, uint16
 * how many features, uint8 place, uint8 turn over) and .json (the feature layout).
 */
import { appendFileSync, readFileSync, writeFileSync } from 'fs';
import { newGame, selectHero, endTurn } from '../src/engine/game';
import { EXPERT, setValueSink } from '../src/engine/ai';
import { setAltValue, shapeHash, V_DIM, V_SCALAR } from '../src/engine/value';
const [out, secs, seed, x] = process.argv.slice(2);
const extra = x ? JSON.parse(x) : {};
if (process.env.ALTV) setAltValue(process.env.ALTV.split(',').map((f) => JSON.parse(readFileSync(f, 'utf8'))));
for (const e of ['idx', 'val', 'row']) writeFileSync(`${out}.${e}`, '');
let idx = new Uint16Array(1 << 22), val = new Int16Array(1 << 22), n = 0;
let per: { at: number; k: number; done: boolean }[][] = [];
const rows: number[] = [];
setValueSink((id, i, v, done) => {
  if (n + i.length > idx.length) { const a = new Uint16Array(idx.length * 2); a.set(idx); idx = a; const b = new Int16Array(val.length * 2); b.set(val); val = b; }
  (per[id] ??= []).push({ at: n, k: i.length, done });
  for (let k = 0; k < i.length; k++) { idx[n] = i[k]; val[n++] = Math.max(-32768, Math.min(32767, Math.round(v[k] * 2048))); }
});
let games = 0, moments = 0; const t0 = Date.now();
while (Date.now() - t0 < Number(secs) * 1000) {
  const g = newGame(Number(seed) + games); g.simulateAll = true;
  selectHero(g, g.players[0].heroOffer![Math.floor(Math.random() * 3)]);
  for (const p of g.players) { p.human = false; p.bot = { ...EXPERT, x: { ...EXPERT.x, ...extra } }; }
  n = 0; per = []; rows.length = 0;
  for (let k = 0; g.phase !== 'over' && k < 80; k++) endTurn(g);
  // (written in order of where they sit in idx/val: by player)
  const oi: number[] = [], ov: number[] = [];
  g.players.forEach((p) => {
    for (const m of per[p.id] ?? []) {
      rows.push(games, m.k, p.placement || 1, m.done ? 1 : 0);
      for (let k = 0; k < m.k; k++) { oi.push(idx[m.at + k]); ov.push(val[m.at + k]); }
      moments++;
    }
  });
  const rb = Buffer.alloc(rows.length * 2);
  for (let r = 0; r < rows.length; r += 4) { rb.writeUInt32LE(rows[r], r * 2); rb.writeUInt16LE(rows[r + 1], r * 2 + 4); rb.writeUInt8(rows[r + 2], r * 2 + 6); rb.writeUInt8(rows[r + 3], r * 2 + 7); }
  appendFileSync(`${out}.row`, rb);
  appendFileSync(`${out}.idx`, Buffer.from(Uint16Array.from(oi).buffer));
  appendFileSync(`${out}.val`, Buffer.from(Int16Array.from(ov).buffer));
  games++;
}
writeFileSync(`${out}.json`, JSON.stringify({ games, moments, dim: V_DIM, scalar: V_SCALAR, shape: shapeHash(), extra }));
console.log(`${games} games, ${moments} moments`);
