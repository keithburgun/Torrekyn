/**
 * A triple made by a Spell (Gold Banner gives two Medics while two are in your army) plays one step at a time: the two
 * Medics are drawn into your hand, one after the other, with the army's Medics still in place; only then do three combine
 * (the army's two first), and the Golden Medic goes to your hand.
 */
import { test, expect } from '@playwright/test';

for (const [name, board, hand] of [['two in your army', ['medic', 'knight', 'medic'], []], ['one in your army, one in your hand', ['knight', 'medic'], ['medic']]] as const) {
  test(`Gold Banner's triple plays in order (${name})`, async ({ page }) => {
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
      const a = (window as any).torrekin, g = a.g, me = g.players[0], w = window as any;
      me.hero = 'kerrick'; me.powers = ['kerrick']; me.discovers = []; me.trinketOffer = null; me.tier = 4;
      if (!g.tribes.includes('kindred')) g.tribes[0] = 'kindred';
      // (a Kindred unit's Gold Banner can only find Medics: every other unit's copies are taken)
      for (const id of Object.keys(g.pool)) g.pool[id] = 0;
      g.pool.medic = 8;
      let uid = 9000;
      const U = (cardId: string, golden = false) => ({ uid: ++uid, cardId, golden, atk: 5, hp: 5, kw: [], mem: {} });
      me.board = [U('vulnerability', true), ...board.map((id) => U(id))];
      me.hand = [...hand.map((id) => U(id)), U('coin'), U('gold_banner')];
      w.mine = [...me.board, ...me.hand].filter((u) => u.cardId === 'medic').map((u) => u.uid);
      a.commit();
      // what's on screen, every 50 ms: the Medics showing in your army and hand, and whether the triple has begun
      w.seenLog = [];
      const shows = (el: HTMLElement) => getComputedStyle(el).visibility !== 'hidden' && !el.classList.contains('fx-gain-fly');
      w.watch = setInterval(() => {
        const cards = (zone: string) => [...document.querySelectorAll<HTMLElement>(`#stage > .card[data-zone="${zone}"]`)].filter(shows);
        // (which cards are Medics: from the game, and from the army and hand the screen is showing meanwhile)
        const known = new Map<number, boolean>();
        for (const u of [...me.board, ...me.hand, ...(a.preView?.board ?? []), ...(a.preView?.hand ?? [])]) if (u.cardId === 'medic') known.set(u.uid, u.golden);
        const medics = (zone: string, golden: boolean) => cards(zone).filter((el) => known.get(Number(el.dataset.id)) === golden).length;
        w.seenLog.push({ army: medics('board', false), hand: medics('hand', false), gold: medics('hand', true), triple: !!document.querySelector('.triple-overlay:not(.closing)'), busy: a.busy });
      }, 50);
    }, [board, hand] as const);
    await page.waitForTimeout(600);
    await page.evaluate(() => { const a = (window as any).torrekin; a.doCast(a.g.players[0].hand.length - 1, a.g.players[0].board[0].uid); });
    await expect(page.locator('.triple-overlay')).toHaveCount(1, { timeout: 15000 });
    await expect(page.locator('.triple-overlay')).toHaveCount(0, { timeout: 15000 });
    await page.waitForTimeout(700);
    type Row = { army: number; hand: number; gold: number; triple: boolean; busy: boolean };
    const log: Row[] = await page.evaluate(() => { clearInterval((window as any).watch); return (window as any).seenLog; });
    const inArmy = board.filter((id) => id === 'medic').length, inHand = hand.length;
    const start = log.findIndex((r) => r.busy), first = log.findIndex((r) => r.triple), last = log.length - 1 - [...log].reverse().findIndex((r) => r.triple);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(first).toBeGreaterThan(start);
    const drawing = log.slice(start, first);
    // 1. until the triple begins, the copies you had stay where they were, and no Golden Medic is in your hand
    for (const r of drawing) { expect(r.army).toBe(inArmy); expect(r.gold).toBe(0); expect(r.hand).toBeGreaterThanOrEqual(inHand); }
    // 2. the two new Medics arrive in your hand one at a time, both there before the triple begins
    const counts = drawing.map((r) => r.hand).filter((n, i, all) => i === 0 || n !== all[i - 1]);
    expect(counts).toEqual([inHand, inHand + 1, inHand + 2]);
    // 3. the triple plays: nothing can be done meanwhile, and the Golden Medic isn't in your hand until it ends
    for (const r of log.slice(first, last + 1)) { expect(r.busy).toBe(true); expect(r.gold).toBe(0); }
    // 4. afterwards: the Golden Medic and the spare Medic in your hand, none left in your army, and you can play on
    expect(log[log.length - 1]).toEqual({ army: 0, hand: 1, gold: 1, triple: false, busy: false });
    const end = await page.evaluate(() => { const me = (window as any).torrekin.g.players[0]; return { army: me.board.map((u: any) => u.cardId), hand: me.hand.map((u: any) => [u.cardId, u.golden]) }; });
    expect(end.army).not.toContain('medic');
    expect(end.hand).toEqual([['coin', false], ['medic', true], ['medic', false]]);
  });
}
