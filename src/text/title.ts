// 웹 추가: 타이틀의 「기록 고르기」·「데이터 관리」 화면은 한글판 ROM에서도 일본어가 남아 있고,
// 가나 자리에 한글 조각이 찍혀 「꿈중 가콜동」처럼 엉터리로 보인다. 이 화면의 줄을 알아보고 한국어로 덮어 그린다.
// 원본 그림 바이트를 두지 않으려고, 조각은 8×8 무늬(바탕/글자 1비트)의 FNV-1a 해시로 알아본다.
import { css, fitWidth, line } from './pret';
import type { Run } from './rewrite';

/** 조각 무늬 해시 → 가나. '゛'은 윗줄에 따로 찍히는 탁점. */
const KANA = new Map<number, string>([
  [0x1556c5f6, '゛'],
  [0x26ddb13a, 'テ'], [0x7bae5658, 'ー'], [0x227eab72, 'タ'],
  [0xaf585ca7, '1'], [0xefed84bd, '2'],
  [0x28dd9437, 'を'], [0x2c647c1f, 'へ'], [0x44cf8e3c, 'と'], [0xe307e8bc, 'の'],
  [0x20c12a9d, 'う'], [0xf7579938, 'つ'], [0xc67ede17, 'し'], [0xdc142e25, 'ま'],
  [0xa2cff0b1, 'す'], [0x00f0772d, 'か'], [0x97e676e5, '?'], [0xe907fa05, 'ん'],
  [0x121ee3ea, 'り'], [0x8edf1aeb, 'け'], [0x60a54710, 'は'], [0x85edc5cc, 'い'],
  [0x184d6461, 'え'], [0xd48eb8bc, 'さ'], [0xfc1dc9b9, 'ょ'], [0xec5fd6eb, 'ら'],
]);

/** 첫 화면 메뉴(「게임 시작 / 천하제일무도회 / データ管理」)를 알아볼 조각 두 개. */
const MENU_ANCHORS: [number, number, number][] = [[10, 20, 0xb0ec0e21], [11, 24, 0x051193fd]];

export interface TitleJob {
  text: string;
  /** 칸 좌표. right는 끝 칸 다음. */
  x: number;
  right: number;
  y: number;
  /** 가운데 맞춤인가(아니면 왼쪽). */
  center: boolean;
  /** 덮어 칠할 탁점 칸. */
  erase: { x: number; y: number }[];
  /** 글자 크기(4배 화면 픽셀). 기본 38. */
  size?: number;
  /** 세로로 차지하는 칸 수. 기본 1. */
  rows?: number;
  /** 왼쪽 맞춤일 때 띄울 폭(4배 화면 픽셀). */
  indent?: number;
}

const num = (d: string) => (d === '1' ? '1을' : '2를');

// 긴 것부터 맞춘다. 화면에서는 탁점이 윗줄에 있으므로 「デ」「ど」는 「テ」「と」로 찍힌다.
const RULES: { re: RegExp; out: (m: RegExpExecArray) => string; center: boolean; indent?: number }[] = [
  { re: /との?テータを うつしますか\?/, out: () => '어느 기록을 복사할까요?', center: true },
  { re: /との?テータを けしますか\?/, out: () => '어느 기록을 지울까요?', center: true },
  { re: /テータ([12])を けしますか\?/, out: (m) => `기록 ${num(m[1])} 지울까요?`, center: true },
  { re: /テータ([12])を ?テータ([12])へ/, out: (m) => `기록 ${num(m[1])} 기록 ${m[2]}로`, center: true },
  { re: /テータ かんり/, out: () => '기록 관리', center: true },
  { re: /テータを うつす/, out: () => '기록 복사', center: false },
  { re: /テータを けす/, out: () => '기록 지우기', center: false },
  { re: /さいしょから/, out: () => '처음부터', center: false },
  { re: /(?<![^ ])いいえ(?![^ ])/, out: () => '아니요', center: false },
  { re: /(?<![^ ])はい(?![^ ])/, out: () => '예', center: false },
  { re: /テータ([12])/, out: (m) => `기록 ${m[1]}`, center: false, indent: 16 }, // 커서 구슬에 붙지 않게
];

/**
 * sym(x, y): 그 칸의 가나('゛' 탁점, ' ' 빈칸, 그 밖은 모르는 글자). scene: RAM[48].
 * 기록 고르기(17)·데이터 관리(18) 화면에서 바꿀 줄을 돌려준다.
 */
export function planTitle(sym: (x: number, y: number) => string, scene: number): TitleJob[] {
  if (scene !== 17 && scene !== 18) return [];
  const jobs: TitleJob[] = [];
  for (let y = 19; y <= 25; y++) {
    let s = '';
    for (let x = 6; x < 26; x++) {
      const c = sym(x, y);
      s += c === 'デ' ? 'テ' : c === 'ど' ? 'と' : c || '¤';
    }
    const used = new Array(s.length).fill(false);
    const found: TitleJob[] = [];
    for (const r of RULES) {
      const re = new RegExp(r.re.source, 'g');
      for (let m = re.exec(s); m; m = re.exec(s)) {
        const a = m.index;
        const b = a + m[0].length;
        if (used.slice(a, b).some(Boolean)) continue;
        used.fill(true, a, b);
        const x = 6 + a;
        const right = 6 + b;
        const erase: { x: number; y: number }[] = [];
        for (let i = x; i < right; i++) if (sym(i, y - 1) === '゛') erase.push({ x: i, y: y - 1 });
        found.push({ text: r.out(m), x, right, y, center: r.center, erase, ...(r.indent ? { indent: r.indent } : {}) });
      }
    }
    jobs.push(...found.sort((p, q) => p.x - q.x));
  }
  return jobs;
}

/** 8×8 칸 무늬 해시. 한 색뿐이면 null. 바탕은 왼쪽 위 점의 색. */
export function tileHash(rgb: Int32Array, x: number, y: number): number | null {
  const p0 = y * 2048 + x * 8;
  const paper = rgb[p0];
  let h = 0x811c9dc5;
  let any = false;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const bit = rgb[p0 + r * 256 + c] !== paper ? 1 : 0;
      if (bit) any = true;
      h = Math.imul(h ^ bit, 0x01000193) >>> 0;
    }
  }
  return any ? h : null;
}

/** 화면과 RAM으로 바꿀 줄을 정한다. 첫 화면 메뉴도 여기서 다룬다. */
export function titleJobs(rgb: Int32Array, ram: Uint8Array): TitleJob[] {
  if (ram[47] !== 2) return [];
  if (ram[48] === 16) {
    if (!MENU_ANCHORS.every(([x, y, h]) => tileHash(rgb, x, y) === h)) return [];
    return [
      ['게임 시작', 20], ['천하제일무도회', 22], ['기록 관리', 24],
    ].map(([text, y]) => ({ text: text as string, x: 10, right: 22, y: y as number, center: false, erase: [], size: 50, rows: 2 }));
  }
  return planTitle((x, y) => {
    const h = tileHash(rgb, x, y);
    return h === null ? ' ' : (KANA.get(h) ?? '');
  }, ram[48]);
}

/** 바꾼 줄을 그린다(좌표는 4배 화면). 바탕과 글자 색은 그 줄의 칸들에서 가져온다. */
export function drawTitle(ctx: CanvasRenderingContext2D, rgb: Int32Array, jobs: TitleJob[]): void {
  for (const j of jobs) {
    const rows = j.rows ?? 1;
    const size = j.size ?? 38;
    // 가장 많은 색이 바탕, 그다음이 글자(글자 칸의 왼쪽 위 점이 글자 색일 때도 있다).
    const count = new Map<number, number>();
    for (let y = j.y * 8; y < (j.y + rows) * 8; y++) {
      for (let x = j.x * 8; x < j.right * 8; x++) count.set(rgb[y * 256 + x], (count.get(rgb[y * 256 + x]) ?? 0) + 1);
    }
    const [paper, ink = paper] = [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    ctx.fillStyle = css(paper);
    ctx.fillRect(j.x * 32, j.y * 32, (j.right - j.x) * 32, rows * 32);
    for (const e of j.erase) ctx.fillRect(e.x * 32, e.y * 32, 32, 32);
    const pad = j.indent ?? 0;
    const room = (j.right - j.x) * 32 - 2 - pad;
    const left = j.x * 32 + pad + (j.center ? Math.max(0, (room - fitWidth(j.text, size)) / 2) : 0);
    line(ctx, j.text, css(ink), left, j.y * 32 + rows * 16, size, room);
  }
}

/** 덧그리기가 잡은 줄(칸 좌표)이 바꾼 줄이나 지운 탁점과 겹치는가. 겹치면 그 줄 글자는 쓰지 않는다. */
export function covers(jobs: TitleJob[], run: Run): boolean {
  const right = run.right ?? run.x + 1;
  return jobs.some((j) =>
    (run.y >= j.y && run.y < j.y + (j.rows ?? 1) && run.x < j.right && right > j.x)
    || j.erase.some((e) => e.y === run.y && e.x >= run.x && e.x < right));
}
