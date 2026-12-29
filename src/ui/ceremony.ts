/**
 * The triple ceremony (and Slime's change, playSlime): the card you gained lands in your hand as usual, then the three copies are pulled
 * together, all spinning the same way and turning white, and become one Golden card that slows to a stop as
 * the white fades off it (with a "TRIPLE!" banner), then it goes into your hand. Click to hurry it along.
 */
import { CONFIG, def } from '../engine/core';
import type { Keyword } from '../engine/types';
import type { Layout } from './layout';
import { sfx, unitSfx } from './sfx';
import { bigCardHtml, cardHtml, esc } from './view';

interface Pos { x: number; y: number }
/** where a copy was; `gained`: the copy that just arrived (from the shop, or out of nowhere) */
interface Src extends Pos { gained?: boolean; /** the copy as it looks (its own stats); else the plain card */ view?: View }
export interface View { cardId: string; golden: boolean; atk: number; hp: number; kw: Keyword[] }

const wait = (ms: number, skip: { on: boolean }) => new Promise<void>((res) => {
  const t0 = performance.now();
  const tick = () => (skip.on || performance.now() - t0 >= ms ? res() : requestAnimationFrame(tick));
  tick();
});

export async function playTriple(stage: HTMLElement, L: Layout, cardId: string, sources: Src[], golden: View, handEl: HTMLElement | null, tier: number) {
  const d = def(cardId);
  const skip = { on: false };
  const ms = (n: number) => (skip.on ? 1 : n);
  const ov = document.createElement('div');
  ov.className = 'triple-overlay';
  ov.addEventListener('click', () => { skip.on = true; });
  stage.appendChild(ov);
  if (handEl) handEl.style.visibility = 'hidden';

  const cx = L.cx;
  const cy = L.H * 0.43;
  const base: View = { cardId, golden: false, atk: d.atk, hp: d.hp, kw: [...d.keywords] };
  // where the Golden card sits in your hand (the card you just gained lands there first, like any card you gain)
  const handSpot = handEl ? { x: parseFloat(handEl.style.left), y: parseFloat(handEl.style.top) } : { x: cx - L.cardW / 2, y: L.H - L.cardH - 20 };

  const clones = sources.map((s, i) => {
    const tmp = document.createElement('div');
    tmp.innerHTML = cardHtml(s.view ?? base, { zone: 'fx', idx: i, x: s.x, y: s.y, small: L.small });
    const el = tmp.firstElementChild as HTMLElement;
    el.style.zIndex = '2';
    el.style.transition = 'none';
    const white = document.createElement('div');
    white.className = 'whiteout';
    el.appendChild(white);
    ov.appendChild(el);
    return el;
  });

  // 1. the copy you just gained (bought, or added to your hand) arrives in your hand normally
  const gained = sources.map((s, i) => (s.gained ? i : -1)).filter((i) => i >= 0);
  if (gained.length) {
    await Promise.all(gained.map((i) => {
      const el = clones[i];
      const s = sources[i];
      el.style.left = `${handSpot.x}px`;
      el.style.top = `${handSpot.y}px`;
      return el.animate([{ translate: `${s.x - handSpot.x}px ${s.y - handSpot.y}px` }, { translate: '0px 0px' }],
        { duration: ms(380), easing: 'cubic-bezier(.3,.8,.35,1)', fill: 'backwards' }).finished.catch(() => undefined);
    }));
    sfx.deploy();
    await wait(260, skip);
  }

  // 2. the three copies are pulled together, all spinning the same way, faster and faster, turning white
  sfx.tripleCharge();
  const grow = 236 / L.cardW;
  const pull = ms(900);
  await Promise.all(clones.map((el) => {
    const sx = parseFloat(el.style.left) + L.cardW / 2;
    const sy = parseFloat(el.style.top) + L.cardH / 2;
    (el.querySelector('.whiteout') as HTMLElement).animate([{ opacity: 0 }, { opacity: 1 }], { duration: pull, easing: 'ease-in', fill: 'forwards' });
    return el.animate(
      [
        { transform: 'translate(0px, 0px) scale(1)', filter: 'drop-shadow(0 0 0 rgba(255,255,255,0))' },
        { transform: `translate(${cx - sx}px, ${cy - sy}px) scale(${grow})`, filter: 'drop-shadow(0 0 26px #fff)' },
      ],
      { duration: pull, easing: 'cubic-bezier(.55,0,.75,.4)', fill: 'forwards' },
    ).finished.catch(() => undefined);
  }));
  clones.forEach((c) => c.remove());

  // 3. they become one Golden card: still spinning the same way, it slows to a stop as the white fades off it
  await reveal(ov, L, golden, handEl, tier, skip, 'TRIPLE!');
}

/** a Slime in your hand becomes a Golden Tier 5 unit: it comes to the middle of the screen, shakes harder and harder as it
 *  turns white, and it's something else. Then it goes back to your hand. */
export async function playSlime(stage: HTMLElement, L: Layout, slime: View, golden: View, handEl: HTMLElement | null, tier: number) {
  const skip = { on: false };
  const ms = (n: number) => (skip.on ? 1 : n);
  const ov = document.createElement('div');
  ov.className = 'triple-overlay slime-overlay';
  ov.addEventListener('click', () => { skip.on = true; ov.getAnimations({ subtree: true }).forEach((a) => { if (!(a instanceof CSSAnimation)) a.finish(); }); });
  stage.appendChild(ov);
  if (handEl) handEl.style.visibility = 'hidden';
  const { cx, cy, card } = bigCard(L, slime);
  card.classList.add('slime-card');
  const white = card.querySelector('.whiteout') as HTMLElement;
  const from = handCentre(L, handEl);
  ov.appendChild(card);
  // 1. from your hand to the middle
  sfx.whoosh();
  await card.animate(
    [{ transform: `translate(${from.x - cx}px, ${from.y - cy}px) scale(.45)` }, { transform: 'translate(0,0) scale(1)' }],
    { duration: ms(520), easing: 'cubic-bezier(.3,0,.3,1)', fill: 'backwards' },
  ).finished.catch(() => undefined);
  await wait(450, skip);
  // 2. it shakes, harder and harder, turning white
  unitSfx.ability(slime.cardId);
  sfx.tripleCharge();
  const N = 18, shake = Array.from({ length: N + 1 }, (_, i) => {
    const k = i === N ? 0 : (i / N) * (i % 2 ? 1 : -1);
    return { transform: `translate(${(k * 16).toFixed(1)}px, 0) rotate(${(k * 5).toFixed(1)}deg) scale(${(1 + (i / N) * 0.1).toFixed(3)})` };
  });
  white.animate([{ opacity: 0 }, { opacity: 0.15, offset: 0.5 }, { opacity: 1 }], { duration: ms(1000), easing: 'ease-in', fill: 'forwards' });
  await card.animate(shake, { duration: ms(1000), fill: 'forwards' }).finished.catch(() => undefined);
  card.remove();
  // 3. and it's something else
  await reveal(ov, L, golden, handEl, tier, skip);
}

/** a large card in the middle of the screen, with a white sheet over it (see-through for now) */
function bigCard(L: Layout, v: View) {
  const cx = L.cx, cy = L.H * 0.43;
  const card = document.createElement('div');
  card.className = 'triple-card';
  card.style.left = `${cx - 118}px`;
  card.style.top = `${cy - 170}px`;
  card.innerHTML = bigCardHtml(v);
  const cw = document.createElement('div');
  cw.className = 'whiteout';
  (card.firstElementChild as HTMLElement).appendChild(cw);
  return { cx, cy, card };
}
const handCentre = (L: Layout, el: HTMLElement | null) => (el
  ? { x: parseFloat(el.style.left) + el.offsetWidth / 2, y: parseFloat(el.style.top) + el.offsetHeight / 2 } : { x: L.cx, y: L.H - 120 });

/** flash, sparks and the Golden card, which then goes into your hand */
async function reveal(ov: HTMLElement, L: Layout, golden: View, handEl: HTMLElement | null, tier: number, skip: { on: boolean }, title = '') {
  const ms = (n: number) => (skip.on ? 1 : n);
  const { cx, cy, card } = bigCard(L, golden);
  sfx.triple();
  const flash = document.createElement('div');
  flash.className = 'triple-flash';
  flash.style.left = `${cx}px`;
  flash.style.top = `${cy}px`;
  ov.appendChild(flash);
  const rays = document.createElement('div');
  rays.className = 'triple-rays';
  rays.style.left = `${cx}px`;
  rays.style.top = `${cy}px`;
  ov.appendChild(rays);
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('div');
    s.className = 'triple-spark';
    const a = Math.random() * Math.PI * 2;
    const dist = 180 + Math.random() * 260;
    s.style.left = `${cx}px`;
    s.style.top = `${cy}px`;
    s.style.setProperty('--dx', `${Math.cos(a) * dist}px`);
    s.style.setProperty('--dy', `${Math.sin(a) * dist}px`);
    s.style.animationDelay = `${Math.random() * 120}ms`;
    ov.appendChild(s);
  }
  const cw = card.querySelector('.whiteout') as HTMLElement;
  ov.appendChild(card);
  cw.animate([{ opacity: 1 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], { duration: ms(1000), easing: 'ease-out', fill: 'forwards' });

  const banner = document.createElement('div');
  banner.className = 'triple-banner';
  banner.style.left = `${cx}px`;
  banner.style.top = `${cy - 250}px`;
  banner.innerHTML = `${title ? `<div class="tb-big">${title}</div>` : ''}`;
  ov.appendChild(banner);
  const sub = document.createElement('div');
  sub.className = 'triple-sub';
  sub.style.left = `${cx}px`;
  sub.style.top = `${cy + 196}px`;
  sub.innerHTML = `Golden ${esc(def(golden.cardId).name)}<br><span>Play it to Discover a Tier ${Math.min(CONFIG.maxTier, tier + 1)} unit</span>`;
  ov.appendChild(sub);

  await wait(1700, skip);

  // 4. into your hand
  banner.style.opacity = '0';
  sub.style.opacity = '0';
  rays.style.opacity = '0';
  const to = handCentre(L, handEl);
  await card.animate(
    [{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${to.x - cx}px, ${to.y - cy}px) scale(.45)`, opacity: 0.9 }],
    { duration: 520, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' },
  ).finished.catch(() => undefined);
  ov.classList.add('closing');
  if (handEl) {
    handEl.style.visibility = '';
    handEl.classList.add('buff-flash');
  }
  sfx.deploy();
  await wait(260, { on: false });
  ov.remove();
}
