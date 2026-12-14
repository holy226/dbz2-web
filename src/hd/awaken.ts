// 웹 추가(HD 개정판 Awaken.cs 이식): 프리저전에서 크리링이 쓰러지면 손오공 각성 영상을 튼다.
// 영상(awaken.bin)은 HD판 자료라 저장소·배포에 넣지 않는다. 사용자가 HD판 zip에서 넣고, 본인 저장 서버로만 옮긴다.
import { unzipSync } from 'fflate';

export const AWAKEN_NAME = 'awaken.bin';
const FPS = 24;
const FREEZA = new Set([33, 34, 35, 36, 41]);

export interface Slice { at: number; len: number }

/** [장수(int32)] 다음 [길이(int32) + JPEG]…. 모양이 맞지 않으면 null. */
export function parseAwaken(b: Uint8Array): Slice[] | null {
  if (b.length < 8) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = v.getInt32(0, true);
  if (n <= 0 || n > 10000) return null;
  const out: Slice[] = [];
  let p = 4;
  for (let i = 0; i < n; i++) {
    if (p + 4 > b.length) return null;
    const len = v.getInt32(p, true);
    const at = p + 4;
    if (len < 4 || at + len > b.length || b[at] !== 0xff || b[at + 1] !== 0xd8) return null;
    out.push({ at, len });
    p = at + len;
  }
  return p === b.length ? out : null;
}

/** HD판 zip(Assets/awaken.bin) 또는 awaken.bin 파일 하나에서 꺼낸다. 맞지 않으면 null. */
export function extractAwaken(file: { name: string; bytes: Uint8Array }): Uint8Array | null {
  let bytes: Uint8Array | undefined = file.bytes;
  if (file.name.toLowerCase().endsWith('.zip')) {
    try {
      const entries = unzipSync(file.bytes, { filter: (f) => /(^|\/)Assets\/awaken\.bin$/i.test(f.name) });
      bytes = entries[Object.keys(entries)[0]];
    } catch {
      return null;
    }
  }
  return bytes && parseAwaken(bytes) ? bytes : null;
}

/** 시작 뒤 t초에 보일 장 번호. 끝났으면 -1. */
export function frameAt(t: number, count: number): number {
  const i = Math.max(0, Math.floor(t * FPS));
  return i >= count ? -1 : i;
}

function hp(m: Uint8Array, who: number): number {
  for (let i = 512; i < 656; i += 18) if (m[i + 12] === who) return m[i + 2] | (m[i + 3] << 8);
  return -1;
}

/** HD판 Awaken.Watch: 프리저전 공격 단계(48번 32~40)에서 크리링 HP가 0이 되고, 그 단계가 끝나는 순간 한 번. */
export class AwakenWatch {
  private before = -1;
  private fallen = false;
  private done = false;

  reset(): void {
    this.before = -1;
    this.fallen = false;
    this.done = false;
  }

  begin(): void { this.done = true; }

  watch(m: Uint8Array): boolean {
    const was = this.before;
    this.before = m[47] === 1 ? m[48] : -1;
    if (m[47] !== 1) {
      this.fallen = false;
      return false;
    }
    const acting = m[48] >= 32 && m[48] <= 40;
    if (acting && hp(m, 4) === 0 && FREEZA.has(m[814])) this.fallen = true;
    if (acting || was < 32 || was > 40 || !this.fallen) return false;
    this.fallen = false;
    return !this.done && hp(m, 1) > 0;
  }
}

/** 영상 재생기. 장은 필요할 때 몇 장 앞서 풀어 둔다(아이폰 메모리를 아끼려고 전부 풀지 않는다). */
export class AwakenPlayer {
  private slices: Slice[];
  private start = -1;
  private cache = new Map<number, ImageBitmap | null>();
  private shown: ImageBitmap | null = null;

  constructor(private bin: Uint8Array) {
    this.slices = parseAwaken(bin) ?? [];
  }

  get playing(): boolean { return this.start >= 0; }

  stop(): void {
    this.start = -1;
    for (const b of this.cache.values()) b?.close();
    this.cache.clear();
    this.shown?.close();
    this.shown = null;
  }

  begin(now: number): void {
    this.start = now;
    this.shown = null;
    this.want(0);
  }

  private want(i: number): void {
    for (let k = i; k < Math.min(i + 4, this.slices.length); k++) {
      if (this.cache.has(k)) continue;
      this.cache.set(k, null);
      const s = this.slices[k];
      void createImageBitmap(new Blob([this.bin.subarray(s.at, s.at + s.len) as BlobPart], { type: 'image/jpeg' }))
        .then((b) => { if (this.cache.has(k)) this.cache.set(k, b); else b.close(); })
        .catch(() => undefined);
    }
  }

  /** now(초)의 장을 그린다. 끝났으면 false. 아직 풀리지 않은 장이면 바로 앞 장을 그대로 둔다. */
  draw(ctx: CanvasRenderingContext2D, now: number): boolean {
    const i = frameAt(now - this.start, this.slices.length);
    if (i < 0) {
      this.stop();
      return false;
    }
    this.want(i);
    for (const k of [...this.cache.keys()]) {
      if (k < i) {
        const b = this.cache.get(k);
        if (b && b !== this.shown) b.close();
        this.cache.delete(k);
      }
    }
    const img = this.cache.get(i) ?? this.shown;
    const { width: W, height: H } = ctx.canvas;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (img) {
      const h = (img.height * W) / img.width;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, 0, (H - h) / 2, W, h);
      if (img !== this.shown) {
        if (this.shown && !this.cache.has(this.cachedIndex(this.shown))) this.shown.close();
        this.shown = img;
      }
    }
    return true;
  }

  private cachedIndex(b: ImageBitmap): number {
    for (const [k, v] of this.cache) if (v === b) return k;
    return -1;
  }
}

/** 실행 루프용: 시점 감시 + 재생기. */
export class Awaken {
  private watcher = new AwakenWatch();
  private player: AwakenPlayer;

  constructor(bin: Uint8Array, private onBegin: () => void = () => {}) { this.player = new AwakenPlayer(bin); }

  get playing(): boolean { return this.player.playing; }

  check(ram: Uint8Array, now: number): boolean {
    if (!this.watcher.watch(ram)) return false;
    this.watcher.begin();
    this.player.begin(now);
    this.onBegin();
    return true;
  }

  draw(ctx: CanvasRenderingContext2D, now: number): boolean { return this.player.draw(ctx, now); }

  reset(): void {
    this.watcher.reset();
    this.player.stop();
  }
}
