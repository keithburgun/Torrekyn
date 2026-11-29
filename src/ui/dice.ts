/**
 * Oren Bark's D6 Potion: a simple 3D die bounces in from the bottom-right corner, tumbles, lands showing the roll,
 * "+N Gold!" floats up from it, and it fades out. A CSS 3D cube (six faces with pips); the stage's own pixel look.
 */
import { sfx } from './sfx';

// which face shows which number, and the cube's final turn that brings that face to the front
const FACES: { n: number; t: string }[] = [
  { n: 1, t: 'translateZ(var(--h))' },
  { n: 6, t: 'rotateY(180deg) translateZ(var(--h))' },
  { n: 3, t: 'rotateY(90deg) translateZ(var(--h))' },
  { n: 4, t: 'rotateY(-90deg) translateZ(var(--h))' },
  { n: 2, t: 'rotateX(90deg) translateZ(var(--h))' },
  { n: 5, t: 'rotateX(-90deg) translateZ(var(--h))' },
];
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
// pips on a 3x3 grid (index 0..8, reading order)
const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** play the roll over the stage; `land` runs when the die settles (then the Gold goes in); resolves when it's gone */
export function rollDie(stage: HTMLElement, n: number, W: number, H: number, land: () => void): Promise<void> {
  const size = 208;
  const wrap = document.createElement('div');
  wrap.className = 'd6-wrap';
  wrap.style.setProperty('--s', `${size}px`);
  wrap.style.setProperty('--h', `${size / 2}px`);
  wrap.innerHTML = `<div class="d6-shadow"></div><div class="d6">${FACES.map((f) => `<div class="d6-face" style="transform:${f.t}">${
    Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[f.n].includes(i) ? 'pip' : ''}"></i>`).join('')}</div>`).join('')}</div>`;
  stage.appendChild(wrap);
  const shadow = wrap.firstElementChild as HTMLElement;
  const cube = wrap.lastElementChild as HTMLElement;
  // Seen from straight above a table: tossed in from the bottom-right corner (high up, so a little bigger), it
  // drops onto the table (10% smaller), bounces three times, each lower and shorter, and comes to rest in the middle.
  // Bigger = higher; it never leaves the screen.
  const m = size * 0.95; // keeps the whole die on screen at its biggest (a tumbling cube reaches past its square)
  const sx = W - m, sy = H - m;
  const ex = W * 0.5, ey = H * 0.47;
  const P = (f: number) => ({ x: sx + (ex - sx) * f, y: sy + (ey - sy) * f }); // how far along the throw
  // [time, distance along, height scale, easing into the next key]: falls (ease-in), rises (ease-out)
  const keys: [number, number, number, string][] = [
    [0.00, 0.00, 1.10, 'ease-in'], // in the air, coming down
    [0.34, 0.62, 1.00, 'ease-out'], // 1st hit
    [0.52, 0.80, 1.045, 'ease-in'],
    [0.68, 0.91, 1.00, 'ease-out'], // 2nd hit
    [0.78, 0.96, 1.015, 'ease-in'],
    [0.86, 0.99, 1.00, 'ease-out'], // 3rd hit
    [1.00, 1.00, 1.00, 'linear'], // slides to rest
  ];
  const dur = 2600;
  wrap.animate(keys.map(([t, f, k, e]) => {
    const p = P(f);
    return { offset: t, easing: e, transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) scale(${k})` };
  }), { duration: dur, fill: 'forwards' });
  wrap.animate([{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1 }], { duration: dur, fill: 'forwards' });
  // its shadow: further off and fainter while it's up in the air
  shadow.animate(keys.map(([t, , k, e]) => {
    const up = (k - 1) * 10; // 0 on the table .. 1 at the start
    return { offset: t, easing: e, transform: `translate(${up * 26}px, ${up * 30}px)`, opacity: String(0.32 - up * 0.14) };
  }), { duration: dur, fill: 'forwards' });
  // the tumble slows at each bounce; it ends flat, the rolled number up
  const [rx, ry] = SHOW[n];
  cube.animate([
    { offset: 0, transform: `rotateX(${rx + 900 + 40}deg) rotateY(${ry + 540 + 30}deg) rotateZ(-160deg)` },
    { offset: 0.34, transform: `rotateX(${rx + 360 + 60}deg) rotateY(${ry + 180 + 25}deg) rotateZ(-40deg)` },
    { offset: 0.68, transform: `rotateX(${rx + 360 + 12}deg) rotateY(${ry + 360 - 8}deg) rotateZ(-8deg)` },
    { offset: 0.86, transform: `rotateX(${rx + 360 + 3}deg) rotateY(${ry + 360 - 2}deg) rotateZ(-2deg)` },
    { offset: 1, transform: `rotateX(${rx + 360}deg) rotateY(${ry + 360}deg) rotateZ(0deg)` },
  ], { duration: dur, easing: 'linear', fill: 'forwards' });
  for (const t of [0.34, 0.68, 0.86]) window.setTimeout(() => sfx.deal(), dur * t);
  return new Promise((resolve) => {
    window.setTimeout(() => {
      // landed: the number pops, "+N Gold!" floats up, the Gold goes in, then the die fades away
      wrap.classList.add('landed');
      const f = document.createElement('div');
      f.className = 'float-num fx-float gold d6-gold';
      f.textContent = `+${n} Gold!`;
      f.style.left = `${ex}px`;
      f.style.top = `${ey - size / 2 - 20}px`;
      stage.appendChild(f);
      window.setTimeout(() => f.remove(), 1600);
      sfx.buy();
      land();
      window.setTimeout(() => {
        wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: 'forwards' }).finished.then(() => { wrap.remove(); resolve(); }).catch(() => { wrap.remove(); resolve(); });
      }, 1200);
    }, dur);
  });
}
