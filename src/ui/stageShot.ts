/**
 * A picture of the stage (Share). html-to-image copies the page into an SVG, but only brings along the pictures used as
 * backgrounds and masks on the elements themselves: frames drawn with border-image (buttons, panels) and pictures on
 * ::before/::after (the icons) came out empty. So every picture still named by its address is put in here.
 */
const asDataUrl = async (url: string) => {
  const b = await (await fetch(url)).blob();
  return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); });
};

/** every url(...) in the SVG's text that isn't already a data: address, swapped for its contents */
export async function embedRest(svg: string, get: (url: string) => Promise<string> = asDataUrl): Promise<string> {
  const re = /url\((&quot;|["']?)((?!data:|#)[^)"'&]+)\1\)/g;
  const got = new Map<string, string>();
  await Promise.all([...new Set([...svg.matchAll(re)].map((m) => m[2]))].map(async (u) => {
    try { got.set(u, await get(u)); } catch { /* (that one stays empty) */ }
  }));
  return svg.replace(re, (all, q, u) => (got.has(u) ? `url(${q}${got.get(u)}${q})` : all));
}

export async function stageShot(stage: HTMLElement, pixelRatio: number, filter: (n: Node) => boolean): Promise<Blob> {
  const { toSvg } = await import('html-to-image');
  // (the copy is drawn unscaled: the stage's own fit-to-window scaling would shrink it into a frame of empty space)
  const src = await toSvg(stage, { style: { transform: 'none' }, filter: filter as (n: HTMLElement) => boolean });
  const cut = src.indexOf(',') + 1;
  const svg = await embedRest(decodeURIComponent(src.slice(cut)));
  const img = new Image();
  img.src = src.slice(0, cut) + encodeURIComponent(svg);
  await img.decode();
  const c = document.createElement('canvas');
  c.width = Math.round(stage.offsetWidth * pixelRatio); c.height = Math.round(stage.offsetHeight * pixelRatio);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
}
