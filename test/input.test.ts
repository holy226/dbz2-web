import { describe, it, expect } from 'vitest';
import { Bit, FLIPPAD, Input, padButtons } from '../src/input';

function pad(...pressed: number[]): Gamepad {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), touched: false, value: 0 }));
  return { buttons, connected: true, axes: [], id: 'test', index: 0, mapping: 'standard', timestamp: 0 } as unknown as Gamepad;
}
const M = FLIPPAD;

describe('입력', () => {
  it('FlipPad: 글자 A는 1번, B는 0번', () => {
    expect(M.a).toBe(1);
    expect(M.b).toBe(0);
  });

  it('padButtons: 위 + A', () => {
    const p: boolean[] = [];
    p[M.up] = true;
    p[M.a] = true;
    expect(padButtons(p, M)).toBe((1 << Bit.UP) | (1 << Bit.A));
  });

  it('키보드 KeyZ는 A', () => {
    const i = new Input();
    i.keyDown('KeyZ');
    expect(i.poll([]).buttons & (1 << Bit.A)).toBeTruthy();
    i.keyUp('KeyZ');
    expect(i.poll([]).buttons).toBe(0);
  });

  it('패드와 키보드는 OR', () => {
    const i = new Input();
    i.keyDown('KeyX');
    expect(i.poll([pad(M.up)]).buttons).toBe((1 << Bit.UP) | (1 << Bit.B));
  });

  it('단축키는 누르는 순간 한 번만', () => {
    const i = new Input();
    expect(i.poll([pad(M.save)]).hotkeys).toEqual(['save']);
    expect(i.poll([pad(M.save)]).hotkeys).toEqual([]);
    expect(i.poll([pad(M.save)]).hotkeys).toEqual([]);
  });

  it('Select+Start는 menu이고 게임에 보내지 않는다', () => {
    const i = new Input();
    const r = i.poll([pad(M.select, M.start)]);
    expect(r.hotkeys).toEqual(['menu']);
    expect(r.buttons & ((1 << Bit.SELECT) | (1 << Bit.START))).toBe(0);
  });

  it('Start만 누르면 게임에 간다', () => {
    expect(new Input().poll([pad(M.start)]).buttons).toBe(1 << Bit.START);
  });

  it('패드가 빠지면 버튼이 풀리고 알린다', () => {
    const i = new Input();
    const a = i.poll([pad(M.right)]);
    expect(a.changed).toBe('connected');
    expect(a.buttons).toBe(1 << Bit.RIGHT);
    const b = i.poll([null]);
    expect(b.buttons).toBe(0);
    expect(b.connected).toBe(false);
    expect(b.changed).toBe('disconnected');
    expect(i.poll([null]).changed).toBe(null);
  });

  it('suppressHeld: 메뉴를 닫은 버튼은 뗄 때까지 게임에 안 간다', () => {
    const i = new Input();
    i.poll([pad(M.a)]);
    i.suppressHeld();
    expect(i.poll([pad(M.a, M.up)]).buttons).toBe(0);
    expect(i.poll([pad(M.a, M.up)]).buttons).toBe(0);
    expect(i.poll([pad()]).buttons).toBe(0);
    expect(i.poll([pad(M.a)]).buttons).toBe(1 << Bit.A);
  });
});
