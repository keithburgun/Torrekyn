import { describe, it, expect } from 'vitest';
import { ACTIONS, kbBind, padBind, setBind, resetBinds, keyName, padName } from '../src/ui/input';

describe('0.16.393: controls (hotkeys, controllers, rebinding)', () => {
  it('defaults: Space continues, R refreshes, controller A selects and B goes back', () => {
    resetBinds();
    expect(kbBind('primary')).toBe('Space');
    expect(kbBind('refresh')).toBe('KeyR');
    expect(padBind('select')).toBe(0);
    expect(padBind('back')).toBe(1);
    // every action has a different key and a different button
    const keys = ACTIONS.map((a) => kbBind(a.id)).filter(Boolean);
    const pads = ACTIONS.map((a) => padBind(a.id)).filter((x) => x !== null);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(pads).size).toBe(pads.length);
  });
  it('rebinding takes the key (or button) from whatever had it; reset brings the defaults back', () => {
    resetBinds();
    setBind('kb', 'freeze', 'KeyR');
    expect(kbBind('freeze')).toBe('KeyR');
    expect(kbBind('refresh')).toBeNull();
    setBind('pad', 'undo', 0);
    expect(padBind('undo')).toBe(0);
    expect(padBind('select')).toBeNull();
    setBind('kb', 'skip', 'Mouse3');
    expect(keyName(kbBind('skip'))).toBe('Mouse Back');
    resetBinds();
    expect(kbBind('refresh')).toBe('KeyR');
    expect(padBind('select')).toBe(0);
  });
  it('names: keys and buttons as players know them', () => {
    expect(keyName('KeyR')).toBe('R');
    expect(keyName('Space')).toBe('Space');
    expect(keyName(null)).toBe('—');
    expect(padName(0)).toBe('A (Cross)');
    expect(padName(null)).toBe('—');
  });
});
