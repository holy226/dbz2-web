// 고정 스텝 실행과 화면 그리기.
import type { Core } from './core';
import type { Hotkey, Input } from './input';
import type { Audio } from './audio';
import type { TextOverlay } from './text/overlay';

export const MAX_CATCHUP = 4;
const AUTOSAVE_MS = 45_000;

export function stepsDue(accMs: number, frameMs: number, maxSteps: number): { steps: number; rest: number } {
  const steps = Math.floor(accMs / frameMs);
  if (steps > maxSteps) return { steps: maxSteps, rest: 0 };
  return { steps, rest: accMs - steps * frameMs };
}

/** 웹 추가: 맨 위·아래 8줄(0~7, 232~239)은 TV에서 잘려 안 보이던 자리라 지도 스크롤 찌꺼기가 비친다.
 *  붙은 줄(8번·231번)이 한 색이면 그 색으로(전투 보라 바탕 등), 그림이 차 있으면(지도 화면) 검게 덮는다. */
export function hideEdges(rgb: Int32Array): void {
  const band = (edge: number, from: number) => {
    const c = rgb[edge * 256];
    let flat = true;
    for (let i = edge * 256 + 1; i < edge * 256 + 256; i++) if (rgb[i] !== c) { flat = false; break; }
    rgb.fill(flat ? c : 0, from * 256, (from + 8) * 256);
  };
  band(8, 0);
  band(231, 232);
}

/** 웹 추가: 지도 화면 좌우 8칸(0~7, 248~255)도 가로 스크롤 찌꺼기가 비친다.
 *  위에서부터 한 색으로 꽉 찬 줄(아래 메뉴 바탕)이 나오기 전까지를 지도로 보고 그 줄들의 좌우를 검게 덮는다. */
export function hideSides(rgb: Int32Array): void {
  let stop = 240;
  for (let y = 8; y < 240 && stop === 240; y++) {
    const c = rgb[y * 256];
    let flat = true;
    for (let i = y * 256 + 1; i < y * 256 + 256; i++) if (rgb[i] !== c) { flat = false; break; }
    if (flat) stop = y;
  }
  for (let y = 0; y < stop; y++) {
    rgb.fill(0, y * 256, y * 256 + 8);
    rgb.fill(0, y * 256 + 248, y * 256 + 256);
  }
}

export function toRGBA(rgb: Int32Array, out: Uint8ClampedArray): void {
  for (let i = 0, j = 0; i < rgb.length; i++, j += 4) {
    const v = rgb[i];
    out[j] = (v >> 16) & 0xff;
    out[j + 1] = (v >> 8) & 0xff;
    out[j + 2] = v & 0xff;
    out[j + 3] = 0xff;
  }
}

/** 각성 영상 재생기(src/hd/awaken.ts의 Awaken). check: 이번 run에서 시작했으면 true. draw: 아직 트는 중이면 true. */
export interface AwakenLike {
  readonly playing: boolean;
  check(ram: Uint8Array, now: number): boolean;
  draw(ctx: CanvasRenderingContext2D, now: number): boolean;
  reset(): void;
}

export interface LoopHooks {
  onHotkey(h: Hotkey): void;
  onPadChange(c: 'connected' | 'disconnected'): void;
  onAutosave(): void;
  /** 있으면 60프레임마다 평균 시간(ms)을 알린다: 에뮬(run), 글자(덧그리기). */
  onTiming?(emuMs: number, textMs: number): void;
}

import { Tune } from './tune';

export const SCALE = 4;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export class Loop {
  speed: 1 | 2 = 1;
  /** 배속 중에도 음악은 보통 빠르기로(HD 개정판 Tune). */
  private tune = new Tune();
  /** 그림자 코어가 만든 음악 소리. 본 코어 소리에 섞어 낸다. */
  private music: Int16Array[] = [];
  private musicLen = 0;
  /** 글자 덧그리기. null이면 NES 화면만. */
  overlay: TextOverlay | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private sinceSave = 0;
  private ctx: CanvasRenderingContext2D;
  private off: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;
  private img: ImageData;
  private now = 0;
  /** 시간 측정용 시계(ms). 시험에서 바꾼다. */
  clock: () => number = () => performance.now();
  private emuMs = 0;
  private textMs = 0;
  private timed = 0;
  private frameMs: number;
  private feed = true; // 2×에서는 두 번째 run의 소리를 버린다
  /** HD판 각성 영상(사용자가 HD 자료를 넣었을 때만). 트는 동안 에뮬을 멈춘다. */
  awaken: AwakenLike | null = null;

  constructor(private core: Core, private input: Input, audio: Audio,
              canvas: HTMLCanvasElement, private hooks: LoopHooks,
              newCanvas: (w: number, h: number) => HTMLCanvasElement = makeCanvas) {
    canvas.width = 256 * SCALE;
    canvas.height = 240 * SCALE;
    this.ctx = canvas.getContext('2d')!;
    this.off = newCanvas(256, 240);
    this.offCtx = this.off.getContext('2d')!;
    this.img = this.offCtx.createImageData(256, 240);
    this.frameMs = 1000 / core.fps;
    core.onSound = (s) => { if (this.feed) audio.push(this.mix(s), core.sampleRate); };
    core.onShadowSound = (s) => {
      this.music.push(s);
      this.musicLen += s.length;
      while (this.musicLen > 4 * s.length && this.music.length > 1) this.musicLen -= this.music.shift()!.length;
    };
    this.tune.lag = () => (this.music.length ? this.musicLen / this.music[0].length : 0);
  }

  get running(): boolean { return this.raf !== 0; }

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.acc = 0;
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** 멈춘 상태에서 현재 화면만 다시 그린다. */
  draw(): void {
    if (this.core.ram[47] === 6) hideSides(this.core.rgb);
    hideEdges(this.core.rgb);
    toRGBA(this.core.rgb, this.img.data);
    this.offCtx.putImageData(this.img, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(this.off, 0, 0, 256 * SCALE, 240 * SCALE);
    if (!this.overlay) return;
    const t0 = this.hooks.onTiming ? this.clock() : 0;
    this.overlay.render(this.ctx, this.core.rgb, this.core.ram, this.now / 1000);
    if (this.hooks.onTiming) this.textMs += this.clock() - t0;
  }

  /** 본 코어 한 프레임. 배속이면 음악을 그림자 코어로 넘긴다(HD판 Play.Step). */
  private runOnce(buttons: number): void {
    const c = this.core;
    if (this.speed !== 1 && !this.tune.on && c.ram[47] !== 0) this.tune.start(c);
    if (this.tune.on) this.tune.before(c, this.speed);
    c.run(buttons);
    if (this.tune.on) this.tune.after(c, this.speed);
  }

  /** 본 코어 소리(효과음)에 그림자 음악을 더한다. */
  private mix(s: Int16Array): Int16Array {
    let i = 0;
    while (i < s.length && this.music.length) {
      const m = this.music[0];
      const n = Math.min(s.length - i, m.length);
      for (let k = 0; k < n; k++) {
        const v = s[i + k] + m[k];
        s[i + k] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
      }
      i += n;
      if (n === m.length) this.music.shift(); else this.music[0] = m.subarray(n);
      this.musicLen -= n;
    }
    return s;
  }

  /** 저장할 때: 배속 중이면 음악 트랙을 본 코어에 잠깐 되돌려 놓고 저장한다. */
  saveState(): Uint8Array {
    return this.tune.withMusic(this.core, () => this.core.save());
  }

  /** 다른 상태를 불러왔을 때(불러오기·리셋) 그림자 음악을 버린다. */
  resetTune(): void {
    this.awaken?.reset();
    this.tune.reset();
    this.music = [];
    this.musicLen = 0;
  }

  private frame(now: number): void {
    this.now = now;
    const dt = Math.max(0, now - this.last);
    this.last = now;
    this.acc += dt;
    const { steps, rest } = stepsDue(this.acc, this.frameMs, MAX_CATCHUP);
    this.acc = rest;
    if (steps === 0) return;

    const r = this.input.poll(navigator.getGamepads?.() ?? []);
    if (r.changed) this.hooks.onPadChange(r.changed);
    if (this.awaken?.playing) {
      if (!this.awaken.draw(this.ctx, now / 1000)) this.draw();
      return;
    }
    const t0 = this.hooks.onTiming ? this.clock() : 0;
    let paused = false;
    for (let s = 0; s < steps && !paused; s++) {
      for (let k = 0; k < this.speed && !paused; k++) {
        this.feed = k === 0;
        this.runOnce(r.buttons);
        this.overlay?.step(this.core.ram);
        paused = !!this.awaken?.check(this.core.ram, now / 1000);
      }
      this.feed = true;
    }
    if (paused) {
      this.awaken!.draw(this.ctx, now / 1000);
      return;
    }
    if (this.hooks.onTiming) this.emuMs += this.clock() - t0;
    this.draw();
    if (this.hooks.onTiming && ++this.timed >= 60) {
      this.hooks.onTiming(this.emuMs / this.timed, this.textMs / this.timed);
      this.emuMs = this.textMs = this.timed = 0;
    }
    for (const h of r.hotkeys) this.hooks.onHotkey(h);

    this.sinceSave += steps * this.frameMs;
    if (this.sinceSave >= AUTOSAVE_MS) {
      this.sinceSave = 0;
      this.hooks.onAutosave();
    }
  }
}
