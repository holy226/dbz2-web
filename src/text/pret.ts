// 격신프리저HD 개정판 Pret.cs에서 옮김 (GPL v2).
// 이름 교정, 글자 폭 어림, 한 줄 그리기.

export const FONT_FAMILY = 'DBZPretendard';

const FIXES: [string, string][] = [
  ['엄라대왕', '염라대왕'], ['엄라왕', '염라대왕'], ['염라왕', '염라대왕'],
  ['계왕권3배', '3배 계왕권'], ['계왕권10배', '10배 계왕권'], ['계왕권20배', '20배 계왕권'],
  ['슈퍼원기옥', '슈퍼 원기옥'], ['수퍼원기옥', '슈퍼 원기옥'],
  ['스타퍼', '시간 정지'], ['프리더', '프리저'], ['크리린', '크리링'],
  ['챠오즈', '차오즈'], ['챠오주', '차오즈'], ['차오주', '차오즈'],
  ['저보은', '자봉'], ['리크무', '리쿰'], ['구르드', '굴드'], ['바터', '버터'],
  ['오용', '오룡'], ['신용', '신룡'], ['프알', '푸알'], ['카났사', '카나사'],
  ['미스터포포', '미스터 포포'], ['가메하메파', '에네르기파'], ['수퍼', '슈퍼'],
  ['개리크포', '갤릭포'], ['이레져', '이레이저'], ['점장이', '점쟁이'],
  ['도도무파', '도돔파'], ['하나이무로', '하나이므로'],
];

export function fix(s: string): string {
  for (const [a, b] of FIXES) s = s.split(a).join(b);
  return s;
}

const f = Math.fround;

/** 글자 하나의 폭(글자 크기 대비). C# float 값 그대로. */
export function unit(c: string): number {
  if (c === ' ') return f(0.28);
  if (c >= '0' && c <= '9') return f(0.62);
  if ('!,.:;·‘’'.includes(c)) return f(0.32);
  if (c < '\u0080') return c >= 'A' && c <= 'Z' ? f(0.71) : f(0.54);
  if (c === '「' || c === '」' || c === '“' || c === '”') return f(0.51);
  return f(0.87);
}

/** C#과 같은 float 누적으로 폭을 어림한다. */
export function width(s: string, size: number): number {
  let n = 0;
  for (const c of s) n = f(n + f(size * unit(c)));
  return n;
}

export function line(_ctx: CanvasRenderingContext2D, _s: string, _ink: string, _x: number, _midY: number,
                     _size: number, _width: number): void {
  throw new Error('Task 5');
}
