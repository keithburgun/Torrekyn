/** Slime's change: Slime comes to the middle of the screen, becomes a Golden unit there, then that's in your hand. */
import { test, expect } from '@playwright/test';

test('Slime changes in the middle of the screen, then the new unit is in your hand', async ({ page }) => {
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
  await page.evaluate(() => {
    const a = (window as any).torrekin, me = a.g.players[0];
    me.hero = 'kerrick'; me.powers = ['kerrick']; me.discovers = []; me.trinketOffer = null; me.board = [];
    me.hand = [{ uid: 90001, cardId: 'coin', golden: false, atk: 0, hp: 0, kw: [], mem: {} }, { uid: 90002, cardId: 'larva', golden: false, atk: 1, hp: 1, kw: [], mem: { turns: 2 } }];
    for (const o of a.g.players.slice(1)) { o.powers = []; o.hero = 'kerrick'; o.gold = 0; o.board = []; }
    a.commit();
    a.endTurn();
  });
  await page.getByText('Continue', { exact: true }).click({ timeout: 30000 });
  const slime = page.locator('.slime-overlay .slime-card');
  await expect(slime).toContainText('Slime', { timeout: 30000 });
  const shot = async (n: string) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}_${n}.png` }); };
  await page.waitForTimeout(700); await shot('1');
  await page.waitForTimeout(850); await shot('2');
  const sub = page.locator('.slime-overlay .triple-sub');
  await expect(sub).toContainText('Play it to Discover');
  await expect(slime).toHaveCount(0);
  await page.waitForTimeout(900); await shot('3');
  await expect(page.locator('.triple-overlay')).toHaveCount(0, { timeout: 8000 });
  await shot('4');
  const hand = await page.evaluate(() => (window as any).torrekin.g.players[0].hand.map((u: any) => [u.uid, u.golden]));
  const nu = hand.find((h: any) => h[1]);
  expect(nu).toBeTruthy();
  await expect(page.locator(`.card[data-zone="hand"][data-id="${nu[0]}"]`)).toBeVisible();
});
