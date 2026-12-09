import { describe, it, expect } from 'vitest';
import { resample, Ring } from '../src/audio';

describe('소리', () => {
  it('44100→48000: 441프레임 → 480프레임 ±1', () => {
    const out = resample(new Int16Array(441 * 2), 44100, 48000);
    expect(Math.abs(out.length / 2 - 480)).toBeLessThanOrEqual(1);
  });

  it('같은 비율이면 값 그대로(정규화만)', () => {
    const out = resample(new Int16Array([16384, -32768, 0, 8192]), 48000, 48000);
    expect([...out]).toEqual([0.5, -1, 0, 0.25]);
  });

  it('Ring이 넘치면 오래된 것을 버린다', () => {
    const r = new Ring(4);
    r.push(new Float32Array([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]));
    expect(r.size).toBe(4);
    const out = new Float32Array(8);
    expect(r.pull(out)).toBe(4);
    expect([...out]).toEqual([3, 3, 4, 4, 5, 5, 6, 6]);
  });

  it('빈 Ring은 0을 채운다', () => {
    const out = new Float32Array([9, 9, 9, 9]);
    expect(new Ring(4).pull(out)).toBe(0);
    expect([...out]).toEqual([0, 0, 0, 0]);
  });

  it('Ring.trim은 오래된 것을 버려 목표 길이로 줄인다', () => {
    const r = new Ring(8);
    r.push(new Float32Array([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]));
    r.trim(2);
    expect(r.size).toBe(2);
    const out = new Float32Array(4);
    r.pull(out);
    expect([...out]).toEqual([4, 4, 5, 5]);
  });
});
