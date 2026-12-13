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
