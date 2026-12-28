/** In a battle, a card summoned from your hand gets a lock on the one left in hand; Green Ninja (a copy joins) doesn't. */
import { test, expect } from '@playwright/test';

test('hand cards summoned into the battle show a lock, Green Ninja stays normal', async ({ page }, info) => {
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
    me.hero = 'kerrick'; me.powers = ['kerrick']; me.discovers = []; me.trinketOffer = null;
    const U = (uid: number, cardId: string, atk: number, hp: number) => ({ uid, cardId, golden: false, atk, hp, kw: [], mem: {} });
    me.board = [U(90001, 'songstress', 0, 5000)];
    me.hand = [U(90010, 'orange_ninja', 5, 2), U(90011, 'hunter', 20, 9), U(90012, 'owl', 3, 3)];
    for (const o of a.g.players.slice(1)) { o.powers = []; o.hero = 'kerrick'; o.gold = 0; o.board = [U(91000 + o.id, 'skel', 0, 5000)]; }
    a.commit();
    a.endTurn();
  });
  await expect(page.locator('.hand-used .hand-lock svg')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(900);
  await expect(page.locator('.hand-used')).toHaveCount(1);
  await expect(page.locator('.hand-used .name')).toHaveText('Hunter');
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/lock_${info.project.name}.png` });
});
