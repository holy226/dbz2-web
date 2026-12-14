// 웹 추가(HD 개정판 Cards.cs·Render.cs 이식): 카드·한자 표식·「위기!」를 고해상도(4배)로 그린다.
import { FONT_FAMILY, line } from '../text/pret';
import { BACK, type CardHit } from './scan';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const C = (v: number) => `#${v.toString(16).padStart(6, '0')}`;
const GOLD = C(16765556);
const CREAM = C(16773054);
const NIGHT = C(464169);
const BLUE = C(5629941);
const KANJI = '魔必界惑亀';
const NUMS = '一二三四五六七Z';
const TYPE_FONT = `bold 90px ${FONT_FAMILY}, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif`;

/** GDI+ LinearGradientBrush(rect, c1, c2, angle)와 비슷한 선형 그라데이션. */
function grad(g: Ctx, x: number, y: number, w: number, h: number, c1: string, c2: string, deg: number): CanvasGradient {
  const a = (deg * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const gr = g.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  gr.addColorStop(0, c1);
  gr.addColorStop(1, c2);
  return gr;
}

function path(g: Ctx, a: number[]): void {
  g.beginPath();
  g.moveTo(a[0], a[1]);
  for (let i = 2; i < a.length; i += 2) g.lineTo(a[i], a[i + 1]);
}
function poly(g: Ctx, c: string | CanvasGradient, a: number[]): void { path(g, a); g.closePath(); g.fillStyle = c; g.fill(); }
function stroke(g: Ctx, c: string, w: number, a: number[]): void { path(g, a); g.lineJoin = 'round'; g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
function disc(g: Ctx, c: string, x: number, y: number, r: number): void { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
function ring(g: Ctx, c: string, x: number, y: number, r: number, w: number): void { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
function arc(g: Ctx, c: string, w: number, x: number, y: number, size: number, start: number, sweep: number): void {
  g.beginPath();
  g.arc(x + size / 2, y + size / 2, size / 2, (start * Math.PI) / 180, ((start + sweep) * Math.PI) / 180);
  g.lineWidth = w;
  g.strokeStyle = c;
  g.stroke();
}
function star(g: Ctx, x: number, y: number, r: number, c: string): void {
  const a: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t = ((i * 36 - 90) * Math.PI) / 180;
    const rr = i % 2 === 0 ? r : r * 0.48;
    a.push(x + rr * Math.cos(t), y + rr * Math.sin(t));
  }
  poly(g, c, a);
}
function rim(pad: number): number[] {
  const l = 4 + pad, t = 4 + pad, r = 124 - pad, b = 190 - pad, k = 5;
  return [l + k, t, r - k, t, r, t + k, r, b - k, r - k, b, l + k, b, l, b - k, l, t + k];
}

/** 글자 하나를 (x, y) 가운데, w×h 안에 꽉 차게, 위→아래 그라데이션으로. */
function type(g: Ctx, ch: string, x: number, y: number, w: number, h: number, fg: string, shade: string): void {
  g.save();
  g.font = TYPE_FONT;
  g.textBaseline = 'alphabetic';
  const m = g.measureText(ch);
  const bw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || 1;
  const bh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 1;
  const s = Math.min(w / bw, h / bh);
  g.translate(x - (bw * s) / 2, y - (bh * s) / 2);
  g.scale(s, s);
  g.fillStyle = grad(g, -w / s, 0, (2 * w) / s, bh, fg, shade, 90);
  g.fillText(ch, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
  g.restore();
}

function orb(g: Ctx, x: number, y: number, val: number): void {
  disc(g, NIGHT, x, y + 1, 28);
  disc(g, GOLD, x, y, 26);
  g.beginPath();
  g.arc(x, y, 24, 0, Math.PI * 2);
  g.fillStyle = grad(g, x - 24, y - 24, 48, 49, C(16773502), C(16742686), 90);
  g.fill();
  ring(g, C(12010518), x, y, 24, 1.8);
  arc(g, CREAM, 2.3, x - 21, y - 21, 42, 202, 52);
  const color = C(11081747);
  if (val === 8) { type(g, 'Z', x, y, 30, 30, color, color); return; }
  const at: Record<number, number[]> = {
    1: [0, 0], 2: [0, -9, 0, 9], 3: [0, -10, -10, 7, 10, 7], 4: [-9, -9, 9, -9, -9, 9, 9, 9],
    5: [0, -13, -13, 0, 0, 0, 13, 0, 0, 13], 6: [0, -14, -13, -4, 13, -4, 0, 0, -8, 11, 8, 11],
    7: [0, -14, -12, -7, 12, -7, 0, 0, -12, 7, 12, 7, 0, 14],
  };
  const a = at[val] ?? at[7];
  const r = val === 1 ? 14 : val < 4 ? 8 : val === 4 ? 7.5 : 6;
  for (let i = 0; i < a.length; i += 2) star(g, x + a[i], y + a[i + 1], r, color);
}

function dragon(g: Ctx): void {
  for (let i = 0; i < 2; i++) {
    g.save();
    if (i === 1) { g.translate(128, 194); g.rotate(Math.PI); }
    stroke(g, GOLD, 2, [18, 53, 64, 20, 110, 53]);
    stroke(g, BLUE, 1, [20, 56, 64, 25, 108, 56]);
    poly(g, GOLD, [64, 31, 69, 38, 64, 45, 59, 38]);
    g.restore();
  }
  disc(g, C(16746288), 64, 97, 47);
  ring(g, CREAM, 64, 97, 48, 2);
  disc(g, NIGHT, 64, 97, 43);
  ring(g, GOLD, 64, 97, 37, 1);
  g.beginPath();
  g.moveTo(65, 70);
  g.bezierCurveTo(111, 65, 104, 122, 70, 132);
  g.bezierCurveTo(86, 122, 91, 108, 85, 100);
  g.bezierCurveTo(85, 115, 64, 121, 51, 122);
  g.bezierCurveTo(62, 114, 78, 103, 68, 96);
  g.closePath();
  g.fillStyle = grad(g, 44, 63, 59, 73, BLUE, C(1276577), 90);
  g.fill();
  poly(g, GOLD, [60, 80, 67, 66, 75, 55, 71, 69, 86, 57, 76, 79]);
  poly(g, BLUE, [70, 74, 91, 72, 82, 81, 96, 80, 82, 91, 94, 92, 79, 98, 76, 104, 65, 99, 54, 105, 36, 106, 29, 99, 45, 88, 49, 79, 62, 80]);
  poly(g, CREAM, [32, 106, 46, 105, 50, 100, 66, 95, 60, 106, 46, 110, 51, 105, 41, 110]);
  poly(g, NIGHT, [44, 94, 65, 82, 60, 93, 51, 93]);
  poly(g, GOLD, [51, 91, 60, 86, 57, 91]);
  disc(g, NIGHT, 36, 98, 1.7);
  stroke(g, GOLD, 1.5, [43, 99, 32, 108, 36, 118, 45, 123]);
}

/** 카드 한 장(128×192). id 0~319 앞면, 320 뒷면. */
export function paintCard(g: Ctx, id: number): void {
  path(g, rim(0)); g.closePath(); g.lineWidth = 3; g.strokeStyle = NIGHT; g.stroke();
  poly(g, grad(g, 0, 0, 128, 192, C(1655396), C(396833), 58), rim(0));
  path(g, rim(3)); g.closePath(); g.lineWidth = 3; g.strokeStyle = grad(g, 0, 0, 128, 192, CREAM, C(14715685), 45); g.stroke();
  path(g, rim(8)); g.closePath(); g.lineWidth = 1; g.strokeStyle = C(5145748); g.stroke();
  if (id === BACK) { dragon(g); return; }
  const top = Math.floor(id / 40) + 1;
  const kanji = Math.floor(id / 8) % 5;
  const low = (id % 8) + 1;
  stroke(g, GOLD, 2, [64, 16, 105, 16, 111, 22, 111, 43]);
  stroke(g, BLUE, 2, [64, 178, 23, 178, 17, 172, 17, 151]);
  disc(g, NIGHT, 64, 97, 45);
  ring(g, C(3433348), 64, 97, 45, 1.5);
  arc(g, GOLD, 2, 19, 52, 90, 292, 59);
  arc(g, GOLD, 2, 19, 52, 90, 112, 59);
  type(g, KANJI[kanji], 64, 97, 65, 60, C(16775383), C(16763234));
  orb(g, 37, 37, top);
  disc(g, NIGHT, 91, 157, 27);
  disc(g, C(1593971), 91, 157, 24);
  ring(g, BLUE, 91, 157, 25, 2);
  ring(g, C(3643053), 91, 157, 21, 1);
  type(g, NUMS[low - 1], 91, 157, 33, 30, '#ffffff', C(12122879));
  type(g, top === 8 ? 'Z' : String(top), 87, 34, 23, 25, CREAM, GOLD);
  type(g, low === 8 ? 'Z' : String(low), 41, 160, 23, 25, '#ffffff', BLUE);
}

const deck = new Map<number, HTMLCanvasElement | OffscreenCanvas>();

function cardImage(id: number): HTMLCanvasElement | OffscreenCanvas {
  let c = deck.get(id);
  if (!c) {
    c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(128, 192) : Object.assign(document.createElement('canvas'), { width: 128, height: 192 });
    const g = c.getContext('2d') as Ctx;
    paintCard(g, id);
    deck.set(id, c);
  }
  return c;
}

/** 찾은 카드를 4배 좌표에 그린다. 빛나는 칸은 HD판처럼 금빛 원으로. */
export function drawCards(g: CanvasRenderingContext2D, hits: CardHit[]): void {
  for (const h of hits) {
    g.drawImage(cardImage(h.id), h.x * 4, h.y * 4);
    if (!h.glow) continue;
    g.save();
    g.translate(h.x * 4, h.y * 4);
    for (let j = 0; j < 3; j++) {
      if (!(h.glow & (1 << j))) continue;
      const cx = j === 1 ? 64 : j === 0 ? 37 : 91;
      const cy = j === 1 ? 97 : j === 0 ? 37 : 157;
      const r = j === 1 ? 42 : 27;
      if (h.unseen) { g.fillStyle = NIGHT; g.fillRect(12, cy - r - 2, 104, r * 2 + 4); }
      disc(g, 'rgba(255,224,105,0.165)', cx, cy, r);
      ring(g, GOLD, cx, cy, r, 3);
    }
    g.restore();
  }
}

/** 캐릭터 아래 한자 표식(128×68 판). */
export function drawSchools(g: CanvasRenderingContext2D, list: { x: number; y: number; kanji: number }[]): void {
  for (const s of list) {
    g.save();
    g.translate(s.x * 4, s.y * 4);
    g.fillStyle = C(594722);
    g.fillRect(0, 0, 128, 68);
    const pts = [12, 3, 116, 3, 122, 9, 122, 55, 116, 61, 12, 61, 6, 55, 6, 9];
    poly(g, grad(g, 0, 0, 128, 64, C(1655396), NIGHT, 52), pts);
    path(g, pts); g.closePath(); g.lineWidth = 2.5; g.strokeStyle = GOLD; g.stroke();
    stroke(g, BLUE, 2, [14, 32, 30, 32]);
    stroke(g, BLUE, 2, [98, 32, 114, 32]);
    type(g, KANJI[s.kanji], 64, 32, 45, 44, CREAM, GOLD);
    g.restore();
  }
}

/** 「위기!」 판. extra: 글자 위에 겹친 원래 점(얼굴 등)을 다시 얹는다. */
export function drawPinch(g: CanvasRenderingContext2D, rgb: Int32Array, list: { x: number; y: number; extra: number[] }[]): void {
  for (const p of list) {
    const x = p.x * 4;
    const y = p.y * 4 - 12;
    g.save();
    rounded(g, x, y, 128, 44, 7.5); g.fillStyle = 'rgb(255,154,123)'; g.fill();
    rounded(g, x + 2, y + 2, 124, 40, 5.5); g.fillStyle = 'rgb(169,30,51)'; g.fill();
    line(g, '위기!', '#ffffff', x + 30, y + 21, 33, 94);
    for (const q of p.extra) {
      const v = rgb[q];
      g.fillStyle = `rgb(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255})`;
      g.fillRect((q & 255) * 4, (q >> 8) * 4, 4, 4);
    }
    g.restore();
  }
}

function rounded(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
