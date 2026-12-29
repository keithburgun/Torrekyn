/** Options opened just before a battle starts can still be closed during it, and has the Log. */
import { test, expect } from '@playwright/test';

test('Options open as the battle begins: the Log opens from it, and it closes', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}');
    localStorage.setItem('torrekin-muted', '1');
    sessionStorage.setItem('torrekin-sideways', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.options = true; a.render(); });
  await expect(page.locator('[data-act="log"]')).toHaveCount(0); // (only during a match)
  await page.evaluate(() => { const a = (window as any).torrekin; a.options = false; a.newGame(); a.screen = 'hero'; a.render(); });
  await page.waitForTimeout(500);
  await page.locator('[data-act="hero-pick"]').first().click();
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const a = (window as any).torrekin, me = a.g.players[0];
    me.discovers = []; me.trinketOffer = null;
    a.options = true; a.commit(); a.endTurn();
  });
  await page.waitForFunction(() => !!(window as any).torrekin.combat, null, { timeout: 15000 });
  await page.locator('[data-act="log"]').click();
  await expect(page.locator('.lg-lines')).toContainText('Ended the turn');
  await expect(page.locator('.lg-lines')).not.toContainText('You won');
  await page.locator('[data-act="log-close"]').click();
  await page.locator('[data-act="close-options"]').click();
  await expect(page.locator('.panel.options')).toHaveCount(0);
});
