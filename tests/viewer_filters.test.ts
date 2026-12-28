import { describe, it, expect } from 'vitest';
import type { ViewerState } from '../src/ui/screens';
import { CARDS } from '../src/engine/core';

describe('Card Viewer ability tags', () => {
  it('Mission shows every unit with a Mission, and nothing else', async () => {
    Object.assign(globalThis, { __ANDROID__: '', __APP_VERSION__: '', __BUILD__: '', __CLOUD__: '', __NO_UPDATES__: '' }); // (the build fills this in)
    const { filteredCards } = await import('../src/ui/screens');
    const v: ViewerState = { tab: 'units', fromGame: false, onlyMatch: false, tribe: '', tier: 0, ability: 'Mission', golden: false, q: '' };
    const want = CARDS.filter((c) => !c.hidden && !c.spell && /\bmission\b/i.test(c.text)).map((c) => c.id).sort();
    expect(want.length).toBeGreaterThan(3);
    expect(filteredCards(v, null).map((c) => c.id).sort()).toEqual(want);
  });
});
