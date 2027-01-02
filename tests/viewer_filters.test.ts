import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CARDS } from '../src/engine/core';

describe('Missions are gone', () => {
  it('no card names one, and neither does the Card Viewer or the keyword help', async () => {
    Object.assign(globalThis, { __ANDROID__: '', __APP_VERSION__: '', __BUILD__: '', __CLOUD__: '', __NO_UPDATES__: '' }); // (the build fills this in)
    const { KEYWORD_HELP } = await import('../src/ui/view');
    expect(CARDS.filter((c) => /mission/i.test(`${c.text} ${c.goldenText}`)).map((c) => c.id)).toEqual([]);
    expect(Object.keys(KEYWORD_HELP).filter((k) => /mission/i.test(k))).toEqual([]);
    expect(readFileSync('src/ui/screens.ts', 'utf8')).not.toMatch(/\bmissions?\b/i);
  });
});
