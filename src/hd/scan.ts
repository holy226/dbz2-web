// 웹 추가(HD 개정판 Cards.cs 이식): 화면에서 카드·캐릭터 한자 표식·「위기!」를 찾는다.
// 원판 카드 그림 바이트는 저장소에 두지 않는다. 16×16 무늬를 색 번호(0~3)로 바꾼 뒤의 FNV 해시만 둔다.
import { WIGI } from '../rompatch';

export interface Tables {
  /** 무늬 21개의 해시: 0~7 위 구슬(별 1~8), 8~12 가운데 한자(魔必界惑亀), 13~20 아래 숫자(1~8). */
  faces: number[];
  /** 카드 테두리(32×48 중 비교할 칸) 비트 마스크와 그 칸들의 해시. */
  frameMask: Uint8Array;
  frame: number;
  /** 카드 뒷면 32×48 해시. */
  back: number;
  /** 가운데 한자 8~12의 오른쪽 반쪽(16×8) 해시. 중력 수련 칸에서 왼쪽이 가려진 카드용. */
  halves: number[];
  /** 중력 수련 특수 카드 가운데(16~31줄, 16~23칸) 검은 점 해시: 0 중, 1 悟, 2 惑. */
  marks: number[];
  /** 아이템 카드 얼굴 아래 표식 16×16(2색) 해시, ITEM_KANJI 순서. 웹 추가: HD판은 이 표식을 바꾸지 않는다. */
  items: number[];
}

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const TABLES: Tables = {
  faces: [0x50a8f2af, 0xe385aeb7, 0x3a6dbea3, 0xb3adcf27, 0x1480031b, 0xa2581407, 0x15a6fa96, 0xdddbeae9,
    0x2c433f34, 0xca1cbd46, 0x8b41093d, 0xb32d870c, 0x1df5d524,
    0x46a614ce, 0x366cee88, 0x2d1be5ad, 0xcc3f550b, 0x32e5c33c, 0x9fe52c2c, 0x7d7338a8, 0x1f0f9b22],
  frameMask: b64('AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD///8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP///wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA'),
  frame: 0x604c9543,
  back: 0xa0db0054,
  halves: [0xc3b19717, 0xb735a6f0, 0x49d901c9, 0x73a69370, 0x01b15dfe],
  marks: [3114750989, 2783395307, 234835509],
  items: [0xd9e5e2ea, 0xacf0c784, 0x04df56f4, 0xbf310e36, 0x037fcc45, 0x8ad4930e, 0xe053ae70, 0xf4f65d70,
    0x0ff73173, 0xc55e14c3, 0x660ec087, 0x3bc2de40, 0xe6502f64, 0xcc127810, 0xbae99130, 0xf90f8f5d],
};

/** 아이템 카드 표식 한자(ROM 그림 0xC0~0xCF, 0xE0~0xEF 순서). */
export const ITEM_KANJI = '怒龍仙闘食命尾封化助力気攻防無術';

/** 특수 카드 가운데 글자(HD판 Cards.Stack). */
export const MARKS = '중悟惑';

export const BACK = 320;

export interface CardHit { x: number; y: number; id: number; glow: number; unseen: boolean; mark?: number }

const BAD = -1;

export class CardScanner {
  private pal = [0, 0, 0, 0];
  private faceAt = new Map<number, number>();
  private frameOffs: number[] = [];
  private recent = new Map<number, number>();
  private shown = new Map<number, number>();

  constructor(private t: Tables = TABLES) {
    t.faces.forEach((h, i) => this.faceAt.set(h, i));
    for (let i = 0; i < 32 * 48; i++) if (t.frameMask[i >> 3] & (1 << (i & 7))) this.frameOffs.push((i >> 5) * 256 + (i & 31));
  }

  reset(): void { this.recent.clear(); this.shown.clear(); }

  /** 색 번호 해시. 팔레트에 없는 색이 있으면 BAD. */
  private hashOffs(rgb: Int32Array, p: number, offs: Iterable<number>, n: number): number {
    let h = 0x811c9dc5;
    const pal = this.pal;
    for (const o of offs) {
      const v = rgb[p + o];
      let k = 0;
      while (k < n && pal[k] !== v) k++;
      if (k === n) return BAD;
      h ^= k;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
  }

  private hashBox(rgb: Int32Array, p: number, w: number, h: number, n = 4): number {
    let x = 0x811c9dc5;
    const pal = this.pal;
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const v = rgb[p + r * 256 + c];
        let k = 0;
        while (k < n && pal[k] !== v) k++;
        if (k === n) return BAD;
        x ^= k;
        x = Math.imul(x, 0x01000193) >>> 0;
      }
    }
    return x;
  }

  /** 16×16 무늬가 faces[start..start+n) 중 몇 번째인가(-1 = 없음). */
  private face(rgb: Int32Array, p: number, start: number, n: number, colors = 4): number {
    const h = this.hashBox(rgb, p, 16, 16, colors);
    if (h === BAD) return -1;
    const i = this.faceAt.get(h);
    return i !== undefined && i >= start && i < start + n ? i - start : -1;
  }

  /** p(카드 왼쪽 위)의 카드 번호. 0~319 앞면, 320 뒷면, -1 아님. */
  check(rgb: Int32Array, p: number): number {
    const a = rgb[p + 259];
    const b = rgb[p];
    if (b === a || rgb[p + 281] !== a || rgb[p + 28] !== b) return -1;
    const c = rgb[p + 12034];
    const d = rgb[p + 1043];
    if (c === a || c === b || d === a || d === c || d === b) return -1;
    this.pal = [c, a, d, b];
    if (rgb[p + 788] === b) return this.hashBox(rgb, p, 32, 48) === this.t.back ? BACK : -1;
    if (this.hashOffs(rgb, p, this.frameOffs, 4) !== this.t.frame) return -1;
    const top = this.face(rgb, p, 0, 8);
    const mid = this.face(rgb, p + 4104, 8, 5);
    const low = this.face(rgb, p + 8208, 13, 8);
    return top >= 0 && mid >= 0 && low >= 0 ? (top * 5 + mid) * 8 + low : -1;
  }

  /** 고른 카드처럼 일부가 하얗게 빛나는 카드. glow: 빛나는 칸(비트 0 위, 1 가운데, 2 아래). */
  private recover(rgb: Int32Array, p: number): { id: number; glow: number; unseen: boolean } | null {
    if (rgb[p + 281] !== rgb[p + 259] || rgb[p + 28] !== rgb[p] || rgb[p + 12034] === rgb[p + 259]) return null;
    this.pal = [rgb[p + 12034], rgb[p + 259], rgb[p + 1043], rgb[p]];
    if (this.hashOffs(rgb, p, this.frameOffs, 4) !== this.t.frame) return null;
    const prev = this.recent.get(p);
    const unseen = prev === undefined || prev >= BACK;
    let id = 0;
    let glow = 0;
    for (let i = 0; i < 3; i++) {
      const q = p + i * 4104;
      let f = this.face(rgb, q, i === 0 ? 0 : i === 1 ? 8 : 13, i === 1 ? 5 : 8);
      if (f < 0) {
        let white = 0;
        for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) if ((rgb[q + r * 256 + c] & 0xffffff) === 0xffffff) white++;
        if (white < 24) return null;
        glow |= 1 << i;
        f = unseen ? 0 : i === 1 ? Math.floor(prev! / 8) % 5 : i === 0 ? Math.floor(prev! / 40) : prev! % 8;
      }
      id += f * (i === 1 ? 8 : i === 0 ? 40 : 1);
    }
    return glow ? { id, glow, unseen } : null;
  }

  /** 화면의 카드를 모두 찾는다(한 프레임에 한 번). */
  cards(rgb: Int32Array): CardHit[] {
    const old = this.recent;
    this.recent = this.shown;
    this.shown = old;
    this.shown.clear();
    const out: CardHit[] = [];
    for (let y = 0; y <= 192; y++) {
      for (let x = 0, p = y * 256; x <= 224; x++, p++) {
        if (rgb[p] === rgb[p + 259] || rgb[p + 259] !== rgb[p + 281]) continue;
        let id = this.check(rgb, p);
        let glow = 0;
        let unseen = false;
        if (id < 0) {
          const r = this.recover(rgb, p);
          if (r) ({ id, glow, unseen } = r);
        }
        if (id < 0) continue;
        if (!unseen) this.shown.set(p, id);
        out.push({ x, y, id, glow, unseen });
        x += 31;
        p += 31;
      }
    }
    // 중력 수련 칸(HD판 Cards.Stack): 일반 카드로 안 읽히는 특수 카드·가려진 카드.
    for (let y = 64; y <= 96; y += 16) {
      for (let x = 64; x <= 160; x += 16) {
        if (out.some((h) => h.x === x && h.y === y)) continue;
        const r = this.stackAt(rgb, y * 256 + x);
        if (r) out.push(r.mark >= 0 ? { x, y, id: r.id, glow: 0, unseen: false, mark: r.mark } : { x, y, id: r.id, glow: 0, unseen: false });
      }
    }
    return out;
  }

  /** 중력 수련 칸 한 자리. 위·아래 무늬는 맞는데 가운데가 다른 카드. 뒷면은 원작 도트 그대로 두므로 읽지 않는다. */
  private stackAt(rgb: Int32Array, p: number): { id: number; mark: number } | null {
    const a = rgb[p + 259];
    const b = rgb[p];
    if (b === a || rgb[p + 281] !== a || rgb[p + 28] !== b || rgb[p + 788] === b) return null;
    this.pal = [rgb[p + 12061], a, rgb[p + 1043], b];
    const top = this.face(rgb, p, 0, 8);
    const low = this.face(rgb, p + 8208, 13, 8);
    if (top < 0 || low < 0) return null;
    let h = 0;
    for (let r = 16; r < 32; r++) for (let c = 16; c < 24; c++) h = Math.imul(h ^ ((rgb[p + r * 256 + c] & 0xffffff) === 0 ? 1 : 0), 16777619) >>> 0;
    const m = this.t.marks.indexOf(h);
    if (m >= 0) return { id: top * 40 + low, mark: m };
    const half = this.hashBox(rgb, p + 4112, 8, 16);
    const k = half === BAD ? -1 : this.t.halves.indexOf(half);
    return k >= 0 ? { id: (top * 5 + k) * 8 + low, mark: -1 } : null;
  }

  /** 캐릭터 얼굴 아래 한자 표식(32×17). 전투 화면(y=208)·상태창(32,144) 등 8칸 단위 어디든. 0~4 = 魔必界惑亀, 5~20 = 아이템 표식(ITEM_KANJI). */
  schools(rgb: Int32Array): { x: number; y: number; kanji: number }[] {
    const out: { x: number; y: number; kanji: number }[] = [];
    for (let y = 0; y <= 224; y += 8) {
      for (let x = 0; x <= 224; x += 8) {
        const p = y * 256 + x;
        const ink = rgb[p + 8];
        const paper = rgb[p + 1028];
        if (ink === paper || rgb[p + 515] !== rgb[p + 540] || rgb[p + 515] === ink) continue;
        this.pal = [paper, ink, 0, 0];
        let k = this.face(rgb, p + 8, 8, 5, 2);
        if (k < 0) {
          const i = this.t.items.indexOf(this.hashBox(rgb, p + 8, 16, 16, 2));
          if (i >= 0) k = 5 + i;
        }
        if (k >= 0) out.push({ x, y, kanji: k });
      }
    }
    return out;
  }
}

/** 카드 메뉴 얼굴 아래 BATTLE·MAP 글씨(각 24×8, 2색) 해시. 웹 추가. */
export const LABELS = { battle: 0xe8ba8b9b, map: 0x288bf7e1 };

export interface Label { x: number; y: number; word: 'BATTLE' | 'MAP'; ink: number; paper: number }

function labelHash(rgb: Int32Array, p: number, paper: number, ink: number): number {
  let h = 0x811c9dc5;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 24; c++) {
      const v = rgb[p + r * 256 + c];
      if (v !== paper && v !== ink) return BAD;
      h = Math.imul(h ^ (v === ink ? 1 : 0), 0x01000193) >>> 0;
    }
  }
  return h;
}

/** 카드 메뉴 얼굴 아래 BATTLE(왼쪽)·MAP(오른쪽, BATTLE 칸 24점 뒤) 글씨를 찾는다. */
export function findLabels(rgb: Int32Array, t: { battle: number; map: number } = LABELS): Label[] {
  for (let y = 40; y <= 100; y++) {
    for (let x = 0; x <= 48; x++) {
      const p = y * 256 + x;
      const paper = rgb[p];
      const out: Label[] = [];
      // BATTLE은 둘째 줄 첫 점, MAP은 둘째 줄 넷째 점이 글씨 색이다.
      const a = rgb[p + 256];
      if (a !== paper && labelHash(rgb, p, paper, a) === t.battle) out.push({ x, y, word: 'BATTLE', ink: a, paper });
      const b = rgb[p + 24 + 259];
      if (b !== paper && labelHash(rgb, p + 24, paper, b) === t.map) out.push({ x: x + 24, y, word: 'MAP', ink: b, paper });
      if (out.length > 0) return out;
    }
  }
  return [];
}

/** 수련장 기둥 「修」 판(16×16, 테두리 검정·안쪽 테두리 분홍·바탕 크림 세 색) 해시. 웹 추가. */
export const SIGN = 0x74605830;

export interface Sign { x: number; y: number; outline: number; edge: number; paper: number }

/** 8점 단위 자리의 「修」 판. 색은 왼쪽 위 (0,0)·(1,1)·(2,2) 점에서 읽는다. */
export function findSigns(rgb: Int32Array, hash = SIGN): Sign[] {
  const out: Sign[] = [];
  for (let y = 0; y <= 224; y += 8) {
    for (let x = 0; x <= 240; x += 8) {
      const p = y * 256 + x;
      const pal = [rgb[p], rgb[p + 257], rgb[p + 514]];
      if (pal[0] === pal[1] || pal[1] === pal[2] || pal[0] === pal[2]) continue;
      let h = 0x811c9dc5;
      for (let i = 0; i < 256 && h !== BAD; i++) {
        const k = pal.indexOf(rgb[p + (i >> 4) * 256 + (i & 15)]);
        h = k < 0 ? BAD : Math.imul(h ^ k, 0x01000193) >>> 0;
      }
      if (h === hash) out.push({ x, y, outline: pal[0], edge: pal[1], paper: pal[2] });
    }
  }
  return out;
}

/** 캐릭터 얼굴(32×32 중 위 24줄) 모양 해시. 색 대신 "처음 나온 순서" 번호로 세어 팔레트와 무관하다.
 *  mark는 17째 줄(눈 높이)만 같은 방식으로 센 값으로, 먼저 이것만 비교해 빨리 거른다. ROM 그림에서 계산. 웹 추가. */
export interface FaceShape { mark: number; shape: number }
export const FACE_SHAPES = { goku: { mark: 0x1670a201, shape: 0xa39f24a9 } };
export const FACE_MARK_ROW = 16;

/** 32점을 "처음 나온 순서" 번호로 센 해시. 4색을 넘으면 -1. */
function rowShape(rgb: Int32Array, p: number, seen: number[], h: number): number {
  for (let c = 0; c < 32; c++) {
    const v = rgb[p + c];
    let k = seen.indexOf(v);
    if (k < 0) { if (seen.length === 4) return -1; k = seen.length; seen.push(v); }
    h = Math.imul(h ^ k, 0x01000193) >>> 0;
  }
  return h;
}

/** 8점 단위 자리 중 얼굴 모양이 face인 곳. 아래 8줄은 표식 스프라이트가 겹쳐 비교하지 않는다. */
export function findFaces(rgb: Int32Array, face: FaceShape): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const seen: number[] = [];
  for (let y = 0; y <= 208; y += 8) {
    for (let x = 0; x <= 224; x += 8) {
      const p = y * 256 + x;
      seen.length = 0;
      if (rowShape(rgb, p + FACE_MARK_ROW * 256, seen, 0x811c9dc5) !== face.mark) continue;
      seen.length = 0;
      let h = 0x811c9dc5;
      for (let r = 0; r < 24 && h >= 0; r++) h = rowShape(rgb, p + r * 256, seen, h);
      if (h === face.shape) out.push({ x, y });
    }
  }
  return out;
}

const PINCH_ROWS = WIGI.map((r) => [...r].map((c) => c === '#'));

/** 「위기!」 글자 조각(바꿔 넣은 ROM 조각) 위치. extra: 글자 아닌데 칠해진 점(겹친 얼굴 등)의 화면 위치. */
export function findPinch(rgb: Int32Array): { x: number; y: number; extra: number[] }[] {
  const out: { x: number; y: number; extra: number[] }[] = [];
  for (let y = 8; y <= 232; y += 8) {
    for (let x = 0; x <= 224; x += 8) {
      const bg = rgb[y * 256 + x];
      if (rgb[y * 256 + x + 3] === bg || rgb[y * 256 + x + 4] === bg) continue;
      const extra: number[] = [];
      let ok = true;
      for (let m = 0; m < 8 && ok; m++) {
        for (let n = 0; n < 32; n++) {
          const p = (y + m) * 256 + x + n;
          const ink = rgb[p] !== bg;
          if (PINCH_ROWS[m][n] && !ink) { ok = false; break; }
          if (ink && !PINCH_ROWS[m][n]) extra.push(p);
        }
      }
      if (ok && extra.length <= 64) out.push({ x, y, extra });
    }
  }
  return out;
}
