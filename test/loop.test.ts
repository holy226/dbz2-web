import { describe, it, expect } from 'vitest';
import { Loop, stepsDue, toRGBA } from '../src/loop';
import type { Core } from '../src/core';
import type { Input } from '../src/input';
import type { Audio } from '../src/audio';
import type { TextOverlay } from '../src/text/overlay';
import { fakeCanvas } from './text/fake-ctx';
import { trackBase } from '../src/music';

function rig() {
  let runs = 0;
  const core = { fps: 60, sampleRate: 48000, rgb: new Int32Array(61440), ram: new Uint8Array(2048),
    run: () => { runs++; }, onSound: null,
    poke(a: number, v: number) { (this as unknown as { ram: Uint8Array }).ram[a] = v; } } as unknown as Core;
  const input = { poll: () => ({ buttons: 0, hotkeys: [], changed: null }) } as unknown as Input;
  const audio = { push: () => {} } as unknown as Audio;
  const screen = fakeCanvas();
  const off = fakeCanvas();
  const calls = { step: 0, render: 0 };
  const overlay = { step: () => { calls.step++; }, render: () => { calls.render++; } } as unknown as TextOverlay;
  const timings: number[][] = [];
  const loop = new Loop(core, input, audio, screen,
    { onHotkey() {}, onPadChange() {}, onAutosave() {}, onTiming: (a, b) => { timings.push([a, b]); } }, () => off);
  loop.overlay = overlay;
  return { loop, core, screen, off, calls, runs: () => runs, timings };
}

describe('실행 루프', () => {
  it('33.4ms → 2스텝, 나머지 약 0.12ms', () => {
    const r = stepsDue(33.4, 16.639, 4);
    expect(r.steps).toBe(2);
    expect(r.rest).toBeCloseTo(0.122, 2);
  });

  it('오래 멈췄다 돌아오면 4스텝만, 나머지 버림', () => {
    expect(stepsDue(60000, 16.639, 4)).toEqual({ steps: 4, rest: 0 });
  });

  it('toRGBA', () => {
    const out = new Uint8ClampedArray(4);
    toRGBA(new Int32Array([0xff102030 | 0]), out);
    expect([...out]).toEqual([0x10, 0x20, 0x30, 0xff]);
  });

  it('step is called once per core run', () => {
    const r = rig();
    r.loop.speed = 2;
    const frame = (r.loop as unknown as { frame(n: number): void; last: number }).frame.bind(r.loop);
    (r.loop as unknown as { last: number }).last = 0;
    frame(1000 / 60 * 2 + 0.1);
    expect(r.runs()).toBe(4);
    expect(r.calls.step).toBe(4);
    expect(r.calls.render).toBe(1);
  });

  it('배속 중엔 음악 트랙을 쉬게 하고, 보통 속도로 돌아오면 되돌린다', () => {
    const r = rig();
    const ram = r.core.ram;
    for (let k = 0; k < 8; k++) ram[trackBase(k)] = 0xff;
    const b = trackBase(4);
    ram.set([3, 0, 0x10, 0x88, 0, 7, 0, 2], b);
    const orig = ram.slice(b, b + 21);
    const L = r.loop as unknown as { frame(n: number): void; last: number };
    r.loop.speed = 2;
    L.last = 0; L.frame(20);
    expect(ram[b + 2] | (ram[b + 3] << 8)).toBe(37989);
    r.loop.speed = 1;
    L.frame(40);
    expect(ram.slice(b, b + 21)).toEqual(orig);
  });

  it('저장 직전 releaseMusic()로 쉬던 음악을 되돌린다', () => {
    const r = rig();
    const ram = r.core.ram;
    for (let k = 0; k < 8; k++) ram[trackBase(k)] = 0xff;
    const b = trackBase(4);
    ram.set([3, 0, 0x10, 0x88, 0, 7, 0, 2], b);
    const orig = ram.slice(b, b + 21);
    const L = r.loop as unknown as { frame(n: number): void; last: number };
    r.loop.speed = 2;
    L.last = 0; L.frame(20);
    r.loop.releaseMusic();
    expect(ram.slice(b, b + 21)).toEqual(orig);
  });

  it('loop scales frame to 1024x960 without smoothing', () => {
    const r = rig();
    r.loop.draw();
    expect(r.screen.width).toBe(1024);
    expect(r.screen.height).toBe(960);
    expect(r.screen.ctx.log).toContainEqual(['set', 'imageSmoothingEnabled', false]);
    expect(r.screen.ctx.log).toContainEqual(['drawImage', r.off, 0, 0, 1024, 960]);
    expect(r.off.ctx.log.some((c) => c[0] === 'putImageData')).toBe(true);
  });

  it('debug timing reports run and overlay ms', () => {
    const r = rig();
    let t = 0;
    r.loop.clock = () => (t += 1); // 시계를 읽을 때마다 1ms
    const loop = r.loop as unknown as { frame(n: number): void; last: number };
    for (let i = 1; i <= 60; i++) { loop.last = 0; loop.frame(1000 / 60 + 0.1); }
    expect(r.timings.length).toBe(1);
    const [emu, text] = r.timings[0];
    expect(typeof emu).toBe('number');
    expect(typeof text).toBe('number');
    expect(emu).toBeGreaterThan(0);
    expect(text).toBeGreaterThan(0);
  });
});

