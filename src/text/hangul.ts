// 격신프리저HD 개정판 Hangul.cs에서 옮김 (GPL v2).
// NES 화면의 8×8 글자 칸을 알아보고, 고해상도 글꼴로 다시 그린다.
import { CODES, PAIR, SINGLE } from './hangul-tables';

export interface Tile { id: number; ink: number; paper: number }

interface Glyph { x: number; y: number; cells: number; ink: number; paper: number; letter: string }

const NONE: Tile = { id: 0, ink: 0, paper: 0 };

// 64비트 무늬를 위 32비트 → 아래 32비트 → id로 찾는다(bigint 연산을 피함).
const TABLE = new Map<number, Map<number, number>>();
for (const [k, id] of CODES) {
  const hi = Number(k >> 32n);
  const lo = Number(k & 0xffff_ffffn);
  let m = TABLE.get(hi);
  if (!m) TABLE.set(hi, (m = new Map()));
  m.set(lo, id);
}
const KNOWN = new Set(CODES.values());

function lookup(hi: number, lo: number): number | undefined {
  return TABLE.get(hi >>> 0)?.get(lo >>> 0);
}

/** rgb[p]를 왼쪽 위로 하는 8×8 칸을 판별한다. 두 색이 아니면 id 0, 한 색이면 id 1. */
export function match(rgb: Int32Array, p: number): Tile {
  const paper = rgb[p];
  let ink = paper;
  let hi = 0;
  let lo = 0;
  for (let r = 0; r < 8; r++, p += 256) {
    for (let i = 0; i < 8; i++) {
      const v = rgb[p + i];
      let bit = 0;
      if (v !== paper) {
        if (ink === paper) ink = v;
        if (ink !== v) return NONE;
        bit = 1;
      }
      if (r < 4) hi = (hi << 1) | bit;
      else lo = (lo << 1) | bit;
    }
  }
  if (paper === ink) return { id: 1, ink: 0, paper };
  let id = lookup(hi, lo);
  if (id !== undefined) return { id, ink, paper };
  id = lookup(~hi, ~lo);
  if (id !== undefined) return { id, ink: paper, paper: ink };
  return NONE;
}

export class Hangul {
  private readonly row: Tile[] = new Array(32).fill(NONE);
  private letters: Glyph[] = [];

  static codeAt(rgb: Int32Array, x: number, y: number): number {
    return match(rgb, y * 256 + x).id;
  }

  static known(id: number): boolean {
    return id >= 4 && id <= 141 && KNOWN.has(id);
  }

  protected scan(rgb: Int32Array): void {
    const letters: Glyph[] = (this.letters = []);
    const row = this.row;
    for (let i = 0; i < 30; i++) {
      for (let j = 0; j < 32; j++) row[j] = match(rgb, i * 2048 + j * 8);
      for (let k = 0; k < 32; k++) {
        const t = row[k];
        if (t.id < 2 || (t.id === 114 && (k === 31 || row[k + 1].id < 128 || row[k + 1].paper !== t.paper))) continue;
        let c = SINGLE[t.id];
        let cells = 1;
        const pair = PAIR[t.id];
        if (k < 31 && pair != null) {
          const t2 = row[k + 1];
          if (t2.id >= 85 && t2.id <= 120 && t.paper === t2.paper && t.ink === t2.ink) {
            const c2 = pair[t2.id - 85];
            if (c2 !== ' ') {
              c = c2;
              cells = 2;
            }
          }
        }
        if (c !== ' ' || (t.id >= 68 && t.id <= 84 && k < 31 && row[k + 1].id === 1 && row[k + 1].paper === t.paper)) {
          letters.push({ x: k, y: i, cells, ink: t.ink, paper: t.paper, letter: c });
          if (c === '은') this.correct('가까은', '가까운');
          if (c === '였') this.correct('보내주였', '보내주었');
          if (c === '안') this.correct('없어지지안', '없어지지않');
          k += cells - 1;
        }
      }
    }
  }

  private correct(from: string, to: string): void {
    const letters = this.letters;
    const start = letters.length - from.length;
    if (start < 0) return;
    const last = letters[letters.length - 1];
    for (let i = 0; i < from.length; i++) {
      const g = letters[start + i];
      if (g.letter !== from[i] || g.y !== last.y || g.paper !== last.paper
        || (i + 1 < from.length && letters[start + i + 1].x - g.x - g.cells > 1)) return;
    }
    last.letter = to[to.length - 1];
  }

  read(rgb: Int32Array): string {
    this.scan(rgb);
    let s = '';
    let y = -1;
    let next = 0;
    for (const g of this.letters) {
      if (g.letter === ' ') continue;
      if (y >= 0) {
        if (g.y !== y) s += '\n';
        else if (next !== g.x) s += ' ';
      }
      s += g.letter;
      y = g.y;
      next = g.x + g.cells;
    }
    return s;
  }

  draw(_ctx: CanvasRenderingContext2D, _rgb: Int32Array): void {
    throw new Error('Task 5');
  }
}
