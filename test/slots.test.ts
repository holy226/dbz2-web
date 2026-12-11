import { describe, it, expect } from 'vitest';
import { SLOTS, slotLabel } from '../src/slots';

describe('저장 칸', () => {
  it('1번 칸은 예전 빠른 저장 칸을 그대로 쓴다', () => {
    expect(SLOTS).toEqual(['quick', 'slot2', 'slot3']);
  });

  it('빈 칸과 저장한 칸 이름', () => {
    expect(slotLabel(0, null)).toBe('1번 · 비어 있음');
    const t = new Date(2026, 11, 11, 16, 5).getTime();
    expect(slotLabel(2, t)).toBe(`3번 · ${new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`);
  });
});
