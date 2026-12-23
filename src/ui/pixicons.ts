/** Pixel-drawn icons (each run is "x,y,width": one row of solid pixels), drawn in the text's colour at any size.
 * The game's pixel fonts have no arrows, locks or trophies, so these stand in for those characters. */
export const pixSvg = (w: number, h: number, runs: string, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">${runs
  .trim().split(/\s+/).map((r) => { const [x, y, rw = '1'] = r.split(','); return `<rect x="${x}" y="${y}" width="${rw}" height="1"/>`; }).join('')}</svg>`;

const ico = (w: number, h: number, runs: string, flat = false) => pixSvg(w, h, runs, flat ? 'pix-ico flat' : 'pix-ico');
/** small icons that sit in a line of text */
export const PIX = {
  arrow: ico(7, 7, '3,0,1 3,1,2 0,2,6 0,3,7 0,4,6 3,5,2 3,6,1'),
  play: ico(4, 7, '0,0,1 0,1,2 0,2,3 0,3,4 0,4,3 0,5,2 0,6,1'),
  back: ico(4, 7, '3,0,1 2,1,2 1,2,3 0,3,4 1,4,3 2,5,2 3,6,1'),
  up: ico(7, 4, '3,0,1 2,1,3 1,2,5 0,3,7', true),
  down: ico(7, 4, '0,0,7 1,1,5 2,2,3 3,3,1', true),
  cross: ico(7, 7, '0,0,2 5,0,2 1,1,2 4,1,2 2,2,3 3,3,1 2,4,3 1,5,2 4,5,2 0,6,2 5,6,2'),
  lock: ico(9, 10, '2,0,5 1,1,2 6,1,2 1,2,1 7,2,1 1,3,1 7,3,1 0,4,9 0,5,9 0,6,4 5,6,4 0,7,4 5,7,4 0,8,9 0,9,9'),
  trophy: ico(11, 11, '0,0,11 0,1,1 2,1,7 10,1,1 0,2,1 2,2,7 10,2,1 1,3,9 2,4,7 3,5,5 4,6,3 5,7,1 5,8,1 3,9,5 2,10,7'),
  star: ico(9, 9, '4,0,1 4,1,1 3,2,3 0,3,9 1,4,7 2,5,5 2,6,5 1,7,3 5,7,3 1,8,1 7,8,1'),
  bolt: ico(7, 11, '3,0,3 3,1,2 2,2,3 2,3,2 1,4,5 1,5,5 3,6,2 3,7,2 2,8,2 2,9,1 1,10,1'),
  snow: ico(5, 5, '2,0,1 0,1,1 2,1,1 4,1,1 0,2,5 0,3,1 2,3,1 4,3,1 2,4,1'),
  dot: ico(2, 2, '0,0,2 0,1,2'),
};
