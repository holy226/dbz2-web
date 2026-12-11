// 시험용: 글자 무늬를 화면 버퍼에 그린다.
import { CODES, PAIR, SINGLE } from '../../src/text/hangul-tables';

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

/** 두 칸짜리 글자(PAIR 표)를 칸 (cx, cy)부터 그린다. 차지한 칸 수(2)를 돌려준다. */
export function pairLetter(rgb: Int32Array, cx: number, cy: number, ch: string, ink = WHITE, paper = BLACK): number {
  for (let i = 0; i < PAIR.length; i++) {
    const j = PAIR[i]?.indexOf(ch) ?? -1;
    if (j < 0 || ch === ' ') continue;
    tile(rgb, cx * 8, cy * 8, keyOf(i), ink, paper);
    tile(rgb, cx * 8 + 8, cy * 8, keyOf(85 + j), ink, paper);
    return 2;
  }
  throw new Error('두 칸 표에 없는 글자: ' + ch);
}

/** 글자들을 이어서 그린다. 한 칸 표에 있으면 한 칸, 아니면 두 칸. 다음 칸 x를 돌려준다. */
export function word(rgb: Int32Array, cx: number, cy: number, s: string, ink = WHITE, paper = BLACK): number {
  for (const ch of s) cx += SINGLE.includes(ch) && ch !== ' ' ? (letter(rgb, cx, cy, ch, ink, paper), 1) : pairLetter(rgb, cx, cy, ch, ink, paper);
  return cx;
}

/** 글자가 아닌 세 색 칸(괄호·점 그림 대신). */
export function noise(rgb: Int32Array, cx: number, cy: number): void {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) rgb[(cy * 8 + r) * 256 + cx * 8 + c] = [BLACK, WHITE, 0xffff0000 | 0][(r + c) % 3];
}
