/** Effects show what they do: the Refresh button and its words (Oracle), the Shop glowing (Root), Vacummers taking the same
 *  unit, and a dot hopping to the unit Hideout gives its Attack before that unit's number goes up. */
import { test, expect, type Page } from '@playwright/test';

async function start(page: Page, board: string[], hand: string[]) {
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
  await page.evaluate(([board, hand]) => {
    const a = (window as any).torrekin, me = a.g.players[0], w = window as any;
    let uid = 90000;
    const U = (cardId: string) => ({ uid: ++uid, cardId, golden: false, atk: 7, hp: 60, kw: [], mem: {} });
    for (const p of a.g.players) { p.hero = 'kerrick'; p.powers = ['kerrick']; p.gold = 0; p.board = []; }
    for (const o of a.g.players.slice(1)) o.board = [{ uid: 91000 + o.id, cardId: 'skel', golden: false, atk: 0, hp: 500, kw: [], mem: {} }];
    me.discovers = []; me.trinketOffer = null; me.board = board.map(U); me.hand = hand.map(U);
    a.commit();
    w.seen = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n instanceof HTMLElement) {
      const c = n.className;
      if (/fx-white/.test(c)) w.seen.push(n.parentElement?.dataset.act ?? n.parentElement?.dataset.zone);
      else if (/boon/.test(c)) w.seen.push(n.textContent);
      else if (/hop-dot/.test(c)) w.seen.push(`dot ${[...document.querySelectorAll<HTMLElement>('.card .stat.atk')].map((e) => e.textContent).join()}`);
    } }).observe(document.body, { childList: true, subtree: true });
  }, [board, hand] as const);
}
const seen = (page: Page) => page.evaluate(() => (window as any).seen as string[]);

test('Oracle: the Refresh button flashes and says "+2 Free Refreshes"', async ({ page }) => {
  await start(page, [], ['oracle']);
  await page.evaluate(() => (window as any).torrekin.doPlay(0, 0));
  await expect.poll(() => seen(page)).toEqual(['reroll', '+2 Free Refreshes']);
});

test('Root: every card in the Shop glows', async ({ page }) => {
  await start(page, [], ['root']);
  const n = await page.locator('.card[data-zone="shop"]').count();
  await page.evaluate(() => (window as any).torrekin.doPlay(0, 0));
  await expect.poll(() => seen(page)).toEqual([...Array(n).fill('shop'), 'Each Refresh: +6/+6']);
  const box = (await page.locator('.float-num.boon').boundingBox())!, view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
});

test('Hideout: a dot hops to the other Brambor unit, and only then its Attack goes up', async ({ page }) => {
  await start(page, ['elder', 'farmer'], []);
  await page.evaluate(() => (window as any).torrekin.endTurn());
  await expect.poll(async () => (await seen(page))[0], { timeout: 20000 }).toMatch(/^dot /);
  expect((await seen(page))[0]).not.toContain('14');
  await expect(page.locator('.card .stat.atk').filter({ hasText: '14' })).toHaveCount(1, { timeout: 5000 });
});

test('a Refresh with Root out: only the unit it picks shows it, the Shop does not glow', async ({ page }) => {
  await start(page, ['root'], []);
  await page.evaluate(() => { const a = (window as any).torrekin; a.g.players[0].rootRefresh = 1; a.g.players[0].gold = 5; a.commit(); });
  await page.locator('[data-act="reroll"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).torrekin.g.players[0].shop.some((u: any) => u.ench?.length))).toBe(true);
  await page.waitForTimeout(2000);
  expect(await seen(page)).not.toContain('shop');
});
