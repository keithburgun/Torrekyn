/** The Trinket screen explains each trinket: on hover (PC), behind "More info" (phones); all of it on screen on PC. */
import { test, expect } from '@playwright/test';

test('trinkets show the cards they name and what they need explained', async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}');
    localStorage.setItem('torrekin-muted', '1');
    sessionStorage.setItem('torrekin-sideways', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.render(); });
  await page.waitForTimeout(500);
  await page.locator('[data-act="hero-pick"]').first().click();
  await page.waitForTimeout(2000);
  const view = page.viewportSize()!;
  for (const [offer, texts] of [
    [['orange_cab', 'pumpkin_kind', 'beetle_band', 'incense'], ['Amp Cabinet', 'Pumpkin', 'Beetle', 'Comes back with 1 Health']],
    [['gem_time', 'creature_of_egg', 'eggstravaganza', 'gravebell'], ['White Gem', 'Egg Monster', 'Crystal Egg', 'None in your army']],
  ] as const) {
    await page.evaluate((o) => { const a = (window as any).torrekin, me = a.g.players[0]; me.discovers = []; me.board = []; me.trinketOffer = [...o]; me.gold = 10; a.render(); }, offer);
    for (const [i, id] of offer.entries()) {
      const card = page.locator(`[data-act="trinket"][data-id="${id}"]`), box = card.locator('.hero-info');
      if (info.project.name !== 'phone') { await page.mouse.move(2, 2); await card.locator('.tn').hover(); } else await card.locator('.hero-more').click();
      await expect(box).toBeVisible();
      await expect(box).toContainText(texts[i]);
      if (info.project.name !== 'pc') continue;
      await page.waitForTimeout(400);
      for (const part of await box.locator('.bigcard, .kw-panel').all()) {
        const b = (await part.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(0); expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(view.width); expect(b.y + b.height).toBeLessThanOrEqual(view.height);
      }
    }
    expect(await page.evaluate(() => (window as any).torrekin.me.trinkets.length)).toBe(0); // (looking isn't buying)
  }
});
