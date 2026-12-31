/** Shows what the turn judge makes of each move, for one seat of one game.  node v_look.cjs model.json seed ['{"vHyb":1}'] */
import { readFileSync } from 'fs';
import { newGame, selectHero, endTurn } from '../src/engine/game';
import { EXPERT, setValueTrace } from '../src/engine/ai';
import { setAltValue } from '../src/engine/value';
const [model, seed, x] = process.argv.slice(2);
setAltValue([JSON.parse(readFileSync(model, 'utf8'))]);
const g = newGame(Number(seed)); g.simulateAll = true;
selectHero(g, g.players[0].heroOffer![0]);
for (const p of g.players) { p.human = false; p.bot = { ...EXPERT, x: { ...EXPERT.x } }; }
g.players[3].bot = { ...EXPERT, x: { ...EXPERT.x, vOn: 1, altValue: 1, ...(x ? JSON.parse(x) : {}) } };
setValueTrace((s) => console.log(s));
for (let k = 0; g.phase !== 'over' && k < 80; k++) endTurn(g);
console.log('finished', g.players[3].placement);
