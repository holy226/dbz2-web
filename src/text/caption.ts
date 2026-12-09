// 격신프리저HD 개정판 Caption.cs에서 옮김 (GPL v2). Frame(대화창 테두리 꾸미기)은 옮기지 않음.
// 화면의 대화창을 찾아 지금 대사가 text.tsv의 어느 줄인지 알아내고, 다듬은 문장으로 그린다.
import { Hangul } from './hangul';
import { attach, fitWidth, fixText, line } from './pret';

interface Row { text: string; bytes: number[]; pattern: number[] }
export interface Rect { x: number; y: number; w: number; h: number }

const CREAM = 16242853; // 대화창 바탕 0xF7D8A5
const EDGE = 16744816; // 대화창 테두리 0xFF8170
const INK = '#0c1b2d'; // (12,27,45)
const PAPER = '#ffefcf'; // (255,239,207)
const NAME_INK = '#0c6179'; // (12,97,121)
const DAMAGE_INK = '#a6301f'; // (166,48,31)
const MARK = '#ff8463'; // (255,132,99)
const f = Math.fround;

function hexBytes(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.substr(i, 2), 16));
  return out;
}

export { attach };

/**
 * | 는 강제 줄바꿈. 문단마다 띄어쓰기 단위로 나누되(웹 개선), 줄 수는 가장 적게,
 * 그 안에서 줄 길이를 고르게 하고 문장 끝(. ! ? … ,)에서 바꾸기를 좋아하며 꼬리 줄을 피한다.
 */
export function wrap(text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const part of text.split('|')) {
    const words = part.split(' ').filter((w) => w !== '');
    if (words.length === 0) continue;
    if (fitWidth(words.join(' '), size) <= width) {
      lines.push(words.join(' '));
      continue;
    }
    lines.push(...layout(words, size, width));
  }
  return lines;
}

function layout(words: string[], size: number, width: number): string[] {
  const n = words.length;
  const lineW = (i: number, j: number) => fitWidth(words.slice(i, j).join(' '), size);
  // best[j]: 낱말 0..j-1을 놓는 가장 좋은 방법(줄 수, 비용, 직전 끊는 곳)
  const best: { lines: number; cost: number; from: number }[] = [{ lines: 0, cost: 0, from: -1 }];
  for (let j = 1; j <= n; j++) {
    best[j] = { lines: Infinity, cost: Infinity, from: j - 1 };
    for (let i = j - 1; i >= 0; i--) {
      const w = lineW(i, j);
      if (w > width && j - i > 1) break;
      const prev = best[i];
      if (prev.lines === Infinity) continue;
      const slack = Math.max(0, width - w) / width;
      let cost = slack * slack;
      if (j === n) cost *= 0.5; // 마지막 줄은 조금 짧아도 괜찮다
      if (j === n && w < width * 0.3 && i > 0) cost += 1; // 꼬리 줄
      if (j < n && /[.!?…,]$/.test(words[j - 1])) cost -= 0.4; // 문장 끝에서 끊기
      const lines = prev.lines + 1;
      const total = prev.cost + cost;
      if (lines < best[j].lines || (lines === best[j].lines && total < best[j].cost)) best[j] = { lines, cost: total, from: i };
    }
  }
  const out: string[] = [];
  for (let j = n; j > 0; j = best[j].from) out.unshift(words.slice(best[j].from, j).join(' '));
  return out;
}

const FORMAT_RE = /(\{[ABC]\}(?:\{N[123]\})?|\{N[123]\})(으로|로|[이가을를은는과와](?=$|[\s|.,!?…」]))?/g;
export const NAME_SLOTS = [32, 151, 42, 126, 68, 1, 63, 2, 152];

/** 웹 추가: HD판 PC 키 안내(X 키 = 패미컴 B 버튼)를 이 앱의 버튼 이름으로. */
export function forApp(message: string): string {
  return message.replace(/X를 (누르|눌러)/g, 'B 버튼을 $1');
}

/** {A}{B}{C}·{N1}~{N3} 자리에 이름·숫자를 넣고 받침에 맞춰 조사를 붙인다. */
export function formatTemplate(template: string, who: string[], n: string[]): string {
  return template.replace(FORMAT_RE, (_m, g1: string, g2: string | undefined) => {
    let text: string;
    if (g1[1] === 'N') {
      text = n[g1.charCodeAt(2) - 49] ?? '';
    } else {
      text = who[g1.charCodeAt(1) - 65] ?? '';
      if (g1.length > 3) {
        const num = n[g1.charCodeAt(5) - 49] ?? '';
        if (num !== '') text = text + ' ' + num + '번';
      }
    }
    return attach(text, g2 ?? '');
  });
}

export class Caption {
  private book = new Map<number, Row>();
  private names: (Row | undefined)[] = new Array(256);
  private knownIds: boolean[] = new Array(256);
  key = -1;
  private nums: (string | null)[] = [null, null, null];
  private cursor = 0;
  message = '';
  info = '';
  area: Rect = { x: 0, y: 0, w: 0, h: 0 };
  progress = 0;
  shown = 0;
  choices = 0;
  choicesX: number[] = [];
  choiceY: number[] = [];
  private previous = new Int32Array(61440);
  // 그리기 상태 (Task 5)
  protected oldKey = -1;
  protected lastCount = 0;
  protected fadeStart = 0;
  protected fadeRect: Rect | null = null;

  constructor(tsv: string) {
    for (let lineText of tsv.split(/\r?\n/)) {
      if (lineText.charCodeAt(0) === 0xfeff) lineText = lineText.slice(1);
      if (lineText === '') continue;
      const t = lineText.split('\t');
      const row: Row = { text: fixText(t[2] ?? ''), bytes: hexBytes(t[1] ?? ''), pattern: hexBytes(t[3] ?? '') };
      if (t[0].startsWith('N')) this.names[parseInt(t[0].slice(1), 10)] = row;
      else this.book.set(parseInt(t[0], 16), row);
    }
    for (let i = 0; i < 256; i++) this.knownIds[i] = Hangul.known(i);
  }

  techniqueName(i: number): string {
    return this.names[i]?.text ?? '';
  }

  reset(): void {
    this.key = -1;
    this.message = '';
    this.oldKey = -1;
    this.lastCount = 0;
    // 웹 추가: 상태를 불러온 뒤 이전 화면과 비교해 옛 문장을 되살리지 않도록 한다.
    this.area = { x: 0, y: 0, w: 0, h: 0 };
    this.previous.fill(0);
    this.fadeRect = null;
  }

  private static id(a: Uint8Array): number {
    return a[83] * 65536 + a[90] + a[91] * 256;
  }

  observe(a: Uint8Array): void {
    const k = Caption.id(a);
    const changed = k !== this.key || (a[85] < this.cursor && a[85] < 5);
    this.cursor = a[85];
    if (changed) {
      this.key = k;
      this.nums = [null, null, null];
      this.oldKey = -1;
      this.lastCount = 0;
    }
    if (this.cursor === 255 || !this.book.has(this.key)) return;
    for (let i = 0; i < 3; i++) {
      const p = 1095 + 8 * i;
      if (a[p] <= 9) {
        let s = '';
        for (let j = 0; j < 6 && a[p + j] <= 9; j++) s += a[p + j];
        this.nums[i] = s;
      }
    }
  }

  format(template: string, who: string[], n: string[]): string {
    return formatTemplate(template, who, n);
  }

  find(a: Int32Array, ram: Uint8Array | null): void {
    const before = this.message;
    this.decode(a, ram);
    if (this.message !== '') {
      this.previous.set(a);
      return;
    }
    if (before === '' || ram === null) return;
    const { x, y, w, h } = this.area;
    for (let i = y; i < y + h - 4; i++) {
      for (let j = x; j < x + w; j++) {
        if (a[i * 256 + j] !== this.previous[i * 256 + j]) return;
      }
    }
    this.message = before;
  }

  private decode(a: Int32Array, ram: Uint8Array | null): void {
    this.message = this.info = '';
    if (ram === null) return;
    this.observe(ram);
    const value = this.book.get(this.key);
    if (!value || value.text.length === 0) return;
    const who: Row[] = [];
    const whoText: string[] = [];
    for (let i = 0; i < 3; i++) {
      who[i] = this.names[ram[1089 + 2 * i]] ?? this.names[0]!;
      whoText[i] = who[i].text;
    }
    const known = this.knownIds;
    const list: number[] = [];
    for (const n of value.pattern) {
      if (n >= 224 && n <= 226) list.push(...who[n - 224].bytes.filter((x) => known[x]));
      else if (n >= 227 && n <= 229) list.push(n);
      else if (n >= 241 && n <= 249) list.push(...(this.names[NAME_SLOTS[n - 241]]?.bytes ?? []).filter((x) => known[x]));
      else if (n === 250) list.push(125, 125);
      else if (known[n]) list.push(n);
    }
    if (list.length === 0) return;
    let best = 0;
    for (let y = 5; y < 224; y += 8) {
      for (let x = 5; x <= 173; x += 8) {
        const p = y * 256 + x;
        if ((a[p] & 0xffffff) !== CREAM || (a[p - 1] & 0xffffff) !== 0 || (a[p - 256] & 0xffffff) !== 0) continue;
        let w = 0;
        let h = 0;
        while (x + w < 256 && (a[p + w] & 0xffffff) === CREAM) w++;
        while (y + h < 240 && (a[p + h * 256] & 0xffffff) === CREAM) h++;
        if (w < 95 || h < 20 || h > 137) continue;
        const seen: number[] = [];
        const at: { x: number; y: number }[] = [];
        for (let ty = y + 3; ty + 7 < y + h; ty += 8) {
          for (let tx = x + 3; tx + 7 < x + w; tx += 8) {
            const code = Hangul.codeAt(a, tx, ty);
            if (code >= 4) {
              seen.push(code);
              at.push({ x: tx, y: ty });
            }
          }
        }
        if (seen.length === 0) continue;
        const nums = [this.nums[0] ?? '', this.nums[1] ?? '', this.nums[2] ?? ''];
        let si = 0;
        let hit = 0;
        let diff = 0;
        let li = 0;
        for (; li < list.length; li++) {
          if (si >= seen.length) break;
          const want = list[li];
          if (want >= 227 && want <= 229) {
            let text = '';
            while (si < seen.length && seen[si] >= 128 && seen[si] <= 137 && text.length < 6) {
              text += seen[si++] - 128;
              hit++;
            }
            const slot = nums[want - 227];
            if (this.cursor === 255 || text.length >= slot.length || !slot.startsWith(text)) nums[want - 227] = text;
          } else if (seen[si] === want) {
            hit++;
            si++;
          } else if (li + 1 < list.length && list[li + 1] === seen[si]) {
            diff++;
          } else if (si + 1 < seen.length && seen[si + 1] === want) {
            diff++;
            hit++;
            si += 2;
          } else {
            diff++;
            si++;
          }
        }
        diff += seen.length - si;
        this.info = `${this.key.toString(16).toUpperCase()} ${hit} of ${seen.length} vs ${list.length} diff ${diff}`;
        if (hit === 0 || diff > hit * 0.19 || hit <= best
          || (this.cursor === 255 && li < list.length * 0.75)
          || (hit < 3 && this.cursor === 255 && list.length > 3)) continue;
        best = hit;
        this.area = { x, y, w, h };
        this.message = this.format(value.text, whoText, nums)
          .split('「').join('“').split('」').join('”').split('……').join('…');
        const done = this.cursor === 255 || this.cursor >= value.bytes.length - 1 || li >= list.length;
        this.progress = done ? 1 : f(li / list.length);
        this.shown = Math.max(1, Math.ceil(f(this.message.length * this.progress)));
        const last = value.bytes[value.bytes.length - 1];
        this.choices = last === 232 || this.key === 108691 ? 1 : last === 233 || last === 240 || last === 237 ? 2 : 0;
        this.choicesX = new Array(this.choices);
        this.choiceY = new Array(this.choices);
        for (let c = 0; c < this.choices; c++) {
          const row = value.bytes.filter((v) => v === 2).length - (this.choices - 1 - c);
          const rowY = y + 11 + row * 16;
          this.choiceY[c] = rowY;
          let bestX = x + 11;
          let gap = 0;
          const cells = at.filter((pt) => pt.y === rowY);
          for (let i = 1; i < cells.length; i++) {
            const d = cells[i].x - cells[i - 1].x;
            if (d > gap) {
              gap = d;
              bestX = cells[i].x;
            }
          }
          this.choicesX[c] = gap >= 24 ? bestX : x + Math.trunc((w * 55) / 100);
        }
      }
    }
  }

  /**
   * 대화창 바탕을 덮고 다듬은 문장을 그린다. 글자는 layer(1024×960 보조 캔버스)에 먼저 그리고,
   * 대화창 안에 겹친 그림(캐릭터·커서) 칸을 지운 뒤 ctx에 합친다.
   */
  paint(ctx: CanvasRenderingContext2D, layer: CanvasRenderingContext2D, rgb: Int32Array, now: number, typing: boolean): void {
    this.fadeRect = null;
    if (this.message === '') return;
    const { x, y, w: width, h: height } = this.area;
    const right = x + width;
    if (width >= 180 && right < 251 && (rgb[y * 256 + right] & 0xffffff) === EDGE) {
      for (let i = y + 2; i < y + height - 3; i++) {
        const p = i * 256 + right;
        if ((rgb[p + 1] & 0xffffff) === CREAM || (rgb[p + 2] & 0xffffff) === CREAM
          || (rgb[p + 3] & 0xffffff) === CREAM || (rgb[p + 4] & 0xffffff) === CREAM) {
          // 원본은 여기서 HD 층을 투명하게 지우지만, 웹은 아래가 NES 화면 그대로라 칠하기만 옮긴다.
          ctx.fillStyle = INK;
          ctx.fillRect((right + 2) * 4, i * 4, 4, 4);
          ctx.fillStyle = MARK;
          ctx.fillRect(right * 4, i * 4, 8, 4);
        }
      }
    }
    const parts = forApp(this.message).split('|');
    const choices = Math.min(this.choices, parts.length - 1);
    const text = parts.slice(0, parts.length - choices).join('|');
    const top = (y + 4) * 4;
    const room = width * 4 - 76;
    let space = choices > 0 ? (this.choiceY[0] - y - 5) * 4 : (height - 8) * 4;
    if (space < 40) space = 40;
    let size = 40;
    let lines = wrap(text, size, room);
    while (size > 30 && lines.length * size * 1.17 > space) {
      size -= 2;
      lines = wrap(text, size, room);
    }
    if (lines.length * size * 1.12 > space) lines = wrap(text.split('|').join(' '), size, room);
    if (lines.length === 0) return;
    const step = Math.min(62, Math.fround(space / lines.length));
    const total = lines.reduce((n, v) => n + v.length, 0)
      + parts.slice(parts.length - choices).reduce((n, v) => n + v.length, 0);
    let left = this.progress >= 1 ? Number.MAX_SAFE_INTEGER : Math.max(1, Math.ceil(Math.fround(total * this.progress)));

    const rect = { x: x * 4 + 4, y: y * 4 + 4, w: width * 4 - 8, h: height * 4 - 15 };
    if (this.key === 572950) rect.h = Math.min(rect.h, 70);
    layer.clearRect(rect.x, rect.y, rect.w, rect.h);
    layer.save();
    layer.beginPath();
    layer.rect(rect.x, rect.y, rect.w, rect.h);
    layer.clip();
    layer.fillStyle = PAPER;
    layer.fillRect(rect.x, rect.y, rect.w, rect.h);
    if (this.key !== this.oldKey || this.shown !== this.lastCount) {
      this.fadeStart = now;
      this.lastCount = this.shown;
      this.oldKey = this.key;
    }
    let midY = Math.fround(top + step * 0.61);
    for (const item of lines) {
      if (left <= 0) break;
      const part = item.substring(0, Math.min(item.length, left));
      left -= item.length;
      const quote = item.indexOf(' “');
      if (quote > 0 && quote < 14) {
        const nameW = Math.min(Math.trunc(fitWidth(item.substring(0, quote), size)), Math.trunc(room / 2));
        line(layer, part.substring(0, Math.min(part.length, quote)), NAME_INK, x * 4 + 38, midY, size, nameW);
        if (part.length > quote) line(layer, part.substring(quote), INK, x * 4 + 38 + nameW, midY, size, room - nameW);
      } else {
        line(layer, part, item.startsWith('피해량') ? DAMAGE_INK : INK, x * 4 + 38, midY, size, room);
      }
      if (left <= 0 && typing && this.progress < 1 && part.length > 0) {
        const pw = Math.trunc(Math.min(room, fitWidth(part, size)));
        this.fadeRect = { x: x * 4 + 38 + Math.max(0, pw - size), y: Math.trunc(midY) - size / 2 - 4, w: size, h: size + 8 };
      }
      midY += step;
    }
    // 웹 수정: 본문이 다 나왔으면 선택지는 통째로 보인다(진행률이 1에 못 미쳐 "아니요"가 "아"로 잘리던 문제).
    if (left > 0) left = Number.MAX_SAFE_INTEGER;
    for (let c = 0; c < choices; c++) {
      if (left <= 0) break;
      const cells = parts[parts.length - choices + c].trim().split(/\s{2,}/);
      const cy = this.choiceY[c] * 4 + 16;
      for (let k = 0; k < cells.length; k++) {
        if (left <= 0) break;
        const cx = k === 0 ? x + 19 : this.choicesX[c];
        const cw = (k === 0 && cells.length > 1 ? this.choicesX[c] - 10 : x + width - 3) - cx;
        const word = cells[k].split('거부').join('아니요');
        line(layer, word.substring(0, Math.min(left, word.length)), INK, cx * 4, cy, 36, Math.max(24, cw * 4));
        left -= word.length;
      }
    }
    layer.restore();
    // 대화창 안의 바탕·검정이 아닌 칸(캐릭터, 커서)은 덮지 않는다.
    for (let r = y; r < y + height; r++) {
      for (let c = x; c < x + width; c++) {
        const v = rgb[r * 256 + c] & 0xffffff;
        if (v !== 0 && v !== CREAM) {
          let e = c;
          while (e + 1 < x + width && (rgb[r * 256 + e + 1] & 0xffffff) !== CREAM) e++;
          layer.clearRect(c * 4 - 2, r * 4 - 2, (e - c + 1) * 4 + 4, 8);
          c = e;
        }
      }
    }
    ctx.drawImage(layer.canvas, rect.x, rect.y, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
  }

  /** 막 나온 글자를 잠깐 흐리게 덮어 한 자씩 나타나는 느낌을 낸다. */
  fade(ctx: CanvasRenderingContext2D, time: number): void {
    const r = this.fadeRect;
    if (!r || this.message.length === 0 || time < this.fadeStart || time >= this.fadeStart + 0.055) return;
    const a = Math.trunc(150 * (1 - (time - this.fadeStart) / 0.055));
    ctx.fillStyle = `rgba(255,239,207,${a / 255})`;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
}
