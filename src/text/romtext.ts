// 웹 추가: ROM 글자 바이트를 화면 글자 표(SINGLE, PAIR)로 풀어 읽는다.
// 대사 파일의 원래 바이트(2번째 칸)로 "화면에 찍히는 원문"을 알아내, 대사 창 밖 글자를 고칠 때 쓴다.
import { PAIR, SINGLE } from './hangul-tables';

/** 원문 조각: 글자 문자열, 또는 자리표시({A}{B}{C}=이름, {N1}~{N3}=숫자, {F1}~{F9}=고정 이름). */
export type Piece = string;

export function hexBytes(hex: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
  return out;
}

/**
 * 바이트 → 원문. 줄바꿈은 '|', 0xFA는 '!!', 0x8E/0x8F는 「」.
 * 이름·숫자 자리는 {A}{B}{C}{N1}{N2}{N3}, 고정 이름(0xF1~0xF9)은 {F1}~{F9}로 남긴다.
 * 들여쓰기·선택지·끝 표시 같은 다른 제어 바이트는 버린다.
 */
export function decodeRaw(bytes: ArrayLike<number>): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 1) s += ' ';
    else if (b === 2) s += '|';
    else if (b === 0xfa) s += '!!';
    else if (b === 0x8e) s += '「';
    else if (b === 0x8f) s += '」';
    else if (b >= 0xe0 && b <= 0xe2) s += '{' + 'ABC'[b - 0xe0] + '}';
    else if (b >= 0xe3 && b <= 0xe5) s += '{N' + (b - 0xe2) + '}';
    else if (b >= 0xf1 && b <= 0xf9) s += '{F' + (b - 0xf0) + '}';
    else if (b >= 0xe0) continue;
    else {
      const pair = PAIR[b];
      const n = bytes[i + 1];
      if (pair && n !== undefined && n >= 85 && n <= 120 && pair[n - 85] !== ' ') {
        s += pair[n - 85];
        i++;
      } else {
        const c = SINGLE[b];
        if (c !== undefined && c !== ' ') s += c;
      }
    }
  }
  return s;
}
