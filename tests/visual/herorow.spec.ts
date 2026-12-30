import { test, expect } from '@playwright/test';

// Phones: only the portrait stands for your Hero Power (no box with its name), and a hero's counter never covers the trinkets.
test('phone hero row: no power box, counter clear of trinkets, tap opens the powers', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the portrait layout');
  await page.addInitScript(() => { localStorage.setItem('torrekin-onboard', JSON.stringify({ n: 10, seen: 10, all: true })); localStorage.setItem('torrekin-tutorial', 'seen'); });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.me.heroOffer = ['zara', 'derby_pocket']; a.render(); });
  await page.locator('[data-act="hero-pick"][data-id="zara"]').click();
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    const a = (window as any).torrekin, me = a.g.players[0];
    me.trinkets = ['healing_draught', 'whetstone'];
    a.heroCountHtml = () => '<div class="hero-count">Turn 1/4</div>';
    a.render();
  });
  await expect(page.locator('.power-pill')).toHaveCount(0);
  const c = (await page.locator('.my-hero .hero-count').boundingBox())!;
  for (const t of await page.locator('.trinket-orb').all()) {
    const b = (await t.boundingBox())!;
    expect(c.x < b.x + b.width && b.x < c.x + c.width && c.y < b.y + b.height && b.y < c.y + c.height).toBe(false);
  }
  await page.locator('.my-hero').click();
  await expect(page.locator('.sheet-title').first()).toBeVisible();
});
