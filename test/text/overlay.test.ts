import { describe, expect, test } from 'vitest';
import { TextOverlay } from '../../src/text/overlay';
import { fakeCtx } from './fake-ctx';
import { blankScreen, letter } from './glyph-helpers';

function screenWithText(): Int32Array {
  const rgb = blankScreen();
  letter(rgb, 2, 15, '오');
  letter(rgb, 3, 15, '용');
  return rgb;
}

describe('TextOverlay', () => {
  test('overlay draws hangul only without tsv', () => {
    const o = new TextOverlay(fakeCtx());
    o.setTsv(null);
    const ctx = fakeCtx();
    o.step(new Uint8Array(2048));
    o.render(ctx, screenWithText(), new Uint8Array(2048), 0);
    expect(ctx.log.filter((c) => c[0] === 'fillText').map((c) => c[1])).toEqual(['오룡']);
  });

  test('original mode draws nothing', () => {
    const o = new TextOverlay(fakeCtx());
    o.mode = 'original';
    const ctx = fakeCtx();
    o.render(ctx, screenWithText(), new Uint8Array(2048), 0);
    expect(ctx.log).toEqual([]);
  });

  test('overlay with tsv still draws hangul when no dialogue box', () => {
    const o = new TextOverlay(fakeCtx());
    o.setTsv('N0\t01\t\t01\n181CE\t4459\t가나\t4459\n');
    const ctx = fakeCtx();
    o.render(ctx, screenWithText(), new Uint8Array(2048), 0);
    expect(ctx.log.some((c) => c[0] === 'fillText' && c[1] === '오룡')).toBe(true);
    expect(ctx.log.some((c) => c[0] === 'drawImage')).toBe(false);
  });
});
