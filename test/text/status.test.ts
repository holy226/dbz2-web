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

import { battleTable, skillTable } from '../../src/text/status';
import { fitWidth, fixRom } from '../../src/text/pret';

describe('필살기 창', () => {
  // 실제 전투 화면(천진반)의 글자 위치
  const rows = [
    J('필살기', 11, 17, 4), J('소모BE', 25, 29, 4),
    J('에네르기파', 10, 18, 6), J('10', 27, 29, 6),
    J('4신권', 10, 15, 10), J('80', 27, 29, 10),
    J('BE', 5, 7, 12), J('4신권', 10, 15, 12), J('기공포', 16, 20, 12), J('180', 26, 29, 12),
    J('60', 5, 7, 13), J('태양권', 10, 16, 14), J('30', 27, 29, 14),
  ];
  test('기술 이름은 가운데 맞춤 없이 왼쪽에서 시작한다', () => {
    const out = skillTable(rows);
    const n = out.find((j) => j.y === 10 && j.text === '4신권')!;
    expect([n.x, n.align]).toEqual([10, 'left']);
  });
  test('한 줄에 둘로 나뉜 이름(사신권・기공포)은 하나로 합쳐 겹치지 않는다', () => {
    const row = skillTable(rows).filter((j) => j.y === 12 && j.x > 8 && !/^\d+$/.test(j.text));
    expect(row.map((j) => [j.text, j.x, j.right, j.refill])).toEqual([['4신권・기공포', 10, 26, true]]);
  });
  test('표 글자 크기는 하나로', () => {
    expect(new Set(skillTable(rows).filter((j) => j.x > 8).map((j) => j.size))).toEqual(new Set([33]));
  });
  test('얼굴 아래 BE 숫자는 건드리지 않는다', () => {
    const out = skillTable(rows);
    expect(out.find((j) => j.text === 'BE')).toEqual(rows[6]);
    expect(out.find((j) => j.text === '60' && j.x === 5)).toEqual(rows[10]);
  });
  test('아래쪽 줄(y=14)에 이름과 붙은 소모량(…파100)도 떼어 소모BE 칸 오른쪽 끝에 맞춘다', () => {
    const out = skillTable([...rows.slice(0, 2), J('계왕권3배', 10, 15, 14), J('에네르기파100', 16, 24, 14)]);
    const row = out.filter((j) => j.y === 14);
    expect(row.map((j) => [j.text, j.x, j.right])).toEqual([['계왕권3배・에네르기파', 10, 26], ['100', 26, 29]]);
  });
  test('떨어져 있어도 소모량은 모두 소모BE 칸 오른쪽 끝에 맞춘다', () => {
    const out = skillTable([...rows.slice(0, 2), J('원기옥', 10, 14, 8), J('60', 20, 22, 8)]);
    expect(out.filter((j) => j.y === 8).map((j) => [j.text, j.x, j.right])).toEqual([['원기옥', 10, 27], ['60', 27, 29]]);
  });
  test('전수검사: 모든 기술 이름 조합(붙은 숫자 포함)이 숫자와 겹치지 않고 칸 안에 들어간다', () => {
    const names = ['빔 건', '연발 기공파', '초에네르기파', '폭발마광포', '4신권', '태양권', '스타퍼', '소기탄', '이레져 건', '계왕권',
      '계왕권3배', '계왕권10배', '계왕권20배', '개리크포', '원기옥', '수퍼원기옥', '입에서광선', '크래셔 볼', '마관광살포', '마섬광',
      '확산에네르기파', '에네르기파', '기원참', '체인지', '폭발파', '에스퍼'];
    const bad: string[] = [];
    for (const a of names) for (const b of ['', ...names]) for (const y of [6, 8, 10, 12, 14, 15]) for (const glue of [false, true]) {
      const cost = '140';
      const pieces = b ? [J(a, 10, 10 + a.length, y), J(b + (glue ? cost : ''), 11 + a.length, 11 + a.length + b.length + (glue ? 3 : 0), y)]
        : [J(a + (glue ? cost : ''), 10, 10 + a.length + (glue ? 3 : 0), y)];
      const out = skillTable([...rows.slice(0, 2), ...pieces, ...(glue ? [] : [J(cost, 26, 29, y)])]).filter((j) => j.y === y);
      const num = out.find((j) => /^\d+$/.test(j.text));
      const name = out.find((j) => !/^\d+$/.test(j.text));
      const text = fixRom(name?.text ?? '');
      if (out.length !== 2 || !num || !name || num.text !== cost || num.right !== 29 || name.right > num.x
        || fitWidth(text, 33) > (name.right - name.x) * 32 - 2) bad.push(`${a}/${b}/${y}/${glue}`);
    }
    expect(bad).toEqual([]);
  });
  test('소모BE 제목이 없으면 그대로', () => {
    const jobs = [J('사신권', 12, 18, 8)];
    expect(skillTable(jobs)).toEqual(jobs);
  });
});

describe('전투 준비 화면 표', () => {
  const rows = [
    J('크리린', 6, 11, 3), J('야무치', 14, 19, 3), J('천진반', 22, 28, 3),
    J('HP', 3, 5, 4), J('57', 8, 10, 4), J('65', 16, 18, 4), J('75', 24, 26, 4),
    J('/80', 9, 12, 5), J('/65', 17, 20, 5), J('/75', 25, 28, 5),
    J('BP', 3, 5, 7), J('2000', 8, 12, 7), J('1800', 16, 20, 7), J('2300', 24, 28, 7),
    J('BE', 3, 5, 9), J('55', 8, 10, 9), J('50', 16, 18, 9), J('60', 24, 26, 9),
    J('/80', 9, 12, 10), J('/50', 17, 20, 10), J('/60', 25, 28, 10),
    J('전투', 4, 7, 22),
  ];
  test('현재/최대를 한 줄로 합쳐 이름 가운데에 맞춘다', () => {
    const out = battleTable(rows);
    const at = (y: number) => out.filter((j) => j.y === y && j.x > 5).map((j) => [j.text, (j.x + j.right) / 2, !!j.center]);
    expect(at(4)).toEqual([['57/80', 8.5, true], ['65/65', 16.5, true], ['75/75', 25, true]]);
    expect(at(5)).toEqual([]);
    expect(at(7).map((r) => r[1])).toEqual([8.5, 16.5, 25]);
    expect(at(9).map((r) => r[0])).toEqual(['55/80', '50/50', '60/60']);
    expect(at(10)).toEqual([]);
  });
  test('표 글자 크기는 하나로, 표 밖 메뉴는 그대로', () => {
    const out = battleTable(rows);
    expect(new Set(out.filter((j) => j.y < 12).map((j) => j.size))).toEqual(new Set([34]));
    expect(out.find((j) => j.text === '전투')).toEqual(rows[rows.length - 1]);
  });
  test('세로 HP·BP·BE 줄 머리가 없으면 그대로', () => {
    const jobs = [J('57', 8, 10, 4), J('/80', 9, 12, 5)];
    expect(battleTable(jobs)).toEqual(jobs);
  });
});
