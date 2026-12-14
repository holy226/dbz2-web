import { describe, expect, test } from 'vitest';
import { scale2x, scale4x } from '../../src/hd/upscale';

describe('원작 그림 키우기(Scale2x·Scale4x)', () => {
  test('한 색 그림은 그대로 한 색', () => {
    const out = scale4x(new Int32Array(6).fill(7), 2, 3);
    expect(out.length).toBe(8 * 12);
    expect(out.every((v) => v === 7)).toBe(true);
  });
  test('대각선 계단은 모서리를 메워 매끄럽게 (EPX 규칙)', () => {
    // 1 0
    // 1 1   → 오른쪽 위 0 칸의 왼쪽 아래 조각은 1로 메운다
    const out = scale2x(new Int32Array([1, 0, 1, 1]), 2, 2);
    expect([...out]).toEqual([
      1, 1, 0, 0,
      1, 1, 1, 0,
      1, 1, 1, 1,
      1, 1, 1, 1,
    ]);
  });
});
