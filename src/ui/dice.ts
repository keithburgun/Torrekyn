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
  const size = 104;
  const wrap = document.createElement('div');
  wrap.className = 'd6-wrap';
  wrap.style.setProperty('--s', `${size}px`);
  wrap.style.setProperty('--h', `${size / 2}px`);
  wrap.innerHTML = `<div class="d6">${FACES.map((f) => `<div class="d6-face" style="transform:${f.t}">${
    Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[f.n].includes(i) ? 'pip' : ''}"></i>`).join('')}</div>`).join('')}</div>`;
  stage.appendChild(wrap);
  const cube = wrap.firstElementChild as HTMLElement;
  // its path: out of the bottom-right corner, up and over, two bounces, settling just right of centre
  const sx = W - 40, sy = H + 20;
  const ex = W * 0.58, ey = H * 0.5;
  const at = (x: number, y: number, s = 1) => ({ transform: `translate(${x - size / 2}px, ${y - size / 2}px) scale(${s})` });
  const dur = 1300;
  const fly = wrap.animate([
    { ...at(sx, sy, 0.6), offset: 0 },
    { ...at((sx + ex) / 2 + 60, ey - 260, 1.1), offset: 0.38 },
    { ...at(ex + 40, ey, 1), offset: 0.62 },
    { ...at(ex + 18, ey - 70, 1), offset: 0.76 },
    { ...at(ex + 4, ey, 1), offset: 0.88 },
    { ...at(ex, ey - 14, 1), offset: 0.94 },
    { ...at(ex, ey, 1), offset: 1 },
  ], { duration: dur, easing: 'linear', fill: 'forwards' });
  const [rx, ry] = SHOW[n];
  cube.animate([
    { transform: 'rotateX(-35deg) rotateY(25deg) rotateZ(40deg)' },
    { transform: `rotateX(${rx + 720 + 25}deg) rotateY(${ry + 540 - 15}deg) rotateZ(10deg)`, offset: 0.7 },
    { transform: `rotateX(${rx + 720}deg) rotateY(${ry + 720}deg) rotateZ(0deg)` },
  ], { duration: dur, easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'forwards' });
  window.setTimeout(() => sfx.deal(), dur * 0.62);
  window.setTimeout(() => sfx.deal(), dur * 0.88);
  return new Promise((resolve) => {
    window.setTimeout(() => {
      // landed: the number pops, "+N Gold!" floats up, the Gold goes in, then the die fades away
      wrap.classList.add('landed');
      const f = document.createElement('div');
      f.className = 'float-num fx-float gold d6-gold';
      f.textContent = `+${n} Gold!`;
      f.style.left = `${ex}px`;
      f.style.top = `${ey - size / 2 - 10}px`;
      stage.appendChild(f);
      window.setTimeout(() => f.remove(), 1600);
      sfx.buy();
      land();
      window.setTimeout(() => {
        wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: 'forwards' }).finished.then(() => { wrap.remove(); resolve(); }).catch(() => { wrap.remove(); resolve(); });
      }, 900);
    }, dur);
    void fly;
  });
}
