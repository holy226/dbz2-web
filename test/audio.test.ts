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

import { Ring as R2, catchUp } from '../src/ring';

describe('소리 지연 줄이기', () => {
  const frames = (n: number) => { const f = new Float32Array(n * 2); for (let i = 0; i < n; i++) f[i * 2] = f[i * 2 + 1] = i; return f; };
  it('skip을 주면 그만큼 원본 프레임을 건너뛰며 읽는다', () => {
    const r = new R2(100);
    r.push(frames(10));
    const out = new Float32Array(8);
    r.pull(out, 2);
    expect(Array.from(out.filter((_, i) => i % 2 === 0))).toEqual([0, 1, 3, 4]);
    expect(r.size).toBe(4);
  });
  it('목표보다 많이 쌓이면 조금씩 건너뛰고, 아니면 그대로', () => {
    expect(catchUp(1000, 2400)).toBe(0);
    expect(catchUp(3000, 2400)).toBeGreaterThan(0);
  });
});
