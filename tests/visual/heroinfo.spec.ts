/** Hovering a hero shows the cards its power names: on Choose Your Hero (also straight from its neighbour) and in a match. */
import { test, expect } from '@playwright/test';

test('Derby Pocket: Flaming Yardstick shows on hover', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc', 'hover is for PC');
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}');
    localStorage.setItem('torrekin-muted', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.me.heroOffer = ['robot_boy_hero', 'andromeda_robin', 'derby_pocket', 'zara']; a.render(); });
  await page.waitForTimeout(500);
  const card = (id: string) => page.locator(`[data-act="hero-pick"][data-id="${id}"]`);
  const center = async (id: string) => { const b = (await card(id).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  await page.mouse.move(...(await center('andromeda_robin')));
  await expect(card('andromeda_robin').locator('.hero-info')).toBeVisible();
  await page.mouse.move(...(await center('derby_pocket')), { steps: 8 }); // (under Andromeda's panel until you get there)
  const info2 = card('derby_pocket').locator('.hero-info');
  await expect(info2).toBeVisible();
  await expect(info2).toContainText('Flaming Yardstick');
  await expect(card('andromeda_robin').locator('.hero-info')).toBeHidden();
  // beside the hero, not over its text
  await page.waitForTimeout(500);
  const own = (await card('derby_pocket').boundingBox())!, big = (await info2.locator('.bigcard').boundingBox())!;
  expect(big.x + big.width).toBeLessThanOrEqual(own.x + 2);
  // in the match, on your hero
  await card('derby_pocket').click();
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const a = (window as any).torrekin; a.me.discovers = []; a.me.trinketOffer = null; a.render(); });
  await page.locator('.my-hero .hero-portrait').hover();
  await expect(page.locator('.my-hero .tip-cards')).toBeVisible();
  await expect(page.locator('.my-hero .tip-cards')).toContainText('Flaming Yardstick');
});
