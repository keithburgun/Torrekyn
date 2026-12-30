import { test, expect } from '@playwright/test';

test('the question before the first match: its buttons sit well inside the box', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const a = (window as any).torrekin; a.askTut = true; a.screen = 'title'; a.render(); });
  const box = (await page.locator('.confirm-box').boundingBox())!;
  const k = await page.evaluate(() => document.getElementById('stage')!.getBoundingClientRect().width / document.getElementById('stage')!.offsetWidth);
  for (const b of await page.locator('.confirm-box .btn').all()) {
    const r = (await b.boundingBox())!;
    expect(Math.min(r.x - box.x, box.x + box.width - r.x - r.width)).toBeGreaterThan(30 * k);
  }
});

test('PC: the controls on the right keep the same distance from the edge as the players on the left', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc', 'the PC layout');
  await page.addInitScript(() => { localStorage.setItem('torrekin-onboard', JSON.stringify({ n: 10, seen: 10, all: true })); localStorage.setItem('torrekin-tutorial', 'seen'); });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.me.heroOffer = ['zara']; a.render(); });
  await page.locator('[data-act="hero-pick"]').first().click();
  await page.waitForTimeout(2500);
  const m = await page.evaluate(() => {
    const s = document.getElementById('stage')!.getBoundingClientRect(), r = (q: string) => document.querySelector(q)!.getBoundingClientRect();
    return { left: r('#stage .leader').left - s.left, end: s.right - r('.end-turn').right, mute: s.right - r('#mute-btn').right };
  });
  expect(m.end).toBeCloseTo(m.left, 0);
  expect(m.mute).toBeCloseTo(m.left, 0);
});
