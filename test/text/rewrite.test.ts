import { describe, expect, test } from 'vitest';
import { PAIR, SINGLE } from '../../src/text/hangul-tables';
import { decodeRaw, hexBytes } from '../../src/text/romtext';
import { Rewriter } from '../../src/text/rewrite';

// 글자 → ROM 바이트(시험용 역변환). 제어: '|'=2, ' '=1, '{A}'=E0, '{N1}'=E3, '!!'=FA.
const CODE = new Map<string, number[]>();
for (let b = 0; b < SINGLE.length; b++) if (SINGLE[b] !== ' ' && !CODE.has(SINGLE[b])) CODE.set(SINGLE[b], [b]);
PAIR.forEach((p, b) => {
  if (!p) return;
  for (let j = 0; j < p.length; j++) if (p[j] !== ' ' && !CODE.has(p[j])) CODE.set(p[j], [b, 85 + j]);
});
function encode(s: string): string {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const t = s.slice(i);
    const ph = /^\{([ABC]|N[123]|F[1-9])\}/.exec(t);
    if (ph) {
      const k = ph[1];
      out.push(k.length === 1 ? 0xe0 + 'ABC'.indexOf(k) : k[0] === 'N' ? 0xe2 + Number(k[1]) : 0xf0 + Number(k[1]));
      i += ph[0].length - 1;
    } else if (t.startsWith('!!')) { out.push(0xfa); i++; }
    else if (s[i] === '|') out.push(2);
    else if (s[i] === ' ') out.push(1);
    else {
      const c = CODE.get(s[i]);
      if (!c) throw new Error('인코딩 불가: ' + s[i]);
      out.push(...c);
    }
  }
  return out.map((b) => b.toString(16).padStart(2, '0')).join('');
}
const row = (key: string, raw: string, text: string) => `${key}\t${encode(raw)}\t${text}\t${encode(raw)}`;

const TSV = [
  'N0\t01\t\t01',
  row('N4', '크리린', '크리링'),
  row('N7', '챠오주', '차오즈'),
  row('N1', '오공', '손오공'),
  row('N80', '4신권', '사신권'),
  row('5AFF6', '적과 만나버렸구나!!', '적과 마주쳤구나!'),
  row('2B22A', '적과 전투를 하기위해|가까은 혹성에 내렸다!!', '적과 싸우기 위해|가까운 행성에 착륙했다!'),
  row('1A61E', '{B}{N2}은 {N1}의 데미지!!', '{B}{N2}이 공격을 받았다!|피해량  {N1}'),
  row('1A7AC', '카드 {A}를 입수했다!!', '{A} 카드를 얻었다!'),
  row('11111', '하지만 그때|모두 도망쳤다', '그러나 그 순간|모두가 달아났다'),
  row('22222', '하지만 그때|아무도 없다', '그런데 그때|아무도 없었다'),
].join('\n');

describe('decodeRaw', () => {
  test('round-trips encoded text with placeholders', () => {
    expect(decodeRaw(hexBytes(encode('카드 {A}를 입수했다!!')))
      .replace(/ /g, '')).toBe('카드{A}를입수했다!!');
  });
});

const one = (r: Rewriter, text: string) => r.lines([{ text, x: 1, y: 20 }])[0];

describe('Rewriter', () => {
  test('replaces a whole ROM line with the polished line', () => {
    expect(one(new Rewriter(TSV), '적과 만나버렸구나!!')).toBe('적과 마주쳤구나!');
  });

  test('matches multi-line rows line by line', () => {
    const r = new Rewriter(TSV);
    expect(r.lines([{ text: '적과 전투를 하기위해', x: 2, y: 20 }, { text: '가까운 혹성에 내렸다!!', x: 2, y: 22 }]))
      .toEqual(['적과 싸우기 위해', '가까운 행성에 착륙했다!']);
  });

  test('fills name and number slots with fixed names and particles', () => {
    const r = new Rewriter(TSV);
    expect(one(r, '챠오주은 30의 데미지!!')).toBe('차오즈가 공격을 받았다! 피해량 30');
    expect(one(r, '카드 엄라왕를 입수했다!!')).toBe('염라대왕 카드를 얻었다!');
  });

  test('shows the same share of the polished line while typing', () => {
    const out = one(new Rewriter(TSV), '적과 만나버');
    expect('적과 마주쳤구나!'.startsWith(out)).toBe(true);
    expect(out.length).toBeGreaterThan(1);
  });

  test('uses neighbouring rows to pick between rows sharing a line', () => {
    const r = new Rewriter(TSV);
    expect(r.lines([{ text: '하지만 그때', x: 3, y: 10 }, { text: '아무도 없다', x: 3, y: 12 }]))
      .toEqual(['그런데 그때', '아무도 없었다']);
    expect(r.lines([{ text: '하지만 그때', x: 3, y: 10 }, { text: '모두 도망쳤다', x: 3, y: 12 }]))
      .toEqual(['그러나 그 순간', '모두가 달아났다']);
  });

  test('falls back to name fixes and particle repair', () => {
    const r = new Rewriter(TSV);
    expect(one(r, '크리린 오공 야무치')).toBe('크리링 오공 야무치');
    expect(one(r, '4신권 80')).toBe('사신권 80');
    expect(one(r, '챠오주은 도망갔다')).toBe('차오즈는 도망갔다');
  });
});

describe('Rewriter word fixes', () => {
  test('replaces each name once, even when targets chain', () => {
    const tsv = [TSV, row('N90', '에네르기파', '에너지파'), row('N91', '가메하메파', '에네르기파'), row('N92', '연발 기공파', '연속 기공파')].join('\n');
    const r = new Rewriter(tsv);
    expect(one(r, '에네르기파 10 가메하메파 20')).toBe('에너지파 10 에네르기파 20');
    expect(one(r, '연발기공파 50')).toBe('연속 기공파 50');
  });
});

describe('Rewriter safety', () => {
  const tsv = [TSV,
    row('N71', '도망', '도망'),
    row('33333', '도망|하지만 그때', '도망쳤지만|이미 늦었다'),
    row('44444', '어떤 일이|일어날까 고르게나', '자 보게. 무슨 일이 생길까?'),
  ].join('\n');
  test('menu words are never taken as dialogue lines', () => {
    expect(one(new Rewriter(tsv), '도망')).toBe('도망');
  });
  test('rows whose line counts differ are not split line by line', () => {
    expect(one(new Rewriter(tsv), '어떤 일이')).toBe('어떤 일이');
  });
});

describe('Rewriter typing guard', () => {
  test('a two-letter line is not completed from a longer sentence', () => {
    const tsv = [TSV, row('55555', '전투에서 이겼다', 'Z전사들이 이겼다')].join('\n');
    expect(one(new Rewriter(tsv), '전투')).toBe('전투');
  });
});

describe('Rewriter text fixes', () => {
  test('polished rows get the same spelling fixes as dialogue', () => {
    const tsv = [TSV, row('66666', '적과 만나버렸구나 카드', '카낫사 행성에 프리더가')].join('\n');
    expect(one(new Rewriter(tsv), '적과 만나버렸구나 카드')).toBe('카나사 행성에 프리저가');
  });
});

describe('Rewriter BOM', () => {
  test('a file saved with a BOM still finds the first row', () => {
    const r = new Rewriter('\uFEFF' + row('N4', '크리린', '크리링') + '\n' + TSV);
    expect(one(r, '크리린 야무치')).toBe('크리링 야무치');
  });
});

describe('Rewriter ghost guard', () => {
  const tsv = [TSV,
    row('77777', '그때 모두 도망갔다', '그 순간 모두가 달아났다'),
    row('88888', '그때 모두 카드를 입수했다', '그때 다들 카드를 얻었다'),
  ].join('\n');
  test('a line typed so far that starts several rows stays as it is', () => {
    expect(one(new Rewriter(tsv), '그때 모두')).toBe('그때 모두');
  });
  test('a line shared by rows is left alone without neighbours to confirm', () => {
    expect(one(new Rewriter(tsv), '하지만 그때')).toBe('하지만 그때');
  });
  test('a typed prefix of exactly one row still follows it', () => {
    expect('그 순간 모두가 달아났다'.startsWith(one(new Rewriter(tsv), '그때 모두 도망'))).toBe(true);
  });

  test('장 이름처럼 「!」가 낀 이름표도 대사 파일 이름으로 바꾼다 (고! 나메크성! → 나메크성으로!)', () => {
    const r = new Rewriter(row('N135', '고! 나메크성!', '나메크성으로!'));
    expect(one(r, '고! 나메크성!')).toBe('나메크성으로!');
    expect(one(r, '고!나메크성!')).toBe('나메크성으로!');
  });
});
