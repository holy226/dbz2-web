import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import { KeyPresser, dpadKeys, shouldShow } from '../src/vpad';
import { Store } from '../src/storage';

describe('가상 패드', () => {
  test('dpad gives 8 directions with dead zone', () => {
    expect(dpadKeys(0, 0)).toEqual([]);
    expect(dpadKeys(0.1, -0.1)).toEqual([]);
    expect(dpadKeys(0, -1)).toEqual(['ArrowUp']);
    expect(dpadKeys(1, 0)).toEqual(['ArrowRight']);
    expect(dpadKeys(0, 1)).toEqual(['ArrowDown']);
    expect(dpadKeys(-1, 0)).toEqual(['ArrowLeft']);
    expect(dpadKeys(0.7, -0.7)).toEqual(['ArrowUp', 'ArrowRight']);
    expect(dpadKeys(-0.7, 0.7)).toEqual(['ArrowDown', 'ArrowLeft']);
    expect(dpadKeys(1, -0.3)).toEqual(['ArrowRight']); // 약 17도: 오른쪽만
  });

  test('shouldShow follows mode, touch and pad', () => {
    expect(shouldShow('auto', true, false)).toBe(true);
    expect(shouldShow('auto', true, true)).toBe(false);
    expect(shouldShow('auto', false, false)).toBe(false);
    expect(shouldShow('on', false, true)).toBe(true);
    expect(shouldShow('off', true, false)).toBe(false);
  });

  test('presser sends only changed keys and releases all', () => {
    const log: string[] = [];
    const p = new KeyPresser({ keyDown: (k) => log.push('+' + k), keyUp: (k) => log.push('-' + k) });
    p.set(1, ['KeyZ']);
    p.set(2, ['ArrowUp']);
    p.set(1, ['KeyZ', 'KeyX']);
    p.set(2, ['ArrowUp', 'ArrowRight']);
    p.set(2, ['ArrowRight']);
    expect(log).toEqual(['+KeyZ', '+ArrowUp', '+KeyX', '+ArrowRight', '-ArrowUp']);
    log.length = 0;
    p.releaseAll();
    expect(log.sort()).toEqual(['-ArrowRight', '-KeyX', '-KeyZ']);
  });

  test('two fingers on same key keep it held until both lift', () => {
    const log: string[] = [];
    const p = new KeyPresser({ keyDown: (k) => log.push('+' + k), keyUp: (k) => log.push('-' + k) });
    p.set(1, ['KeyZ']);
    p.set(2, ['KeyZ']);
    p.set(1, []);
    expect(log).toEqual(['+KeyZ']);
    p.set(2, []);
    expect(log).toEqual(['+KeyZ', '-KeyZ']);
  });

  test('vpad setting defaults to auto and persists', async () => {
    const s = await Store.open('vpad1');
    expect((await s.getSettings()).vpad).toBe('auto');
    await s.putSettings({ ...(await s.getSettings()), vpad: 'off' });
    expect((await s.getSettings()).vpad).toBe('off');
  });
});
