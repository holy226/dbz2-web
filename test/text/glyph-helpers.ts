// 시험용: 글자 무늬를 화면 버퍼에 그린다.
import { CODES, SINGLE } from '../../src/text/hangul-tables';

export const BLACK = 0xff000000 | 0;
export const WHITE = 0xffffffff | 0;

/** 8×8 무늬를 (x, y) 픽셀 위치에 그린다. 최상위 비트가 왼쪽 위 칸. */
export function tile(rgb: Int32Array, x: number, y: number, key: bigint, ink: number, paper: number): void {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const bit = (key >> BigInt(63 - (r * 8 + c))) & 1n;
      rgb[(y + r) * 256 + x + c] = bit ? ink : paper;
    }
  }
}

export function keyOf(id: number): bigint {
  for (const [k, v] of CODES) if (v === id) return k;
  throw new Error('무늬 없음: ' + id);
}

/** SINGLE 표의 글자를 칸 (cx, cy)에 그린다. */
export function letter(rgb: Int32Array, cx: number, cy: number, ch: string, ink = WHITE, paper = BLACK): number {
  const id = SINGLE.indexOf(ch);
  if (id < 0) throw new Error('표에 없는 글자: ' + ch);
  tile(rgb, cx * 8, cy * 8, keyOf(id), ink, paper);
  return id;
}

export function blankScreen(color = BLACK): Int32Array {
  return new Int32Array(61440).fill(color);
}
