import { describe, expect, test } from 'vitest';
import { Caption, attach, forApp, wrap } from '../../src/text/caption';

const MINI_TSV = [
  '﻿N0\t01\t\t01',
  'N1\t083a\t손오공\t083a',
  '181CE\t4459\tZ전사들은|놓아주었다.\t4459',
].join('\r\n') + '\r\n';

function ramWith(v: Record<number, number>): Uint8Array {
  const r = new Uint8Array(2048);
  for (const [k, x] of Object.entries(v)) r[Number(k)] = x;
  return r;
}

describe('Caption', () => {
  test('attach picks particle by final consonant', () => {
    expect(attach('오공', '이')).toBe('오공이');
    expect(attach('피콜로', '이')).toBe('피콜로가');
    expect(attach('오반', '로')).toBe('오반으로');
    expect(attach('베지터', '으로')).toBe('베지터로');
    expect(attach('3', '을')).toBe('3을');
    expect(attach('2', '를')).toBe('2를');
    expect(attach('오공', '')).toBe('오공');
  });

  test('format fills names, numbers and particles', () => {
    const c = new Caption(MINI_TSV);
    expect(c.format('{A}이 {B}를 구하려고', ['오반', '피콜로', ''], ['', '', ''])).toBe('오반이 피콜로를 구하려고');
    expect(c.format('{C}{N1}을', ['', '', '크리링'], ['2', '', ''])).toBe('크리링 2번을');
    expect(c.format('{N2}명', ['', '', ''], ['', '7', ''])).toBe('7명');
  });

  test('constructor strips BOM and splits N rows from address rows', () => {
    const c = new Caption(MINI_TSV);
    c.observe(ramWith({ 83: 1, 90: 0xce, 91: 0x81, 85: 0 }));
    expect(c.key).toBe(0x181ce);
    expect(c.techniqueName(1)).toBe('손오공');
  });

  test('wrap breaks on width and keeps | as hard break', () => {
    expect(wrap('가나 다라|마', 40, 40 * 0.87 * 2 + 1)).toEqual(['가나', '다라', '마']);
    expect(wrap('가 나', 40, 1000)).toEqual(['가 나']);
  });

  test('find leaves message empty when no dialogue box', () => {
    const c = new Caption(MINI_TSV);
    c.find(new Int32Array(61440), ramWith({ 83: 1, 90: 0xce, 91: 0x81 }));
    expect(c.message).toBe('');
  });
});

describe('forApp', () => {
  test('PC key hints become pad button names', () => {
    expect(forApp('스카우터를 켰네! X를 눌러 모드를 바꾸게.')).toBe('스카우터를 켰네! B 버튼을 눌러 모드를 바꾸게.');
    expect(forApp('X를 누르면 지도로 돌아갑니다.')).toBe('B 버튼을 누르면 지도로 돌아갑니다.');
  });
});

describe('줄바꿈 개선', () => {
  const W = 592; // 카드 이벤트 창(폭 167) 안쪽
  test('a sentence that needs two lines is split evenly, not with a tail word', () => {
    const lines = wrap('카드의 숫자를 더해서 중력 장치보다 높은 수를 만들게.', 40, W);
    expect(lines.length).toBe(2);
    const [a, b] = lines.map((l) => l.length);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(6);
  });
  test('prefers to break after the end of a sentence', () => {
    expect(wrap('자, 카드를 뒤집어 보게. 무슨 일이 생길까?', 40, W)).toEqual(['자, 카드를 뒤집어 보게.', '무슨 일이 생길까?']);
  });
  test('hard breaks still hold and short text stays on one line', () => {
    expect(wrap('적이 나타났다!|어떻게 할까?', 40, W)).toEqual(['적이 나타났다!', '어떻게 할까?']);
    expect(wrap('가 나', 40, 1000)).toEqual(['가 나']);
  });
  test('estimates Pretendard widths so lines are not squeezed', () => {
    // 실측: 한글 0.92em. 17자는 592px(40px 글자)에 들어가지 않는다.
    expect(wrap('가나다라마바사아자차카타파하가나다', 40, W).length).toBe(1); // 띄어쓰기 없는 낱말은 못 나눔
    expect(wrap('가나다라 마바사아 자차카타 파하가나', 40, W).length).toBe(2); // 0.87로는 590px, 실제는 616px
  });
});
