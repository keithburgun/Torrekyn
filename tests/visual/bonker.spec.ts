/** Bonker: its Crystal Eggs land on all your units at the same moment, in battle and in the Shop. */
import { test, expect } from '@playwright/test';

test('Bonker: every unit gets its Egg at the same time', async ({ page }) => {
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
    const a = (window as any).torrekin, me = a.g.players[0], w = window as any;
    me.hero = 'kerrick'; me.powers = ['kerrick']; me.discovers = []; me.trinketOffer = null; me.hand = [];
    const U = (uid: number, cardId: string, atk: number, hp: number, kw: string[] = []) => ({ uid, cardId, golden: false, atk, hp, kw, mem: {} });
    me.board = [U(90001, 'bonker', 1, 500), ...[2, 3, 4, 5, 6].map((i) => U(90000 + i, 'skel', 0, 500))];
    for (const o of a.g.players.slice(1)) { o.powers = []; o.hero = 'kerrick'; o.gold = 0; o.board = [U(91000 + o.id, 'skel', 0, 5000)]; }
    a.commit();
    // when each Egg's flight starts and how long it waits first
    w.eggs = [];
    const was = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, k: any, o: any) {
      if ((this as HTMLElement).className === 'gem-shot') w.eggs.push(o.delay ?? 0);
      return was.call(this, k, o);
    };
    a.endTurn();
  });
  await page.waitForFunction(() => (window as any).eggs.length >= 6, undefined, { timeout: 20000 });
  expect(await page.evaluate(() => (window as any).eggs.slice(0, 6))).toEqual([0, 0, 0, 0, 0, 0]);
});
