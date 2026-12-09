import { describe, expect, test } from 'vitest';
import { fix, unit, width } from '../../src/text/pret';
import { Dialogue } from '../../src/text/dialogue';

describe('Pret', () => {
  test('fix applies HD name corrections in order', () => {
    expect(fix('엄라왕과 크리린')).toBe('염라대왕과 크리링');
    expect(fix('계왕권3배')).toBe('3배 계왕권');
    expect(fix('수퍼원기옥')).toBe('슈퍼 원기옥');
    expect(fix('챠오주')).toBe('차오즈');
  });

  test('width sums units', () => {
    expect(width('가 1!', 40)).toBeCloseTo(40 * (0.87 + 0.28 + 0.62 + 0.32), 4);
    expect(unit('A')).toBeCloseTo(0.71, 6);
    expect(unit('a')).toBeCloseTo(0.54, 6);
    expect(unit('「')).toBeCloseTo(0.51, 6);
  });
});

function ram(acc: number): Uint8Array {
  const r = new Uint8Array(2048);
  r[85] = 0;
  r[90] = 0x00; r[91] = 0x80;
  r[83] = 1;
  r[96] = 3; r[97] = 0;
  r[94] = acc;
  return r;
}

describe('Dialogue', () => {
  test('dialogue is typing only when step advances accumulator', () => {
    const d = new Dialogue();
    expect(d.observe(ram(10))).toBe(false);
    expect(d.observe(ram(13))).toBe(true);
    expect(d.observe(ram(14))).toBe(false);
  });

  test('dialogue resets on short ram', () => {
    const d = new Dialogue();
    d.observe(ram(10));
    expect(d.observe(new Uint8Array(10))).toBe(false);
    expect(d.observe(ram(13))).toBe(false);
  });
});
