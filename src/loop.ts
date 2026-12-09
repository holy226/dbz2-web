// 고정 스텝 실행과 화면 그리기.
import type { Core } from './core';
import type { Hotkey, Input } from './input';
import type { Audio } from './audio';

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
}

export class Loop {
  speed: 1 | 2 = 1;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private sinceSave = 0;
  private ctx: CanvasRenderingContext2D;
  private img: ImageData;
  private frameMs: number;
  private feed = true; // 2×에서는 두 번째 run의 소리를 버린다

  constructor(private core: Core, private input: Input, audio: Audio,
              canvas: HTMLCanvasElement, private hooks: LoopHooks) {
    canvas.width = 256;
    canvas.height = 240;
    this.ctx = canvas.getContext('2d')!;
    this.img = this.ctx.createImageData(256, 240);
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
    this.ctx.putImageData(this.img, 0, 0);
  }

  private frame(now: number): void {
    const dt = Math.max(0, now - this.last);
    this.last = now;
    this.acc += dt;
    const { steps, rest } = stepsDue(this.acc, this.frameMs, MAX_CATCHUP);
    this.acc = rest;
    if (steps === 0) return;

    const r = this.input.poll(navigator.getGamepads?.() ?? []);
    if (r.changed) this.hooks.onPadChange(r.changed);
    for (let s = 0; s < steps; s++) {
      for (let k = 0; k < this.speed; k++) {
        this.feed = k === 0;
        this.core.run(r.buttons);
      }
      this.feed = true;
    }
    this.draw();
    for (const h of r.hotkeys) this.hooks.onHotkey(h);

    this.sinceSave += steps * this.frameMs;
    if (this.sinceSave >= AUTOSAVE_MS) {
      this.sinceSave = 0;
      this.hooks.onAutosave();
    }
  }
}
