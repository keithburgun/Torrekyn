/** Small visual effects shared by the shop and combat. */

import puffArt from '../assets/fx/puff.png';

/**
 * Keith's pixel-art puff of smoke (a 13-frame, 40px sprite sheet), played once, centred on (x, y) in the layer's
 * coordinates. `size` 1 is about 140px across.
 */
export function puff(layer: HTMLElement, x: number, y: number, life = 700, size = 1) {
  life *= 2; // (played at half speed: at full speed the puff was gone before it registered)
  const s = Math.round(140 * size / 40) * 40 || 40; // (whole multiples of the sprite's 40px, so its pixels stay square)
  const d = document.createElement('div');
  d.className = 'fx pixel-puff';
  d.style.left = `${x - s / 2}px`;
  d.style.top = `${y - s / 2}px`;
  d.style.width = d.style.height = `${s}px`;
  d.style.backgroundImage = `url('${puffArt}')`;
  layer.appendChild(d);
  // (a script animation, not CSS: it survives the screen being redrawn under it)
  d.animate([{ backgroundPosition: '0% 0' }, { backgroundPosition: '100% 0' }], { duration: life, easing: 'steps(12, jump-none)', fill: 'forwards' });
  setTimeout(() => d.remove(), life + 60);
}

/**
 * Keith's dust puff (a 9-frame pixel sprite sheet) where a unit lands: played once at the bottom of the card,
 * about as wide as the card. (cx, bottom) is the card's bottom centre, in the layer's coordinates.
 */
export function dust(layer: HTMLElement, cx: number, bottom: number, width: number, life = 600) {
  const d = document.createElement('div');
  d.className = 'fx dust';
  const s = width * 1.25; // the frames have empty margins; the puff itself ends up about card-wide
  d.style.left = `${cx - s / 2}px`;
  d.style.top = `${bottom - s * (29 / 32) + width * 0.1}px`; // the frames' lowest pixels sit a little below the bottom edge
  d.style.width = d.style.height = `${s}px`;
  layer.appendChild(d);
  // (a script animation, not CSS: it survives the screen being redrawn under it, see App.render)
  d.animate([{ backgroundPosition: '0% 0' }, { backgroundPosition: '100% 0' }], { duration: life, easing: 'steps(9, jump-none)', fill: 'forwards' });
  setTimeout(() => d.remove(), life + 60);
}
