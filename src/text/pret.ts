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

// 웹 추가: ROM 원문에만 쓰는 교정. ROM의 에네르기파는 에너지파이므로 가메하메파(→에네르기파)보다 먼저 바꾼다.
const ROM_FIXES: [string, string][] = [['에네르기파', '에너지파'], ['4신권', '사신권'], ['에스퍼', '초능력']];

// 웹 추가: 다듬은 대사의 표기 통일(이름표·교정표는 카나사, 일부 대사만 카낫사).
const TEXT_FIXES: [string, string][] = [['카낫사', '카나사']];

/** 다듬은 대사(대사 파일 3번째 칸) 교정: HD판 교정표 + 표기 통일. */
export function fixText(s: string): string {
  s = fix(s);
  for (const [a, b] of TEXT_FIXES) s = s.split(a).join(b);
  return s;
}

/** 화면에 찍힌 ROM 원문 교정(다듬은 대사에는 쓰지 않는다). */
export function fixRom(s: string): string {
  for (const [a, b] of ROM_FIXES) s = s.split(a).join(b);
  return fix(s);
}

// 웹 추가: 원래 한글판 ROM은 이름 뒤 조사를 고정으로 찍는다("오반가", "야무치은").
// 다시 그릴 때 아는 이름 뒤의 조사만 받침에 맞게 고친다. 긴 이름을 먼저 본다(손오공 > 오공).
const NAMES = [
  '손오공', '오공', '손오반', '오반', '피콜로', '크리링', '야무치', '천진반', '차오즈', '야찬', '덴데', '카린',
  '무천도사', '부르마', '오룡', '푸알', '카나사', '신룡', '계왕', '염라대왕', '치치', '우마왕', '네일', '최고장로',
  '베지터', '아플', '로베르', '나부', '그프레', '몬레', '네부르', '나플', '크랜베리', '로메', '큐이', '파야',
  '곤마', '자봉', '유우스', '도도리아', '카보스', '기뉴', '지스', '버터', '리쿰', '굴드', '프리저', '포룽가',
  '미스터 포포', '점쟁이',
].sort((a, b) => b.length - a.length);
const JOSA_RE = new RegExp(`(${NAMES.join('|')})(으로|로|[이가을를은는과와])(?![가-힣])`, 'g');

function end(word: string): number {
  const c = word.charCodeAt(word.length - 1) - 44032;
  return c >= 0 && c < 11172 ? c % 28 : 0;
}

/** 받침에 맞춰 조사를 붙인다. */
export function attach(word: string, tail: string): string {
  if (tail === '') return word;
  const last = word[word.length - 1] ?? '';
  const n = last >= '0' && last <= '9' ? ('013678'.includes(last) ? 1 : 0) : end(word);
  const pairs = '이가을를은는과와';
  if (tail === '으로' || tail === '로') return word + (n === 0 || n === 8 ? '로' : '으로');
  const i = pairs.indexOf(tail);
  return word + (i < 0 ? tail : pairs[Math.floor(i / 2) * 2 + (n === 0 ? 1 : 0)]);
}

/** ROM 글자 줄에서 아는 이름 뒤 조사를 고친다. */
export function josa(s: string): string {
  return s.replace(JOSA_RE, (_m, name: string, tail: string) => attach(name, tail));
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

/** 웹 추가: Pretendard Bold 실측 폭(글자 크기 대비)으로 어림한다. 줄바꿈·위치 계산용. */
export function fitWidth(s: string, size: number): number {
  let n = 0;
  for (const c of s) {
    let u: number;
    if (c >= '가' && c <= '힣') u = 0.92;
    else if (c === ' ') u = 0.227;
    else if (c >= '0' && c <= '9') u = 0.59;
    else if ("!,.:;·‘’'".includes(c)) u = 0.3;
    else if (c === '?') u = 0.52;
    else if (c === '…') u = 1;
    else if ('“”「」'.includes(c)) u = 0.574;
    else if (c >= 'A' && c <= 'Z') u = 0.68;
    else if (c < '\u0080') u = 0.56;
    else u = 0.92;
    n += size * u;
  }
  return n;
}

/** C#과 같은 float 누적으로 폭을 어림한다. */
export function width(s: string, size: number): number {
  let n = 0;
  for (const c of s) n = f(n + f(size * unit(c)));
  return n;
}

/** 정수 색(0xAARRGGBB) → CSS 색. */
export function css(v: number): string {
  return '#' + (v & 0xffffff).toString(16).padStart(6, '0');
}

/**
 * 한 줄을 굵은 Pretendard로 그린다. midY는 줄의 세로 가운데, width를 넘으면 가로로 눌러 맞춘다.
 * 원본은 글꼴 상단을 midY - (ascent - 0.35)·size에 두므로 기준선은 midY + 0.35·size다.
 */
export function line(ctx: CanvasRenderingContext2D, s: string, ink: string, x: number, midY: number,
                     size: number, width: number): void {
  if (!s) return;
  ctx.save();
  ctx.font = `bold ${size}px ${FONT_FAMILY}`;
  ctx.fillStyle = ink;
  ctx.textBaseline = 'alphabetic';
  const sx = Math.min(1, width / Math.max(1, ctx.measureText(s).width));
  ctx.translate(x, midY + 0.35 * size);
  ctx.scale(sx, 1);
  ctx.fillText(s, 0, 0);
  ctx.restore();
}
