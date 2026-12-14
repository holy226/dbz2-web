import { describe, expect, test } from 'vitest';
import { zipSync } from 'fflate';
import { extractGold, poseRect } from '../../src/hd/super';

/** 가로·세로만 맞춘 가짜 PNG 머리(실제 그림 아님). */
function png(w: number, h: number): Uint8Array {
  const b = new Uint8Array(40);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

describe('초사이어인 그림(HD판 gold5.png)', () => {
  test('자세 칸은 216×208, 한 줄에 4칸(HD판 Variant.Art)', () => {
    expect(poseRect(16)).toEqual({ x: 0, y: 832, w: 216, h: 208 });
    expect(poseRect(5)).toEqual({ x: 216, y: 208, w: 216, h: 208 });
  });
  test('HD판 zip의 Assets/gold5.png나 파일 하나에서 꺼내고, 크기가 다르면 거절', () => {
    const g = png(864, 1040);
    const zip = zipSync({ 'HD/Assets/gold5.png': g, 'HD/Assets/cui5.png': png(864, 1040) });
    expect([...extractGold({ name: 'hd.zip', bytes: zip })!]).toEqual([...g]);
    expect([...extractGold({ name: 'gold5.png', bytes: g })!]).toEqual([...g]);
    expect(extractGold({ name: 'gold5.png', bytes: png(100, 100) })).toBeNull();
    expect(extractGold({ name: 'hd.zip', bytes: zipSync({ 'a.txt': new Uint8Array([1]) }) })).toBeNull();
  });
});
