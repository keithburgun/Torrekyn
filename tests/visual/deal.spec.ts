/** 0.16.513: card backs (two kinds, in a checkerboard) are dealt over the change from the title into a match and back. */
import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

async function title(page: Page) {
  await page.addInitScript(() => { localStorage.setItem('torrekin-tutorial', 'seen'); localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}'); });
  await page.goto('/');
  await page.waitForSelector('[data-act="new"], [data-act="play"], .logo');
}
const go = (page: Page) => page.evaluate(() => (window as any).torrekin.newGame());
const screen = (page: Page) => page.evaluate(() => ({ logo: !!document.querySelector('#stage .logo'), announce: !!document.querySelector('#stage .announce'), cards: document.querySelectorAll('.scene-tx.deal img').length, busy: (window as any).torrekin.busy }));

test('into a match: the title stays until covered, then the match; no holes, checkerboard', async ({ page }) => {
  await title(page);
  // every card is in its place at the moment the screen is changed
  await page.evaluate(() => new MutationObserver(() => {
    const w = window as any;
    if (w.atSwap === undefined && document.querySelector('#stage')!.classList.contains('under-cards')) w.atSwap = Math.max(...[...document.querySelectorAll('.scene-tx.deal img')].map((e) => Math.abs(e.getBoundingClientRect().left - e.parentElement!.getBoundingClientRect().left - (e as HTMLElement).offsetLeft)));
  }).observe(document.querySelector('#stage')!, { attributes: true, attributeFilter: ['class'] }));
  await go(page);
  await page.waitForSelector('.scene-tx.deal');
  const first = await screen(page);
  expect(first).toMatchObject({ logo: true, announce: false, busy: true });
  expect(first.cards).toBeGreaterThan(3);
  const deck = await page.$$eval('.scene-tx.deal img', (els) => els.map((e) => ({ x: (e as HTMLElement).offsetLeft, y: (e as HTMLElement).offsetTop, w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight, src: (e as HTMLImageElement).src })));
  // over the game, all of it, and nothing outside it
  const vp = await page.evaluate(() => { const r = (q: string) => document.querySelector(q)!.getBoundingClientRect(), s = r('#stage'), d = r('.scene-tx.deal'); return { width: s.width, height: s.height, off: Math.max(Math.abs(s.left - d.left), Math.abs(s.top - d.top), Math.abs(s.width - d.width), Math.abs(s.height - d.height)), clip: getComputedStyle(document.querySelector('.scene-tx.deal')!).overflow }; });
  expect(vp.off).toBeLessThan(1);
  expect(vp.clip).toBe('hidden');
  expect(Math.min(...deck.map((d) => d.x))).toBeLessThanOrEqual(0);
  expect(Math.min(...deck.map((d) => d.y))).toBeLessThanOrEqual(0);
  expect(Math.max(...deck.map((d) => d.x + d.w))).toBeGreaterThanOrEqual(Math.floor(vp.width));
  expect(Math.max(...deck.map((d) => d.y + d.h))).toBeGreaterThanOrEqual(Math.floor(vp.height));
  for (const a of deck) for (const b of deck) if ((a.x === b.x) !== (a.y === b.y) && Math.abs(a.x - b.x) < a.w && Math.abs(a.y - b.y) < a.h) expect(a.src).not.toBe(b.src);
  await expect.poll(async () => (await screen(page)).cards, { timeout: 5000 }).toBe(0);
  expect(await page.evaluate(() => (window as any).atSwap)).toBeLessThan(0.01);
  expect(await screen(page)).toMatchObject({ logo: false, announce: true, busy: false });
  expect(await page.evaluate(() => document.querySelector('#stage')!.classList.contains('under-cards'))).toBe(false);
});

test('This Match to Choose Your Hero; out to the title, even if the screen changes while the cards come down', async ({ page }) => {
  await title(page);
  await go(page);
  await expect.poll(async () => (await screen(page)).cards, { timeout: 5000 }).toBe(0);
  await page.evaluate(() => { const a = (window as any).torrekin; a.screen = 'hero'; a.render(); });
  await page.waitForSelector('.scene-tx.deal');
  await expect.poll(async () => (await screen(page)).cards, { timeout: 5000 }).toBe(0);
  expect(await page.locator('[data-act="hero-pick"]').count()).toBeGreaterThan(0);
  await page.evaluate(() => { const a = (window as any).torrekin; a.screen = 'title'; a.render(); setTimeout(() => { a.screen = 'shop'; a.render(); }, 200); });
  await page.waitForSelector('.scene-tx.deal');
  await expect.poll(async () => (await screen(page)).cards, { timeout: 5000 }).toBe(0);
  expect((await screen(page)).logo).toBe(true);
});

test('Battle speed has nothing to do with them', async ({ page }) => {
  const took: number[] = [];
  for (const speed of ['1', '2.5']) {
    await title(page);
    await page.evaluate((v) => { localStorage.setItem('torrekin-speed', v); const a = (window as any).torrekin; if (a.screen !== 'title') throw new Error('not the title'); a.newGame(); }, speed);
    await page.waitForSelector('.scene-tx.deal');
    took.push(await page.evaluate(() => Math.max(...[...document.querySelectorAll('.scene-tx.deal img')].map((e) => Number(e.getAnimations()[0].effect!.getComputedTiming().endTime)))));
  }
  expect(took[0]).toBe(took[1]);
  expect(took[0]).toBeGreaterThan(600);
});

test('they play whatever the system says about motion; Options > Transitions turns them off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await title(page);
  expect(await page.locator('.title-wrap.boot').count()).toBe(1);
  await page.evaluate(() => { const a = (window as any).torrekin; a.options = true; a.render(); });
  const off = page.locator('[data-act="scenes"][data-mode="off"]');
  expect(await page.locator('[data-act="scenes"].on').getAttribute('data-mode')).toBe('on');
  await off.evaluate((e) => (e as HTMLElement).click());
  expect(await page.locator('[data-act="scenes"].on').getAttribute('data-mode')).toBe('off');
  await page.evaluate(() => { const a = (window as any).torrekin; a.options = false; a.render(); });
  await go(page);
  expect(await screen(page)).toMatchObject({ announce: true, cards: 0, busy: false });
  await page.evaluate(() => { const a = (window as any).torrekin; localStorage.setItem('torrekin-scenes', 'on'); a.screen = 'title'; a.render(); });
  await expect.poll(async () => (await screen(page)).cards).toBeGreaterThan(3);
});
