import { describe, expect, test } from 'vitest';
import { line } from '../../src/text/pret';
import { Hangul } from '../../src/text/hangul';
import { Caption } from '../../src/text/caption';
import { fakeCtx } from './fake-ctx';
import { blankScreen, letter } from './glyph-helpers';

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
});
