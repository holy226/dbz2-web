import { describe, it, expect } from 'vitest';
import { stepsDue, toRGBA } from '../src/loop';

describe('실행 루프', () => {
  it('33.4ms → 2스텝, 나머지 약 0.12ms', () => {
    const r = stepsDue(33.4, 16.639, 4);
    expect(r.steps).toBe(2);
    expect(r.rest).toBeCloseTo(0.122, 2);
  });

  it('오래 멈췄다 돌아오면 4스텝만, 나머지 버림', () => {
    expect(stepsDue(60000, 16.639, 4)).toEqual({ steps: 4, rest: 0 });
  });

  it('toRGBA', () => {
    const out = new Uint8ClampedArray(4);
    toRGBA(new Int32Array([0xff102030 | 0]), out);
    expect([...out]).toEqual([0x10, 0x20, 0x30, 0xff]);
  });
});
