// 격신프리저HD 개정판 Hangul.cs에서 옮김 (GPL v2).
// NES 화면의 8×8 글자 칸을 알아보고, 고해상도 글꼴로 다시 그린다.
import { CODES, PAIR, SINGLE } from './hangul-tables';
import { css, fitWidth, fixRom, josa, line, width } from './pret';
import type { Rewriter, Run } from './rewrite';
import { battleTable, partyTable, skillTable, statusLeaders, type Job } from './status';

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
  /** 웹 추가: 대사 파일로 만든 문장 교정기. */
  rewriter: Rewriter | null = null;
  /** 웹 추가: 참이면 그 줄은 바탕만 칠하고 글자는 쓰지 않는다(페이지 넘김 잔상 막기). */
  hide: ((run: Run) => boolean) | null = null;
  /** 마지막으로 그린 줄들(칸 좌표). */
  runs: Run[] = [];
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

  /** 알아본 글자를 줄 단위로 묶어, 바탕을 칠하고 고해상도 글꼴로 다시 쓴다(좌표는 4배 화면). */
  draw(ctx: CanvasRenderingContext2D, rgb: Int32Array): void {
    this.scan(rgb);
    const letters = this.letters;
    this.runs = [];
    if (letters.length === 0) return;
    let jobs: Job[] = [];
    let n = 0;
    while (n < letters.length) {
      const g = letters[n];
      let i = n + 1;
      const { x, y, paper } = g;
      let right = x + g.cells;
      for (; i < letters.length && letters[i].y === y && letters[i].paper === paper && letters[i].ink === g.ink; i++) {
        const gap = letters[i].x - right;
        if (gap !== 0) {
          if (y < 14 || gap !== 1 || letters[i - 1].letter === ' ') break;
          const t = match(rgb, 2048 * y + 8 * right);
          if (t.id !== 1 || t.paper !== paper) break;
        }
        right = letters[i].x + letters[i].cells;
      }
      let pad = 0;
      for (let j = 1; j <= 2 && border(rgb, 8 * y - j, 8 * x, 8 * right, paper) && border(rgb, 8 * y + 7 + j, 8 * x, 8 * right, paper); j++) pad++;
      let top = 32 * y - pad * 2;
      let tall = 32 + pad * 4;
      if (y >= 14 && pad < 2 && border(rgb, 8 * y - 1, 8 * x, 8 * right, paper) && border(rgb, 8 * y - 2, 8 * x, 8 * right, paper)) {
        top = 32 * y - 8;
        tall = 40;
      }
      ctx.fillStyle = css(paper);
      ctx.fillRect(x * 32, top, (right - x) * 32, tall);
      // 웹 추가: 상태창 가운데 홀로 있는 「암호」는 천하제일무도회용이라 「무도회 암호」로 좌우 두 칸씩 넓혀 쓴다.
      if (i - n === 2 && letters[n].letter + letters[n + 1].letter === '암호'
        && letters.every((l, k) => k === n || k === n + 1 || l.y !== y) && x >= 2 && right <= 30) {
        ctx.fillRect((x - 2) * 32, top, (right - x + 4) * 32, tall);
        jobs.push({ text: '무도회 암호', x: x - 2, y, right: right + 2, mid: top + tall * 0.5, ink: g.ink, paper, center: true });
        n = i;
        continue;
      }
      let count = i - n;
      if (letters[i - 1].letter === ' ') {
        right--;
        count--;
      }
      if (count > 0) {
        let s = '';
        for (let k = n; k < n + count; k++) {
          if (k > n && letters[k].x > letters[k - 1].x + letters[k - 1].cells) s += ' ';
          s += letters[k].letter;
        }
        const mid = top + tall * 0.5;
        // 웹 추가: 필살기 창은 이름과 소모량이 붙어 한 줄로 잡힐 수 있다("…파160"). 숫자는 따로 오른쪽 끝에 맞춘다.
        const tail = y < 14 ? /^(.*[가-힣])(\d{2,})$/.exec(s) : null;
        if (tail) {
          const cut = right - tail[2].length;
          jobs.push({ text: tail[1], x, y, right: cut, mid, ink: g.ink, paper });
          jobs.push({ text: tail[2], x: cut, y, right, mid, ink: g.ink, paper });
        } else {
          jobs.push({ text: s, x, y, right, mid, ink: g.ink, paper });
        }
      }
      n = i;
    }
    // 웹 추가: 대사 파일이 있으면 원문 줄을 다듬은 문장으로, 없으면 이름·조사만 고친다.
    jobs = battleTable(skillTable(partyTable(statusLeaders(jobs))));
    this.runs = jobs;
    const texts = (this.rewriter ? this.rewriter.lines(jobs) : jobs.map((j) => josa(fixRom(j.text))))
      .map((t, k) => {
        const j = jobs[k];
        // 웹 추가: 일본어가 남은 줄의 탁점 조각은 「꿈」으로 읽힌다. 바로 아래 칸에 글자가 있는 외톨이 「꿈」은 쓰지 않는다(바탕만 칠함).
        if (j.text === '꿈' && j.right - j.x === 1 && letters.some((l) => l.y === j.y + 1 && l.x === j.x)) return '';
        // 웹 추가: 상태창 「레벨 오르기까지 BP……あと 500」의 번역 안 된 「あと」(「크보」로 읽힘).
        return t.replace(/…크보$/, '…');
      });
    jobs.forEach((j, k) => {
      if (this.hide?.(j)) return;
      const text = texts[k];
      const size = j.size ?? (j.y < 12 ? 33 : 38);
      const room = Math.fround((j.right - j.x) * 32 - 2);
      if (j.refill && j.paper !== undefined) {
        ctx.fillStyle = css(j.paper);
        ctx.fillRect(j.x * 32, j.y * 32, (j.right - j.x) * 32, 32);
      }
      if (j.lead) return leader(ctx, j.lead.label, j.lead.value, css(j.ink), j.x * 32, j.mid, size, room);
      let left = j.x * 32;
      // 숫자 칸은 오른쪽 맞춤. 웹: 원문 기준으로 본다(계왕권3배 → 3배 계왕권처럼 고쳐서 숫자로 시작해도 이름이다).
      if (j.align === 'left') { /* 왼쪽 그대로 */ }
      else if (j.center) left += Math.max(0, (room - fitWidth(text, size)) / 2);
      else if (j.text.length > 0 && j.text[0] >= '0' && j.text[0] <= '9') left += Math.max(0, room - width(text, size) - 1);
      // 웹 추가: 「필살기」처럼 글자가 아닌 그림 사이에 낀 위쪽 제목은 가운데에 둔다.
      else if (j.y < 14 && j.x > 0 && j.right < 32 && match(rgb, 2048 * j.y + 8 * (j.x - 1)).id === 0
        && match(rgb, 2048 * j.y + 8 * j.right).id === 0) left += Math.max(0, (room - fitWidth(text, size)) / 2);
      line(ctx, text, css(j.ink), left, j.mid, size, room);
    });
  }
}

function border(rgb: Int32Array, y: number, x: number, end: number, bg: number): boolean {
  if (y < 0 || y >= 240) return false;
  for (let i = y * 256 + x; i < y * 256 + end; i++) if (rgb[i] !== bg) return false;
  return true;
}

/** 「이름 ······ 값」: 이름은 왼쪽, 값은 오른쪽 끝, 사이는 점으로 채운다. */
function leader(ctx: CanvasRenderingContext2D, label: string, value: string, ink: string, left: number, mid: number, size: number, room: number): void {
  const lw = width(label, size);
  const vw = width(value, size);
  line(ctx, label, ink, left, mid, size, lw + 2);
  line(ctx, value, ink, left + room - vw, mid, size, vw + 2);
  const gap = size * 0.4;
  const dw = width('.', size);
  const n = Math.floor((room - lw - vw - gap * 2) / dw);
  if (n > 0) line(ctx, '.'.repeat(n), ink, left + lw + gap, mid, size, n * dw);
}
