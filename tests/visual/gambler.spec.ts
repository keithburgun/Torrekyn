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
  const before = await page.evaluate(() => { const a = (window as any).torrekin; a.g.players[0].gold = 9; return a.g.players[0].shop.map((u: any) => u.uid).join(); });
  for (let i = 0; i < 100; i++) {
    const d = await dice();
    lefts.add(d.left);
    if (!d.left) break;
    // nothing can be done while they roll: no Refresh, no selling the Gambler, no ending the turn
    await page.evaluate(() => { for (const act of ['reroll', 'end-turn']) (document.querySelector(`[data-act="${act}"]`) as HTMLElement | null)?.click(); });
    const now = await page.evaluate(() => { const a = (window as any).torrekin, me = a.g.players[0]; return { busy: a.busy, gold: me.gold, shop: me.shop.map((u: any) => u.uid).join(), round: a.g.round, here: me.board.some((u: any) => u.uid === 90001) }; });
    if ((await dice()).left) expect(now).toEqual({ busy: true, gold: 9, shop: before, round: 1, here: true });
    await page.waitForTimeout(100);
  }
  expect([...lefts]).toEqual([2, 1, 0]);
  await expect.poll(() => page.evaluate(() => (window as any).torrekin.busy)).toBe(false);
});
