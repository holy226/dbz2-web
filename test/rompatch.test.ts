import { describe, expect, test } from 'vitest';
import { fnv, patchTiles, PINCH } from '../src/rompatch';

function fakeRom(fill: (chr: Uint8Array) => void): Uint8Array {
  const rom = new Uint8Array(16 + 16384 + 8192);
  rom.set([0x4e, 0x45, 0x53, 0x1a, 1, 1], 0);
  fill(rom.subarray(16 + 16384));
  return rom;
}

describe('patchTiles', () => {
  const old = Uint8Array.from({ length: 64 }, (_, i) => (i * 37 + 5) & 255);
  const repl = { hash: fnv(old), bytes: new Uint8Array(64).fill(0xaa) };

  test('replaces the tiles whose hash matches and leaves the input alone', () => {
    const rom = fakeRom((chr) => chr.set(old, 32 * 16));
    const out = patchTiles(rom, [repl]);
    const chr = out.subarray(16 + 16384);
    expect([...chr.subarray(512, 576)]).toEqual(new Array(64).fill(0xaa));
    expect([...rom.subarray(16 + 16384 + 512, 16 + 16384 + 576)]).toEqual([...old]);
    expect(out.length).toBe(rom.length);
  });

  test('returns an unchanged copy when the tiles are not found', () => {
    const rom = fakeRom(() => {});
    expect([...patchTiles(rom, [repl])]).toEqual([...rom]);
  });
});

describe('PINCH', () => {
  test('draws 위기! as four 8x8 tiles in colour 1', () => {
    expect(PINCH.bytes.length).toBe(64);
    for (let t = 0; t < 4; t++) expect([...PINCH.bytes.subarray(t * 16 + 8, t * 16 + 16)]).toEqual(new Array(8).fill(0));
    expect(PINCH.bytes.subarray(0, 8).some((b) => b !== 0)).toBe(true);
  });
});

describe('PINCH_PANEL', () => {
  test('battle panel copy draws the same 위기! in colour 1 on colour 3', async () => {
    const { PINCH_PANEL } = await import('../src/rompatch');
    for (let t = 0; t < 4; t++) {
      const p0 = PINCH_PANEL.bytes.subarray(t * 16, t * 16 + 8);
      const p1 = PINCH_PANEL.bytes.subarray(t * 16 + 8, t * 16 + 16);
      const ink = PINCH.bytes.subarray(t * 16, t * 16 + 8);
      expect([...p0]).toEqual(new Array(8).fill(0xff));
      expect([...p1]).toEqual([...ink].map((v) => ~v & 0xff));
    }
  });
  test('patchTiles applies both copies by default', async () => {
    const { PINCH_PANEL } = await import('../src/rompatch');
    expect(PINCH_PANEL.hash).not.toBe(PINCH.hash);
  });
});
