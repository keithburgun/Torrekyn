/** 0.16.514: the title's entrance, and the start of a match: iris on your hero, the screen's parts one by one, the Shop dealt, "MATCH START!", then control. */
import { test, expect, type Page } from '@playwright/test';
test.use({ storageState: { cookies: [], origins: [] } });

async function boot(page: Page) {
  await page.addInitScript(() => { localStorage.setItem('torrekin-tutorial', 'seen'); localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}'); localStorage.setItem('torrekin-anomalies', 'off'); sessionStorage.setItem('torrekin-sideways', '1'); });
  await page.goto('/');
  await page.waitForSelector('#stage .logo');
}

test('the title: logo first, then each button after the one above it; not again when you come back to it', async ({ page }) => {
  await boot(page);
  const order = await page.evaluate(() => [...document.querySelectorAll('.title-wrap.boot .logo, .title-wrap.boot .menu > *')].map((e) => parseFloat(getComputedStyle(e).animationDelay)));
  expect(order.length).toBeGreaterThan(3);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(new Set(order).size).toBe(order.length);
  await page.waitForTimeout(1700);
  await page.evaluate(() => { const a = (window as any).torrekin; a.screen = 'rules'; a.render(); a.screen = 'title'; a.render(); });
  expect(await page.locator('.title-wrap.boot').count()).toBe(0);
});

async function pick(page: Page) {
  await boot(page);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); });
  await page.waitForFunction(() => !document.querySelector('.scene-tx.deal') && document.querySelector('.announce'));
  await page.evaluate(() => { const a = (window as any).torrekin; a.me.heroOffer = ['kerrick', ...a.me.heroOffer.slice(1)]; a.screen = 'hero'; a.render(); }); // (not one that skips the first turn)
  await page.waitForFunction(() => !document.querySelector('.scene-tx.deal') && document.querySelector('[data-act="hero-pick"]'));
  // what shows when: the moment each part is first visible
  await page.evaluate(() => {
    const w = window as any, t0 = performance.now();
    w.first = {};
    const parts: Record<string, string> = { iris: '.scene-tx.opening-veil', players: '#stage .leader .row, #stage .pstrip .pchip', top: '#stage .tavern-btn', side: '#stage .end-turn', cards: '#stage .card[data-zone="shop"]', start: '#stage .match-start' };
    w.watch = setInterval(() => {
      for (const [k, q] of Object.entries(parts)) { const el = document.querySelector(q); if (!(k in w.first) && el && getComputedStyle(el).visibility === 'visible') w.first[k] = performance.now() - t0; }
      if (!('control' in w.first) && 'iris' in w.first && !w.torrekin.busy) w.first.control = performance.now() - t0;
    }, 8);
    (document.querySelector('[data-act="hero-pick"]') as HTMLElement).click();
  });
}

test('the start of a match, in order; nothing can be bought until it has begun', async ({ page }) => {
  await pick(page);
  await page.waitForSelector('#stage .match-start', { timeout: 9000 });
  const mid = await page.evaluate(() => { const a = (window as any).torrekin, gold = a.me.gold; (document.querySelector('[data-act="reroll"]') as HTMLElement).click(); return { busy: a.busy, same: a.me.gold === gold }; });
  expect(mid).toEqual({ busy: true, same: true });
  await page.waitForFunction(() => 'control' in (window as any).first, undefined, { timeout: 5000 });
  const first = await page.evaluate(() => (window as any).first);
  expect(Object.entries(first).sort((a: any, b: any) => a[1] - b[1]).map(([k]) => k)).toEqual(['iris', 'players', 'top', 'side', 'cards', 'start', 'control']);
  // and then everything is there
  expect(await page.evaluate(() => ({ veil: !!document.querySelector('.scene-tx'), opening: document.querySelector('#stage')!.classList.contains('opening'), hidden: [...document.querySelectorAll('#stage button, #stage .card, #stage .row')].filter((e) => getComputedStyle(e).visibility === 'hidden' && !e.closest('.tip, #popover, .tribes-tip, .lb-hist')).length, screen: (window as any).torrekin.screen }))).toEqual({ veil: false, opening: false, hidden: 0, screen: 'shop' });
});

test('a tap hurries it', async ({ page }) => {
  await pick(page);
  await page.waitForTimeout(150);
  const vp = page.viewportSize()!;
  await page.mouse.click(vp.width / 2, vp.height / 2);
  await page.waitForFunction(() => 'control' in (window as any).first, undefined, { timeout: 1500 });
  expect(await page.evaluate(() => ({ shop: document.querySelectorAll('#stage .card[data-zone="shop"]').length === (window as any).torrekin.me.shop.length, buttons: getComputedStyle(document.querySelector('#stage .tavern-btn')!).visibility, screen: (window as any).torrekin.screen }))).toEqual({ shop: true, buttons: 'visible', screen: 'shop' });
});
