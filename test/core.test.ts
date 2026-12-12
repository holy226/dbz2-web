import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCore, type Core } from '../src/core';
import { sramIn } from '../src/sram';

const ROM = fileURLToPath(new URL('../local/rom.nes', import.meta.url));
const MOD = pathToFileURL(fileURLToPath(new URL('../public/core/nestopia.js', import.meta.url))).href;
const suite = existsSync(ROM) ? describe : describe.skip;

suite('Core', () => {
  let core: Core;
  beforeAll(async () => {
    core = await createCore(new Uint8Array(readFileSync(ROM)), MOD);
    for (let i = 0; i < 300; i++) core.run(0);
  });

  it('rgb의 모든 값에 0xFF000000이 켜져 있다', () => {
    core.run(0);
    expect(core.rgb.length).toBe(61440);
    expect(core.rgb.every((v) => v >>> 24 === 0xff)).toBe(true);
  });

  it('frameRam은 run 직전의 ram이다', () => {
    const before = core.ram.slice();
    core.run(0);
    expect(core.frameRam).toEqual(before);
  });

  it('shadow는 ram, frameRam, 다음 화면에 흔적을 남기지 않고 소리도 내지 않는다', () => {
    const s0 = core.save();
    core.run(8);
    const ramA = core.ram.slice(), frA = core.frameRam.slice(), rgbA = core.rgb.slice();

    core.load(s0);
    let sounds = 0;
    core.onSound = () => sounds++;
    const peek = core.shadow(s0, undefined, undefined, true);
    expect(sounds).toBe(0);
    expect(peek.length).toBeGreaterThan(0);
    core.run(8);
    core.onSound = undefined;
    expect(core.ram).toEqual(ramA);
    expect(core.frameRam).toEqual(frA);
    expect(core.rgb).toEqual(rgbA);
  });

  it('run은 onSound로 소리를 보낸다', () => {
    let n = 0;
    core.onSound = (s) => (n += s.length);
    core.run(0);
    core.onSound = undefined;
    expect(n).toBeGreaterThan(0);
  });

  it('poke 값이 ram과 저장 상태에 남는다', () => {
    core.poke(0x10, 0x7f);
    expect(core.ram[0x10]).toBe(0x7f);
    const s = core.save();
    core.poke(0x10, 0);
    core.load(s);
    expect(core.ram[0x10]).toBe(0x7f);
    expect(core.frameRam[0x10]).toBe(0x7f);
  });

  it('잘못된 상태는 예외', () => {
    expect(() => core.load(new Uint8Array(10))).toThrow('저장 상태 복원 실패');
  });

  it('fps와 sampleRate', () => {
    expect(core.fps).toBeGreaterThan(60);
    expect(core.sampleRate).toBeGreaterThan(0);
  });

  it('reset은 켠 직후 상태로 되돌린다', async () => {
    const other = await createCore(new Uint8Array(readFileSync(ROM)), MOD);
    for (let i = 0; i < 120; i++) other.run(0);
    for (let i = 0; i < 200; i++) core.run(i % 2 ? 8 : 0);
    core.reset();
    for (let i = 0; i < 120; i++) core.run(0);
    expect(core.ram).toEqual(other.ram);
    expect(core.rgb).toEqual(other.rgb);
  });

  it('카트리지 저장 칩은 256바이트이고 쓰고 읽을 수 있다', () => {
    const before = core.readSram();
    expect(before.length).toBe(256);
    const b = before.slice();
    b[0] = 0x5a; b[255] = 0xa5;
    core.writeSram(b);
    expect(core.readSram()).toEqual(b);
    core.writeSram(before);
  });

  it('reset해도 카트리지 저장 칩 내용은 남는다', () => {
    const b = core.readSram().slice();
    b[10] = 0x77;
    core.writeSram(b);
    core.reset();
    expect(core.readSram()[10]).toBe(0x77);
  });

  it('저장 상태 안의 게임 저장 기록을 꺼낼 수 있다', () => {
    const b = new Uint8Array(256); b[5] = 0x42;
    core.writeSram(b);
    const st = core.save();
    core.writeSram(new Uint8Array(256));
    const got = sramIn(core, st);
    expect(got?.[5]).toBe(0x42);
    expect(core.readSram()[5]).toBe(0);
  });
});
