/** Effects still playing when you do the next thing: a card's numbers never go past its real stats. */
import { test, expect } from '@playwright/test';

test('Corn Snail: a fourth Spell cast while it is still growing does not grow it again on screen', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}');
    localStorage.setItem('torrekin-muted', '1');
    sessionStorage.setItem('torrekin-sideways', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => (window as any).torrekin.newGame());
  // straight to the Shop, with a Corn Snail one Spell from growing and two Coins in hand
  await page.evaluate(() => {
    const a = (window as any).torrekin, me = a.g.players[0];
    me.hero = me.heroOffer[0]; me.heroOffer = null; a.g.phase = 'shop'; a.screen = 'shop';
    me.powers = []; me.discovers = []; me.trinketOffer = null; me.gold = 5;
    const U = (uid: number, cardId: string, atk: number, hp: number, mem = {}) => ({ uid, cardId, golden: false, atk, hp, kw: [], mem });
    me.board = [U(90001, 'corn_snail', 2, 2, { mission: 2 })];
    me.hand = [U(90002, 'coin', 0, 0), U(90003, 'coin', 0, 0)];
    a.commit();
  });
  await page.waitForTimeout(1200);
  const real = () => page.evaluate(() => { const u = (window as any).torrekin.g.players[0].board[0]; return [u.atk, u.hp]; });
  const cast = () => page.evaluate(() => (window as any).torrekin.doPlay(0, 0));
  await cast();
  await page.waitForTimeout(150);
  await cast();
  const now = await real();
  expect(now).toEqual([8, 8]);
  let most = 0, last = '';
  for (let i = 0; i < 30; i++) {
    const [a, h] = await page.evaluate(() => { const e = document.querySelector('.card[data-id="90001"]')!; return ['atk', 'hp'].map((k) => Number(e.querySelector(`.stat.${k}`)!.textContent)); });
    most = Math.max(most, a, h); last = `${a}/${h}`;
    await page.waitForTimeout(100);
  }
  expect(most).toBe(8);
  expect(last).toBe('8/8');
});
