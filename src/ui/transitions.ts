/**
 * Scene transitions. They play on a layer above the stage (same size and position), so the screen
 * underneath can be swapped while it is covered. Tap to hurry them along.
 *  - battleIntro: shop -> battle. The two heroes slam in from top and bottom, "VS", the round banner.
 *  - recruitWipe: battle -> shop. A quick sweep with the next round's number.
 *  - dealCards: title <-> match, and This Match -> Choose Your Hero. Card backs are dealt over the whole window, then carry on off it.
 */
import { esc, heroArt } from './view';
import { sfx } from './sfx';
import back1 from '../assets/ui/deal_back1.png';
import back2 from '../assets/ui/deal_back2.png';

interface Who { hero?: string; name: string; health: number; sub?: string }

function layer(stage: HTMLElement, cls: string) {
  const r = stage.getBoundingClientRect();
  const w = stage.offsetWidth;
  const h = stage.offsetHeight;
  const el = document.createElement('div');
  el.className = `scene-tx ${cls} ${stage.classList.contains('portrait') ? 'portrait' : ''}`;
  el.style.left = `${r.left}px`;
  el.style.top = `${r.top}px`;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  el.style.transform = `scale(${r.width / w})`;
  document.body.appendChild(el);
  return el;
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** wait that can be cut short by a tap */
function waiter(el: HTMLElement) {
  let hurry = false;
  el.addEventListener('pointerdown', () => { hurry = true; el.classList.add('hurry'); });
  return (ms: number) => new Promise<void>((res) => {
    const t0 = performance.now();
    const tick = () => (hurry || performance.now() - t0 >= ms ? res() : requestAnimationFrame(tick));
    tick();
  });
}

/** Shop -> battle. `swap` runs while the screen is fully covered (build the battle scene then). */
export async function battleIntro(stage: HTMLElement, me: Who, opp: Who, round: number, ghost: boolean, swap: () => void) {
  const el = layer(stage, 'battle');
  const wait = waiter(el);
  const side = (w: Who, cls: string, label: string) => `<div class="tx-panel ${cls}"><div class="tx-hero">
    <div class="tx-portrait" style="background-image:url('${heroArt(w.hero)}')"><span class="tx-hp">${Math.max(0, w.health)}</span></div>
    <div class="tx-name"><small>${label}</small>${esc(w.name)}${w.sub ? `<em>${esc(w.sub)}</em>` : ''}</div></div></div>`;
  el.innerHTML = `${side(opp, 'enemy', ghost ? 'Ghost' : 'Opponent')}${side(me, 'mine', 'You')}
    <div class="tx-seam"></div><div class="tx-flash"></div>
    <div class="tx-vs">VS</div><div class="tx-round">Round ${round}</div><div class="tx-go">Battle!</div>`;
  if (reduced()) el.classList.add('instant');
  sfx.battle();
  await wait(440); // panels meet
  stage.classList.add('tx-shake');
  setTimeout(() => stage.classList.remove('tx-shake'), 420);
  await wait(260);
  swap(); // battle scene is built underneath
  await wait(900);
  el.classList.add('out');
  await new Promise((r) => setTimeout(r, reduced() ? 10 : 480));
  el.remove();
}

/** Battle -> shop. `swap` runs while covered (render the shop then). */
export async function recruitWipe(stage: HTMLElement, round: number, swap: () => void) {
  const el = layer(stage, 'recruit');
  const wait = waiter(el);
  el.innerHTML = `<div class="tx-band"><div class="tx-round">Round ${round}</div><div class="tx-go">Recruit</div></div>`;
  if (reduced()) el.classList.add('instant');
  sfx.whoosh();
  await wait(360);
  swap();
  await wait(520);
  el.classList.add('out');
  await new Promise((r) => setTimeout(r, reduced() ? 10 : 380));
  el.remove();
}

// ---------- title <-> match: dealt cards ----------
const BACK_W = 140, BACK_H = 178; // Keith's card backs
/** They're shown at 7/10 of a whole size, where plain pixel scaling would make some pixels fatter than others: each is
 *  first blown up with hard pixels, and that is scaled down smoothly */
const backs = [back1, back2].map((src) => {
  const big = document.createElement('canvas'), i = new Image();
  big.width = BACK_W * 4; big.height = BACK_H * 4;
  i.onload = () => { const c = big.getContext('2d')!; c.imageSmoothingEnabled = false; c.drawImage(i, 0, 0, big.width, big.height); };
  i.src = src;
  return big;
});
let sized: { w: number; h: number; url: string[] } | null = null;
function backsAt(w: number, h: number): string[] {
  const k = Math.min(3, window.devicePixelRatio || 1);
  if (sized?.w === w * k && sized.h === h * k) return sized.url;
  const url = backs.map((b) => {
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d')!;
    x.imageSmoothingQuality = 'high';
    x.drawImage(b, 0, 0, c.width, c.height);
    return c.toDataURL();
  });
  sized = { w: w * k, h: h * k, url };
  return url;
}
/** Do the big scenes play: the dealt cards, the title's entrance, the start of a match? Options > Transitions, on unless
 *  turned off there. (Not the system's "reduce motion": many PCs have it on just to feel quicker, and then none of this was
 *  ever seen. The screen tests that are about something else turn it off: playwright.config.ts) */
export const canDeal = () => {
  try { return localStorage.getItem('torrekin-scenes') !== 'off'; } catch { return true; /* no storage: they play */ }
};
/**
 * Card backs, the two kinds in a checkerboard, are dealt over the game (not the space around it) from left to right;
 * `swap` runs once they cover it (draw the new screen then); they carry on off the right side, and `seen` runs when
 * enough of the new screen shows for its own animations to start. Tap to hurry.
 */
export async function dealCards(stage: HTMLElement, swap: () => void, seen: () => void) {
  const st = stage.getBoundingClientRect(), vw = st.width, vh = st.height;
  const s = 0.7 * Math.max(1, Math.round(Math.min(vw, vh) / 540));
  const w = Math.round(BACK_W * s), h = Math.round(BACK_H * s), lap = Math.ceil(6 * s), sx = w - lap, sy = h - lap; // (overlapping a little, so their cut corners leave no holes)
  const cols = Math.ceil((vw + lap) / sx), rows = Math.ceil((vh + lap) / sy);
  const x0 = Math.round((vw - (cols * sx + lap)) / 2), y0 = Math.round((vh - (rows * sy + lap)) / 2);
  const el = document.createElement('div');
  el.className = 'scene-tx deal';
  el.style.cssText = `left:${st.left}px;top:${st.top}px;width:${vw}px;height:${vh}px`;
  const cards: { c: HTMLElement; n: number; x: number }[] = [], url = backsAt(w, h);
  // (column by column: a card dealt later lies over the ones it passes)
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const card = new Image(), x = x0 + c * sx;
    card.src = url[(r + c) % 2];
    card.draggable = false;
    card.style.cssText = `left:${x}px;top:${y0 + r * sy}px;width:${w}px;height:${h}px`;
    el.appendChild(card);
    cards.push({ c: card, n: (c + r * 0.6) / Math.max(1, cols - 1 + (rows - 1) * 0.6), x });
  }
  await Promise.race([Promise.allSettled(cards.slice(0, rows + 1).map((x) => (x.c as HTMLImageElement).decode())), new Promise((r) => setTimeout(r, 200))]);
  document.body.appendChild(el);
  const wait = waiter(el), SPREAD = 330, FLY = 286;
  let moving: Animation[] = [];
  el.addEventListener('pointerdown', () => moving.forEach((a) => a.finish()));
  const fly = (out: boolean) => {
    moving = cards.map(({ c, n, x }) => {
      const off = `translateX(${out ? vw - x + 10 : -(x + w + 10)}px)`; // in from the left, out to the right
      return c.animate(out ? [{ transform: 'none' }, { transform: off }] : [{ transform: off }, { transform: 'none' }],
        { duration: FLY, delay: n * SPREAD, easing: out ? 'cubic-bezier(.5, 0, .9, .6)' : 'cubic-bezier(.1, .6, .4, 1)', fill: 'both' });
    });
  };
  fly(false);
  for (let i = 0; i < 4; i++) setTimeout(() => sfx.deal(), i * 105);
  // (until the last card has truly landed; a page that isn't being drawn goes on by the clock)
  await Promise.race([Promise.allSettled(moving.map((a) => a.finished)), new Promise((r) => setTimeout(r, SPREAD + FLY + 600))]);
  try { swap(); } finally {
    await wait(100);
    fly(true);
    sfx.whoosh();
    await wait((SPREAD + FLY) * 0.5);
    seen();
    await wait((SPREAD + FLY) * 0.5);
    el.remove();
  }
}

// ---------- quick fades between scenes ----------
/** Fade the stage out to the dark backdrop (resolves when it's dark). Undo with fadeClear. */
export function fadeOut(stage: HTMLElement, ms = 200): Promise<void> {
  if (reduced()) return Promise.resolve();
  stage.style.transition = `opacity ${ms}ms ease-in`;
  stage.style.opacity = '0';
  return new Promise((r) => setTimeout(r, ms));
}
/** Show the stage again at once (call while something covers it, or before fadeIn). */
export function fadeClear(stage: HTMLElement) {
  stage.style.transition = '';
  stage.style.opacity = '';
}
/** Fade the stage in from dark (a new screen appearing). */
export function fadeIn(stage: HTMLElement, ms = 240) {
  fadeClear(stage);
  if (reduced()) return;
  stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: 'ease-out' });
}
