import { describe, expect, test } from 'vitest';
import { line } from '../../src/text/pret';
import { Hangul } from '../../src/text/hangul';
import { Caption } from '../../src/text/caption';
import { fakeCtx } from './fake-ctx';
import { blankScreen, letter, noise, pairLetter, word } from './glyph-helpers';

const CREAM = 0xff000000 | 16242853;

describe('그리기', () => {
  test('line draws at baseline midY+0.35*size and squeezes to width', () => {
    const ctx = fakeCtx({ measure: 200 });
    line(ctx, '가나', '#0c1b2d', 10, 100, 40, 100);
    expect(ctx.log).toContainEqual(['translate', 10, 114]);
    expect(ctx.log).toContainEqual(['scale', 0.5, 1]);
    expect(ctx.log).toContainEqual(['fillText', '가나', 0, 0]);
    expect(ctx.log).toContainEqual(['set', 'fillStyle', '#0c1b2d']);
  });

  test('line does not stretch short text', () => {
    const ctx = fakeCtx({ measure: 50 });
    line(ctx, '가', '#000000', 0, 0, 40, 100);
    expect(ctx.log).toContainEqual(['scale', 1, 1]);
  });

  test('hangul.draw fills paper and writes fixed text per run of letters', () => {
    const rgb = blankScreen();
    letter(rgb, 2, 15, '오');
    letter(rgb, 3, 15, '용');
    const ctx = fakeCtx();
    new Hangul().draw(ctx, rgb);
    const texts = ctx.log.filter((c) => c[0] === 'fillText').map((c) => c[1]);
    expect(texts).toEqual(['오룡']);
    expect(ctx.log.some((c) => c[0] === 'fillRect' && c[1] === 64)).toBe(true);
  });

  test('caption layer leaves excluded cells clear', () => {
    const rgb = blankScreen();
    for (let y = 160; y < 208; y++) for (let x = 40; x < 200; x++) rgb[y * 256 + x] = CREAM;
    rgb[170 * 256 + 60] = 0xffff0000 | 0;
    const c = new Caption('N0\t01\t\t01\n');
    c.message = '가나';
    c.area = { x: 40, y: 160, w: 160, h: 48 };
    c.progress = 1;
    c.shown = 2;
    const ctx = fakeCtx();
    const layer = fakeCtx();
    c.paint(ctx, layer, rgb, 0, false);
    expect(layer.log).toContainEqual(['clearRect', 60 * 4 - 2, 170 * 4 - 2, 8, 8]);
    expect(layer.log.some((x) => x[0] === 'fillText' && x[1] === '가나')).toBe(true);
    expect(ctx.log[ctx.log.length - 1][0]).toBe('drawImage');
  });

  test('fade is no-op after 55ms', () => {
    const rgb = blankScreen();
    for (let y = 160; y < 208; y++) for (let x = 40; x < 200; x++) rgb[y * 256 + x] = CREAM;
    const c = new Caption('N0\t01\t\t01\n');
    c.message = '가나다라';
    c.area = { x: 40, y: 160, w: 160, h: 48 };
    c.progress = 0.5;
    c.shown = 2;
    c.paint(fakeCtx(), fakeCtx(), rgb, 10, true);
    const early = fakeCtx();
    c.fade(early, 10.01);
    expect(early.log.some((x) => x[0] === 'fillRect')).toBe(true);
    const late = fakeCtx();
    c.fade(late, 10.06);
    expect(late.log.some((x) => x[0] === 'fillRect')).toBe(false);
  });

  test('choices draw whole once the body is fully shown', () => {
    const rgb = blankScreen();
    for (let y = 160; y < 216; y++) for (let x = 40; x < 240; x++) rgb[y * 256 + x] = CREAM;
    const c = new Caption('N0\t01\t\t01\n');
    c.message = '들어가 볼까?| 예          아니요';
    c.area = { x: 40, y: 160, w: 200, h: 56 };
    c.choices = 1;
    c.choicesX = [130];
    c.choiceY = [187];
    c.progress = 9 / 21; // 본문 7자 + 2자: 예전에는 '아'에서 잘렸다
    const layer = fakeCtx();
    c.paint(fakeCtx(), layer, rgb, 0, false);
    const texts = layer.log.filter((x) => x[0] === 'fillText').map((x) => x[1]);
    expect(texts).toContain('들어가 볼까?');
    expect(texts).toContain('아니요');
  });

  describe('필살기 창', () => {
    const draws = (rgb: Int32Array) => {
      const ctx = fakeCtx();
      new Hangul().draw(ctx, rgb);
      const out: { text: unknown; x: unknown }[] = [];
      ctx.log.forEach((c, i) => { if (c[0] === 'fillText') out.push({ text: c[1], x: ctx.log[i - 2][1] }); });
      return out;
    };

    test('이름을 고쳐 숫자로 시작해도 오른쪽으로 밀지 않는다', () => {
      const rgb = blankScreen();
      word(rgb, 10, 6, '계왕권3배');
      expect(draws(rgb)).toContainEqual({ text: '3배 계왕권', x: 320 });
    });

    test('이름에 붙은 소모량은 따로 오른쪽 끝에 맞춘다', () => {
      const rgb = blankScreen();
      const end = word(rgb, 10, 6, '포호160');
      const out = draws(rgb);
      expect(out.map((o) => o.text)).toEqual(['포호', '160']);
      expect(out[0].x).toBe(320);
      expect(out[1].x as number).toBeGreaterThan((end - 3) * 32);
    });

    test('괄호 같은 그림 사이에 낀 제목은 가운데에 둔다', () => {
      const rgb = blankScreen();
      noise(rgb, 10, 4);
      const end = word(rgb, 11, 4, '필살기');
      noise(rgb, end, 4);
      const out = draws(rgb);
      expect(out[0].text).toBe('필살기');
      expect(out[0].x as number).toBeGreaterThan(11 * 32 + 20);
    });
  });
});

describe('상태창 고치기', () => {
  test('글자 바로 위에 홀로 있는 「꿈」은 남은 탁점이라 쓰지 않는다', () => {
    const rgb = blankScreen();
    letter(rgb, 10, 6, '꿈');
    letter(rgb, 10, 7, '보');
    letter(rgb, 11, 7, '부');
    const ctx = fakeCtx();
    new Hangul().draw(ctx, rgb);
    const texts = ctx.log.filter((c) => c[0] === 'fillText').map((c) => c[1]);
    expect(texts).toEqual(['보부']);
  });

  test('낱말 속 「꿈」은 그대로 둔다', () => {
    const rgb = blankScreen();
    letter(rgb, 10, 16, '꿈');
    letter(rgb, 11, 16, '은');
    const ctx = fakeCtx();
    new Hangul().draw(ctx, rgb);
    expect(ctx.log.filter((c) => c[0] === 'fillText').map((c) => c[1])).toEqual(['꿈은']);
  });

  test('「레벨 오르기까지 BP……크보500」의 번역 안 된 「크보」(あと)는 지운다', () => {
    const rgb = blankScreen();
    letter(rgb, 8, 4, '…');
    letter(rgb, 9, 4, '…');
    letter(rgb, 10, 4, '크');
    letter(rgb, 11, 4, '보');
    letter(rgb, 12, 4, '5');
    letter(rgb, 13, 4, '0');
    letter(rgb, 14, 4, '0');
    const ctx = fakeCtx();
    new Hangul().draw(ctx, rgb);
    const texts = ctx.log.filter((c) => c[0] === 'fillText').map((c) => c[1]);
    expect(texts.join('|')).not.toContain('크보');
    expect(texts).toContain('500');
  });

  test('줄 가운데 홀로 있는 「암호」는 「무도회 암호」로 넓혀 쓴다', () => {
    const rgb = blankScreen();
    pairLetter(rgb, 14, 6, '암');
    letter(rgb, 16, 6, '호');
    const ctx = fakeCtx();
    new Hangul().draw(ctx, rgb);
    expect(ctx.log.filter((c) => c[0] === 'fillText').map((c) => c[1])).toEqual(['무도회 암호']);
    expect(ctx.log.some((c) => c[0] === 'fillRect' && c[1] === 12 * 32 && c[3] === 7 * 32)).toBe(true);
  });

  test('다른 글자와 한 줄에 있는 「암호」는 그대로 둔다', () => {
    const rgb = blankScreen();
    pairLetter(rgb, 4, 20, '저');
    pairLetter(rgb, 6, 20, '장');
    pairLetter(rgb, 14, 20, '암');
    letter(rgb, 16, 20, '호');
    const ctx = fakeCtx();
    new Hangul().draw(ctx, rgb);
    expect(ctx.log.filter((c) => c[0] === 'fillText').map((c) => c[1])).toContain('암호');
  });
});
