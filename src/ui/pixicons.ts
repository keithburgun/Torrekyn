/** Pixel-drawn icons (each run is "x,y,width": one row of solid pixels), drawn in the text's colour at any size.
 * The game's pixel fonts have no arrows, locks or trophies, so these stand in for those characters. */
export const pixSvg = (w: number, h: number, runs: string, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">${runs
  .trim().split(/\s+/).map((r) => { const [x, y, rw = '1'] = r.split(','); return `<rect x="${x}" y="${y}" width="${rw}" height="1"/>`; }).join('')}</svg>`;

const ico = (w: number, h: number, runs: string, flat = false) => pixSvg(w, h, runs, flat ? 'pix-ico flat' : 'pix-ico');
/** the lock: the user's own sprite (src/assets/ui/lock.png), in its own colours */
const LOCK = `<svg class="pix-ico pix-lock" viewBox="0 0 17 18" shape-rendering="crispEdges" aria-hidden="true">${([
    ['#b874bd', '5,0,1 11,0,1 4,1,1 12,1,1 3,2,1 5,2,6 13,2,1 3,3,4 10,3,2 3,4,3 11,4,1 3,5,3 11,5,1 3,6,3 11,6,1 1,7,2 15,7,1 0,8,2 7,8,3 16,8,1 0,9,1 5,9,1 11,9,1 16,9,1 0,10,1 4,10,1 7,10,3 12,10,1 16,10,1 0,11,1 4,11,1 12,11,1 16,11,1 0,12,1 4,12,1 7,12,1 9,12,1 12,12,1 16,12,1 0,13,1 7,13,1 9,13,1 12,13,1 16,13,1 0,14,1 4,14,1 12,14,1 16,14,1 0,15,1 5,15,1 11,15,1 16,15,1 0,16,2 7,16,3 15,16,2 1,17,2 14,17,2'],
    ['#f6eab0', '6,0,2 5,1,6 4,2,1 11,2,2 12,3,2 12,4,2 12,5,2 12,6,2 2,8,5 10,8,5 1,9,4 6,9,5 12,9,4 1,10,3 5,10,2 10,10,2 13,10,3 1,11,3 5,11,1 10,11,2 13,11,3 1,12,3 5,12,2 10,12,2 13,12,3 1,13,6 10,13,2 13,13,3 1,14,3 5,14,2 9,14,3 13,14,3 1,15,3 6,15,5 12,15,4 2,16,3 11,16,4 3,17,11'],
    ['#ffffff', '8,0,3 11,1,1 3,7,12 15,8,1 6,11,1 7,14,1 4,15,1 5,16,2 10,16,1'],
    ['#201f23', '7,11,3 8,12,1 8,13,1 8,14,1']] as const)
  .map(([c, runs]) => `<g fill="${c}">${runs.split(' ').map((r) => { const [x, y, w] = r.split(','); return `<rect x="${x}" y="${y}" width="${w}" height="1"/>`; }).join('')}</g>`).join('')}</svg>`;
/** small icons that sit in a line of text */
export const PIX = {
  arrow: ico(7, 7, '3,0,1 3,1,2 0,2,6 0,3,7 0,4,6 3,5,2 3,6,1'),
  play: ico(4, 7, '0,0,1 0,1,2 0,2,3 0,3,4 0,4,3 0,5,2 0,6,1'),
  back: ico(4, 7, '3,0,1 2,1,2 1,2,3 0,3,4 1,4,3 2,5,2 3,6,1'),
  up: ico(7, 4, '3,0,1 2,1,3 1,2,5 0,3,7', true),
  down: ico(7, 4, '0,0,7 1,1,5 2,2,3 3,3,1', true),
  cross: ico(7, 7, '0,0,2 5,0,2 1,1,2 4,1,2 2,2,3 3,3,1 2,4,3 1,5,2 4,5,2 0,6,2 5,6,2'),
  lock: LOCK,
  trophy: ico(11, 11, '0,0,11 0,1,1 2,1,7 10,1,1 0,2,1 2,2,7 10,2,1 1,3,9 2,4,7 3,5,5 4,6,3 5,7,1 5,8,1 3,9,5 2,10,7'),
  star: ico(9, 9, '4,0,1 4,1,1 3,2,3 0,3,9 1,4,7 2,5,5 2,6,5 1,7,3 5,7,3 1,8,1 7,8,1'),
  bolt: ico(7, 11, '3,0,3 3,1,2 2,2,3 2,3,2 1,4,5 1,5,5 3,6,2 3,7,2 2,8,2 2,9,1 1,10,1'),
  snow: ico(5, 5, '2,0,1 0,1,1 2,1,1 4,1,1 0,2,5 0,3,1 2,3,1 4,3,1 2,4,1'),
  dot: ico(2, 2, '0,0,2 0,1,2'),
};
