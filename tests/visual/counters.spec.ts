/** 0.16.502: "3 turns left" over a unit stays on the screen and off its neighbour's label, on phones too. */
import { test, expect } from '@playwright/test';

test('turn counters of a full army on a phone stay on screen and apart', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('/');
  await page.waitForFunction(() => (window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.render(); });
  await page.waitForSelector('[data-act="hero-pick"]');
  await page.evaluate(() => (document.querySelector('[data-act="hero-pick"]') as HTMLElement).click());
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const a = (window as any).torrekin;
    a.me.discovers = [];
    a.me.board = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ uid: 91001 + i, cardId: i === 3 ? 'egg_of_eggs' : 'farmer', golden: false, atk: 1, hp: 1, kw: [], mem: {} }));
    a.commit();
  });
  await page.waitForTimeout(1200);
  const boxes = await page.$$eval('.card[data-zone="board"] .counter', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right }; }).sort((x, y) => x.l - y.l));
  expect(boxes.length).toBe(7);
  expect(boxes[0].l).toBeGreaterThanOrEqual(0);
  expect(boxes[6].r).toBeLessThanOrEqual(412);
  for (let i = 1; i < 7; i++) expect(boxes[i].l).toBeGreaterThanOrEqual(boxes[i - 1].r - 1);
});
