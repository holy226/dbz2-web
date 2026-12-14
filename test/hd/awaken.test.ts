import { describe, expect, test } from 'vitest';
import { zipSync } from 'fflate';
import { AwakenWatch, extractAwaken, frameAt, parseAwaken } from '../../src/hd/awaken';

// 가짜 영상 묶음: [장수][길이+JPEG 바이트]… (HD판 awaken.bin 형식)
function bin(frames: number[][]): Uint8Array {
  const parts: number[] = [];
  const i32 = (v: number) => parts.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255);
  i32(frames.length);
  for (const f of frames) { i32(f.length); parts.push(...f); }
  return new Uint8Array(parts);
}
const JPG = [0xff, 0xd8, 0xff, 0xe0, 1, 2];

describe('각성 영상 묶음', () => {
  test('장마다 JPEG 위치를 읽는다', () => {
    const b = bin([JPG, [0xff, 0xd8, 0xff, 9]]);
    expect(parseAwaken(b)).toEqual([{ at: 8, len: 6 }, { at: 18, len: 4 }]);
  });
  test('모양이 다르면 null', () => {
    expect(parseAwaken(new Uint8Array([1, 0, 0, 0]))).toBeNull();
    expect(parseAwaken(bin([[1, 2, 3]]))).toBeNull();
    expect(parseAwaken(new Uint8Array([0, 0, 0, 0]))).toBeNull();
  });
  test('HD판 zip의 Assets/awaken.bin이나 파일 하나에서 꺼낸다', () => {
    const b = bin([JPG]);
    const zip = zipSync({ '격신프리저HD 개정판/Assets/awaken.bin': b, '격신프리저HD 개정판/Assets/text.tsv': new Uint8Array([1]) });
    expect([...extractAwaken({ name: 'hd.zip', bytes: zip })!]).toEqual([...b]);
    expect([...extractAwaken({ name: 'awaken.bin', bytes: b })!]).toEqual([...b]);
    expect(extractAwaken({ name: 'hd.zip', bytes: zipSync({ 'a.txt': new Uint8Array([1]) }) })).toBeNull();
  });
  test('초당 24장, 끝나면 -1', () => {
    expect(frameAt(0, 141)).toBe(0);
    expect(frameAt(1, 141)).toBe(24);
    expect(frameAt(5.86, 141)).toBe(140);
    expect(frameAt(5.875, 141)).toBe(-1);
  });
});

/** RAM: 47=1(전투), 48=전투 단계, 512부터 18칸씩 [.., .., HP낮, HP높, .., id(+12)], 814=적 번호. */
function ram(phase: number, enemy: number, hp: Record<number, number>): Uint8Array {
  const m = new Uint8Array(2048);
  m[47] = 1; m[48] = phase; m[814] = enemy;
  let i = 512;
  for (const [id, v] of Object.entries(hp)) { m[i + 12] = +id; m[i + 2] = v & 255; m[i + 3] = v >> 8; i += 18; }
  return m;
}

describe('각성 시점(HD판 Awaken.Watch)', () => {
  test('프리저전에서 크리링이 쓰러지고 그 단계가 끝날 때 한 번 튼다', () => {
    const w = new AwakenWatch();
    expect(w.watch(ram(33, 36, { 1: 300, 4: 50 }))).toBe(false);
    expect(w.watch(ram(33, 36, { 1: 300, 4: 0 }))).toBe(false); // 쓰러진 단계 안
    expect(w.watch(ram(5, 36, { 1: 300, 4: 0 }))).toBe(true); // 단계를 벗어나는 순간
    w.begin();
    expect(w.watch(ram(33, 36, { 1: 300, 4: 0 }))).toBe(false);
    expect(w.watch(ram(5, 36, { 1: 300, 4: 0 }))).toBe(false); // 한 번만
  });
  test('프리저가 아니거나 오공이 쓰러졌으면 틀지 않는다', () => {
    const a = new AwakenWatch();
    a.watch(ram(33, 20, { 1: 300, 4: 0 }));
    expect(a.watch(ram(5, 20, { 1: 300, 4: 0 }))).toBe(false);
    const b = new AwakenWatch();
    b.watch(ram(33, 41, { 1: 0, 4: 0 }));
    expect(b.watch(ram(5, 41, { 1: 0, 4: 0 }))).toBe(false);
  });
  test('reset 뒤에는 다시 틀 수 있다(불러오기)', () => {
    const w = new AwakenWatch();
    w.watch(ram(33, 34, { 1: 1, 4: 0 }));
    expect(w.watch(ram(5, 34, { 1: 1, 4: 0 }))).toBe(true);
    w.begin();
    w.reset();
    w.watch(ram(33, 34, { 1: 1, 4: 0 }));
    expect(w.watch(ram(5, 34, { 1: 1, 4: 0 }))).toBe(true);
  });
});
