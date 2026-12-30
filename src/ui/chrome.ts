/**
 * Card "chrome": the small card's back (frame ring and stat pockets), the Bubble frame (and its blue wash) and the faction plate, painted into
 * ONE bitmap per look on a shared pixel grid, the card art's own grid (the frame is 66 px; Bubble 70 px; plate 54x13).
 * Each piece used to be its own element, scaled on its own, so their edges met at fractional screen positions and left
 * hairline gaps. One bitmap has no seams inside it: however it is scaled, the pieces stay pixel-exact together.
 *
 * The bitmaps are built once at start-up (a few dozen 70x78 images, at 4x so they scale as softly as the old frame) and
 * handed out by a generated stylesheet keyed on the card's classes (t-<faction>, golden, kw-divineShield, spell, t-all),
 * so a card that gains or loses Bubble mid-battle just changes class and picks the right picture.
 */
import cardSmallUrl from '../assets/ui/card_back.png';
import cardGoldUrl from '../assets/ui/card_back_gold.png';
import spellBackUrl from '../assets/ui/card_small.png';
import bubbleUrl from '../assets/ui/bubble_frame.png';
import plateUrl from '../assets/ui/tribe_plate.png';
import { ALL_TRIBES } from '../engine/core';

/** art px -> bitmap px (the card frames ship at 4x, the plate at 8x read back down to 4x exactly, Bubble at 1x drawn up) */
const S = 4;
/** the chrome canvas, in art px: Bubble's 70x70 box (the card back's own 70x71 picture fills it, the card's 66x66 body
 *  2 px in, its two stat pockets hanging 3 px below), plus the plate under the pockets */
const W = 70, BACK_H = 71;
/** the plate: 54x13, centred, its top 2 px tucked under the stat pockets; its colour window 48x10 at (3,1) */
const PW = 54, PH = 13, PX = (W - PW) / 2, PY = 68;
const H = Math.max(BACK_H, PY + PH);
/** a length in art px as a percentage of the 66 px card (where the HTML on the card is placed) */
const pct = (n: number) => `${((n / 66) * 100).toFixed(4)}%`;
const WIN = { x: 3, y: 1, w: 48, h: 10 };
const WASH = 'rgba(110, 215, 255, 0.12)';

/** each faction's colour (its card plate's) */
export const FACTION: Record<string, string> = {
  neverending: '#8a4fd6', azure: '#2c4fb8', kindred: '#f07cc4', brambor: '#8b5a2b', cloister: '#2f7d4a', alcove: '#f4f1e8', demons: '#e0441c', dragons: '#f47c1c', monsters: '#1b1a1f',
  neutral: '#6b625a', spell: '#c4c6cf',
};
/** All Types: every faction's colour once, in diagonal bands (ordered so neighbours differ; the cream one at the end and the pink one between the
 *  words, clear of the white letters). Each band is BAND art px wide and steps one art px sideways per row, so it's on the plate's own pixel grid. */
const BANDS = ['alcove', 'azure', 'dragons', 'kindred', 'cloister', 'neverending', 'monsters', 'demons', 'brambor'];
const BAND = 6;

function load(src: string) {
  return new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
}
function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w * S; c.height = h * S;
  const x = c.getContext('2d')!; x.imageSmoothingEnabled = false;
  return { c, x };
}

/** the card back with its inside cut out (the dark that joins the centre goes see-through), so the art shows under it */
function ring(img: HTMLImageElement, plain66 = false) {
  const { c, x } = canvas(W, BACK_H);
  // (a Spell has no stats: it keeps the plain 66 px frame, no pockets, 2 px in)
  if (plain66) x.drawImage(img, 2 * S, 2 * S, 66 * S, 66 * S); else x.drawImage(img, 0, 0, W * S, BACK_H * S);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, w = c.width, h = c.height;
  const at = (i: number) => [p[i * 4], p[i * 4 + 1], p[i * 4 + 2]];
  const c0 = at((h >> 1) * w + (w >> 1)), same = (i: number) => { const q = at(i); return Math.abs(q[0] - c0[0]) + Math.abs(q[1] - c0[1]) + Math.abs(q[2] - c0[2]) < 6; };
  const seen = new Uint8Array(w * h), stack = [(h >> 1) * w + (w >> 1)];
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i] || !same(i)) continue;
    seen[i] = 1; p[i * 4 + 3] = 0;
    const X = i % w, Y = (i / w) | 0;
    if (X > 0) stack.push(i - 1); if (X < w - 1) stack.push(i + 1); if (Y > 0) stack.push(i - w); if (Y < h - 1) stack.push(i + w);
  }
  x.putImageData(d, 0, 0);
  return c;
}

/** the frame alone in white, as a mask: its light parts (not the dark lines, nor the pockets the stats sit in) */
function frameMask(r: HTMLCanvasElement) {
  const { c, x } = canvas(W, H);
  x.drawImage(r, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const on = p[i + 3] > 0 && Math.max(p[i], p[i + 1], p[i + 2]) > 75;
    p[i] = p[i + 1] = p[i + 2] = 255; p[i + 3] = on ? 255 : 0;
  }
  x.putImageData(d, 0, 0);
  return c;
}

/** the faction plate as one picture: colour window, then the frame (its shadow row tints the colour) */
function plate(x: CanvasRenderingContext2D, ox: number, oy: number, tribe: string, plateImg: HTMLImageElement) {
  const wx = (ox + WIN.x) * S, wy = (oy + WIN.y) * S, ww = WIN.w * S, wh = WIN.h * S;
  if (tribe === 'all') {
    for (let py = 0; py < WIN.h; py++) for (let px = 0; px < WIN.w; px++) {
      x.fillStyle = FACTION[BANDS[Math.floor((px + py) / BAND) % BANDS.length]];
      x.fillRect(wx + px * S, wy + py * S, S, S);
    }
  } else {
    x.fillStyle = FACTION[tribe] ?? FACTION.neutral;
    x.fillRect(wx, wy, ww, wh);
  }
  x.drawImage(plateImg, ox * S, oy * S, PW * S, PH * S);
}

let css = '';
export async function buildChrome() {
  try {
    const [small, gold, bubble, plateImg, spellBack] = await Promise.all([load(cardSmallUrl), load(cardGoldUrl), load(bubbleUrl), load(plateUrl), load(spellBackUrl)]);
    const rings = { plain: ring(small), gold: ring(gold), spell: ring(spellBack, true) };
    const rules: string[] = [];
    const looks = [...ALL_TRIBES, 'neutral', 'spell', 'all'];
    for (const tribe of looks) {
      // the plate alone, for the large card
      const p = canvas(PW, PH); plate(p.x, 0, 0, tribe, plateImg);
      const sel = tribe === 'spell' ? '.spell' : tribe === 'all' ? '.t-all' : `.t-${tribe}:not(.t-all):not(.spell)`;
      rules.push(`#stage.chrome-on .bigcard${sel} .tribe span { background-image: url(${p.c.toDataURL()}) !important; }`);
      for (const golden of [false, true]) for (const bub of [false, true]) {
        const { c, x } = canvas(W, H);
        // the plate first: the pockets' bottom edge sits over its top edge
        if (tribe !== 'neutral') plate(x, PX, PY, tribe, plateImg);
        x.drawImage(tribe === 'spell' ? rings.spell : golden ? rings.gold : rings.plain, 0, 0);
        if (bub) {
          // (the Bubble frame is drawn on the card back's own 70x71 grid, round its stat pockets)
          x.fillStyle = WASH; x.fillRect(2 * S, 2 * S, (W - 4) * S, (BACK_H - 5) * S);
          x.drawImage(bubble, 0, 0, W * S, BACK_H * S);
        }
        const s = `${sel}${golden ? '.golden' : ':not(.golden)'}${bub ? '.kw-divineShield' : ':not(.kw-divineShield)'}`;
        rules.push(`#stage.chrome-on .card${s} > .chrome { background-image: url(${c.toDataURL()}); }`);
      }
    }
    // the Shop flashing white: only the frames
    for (const [k, sel] of [['plain', ':not(.golden):not(.spell)'], ['gold', '.golden:not(.spell)'], ['spell', '.spell']] as const) {
      const m = `url(${frameMask(rings[k]).toDataURL()})`;
      rules.push(`#stage.chrome-on .card${sel} > .fx-white { -webkit-mask-image: ${m}; mask-image: ${m}; }`);
    }
    // the picture's box, and the faction name over the plate's window, follow from the same numbers
    rules.push(`#stage.chrome-on .card > .chrome, #stage.chrome-on .card > .fx-white { height: ${pct(H)}; }`);
    rules.push(`#stage.chrome-on .card .tribe-plate, #stage.chrome-on .card.small .tribe-plate, #stage.chrome-on .card.large .tribe-plate, #stage.chrome-on .card .tribe-plate.long { top: ${pct(PY - 2)} !important; }`);
    css = rules.join('\n');
    const st = document.createElement('style'); st.id = 'card-chrome'; st.textContent = css;
    document.head.appendChild(st);
    return true;
  } catch { return false; }
}
