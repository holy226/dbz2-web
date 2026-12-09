import { describe, expect, test } from 'vitest';
import { TextOverlay, applyTextMode } from '../../src/text/overlay';
import { Caption } from '../../src/text/caption';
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

describe('검토 수정', () => {
  test('applyTextMode smooths canvas only in hd mode', () => {
    const cls = new Set<string>();
    const canvas = { classList: { toggle: (c: string, on: boolean) => { if (on) cls.add(c); else cls.delete(c); } } } as unknown as HTMLCanvasElement;
    applyTextMode(canvas, 'hd');
    expect(cls.has('smooth')).toBe(true);
    applyTextMode(canvas, 'original');
    expect(cls.has('smooth')).toBe(false);
  });

  test('caption find survives tsv missing name slot rows', () => {
    const c = new Caption('N0\t01\t\t01\n181CE\t01\t가나\tf1\n');
    const ram = new Uint8Array(2048);
    ram[83] = 1; ram[90] = 0xce; ram[91] = 0x81;
    expect(() => c.find(new Int32Array(61440), ram)).not.toThrow();
  });

  test('render error falls back to original once and reports once', () => {
    const errors: unknown[] = [];
    const o = new TextOverlay(fakeCtx(), (e) => errors.push(e));
    (o as unknown as { hangul: { draw(): void } }).hangul = { draw() { throw new Error('boom'); } };
    const ctx = fakeCtx();
    expect(() => o.render(ctx, screenWithText(), new Uint8Array(2048), 0)).not.toThrow();
    expect(() => o.render(ctx, screenWithText(), new Uint8Array(2048), 0)).not.toThrow();
    expect(errors.length).toBe(1);
  });

  test('reset after state load clears stale caption', () => {
    const c = new Caption('N0\t01\t\t01\n');
    c.message = '예전 대사';
    c.find(new Int32Array(61440), new Uint8Array(2048));
    expect(c.message).toBe('예전 대사'); // 원본 동작: 같은 화면이면 이전 문장 유지
    const o = new TextOverlay(fakeCtx());
    (o as unknown as { caption: Caption }).caption = c;
    c.message = '예전 대사';
    o.reset();
    c.find(new Int32Array(61440), new Uint8Array(2048));
    expect(c.message).toBe('');
  });
});

describe('페이지 넘김 잔상', () => {
  function withStubCaption(o: TextOverlay) {
    const stub = { message: '다듬은 대사', area: { x: 8, y: 112, w: 200, h: 48 }, find() {}, paint() {}, fade() {} };
    (o as unknown as { caption: unknown }).caption = stub;
    return stub;
  }
  const texts = (ctx: ReturnType<typeof fakeCtx>) => ctx.log.filter((c) => c[0] === 'fillText').map((c) => c[1]);

  test('old page lines are not redrawn while the box is being cleared', () => {
    const o = new TextOverlay(fakeCtx());
    const cap = withStubCaption(o);
    o.render(fakeCtx(), screenWithText(), new Uint8Array(2048), 0); // 다듬은 대사가 덮고 있는 동안 원문 줄을 기억
    cap.message = '';
    const ctx = fakeCtx();
    o.render(ctx, screenWithText(), new Uint8Array(2048), 0.02);
    expect(texts(ctx)).not.toContain('오룡');
  });

  test('new lines in the box are still drawn after the page turns', () => {
    const o = new TextOverlay(fakeCtx());
    const cap = withStubCaption(o);
    o.render(fakeCtx(), blankScreen(), new Uint8Array(2048), 0);
    cap.message = '';
    const ctx = fakeCtx();
    o.render(ctx, screenWithText(), new Uint8Array(2048), 0.02);
    expect(texts(ctx)).toContain('오룡');
  });
});
