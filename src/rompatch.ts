// 웹 추가: ROM을 불러올 때 그림 조각(CHR)을 바꿔 넣는다. 원본 파일은 건드리지 않는다.
// 원본 그림 바이트를 저장소에 두지 않으려고, 바꿀 자리는 64바이트(8×8 조각 4개)의 해시로 찾는다.

export interface TilePatch {
  /** 바꿀 원래 조각 64바이트의 FNV-1a 32비트 해시. */
  hash: number;
  /** 새 조각 64바이트(NES 2비트 형식). */
  bytes: Uint8Array;
}

export function fnv(b: Uint8Array): number {
  let h = 0x811c9dc5;
  for (const v of b) {
    h ^= v;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** 8×8 그림(문자열 8줄, 32칸)을 색 1의 NES 조각 4개로 바꾼다. 점이 아닌 글자가 칠한 칸. */
function tiles(rows: string[]): Uint8Array {
  const out = new Uint8Array(64);
  rows.forEach((row, y) => {
    for (let x = 0; x < 32; x++) if (row[x] !== '.') out[(x >> 3) * 16 + y] |= 0x80 >> (x & 7);
  });
  return out;
}

/** 전투 화면 얼굴 위 「핀치!」(원판 ピンチ!) → 「위기!」 */
export const PINCH: TilePatch = {
  hash: 0x5ec8a352,
  bytes: tiles([
    '...###....#..#######.#...##.....',
    '..#...#...#........#.#...##.....',
    '...###....#........#.#...##.....',
    '..........#.......#..#...##.....',
    '.########.#......#...#...##.....',
    '.....#....#....##....#..........',
    '.....#....#..##......#...##.....',
    '.....#....#..........#...##.....',
  ]),
};

/** 바꾼 사본을 돌려준다. 해시가 맞는 자리가 없으면 그대로 사본. */
export function patchTiles(rom: Uint8Array, patches: TilePatch[] = [PINCH]): Uint8Array {
  const out = rom.slice();
  if (out.length < 16) return out;
  const chrStart = 16 + out[4] * 16384 + (out[6] & 4 ? 512 : 0);
  for (let i = chrStart; i + 64 <= out.length; i += 16) {
    const h = fnv(out.subarray(i, i + 64));
    const p = patches.find((q) => q.hash === h);
    if (p) out.set(p.bytes, i);
  }
  return out;
}
