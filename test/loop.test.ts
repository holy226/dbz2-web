import { describe, it, expect } from 'vitest';
import { Loop, stepsDue, toRGBA, hideEdges, hideSides } from '../src/loop';
import type { Core } from '../src/core';
import type { Input } from '../src/input';
import type { Audio } from '../src/audio';
import type { TextOverlay } from '../src/text/overlay';
import { fakeCanvas } from './text/fake-ctx';
const trackBase = (k: number) => 1358 + 21 * k;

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

  it('맨 아래 8줄: 바로 위 8줄이 한 색이면 그 색으로 덮는다(지도 스크롤 찌꺼기)', () => {
    const rgb = new Int32Array(61440).fill(0x123456);
    rgb.fill(0, 224 * 256, 232 * 256);
    for (let i = 232 * 256; i < 240 * 256; i++) rgb[i] = i % 7;
    hideEdges(rgb);
    expect(rgb.subarray(232 * 256).every((v) => v === 0)).toBe(true);
  });

  it('맨 위·아래 8줄: 옆에 그림이 차 있으면(지도 화면) 검게 가린다. TV에서 잘려 안 보이던 자리', () => {
    const rgb = new Int32Array(61440);
    for (let i = 0; i < 61440; i++) rgb[i] = 0x100 + (i % 5);
    hideEdges(rgb);
    expect(rgb.subarray(0, 8 * 256).every((v) => v === 0)).toBe(true);
    expect(rgb.subarray(232 * 256).every((v) => v === 0)).toBe(true);
    expect(rgb.subarray(8 * 256, 232 * 256).every((v) => v !== 0)).toBe(true);
  });

  it('맨 위 8줄: 바로 아래 8줄이 한 색이면 그 색으로 덮는다(전투 화면 보라 바탕 유지)', () => {
    const rgb = new Int32Array(61440).fill(0x7527fe);
    rgb[3 * 256 + 10] = 1;
    hideEdges(rgb);
    expect(rgb.subarray(0, 8 * 256).every((v) => v === 0x7527fe)).toBe(true);
  });

  it('지도 좌우 8칸: 지도 줄(한 색으로 꽉 찬 줄이 나오기 전까지)은 검게, 그 아래 메뉴는 그대로', () => {
    const rgb = new Int32Array(61440);
    for (let i = 0; i < 61440; i++) rgb[i] = 0x100 + (i % 5);
    rgb.fill(0x7527fe, 160 * 256, 161 * 256);
    for (let x = 0; x < 16; x++) rgb[50 * 256 + x] = 0x5bd; // 바로 안쪽이 한 색이어도 지도 줄이면 검게
    const menu = rgb.slice(160 * 256);
    hideSides(rgb);
    const row = (y: number) => rgb.subarray(y * 256, y * 256 + 256);
    for (const y of [0, 50, 159]) expect([...row(y).subarray(0, 8), ...row(y).subarray(248)].every((v) => v === 0)).toBe(true);
    expect(row(50).subarray(8, 248).every((v) => v !== 0)).toBe(true);
    expect(rgb.slice(160 * 256)).toEqual(menu);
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

  it('각성 영상이 시작되면 그 자리에서 에뮬을 멈추고, 영상이 끝나면 다시 돌린다', () => {
    const r = rig();
    r.loop.speed = 2;
    let playing = false;
    let drawn = 0;
    let checks = 0;
    let left = 2;
    r.loop.awaken = {
      get playing() { return playing; },
      check: () => { checks++; if (checks === 1) { playing = true; return true; } return false; },
      draw: () => { drawn++; if (--left <= 0) playing = false; return playing; },
      reset: () => { playing = false; },
    };
    const L = r.loop as unknown as { frame(n: number): void; last: number };
    L.last = 0;
    L.frame(1000 / 60 * 2 + 0.1);
    expect(r.runs()).toBe(1); // 첫 run 뒤 바로 멈춤
    expect(drawn).toBe(1);
    expect(r.calls.render).toBe(0); // 게임 화면 대신 영상
    L.frame(1000 / 60 * 4 + 0.2);
    expect(r.runs()).toBe(1);
    expect(drawn).toBe(2); // 영상 끝
    L.frame(1000 / 60 * 6 + 0.3);
    expect(r.runs()).toBe(5);
    expect(r.calls.render).toBeGreaterThan(0);
  });

  it('불러오기(resetTune)하면 각성 상태도 처음으로', () => {
    const r = rig();
    let resets = 0;
    r.loop.awaken = { playing: false, check: () => false, draw: () => false, reset: () => { resets++; } };
    r.loop.resetTune();
    expect(resets).toBe(1);
  });

  /** 그림자 실행을 흉내 내는 가짜 코어: 상태 = RAM 사본, 그림자 run은 음악 소리(1000) 한 덩이를 낸다. */
  function tuneRig() {
    const pushed: Int16Array[] = [];
    const ram = new Uint8Array(2048);
    for (let k = 0; k < 8; k++) ram[trackBase(k)] = 0xff;
    ram[47] = 6;
    const b = trackBase(4);
    ram.set([3, 0, 0x10, 0x88, 0, 7, 0, 2], b);
    let quiet = false;
    const core = {
      fps: 60, sampleRate: 48000, rgb: new Int32Array(61440), ram,
      onSound: null as null | ((s: Int16Array) => void), onShadowSound: null as null | ((s: Int16Array) => void),
      run() { if (quiet) core.onShadowSound?.(new Int16Array(4).fill(1000)); else core.onSound?.(new Int16Array(4).fill(10)); },
      poke(a: number, v: number) { ram[a] = v; },
      save: () => ram.slice(),
      shadow(st: Uint8Array, prep?: () => void, after?: () => void, run = true) {
        const back = ram.slice();
        ram.set(st); quiet = true;
        prep?.(); if (run) core.run(); after?.();
        const out = ram.slice(); ram.set(back); quiet = false;
        return out;
      },
    };
    const input = { poll: () => ({ buttons: 0, hotkeys: [], changed: null }) } as unknown as Input;
    const audio = { push: (s: Int16Array) => { pushed.push(s.slice()); } } as unknown as Audio;
    const loop = new Loop(core as unknown as Core, input, audio, fakeCanvas(), { onHotkey() {}, onPadChange() {}, onAutosave() {} }, () => fakeCanvas());
    const L = loop as unknown as { frame(n: number): void; last: number };
    L.last = 0;
    return { loop, ram, b, pushed, frame: (t: number) => L.frame(t) };
  }

  it('배속이면 본 코어 음악 트랙을 쉬게 하고, 그림자 음악을 효과음에 섞는다', () => {
    const r = tuneRig();
    r.loop.speed = 2;
    r.frame(20);
    r.frame(40);
    expect(r.ram[r.b + 2] | (r.ram[r.b + 3] << 8)).toBe(37989);
    expect(r.pushed.at(-1)![0]).toBe(1010);
  });

  it('배속 중 저장하면 음악 트랙이 살아 있는 상태로 저장되고, 본 코어는 그대로 쉰다', () => {
    const r = tuneRig();
    const orig = r.ram.slice(r.b, r.b + 21);
    r.loop.speed = 2;
    r.frame(20);
    const st = r.loop.saveState();
    expect(st.slice(r.b, r.b + 21)).toEqual(orig);
    expect(r.ram[r.b + 2] | (r.ram[r.b + 3] << 8)).toBe(37989);
  });

  it('보통 속도에선 그림자를 쓰지 않는다', () => {
    const r = tuneRig();
    const orig = r.ram.slice();
    r.frame(20);
    expect(r.ram).toEqual(orig);
    expect(r.pushed.at(-1)![0]).toBe(10);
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

