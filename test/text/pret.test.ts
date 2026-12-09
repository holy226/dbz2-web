import { describe, expect, test } from 'vitest';
import { fix, unit, width , josa, fixRom, fixText } from '../../src/text/pret';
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

describe('josa', () => {
  test('fixes particles after known names from the ROM', () => {
    expect(josa('오반가 공격')).toBe('오반이 공격');
    expect(josa('야무치은')).toBe('야무치는');
    expect(josa('이어천진반가')).toBe('이어천진반이');
    expect(josa('나부을 쓰러뜨렸다')).toBe('나부를 쓰러뜨렸다');
    expect(josa('크리링를')).toBe('크리링을');
    expect(josa('염라대왕를')).toBe('염라대왕을');
    expect(josa('베지터으로')).toBe('베지터로');
  });
  test('leaves correct particles and ordinary words alone', () => {
    expect(josa('오공이 왔다')).toBe('오공이 왔다');
    expect(josa('하나이')).toBe('하나이');
    expect(josa('가지고있는')).toBe('가지고있는');
    expect(josa('오반가지고')).toBe('오반가지고');
    expect(josa('피콜로와 오반과')).toBe('피콜로와 오반과');
  });
});

describe('fixRom', () => {
  test('keeps ROM energy wave and kamehameha apart', () => {
    expect(fixRom('에네르기파 10 / 가메하메파 20 / 확산에네르기파')).toBe('에너지파 10 / 에네르기파 20 / 확산에너지파');
    expect(fixRom('4신권 에스퍼')).toBe('사신권 초능력');
    expect(fix('에네르기파')).toBe('에네르기파');
  });
});

describe('fixText', () => {
  test('unifies place name spelling and applies HD fixes', () => {
    expect(fixText('카낫사인 「여긴 카낫사 행성이다」 프리더')).toBe('카나사인 「여긴 카나사 행성이다」 프리저');
  });
});
