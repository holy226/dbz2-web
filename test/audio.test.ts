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

import { Pacer } from '../src/ring';

describe('소리 버퍼 목표 자동 조절', () => {
  it('처음엔 작게(약 25ms) 시작한다', () => {
    const p = new Pacer(48000);
    expect(p.targetMs).toBeCloseTo(25, 0);
  });
  it('소리가 오는 중에 모자라면 목표를 늘린다', () => {
    const p = new Pacer(48000);
    p.tick(0.1, true, true);
    expect(p.targetMs).toBeGreaterThan(25);
  });
  it('소리가 멈춘 동안(메뉴 등) 모자란 건 무시한다', () => {
    const p = new Pacer(48000);
    p.tick(0.1, true, false);
    expect(p.targetMs).toBeCloseTo(25, 0);
  });
  it('한동안 끊김이 없으면 다시 줄이되 20ms 아래로는 안 간다', () => {
    const p = new Pacer(48000);
    for (let i = 0; i < 5; i++) p.tick(i * 0.01, true, true);
    const high = p.targetMs;
    for (let t = 1; t < 200; t += 0.5) p.tick(t, false, true);
    expect(p.targetMs).toBeLessThan(high);
    expect(p.targetMs).toBeGreaterThanOrEqual(20);
  });
  it('80ms 위로는 안 간다', () => {
    const p = new Pacer(48000);
    for (let i = 0; i < 100; i++) p.tick(i, true, true);
    expect(p.targetMs).toBeLessThanOrEqual(80);
  });
});
