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

export function toRGBA(rgb: Int32Array, out: Uint8ClampedArray): void {
  for (let i = 0, j = 0; i < rgb.length; i++, j += 4) {
    const v = rgb[i];
    out[j] = (v >> 16) & 0xff;
    out[j + 1] = (v >> 8) & 0xff;
    out[j + 2] = v & 0xff;
    out[j + 3] = 0xff;
  }
}

export interface LoopHooks {
  onHotkey(h: Hotkey): void;
  onPadChange(c: 'connected' | 'disconnected'): void;
  onAutosave(): void;
  /** 있으면 60프레임마다 평균 시간(ms)을 알린다: 에뮬(run), 글자(덧그리기). */
  onTiming?(emuMs: number, textMs: number): void;
}

import { MusicHold } from './music';

export const SCALE = 4;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export class Loop {
  speed: 1 | 2 = 1;
  /** 배속 중엔 음악을 쉬게 하고 효과음만 낸다. */
  private music = new MusicHold();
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
    core.onSound = (s) => { if (this.feed) audio.push(s, core.sampleRate); };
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
    toRGBA(this.core.rgb, this.img.data);
    this.offCtx.putImageData(this.img, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(this.off, 0, 0, 256 * SCALE, 240 * SCALE);
    if (!this.overlay) return;
    const t0 = this.hooks.onTiming ? this.clock() : 0;
    this.overlay.render(this.ctx, this.core.rgb, this.core.ram, this.now / 1000);
    if (this.hooks.onTiming) this.textMs += this.clock() - t0;
  }

  private poke = (a: number, v: number) => this.core.poke(a, v);

  /** 쉬게 한 음악을 되돌린다(보통 속도로 돌아올 때, 저장 직전). 배속 중이면 다음 프레임에 다시 쉰다. */
  releaseMusic(): void {
    this.music.release(this.core.ram, this.poke);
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
    const t0 = this.hooks.onTiming ? this.clock() : 0;
    for (let s = 0; s < steps; s++) {
      for (let k = 0; k < this.speed; k++) {
        this.feed = k === 0;
        this.core.run(r.buttons);
        if (this.speed !== 1) this.music.hold(this.core.ram, this.poke);
        this.overlay?.step(this.core.ram);
      }
      if (this.speed === 1 && this.music.holding) this.releaseMusic();
      this.feed = true;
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
