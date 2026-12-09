import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROM = fileURLToPath(new URL('../local/rom.nes', import.meta.url));
const MOD = fileURLToPath(new URL('../public/core/nestopia.js', import.meta.url));
const suite = existsSync(ROM) ? describe : describe.skip;

function fnv(a: Uint32Array): number {
  let h = 0x811c9dc5;
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0;
  return h;
}

suite('Nestopia wasm 스모크', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let M: any;
  const frame = () => new Uint32Array(M.HEAPU32.buffer, M._dbz_frame(), 256 * 240).slice();

  beforeAll(async () => {
    const { default: create } = await import(pathToFileURL(MOD).href);
    M = await create();
    const rom = readFileSync(ROM);
    const p = M._malloc(rom.length);
    M.HEAPU8.set(rom, p);
    expect(M._dbz_init(p, rom.length)).toBe(1);
    M._free(p);
  });

  it('600프레임 실행 후 화면이 그려진다', () => {
    for (let i = 0; i < 600; i++) M._dbz_run(0);
    expect(new Set(frame()).size).toBeGreaterThanOrEqual(2);
    expect(M._dbz_bad()).toBe(0);
  });

  it('fps와 샘플레이트', () => {
    const fps = M._dbz_fps();
    expect(fps).toBeGreaterThan(60.0);
    expect(fps).toBeLessThan(60.2);
    expect(M._dbz_sample_rate()).toBeGreaterThan(0);
  });

  it('소리와 RAM 포인터', () => {
    M._dbz_run(0);
    expect(M._dbz_audio_frames()).toBeGreaterThan(0);
    expect(M._dbz_audio()).not.toBe(0);
    expect(M._dbz_ram()).not.toBe(0);
  });

  it('상태 저장 후 불러오면 같은 프레임이 나온다', () => {
    const size = M._dbz_state_size();
    expect(size).toBeGreaterThan(0);
    const buf = M._malloc(size);
    expect(M._dbz_save(buf)).toBe(1);
    for (let i = 0; i < 60; i++) M._dbz_run(i & 8 ? 1 << 3 : 0);
    const a = fnv(frame());
    expect(M._dbz_load(buf, size)).toBe(1);
    for (let i = 0; i < 60; i++) M._dbz_run(i & 8 ? 1 << 3 : 0);
    const b = fnv(frame());
    M._free(buf);
    expect(a).toBe(b);
  });
});
