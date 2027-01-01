/**
 * The start of a match: your hero comes to the middle of the screen, an iris closes on them and opens on the game;
 * then the players slide in from the left, the buttons from the top and the sides, the Shop is dealt, and
 * "MATCH START!" gives you control. A tap hurries all of it along.
 */
import { sfx } from './sfx';

/** one run of it, over the game: nothing under it can be pressed; a tap finishes whatever is moving */
export class Opening {
  private el = document.createElement('div');
  private canvas = document.createElement('canvas');
  private moving: Animation[] = [];
  private hurry = false;
  constructor(private stage: HTMLElement) {
    this.el.className = 'scene-tx opening-veil';
    const st = stage.getBoundingClientRect();
    this.el.style.cssText = `left:${st.left}px;top:${st.top}px;width:${st.width}px;height:${st.height}px`;
    this.el.appendChild(this.canvas);
    this.el.addEventListener('pointerdown', () => { this.hurry = true; for (const a of this.moving) a.finish(); });
    document.body.appendChild(this.el);
  }
  end() {
    this.el.remove();
    document.getElementById('mute-btn')?.style.removeProperty('visibility'); // (it's kept from screen to screen)
  }
  wait(ms: number) {
    return new Promise<void>((res) => {
      const t0 = performance.now();
      const tick = () => { if (this.hurry || performance.now() - t0 >= ms) { clearInterval(id); res(); } };
      const id = setInterval(tick, 16); // (not by drawn frames: it goes on in a tab that isn't showing)
    });
  }
  private move(el: Element, frames: Keyframe[], o: KeyframeAnimationOptions) {
    const a = el.animate(frames, { fill: 'both', ...o });
    if (this.hurry) a.finish();
    this.moving.push(a);
    return a;
  }
  private centre(el: Element) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; }

  /** the picked hero slides to the middle, twice the size, as everything else on the screen fades; then the iris closes on them */
  async closeOn(card: HTMLElement) {
    const face = card.querySelector<HTMLElement>('.hero-portrait') ?? card;
    const c = this.centre(face), st = this.stage.getBoundingClientRect(), scale = st.width / this.stage.offsetWidth || 1;
    const mid = { x: st.left + st.width / 2, y: st.top + st.height / 2 };
    card.classList.add('picked');
    card.closest('.hero-modal')?.classList.add('picking');
    this.move(face, [{ transform: 'none' }, { transform: `translate(${Math.round((mid.x - c.x) / scale)}px, ${Math.round((mid.y - c.y) / scale)}px) scale(2)` }], { duration: 420, easing: 'cubic-bezier(.3, .8, .3, 1)' });
    await this.wait(460);
    const r = c.r * 2.5;
    await this.iris(mid, null, r, 420);
    await this.wait(260);
    sfx.whoosh();
    await this.iris(mid, r, 0, 200);
  }
  /** the iris opens again, from this spot */
  openFrom(el: Element | null) {
    const c = el ? this.centre(el) : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    return this.iris(c, 0, null, 480).then(() => { this.canvas.style.display = 'none'; });
  }
  /** a round hole in the dark, made of big pixels with a rim; its size goes from one radius to another (null: the whole game) */
  private async iris(at: { x: number; y: number }, from: number | null, to: number | null, ms: number) {
    const st = this.el.getBoundingClientRect(), W = st.width, H = st.height;
    at = { x: at.x - st.left, y: at.y - st.top };
    const px = Math.max(3, Math.round(Math.min(W, H) / 150));
    const w = Math.ceil(W / px), h = Math.ceil(H / px), cv = this.canvas, full = Math.hypot(Math.max(at.x, W - at.x), Math.max(at.y, H - at.y)) + px * 4;
    cv.width = w; cv.height = h;
    cv.style.cssText = `width:${w * px}px;height:${h * px}px`;
    const ctx = cv.getContext('2d')!, a = from ?? full, b = to ?? full, t0 = performance.now();
    const draw = (q: number) => {
      const r = (a + (b - a) * q) / px, cx = at.x / px - 0.5, cy = at.y / px - 0.5;
      ctx.clearRect(0, 0, w, h);
      // row by row: dark, rim, hole, rim, dark
      for (let y = 0; y < h; y++) {
        const dy = y - cy, half = (rr: number) => (rr > Math.abs(dy) ? Math.sqrt(rr * rr - dy * dy) : 0);
        const out = half(r + 2), inn = r >= 1 ? half(r) : 0;
        ctx.fillStyle = '#17151c'; ctx.fillRect(0, y, w, 1);
        if (r >= 1 && out) { ctx.fillStyle = '#af8e5b'; ctx.fillRect(Math.round(cx - out), y, Math.round(2 * out), 1); }
        if (inn) ctx.clearRect(Math.round(cx - inn), y, Math.round(2 * inn), 1);
      }
    };
    for (;;) {
      const q = this.hurry ? 1 : Math.min(1, (performance.now() - t0) / ms);
      draw(to === null ? q * q : 1 - (1 - q) * (1 - q));
      if (q >= 1) return;
      await new Promise<void>((res) => { let done = false; const go = () => { if (!done) { done = true; res(); } }; requestAnimationFrame(go); setTimeout(go, 60); });
    }
  }

  /** show the hidden parts of the Shop screen (styles.css #stage.opening), each sliding in from an edge of the stage */
  private slide(els: HTMLElement[], from: 'left' | 'top' | 'side', each: number, ms: number, sound: () => void) {
    const S = this.stage, st = S.getBoundingClientRect(), k = st.width / S.offsetWidth || 1;
    els.forEach((el, i) => {
      const r = el.getBoundingClientRect(), right = r.left + r.width / 2 > st.left + st.width / 2;
      const d = from === 'top' ? `0px ${-(r.bottom - st.top) / k - 20}px`
        : from === 'left' || !right ? `${-(r.right - st.left) / k - 20}px 0px` : `${(st.right - r.left) / k + 20}px 0px`;
      el.style.visibility = 'visible';
      this.move(el, [{ translate: d }, { translate: '0px 0px' }], { duration: ms, delay: i * each, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' });
      setTimeout(() => { if (!this.hurry) sound(); }, i * each);
    });
    return this.wait(Math.max(0, els.length - 1) * each + ms);
  }
  /** players, top buttons, side buttons; then `deal` (the Shop's cards: says how long it takes); then "MATCH START!" */
  async show(deal: () => number) {
    const all = (q: string) => [...this.stage.querySelectorAll<HTMLElement>(q)];
    await this.slide(all('.leader, .pstrip'), 'left', 0, 120, () => {});
    await this.slide(all('.leader .row, .pstrip .pchip'), 'left', 75, 190, () => sfx.deal());
    await this.slide(all('.tavern-btn, .tavern-keeper').sort((a, b) => a.offsetLeft - b.offsetLeft), 'top', 60, 220, () => {});
    sfx.whoosh();
    await this.slide(all('.turn-label, .end-turn, .side-btn, .gold-bar, .gear, #mute-btn, .tribes-chip'), 'side', 35, 220, () => {});
    await this.wait(deal());
    if (this.hurry) return;
    const b = document.createElement('div');
    b.className = 'ko-banner match-start';
    b.innerHTML = '<b>MATCH START!</b>';
    this.stage.appendChild(b);
    sfx.battle();
    await this.wait(950);
    b.remove();
  }
}
