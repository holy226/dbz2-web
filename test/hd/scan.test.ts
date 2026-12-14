import { describe, expect, test } from 'vitest';
import { CardScanner, FACE_MARK_ROW, findFaces, findLabels, findPinch, findSigns, type Tables } from '../../src/hd/scan';
import { WIGI } from '../../src/rompatch';

// 원판 그림 대신 만든 가짜 무늬로 표(해시)를 만들어 찾기 규칙만 시험한다.
const fnv = (a: number[]) => a.reduce((h, v) => Math.imul(h ^ v, 0x01000193) >>> 0, 0x811c9dc5);
let seed = 7;
const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 16) % n;
const faces: number[][] = Array.from({ length: 21 }, (_, i) => Array.from({ length: 256 }, () => (i >= 8 && i <= 12 ? rnd(2) : rnd(4))));
for (let i = 0; i < 8; i++) { faces[i][0] = 3; faces[i][16 + 3] = 1; }
for (let i = 8; i <= 12; i++) faces[i][0] = 1;
for (let i = 13; i < 21; i++) faces[i][15 * 16 + 13] = 0; // 맨 아래 줄 (47, 29) = 색 0(HD Stack 팔레트 기준점)
const COLORS = [0xff112233 | 0, 0xff445566 | 0, 0xff778899 | 0, 0xffaabbcc | 0];

function card(top: number, mid: number, low: number): number[] {
  const g = new Array(32 * 48).fill(1);
  const put = (f: number[], r0: number, c0: number) => { for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) g[(r0 + r) * 32 + c0 + c] = f[r * 16 + c]; };
  put(faces[top], 0, 0);
  put(faces[8 + mid], 16, 8);
  put(faces[13 + low], 32, 16);
  g[28] = 3; g[47 * 32 + 2] = 0; g[4 * 32 + 19] = 2;
  return g;
}
const inFace = (i: number) => {
  const r = i >> 5, c = i & 31;
  return (r < 16 && c < 16) || (r >= 16 && r < 32 && c >= 8 && c < 24) || (r >= 32 && c >= 16);
};
const mask = new Uint8Array(192);
for (let i = 0; i < 1536; i++) if (!inFace(i)) mask[i >> 3] |= 1 << (i & 7);
const frameVals = card(0, 0, 0).filter((_, i) => !inFace(i));
const halves = faces.slice(8, 13).map((f) => fnv(f.filter((_, i) => (i & 15) >= 8)));
const itemFaces = Array.from({ length: 16 }, () => Array.from({ length: 256 }, (_, i) => (i === 0 ? 1 : rnd(2))));
const T: Tables = { faces: faces.map(fnv), frameMask: mask, frame: fnv(frameVals), back: 0x1234, halves, marks: [1, 2, 3], items: itemFaces.map(fnv) };

function paint(rgb: Int32Array, x: number, y: number, g: number[]) {
  g.forEach((v, i) => { rgb[(y + (i >> 5)) * 256 + x + (i & 31)] = COLORS[v]; });
}

describe('카드 찾기', () => {
  test('앞면 카드의 번호(위 구슬·한자·아래 숫자)를 읽는다', () => {
    const rgb = new Int32Array(61440);
    paint(rgb, 40, 100, card(2, 3, 5));
    const hits = new CardScanner(T).cards(rgb);
    expect(hits).toEqual([{ x: 40, y: 100, id: (2 * 5 + 3) * 8 + 5, glow: 0, unseen: false }]);
  });
  test('테두리가 다르면 카드가 아니다', () => {
    const rgb = new Int32Array(61440);
    const g = card(1, 1, 1);
    g[20] = 2;
    paint(rgb, 40, 100, g);
    expect(new CardScanner(T).cards(rgb)).toEqual([]);
  });
  test('나란히 놓인 카드 둘을 모두 찾는다', () => {
    const rgb = new Int32Array(61440);
    paint(rgb, 60, 168, card(0, 4, 7));
    paint(rgb, 92, 168, card(7, 0, 0));
    expect(new CardScanner(T).cards(rgb).map((h) => [h.x, h.id])).toEqual([[60, 4 * 8 + 7], [92, 7 * 40]]);
  });
  test('가운데가 하얗게 빛나도 직전 프레임 번호로 이어 읽는다', () => {
    const rgb = new Int32Array(61440);
    paint(rgb, 40, 100, card(2, 3, 5));
    const s = new CardScanner(T);
    s.cards(rgb);
    s.cards(rgb);
    for (let r = 16; r < 32; r++) for (let c = 8; c < 24; c++) rgb[(100 + r) * 256 + 40 + c] = 0xffffffff | 0;
    expect(s.cards(rgb)).toEqual([{ x: 40, y: 100, id: (2 * 5 + 3) * 8 + 5, glow: 2, unseen: false }]);
  });
});

describe('중력 수련 칸의 카드', () => {
  const BLACK = 0xff000000 | 0;
  /** 가운데(16~31줄, 16~23칸) 검은 점 무늬 해시(HD Stack과 같은 계산). */
  const markHash = (rgb: Int32Array, p: number) => {
    let h = 0;
    for (let r = 16; r < 32; r++) for (let c = 16; c < 24; c++) h = Math.imul(h ^ ((rgb[p + r * 256 + c] & 0xffffff) === 0 ? 1 : 0), 16777619) >>> 0;
    return h;
  };
  function special(x: number, y: number): Int32Array {
    const rgb = new Int32Array(61440);
    const g = card(2, 0, 5);
    for (let r = 16; r < 32; r++) for (let c = 8; c < 24; c++) g[r * 32 + c] = 1;
    paint(rgb, x, y, g);
    for (const [r, c] of [[18, 17], [20, 20], [25, 22], [30, 16]]) rgb[(y + r) * 256 + x + c] = BLACK;
    return rgb;
  }
  test('가운데가 悟·중·惑인 특수 카드를 위·아래 무늬와 가운데 검은 점으로 읽는다', () => {
    const rgb = special(96, 64);
    const t = { ...T, marks: [11, markHash(rgb, 64 * 256 + 96), 33] };
    expect(new CardScanner(t).cards(rgb)).toEqual([{ x: 96, y: 64, id: 2 * 40 + 5, glow: 0, unseen: false, mark: 1 }]);
  });
  test('칸 밖에 있으면 특수 카드로 보지 않는다', () => {
    const rgb = special(40, 100);
    const t = { ...T, marks: [11, markHash(rgb, 100 * 256 + 40), 33] };
    expect(new CardScanner(t).cards(rgb)).toEqual([]);
  });
  test('가운데 한자 왼쪽이 가려져도 오른쪽 반쪽으로 읽는다', () => {
    const rgb = new Int32Array(61440);
    const g = card(3, 2, 6);
    for (let r = 16; r < 32; r++) for (let c = 8; c < 16; c++) g[r * 32 + c] = (r + c) % 4;
    paint(rgb, 64, 80, g);
    expect(new CardScanner(T).cards(rgb)).toEqual([{ x: 64, y: 80, id: (3 * 5 + 2) * 8 + 6, glow: 0, unseen: false }]);
  });
});

describe('캐릭터 아래 한자 표식', () => {
  test('왼쪽·오른쪽 표식의 한자 번호를 읽는다', () => {
    const rgb = new Int32Array(61440).fill(COLORS[0]);
    for (const [x, k] of [[16, 0], [208, 3]]) {
      faces[8 + k].forEach((v, i) => { rgb[(208 + (i >> 4)) * 256 + x + 8 + (i & 15)] = COLORS[v]; });
      rgb[210 * 256 + x + 3] = rgb[210 * 256 + x + 28] = COLORS[2];
    }
    expect(new CardScanner(T).schools(rgb)).toEqual([{ x: 16, y: 208, kanji: 0 }, { x: 208, y: 208, kanji: 3 }]);
  });
  test('아이템 카드 얼굴 아래 표식 16가지(怒龍仙闘食命尾封化助力気攻防無術)를 5~20번으로 읽는다', () => {
    for (const k of [0, 9, 11, 15]) {
      const rgb = new Int32Array(61440).fill(COLORS[0]);
      itemFaces[k].forEach((v, i) => { rgb[(48 + (i >> 4)) * 256 + 40 + (i & 15)] = COLORS[v]; });
      rgb[50 * 256 + 35] = rgb[50 * 256 + 60] = COLORS[2];
      expect(new CardScanner(T).schools(rgb)).toEqual([{ x: 32, y: 48, kanji: 5 + k }]);
    }
  });
  test('상태창 얼굴 아래(x=32, y=144) 표식도 찾는다', () => {
    const rgb = new Int32Array(61440).fill(COLORS[0]);
    faces[8 + 4].forEach((v, i) => { rgb[(144 + (i >> 4)) * 256 + 40 + (i & 15)] = COLORS[v]; });
    rgb[146 * 256 + 35] = rgb[146 * 256 + 60] = COLORS[2];
    expect(new CardScanner(T).schools(rgb)).toEqual([{ x: 32, y: 144, kanji: 4 }]);
  });
});

describe('위기! 찾기', () => {
  test('바꿔 넣은 「위기!」 조각을 찾고 겹친 점을 따로 모은다', () => {
    const rgb = new Int32Array(61440).fill(COLORS[3]);
    WIGI.forEach((row, m) => [...row].forEach((ch, n) => { if (ch === '#') rgb[(48 + m) * 256 + 64 + n] = COLORS[1]; }));
    rgb[50 * 256 + 64 + 31] = COLORS[2];
    expect(findPinch(rgb)).toEqual([{ x: 64, y: 48, extra: [50 * 256 + 95] }]);
  });
});

describe('카드 메뉴의 BATTLE·MAP 글씨', () => {
  const word = (seed0: number) => { seed = seed0; return Array.from({ length: 192 }, (_, i) => (i < 24 ? 0 : rnd(2))).map((v, i) => (i === 24 + 3 ? 1 : v)); };
  const B = word(11), M = word(12);
  const t = { battle: fnv(B), map: fnv(M) };
  const put = (rgb: Int32Array, x: number, y: number, w: number[]) => w.forEach((v, i) => { rgb[(y + Math.floor(i / 24)) * 256 + x + (i % 24)] = v ? COLORS[1] : COLORS[0]; });
  test('둘 다 있으면 둘 다, 하나만 있으면 하나만 찾는다', () => {
    const rgb = new Int32Array(61440).fill(COLORS[0]);
    put(rgb, 24, 68, B); put(rgb, 48, 68, M);
    expect(findLabels(rgb, t)).toEqual([{ x: 24, y: 68, word: 'BATTLE', ink: COLORS[1], paper: COLORS[0] }, { x: 48, y: 68, word: 'MAP', ink: COLORS[1], paper: COLORS[0] }]);
    const one = new Int32Array(61440).fill(COLORS[0]);
    put(one, 24, 68, B);
    expect(findLabels(one, t).map((l) => l.word)).toEqual(['BATTLE']);
  });
  test('글씨가 없으면 아무것도 찾지 않는다', () => {
    expect(findLabels(new Int32Array(61440).fill(COLORS[0]), t)).toEqual([]);
  });
});

describe('수련장 기둥의 「修」 판', () => {
  seed = 21;
  const g = Array.from({ length: 256 }, () => rnd(3));
  g[0] = 0; g[17] = 1; g[34] = 2;
  const hash = fnv(g);
  test('8점 단위 자리의 판을 찾고 세 색을 돌려준다', () => {
    const rgb = new Int32Array(61440).fill(COLORS[3]);
    g.forEach((v, i) => { rgb[(96 + (i >> 4)) * 256 + 64 + (i & 15)] = COLORS[v]; });
    expect(findSigns(rgb, hash)).toEqual([{ x: 64, y: 96, outline: COLORS[0], edge: COLORS[1], paper: COLORS[2] }]);
  });
  test('모양이 다르면 찾지 않는다', () => {
    const rgb = new Int32Array(61440).fill(COLORS[3]);
    g.forEach((v, i) => { rgb[(96 + (i >> 4)) * 256 + 64 + (i & 15)] = COLORS[i === 100 ? (v + 1) % 3 : v]; });
    expect(findSigns(rgb, hash)).toEqual([]);
  });
});

describe('얼굴 모양(초사이어인 초상화 자리)', () => {
  seed = 33;
  const face = Array.from({ length: 32 * 24 }, () => rnd(4));
  face[0] = 0; face[9] = 1; face[2 * 32 + 18] = 2; face[3 * 32 + 27] = 3;
  const order = (px: number[]) => { const seen: number[] = []; return px.map((v) => { if (!seen.includes(v)) seen.push(v); return seen.indexOf(v); }); };
  const shapeOf = (f: number[]) => ({ mark: fnv(order(f.slice(FACE_MARK_ROW * 32, FACE_MARK_ROW * 32 + 32))), shape: fnv(order(f)) });
  const shape = shapeOf(face);
  const put = (rgb: Int32Array, x: number, y: number, colors: number[]) => face.forEach((v, i) => { rgb[(y + (i >> 5)) * 256 + x + (i & 31)] = colors[v]; });
  test('색이 달라도(팔레트 무관) 같은 모양이면 찾는다', () => {
    const rgb = new Int32Array(61440).fill(COLORS[0]);
    put(rgb, 16, 176, COLORS);
    put(rgb, 32, 112, [0x111111, 0x222222, 0x333333, 0x444444]);
    expect(findFaces(rgb, shape)).toEqual([{ x: 32, y: 112 }, { x: 16, y: 176 }]);
  });
  test('바탕색과 같은 점이 많은 얼굴(검은 머리가 검은 바탕에 붙은 전투 얼굴)도 찾는다', () => {
    const dark = face.slice();
    for (const i of [0, 9, 8 * 32 + 18, 16 * 32 + 27]) dark[i] = 0;
    const s2 = shapeOf(dark);
    const rgb = new Int32Array(61440).fill(COLORS[0]);
    dark.forEach((v, i) => { rgb[(176 + (i >> 5)) * 256 + 16 + (i & 31)] = COLORS[v]; });
    expect(findFaces(rgb, s2)).toEqual([{ x: 16, y: 176 }]);
  });
  test('한 점이라도 다르면 찾지 않는다', () => {
    const rgb = new Int32Array(61440).fill(COLORS[0]);
    put(rgb, 16, 176, COLORS);
    rgb[180 * 256 + 30] = rgb[180 * 256 + 30] === COLORS[1] ? COLORS[2] : COLORS[1];
    expect(findFaces(rgb, shape)).toEqual([]);
  });
});
