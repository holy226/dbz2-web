import { describe, expect, test } from 'vitest';
import { statusLeaders, type Job } from '../../src/text/status';

const J = (text: string, x: number, right: number, y: number): Job => ({ text, x, right, y, mid: y * 32 + 16, ink: 1 });

describe('상태창 위쪽 두 줄 정렬', () => {
  test('레벨/BP 줄과 오르기까지 줄을 같은 폭의 「이름……값」으로 바꾼다', () => {
    const out = statusLeaders([
      J('레벨/BP…………………………11/1800', 4, 28, 4),
      J('레벨', 4, 8, 6), J('오르기까지BP…………크보', 9, 25, 6), J('500', 25, 28, 6),
      J('무도회 암호', 12, 19, 8),
    ]);
    expect(out.map((j) => [j.lead?.label, j.lead?.value, j.x, j.right, j.y])).toEqual([
      ['레벨 / BP', '11 / 1800', 4, 28, 4],
      ['다음 레벨까지 BP', '500', 4, 28, 6],
      [undefined, undefined, 12, 19, 8],
    ]);
  });
  test('다른 화면의 줄은 손대지 않는다', () => {
    const jobs = [J('레벨', 4, 8, 6), J('500', 25, 28, 6)];
    expect(statusLeaders(jobs)).toEqual(jobs);
  });
});

import { partyTable } from '../../src/text/status';

describe('동료 목록 표', () => {
  const rows = [
    J('HP', 10, 12, 2), J('BP', 17, 19, 2), J('BE', 25, 27, 2),
    J('오반', 3, 6, 4), J('60', 12, 14, 4), J('1800', 19, 23, 4), J('55', 26, 28, 4),
    J('/60', 13, 16, 5), J('/55', 27, 30, 5),
    J('천진반', 3, 9, 13), J('75', 12, 14, 13), J('2100', 19, 23, 13), J('60', 26, 28, 13),
    J('/75', 13, 16, 14), J('/60', 27, 30, 14),
  ];
  test('현재/최대를 한 줄로 합치고 제목 가운데에 맞춘다', () => {
    const out = partyTable(rows);
    const at = (y: number) => out.filter((j) => j.y === y).map((j) => [j.text, (j.x + j.right) / 2, !!j.center]);
    expect(at(4)).toEqual([['오반', 4.5, false], ['60/60', 11, true], ['1800', 18, true], ['55/55', 26, true]]);
    expect(at(5)).toEqual([]);
    expect(at(14)).toEqual([]);
    expect(at(13).map((r) => r[0])).toEqual(['천진반', '75/75', '2100', '60/60']);
  });
  test('표 안 글자 크기를 하나로 맞춘다', () => {
    const sizes = new Set(partyTable(rows).map((j) => j.size));
    expect(sizes.size).toBe(1);
  });
  test('HP·BP·BE 제목이 없으면 그대로', () => {
    const jobs = [J('60', 12, 14, 4), J('/60', 13, 16, 5)];
    expect(partyTable(jobs)).toEqual(jobs);
  });
});

import { skillTable } from '../../src/text/status';

describe('필살기 창', () => {
  const rows = [
    J('필살기', 11, 17, 2), J('소모BE', 25, 29, 2),
    J('에너지파', 10, 18, 4), J('10', 27, 29, 4),
    J('사신권', 12, 18, 8), J('80', 27, 29, 8),
    J('사신권・기공포', 11, 22, 10), J('180', 26, 29, 10),
    J('BE', 5, 7, 10), J('태양권', 10, 16, 12), J('30', 27, 29, 12), J('60', 5, 7, 11),
  ];
  test('기술 이름은 같은 칸에서 시작하고, 표 글자 크기는 하나로', () => {
    const out = skillTable(rows);
    const names = out.filter((j) => j.y > 2 && j.x > 8 && !/^\d+$/.test(j.text));
    expect(new Set(names.map((j) => j.x))).toEqual(new Set([10]));
    expect(new Set(out.filter((j) => j.x > 8).map((j) => j.size))).toEqual(new Set([33]));
  });
  test('얼굴 아래 BE 숫자는 건드리지 않는다', () => {
    const out = skillTable(rows);
    expect(out.find((j) => j.text === 'BE')).toEqual(rows[8]);
    expect(out.find((j) => j.text === '60' && j.x === 5)).toEqual(rows[11]);
  });
  test('소모BE 제목이 없으면 그대로', () => {
    const jobs = [J('사신권', 12, 18, 8)];
    expect(skillTable(jobs)).toEqual(jobs);
  });
});
