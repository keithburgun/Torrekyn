/** Golden Gambler: its reward unit is chosen first, then the dice roll, one after the other. */
import { test, expect } from '@playwright/test';

test('Golden Gambler: the choice first, then two dice in turn', async ({ page }) => {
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
    me.hand = [{ uid: 90001, cardId: 'pickaxe', golden: true, atk: 4, hp: 4, kw: [], mem: { tripleReward: 1 } }];
    a.commit();
  });
  await page.waitForTimeout(800);
  const dice = () => page.evaluate(() => ({ on: document.querySelectorAll('.d6-scene, .d6-wrap').length, left: ((window as any).torrekin.g.players[0].pendingDice ?? []).length, choosing: (window as any).torrekin.g.players[0].discovers.length }));
  await page.evaluate(() => (window as any).torrekin.doPlay(0, 0));
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(250); expect(await dice()).toEqual({ on: 0, left: 2, choosing: 1 }); }
  await page.locator('[data-act="discover"]').first().click();
  // never two dice at once; both get rolled
  const lefts = new Set<number>();
  for (let i = 0; i < 100; i++) {
    const d = await dice();
    lefts.add(d.left);
    if (!d.left) break;
    await page.waitForTimeout(100);
  }
  expect([...lefts]).toEqual([2, 1, 0]);
});
