/** 0.16.515: the Trinket screen comes in step by step (dark, title, each Trinket), and each Trinket has its own Select button. */
import { test, expect } from '@playwright/test';

test('Trinkets: in order, once; the panel is not a button, Select is', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('torrekin-tutorial', 'seen'); localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}'); sessionStorage.setItem('torrekin-sideways', '1'); });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.render(); });
  await page.waitForSelector('[data-act="hero-pick"]');
  await page.evaluate(() => (document.querySelector('[data-act="hero-pick"]') as HTMLElement).click());
  await page.waitForTimeout(700);
  await page.evaluate(() => { const me = (window as any).torrekin.me; me.discovers = []; me.trinkets = []; me.gold = 10; });
  const ids = await page.evaluate(async () => { const m = await import('/src/engine/heroes.ts' as string); return (m as any).TRINKETS.filter((t: any) => !t.greater && t.cost <= 3).slice(0, 4).map((t: any) => t.id); });
  const times = await page.evaluate(async (ids) => {
    const a = (window as any).torrekin;
    a.me.trinketOffer = ids; a.render();
    const t0 = performance.now(), at: Record<string, number> = {};
    while (performance.now() - t0 < 2100) {
      if (performance.now() - t0 > 500 && !at.again) { at.again = 1; a.render(); } // (a redraw in the middle doesn't start it over)
      const vis = (el: Element | null) => !!el && getComputedStyle(el).visibility === 'visible' && parseFloat(getComputedStyle(el).opacity) > 0.05;
      if (!at.title && vis(document.querySelector('.tk-modal .trinket-title'))) at.title = performance.now() - t0;
      document.querySelectorAll('.tk-opt').forEach((el, i) => { if (!at[`t${i}`] && vis(el)) at[`t${i}`] = performance.now() - t0; });
      if (!at.skip && vis(document.querySelector('.tk-modal .skip-btn'))) at.skip = performance.now() - t0;
      await new Promise((r) => requestAnimationFrame(r));
    }
    return at;
  }, ids);
  delete (times as any).again;
  expect(Object.entries(times).sort((x, y) => x[1] - y[1]).map(([k]) => k)).toEqual(['title', 't0', 't1', 't2', 't3', 'skip']);
  expect(times.title).toBeGreaterThan(200);
  // every Select is under its panel, all in line with their row
  const rows = await page.$$eval('.tk-opt', (els) => els.map((e) => { const c = e.querySelector('.trinketcard')!.getBoundingClientRect(), b = e.querySelector('.tk-select')!.getBoundingClientRect(); return { under: b.top >= c.bottom, top: Math.round(c.top), btn: Math.round(b.top), bottom: b.bottom }; }));
  for (const r of rows) { expect(r.under).toBe(true); expect(r.bottom).toBeLessThanOrEqual(page.viewportSize()!.height); for (const q of rows) if (q.top === r.top) expect(q.btn).toBe(r.btn); }
  await page.locator('.trinketcard').nth(1).click({ position: { x: 20, y: 12 } });
  expect(await page.evaluate(() => (window as any).torrekin.me.trinkets.length)).toBe(0);
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => (window as any).torrekin.me.trinkets.length)).toBe(0);
  const [look, mute] = await page.evaluate(() => ['.modal-hide', '#mute-btn'].map((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
  expect(look.r <= mute.l || look.l >= mute.r || look.b <= mute.t || look.t >= mute.b).toBe(true);
  await page.locator('.tk-select').nth(1).click();
  expect(await page.evaluate(() => (window as any).torrekin.me.trinkets)).toEqual([ids[1]]);
});
